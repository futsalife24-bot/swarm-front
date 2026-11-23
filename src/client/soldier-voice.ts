import type { World } from "../shared/game";
import type { VoiceLineClassification } from "./voice-frequency";
import {
  LMF_SOLDIER_VOICES,
  LMF_VOICE_NAMES,
  isLmfSoldierVoice,
  type LmfSoldierVoiceId,
} from "./lmf-voices";
import { hasVoicePurchase, localVoiceStorage } from "./voice-purchases";
import type { VoiceVariant } from "./voice-clip-resolver";

export const DEFAULT_SOLDIER_VOICE = "young-soldier";
export type SoldierVoiceId = typeof DEFAULT_SOLDIER_VOICE | LmfSoldierVoiceId;
export const SOLDIER_VOICE_STORAGE_KEY = "swarm-front-soldier-voice-v1";
export const SOLDIER_VOICE_REGISTRY = [
  { id: DEFAULT_SOLDIER_VOICE, name: "若い兵士", free: true },
  ...LMF_SOLDIER_VOICES.map((id) => ({
    id,
    name: LMF_VOICE_NAMES[id],
    free: false as const,
  })),
] as const;

export function loadSoldierVoice(store = localVoiceStorage()): SoldierVoiceId {
  try {
    const id = store?.getItem(SOLDIER_VOICE_STORAGE_KEY);
    if (isLmfSoldierVoice(id) && hasVoicePurchase(id, store)) return id;
  } catch {
    /* 選択を読み込めない端末では同梱の声を使う。 */
  }
  return DEFAULT_SOLDIER_VOICE;
}

export function saveSoldierVoice(
  voice: SoldierVoiceId,
  store = localVoiceStorage(),
) {
  if (
    !store ||
    (voice !== DEFAULT_SOLDIER_VOICE &&
      !(isLmfSoldierVoice(voice) && hasVoicePurchase(voice, store)))
  )
    return false;
  try {
    store.setItem(SOLDIER_VOICE_STORAGE_KEY, voice);
    return true;
  } catch {
    return false;
  }
}

export const SOLDIER_VOICES = [
  { id: "reload", label: "装填中！", classification: "flavor" },
  { id: "reload-alt", label: "リロード！", classification: "flavor" },
  { id: "empty", label: "くっ、弾切れだ！", classification: "flavor" },
  { id: "cover", label: "援護する！", classification: "critical" },
  { id: "warning", label: "大型接近！", classification: "critical" },
  { id: "wave", label: "次が来るぞ！", classification: "critical" },
  { id: "wave-alt", label: "よし、迎え撃つ！", classification: "critical" },
  { id: "hurt", label: "ぐっ！", classification: "flavor" },
  { id: "hurt-alt-v2", label: "ちっ、やるな！", classification: "flavor" },
  { id: "fire", label: "くらえっ！", classification: "flavor" },
  { id: "fire-alt", label: "押し返すぞ！", classification: "flavor" },
] as const satisfies readonly {
  id: string;
  label: string;
  classification: VoiceLineClassification;
}[];
export type SoldierClip = (typeof SOLDIER_VOICES)[number]["id"];
export const SOLDIER_PATH = "assets/audio/voice-young-soldier-v1/";

const PACKED_SOLDIER_CLIPS: Record<SoldierClip, [string, VoiceVariant?]> = {
  fire: ["fire", "a"],
  "fire-alt": ["fire", "b"],
  hurt: ["hurt", "a"],
  "hurt-alt-v2": ["hurt", "b"],
  reload: ["reload", "a"],
  "reload-alt": ["reload", "b"],
  wave: ["wave", "a"],
  "wave-alt": ["wave", "b"],
  empty: ["empty"],
  cover: ["cover"],
  warning: ["warning"],
};

export function soldierVoiceClip(voice: LmfSoldierVoiceId, clip: SoldierClip) {
  const [scene, variant] = PACKED_SOLDIER_CLIPS[clip];
  return { key: `voice-soldier-${voice}-v1/${scene}`, variant };
}

/** Local presentation only. Observe even while muted so old lines never queue. */
export class SoldierVoice {
  private run = "";
  private owner = "";
  private event = 0;
  private previous?: { slot: number; reload: number; hp: number; wave: number };
  private near = new Set<number>();
  private active = false;
  private next = -Infinity;
  private nextCover = -Infinity;
  private nextHurt = -Infinity;
  private nextFire = -Infinity;
  private lastShot = -Infinity;
  private lastWave?: SoldierClip;
  private lastFire?: SoldierClip;
  private lastReload?: SoldierClip;
  constructor(private random = Math.random) {}

