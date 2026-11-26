import { MediaVolume } from "./media-volume";
import { stageFor } from "../shared/stages";
import { setGameMediaMetadata } from "./media-session";
import type { World } from "../shared/game";

export const MAP_MUSIC = [
  "map-0",
  "map-1",
  "map-2",
  "map-3",
  "map-4",
  "map-5",
] as const;
export type MusicTrack =
  | "title"
  | "base"
  | "prepare"
  | "lobby"
  | "report"
  | "clear"
  | "victory"
  | "foundry-zero"
  | (typeof MAP_MUSIC)[number];

type MusicWorld = Parameters<typeof stageFor>[0] & { training?: boolean };

/** Use the active plan, including resumed campaigns, rather than a menu selection. */
export function musicForBattle(world?: MusicWorld | null): MusicTrack | null {
  if (!world || world.training) return null;
  return MAP_MUSIC[stageFor(world).map] ?? null;
}

export function foundryZeroActive(world?: Pick<World, "enemies"> | null) {
  return (
    world?.enemies.some(
      (enemy) => enemy.kind === "boss" && !enemy.segments && enemy.hp > 0,
    ) ?? false
  );
}

export function musicForScreen(
  screen: string,
  victory = false,
  world?: MusicWorld | null,
): MusicTrack | null | undefined {
  if (screen === "battle") return musicForBattle(world);
  if (["loading", "layout"].includes(screen)) return undefined;
  if (["title", "home", "intro"].includes(screen)) return "title";
  if (["base", "armory", "growth", "accessories", "voiceShop"].includes(screen))
    return "base";
  if (screen === "gear") return "prepare";
  if (screen === "lobby") return "lobby";
  if (["collection", "stage-clear"].includes(screen)) return "clear";
  if (screen === "choice" || (screen === "result" && victory)) return "victory";
  return null;
}

/** One streaming player: no multi-megabyte decoded buffers or overlapping tracks. */
export class BackgroundMusic {
  private player: HTMLAudioElement;
  private output: MediaVolume;
  private scene: MusicTrack | null = null;
  private report = false;
  private current: MusicTrack | null = null;
  private bossBattle = false;
  private unlocked = false;
  private level = 0.35;
  private pending = false;
  private suspensions = new Set<symbol>();
  private revision = 0;
  constructor() {
    setGameMediaMetadata();
    this.player = new Audio();
    this.player.preload = "none";
    this.output = new MediaVolume(this.player);
    this.output.volume = this.level * 0.55;
    this.player.dataset.bgm = "true";
    this.player.hidden = true;
    document.body.append(this.player);
    this.player.addEventListener("ended", () => {
      if (this.current === "clear") {
        this.current = null;
        if (this.scene === "clear") this.scene = "victory";
        this.sync();
      }
    });
    this.player.addEventListener("error", () => {
      // A missing cue must never prevent results or trap playback before victory.
      if (this.current === "clear") {
        this.current = null;
        if (this.scene === "clear") this.scene = "victory";
        this.sync();
      }
    });
    const restore = () => {
      // play() だけでは、音量用AudioContextの中断は解除されない。
      if (this.unlocked && !document.hidden) this.output.unlock();
      this.sync();
    };
    document.addEventListener("visibilitychange", restore);
    window.addEventListener("pagehide", () => this.player.pause());
    window.addEventListener("pageshow", restore);
    window.addEventListener("focus", restore);
    document.addEventListener("pointerdown", () => this.unlock(), true);
    document.addEventListener("touchend", () => this.unlock(), true);
    document.addEventListener("click", () => this.unlock(), true);
    document.addEventListener("keydown", () => this.unlock(), true);
  }
  set volume(value: number) {
    this.level = Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0;
    this.output.volume = this.level * 0.55;
    this.sync();
  }
  unlock() {
    this.output.unlock();
    this.unlocked = true;
    this.sync();
  }
  setScreen(screen: string, victory = false, world?: MusicWorld | null) {
    const next = musicForScreen(screen, victory, world);
    if (next === undefined || next === this.scene) return;
    if (screen !== "battle") this.bossBattle = false;
    // Collection may be redrawn after its one-shot has already finished.
    if (next === "clear" && this.scene === "victory") return;
    this.scene = next;
    this.sync();
  }
  setReport(open: boolean) {
    this.report = open;
    this.sync();
  }
  setBossBattle(active: boolean) {
    if (this.bossBattle === active) return;
    this.bossBattle = active;
    this.sync();
  }
  /** Pause without replacing the scene or losing its playback position. */
  suspend() {
    const token = Symbol();
    this.suspensions.add(token);
    this.sync();
    return () => {
      if (this.suspensions.delete(token)) this.sync();
    };
  }
  private sync() {
    const revision = ++this.revision;
    if (this.suspensions.size) {
      this.player.pause();
      return;
    }
    const scene = this.report ? "report" : this.scene;
    const wanted =
      this.bossBattle && MAP_MUSIC.includes(scene as (typeof MAP_MUSIC)[number])
        ? "foundry-zero"
        : scene;
    // Let the supplied clear cue finish even if the result screen opens first.
    const finishCue =
      this.current === "clear" && wanted === "victory" && !this.player.ended;
    if (wanted !== this.current && !finishCue) {
      this.player.pause();
      this.current = wanted;
      if (wanted) {
        this.player.src = `${import.meta.env.BASE_URL}assets/audio/bgm-v1/${wanted}.mp3`;
        this.player.loop = wanted !== "clear";
        this.player.dataset.track = wanted;
      } else {
        this.player.removeAttribute("src");
        this.player.load();
        delete this.player.dataset.track;
      }
    }
    if (
      !this.current ||
      !this.unlocked ||
      this.level === 0 ||
      document.hidden
    ) {
      this.player.pause();
      return;
    }
    if (this.player.paused && !this.pending) {
      this.pending = true;
      void this.player
        .play()
        .catch(() => {
          // Browser autoplay policies/network failures: retry on the next gesture.
        })
        .finally(() => {
          this.pending = false;
          if (revision !== this.revision) this.sync();
        });
    }
  }
}

let instance: BackgroundMusic | undefined;
export const backgroundMusic = () => (instance ??= new BackgroundMusic());
