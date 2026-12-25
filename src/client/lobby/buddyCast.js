// ロビーに表示するバディ34体の名簿と、ロビー内を歩き回るための純粋な移動ロジック。
// モデル本体は public/assets/lobby-buddy/ に置き、選択された1体だけを遅延読み込みする。
// 34体合計約223MBのため、事前保存では任意パック lobby-buddies として扱う
// （scripts/asset-download-catalog.mjs がこのファイルの file: を拾う）。
// height はモーション再生時の最上点（モデル単位）、speed は推奨前進速度（モデル単位/秒）。
// どちらも 2026-12-23 のモーション付きGLB実測マニフェストに基づく。
// idle は立ち止まる間に重ねる待機モーション（public/assets/lobby-buddy-idle/、1体約20KB）。
// 作り方は scripts/lobby-buddy-idle/。idle のない「這う」6体は従来どおり移動の動きを止めて待つ。
// lift は原点が体の中心にあるヘンガーだけ床から持ち上げる量（モデル単位）。

export const BUDDY_GENRE_LABEL = { walk: "歩き", float: "浮遊", crawl: "這う" };

export const BUDDY_CAST = [
  { id: "dragon", name: "ドラゴン", genre: "walk", file: "dragon-walk.glb", clip: "Walk", height: 1.1903, speed: 0.186, lift: 0, idle: "dragon-idle.glb" },
  { id: "gujira", name: "グジラ", genre: "walk", file: "gujira-walk.glb", clip: "Walk", height: 1.1486, speed: 0.167, lift: 0, idle: "gujira-idle.glb" },
  { id: "kawazumo", name: "カワズモー", genre: "walk", file: "kawazumo-walk.glb", clip: "Walk", height: 1.7539, speed: 0.405, lift: 0, idle: "kawazumo-idle.glb" },
  { id: "centaur", name: "ケンタウロス", genre: "walk", file: "centaur-walk.glb", clip: "Walk", height: 2.053, speed: 0.35, lift: 0, idle: "centaur-idle.glb" },
  { id: "golem", name: "ゴーレム", genre: "walk", file: "golem-walk.glb", clip: "Walk", height: 2.3044, speed: 0.453, lift: 0, idle: "golem-idle.glb" },
  { id: "dino", name: "ディノ", genre: "walk", file: "dino-walk.glb", clip: "Walk", height: 1.0016, speed: 0.35, lift: 0, idle: "dino-idle.glb" },
  { id: "durahan", name: "デュラハン", genre: "walk", file: "durahan-walk.glb", clip: "Walk", height: 1.7297, speed: 0.573, lift: 0, idle: "durahan-idle.glb" },
  { id: "metalner", name: "メタルナー", genre: "walk", file: "metalner-walk.glb", clip: "Walk", height: 1.7213, speed: 0.513, lift: 0, idle: "metalner-idle.glb" },
  { id: "arc", name: "アーク", genre: "walk", file: "arc-walk.glb", clip: "Walk", height: 2.4782, speed: 0.219, lift: 0, idle: "arc-idle.glb" },
  { id: "yggdrasil", name: "ユグドラシル", genre: "walk", file: "yggdrasil-walk.glb", clip: "Walk", height: 2.0785, speed: 0.271, lift: 0, idle: "yggdrasil-idle.glb" },
  { id: "mocchi", name: "モッチー", genre: "walk", file: "mocchi-walk.glb", clip: "Walk", height: 1.1258, speed: 0.325, lift: 0, idle: "mocchi-idle.glb" },
  { id: "pixie", name: "ピクシー", genre: "walk", file: "pixie-walk.glb", clip: "Walk", height: 1.9575, speed: 0.468, lift: 0, idle: "pixie-idle.glb" },
  { id: "kijin", name: "キジン", genre: "walk", file: "kijin-walk.glb", clip: "Walk", height: 3.6804, speed: 0.528, lift: 0, idle: "kijin-idle.glb" },
  { id: "zan", name: "ザン", genre: "walk", file: "zan-walk.glb", clip: "Walk", height: 1.7433, speed: 0.609, lift: 0, idle: "zan-idle.glb" },
  { id: "liger", name: "ライガー", genre: "walk", file: "liger-walk.glb", clip: "Walk", height: 1.0683, speed: 0.35, lift: 0, idle: "liger-idle.glb" },
  { id: "ham", name: "ハム", genre: "walk", file: "ham-walk.glb", clip: "Walk", height: 1.6765, speed: 0.273, lift: 0, idle: "ham-idle.glb" },
  { id: "nyaa", name: "ニャー", genre: "walk", file: "nyaa-walk.glb", clip: "Walk", height: 1.1983, speed: 0.178, lift: 0, idle: "nyaa-idle.glb" },
  { id: "plant", name: "プラント", genre: "walk", file: "plant-walk.glb", clip: "Walk", height: 1.6706, speed: 0.35, lift: 0, idle: "plant-idle.glb" },
  { id: "arrowhead", name: "アローヘッド", genre: "walk", file: "arrowhead-walk.glb", clip: "Walk", height: 1.0451, speed: 0.35, lift: 0, idle: "arrowhead-idle.glb" },
  { id: "undine", name: "ウンディーネ", genre: "float", file: "undine-float.glb", clip: "Undine_Float", height: 2.5403, speed: 0.22, lift: 0, idle: "undine-idle.glb" },
  { id: "illumine", name: "イルミネ", genre: "float", file: "illumine-float.glb", clip: "Illumine_Float", height: 2.0585, speed: 0.22, lift: 0, idle: "illumine-idle.glb" },
  { id: "ghost", name: "ゴースト", genre: "float", file: "ghost-float.glb", clip: "Ghost_Float", height: 1.3256, speed: 0.22, lift: 0, idle: "ghost-idle.glb" },
  { id: "gali", name: "ガリ", genre: "float", file: "gali-float.glb", clip: "Gali_Float", height: 1.2362, speed: 0.22, lift: 0, idle: "gali-idle.glb" },
  { id: "henger", name: "ヘンガー", genre: "float", file: "henger-float.glb", clip: "Henger_Float", height: 2.2794, speed: 0.22, lift: 1.2, idle: "henger-idle.glb" },
  { id: "joker", name: "ジョーカー", genre: "float", file: "joker-float.glb", clip: "Joker_Float", height: 1.2409, speed: 0.22, lift: 0, idle: "joker-idle.glb" },
  { id: "shinryu", name: "シンリュウ", genre: "float", file: "shinryu-float.glb", clip: "Shinryu_Float", height: 4.249, speed: 0.22, lift: 0, idle: "shinryu-idle.glb" },
  { id: "hinotori", name: "ヒノトリ", genre: "float", file: "hinotori-float.glb", clip: "Hinotori_Float", height: 1.4926, speed: 0.22, lift: 0, idle: "hinotori-idle.glb" },
  { id: "kyubi", name: "キュービ", genre: "float", file: "kyubi-float.glb", clip: "Kyubi_Float", height: 2.2407, speed: 0.22, lift: 0, idle: "kyubi-idle.glb" },
  { id: "worm", name: "ワーム", genre: "crawl", file: "worm-crawl.glb", clip: "Follow", height: 0.5518, speed: 0.086, lift: 0 },
  { id: "gel", name: "ゲル", genre: "crawl", file: "gel-crawl.glb", clip: "Follow", height: 0.5186, speed: 0.2082, lift: 0 },
  { id: "naga", name: "ナーガ", genre: "crawl", file: "naga-crawl.glb", clip: "Follow", height: 1.8236, speed: 0.1852, lift: 0 },
  { id: "nendoro", name: "ネンドロ", genre: "crawl", file: "nendoro-crawl.glb", clip: "Follow", height: 1.2503, speed: 0.212, lift: 0 },
  { id: "monolith", name: "モノリス", genre: "crawl", file: "monolith-crawl.glb", clip: "Follow", height: 1.1812, speed: 0.13, lift: 0 },
  { id: "suezo", name: "スエゾー", genre: "crawl", file: "suezo-crawl.glb", clip: "Follow", height: 1.181, speed: 0.17, lift: 0 },
];

