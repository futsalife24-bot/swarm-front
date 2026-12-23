// ロビーに表示するバディ34体の名簿と、ロビー内を歩き回るための純粋な移動ロジック。
// モデル本体は public/assets/lobby-buddy/ に置き、選択された1体だけを遅延読み込みする。
// 34体合計約223MBのため、事前保存では任意パック lobby-buddies として扱う
// （scripts/asset-download-catalog.mjs がこのファイルの file: を拾う）。
// height はモーション再生時の最上点（モデル単位）、speed は推奨前進速度（モデル単位/秒）。
// どちらも 2026-12-23 のモーション付きGLB実測マニフェストに基づく。
// lift は原点が体の中心にあるヘンガーだけ床から持ち上げる量（モデル単位）。

export const BUDDY_GENRE_LABEL = { walk: "歩き", float: "浮遊", crawl: "這う" };

export const BUDDY_CAST = [
  { id: "dragon", name: "ドラゴン", genre: "walk", file: "dragon-walk.glb", clip: "Walk", height: 1.1903, speed: 0.186, lift: 0 },
  { id: "gujira", name: "グジラ", genre: "walk", file: "gujira-walk.glb", clip: "Walk", height: 1.1486, speed: 0.167, lift: 0 },
  { id: "kawazumo", name: "カワズモー", genre: "walk", file: "kawazumo-walk.glb", clip: "Walk", height: 1.7539, speed: 0.405, lift: 0 },
  { id: "centaur", name: "ケンタウロス", genre: "walk", file: "centaur-walk.glb", clip: "Walk", height: 2.053, speed: 0.35, lift: 0 },
  { id: "golem", name: "ゴーレム", genre: "walk", file: "golem-walk.glb", clip: "Walk", height: 2.3044, speed: 0.453, lift: 0 },
  { id: "dino", name: "ディノ", genre: "walk", file: "dino-walk.glb", clip: "Walk", height: 1.0016, speed: 0.35, lift: 0 },
  { id: "durahan", name: "デュラハン", genre: "walk", file: "durahan-walk.glb", clip: "Walk", height: 1.7297, speed: 0.573, lift: 0 },
  { id: "metalner", name: "メタルナー", genre: "walk", file: "metalner-walk.glb", clip: "Walk", height: 1.7213, speed: 0.513, lift: 0 },
  { id: "arc", name: "アーク", genre: "walk", file: "arc-walk.glb", clip: "Walk", height: 2.4782, speed: 0.219, lift: 0 },
  { id: "yggdrasil", name: "ユグドラシル", genre: "walk", file: "yggdrasil-walk.glb", clip: "Walk", height: 2.0785, speed: 0.271, lift: 0 },
  { id: "mocchi", name: "モッチー", genre: "walk", file: "mocchi-walk.glb", clip: "Walk", height: 1.1258, speed: 0.325, lift: 0 },
  { id: "pixie", name: "ピクシー", genre: "walk", file: "pixie-walk.glb", clip: "Walk", height: 1.9575, speed: 0.468, lift: 0 },
  { id: "kijin", name: "キジン", genre: "walk", file: "kijin-walk.glb", clip: "Walk", height: 3.6804, speed: 0.528, lift: 0 },
  { id: "zan", name: "ザン", genre: "walk", file: "zan-walk.glb", clip: "Walk", height: 1.7433, speed: 0.609, lift: 0 },
  { id: "liger", name: "ライガー", genre: "walk", file: "liger-walk.glb", clip: "Walk", height: 1.0683, speed: 0.35, lift: 0 },
  { id: "ham", name: "ハム", genre: "walk", file: "ham-walk.glb", clip: "Walk", height: 1.6765, speed: 0.273, lift: 0 },
  { id: "nyaa", name: "ニャー", genre: "walk", file: "nyaa-walk.glb", clip: "Walk", height: 1.1983, speed: 0.178, lift: 0 },
  { id: "plant", name: "プラント", genre: "walk", file: "plant-walk.glb", clip: "Walk", height: 1.6706, speed: 0.35, lift: 0 },
  { id: "arrowhead", name: "アローヘッド", genre: "walk", file: "arrowhead-walk.glb", clip: "Walk", height: 1.0451, speed: 0.35, lift: 0 },
  { id: "undine", name: "ウンディーネ", genre: "float", file: "undine-float.glb", clip: "Undine_Float", height: 2.5403, speed: 0.22, lift: 0 },
  { id: "illumine", name: "イルミネ", genre: "float", file: "illumine-float.glb", clip: "Illumine_Float", height: 2.0585, speed: 0.22, lift: 0 },
  { id: "ghost", name: "ゴースト", genre: "float", file: "ghost-float.glb", clip: "Ghost_Float", height: 1.3256, speed: 0.22, lift: 0 },
  { id: "gali", name: "ガリ", genre: "float", file: "gali-float.glb", clip: "Gali_Float", height: 1.2362, speed: 0.22, lift: 0 },
  { id: "henger", name: "ヘンガー", genre: "float", file: "henger-float.glb", clip: "Henger_Float", height: 2.2794, speed: 0.22, lift: 1.2 },
  { id: "joker", name: "ジョーカー", genre: "float", file: "joker-float.glb", clip: "Joker_Float", height: 1.2409, speed: 0.22, lift: 0 },
  { id: "shinryu", name: "シンリュウ", genre: "float", file: "shinryu-float.glb", clip: "Shinryu_Float", height: 4.249, speed: 0.22, lift: 0 },
  { id: "hinotori", name: "ヒノトリ", genre: "float", file: "hinotori-float.glb", clip: "Hinotori_Float", height: 1.4926, speed: 0.22, lift: 0 },
  { id: "kyubi", name: "キュービ", genre: "float", file: "kyubi-float.glb", clip: "Kyubi_Float", height: 2.2407, speed: 0.22, lift: 0 },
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
  for (let attempt = 0; attempt < 64; attempt++) {
    const angle = rng() * Math.PI * 2;
    const radius = Math.sqrt(rng());
    const x = area.center.x + Math.cos(angle) * radius * area.radiusX;
    const z = area.center.z + Math.sin(angle) * radius * area.radiusZ;
    if (!insideWander(x, z, area)) continue;
    if (Math.hypot(x - state.x, z - state.z) < 0.7) continue;
    if (!pathClearsAvoid(state, x, z, area)) continue;
    return { x, z };
  }
  return { x: area.center.x + 0.8, z: area.center.z };
}

