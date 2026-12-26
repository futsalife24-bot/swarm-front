import {
  DEFAULT_PLAYER_NAME,
  CHAT_HISTORY_LIMIT,
  normalizePlayerName,
  normalizeChatText,
  isChatMessage,
  type ChatMessage,
} from "../shared/social";
import type { World, Input } from "../shared/game";
import type { Weapon } from "../shared/defs";
import {
  dropUnplayableBuddies,
  validBuddyEquipment,
  type BuddyEquipment,
} from "../shared/buddy-combat";
import { isBuddyId } from "../shared/buddy-progression";
import { RELOAD_CLOSE, SCREEN_VERSION } from "../shared/screen-version";
import { validStage } from "../shared/stages";
import { EquipmentCache } from "../shared/state-wire";
import { restoreStateTuples } from "../shared/state-tuples";
import { StateChunkReceiver } from "./state-chunk-receiver";
import { ConnectionDiagnostics } from "./connection-diagnostics";
import { StateOmissionCache } from "./state-omissions";
import { StateDeltaReceiver } from "../shared/state-delta";
import { StateReceipt } from "./state-receipt";
import { InputWindow } from "./input-window";
import {
  NetworkInputLoop,
  type NetworkInputSource,
} from "./network-input-loop";
import type { RoomOptions } from "../shared/room-directory";
export interface Member {
  buddy?: BuddyEquipment;
  id: string;
  name?: string;
  ready: boolean;
  connected: boolean;
  weapons?: Weapon[];
}
export interface NetworkSession {
  version: 1;
  endpoint: string;
  code: string;
  token: string;
  expiresAt?: number;
}
export const NETWORK_SESSION_KEY = "swarm-front-session";
export function clearNetworkSession() {
  try {
    sessionStorage.removeItem(NETWORK_SESSION_KEY);
  } catch {
    // Navigation/socket cleanup still works when storage is unavailable.
  }
  try {
    localStorage.removeItem(NETWORK_SESSION_KEY);
  } catch {
    /* Keep cleanup best-effort. */
  }
}
export function loadNetworkSession(
  storage?: Pick<Storage, "getItem" | "removeItem">,
): NetworkSession | null {
  if (!storage) {
    try {
      const inTab = loadNetworkSession(sessionStorage);
      if (inTab) return inTab;
      const saved = loadNetworkSession(localStorage);
      return saved?.expiresAt ? saved : null;
    } catch {
      return null;
    }
  }
  try {
    const value = JSON.parse(storage.getItem(NETWORK_SESSION_KEY) ?? "null");
    if (
      value?.version !== 1 ||
      typeof value.endpoint !== "string" ||
      !/^https?:\/\/[^\s]+$/.test(value.endpoint) ||
      !/^[a-f0-9]{32}$/.test(value.code) ||
      !/^[a-f0-9]{32}$/.test(value.token) ||
      (value.expiresAt !== undefined &&
        (!Number.isFinite(value.expiresAt) || value.expiresAt <= Date.now()))
    )
      throw new Error("invalid session");
    return value as NetworkSession;
  } catch {
    try {
      storage.removeItem(NETWORK_SESSION_KEY);
    } catch {
      // Storage may be unavailable; joining still works for the current page.
    }
    return null;
  }
}
/**
 * この画面が戦わせられない相棒を、受け取った時に外す。1人分の知らない名前で
 * 部屋の表示や戦闘の画面を丸ごと止めない。能力と判定はサーバー側にある。
 */