export function findBuddy(id) {
  return BUDDY_CAST.find((buddy) => buddy.id === id) || BUDDY_CAST[0];
}

export function buddyIndex(id) {
  const index = BUDDY_CAST.findIndex((buddy) => buddy.id === id);
  return index < 0 ? 0 : index;
}

export function stepBuddyId(id, delta) {
  const count = BUDDY_CAST.length;
  return BUDDY_CAST[(buddyIndex(id) + delta % count + count) % count].id;
}

// 表示倍率: 体格差は残しつつ、ロビーで兵士（約1.95m）と並んで見える高さへ寄せる。
export function buddyScale(buddy) {
  const target = buddy.genre === "crawl" ? 0.9 : 1.2;
  return Math.min(1.6, Math.max(0.3, target / buddy.height));
}

// 徘徊範囲はデッキ中央の楕円。兵士の持ち場（avoid）には近づかない。
export const BUDDY_WANDER = {
  center: { x: 0.7, z: -0.1 },
  radiusX: 2.3,
  radiusZ: 1.5,
  avoid: { x: -0.52, z: 0.05, radius: 0.95 },
  turnRate: 1.6, // rad/秒。向き変更はこの速さで滑らかに行う
  turnRadius: 0.32,
  pauseMin: 1.2,
  pauseMax: 3.2,
};

