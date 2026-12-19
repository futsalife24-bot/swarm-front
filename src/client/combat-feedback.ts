import type { Event, World } from "../shared/game";
import { getAdvanceBuddyView } from "./buddy-presentation";
import { CombatStreak, STREAK_WINDOW, streakTier } from "./combat-streak";
import { gameFeelMotionScale } from "./game-feel-settings";
import type { GameFeelLevel } from "./environment-preferences";
import "./combat-feedback.css";

export class CombatFeedback {
  private run = "";
  private player = "";
  private now = 0;
  private kills = new CombatStreak();
  private lastHit = -Infinity;
  private lastKillMark = -Infinity;
  private countOnly = false;
  private lastSupport = -Infinity;
  private supportName = "";
  private ready = false;

  // Called once per displayed frame. The renderer already filters retired events.
  begin(w: World | null, id: string, playing: boolean, rewardPause = false) {
    const p = w?.players.find((p) => p.id === id);
    const live = !!p?.connected && p.hp > 0;
    const fresh =
      !w || this.run !== w.run || this.player !== id || w.time < this.now;
    this.countOnly = rewardPause && !playing && this.ready && !fresh && live;
    if (fresh || !live) {
      this.kills.reset();
      this.lastSupport = -Infinity;
    }
    if (fresh || !live || rewardPause)
      this.lastHit = this.lastKillMark = -Infinity;
    this.run = w?.run ?? "";
    this.player = id;
    this.now = w?.time ?? 0;
    this.ready = playing && live && (!fresh || this.now < 0.35);
    this.kills.advance(this.now);
  }

  observe(e: Event, w: World) {
    if (!e.owner || e.owner !== this.player) return;
    if (!this.ready) {
      if (this.countOnly && e.type === "kill") this.kills.advance(this.now, 1);
      return;
    }
    if (e.type === "kill") {
      this.kills.advance(this.now, 1);
      this.lastKillMark = this.now;
    } else if (
      e.type === "hit" &&
      e.weapon &&
      (e.amount ?? 0) > 0 &&
      !e.guard
    ) {
      // A buddy's automatic hits and damage over time are not manual hits.
      this.lastHit = this.now;
    } else if ((e.type === "burst" || e.type === "heal") && e.buddyEffect) {
      const buddy = getAdvanceBuddyView(w, this.player);
      if (buddy.status === "present") {
        this.lastSupport = this.now;
        this.supportName = `${buddy.name}　${buddy.skillName}`;
      }
    }
  }

  get streak() {
    return this.ready ? this.kills.count : 0;
  }
  get mark() {
    if (!this.ready) return "";
    if (this.now - this.lastKillMark < 0.22) return "kill";
    if (this.now - this.lastHit < 0.13) return "hit";
    return "";
  }
  get support() {
    return this.ready && this.now - this.lastSupport < 1.25
      ? this.supportName
      : "";
  }

  private root?: HTMLElement;
  private marker?: HTMLElement;
  private combo?: HTMLElement;
  private value?: HTMLElement;
  private assist?: HTMLElement;
  draw(
    layer: HTMLElement | null,
    reduced: boolean,
    comboMotion: GameFeelLevel = "standard",
  ) {
    const mark = this.mark;
    const tier = streakTier(this.streak);
    if (!layer || (!mark && !tier && !this.support)) {
      if (this.root && !this.root.hidden) this.root.hidden = true;
      return;
    }
    if (!this.root) {
      this.root = document.createElement("div");
      this.root.className = "combat-feedback";
      this.root.setAttribute("aria-hidden", "true");
      this.root.innerHTML = `<i class="combat-mark"><svg viewBox="0 0 48 48" fill="none" stroke="currentColor">
        <path d="M8 8l9 9m14 0 9-9m0 32-9-9m-14 0-9 9"/>
        <path class="combat-tip" d="M6 13V6h7m22 0h7v7m0 22v7h-7m-22 0H6v-7"/>
      </svg></i><div class="combat-combo"><b></b>連続撃破</div><div class="combat-assist"></div>`;
      this.marker = this.root.querySelector(".combat-mark")!;
      this.combo = this.root.querySelector(".combat-combo")!;
      this.value = this.combo.querySelector("b")!;
      this.assist = this.root.querySelector(".combat-assist")!;
    }
    if (this.root.parentElement !== layer) layer.append(this.root);
    this.root.hidden = false;
    const marker = this.marker!,
      combo = this.combo!,
      assist = this.assist!;
    marker.hidden = !mark;
    if (mark) {
      const kill = mark === "kill";
      const t =
        (this.now - (kill ? this.kills.last : this.lastHit)) /
        (kill ? 0.22 : 0.13);
      if (marker.dataset.mark !== mark) marker.dataset.mark = mark;
      marker.style.opacity = String(Math.min(1, (1 - t) * 1.8));
      marker.style.transform = reduced
        ? ""
        : `scale(${(kill ? 1 : 0.78) + 0.32 * (1 - t) ** 3})`;
    }
    combo.hidden = !tier;
    if (tier) {
      const elapsed = this.now - this.kills.last;
      if (this.value!.textContent !== String(this.streak))
        this.value!.textContent = String(this.streak);
      if (combo.dataset.tier !== String(tier))
        combo.dataset.tier = String(tier);
      combo.style.opacity = String(Math.min(1, (STREAK_WINDOW - elapsed) * 3));
      combo.style.transform = reduced
        ? ""
        : `scale(${1 + Math.max(0, 1 - elapsed / 0.18) ** 2 * 0.16 * gameFeelMotionScale(comboMotion, reduced)})`;
    }
    assist.hidden = !this.support;
    if (this.support && assist.dataset.name !== this.support) {
      assist.dataset.name = this.support;
      assist.textContent = this.support;
    }
  }
}
