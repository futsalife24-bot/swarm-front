import { afterEach, expect, it, vi } from "vitest";
import { FrontNetwork } from "../src/client/front-network";
import { Network } from "../src/client/network";

class Socket {
  static all: Socket[] = [];
  readyState = 0;
  bufferedAmount = 0;
  sent: unknown[] = [];
  closes = 0;
  onopen?: () => void;
  onmessage?: (event: { data: string }) => void;
  onclose?: (event: { code: number; reason: string }) => void;

  constructor(_url: string) {
    Socket.all.push(this);
  }

  open() {
    this.readyState = 1;
    this.onopen?.();
  }

  send(message: string) {
    this.sent.push(JSON.parse(message));
  }

  close() {
    this.closes++;
    this.readyState = 2; // Close handshake may finish after the next connection opens.
  }

  disconnect(code = 1006) {
    this.readyState = 3;
    this.onclose?.({ code, reason: "" });
  }

  receive(message: unknown) {
    this.onmessage?.({ data: JSON.stringify(message) });
  }
}

const networks: (Network | FrontNetwork)[] = [];
afterEach(() => {
  networks.splice(0).forEach((network) => network.close());
  Socket.all = [];
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function setup(front: boolean) {
  vi.useFakeTimers();
  const data = new Map<string, string>();
  const storage = {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => data.set(key, value),
    removeItem: (key: string) => data.delete(key),
  };
  vi.stubGlobal("sessionStorage", storage);
  vi.stubGlobal("localStorage", storage);
  vi.stubGlobal("WebSocket", Socket);
  const network = front
    ? new FrontNetwork("http://localhost:8789")
    : new Network("http://localhost:8789");
  networks.push(network);
  const status = vi.fn();
  network.onStatus = status;
  return { network, status };
}

function welcome(socket: Socket, front: boolean) {
  socket.open();
  socket.receive({
    type: "welcome",
    id: "member",
    token: "a".repeat(32),
    ...(front
      ? {
          ruleset: "front-v1",
          frontOpening: 2,
          frontSurvivalBuild: 1,
          expiresAt: Date.now() + 60000,
        }
      : {}),
  });
}

it.each([false, true])(
  "部屋の接続を切り替えると古いsocketとタイムアウトが新しい接続を妨げない（front=%s）",
  (front) => {
    const { network, status } = setup(front);
    network.connect("a".repeat(32));
    const old = Socket.all[0];
    network.connect("b".repeat(32));
    const current = Socket.all[1];
    expect(old.closes).toBe(1);
    welcome(current, front);
    vi.advanceTimersByTime(7100);
    expect(status).toHaveBeenLastCalledWith("接続済み", false);
    expect(Socket.all).toHaveLength(2);
    old.disconnect();
    vi.advanceTimersByTime(6500);
    expect(Socket.all).toHaveLength(2);
  },
);

it("通常協力も送信頻度4008から有限回だけ復帰する", () => {
  const { network, status } = setup(false);
  network.connect("a".repeat(32));
  let socket = Socket.all[0];
  welcome(socket, false);
  for (let attempt = 1; attempt <= 2; attempt++) {
    socket.receive({ type: "error", code: 4008, reason: "送信頻度の上限" });
    socket.disconnect(4008);
    vi.advanceTimersByTime(1000);
    expect(Socket.all).toHaveLength(attempt + 1);
    socket = Socket.all.at(-1)!;
    welcome(socket, false);
    expect(socket.sent).toContainEqual(
      expect.objectContaining({ type: "hello", token: "a".repeat(32) }),
    );
  }
  socket.receive({ type: "error", code: 4008, reason: "送信頻度の上限" });
  socket.disconnect(4008);
  vi.advanceTimersByTime(6500);
  expect(Socket.all).toHaveLength(3);
  expect(status).toHaveBeenLastCalledWith("送信頻度の上限", true);
});

it.each([false, true])(
  "切断後は同じ参加者として一度だけ再接続する（front=%s）",
  (front) => {
    const { network } = setup(front);
    network.connect("a".repeat(32));
    welcome(Socket.all[0], front);
    Socket.all[0].disconnect();
    vi.advanceTimersByTime(500);
    expect(Socket.all).toHaveLength(2);
    const retry = Socket.all[1];
    welcome(retry, front);
    expect(retry.sent).toContainEqual(
      expect.objectContaining({ type: "hello", token: "a".repeat(32) }),
    );
    vi.advanceTimersByTime(6500);
    expect(Socket.all).toHaveLength(2);
  },
);

const rateLimited = { type: "error", code: 4008, reason: "送信頻度の上限" };

function lobby(socket: Socket) {
  socket.receive({
    type: "lobby",
    stage: 1,
    preparationGeneration: 0,
    members: [],
  });
}

it.each([
  [false, [1006, 1006]],
  [true, [1006, 1006]],
  [false, [4008, 1006]],
  [true, [4008, 1006]],
  [false, [1006, 4008]],
  [true, [1006, 4008]],
])(
  "4008本文の後の切断コードが何でも復帰は合計2回まで（front=%s, 切断=%j）",
  (front, codes) => {
    const { network, status } = setup(front);
    network.connect("a".repeat(32));
    let socket = Socket.all[0];
    for (const [index, code] of codes.entries()) {
      welcome(socket, front);
      lobby(socket); // 通常の再接続回数は、復帰成功のたび0へ戻る。
      // 同じ接続で本文が重複しても1回と数える。
      socket.receive(rateLimited);
      socket.receive(rateLimited);
      socket.disconnect(code);
      vi.advanceTimersByTime(1000);
      expect(Socket.all).toHaveLength(index + 2);
      socket = Socket.all.at(-1)!;
    }
    welcome(socket, front);
    expect(socket.sent).toContainEqual(
      expect.objectContaining({ type: "hello", token: "a".repeat(32) }),
    );
    lobby(socket);
    socket.receive(rateLimited);
    socket.disconnect(1006);
    vi.advanceTimersByTime(10000);
    expect(Socket.all).toHaveLength(3);
    expect(status).toHaveBeenLastCalledWith("送信頻度の上限", true);
  },
);

it.each([false, true])(
  "4008本文のない1006は送信頻度の復帰回数に数えない（front=%s）",
  (front) => {
    const { network, status } = setup(front);
    network.connect("a".repeat(32));
    const drop = (limited: boolean, wait: number) => {
      const socket = Socket.all.at(-1)!;
      const count = Socket.all.length;
      welcome(socket, front);
      lobby(socket);
      if (limited) socket.receive(rateLimited);
      socket.disconnect(1006);
      vi.advanceTimersByTime(wait - 1);
      expect(Socket.all).toHaveLength(count);
      vi.advanceTimersByTime(1);
      expect(Socket.all).toHaveLength(count + 1);
    };
    drop(true, 1000);
    // 前の接続の4008は引き継がず、通常切断は500msで復帰し続ける。
    for (let i = 0; i < 4; i++) drop(false, 500);
    drop(true, 1000);
    drop(false, 500);
    expect(status).not.toHaveBeenCalledWith(expect.anything(), true);
  },
);

it.each([false, true])(
  "4008本文の後でも認証等の4001切断は復帰しない（front=%s）",
  (front) => {
    const { network, status } = setup(front);
    network.connect("a".repeat(32));
    welcome(Socket.all[0], front);
    Socket.all[0].receive(rateLimited);
    Socket.all[0].disconnect(4001);
    vi.advanceTimersByTime(10000);
    expect(Socket.all).toHaveLength(1);
    expect(status).toHaveBeenLastCalledWith(expect.any(String), true);
  },
);