export function createBuddyWander(start, rng = Math.random, area = BUDDY_WANDER) {
  const state = {
    x: start.x,
    z: start.z,
    heading: start.heading ?? -0.9,
    target: null,
    pause: 0.6,
    moving: false,
  };
  state.target = pickTarget(state, area, rng);
  return state;
}

function wrapAngle(angle) {
  while (angle > Math.PI) angle -= Math.PI * 2;
  while (angle < -Math.PI) angle += Math.PI * 2;
  return angle;
}

// 1フレーム分だけ進める。heading はモデルの正面（+Z）を向く rotation.y。
// 到着したら少し休み、次の目標へ向きを変えて歩き出す。
export function stepBuddyWander(state, dt, options) {
  const { speed, rng = Math.random, area = BUDDY_WANDER } = options;
  state.moving = false;
  if (!(dt > 0) || !(speed > 0)) return state;
  if (state.pause > 0) {
    state.pause -= dt;
    return state;
  }
  if (!state.target) state.target = pickTarget(state, area, rng);
  const dx = state.target.x - state.x;
  const dz = state.target.z - state.z;
  const distance = Math.hypot(dx, dz);
  if (distance < 0.08) {
    state.target = pickTarget(state, area, rng);
    state.pause = area.pauseMin + rng() * (area.pauseMax - area.pauseMin);
    return state;
  }
  const desired = Math.atan2(dx, dz);
  const turn = wrapAngle(desired - state.heading);
  const maxTurn = area.turnRate * dt;
  state.heading = wrapAngle(state.heading + Math.max(-maxTurn, Math.min(maxTurn, turn)));
  // 向きが大きくずれている間はその場で旋回する。進みながら回ると
  // 兵士の持ち場の境界で差し戻され続け、長時間固まってしまう。
  if (Math.abs(turn) > 0.6) return state;
  const pace = Math.max(0.25, Math.cos(turn));
  const step = Math.min(distance, speed * pace * dt);
  state.x += Math.sin(state.heading) * step;
  state.z += Math.cos(state.heading) * step;
  if (!insideWander(state.x, state.z, area)) {
    // 範囲の縁や兵士の持ち場へ入りかけたら、その場で次の目標を取り直す。
    state.x -= Math.sin(state.heading) * step;
    state.z -= Math.cos(state.heading) * step;
    state.target = pickTarget(state, area, rng);
    state.pause = 0.4;
    return state;
  }
  state.moving = step > 0;
  return state;
}
