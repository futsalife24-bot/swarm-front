import { mapFor, stageFor } from "../shared/stages";
import { reloadDuration, WAVE_INTERVAL, stats } from "../shared/defs";
import { visible, type Player, type World } from "../shared/game";
import { advanceHpTrail, type HpTrailState } from "./low-risk-game-feel";
import type { OptionalGameFeelLevel } from "./environment-preferences";
let hpTrail: HpTrailState | undefined;
// Mirrors the authoritative revive rule in src/shared/game.ts (range and hold time).
const REVIVE_RANGE = 3.5,
  REVIVE_TIME = 2.5;
export type Rescue =
  | { state: "none" }
  | { state: "far"; distance: number }
  | { state: "blocked" }
  | { state: "ready"; progress: number };
// What the rescuer needs to know: who is being revived and which condition is missing.
export function rescue(w: World, id: string): Rescue {
  const self = w.players.find((p) => p.id === id);
  if (!self || self.hp <= 0) return { state: "none" };
  const downed = w.players.filter(
    (p) => p.id !== id && p.connected && p.hp <= 0 && p.down > 0,
  );
  if (!downed.length) return { state: "none" };
  // Prefer a target the server would actually accept over the merely closest one.
  const rank = (p: Player) => {
    const d = Math.hypot(p.x - self.x, p.z - self.z);
    return (
      (d >= REVIVE_RANGE ? 2 : visible(self, p, mapFor(w).blocks) ? 0 : 1) *
        1e4 +
      d
    );
  };
  const target = downed.reduce((a, b) => (rank(a) <= rank(b) ? a : b));
  const distance = Math.hypot(target.x - self.x, target.z - self.z);
  if (distance >= REVIVE_RANGE) return { state: "far", distance };
  if (!visible(self, target, mapFor(w).blocks)) return { state: "blocked" };
  return { state: "ready", progress: target.revive / REVIVE_TIME };
}
const RESCUE_NOTE: Record<Rescue["state"], string> = {
  none: "対象なし",
  far: "近づく",
  blocked: "遮蔽物",
  ready: "長押し",
};
export function setControlMarkup(button: HTMLElement, markup: string) {
  const face = button.querySelector<HTMLElement>(":scope > .c4-control-face");
  if (face) face.innerHTML = markup;
  else button.innerHTML = markup;
}
function updateRevive(w: World, id: string) {
  const r = rescue(w, id),
    b = document.getElementById("revive")!,
    ratio = r.state === "ready" ? Math.max(0, Math.min(1, r.progress)) : 0,
    note =
      r.state === "far"
        ? r.distance.toFixed(1) + "m"
        : ratio > 0
          ? (ratio * REVIVE_TIME).toFixed(1) + "s"
          : RESCUE_NOTE[r.state];
  b.style.setProperty("--remaining", String(ratio));
  b.classList.toggle("cooling", ratio > 0);
  b.classList.toggle("idle", r.state === "none");
  b.dataset.remaining = String(ratio);
  b.dataset.rescue = r.state;
  b.setAttribute("aria-label", "蘇生 · " + RESCUE_NOTE[r.state]);
  setControlMarkup(b, "<span>蘇生</span><small>" + note + "</small>");
}
export function updateCooldowns(w: World, id: string, solo = false) {
  const p = w.players.find((x) => x.id === id)!;
  const duration = reloadDuration(p.weapons[p.slot], p.ammo[p.slot]);
  for (const [id, label, left, total] of [
    ["dodge", "回避", p.evadeCd, 2.2],
    ["reload", "装填", p.reload, duration],
  ] as const) {
    const b = document.getElementById(id)!;
    const wasCooling = b.classList.contains("cooling");
    const remaining = Math.max(0, left),
      ratio = Math.max(0, Math.min(1, remaining / total));
    b.style.setProperty("--remaining", String(ratio));
    b.classList.toggle("cooling", remaining > 0);
    if (remaining > 0) b.classList.remove("ready-pulse");
    else if (wasCooling) b.classList.add("ready-pulse");
    b.setAttribute(
      "aria-label",
      label +
        (remaining > 0 ? " 残り" + remaining.toFixed(1) + "秒" : " 準備完了"),
    );
    b.dataset.remaining = String(ratio);
    setControlMarkup(
      b,
      "<span>" +
        label +
        "</span><small>" +
        (remaining > 0 ? remaining.toFixed(1) + "s" : "READY") +
        "</small>",
    );
  }
  if (!solo) updateRevive(w, id);
}
const esc = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );
// The rescuer saw nothing at all before this: no progress, no reason for failure.
function rescueMarkup(w: World, id: string) {
  const r = rescue(w, id);
  if (r.state === "none") return "";
  const detail =
    r.state === "far"
      ? "あと " + (r.distance - REVIVE_RANGE).toFixed(1) + "m 近づく"
      : r.state === "blocked"
        ? "遮蔽物があります。回り込んでください"
        : "蘇生を長押し";
  return (
    '<div class="rescue" data-rescue="' +
    r.state +
    '">味方がダウン<small>' +
    detail +
    "</small>" +
    (r.state === "ready"
      ? '<progress value="' + r.progress + '" max="1"></progress>'
      : "") +
    "</div>"
  );
}
export function hudMarkup(
  w: World,
  id: string,
  status: string,
  hpMax = 160,
  waveStatus?: string,
  labels?: {
    mission: string;
    detail: string;
    weapon: string;
    help: string;
    time?: string;
    englishMission?: string;
    expRatio?: number;
  },
  delayedHp: OptionalGameFeelLevel = "off",
  useWeaponCards = true,
) {
  const p = w.players.find((p) => p.id === id)!;
  hpTrail = advanceHpTrail(
    hpTrail,
    p.hp,
    hpMax,
    performance.now(),
    `${w.run}:${id}`,
    delayedHp,
  );
  const bosses = w.enemies.filter(
      (e) => (e.kind === "boss" || e.kind === "harrow") && e.hp > 0,
    ),
    boss = bosses[0];
  const next =
    waveStatus ??
    (w.waveClearAt != null
      ? "WAVE CLEAR · 次波 " +
        Math.max(0, Math.ceil(WAVE_INTERVAL - (w.time - w.waveClearAt))) +
        "秒"
      : w.enemies.length + " 体 · " + w.totalKills + " 撃破");
  const weaponCardMarkup = (
    slot: number,
    position: "front" | "back",
    wrapped = true,
  ) => {
    if (position === "back" && p.weapons.length === 1)
      return (
        '<div class="weapon-card standby" data-weapon-slot="' +
        slot +
        '" data-position="back" aria-hidden="true"><span class="hud-kicker">AMMO</span>' +
        '<span class="weapon-name">予備武器なし</span><div class="ammo-line">' +
        '<span class="ammo-label">待機</span><b>--</b></div>' +
        '<div class="ammo-ticks" aria-hidden="true"></div><small>予備枠</small></div>'
      );
    const def = stats(p.weapons[slot]);
    const ammo = p.ammo[slot];
    const reloading = slot === p.slot && p.reload > 0;
    const contents =
      '<span class="hud-kicker" aria-hidden="true">AMMO</span><span class="weapon-name">' +
      esc(def.name) +
      " · " +
      (slot + 1) +
      "/" +
      p.weapons.length +
      '</span><div class="ammo-line"><span class="ammo-label">' +
      (reloading ? "装填中" : ammo === 0 ? "弾切れ" : "残弾") +
      "</span><b>" +
      (reloading ? p.reload.toFixed(1) : ammo) +
      " <small>" +
      (reloading ? "秒" : "/ " + def.mag) +
      '</small></b></div><div class="ammo-ticks" aria-hidden="true"></div><small>' +
      (labels
        ? esc(labels.weapon)
        : "未確定 " + (w.pending[id] ?? []).length + " · " + esc(status)) +
      "</small>";
    if (!wrapped) return contents;
    return (
      '<div class="weapon-card' +
      (reloading ? " reloading" : ammo === 0 ? " empty" : "") +
      '" data-weapon-slot="' +
      slot +
      '" data-position="' +
      position +
      '"' +
      (position === "back" ? ' aria-hidden="true"' : "") +
      ">" +
      contents +
      "</div>"
    );
  };
  const backSlot = (p.slot + 1) % p.weapons.length;
  return (
    '<div class="hud-rail"><div class="vitals' +
    (p.hp <= 40 ? " critical" : "") +
    '"><div class="vital-number"><small>' +
    (p.hp <= 0 ? "DOWN" : p.hp <= 40 ? "HP · 危険" : "HP") +
    '</small><span class="hud-kicker" aria-hidden="true">VITALS</span><b>' +
    Math.ceil(p.hp) +
    "<small> / " +
    Math.round(hpMax) +
    '</small></b></div><div class="hp"><i class="hp-trail" style="width:' +
    (hpTrail.trail / hpMax) * 100 +
    '%"></i><i class="hp-current" style="width:' +
    (p.hp / hpMax) * 100 +
    '%"></i></div><div class="squad-strip">' +
    w.players
      .filter((a) => a.id !== id)
      .map(
        (a, i) =>
          "<span>味方" +
          (i + 1) +
          " " +
          (!a.connected ? "切断" : a.hp <= 0 ? "DOWN" : Math.ceil(a.hp)) +
          "</span>",
      )
      .join("") +
    '</div></div><div class="mission-hud"><div class="mission-line"><span class="hud-kicker" aria-hidden="true">' +
    esc(labels?.englishMission ?? "MISSION") +
    "</span><b>" +
    (labels
      ? esc(labels.mission)
      : "ST " +
        stageFor(w).id +
        " · WAVE " +
        w.wave +
        " / " +
        stageFor(w).waves.length +
        (boss ? " · ボス " + bosses.length + "体" : "")) +
    // The pause control lives outside this markup: everything here is replaced
    // ten times a second, which drops taps that land mid-rewrite.
    '</b><span class="mission-clock">' +
    esc(
      labels?.time ??
        `${Math.floor(w.time / 60)}:${String(Math.floor(w.time % 60)).padStart(2, "0")}`,
    ) +
    "</span></div>" +
    (labels?.expRatio === undefined
      ? ""
      : '<div class="exp-meter" aria-hidden="true"><span>EXP</span><i><b style="width:' +
        Math.round(Math.max(0, Math.min(1, labels.expRatio)) * 100) +
        '%"></b></i></div>') +
    "<small>" +
    (labels ? esc(labels.detail) : next) +
    "</small>" +
    (boss
      ? '<div class="boss-meter"><i style="width:' +
        (bosses.reduce((sum, e) => sum + e.hp, 0) /
          bosses.reduce((sum, e) => sum + e.maxHp, 0)) *
          100 +
        '%"></i></div>'
      : "") +
    '</div><div class="weapon-hud' +
    (p.reload > 0 ? " reloading" : p.ammo[p.slot] === 0 ? " empty" : "") +
    '" data-ammo="' +
    p.ammo[p.slot] +
    '" data-weapon-slot="' +
    p.slot +
    (useWeaponCards ? '" data-weapon-count="' + p.weapons.length : "") +
    '">' +
    (useWeaponCards
      ? weaponCardMarkup(p.slot, "front") +
        weaponCardMarkup(backSlot, "back") +
        '<span class="weapon-back-ammo">' +
        (p.weapons.length === 1
          ? "予備武器なし"
          : "予備 残弾 " +
            p.ammo[backSlot] +
            " / " +
            stats(p.weapons[backSlot]).mag) +
        "</span>"
      : weaponCardMarkup(p.slot, "front", false)) +
    '</div></div><div class="crosshair ' +
    (p.hurt > 0 ? "hurt" : "") +
    '">+</div>' +
    (p.hp > 0 && p.reload > 0
      ? '<div class="reload-cue">装填中 · ' + p.reload.toFixed(1) + "秒</div>"
      : "") +
    (p.hurt > 0 ? '<div class="damage"></div>' : "") +
    (p.hp <= 0
      ? '<div class="downed">DOWNED<small>' +
        (p.down > 0 ? "味方の蘇生を待っています" : "部隊の戦闘を観戦中") +
        '</small><progress value="' +
        p.revive +
        '" max="2.5"></progress></div>'
      : rescueMarkup(w, id)) +
    '<div class="pc-help">' +
    (labels
      ? esc(labels.help)
      : "WASD 移動 · マウス 照準/射撃 · R 装填 · Q 切替 · SPACE 回避 · F ジャンプ · E 蘇生") +
    "</div>"
  );
}
