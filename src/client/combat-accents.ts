import type { World } from "../shared/game";
import { CombatStreak } from "./combat-streak";

// Short, listener-relative transients under the existing spatial mix. Generated
// once per context. All timing is in seconds and all samples share the SE bus.
const lengths = { shot: 0.085, hit: 0.087, kill: 0.17, sweep: 0.21, arc: 0.15 };
type Accent = keyof typeof lengths;
const tau = 2 * Math.PI;
export function accentSamples(kind: Accent, rate: number) {
  const data = new Float32Array(Math.ceil(rate * lengths[kind]));
  let seed = 901,
    low = 0;
  for (let i = 0; i < data.length; i++) {
    const t = i / rate;
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    const noise = seed / 2147483648 - 1;
    low += (noise - low) * (1 - Math.exp((-tau * 1800) / rate));
    const edge = noise - low;
    const body = Math.sin(tau * (105 * t + 2.2 * (1 - Math.exp(-60 * t))));
    let v: number;
    if (kind === "shot") {
      v = (0.085 * body + 0.05 * Math.sin(tau * 232 * t)) * Math.exp(-42 * t);
    } else if (kind === "hit") {
      v =
        (0.18 * edge + 0.085 * Math.sin(tau * 1370 * t)) * Math.exp(-114 * t) +
        0.07 * Math.sin(tau * 510 * t) * Math.exp(-53 * t);
    } else if (kind === "arc") {
      const u = t % 0.043;
      v =
        (0.15 * low + 0.065 * Math.sin(tau * (1850 - u * 20500) * u)) *
        Math.exp(-u * 66 - 6 * t) *
        Math.min(1, u * 2000, (0.043 - u) * 1700);
    } else {
      const sweep = kind === "sweep";
      const u = Math.max(0, t - 0.045);
      const tail = Math.max(0, t - 0.102);
      // Leave the leading impact clear. Resolve the rising interval after the
      // shot, so a fast chain is still audible over a simultaneous hit.
      v =
        0.17 * low * Math.exp(-65 * t) +
        0.135 * body * Math.exp(-24 * t) +
        0.068 * Math.sin(tau * 740 * t) * Math.exp(-36 * t) +
        0.098 * Math.sin(tau * (sweep ? 790 : 1110) * u) * Math.exp(-23 * u) +
        (sweep
          ? 0.108 * Math.sin(tau * 1185 * tail) * Math.exp(-24 * tail)
          : 0);
    }
    data[i] = v * Math.min(1, t * 1600, ((data.length - i - 1) * 320) / rate);
  }
  return data;
}

const accentLimit = 3;

export class CombatAccents {
  private buffers = new Map<Accent, AudioBuffer>();
  private active = new Map<AudioBufferSourceNode, boolean>();

  private last = new Map<Accent, number>();
  private streak = new CombatStreak();

  // 追加音も所属先の上限に含め、通常音源の開始前に必要な分だけ譲る。
  trim(kill: boolean, room: number) {
    if (this.active.size <= room) return;
    let excess = this.count(kill) - room;
    for (const [voice, dedicated] of this.active) {
      if (excess <= 0) break;
      if (dedicated !== kill) continue;
      this.active.delete(voice);
      voice.stop();
      excess--;
    }
  }

  private count(kill: boolean) {
    let n = 0;
    for (const dedicated of this.active.values()) if (dedicated === kill) n++;
    return n;
  }

  stop(reset = true) {
    for (const voice of this.active.keys()) voice.stop();
    this.active.clear();
    this.last.clear();
    if (reset) this.streak.reset();
  }

  /** Consume the last kills before a choice, without replaying their sounds. */
  finishStep(w: World, player: string, after: number) {
    let kills = 0;
    for (const e of w.events) {
      if (
        e.id > after &&
        e.owner === player &&
        e.type === "kill" &&
        !e.silent &&
        !e.buddyEffect
      )
        kills++;
    }
    this.streak.advance(w.time, kills);
  }

  update(
    w: World,
    player: string,
    after: number,
    c: AudioContext,
    bus: GainNode,
    room: number,
    killRoom: number,
  ) {
    this.trim(false, room);
    this.trim(true, killRoom);
    let fired = false,
      hit = false,
      arcs = 0,
      kills = 0;
    for (const e of w.events) {
      if (e.id <= after || e.owner !== player || e.buddyEffect) continue;
      if (e.frontEffect === "chain-lightning") arcs++;
      if (e.silent) continue;
      if (e.type === "shot" && e.weapon && !e.frontEffect) fired = true;
      if (e.type === "hit" && e.weapon && !e.guard && (e.amount ?? 0) > 0)
        hit = true;
      if (e.type === "kill") kills++;
    }
    const milestone = this.streak.advance(w.time, kills);
    if (kills)
      this.play(
        milestone || kills > 1 ? "sweep" : "kill",
        c,
        bus,
        killRoom,
        milestone,
      );
    else if (hit) this.play("hit", c, bus, room);
    if (arcs) this.play("arc", c, bus, room);
    if (fired) this.play("shot", c, bus, room);
  }

  private play(
    kind: Accent,
    c: AudioContext,
    bus: GainNode,
    room: number,
    milestone = 0,
  ) {
    const now = c.currentTime;
    const kill = kind === "kill" || kind === "sweep";
    if (room <= 0) return;
    // A milestone may replace one of our own tails, never a game cue.
    if (milestone && this.active.size >= accentLimit) {
      const tail = [...this.active].find(([, dedicated]) => dedicated)?.[0];
      if (!tail) return;
      tail.stop();
      this.active.delete(tail);
    }
    if (
      this.active.size >= accentLimit ||
      this.count(kill) >= room ||
      (!milestone &&
        now - (this.last.get(kind) ?? -Infinity) <
          (kind === "arc" ? 0.12 : 0.075))
    )
      return;
    let buffer = this.buffers.get(kind);
    if (!buffer) {
      const samples = accentSamples(kind, c.sampleRate);
      buffer = c.createBuffer(1, samples.length, c.sampleRate);
      buffer.getChannelData(0).set(samples);
      this.buffers.set(kind, buffer);
    }
    const source = c.createBufferSource();
    source.buffer = buffer;
    if (milestone)
      source.playbackRate.value = 2 ** ([0, 2, 4, 5, 7, 9][milestone] / 12);
    source.connect(bus);
    source.onended = () => {
      this.active.delete(source);
      source.disconnect();
    };
    this.active.set(source, kill);
    this.last.set(kind, now);
    source.start(now);
  }
}
