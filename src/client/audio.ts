import {
  isVoiceRate,
  loadVoiceRate,
  saveVoiceRate,
  type VoiceRate,
} from "./voice-rate";
import {
  CONTROL_VOICE_ENABLED_KEY,
  loadVoiceEnabled,
} from "./control-voice-enabled";
import { isControlVoiceUnlocked } from "./control-voice";
import { loadControlVoiceVolume } from "./control-voice-volume";
import { backgroundMusic } from "./bgm";
import { CombatAudio } from "./combat-audio";
import {
  combatCueGain,
  KILL_FEEL,
  killVoiceCap,
  killVoiceCount,
} from "./kill-feel";
import {
  SoldierVoice,
  SOLDIER_VOICES,
  SOLDIER_PATH,
  loadSoldierVoice,
  soldierVoiceClip,
  type SoldierClip,
  type SoldierVoiceId,
} from "./soldier-voice";
import type { World } from "../shared/game";
import {
  AnomalyVoice,
  ANOMALY_VOICE_KEYS,
  ANOMALY_VOICE_PATH,
} from "./anomaly-voice";
import {
  ControlVoiceQueue,
  controlVoicePath,
  lineMatchesMode,
  loadControlVoice,
  saveControlVoice,
  type ControlVoiceId,
} from "./control-voice";
import {
  controlVoiceLine,
  controlVoiceIdsForScene,
  playableLine,
  type ControlVoiceScene,
  type ControlVoiceLine,
} from "./control-voice-lines";
import { shouldPlayVoice } from "./voice-frequency";
import { ControlAnnouncer } from "./control-announcer";
import {
  controlVoicePacks,
  packVoiceOfKey,
  soldierVoicePacks,
  type ControlVoicePacks,
} from "./control-voice-packs";
import type { VoicePackRole } from "./control-voice-pack-catalog";
import {
  isLmfControlVoice,
  isLmfSoldierVoice,
  type LmfControlVoiceId,
  type LmfSoldierVoiceId,
} from "./lmf-voices";
import { hasVoicePurchase, type VoiceStorage } from "./voice-purchases";
import {
  VOICE_SHORT_ENEMY_THRESHOLD,
  VoiceClipResolver,
  type VoiceVariations,
} from "./voice-clip-resolver";
const LEVELS: Record<string, number> = {
  ...Object.fromEntries(ANOMALY_VOICE_KEYS.map((key) => [key, 0.24])),
  rifle: 0.62,
  shotgun: 0.8,
  rocket: 0.75,
  burst: 0.7,
  rocketBurst: 0.7,
  impact: 0.24,
  impactShell: 0.24,
  impactHard: 0.24,
  impactSoft: 0.24,
  reload: 0.28,
  ready: 0.32,
  switch: 0.32,
  equip: 0.36,
  unequip: 0.3,
  menu: 0.14,
  dodge: 0.4,
  hurt: 0.42,
  melee: 0.5,
  spit: 0.4,
  acid: 0.3,
  stake: 0.48,
  laser: 0.56,
  charge: 0.28,
  warning: 0.18,
  leap: 0.32,
  lunge: 0.4,
  land: 0.5,
  kill: 0.27,
  down: 0.4,
  revive: 0.35,
};
const BASE = `${import.meta.env.BASE_URL}assets/audio/se-v1/`;
const SELECTED = `${import.meta.env.BASE_URL}assets/audio/selected-v1/`;
const ROCKET_FINAL = `${import.meta.env.BASE_URL}assets/audio/rocket-final-v1/`;
const AR_HIT = `${import.meta.env.BASE_URL}assets/audio/ar-hit-v1/`;
/** 同じ key の効果音を1音にまとめる時間（秒）。命中音は少し長い。 */
const CUE_MERGE = 0.045,
  IMPACT_MERGE = 0.075;
/** 素材をまだ読めていないときに代わりに鳴らす短い音の長さ（秒）。 */
const CLICK_SECONDS = 0.035;
/** 効果音の再生速度。操作音などは一定、それ以外は毎回わずかに揺らす。 */
const playbackRate = (type: string, random: () => number = Math.random) =>
  ["menu", "equip", "unequip", "reload", "ready"].includes(type)
    ? 1
    : 0.975 + random() * 0.05;
/**
 * 自分の撃破音（専用の枠）の再生速度とクリック音に使う乱数。分布は Math.random と同じ一様分布。
 * 変更前に無かった音で Math.random を引くと、後に続く音（敵の声など）の再生速度、
 * つまり鳴り終わって共通の枠から外れる時刻が変更前とずれる。それを避けるため、専用の枠の音だけ別の列から引く。
 */
const ownKillRandom = (() => {
  let s = 0x2f6b4a91;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
})();
type Voice = AudioBufferSourceNode;
const isImpact = (type: string) =>
  type === "impact" ||
  ["impactShell", "impactHard", "impactSoft"].includes(type);
const clampVolume = (v: number) =>
  Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0;
