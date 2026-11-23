/** 管制AIは分類を問わず最新の要求1本を優先し、準備完了も世代で照合する。 */
import {
  controlVoiceLine,
  type ControlVoiceLine,
  type ControlVoiceSet,
} from "./control-voice-lines";
import { shouldPlayVoice } from "./voice-frequency";
import {
  LMF_CONTROL_VOICES,
  LMF_VOICE_NAMES,
  isLmfControlVoice,
} from "./lmf-voices";
import {
  hasVoicePurchase,
  localVoiceStorage,
  type VoiceStorage,
} from "./voice-purchases";

export const ORIGINAL_CONTROL_VOICES = ["hiromi", "hiyori", "yoko"] as const;
export const CONTROL_VOICES = [
  ...ORIGINAL_CONTROL_VOICES,
  ...LMF_CONTROL_VOICES,
] as const;
export type ControlVoiceId = (typeof CONTROL_VOICES)[number];
/** 既定の管制AIはヒロミ（本人決定）。 */
export const DEFAULT_CONTROL_VOICE: ControlVoiceId = "hiromi";
export const CONTROL_VOICE_STORAGE_KEY = "swarm-front-control-voice-v1";
/** フォルダの版。録り直したら上書きせず版を上げる（Service Worker のキャッシュ対策）。 */
export const CONTROL_VOICE_SET_VERSION: Record<ControlVoiceSet, number> = {
  tutorial: 1,
  control: 1,
};
/** セットごとに収録済みの声。台詞の収録範囲が限られる場合は台詞側で指定する。 */
export const CONTROL_VOICE_SET_VOICES: Record<
  ControlVoiceSet,
  readonly ControlVoiceId[]
> = {
  tutorial: ORIGINAL_CONTROL_VOICES,
  control: CONTROL_VOICES,
};
/** 選択中の声が収録されていない場合に使う声。null なら代替せず無音にする。 */
export const CONTROL_VOICE_FALLBACK: ControlVoiceId | null = "hiromi";

/** そのセットで実際に鳴らす声。収録が無く代替も無ければ undefined。 */
export function voiceForSet(
  set: ControlVoiceSet,
  voice: ControlVoiceId,
  available: Record<
    ControlVoiceSet,
    readonly ControlVoiceId[]
  > = CONTROL_VOICE_SET_VOICES,
  fallback: ControlVoiceId | null = CONTROL_VOICE_FALLBACK,
): ControlVoiceId | undefined {
  if (available[set].includes(voice)) return voice;
  return fallback && available[set].includes(fallback) ? fallback : undefined;
}

/**
 * 台詞キー `voice-<set>-<voice>-v<N>/<clip>`。
 * 音声は公開物に同梱せず、設定からダウンロードした声のパック（control-voice-packs.ts）の目次をこのキーで引く。
 */
export function controlVoicePath(
  line: Pick<ControlVoiceLine, "id" | "set" | "voices">,
  voice: ControlVoiceId,
) {
  const available = line.voices && {
    ...CONTROL_VOICE_SET_VOICES,
    [line.set]: line.voices,
  };
  const actual = voiceForSet(line.set, voice, available) ?? voice;
  return `voice-${line.set}-${actual}-v${CONTROL_VOICE_SET_VERSION[line.set]}/${line.id}`;
}

export const isControlVoice = (v: unknown): v is ControlVoiceId =>
  CONTROL_VOICES.includes(v as ControlVoiceId);

/** 声の表示名。 */
export const CONTROL_VOICE_NAMES: Record<ControlVoiceId, string> = {
  ...LMF_VOICE_NAMES,
  hiromi: "ヒロミ",
  hiyori: "ヒヨリ",
  yoko: "ヨウコ",
};
/** 最初から選べる声。ほかの声は配布や購入で解放する。 */
export const CONTROL_VOICE_INITIAL: readonly ControlVoiceId[] = ["hiromi"];
/** 解放済みの声（端末ごと・新キー。既存の保存キーには触れない）。 */
export const CONTROL_VOICE_UNLOCK_KEY = "swarm-front-control-voice-unlocks-v1";

function storedControlUnlocks(store: VoiceStorage | undefined) {
  try {
    const saved: unknown = JSON.parse(
      store?.getItem(CONTROL_VOICE_UNLOCK_KEY) ?? "[]",
    );
    return Array.isArray(saved) ? saved.filter(isControlVoice) : [];
  } catch {
    return [];
  }
}

export function unlockedControlVoices(
  store = localVoiceStorage(),
): ControlVoiceId[] {
  return CONTROL_VOICES.filter((voice) => isControlVoiceUnlocked(voice, store));
}
export const isControlVoiceUnlocked = (
  voice: ControlVoiceId,
  store = localVoiceStorage(),
) =>
  CONTROL_VOICE_INITIAL.includes(voice) ||
  (isLmfControlVoice(voice)
    ? hasVoicePurchase(voice, store)
    : storedControlUnlocks(store).includes(voice));

/** 声を解放する（何度呼んでも同じ）。保存できなければ false。 */
export function unlockControlVoice(
  voice: ControlVoiceId,
  store = localVoiceStorage(),
) {
  if (!isControlVoice(voice) || !store) return false;
  try {
    if (CONTROL_VOICE_INITIAL.includes(voice)) return true;
    const current = storedControlUnlocks(store).filter(
      (v) => !CONTROL_VOICE_INITIAL.includes(v),
    );
    if (current.includes(voice)) return true;
    store.setItem(
      CONTROL_VOICE_UNLOCK_KEY,
      JSON.stringify([...current, voice]),
    );
    return true;
  } catch {
    return false;
  }
}