  /** Rebaseline after interruptions without erasing same-run rate limits. */
  suspend() {
    this.active = false;
  }

  collect(w: World, id: string, active: boolean): SoldierClip | undefined {
    const fresh = this.run !== w.run || this.owner !== id;
    if (fresh) {
      this.run = w.run;
      this.owner = id;
      this.event = 0;
      this.previous = undefined;
      this.near.clear();
      this.next = this.nextCover = -Infinity;
      this.nextHurt = this.nextFire = this.lastShot = -Infinity;
      this.lastWave = this.lastFire = undefined;
      this.lastReload = undefined;
    }
    const p = w.players.find((v) => v.id === id);
    const near = new Set(
      p
        ? w.enemies
            .filter(
              (e) =>
                e.hp > 0 &&
                e.active !== false &&
                ["boss", "harrow", "calyx"].includes(e.kind) &&
                Math.hypot(e.x - p.x, e.z - p.z) <= 55,
            )
            .map((e) => e.id)
        : [],
    );
    const approaching = [...near].some((enemy) => !this.near.has(enemy));
    const shot = w.events.some(
      (e) => e.id > this.event && e.type === "shot" && e.owner === id,
    );
    for (const e of w.events) this.event = Math.max(this.event, e.id);
    const prev = this.previous;
    const resumed = !this.active;
    const observing =
      !fresh &&
      !resumed &&
      active &&
      w.phase === "battle" &&
      !!p &&
      !!prev &&
      p.hp > 0 &&
      prev.hp > 0 &&
      p.connected;
    const firingStarted = shot && w.time - this.lastShot >= 2;
    if (shot || fresh || resumed || !active) this.lastShot = w.time;
    const hurt = observing && p.hp < prev.hp && w.time >= this.nextHurt;
    const fire = observing && firingStarted && w.time >= this.nextFire;
    // Consume opportunities even while another line is cooling down: no backlog.
    if (hurt) this.nextHurt = w.time + 4;
    if (fire) this.nextFire = w.time + 12;
    this.active = active;
    this.previous = p
      ? { slot: p.slot, reload: p.reload, hp: p.hp, wave: w.wave }
      : undefined;
    this.near = near;
    if (
      fresh ||
      resumed ||
      !active ||
      w.phase !== "battle" ||
      !p ||
      !prev ||
      p.hp <= 0 ||
      prev.hp <= 0 ||
      !p.connected ||
      w.time < this.next
    )
      return;

    let clip: SoldierClip | undefined;
    if (approaching) clip = "warning";
    else if (prev.wave > 0 && w.wave > prev.wave) {
      if (this.random() >= 0.25) return;
      clip =
        this.lastWave === "wave"
          ? "wave-alt"
          : this.lastWave === "wave-alt"
            ? "wave"
            : this.random() < 0.5
              ? "wave"
              : "wave-alt";
      this.lastWave = clip;
    } else if (hurt) {
      if (this.random() >= 0.3) return;
      clip = this.random() < 0.75 ? "hurt" : "hurt-alt-v2";
    } else if (p.slot === prev.slot && prev.reload <= 0 && p.reload > 0) {
      if (this.random() >= 0.6) return;
      const choices: SoldierClip[] = ["reload", "reload-alt"];
      if (p.ammo[p.slot] === 0) choices.push("empty");
      const eligible = choices.filter((v) => v !== this.lastReload);
      clip = eligible[Math.floor(this.random() * eligible.length)];
      this.lastReload = clip;
    } else if (
      shot &&
      w.time >= this.nextCover &&
      w.players.some(
        (ally) =>
          ally.id !== id &&
          ally.connected &&
          ally.hp <= 0 &&
          Math.hypot(ally.x - p.x, ally.z - p.z) <= 20,
      )
    ) {
      // One opportunity per 20 seconds, rather than a lottery on every bullet.
      this.nextCover = w.time + 20;
      if (this.random() < 0.35) clip = "cover";
    } else if (fire) {
      if (this.random() >= 0.15) return;
      clip =
        this.lastFire === "fire"
          ? "fire-alt"
          : this.lastFire === "fire-alt"
            ? "fire"
            : this.random() < 0.5
              ? "fire"
              : "fire-alt";
      this.lastFire = clip;
    }
    if (clip) this.next = w.time + (clip === "warning" ? 10 : 6);
    return clip;
  }
}