export class Sound {
  context: AudioContext | undefined;
  private master?: GainNode;
  private controlMaster?: GainNode;
  private controlLevel?: number;
  private level = 0.35;
  private musicLevel = 1;
  private effectsLevel = 1;
  private buffers = new Map<string, AudioBuffer>();
  private bytes = new Map<string, ArrayBuffer>();
  private loading?: Promise<void>;
  private decoding?: Promise<void>;
  private last = new Map<string, number>();
  /** 自分の撃破音の1回分。start から KILL_FEEL.audio.mergeWindow の間の撃破数と予約済みの音数。 */
  private ownKillWindow = { start: -Infinity, kills: 0, voices: 0 };
  /**
   * 自分の撃破音と、その開始予定時刻。共通の枠（voices）とは別に持つので、共通の枠が埋まっても止められない。
   * 共通の枠には、変更前に自分の撃破音1音が入っていた時刻に、その1音と同じ作り方の無音の音源（席）だけを置く。
   * 席は変更前の1音と同じ順番で古い音を押し出し、変更前の1音と同じく、ブラウザの終了通知（onended）が届いたときに枠から外れる。
   * 鳴り終わる時刻（時計）と終了通知が届く時刻は同じではない。通知が遅れれば、その間は変更前と同じく枠を占める。
   */
  private ownKillVoices = new Map<AudioBufferSourceNode, number>();
  /** 共通の枠（同時32音）。入れた順に並ぶ。 */
  private voices = new Set<Voice>();
  private menuVoices = new Set<Voice>();
  private tracker = new CombatAudio();
  private soldier = new SoldierVoice();
  private anomaly = new AnomalyVoice();
  private anomalyVoices = new Set<AudioBufferSourceNode>();
  private speech?: AudioBufferSourceNode;
  private speechRun = "";
  private speechOwner = "";
  private soldierRequest = 0;
  private activeVoiceEnemies = 0;
  private active = false;
  private voiceSources = new Map<
    HTMLAudioElement,
    { role: VoicePackRole; play: () => void }
  >();
  private tutorialAudio?: () => void;
  private deferredControl?: string;
  private announcer = new ControlAnnouncer();
  /** 基礎訓練の間は兵士の掛け声を止める（tutorial-proposal §8-1 の3）。 */
  soldierVoiceEnabled = true;
  private voiceRates = {
    control: loadVoiceRate("control"),
    soldier: loadVoiceRate("soldier"),
  };
  private voicePreparing = new Map<string, Promise<void>>();
  private voiceClips = new VoiceClipResolver();
  private previewGeneration = 0;
  private preview?: { role: VoicePackRole; stop: () => void };
  readonly controlVoice: ControlVoiceQueue;
  get volume() {
    return this.level;
  }
  set volume(v: number) {
    this.level = clampVolume(v);
    this.syncVolumes();
  }
  get musicVolume() {
    return this.level * this.musicLevel;
  }
  get effectsVolume() {
    return this.level * this.effectsLevel;
  }
  get controlVoiceRate() {
    return this.voiceRates.control;
  }
  setControlVoiceRate(rate: VoiceRate) {
    this.setVoiceRate("control", rate);
  }
  get soldierVoiceRate() {
    return this.voiceRates.soldier;
  }
  setSoldierVoiceRate(rate: VoiceRate) {
    this.setVoiceRate("soldier", rate);
  }
  private setVoiceRate(role: VoicePackRole, rate: VoiceRate) {
    if (!isVoiceRate(rate)) return;
    this.voiceRates[role] = rate;
    saveVoiceRate(role, rate);
    for (const [source, { role: playingRole }] of this.voiceSources)
      if (playingRole === role) source.playbackRate = rate;
    if (role === "soldier" && this.speech)
      this.speech.playbackRate.value = rate;
  }
  get controlVoiceVolume() {
    return this.controlLevel ?? 1;
  }
  set controlVoiceVolume(value: number) {
    this.controlLevel = clampVolume(value);
    this.syncVolumes();
  }
  get controlOutputVolume() {
    return this.level * this.controlVoiceVolume;
  }
  setVolumes(volume: number, bgm = 1, se = 1) {
    // 初回だけ旧SE倍率を既定にする。以後のSE変更には追随させない。
    this.controlLevel ??= loadControlVoiceVolume(clampVolume(se));
    this.level = clampVolume(volume);
    this.musicLevel = clampVolume(bgm);
    this.effectsLevel = clampVolume(se);
    this.syncVolumes();
  }
  private syncVolumes() {
    backgroundMusic().volume = this.musicVolume;
    if (this.master && this.context)
      this.master.gain.setTargetAtTime(
        this.effectsVolume,
        this.context.currentTime,
        0.015,
      );
    if (this.controlMaster && this.context)
      this.controlMaster.gain.setTargetAtTime(
        this.controlOutputVolume,
        this.context.currentTime,
        0.015,
      );
    if (this.effectsVolume === 0) {
      this.stop(true);
      if (this.preview?.role === "soldier") this.stopControlPreview();
    }
    if (this.controlOutputVolume === 0) {
      this.controlVoice.stop();
      this.stopTutorialVoice();
    }
  }
  constructor(
    private readonly packs: ControlVoicePacks = controlVoicePacks,
    private readonly voiceStorage?: VoiceStorage,
    private readonly soldierPacks: ControlVoicePacks = soldierVoicePacks,
  ) {
    this.controlVoice = new ControlVoiceQueue(
      {
        ready: (path) =>
          !!this.controlMaster &&
          this.context?.state === "running" &&
          this.controlOutputVolume > 0 &&
          !document.hidden &&
          this.canUseControlVoice(this.controlVoice.voice) &&
          !!this.resolveVoicePath("control", path, this.controlVariants(path)),
        prepare: (line, voice) => {
          this.stopControlPreview();
          return this.prepareControlVoice([line.id], voice);
        },
        start: (key, onEnded, line) => {
          this.stopControlPreview();
          const path = this.resolveVoicePath(
            "control",
            key,
            this.controlVariants(key),
          );
          if (!path) throw Error("control voice not ready");
          const stop = this.startControl(path, line, onEnded);
          this.voiceClips.played(key, path);
          return stop;
        },
      },
      { voice: loadControlVoice(voiceStorage), enabled: loadVoiceEnabled() },
    );
    this.watchVoicePack("control", packs);
    this.watchVoicePack("soldier", soldierPacks);
    void this.preload();
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) {
        this.stop();
      } else this.restore();
    });
    if (typeof window !== "undefined") {
      window.addEventListener("pageshow", () => this.restore());
      window.addEventListener("focus", () => this.restore());
    }
    // 自動再開を拒否する端末でも、画面遷移なしの最初の操作で復旧する。
    for (const event of ["pointerdown", "touchend", "click", "keydown"])
      document.addEventListener(event, () => this.restore(), true);
  }
  private restore() {
    const context = this.context;
    if (!context || context.state === "closed" || document.hidden) return;
    const retry = () => {
      if (document.hidden || context.state !== "running") return;
      for (const { play } of this.voiceSources.values()) play();
    };
    if (context.state === "running") retry();
    else
      void context
        .resume()
        .then(retry)
        .catch(() => {});
  }
  preload() {
    if (this.loading) return this.loading;
    this.loading = Promise.all(
      [
        ...Object.keys(LEVELS),
        ...SOLDIER_VOICES.map((v) => `voice:${v.id}`),
      ].map(async (key) => {
        if (this.bytes.has(key)) return;
        try {
          const r = await fetch(
            key.startsWith("anomaly:")
              ? `${import.meta.env.BASE_URL}${ANOMALY_VOICE_PATH}${key.slice(8)}.wav`
              : key.startsWith("voice:")
                ? `${import.meta.env.BASE_URL}${SOLDIER_PATH}${key.slice(6)}.wav`
                : (key !== "impact" && isImpact(key)
                    ? AR_HIT
                    : key === "rocketBurst"
                      ? ROCKET_FINAL
                      : ["rifle", "shotgun"].includes(key)
                        ? SELECTED
                        : BASE) +
                  key +
                  ".wav",
          );
          if (!r.ok) throw Error(String(r.status));
          this.bytes.set(key, await r.arrayBuffer());
        } catch {
          /* A failed clip can be retried on the next user gesture. */
        }
      }),
    ).then(() => {
      this.loading = undefined;
    });
    return this.loading;
  }
  unlock() {
    backgroundMusic().unlock();
    try {
      if (!this.context) {
        this.context = new AudioContext();
        this.context.onstatechange = () => {
          if (this.context?.state !== "running") {
            this.resetSpeech();
            this.controlVoice.stop();
            if (this.preview?.role === "soldier") this.stopControlPreview();
          }
        };
        this.master = this.context.createGain();
        this.master.gain.value = this.effectsVolume;
        this.controlMaster = this.context.createGain();
        this.controlMaster.gain.value = this.controlOutputVolume;
        const compressor = this.context.createDynamicsCompressor();
        compressor.threshold.value = -12;
        compressor.knee.value = 12;
        compressor.ratio.value = 6;
        compressor.attack.value = 0.003;
        compressor.release.value = 0.16;
        // Leave headroom for short transients before the compressor reacts.
        const headroom = this.context.createGain();
        headroom.gain.value = 0.6;
        this.controlMaster.connect(compressor);
        this.master
          .connect(compressor)
          .connect(headroom)
          .connect(this.context.destination);
      }
      if (this.context.state !== "running") {
        this.resetSpeech();
        void this.context.resume().catch(() => {});
      }
      void this.load();
    } catch {
      /* Gameplay also works where Web Audio is unavailable. */
    }
  }
  async load(): Promise<void> {
    if (!this.context) return;
    if (this.decoding) {
      // 展開中に追加されたSEも、待たせた側で展開する。
      await this.decoding;
      if (
        [...this.bytes.keys()].every(
          (key) => key.startsWith("control:") || this.buffers.has(key),
        )
      )
        return;
      return this.load();
    }
    this.decoding = (async () => {
      await this.preload();
      await Promise.all(
        [...this.bytes].map(async ([key, bytes]) => {
          if (key.startsWith("control:") || this.buffers.has(key)) return;
          try {
            this.buffers.set(
              key,
              await this.context!.decodeAudioData(bytes.slice(0)),
            );
          } catch {
            this.bytes.delete(key);
          }
        }),
      );
    })().finally(() => {
      this.decoding = undefined;
    });
    return this.decoding;
  }
  /** 管制AIの声を切り替えて端末に保存する。読み込みは prepareControlVoice で行う。 */
  setControlVoiceEnabled(enabled: boolean) {
    try {
      localStorage.setItem(CONTROL_VOICE_ENABLED_KEY, String(enabled));
    } catch {
      /* 起動中だけ適用 */
    }
    this.stopControlPreview();
    this.controlVoice.stop();
    this.controlVoice.enabled = enabled;
    if (!enabled) this.stopTutorialVoice();
  }
  stopControlPreview() {
    this.previewGeneration++;
    this.preview?.stop();
    this.preview = undefined;
  }
  /**
   * ショップの購入前試聴。購入していなくても、保存済みの声パックの代表台詞を1回だけ鳴らす
   * （購入・解放の状態は変えない）。未保存なら先にパックを保存する。
   */
  async auditionVoice(
    role: VoicePackRole,
    voice: LmfControlVoiceId | LmfSoldierVoiceId,
    onProgress?: (received: number, total: number) => void,
  ) {
    const packs = role === "control" ? this.packs : this.soldierPacks;
    if ((await packs.state(voice)) !== "ready")
      await packs.download(voice, onProgress);
    return role === "control"
      ? this.previewControlVoice(voice as LmfControlVoiceId, true)
      : this.previewSoldierVoice(voice as LmfSoldierVoiceId, true);
  }
  async previewControlVoice(voice: ControlVoiceId, audition = false) {
    const line = controlVoiceLine(
      isLmfControlVoice(voice) ? "adv-sortie" : "home",
    )!;
    if (!shouldPlayVoice("control", line)) return "filtered" as const;
    this.stopControlPreview();
    const generation = this.previewGeneration;
    if (
      voice === "yoko" ||
      (!audition && !isControlVoiceUnlocked(voice, this.voiceStorage)) ||
      (await this.packs.state(voice)) !== "ready"
    )
      return false;
    if (generation !== this.previewGeneration) return false;
    this.controlVoice.stop();
    this.unlock();
    await this.prepareControlVoice([line.id], voice, audition);
    if (generation !== this.previewGeneration) return false;
    if (
      !this.context ||
      this.context.state !== "running" ||
      this.controlOutputVolume <= 0
    )
      return false;
    const key = controlVoicePath(line, voice);
    const path = this.resolveVoicePath(
      "control",
      key,
      this.controlVariants(key),
      0,
    );
    if (!path) return false;
    if (!shouldPlayVoice("control", line)) return "filtered" as const;
    this.preview = {
      role: "control",
      stop: this.startControl(path, line, () => {
        this.preview = undefined;
      }),
    };
    this.voiceClips.played(key, path);
    return true;
  }
  async previewSoldierVoice(voice: SoldierVoiceId, audition = false) {
    const clip: SoldierClip = "reload";
    const line = SOLDIER_VOICES.find(({ id }) => id === clip)!;
    if (!shouldPlayVoice("soldier", line)) return "filtered" as const;
    this.stopControlPreview();
    const generation = this.previewGeneration;
    const owned =
      audition ||
      voice === "young-soldier" ||
      hasVoicePurchase(voice, this.voiceStorage);
    if (!owned) return false;
    this.soldierRequest++;
    this.speech?.stop();
    this.speech = undefined;
    this.unlock();
    let packed: ReturnType<typeof soldierVoiceClip> | undefined;
    if (voice === "young-soldier") {
      await this.load();
    } else {
      if ((await this.soldierPacks.state(voice)) !== "ready") return false;
      if (generation !== this.previewGeneration) return false;
      packed = soldierVoiceClip(voice, clip);
      await this.prepareVoiceClips("soldier", packed.key, packed.variant);
    }
    if (
      generation !== this.previewGeneration ||
      !this.context ||
      !this.master ||
      this.context.state !== "running" ||
      this.effectsVolume <= 0
    )
      return false;
    if (
      document.hidden ||
      this.controlVoice.current ||
      this.tutorialAudio ||
      this.speech
    )
      return false;
    if (!shouldPlayVoice("soldier", line)) return "filtered" as const;
    const path =
      packed && this.resolveVoicePath("soldier", packed.key, packed.variant, 0);
    if (packed && !path) return false;
    const allowed = () =>
      this.effectsVolume > 0 && shouldPlayVoice("soldier", line);
    const done = () => {
      this.preview = undefined;
    };
    // 同梱音声の試聴も、戦闘中の発話とは別のプレーヤーで鳴らす。
    this.preview = {
      role: "soldier",
      stop: path
        ? this.startVoicePackMedia("soldier", path, allowed, done)
        : this.startVoiceMedia(
            "soldier",
            `${import.meta.env.BASE_URL}${SOLDIER_PATH}${clip}.wav`,
            allowed,
            done,
          ),
    };
    if (packed && path) this.voiceClips.played(packed.key, path);
    return true;
  }
  setControlVoice(voice: ControlVoiceId) {
    if (!this.canUseControlVoice(voice)) return;
    // 保存先がなくても、この起動中は選んだ声を使う。
    this.setControlVoiceEnabled(true);
    saveControlVoice(voice, this.voiceStorage);
    if (this.controlVoice.voice === voice) return;
    this.controlVoice.stop();
    this.controlVoice.voice = voice;
  }
  /**
   * 指定した台詞だけを、選択中の声で展開する（起動時の一括読み込みには載せない）。
   * 音声は設定でダウンロードした声のパックから引く。通信はしない。
   * 未ダウンロードや旧版などで台詞を取得できない場合は無音になる。
   */
  async prepareControlVoice(
    ids: readonly string[],
    voice = this.controlVoice.voice,
    /** ショップの購入前試聴だけ true（購入済みの確認を飛ばす）。 */
    audition = false,
  ) {
    if (!audition && !this.canUseControlVoice(voice)) return;
    await Promise.all(
      ids.map((id) => {
        const line = controlVoiceLine(id);
        if (!line || !playableLine(line)) return;
        const key = controlVoicePath(line, voice);
        return this.prepareVoiceClips(
          "control",
          key,
          this.controlVariants(key),
        );
      }),
    );
  }

  private canUseControlVoice(voice: ControlVoiceId) {
    return (
      !isLmfControlVoice(voice) || hasVoicePurchase(voice, this.voiceStorage)
    );
  }

  private controlVariants(key: string): VoiceVariations | undefined {
    return isLmfControlVoice(packVoiceOfKey(key)) ? undefined : "single";
  }

  private resolveVoicePath(
    role: VoicePackRole,
    key: string,
    variant?: VoiceVariations,
    enemies = this.activeVoiceEnemies,
  ) {
    return this.voiceClips.resolve(
      key,
      enemies,
      (path) => this.buffers.has(`${role}:${path}`),
      variant,
    );
  }

  private prepareVoiceClips(
    role: VoicePackRole,
    key: string,
    variant?: VoiceVariations,
  ) {
    // 長さは再生時点で決めるため、保存済みパックから通常版と短縮版を準備する。
    return Promise.all(
      this.voiceClips
        .candidates(key, VOICE_SHORT_ENEMY_THRESHOLD, variant)
        .map((path) => this.prepareVoiceBuffer(role, path)),
    );
  }

  private prepareVoiceBuffer(role: VoicePackRole, path: string) {
    const key = `${role}:${path}`;
    if (this.buffers.has(key)) return;
    const pending = this.voicePreparing.get(key);
    if (pending) return pending;
    const packs = role === "control" ? this.packs : this.soldierPacks;
    let job: Promise<void> | undefined;
    job = (async () => {
      try {
        const bytes = await (this.bytes.get(key) ?? packs.clip(path));
        if (!bytes || this.voicePreparing.get(key) !== job) return;
        this.bytes.set(key, bytes);
        const context = this.context;
        if (!context) return;
        if (context.state !== "running") await context.resume();
        const buffer = await context.decodeAudioData(bytes.slice(0));
        if (this.voicePreparing.get(key) === job) this.buffers.set(key, buffer);
      } catch {
        /* 未保存やデコード失敗でゲーム進行を止めない。 */
      }
    })().finally(() => {
      if (this.voicePreparing.get(key) === job) this.voicePreparing.delete(key);
    });
    this.voicePreparing.set(key, job);
    return job;
  }

  private watchVoicePack(role: VoicePackRole, packs: ControlVoicePacks) {
    packs.subscribe((voice) => {
      const prefix = `${role}:`;
      let removed = false;
      for (const map of [this.buffers, this.bytes, this.voicePreparing])
        for (const key of map.keys())
          if (
            key.startsWith(prefix) &&
            packVoiceOfKey(key.slice(prefix.length), role) === voice
          ) {
            map.delete(key);
            removed = true;
          }
      if (!removed) return;
      if (role === "control") {
        this.stopControlPreview();
        this.controlVoice.stop();
      } else if (voice === loadSoldierVoice(this.voiceStorage)) {
        this.soldierRequest++;
        this.speech?.stop();
        this.speech = undefined;
      }
    });
  }

  private announced: string[] = [];
  /**
   * 読み込み済みの1本を鳴らす。key を渡すと同じ key では二度鳴らさない
   * （作戦キューと同じく、画面の再表示で同じ合図を繰り返さない）。
   */
  announce(id: string, key?: string) {
    if (key) {
      if (this.announced.includes(key)) return "duplicate" as const;
      this.announced.push(key);
      if (this.announced.length > 64) this.announced.shift();
    }
    return this.requestControl(id);
  }
  /** 場面の採用分をまとめて準備する（戦闘の読み込み画面など）。 */
  prepareControlScene(scene: ControlVoiceScene) {
    return this.prepareControlVoice(controlVoiceIdsForScene(scene));
  }
  /** 準備待ちを含め要求時の順序で扱い、SE読込や前の台詞の終了を待たない。 */
  async say(id: string, _waitMs = 1500) {
    return this.requestControl(id);
  }
  private requestControl(id: string) {
    if (!this.tutorialAudio) return this.controlVoice.request(id);
    const line = controlVoiceLine(id);
    if (
      !line?.adopted ||
      line.blocked ||
      !this.controlVoice.enabled ||
      !lineMatchesMode(line, this.controlVoice.mode) ||
      !shouldPlayVoice("control", line)
    )
      return this.controlVoice.request(id);
    this.deferredControl = id;
    return "queued" as const;
  }
  /** 同梱の訓練音声は選択中のパックに関係なく、管制AIと同じ音量で流す。 */
  playTutorialVoice(clip: { id: string; url: string }, onEnded: () => void) {
    if (
      !this.controlVoice.enabled ||
      !this.controlMaster ||
      this.controlOutputVolume <= 0 ||
      document.hidden
    )
      return false;
    this.controlVoice.stop();
    this.stopControlPreview();
    try {
      this.tutorialAudio = this.startVoiceMedia(
        "control",
        clip.url,
        () => this.controlVoice.enabled,
        () => {
          this.tutorialAudio = undefined;
          onEnded();
          if (this.tutorialAudio) return;
          const cue = this.deferredControl;
          this.deferredControl = undefined;
          if (cue) this.controlVoice.request(cue);
        },
        clip.id,
      );
      return true;
    } catch {
      return false;
    }
  }
  stopTutorialVoice() {
    this.deferredControl = undefined;
    this.tutorialAudio?.();
  }
  private startControl(
    path: string,
    line: ControlVoiceLine,
    onEnded: () => void,
  ) {
    return this.startVoicePackMedia(
      "control",
      path,
      () => shouldPlayVoice("control", line),
      onEnded,
    );
  }
  private startVoicePackMedia(
    role: VoicePackRole,
    path: string,
    allowed: () => boolean,
    onEnded: () => void,
  ) {
    const bytes = this.bytes.get(`${role}:${path}`);
    if (!bytes) throw Error(`${role} voice not ready`);
    const url = URL.createObjectURL(new Blob([bytes], { type: "audio/mpeg" }));
    try {
      return this.startVoiceMedia(role, url, allowed, () => {
        URL.revokeObjectURL(url);
        onEnded();
      });
    } catch (error) {
      URL.revokeObjectURL(url);
      throw error;
    }
  }
  private startVoiceMedia(
    role: VoicePackRole,
    url: string,
    allowed: () => boolean,
    onEnded: () => void,
    tutorialId?: string,
  ) {
    const c = this.context;
    const output = role === "control" ? this.controlMaster : this.master;
    if (!c || !output) throw Error(`${role} voice not ready`);
    // 発話は同時に1本。プレーヤーを開始するときは戦闘中の掛け声を止める。
    this.soldierRequest++;
    this.speech?.stop();
    this.speech = undefined;
    const audio = new Audio(),
      source = c.createMediaElementSource(audio),
      gain = c.createGain();
    audio.src = url;
    if (tutorialId) audio.dataset.tutorialVoice = tutorialId;
    audio.preservesPitch = true;
    audio.playbackRate = this.voiceRates[role];
    gain.gain.value = 0.95;
    source.connect(gain).connect(output);
    const finish = () => {
      if (!this.voiceSources.delete(audio)) return;
      audio.onended = audio.onerror = null;
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
      source.disconnect();
      gain.disconnect();
      onEnded();
    };
    audio.onended = audio.onerror = finish;
    const play = () => {
      if (audio.paused === false || audio.ended) return;
      if (!allowed()) {
        finish();
        return;
      }
      void audio.play().catch((error: unknown) => {
        // 自動再生の制約だけは、最新の1本を次の操作まで保持する。
        // 割込み・非表示・無音化はfinish経由で破棄され、復活しない。
        if (!(
          error instanceof DOMException && error.name === "NotAllowedError"
        ))
          finish();
      });
    };
    this.voiceSources.set(audio, { role, play });
    play();
    return finish;
  }
  stop(combatOnly = false) {
    this.resetSpeech();
    if (!combatOnly) {
      this.controlVoice.stop();
      this.stopTutorialVoice();
      this.stopControlPreview();
    }
    for (const voice of this.voices) {
      if (combatOnly && this.menuVoices.has(voice)) continue;
      voice.stop();
      this.voices.delete(voice);
      this.menuVoices.delete(voice);
    }
    for (const voice of this.ownKillVoices.keys()) voice.stop();
    this.ownKillVoices.clear();
  }
  /** Cancel speech immediately; the next snapshot is only a new baseline. */
  resetSpeech() {
    this.soldierRequest++;
    this.speech?.stop();
    this.speech = undefined;
    for (const voice of this.anomalyVoices) {
      voice.stop();
      this.voices.delete(voice);
    }
    this.anomalyVoices.clear();
    this.soldier.suspend();
    this.anomaly.suspend();
  }
  consumed(run: string) {
    return this.tracker.consumed(run);
  }
  update(
    w: World | null | undefined,
    id: string,
    yaw: number,
    active: boolean,
  ) {
    active &&= !document.hidden;
    if (!active && this.active) this.stop(true);
    this.active = active;
    this.activeVoiceEnemies = 0;
    if (!w) {
      this.tracker = new CombatAudio();
      this.resetSpeech();
      this.announcer.suspend();
      return;
    }
    for (const enemy of w.enemies)
      if (enemy.hp > 0 && enemy.active !== false) this.activeVoiceEnemies++;
    const p = w.players.find((p) => p.id === id);
    if (this.speechRun !== w.run || this.speechOwner !== id) {
      this.resetSpeech();
      this.speechRun = w.run;
      this.speechOwner = id;
    }
    if (
      !active ||
      !p ||
      p.hp <= 0 ||
      !p.connected ||
      this.context?.state !== "running"
    ) {
      this.resetSpeech();
    }
    const line = this.soldier.collect(
      w,
      id,
      active &&
        this.soldierVoiceEnabled &&
        !!p?.connected &&
        p.hp > 0 &&
        this.effectsVolume > 0 &&
        this.context?.state === "running" &&
        SOLDIER_VOICES.every((v) => this.buffers.has(`voice:${v.id}`)),
    );
    if (line) this.speak(line);
    for (const cue of this.announcer.collect(w, id, active))
      this.requestControl(cue);
    this.controlVoice.tick();
    const calls = this.anomaly.collect(
      w,
      id,
      active && this.effectsVolume > 0 && this.context?.state === "running",
    );
    const cues = [...this.tracker.collect(w, active), ...calls];
    // 自分の撃破は数に応じて kill.wav を重ねる（他人の分は従来どおり1音）。
    const ownKills = p
      ? cues.filter((cue) => cue.type === "kill" && cue.owner === id).length
      : 0;
    let ownKillPlayed = false;
    for (const cue of cues) {
      if (!p) continue;
      const dx = (cue.x ?? p.x) - p.x,
        dz = (cue.z ?? p.z) - p.z,
        d = Math.hypot(dx, dz),
        mine = cue.owner === id;
      const gain = combatCueGain(cue.type, d, mine, isImpact(cue.type));
      if (d > 85 && !mine) continue;
      if (mine && cue.type === "kill") {
        if (ownKillPlayed) continue;
        ownKillPlayed = true;
        this.playOwnKills(ownKills, gain, killVoiceCap(w));
        continue;
      }
      const pan = mine
        ? 0
        : Math.max(
            -0.85,
            Math.min(
              0.85,
              (dx * Math.cos(yaw) + dz * Math.sin(yaw)) / Math.max(6, d),
            ),
          );
      this.play(cue.type, gain, pan, cue.key);
    }
  }
  private speak(clip: SoldierClip) {
    const request = ++this.soldierRequest;
    const voice = loadSoldierVoice(this.voiceStorage);
    const bundled = this.buffers.get(`voice:${clip}`);
    if (!isLmfSoldierVoice(voice)) {
      this.startSoldier(clip, bundled);
      return;
    }
    const { key, variant } = soldierVoiceClip(voice, clip);
    void this.prepareVoiceClips("soldier", key, variant).then(() => {
      if (
        request !== this.soldierRequest ||
        !this.soldierVoiceEnabled ||
        voice !== loadSoldierVoice(this.voiceStorage)
      )
        return;
      const path = this.resolveVoicePath("soldier", key, variant);
      if (
        this.startSoldier(
          clip,
          (path && this.buffers.get(`soldier:${path}`)) || bundled,
        ) &&
        path
      )
        this.voiceClips.played(key, path);
    });
  }

  private startSoldier(clip: SoldierClip, buffer?: AudioBuffer) {
    const c = this.context,
      master = this.master;
    if (!c || !buffer || !master || c.state !== "running" || document.hidden)
      return false;
    // 管制AIの発話中は兵士の掛け声を重ねない。
    if (this.controlVoice.current || this.tutorialAudio) return false;
    if (this.speech && clip !== "warning") return false;
    const line = SOLDIER_VOICES.find((voice) => voice.id === clip);
    if (!line || !shouldPlayVoice("soldier", line)) return false;
    this.speech?.stop();
    const source = c.createBufferSource(),
      gain = c.createGain();
    source.buffer = buffer;
    source.playbackRate.value = this.voiceRates.soldier;
    gain.gain.value = 0.95;
    source.connect(gain).connect(master);
    this.speech = source;
    source.onended = () => {
      if (this.speech === source) this.speech = undefined;
      source.disconnect();
      gain.disconnect();
    };
    source.start();
    return true;
  }
  /**
   * 自分の撃破音。味方の撃破音（共有の "kill" キー）とは別に数えるので、味方の音に消されない。
   * mergeWindow の間に届いた自分の撃破を合算し、規定の音数に足りない分だけを予約する。
   * 音は共通の枠とは別の ownKillVoices に置く。敵の予告音などで共通の枠が埋まっても、
   * 自分の撃破音が他の音に止められることはない。
   */
  private playOwnKills(kills: number, gain: number, cap: number) {
    const c = this.audible("kill");
    if (!c) return;
    const now = c.currentTime;
    // 変更前は、共有キーが空いていれば、ここで自分の撃破音1音が共通の枠に入っていた（満杯なら一番古い音を止めて）。
    // 同じ条件で共有キーに刻み、その1音と同じ素材・同じ時刻・同じ乱数の引き方で、音量0の音源（席）を共通の枠に置く。
    // 席は変更前の1音と同じく終了通知（onended）で枠から外れるので、通知が遅れたときも含めて、
    // 直後の味方の撃破が1音にまとまる条件も、共通の枠で古い音（敵の声など）が押し出される順番も変更前と同じになる。
    // 席が押し出されて止まっても無音なので、自分の撃破音（専用の枠）は止まらない。
    if (this.claim("kill", now, CUE_MERGE)) {
      this.makeRoom();
      this.voices.add(this.emit(c, "kill", 0, 0, now));
    }
    const audio = KILL_FEEL.audio,
      win = this.ownKillWindow;
    if (now < win.start || now - win.start >= audio.mergeWindow)
      Object.assign(win, { start: now, kills: 0, voices: 0 });
    win.kills += kills;
    const target = killVoiceCount(win.kills, cap);
    for (let n = win.voices; n < target; n++) {
      const at = now + Math.max(0, win.start + audio.voiceStagger * n - now);
      // 専用の枠が埋まっていたら、鳴り始めている一番古い自分の撃破音を止める。鳴る前の音は止めない。
      if (this.ownKillVoices.size >= audio.ownVoicePool)
        for (const [voice, startAt] of this.ownKillVoices)
          if (startAt <= now) {
            voice.stop();
            this.ownKillVoices.delete(voice);
            break;
          }
      this.ownKillVoices.set(
        this.emit(
          c,
          "kill",
          n ? gain * audio.extraVoiceGain : gain,
          0,
          at,
          ownKillRandom,
        ),
        at,
      );
    }
    win.voices = Math.max(win.voices, target);
  }
  /** 効果音を鳴らせる状態なら AudioContext を返す。 */
  private audible(type: string) {
    const c = this.context;
    return c &&
      c.state === "running" &&
      this.effectsVolume > 0 &&
      !document.hidden &&
      type in LEVELS
      ? c
      : undefined;
  }
  /** key の合流時間が空いていれば今の時刻を刻んで true。空いていなければ何もしない。 */
  private claim(key: string, now: number, within: number) {
    if (now - (this.last.get(key) ?? -Infinity) < within) return false;
    this.last.set(key, now);
    if (this.last.size > 256)
      for (const [k, t] of this.last) if (now - t > 2) this.last.delete(k);
    return true;
  }
  play(type: string, gain = 1, pan = 0, key = type, delay = 0) {
    const c = this.audible(type);
    if (!c) return;
    const now = c.currentTime;
    const monster = type.startsWith("anomaly:");
    // Missing voice assets stay silent; never replace a vocal with a click.
    if (monster && !this.buffers.has(type)) return;
    if (monster && this.anomalyVoices.size >= 2) return;
    // Per cue/source: pellets coalesce, but a shot never suppresses a hit or dodge.
    if (!this.claim(key, now, isImpact(type) ? IMPACT_MERGE : CUE_MERGE))
      return;
    this.makeRoom();
    const source = this.emit(c, type, gain, pan, now + delay);
    this.voices.add(source);
    if (monster) this.anomalyVoices.add(source);
    if (["menu", "equip", "unequip"].includes(type))
      this.menuVoices.add(source);
  }
  /**
   * 共通の枠に1つ入れる前に呼ぶ。満杯なら一番古いものを止めて外す（変更前の play と同じ）。
   * 枠から外れるのは、ここで押し出されるときと、ブラウザの終了通知（onended）が届いたときだけ。
   * 時計で鳴り終わる時刻を過ぎていても、通知が届くまでは枠に残る。一番古いものが席なら、無音の席が止まるだけ。
   */
  private makeRoom() {
    if (this.voices.size < 32) return;
    const oldest = this.voices.values().next().value;
    oldest?.stop();
    if (oldest) this.voices.delete(oldest);
  }
  /**
   * 効果音1つを at の時刻に鳴らす予約をして、その音源を返す。どの枠に数えるかは呼び出し側が決める。
   * random は再生速度とクリック音に使う乱数（既定は Math.random）。
   */
  private emit(
    c: AudioContext,
    type: string,
    gain: number,
    pan: number,
    at: number,
    random: () => number = Math.random,
  ) {
    const source = c.createBufferSource(),
      g = c.createGain(),
      stereo = c.createStereoPanner();
    const buffer = this.buffers.get(type);
    if (buffer) source.buffer = buffer;
    else {
      // Tiny click during first-gesture decoding; no late combat audio backlog.
      const b = c.createBuffer(
          1,
          Math.ceil(c.sampleRate * CLICK_SECONDS),
          c.sampleRate,
        ),
        d = b.getChannelData(0);
      for (let i = 0; i < d.length; i++)
        d[i] = (random() * 2 - 1) * (1 - i / d.length) ** 3 * 0.15;
      source.buffer = b;
    }
    source.playbackRate.value = playbackRate(type, random);
    g.gain.value = LEVELS[type] * Math.max(0, Math.min(1, gain));
    stereo.pan.value = pan;
    source.connect(g).connect(stereo).connect(this.master!);
    source.onended = () => {
      this.voices.delete(source);
      this.ownKillVoices.delete(source);
      this.anomalyVoices.delete(source);
      this.menuVoices.delete(source);
      source.disconnect();
      g.disconnect();
      stereo.disconnect();
    };
    source.start(at);
    return source;
  }
}