/** 端末ごとの選択。未保存・不正値・保存先なし・未解放の声は既定（ヒロミ）。 */
export function loadControlVoice(store = localVoiceStorage()): ControlVoiceId {
  try {
    const v = store?.getItem(CONTROL_VOICE_STORAGE_KEY);
    return isControlVoice(v) && isControlVoiceUnlocked(v, store)
      ? v
      : DEFAULT_CONTROL_VOICE;
  } catch {
    return DEFAULT_CONTROL_VOICE;
  }
}

export function saveControlVoice(
  voice: ControlVoiceId,
  store = localVoiceStorage(),
) {
  if (!isControlVoice(voice)) return false;
  try {
    store?.setItem(CONTROL_VOICE_STORAGE_KEY, voice);
    return !!store;
  } catch {
    return false;
  }
}

/** solo / multi / 共通 のタグで再生候補を絞る。協力の経路で入ったら multi。 */
export type ControlVoiceMode = "solo" | "multi";
export const lineMatchesMode = (
  line: Pick<ControlVoiceLine, "tag">,
  mode: ControlVoiceMode,
) => line.tag === "common" || line.tag === mode;

export type ControlVoiceResult =
  | "playing"
  | "queued"
  | "dropped"
  | "duplicate"
  | "filtered"
  | "disabled"
  | "unadopted"
  | "unknown"
  | "unavailable";

/** 実際の発音を担う口。Web Audio 側（audio.ts）とテストで差し替える。 */
export interface ControlVoiceBackend {
  /** 再生できる状態か（バッファ読み込み済み・音量0でない・コンテキスト稼働中）。 */
  ready(path: string): boolean;
  /** 保存済み音声だけを準備する。新しい要求が来れば結果は採用しない。 */
  prepare?(line: ControlVoiceLine, voice: ControlVoiceId): Promise<void>;
  /** 再生を始め、止める関数を返す。終わったら onEnded を1回呼ぶ。 */
  start(path: string, onEnded: () => void, line: ControlVoiceLine): () => void;
}

export class ControlVoiceQueue {
  voice: ControlVoiceId;
  enabled = true;
  mode: ControlVoiceMode = "solo";
  private playing?: { line: ControlVoiceLine; stop: () => void };
  private pending?: { line: ControlVoiceLine };
  private generation = 0;
  private recent?: { id: string; at: number };
  private readonly now: () => number;
  private readonly lookup: (id: string) => ControlVoiceLine | undefined;
  constructor(
    private readonly backend: ControlVoiceBackend,
    options: {
      voice?: ControlVoiceId;
      enabled?: boolean;
      now?: () => number;
      /** 台詞定義の参照先（既定は定義表）。 */
      lines?: (id: string) => ControlVoiceLine | undefined;
    } = {},
  ) {
    this.enabled = options.enabled ?? true;
    this.voice = options.voice ?? DEFAULT_CONTROL_VOICE;
    this.now = options.now ?? (() => performance.now());
    this.lookup = options.lines ?? controlVoiceLine;
  }
  get current() {
    return this.playing?.line.id;
  }
  get waiting() {
    return this.pending?.line.id;
  }
  path(line: ControlVoiceLine) {
    return controlVoicePath(line, this.voice);
  }
  /** 台詞IDで再生を要求する。結果は再生状態の判断に使える。 */
  request(id: string, allowAudio = true): ControlVoiceResult {
    const line = this.lookup(id);
    if (!line) return "unknown";
    if (line.blocked) return "disabled";
    if (!line.adopted) return "unadopted";
    if (!lineMatchesMode(line, this.mode)) return "filtered";
    if (
      this.playing?.line.id === id ||
      this.pending?.line.id === id ||
      (this.recent?.id === id && this.now() - this.recent.at < 250)
    )
      return "duplicate";
    if (!allowAudio || !this.enabled) return "unavailable";
    if (!shouldPlayVoice("control", line)) return "filtered";
    this.stop();
    if (this.backend.ready(this.path(line))) return this.begin(line);
    if (!this.backend.prepare) return "unavailable";
    const generation = this.generation;
    this.pending = { line };
    void this.backend
      .prepare(line, this.voice)
      .then(() => {
        if (generation !== this.generation) return;
        this.pending = undefined;
        if (
          this.enabled &&
          lineMatchesMode(line, this.mode) &&
          this.backend.ready(this.path(line))
        )
          this.begin(line);
      })
      .catch(() => {
        if (generation === this.generation) this.pending = undefined;
      });
    return "queued";
  }
  /** 非同期の準備完了で再生するため、フレーム待ちは不要。 */
  tick() {}
  /** 明示的な停止・非表示・無音化では準備待ちも取り消す。画面遷移では呼ばない。 */
  stop() {
    this.generation++;
    this.pending = undefined;
    this.halt();
  }
  private halt() {
    const playing = this.playing;
    this.playing = undefined;
    playing?.stop();
  }
  private begin(line: ControlVoiceLine): ControlVoiceResult {
    // 準備待ちの間に変わった発言頻度も適用する。
    if (!shouldPlayVoice("control", line)) return "filtered";
    this.recent = { id: line.id, at: this.now() };
    let stop = () => {};
    const entry = { line, stop: () => stop() };
    this.playing = entry;
    try {
      stop = this.backend.start(
        this.path(line),
        () => {
          if (this.playing !== entry) return;
          this.recent = { id: line.id, at: this.now() };
          this.playing = undefined;
        },
        line,
      );
    } catch {
      if (this.playing === entry) this.playing = undefined;
      return "unavailable";
    }
    return this.playing === entry ? "playing" : "dropped";
  }
}