function insideWander(x, z, area) {
  const nx = (x - area.center.x) / area.radiusX;
  const nz = (z - area.center.z) / area.radiusZ;
  if (nx * nx + nz * nz > 1) return false;
  return Math.hypot(x - area.avoid.x, z - area.avoid.z) >= area.avoid.radius;
}

// 現在地→目標の線分が兵士の持ち場（回避円）へ近づきすぎないか。
// 境界上で目標を取り直し続けて固まるのを防ぐため、少し余裕を持って除外する。
function pathClearsAvoid(state, x, z, area) {
  const dx = x - state.x;
  const dz = z - state.z;
  const lengthSq = dx * dx + dz * dz;
  const t =
    lengthSq === 0
      ? 0
      : Math.max(
          0,
          Math.min(
            1,
            ((area.avoid.x - state.x) * dx + (area.avoid.z - state.z) * dz) /
              lengthSq,
          ),
        );
  const nearestX = state.x + dx * t;
  const nearestZ = state.z + dz * t;
  return (
    Math.hypot(nearestX - area.avoid.x, nearestZ - area.avoid.z) >=
    area.avoid.radius + 0.04
  );
}

function pickTarget(state, area, rng) {
  let best = null;
  let bestScore = -Infinity;
  for (let attempt = 0; attempt < 48; attempt++) {
    const angle = rng() * Math.PI * 2;
    const radius = 0.8 * Math.sqrt(rng());
    const x = area.center.x + Math.cos(angle) * radius * area.radiusX;
    const z = area.center.z + Math.sin(angle) * radius * area.radiusZ;
    if (!insideWander(x, z, area)) continue;
    if (Math.hypot(x - state.x, z - state.z) < 0.7) continue;
    if (!pathClearsAvoid(state, x, z, area)) continue;
    // 旋回できる余地のない兵士の背後の細い通路は目標にしない。
    if (x - area.avoid.x < area.avoid.radius + 0.3) continue;
    const bearing = Math.atan2(x - state.x, z - state.z);
    const score = Math.cos(bearing - state.heading);
    if (score > 0.15) return { x, z };
    if (score > bestScore) {
      bestScore = score;
      best = { x, z };
    }
  }
  return best ?? { x: area.center.x + 0.8, z: area.center.z };
}

export function createBuddyWander(start, rng = Math.random, area = BUDDY_WANDER) {
  const state = {
    x: start.x,
    z: start.z,
    heading: start.heading ?? -0.9,
    target: null,
    pause: 0.6,
    moving: false,
    speedRatio: 0,
    ramp: 0,
    braking: false,
    pace: 1,
  };
  state.target = pickTarget(state, area, rng);
  return state;
}