function withoutUnplayableBuddies(m: any) {
  if (Array.isArray(m.members))
    for (const p of m.members)
      if (typeof p?.buddy?.id === "string" && !isBuddyId(p.buddy.id))
        delete p.buddy;
  if (m.world && typeof m.world === "object") dropUnplayableBuddies(m.world);
}
export class Network {
  ws: WebSocket | undefined;
  id = "";
  token = "";
  code = "";
  roomId = "";
  roomName = "";
  roomListed: boolean | undefined;
  retry = 0;
  private rateLimitRetries = 0;
  closed = false;
  /** サーバーが、この画面は古いと判断して切断した。 */
  outdated = false;
  last = 0;
  members: Member[] = [];
  stage = 1;
  preparing = false;
  assetReady = false;
  preparationGeneration = 0;
  playerName = DEFAULT_PLAYER_NAME;
  messages: ChatMessage[] = [];
  onChat: () => void = () => {};
  onWorld: (w: World, firstState: boolean) => void = () => {};
  onLobby: () => void = () => {};
  onStatus: (s: string, fatal: boolean) => void = () => {};
  ready: () => void = () => {};
  timer: ReturnType<typeof setInterval>;
  equip: Weapon[] = [];
  buddy: BuddyEquipment | null = null;
  private chunks: StateChunkReceiver | undefined;
  readonly diagnostics = new ConnectionDiagnostics();
  private inputAt = -Infinity;
  private pendingInput: Input | undefined;
  private usesInputAck = false;
  private inFlightInputs: number[] = [];
  private inputWindow = new InputWindow();
  private inputLoop = new NetworkInputLoop(
    (input) => this.input(input),
    () => this.discardPendingInput(),
    (lag) => this.diagnostics.scheduling(lag),
  );
  private stateReceipt = new StateReceipt(() =>
    this.send({ type: "stateAck" }),
  );
  constructor(public endpoint: string) {
    this.timer = setInterval(() => {
      if (this.ws?.readyState === 1 && this.id) this.send({ type: "ping" });
      if (this.ws?.readyState === 1 && Date.now() - this.last > 12000)
        this.ws.close();
    }, 5000);
  }
  async create(
    turnstileToken: string,
    localCreationKey = "",
    options?: RoomOptions,
  ) {
    const headers: Record<string, string> = {};
    if (turnstileToken) headers["X-Turnstile-Token"] = turnstileToken;
    if (localCreationKey) headers["X-Room-Creation-Key"] = localCreationKey;
    const res = await fetch(`${this.endpoint}/rooms`, {
      method: "POST",
      headers,
      body: options ? JSON.stringify(options) : undefined,
      redirect: "error",
      signal: AbortSignal.timeout(7000),
    });
    if (!res.ok)
      throw new Error(
        (await res.json()).error ?? "通信サーバーに接続できません",
      );
    return (await res.json()).code as string;
  }
  connect(code: string, token = "") {
    const previousSocket = this.ws;
    this.ws = undefined;
    this.diagnostics.reset();
    if (this.code !== code || !token) this.rateLimitRetries = 0;
    this.chunks?.close();
    this.inputLoop.stop();
    this.stateReceipt.configure(false);
    try {
      if (previousSocket && previousSocket.readyState < 2)
        previousSocket.close(1000, "接続先を切り替えます");
    } catch {
      // The replacement connection must still be allowed to start.
    }
    this.roomListed = undefined;
    if (this.code !== code) {
      this.messages = [];
      this.members = [];
      this.assetReady = false;
    }
    this.assetReady = false;
    this.code = code;
    this.token = token;
    this.closed = false;
    this.last = Date.now();
    const ws = new WebSocket(
      `${this.endpoint.replace(/^http/, "ws")}/rooms/${code}`,
    );
    this.ws = ws;
    this.inputAt = -Infinity;
    this.pendingInput = undefined;
    this.usesInputAck = false;
    this.inFlightInputs = [];
    this.inputWindow.configure(false);
    const delta = new StateDeltaReceiver();
    const equipmentCache = new EquipmentCache();
    const omissionCache = new StateOmissionCache();
    const chunks = new StateChunkReceiver(() => {
      if (!this.closed && this.ws === ws && ws.readyState === 1) {
        this.inputLoop.stop();
        this.stateReceipt.configure(false);
        ws.close(1000, "戦況データを再取得します");
      }
    });
    this.chunks = chunks;
    let welcomed = false;
    let firstState = true;
    let rateLimited = false;
    const timeout = setTimeout(() => {
      if (!welcomed && !this.closed && this.ws === ws) {
        ws.close();
        this.onStatus("接続がタイムアウトしました。装備画面に戻れます", false);
      }
    }, 7000);
    ws.onopen = () => {
      if (this.closed || this.ws !== ws) return;
      this.send({
        type: "hello",
        screen: SCREEN_VERSION,
        equipmentCache: 1,
        stateOmissions: 1,
        stateTuples: 2,
        pleatPose: 1,
        stateChunks: 1,
        stateChunkBudget: 1,
        stateFlow: 1,
        stateDelta: 1,
        inputReceipt: 1,
        networkTiming: 1,
        name: this.playerName,
        ...(this.token ? { token: this.token } : {}),
      });
    };
    ws.onmessage = (e) => {
      if (this.closed || this.ws !== ws) return;
      this.last = Date.now();
      const processingStarted = performance.now();
      let m: any; // Parsed data still passes the existing runtime guards below.
      try {
        // Framing owns the unchanged per-message cap and clears corrupt assembly.
        m = chunks.read(e.data);
        if (m === undefined) return;
        try {
          m = delta.decode(m);
        } catch {
          chunks.reject();
          return;
        }
        if (!restoreStateTuples(m)) return;
        if (!m || typeof m !== "object" || typeof m.type !== "string") return;
        if (
          m.type === "welcome" &&
          (typeof m.id !== "string" || typeof m.token !== "string")
        )
          return;
        if (m.type === "state" || m.type === "lobby")
          withoutUnplayableBuddies(m);
        if (
          (m.type === "state" || m.type === "lobby") &&
          (!Number.isSafeInteger(m.preparationGeneration) ||
            m.preparationGeneration < 0 ||
            !Array.isArray(m.members) ||
            !m.members.every(
              (p: Member) =>
                p &&
                typeof p.id === "string" &&
                typeof p.connected === "boolean" &&
                typeof p.ready === "boolean" &&
                (p.buddy === undefined || validBuddyEquipment(p.buddy)),
            ))
        )
          return;
        if (
          m.type === "state" &&
          (!m.world ||
            !["battle", "victory", "defeat"].includes(m.world.phase) ||
            !Array.isArray(m.world.players) ||
            !Array.isArray(m.world.enemies))
        )
          return;
        if (
          (m.type === "error" || m.type === "notice") &&
          typeof m.reason !== "string"
        )
          return;
      } catch {
        return;
      }
      if (
        m.type === "state" &&
        !equipmentCache.restore(m.world, m.equipmentCached === true)
      ) {
        ws.close(); // A fresh connection always starts with complete equipment.
        return;
      }
      if (m.type === "state" || m.type === "lobby") {
        if (this.preparationGeneration !== m.preparationGeneration) {
          this.preparationGeneration = m.preparationGeneration;
          this.assetReady = false;
        }
      }
      if (m.type === "welcome") {
        welcomed = true;
        clearTimeout(timeout);
        this.id = m.id;
        this.usesInputAck = m.inputAck === true;
        this.stateReceipt.configure(
          m.stateFlow === true,
          m.inputReceipt === true,
        );
        // Keep a bounded window without starving a healthy uplink while
        // receipt ACKs share a slow snapshot downlink. Server expiry stays 250ms.
        this.inputWindow.configure(m.stateFlow === true);
        this.roomId = typeof m.roomId === "string" ? m.roomId : "";
        this.roomName = typeof m.roomName === "string" ? m.roomName : "";
        this.roomListed = typeof m.listed === "boolean" ? m.listed : undefined;
        this.token = m.token;
        // Keep identity in this tab across reloads. Never put the token in URLs or logs.
        try {
          const stored = JSON.stringify({
            version: 1,
            endpoint: this.endpoint,
            code: this.code,
            token: this.token,
            expiresAt: Date.now() + 60 * 60 * 1000,
          } satisfies NetworkSession);
          sessionStorage.setItem(NETWORK_SESSION_KEY, stored);
          localStorage.setItem(NETWORK_SESSION_KEY, stored);
        } catch {
          // A blocked/full session store must not break the live connection.
        }
        this.onStatus("接続済み", false);
        this.send({
          type: "equip",
          weapons: this.equip,
          buddy: this.buddy,
          ready: !this.preparing && this.assetReady,
          stage: this.stage,
          preparationGeneration: this.preparationGeneration,
        });
        this.ready();
        if (!this.closed && this.ws === ws && ws.readyState === 1)
          this.inputLoop.start();
      } else if (m.type === "state") {
        const connection = this.diagnostics.read();
        const delayedState =
          (connection.stateAgeMs ?? 0) > 200 ||
          (connection.roundTripMs ?? 0) > 200;
        this.diagnostics.state();
        this.diagnostics.server(m.networkTiming);
        const applied = m.world.players.find(
          (p: { id: string }) => p.id === this.id,
        )?.ack;
        this.retry = 0;
        this.stateReceipt.receive(m.stateId, delayedState);
        if (this.usesInputAck && Number.isSafeInteger(m.inputAck)) {
          this.inputWindow.acknowledge(m.inputAck, m.inputReceivedAt);
          this.diagnostics.receipt(m.inputAck);
          this.inFlightInputs = this.inFlightInputs.filter(
            (seq) => seq > m.inputAck,
          );
        }
        this.diagnostics.applied(applied);
        if (validStage(m.stage) && this.stage !== m.stage) {
          this.stage = m.stage;
          this.assetReady = false;
        }
        this.members = m.members;
        omissionCache.restore(m.world, m.omitted);
        this.onWorld(m.world, firstState);
        this.diagnostics.processed(performance.now() - processingStarted);
        firstState = false;
      } else if (m.type === "lobby") {
        this.retry = 0;
        if (validStage(m.stage) && this.stage !== m.stage) {
          this.stage = m.stage;
          this.assetReady = false;
        }
        this.members = m.members;
        this.onLobby();
      } else if (m.type === "chatHistory" && Array.isArray(m.messages)) {
        this.messages = m.messages
          .filter(isChatMessage)
          .slice(-CHAT_HISTORY_LIMIT);
        this.onChat();
      } else if (m.type === "chat" && isChatMessage(m.message)) {
        if (!this.messages.some((entry) => entry.id === m.message.id))
          this.messages = [...this.messages, m.message].slice(
            -CHAT_HISTORY_LIMIT,
          );
        this.onChat();
      } else if (m.type === "error") {
        if (m.code === 4008 && this.token && this.rateLimitRetries < 2) {
          rateLimited = true;
          this.inputLoop.stop();
          this.stateReceipt.configure(false);
          return; // The close event starts bounded recovery without replaying input.
        }
        chunks.close();
        this.inputLoop.stop();
        this.stateReceipt.configure(false);
        this.closed = true;
        try {
          clearNetworkSession();
        } catch {
          // The fatal server response is still shown when storage is unavailable.
        }
        this.onStatus(m.reason, true);
      } else if (
        m.type === "inputReceipt" &&
        this.usesInputAck &&
        Number.isSafeInteger(m.inputAck)
      ) {
        this.inputWindow.acknowledge(m.inputAck, m.inputReceivedAt);
        this.inFlightInputs = this.inFlightInputs.filter(
          (seq) => seq > m.inputAck,
        );
        this.diagnostics.receipt(m.inputAck);
      } else if (m.type === "pong") this.diagnostics.pong();
      else if (m.type === "notice") this.onStatus(m.reason, false);
    };
    ws.onclose = (e) => {
      chunks.close();
      clearTimeout(timeout);
      if (this.closed || this.ws !== ws) return;
      this.inputLoop.stop();
      this.stateReceipt.configure(false);
      // The 4008 close frame can be lost (1006) after its error body arrived.
      const recoverRateLimit =
        (e.code === 4008 || (rateLimited && e.code < 4000)) &&
        !!this.token &&
        this.rateLimitRetries < 2;
      if (recoverRateLimit) this.rateLimitRetries++;
      if (e.code >= 4000 && !recoverRateLimit) {
        this.closed = true;
        this.outdated = e.code === RELOAD_CLOSE;
        this.onStatus(
          e.reason || "復帰できません。装備画面へ戻ってください",
          true,
        );
        return;
      }
      if (this.retry >= 5) {
        this.closed = true;
        this.onStatus("復帰できませんでした。装備画面へ戻ってください", true);
        return;
      }
      const wait = Math.max(
        recoverRateLimit ? 1000 : 0,
        [500, 1000, 2000, 4000, 6000][this.retry++],
      );
      this.onStatus(
        `通信切断 · 再接続 ${this.retry}/5（未確定品は勝利まで保存されません）`,
        false,
      );
      setTimeout(() => {
        if (!this.closed && this.ws === ws) this.connect(code, this.token);
      }, wait);
    };
    ws.onerror = () => {
      if (this.ws === ws) this.inputLoop.stop();
    };
  }
  send(value: unknown) {
    if (this.ws?.readyState === 1) {
      this.ws.send(JSON.stringify(this.stateReceipt.attach(value)));
      if (
        value &&
        typeof value === "object" &&
        "type" in value &&
        value.type === "ping"
      )
        this.diagnostics.ping();
    }
  }
  setInputSource(source?: NetworkInputSource) {
    this.inputLoop.setInputSource(source);
  }
  discardPendingInput() {
    // 中断前の未送信タップだけ破棄。送信済み入力のack待ちと送信間隔は維持する。
    this.pendingInput = undefined;
  }
  input(input: Input) {
    if (this.ws?.readyState !== 1) return;
    this.diagnostics.sampled(input.seq);
    const pending = this.pendingInput;
    this.pendingInput = {
      ...input,
      reload: input.reload || !!pending?.reload,
      swap: input.swap || !!pending?.swap,
      dodge: input.dodge || !!pending?.dodge,
      jump: input.jump || !!pending?.jump,
      buddySkill: input.buddySkill || !!pending?.buddySkill,
      // Held state is always the newest sample, never a latched tap.
      buddyCharge: input.buddyCharge === true,
    };
    const now = performance.now();
    // Rendering stalls must not produce a burst of catch-up packets. Keep taps.
    if (
      now - this.inputAt < 50 ||
      this.ws.bufferedAmount > 4096 ||
      (this.usesInputAck &&
        this.inFlightInputs.length >= this.inputWindow.limit)
    )
      return;
    this.diagnostics.sent(this.pendingInput.seq, this.inFlightInputs.length);
    this.send({ type: "input", input: this.pendingInput });
    if (this.usesInputAck) {
      this.inFlightInputs.push(this.pendingInput.seq);
      this.inputWindow.sent(this.pendingInput.seq);
    }
    this.inputAt = now;
    this.pendingInput = undefined;
  }
  equipment(weapons: Weapon[], buddy: BuddyEquipment | null = this.buddy) {
    if (buddy !== null && !validBuddyEquipment(buddy))
      throw Error("バディ装備が不正です");
    this.equip = weapons;
    this.buddy = buddy === null ? null : { ...buddy };
    this.assetReady = false;
    this.send({
      type: "equip",
      weapons,
      buddy: this.buddy,
      ready: !this.preparing && this.assetReady,
      stage: this.stage,
      preparationGeneration: this.preparationGeneration,
    });
  }
  preparation(preparing: boolean) {
    this.preparing = preparing;
    this.send({
      type: "ready",
      ready: !preparing && this.assetReady,
      stage: this.stage,
      preparationGeneration: this.preparationGeneration,
    });
  }
  setAssetReady(ready: boolean, generation = this.preparationGeneration) {
    if (generation !== this.preparationGeneration) return;
    this.assetReady = ready;
    this.send({
      type: "ready",
      ready: ready && !this.preparing,
      stage: this.stage,
      preparationGeneration: this.preparationGeneration,
    });
  }
  setPlayerName(name: string) {
    this.playerName = normalizePlayerName(name) || DEFAULT_PLAYER_NAME;
    if (this.id) this.send({ type: "profile", name: this.playerName });
  }
  private chatSentAt = 0;
  sendChat(text: string): boolean {
    const normalized = normalizeChatText(text);
    if (
      !normalized ||
      !this.id ||
      this.closed ||
      this.ws?.readyState !== 1 ||
      Date.now() - this.chatSentAt < 1100
    )
      return false;
    this.chatSentAt = Date.now();
    this.send({ type: "chat", text: normalized });
    return true;
  }
  close() {
    this.diagnostics.reset();
    this.chunks?.close();
    this.chunks = undefined;
    this.inputLoop.close();
    this.stateReceipt.configure(false);
    this.closed = true;
    clearInterval(this.timer);
    this.ws?.close(1000, "退出");
    clearNetworkSession();
  }
}