function wrapAngle(angle) {
  while (angle > Math.PI) angle -= Math.PI * 2;
  while (angle < -Math.PI) angle += Math.PI * 2;
  return angle;
}

// 兵士と外周の隙間へ深く入り込む前に、開けた側へ弧を描いて戻す。
function steer(state, desired, area) {
  const dx = state.x - area.avoid.x;
  const dz = state.z - area.avoid.z;
  const nx = (state.x - area.center.x) / area.radiusX;
  const nz = (state.z - area.center.z) / area.radiusZ;
  const inner = Math.hypot(dx, dz) - area.avoid.radius;
  const outer = (1 - Math.hypot(nx, nz)) * Math.min(area.radiusX, area.radiusZ);
  const gap = Math.min(inner, outer);
  if (gap > area.turnRadius + 0.24) return desired;
  const safe = inner < outer
    ? Math.atan2(dx, dz)
    : Math.atan2(-nx / area.radiusX, -nz / area.radiusZ);
  if (Math.cos(state.heading - safe) > 0 && Math.cos(desired - safe) > 0)
    return desired;
  const openX =
    (area.avoid.x + area.avoid.radius + area.center.x + area.radiusX) / 2;
  return Math.atan2(openX - state.x, area.center.z - state.z);
}

// heading はモデルの正面（+Z）。加減速中も移動距離で旋回角を制限する。
export function stepBuddyWander(state, dt, options) {
  const { speed, rng = Math.random, area = BUDDY_WANDER, pause } = options;
  state.moving = false;
  state.speedRatio = 0;
  if (!(dt > 0) || !(speed > 0)) return state;
  if (state.pause > 0) {
    state.pause = Math.max(0, state.pause - dt);
    return state;
  }

  if (!state.target) state.target = pickTarget(state, area, rng);
  const distance = Math.hypot(state.target.x - state.x, state.target.z - state.z);
  if (!state.braking && distance < area.turnRadius) {
    state.braking = rng() < 0.22;
    state.target = pickTarget(state, area, rng);
  }
  const change = (state.braking ? -dt : dt) / 0.65;
  state.ramp = Math.max(0, Math.min(1, state.ramp + change));
  if (!state.ramp) {
    const min = pause?.min ?? area.pauseMin;
    const max = pause?.max ?? area.pauseMax;
    state.pause = min + rng() * (max - min);
    state.braking = false;
    return state;
  }

  const desired = Math.atan2(state.target.x - state.x, state.target.z - state.z);
  const turn = wrapAngle(steer(state, desired, area) - state.heading);
  const pace = Math.max(0.62, Math.cos(turn));
  state.pace += (pace - state.pace) * (1 - Math.exp(-dt * 6));
  const ramp = state.ramp ** 2 * (3 - 2 * state.ramp);
  const step = speed * dt * state.pace * ramp;
  const limit = Math.min(area.turnRate * dt, step / area.turnRadius);
  const heading = wrapAngle(state.heading + Math.max(-limit, Math.min(limit, turn)));
  let x = state.x + Math.sin(heading) * step;
  let z = state.z + Math.cos(heading) * step;
  if (!insideWander(x, z, area)) {
    // 境界ぎりぎりから外向きに開始した場合も、接線に沿って進む。
    const dx = state.x - area.avoid.x;
    const dz = state.z - area.avoid.z;
    const normal = Math.hypot(x - area.avoid.x, z - area.avoid.z) < area.avoid.radius
      ? Math.atan2(dx, dz)
      : Math.atan2(
          (area.center.x - state.x) / area.radiusX ** 2,
          (area.center.z - state.z) / area.radiusZ ** 2,
        );
    const tangent = normal + (wrapAngle(heading - normal) < 0 ? -1 : 1) * 1.42;
    x = state.x + Math.sin(tangent) * step;
    z = state.z + Math.cos(tangent) * step;
  }
  state.speedRatio = Math.hypot(x - state.x, z - state.z) / (speed * dt);
  state.x = x;
  state.z = z;
  state.heading = heading;
  state.moving = state.speedRatio > 0;
  return state;
}
