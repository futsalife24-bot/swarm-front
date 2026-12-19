import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import "./fonts.css";
import bakedSoldierMotions from "./soldier-motion.generated.json";
const stage = document.querySelector("#stage");
var SOLDIERS = [
  { name: "兵士", kind: "soldier", sex: "m", sexLabel: "男" },
  { name: "ヨスガ", kind: "buddy", sex: "buddy", sexLabel: "バディ" },
];

/* Z7 つぶやき：兵士のつぶやきのみ（文字）。28字以内・1行14字までに収まる
         短い文だけを使う。 */
var SOLDIER_LINES = [
  "…異常なし。静かなもんだ。",
  "ヨスガ、今日も頼むぞ。",
  "装備よし。いつでも行ける。",
  "風が気持ちいいな、ここは。",
  "次の出撃まで、もう少し待機。",
];
var reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/* 1152×648 を等比で収め、横画面では余った方向にステージを広げる。
         ズームや横引き伸ばしはせず、ポートレート時の回転と安全領域は維持する。 */
var LOBBY_WIDTH = 1152;
var LOBBY_HEIGHT = 648;
var stageWidthNow = LOBBY_WIDTH;
var stageHeightNow = LOBBY_HEIGHT;
var viewRotated = false;
var stageScaleNow = 1; /* 現在の表示倍率（3D側のドラッグ計算が参照する） */
function fitStage() {
  var el = $("#stage");
  var vv = window.visualViewport;
  var safe = getComputedStyle(document.body);
  var x = parseFloat(safe.paddingLeft),
    y = parseFloat(safe.paddingTop);
  var w =
    (vv ? vv.width : window.innerWidth) - x - parseFloat(safe.paddingRight);
  var h =
    (vv ? vv.height : window.innerHeight) - y - parseFloat(safe.paddingBottom);
  if (w <= 0 || h <= 0) return;
  viewRotated = h > w;
  var s = viewRotated
    ? Math.min(w / LOBBY_HEIGHT, h / LOBBY_WIDTH)
    : Math.min(w / LOBBY_WIDTH, h / LOBBY_HEIGHT);
  stageScaleNow = s;
  stageWidthNow = viewRotated ? LOBBY_WIDTH : Math.max(LOBBY_WIDTH, w / s);
  stageHeightNow = viewRotated ? LOBBY_HEIGHT : Math.max(LOBBY_HEIGHT, h / s);
  el.style.width = stageWidthNow + "px";
  el.style.height = stageHeightNow + "px";
  el.style.setProperty("--lobby-center-offset", (stageWidthNow - LOBBY_WIDTH) / 2 + "px");
  el.style.left = x + (viewRotated ? w + LOBBY_HEIGHT * s : w - stageWidthNow * s) / 2 + "px";
  el.style.top = y + (viewRotated ? (h - LOBBY_WIDTH * s) / 2 : 0) + "px";
  el.style.transform =
    (viewRotated ? "rotate(90deg) " : "") + "scale(" + s + ")";
  el.style.setProperty(
    "--touch",
    Math.min(90, Math.max(52, Math.ceil(44 / s))) + "px",
  );
  el.style.setProperty(
    "--jp",
    Math.min(23, Math.max(14, Math.ceil(11 / s))) + "px",
  );
  el.style.setProperty(
    "--en",
    Math.min(19, Math.max(11, Math.ceil(9 / s))) + "px",
  );
  el.classList.toggle("small", s < 0.69);
  el.classList.toggle("tight", s < 0.59);
}
window.addEventListener("resize", fitStage);
window.addEventListener("orientationchange", function () {
  setTimeout(fitStage, 60);
  setTimeout(fitStage, 320);
});
if (window.visualViewport)
  window.visualViewport.addEventListener("resize", fitStage);

function $(s, r) {
  return (r || document).querySelector(s);
}
function $all(s, r) {
  return Array.prototype.slice.call((r || document).querySelectorAll(s));
}
var mutterIdx = -1;
function showMutter() {
  mutterIdx = (mutterIdx + 1) % SOLDIER_LINES.length;
  $("#mutter-text").textContent = SOLDIER_LINES[mutterIdx];
  $("#mutter").hidden = false;
}
setInterval(showMutter, 9000);

/* ================= LOBBY: 3Dシーン（原典の形式：モデルを実際に配置） =================
         構成は3層：遠景＝正本画像プレート／中景＝手続き生成のシルエット帯／近景＝観測デッキ（3D）。
         パン時はレイヤーごとのグループを別々の量だけ動かして視差を作る（遠＜中＜近）。
         キャストは1枚絵ではなく、ゲーム内の骨入れ済みGLBモデル（兵士1体＋バディ1体）を GLTFLoader で読み込んで個別に配置する。
         セルルックは応用3の構造：ベタ塗り（陰影を焼き込まないフラットな色）→環境色→メインライト→
         琥珀のリムライト（フレネルシェル）。顔まわりは凹凸の影を作らず、背景には常時フォグで奥行き。 */
var focusedIdx = 0;
var sceneReady = false;
/* キャストの配置（2026-11-27：兵士1＋バディ1）。hitR/hitH はタップ判定の
         円柱、shadowR は接地シャドウの半径で、体格に合わせて個別に持つ。
         ヨスガは兵士の横（画面右）に少し手前へ置く。中心間距離は約1.03mで、
         両者の当たり判定（0.46＋0.34＝0.80m）と重ならない。 */
/* キャストの配置。向きは工程0の採用向き R1（2026-12-06 確定）：
         兵士 ry = −3π/4、ヨスガ ry = −0.9。 */
var SOLDIER_POS = [
  {
    x: -0.52,
    z: 0.05,
    ry: (-3 * Math.PI) / 4,
    hitR: 0.46,
    hitH: 1.95,
    shadowR: 0.46,
  },
  { x: 0.48, z: 0.28, ry: -0.9, hitR: 0.34, hitH: 0.85, shadowR: 0.34 },
];
/* ロビーに配置するモデル（ゲーム内の骨入れ済みGLB）。
         2026-11-27 のキャスト変更で兵士は m1-standard のみ＋バディのヨスガ。
         この並びを差し替えるだけで後から変更できる（従来の流儀）。
         外した f1-standard / f3-recon / r2m2-blast の GLB は assets に残してあり、
         戻す場合はこの配列と SOLDIER_POS / SOLDIERS へ行を足す。 */
var MODEL_FILES = [
  // 兵士（男）m1-standard と 20261125-motion-audit の yosuga-new.glb の凍結原本。
  import.meta.env.BASE_URL + "assets/lobby/m1-standard.glb",
  import.meta.env.BASE_URL + "assets/lobby/yosuga.glb",
];
/* ヨスガは実寸（メッシュ実測 高さ約0.78m）のまま：拡大して大きく見せない。
         兵士 m1 は実測 約1.87m × 1.04 ≒ 1.94m で、実寸比（約0.4倍）を保つ。 */
var MODEL_SCALE = [1.04, 1.0];
/* 待機・休憩は持続。点検・敬礼は一度演じてから待機へ戻す。 */
var POSE_CLIPS = [
  { clip: "Idle", ts: 1, still: 0 },
  { clip: "Lobby_GearCheck", ts: 1, once: true, still: 1.38 },
  { clip: "Lobby_Salute", ts: 1, once: true, still: 0.75 },
  { clip: "Lobby_Rest", ts: 1, still: 0 },
];
function makeBakedSoldierClip(spec) {
  return new THREE.AnimationClip(spec.name, spec.duration, spec.tracks.map(
    ([name, times, values]) => name.endsWith(".quaternion")
      ? new THREE.QuaternionKeyframeTrack(name, times, values)
      : new THREE.VectorKeyframeTrack(name, times, values),
  ));
}
/* バディ（ヨスガ）のポーズ割当：待機（Idle）クリップのみを使う。
         ヨスガの持つ Attack / Display / Follow / Skill はロビーでは再生しない
         （2026-11-27：バディも待機のみ・移動なし）。どのタブを選んでも Idle に
         なるため、ポーズ切替操作でバディが動き出すことはない。 */
var BUDDY_POSE_CLIPS = [
  { clip: "Idle", ts: 1 } /* 待機 */,
  { clip: "Idle", ts: 1 } /* 点検 → Idle のまま */,
  { clip: "Idle", ts: 1 } /* 敬礼 → Idle のまま */,
  { clip: "Idle", ts: 0.7 } /* 休憩：Idle をゆっくりに */,
];
/* 背景テーマ対応表：時間帯と画風のテーマごとに、遠層（far＝
         空と山だけの不透明画像）と中層（mid＝建物だけの透過画像）の実画像ペアを持つ。
         far と mid は同じ構図の対で、同じ大きさ・位置・拡大率で重ねて表示する。
         初期表示は sunset（採用確定した A 案＝CAM-A 夕景）。URL の ?theme で
         固定も可。ユーザーが手動で切り替えたら、その選択が優先される。 */
var BG_THEMES = {
  dawn: {
    far: import.meta.env.BASE_URL + "assets/lobby/dawn-far.webp",
    mid: import.meta.env.BASE_URL + "assets/lobby/dawn-mid.webp",
    label: "夜明け",
  },
  day: {
    far: import.meta.env.BASE_URL + "assets/lobby/day-far.webp",
    mid: import.meta.env.BASE_URL + "assets/lobby/day-mid.webp",
    label: "昼",
  },
  sunset: {
    far: import.meta.env.BASE_URL + "assets/lobby/sunset-far.webp",
    mid: import.meta.env.BASE_URL + "assets/lobby/sunset-mid.webp",
    label: "夕焼け",
  },
  night: {
    far: import.meta.env.BASE_URL + "assets/lobby/night-far.webp",
    mid: import.meta.env.BASE_URL + "assets/lobby/night-mid.webp",
    label: "夜",
  },
  seiryoku: {
    far: import.meta.env.BASE_URL + "assets/lobby/seiryoku-far.webp",
    mid: import.meta.env.BASE_URL + "assets/lobby/seiryoku-mid.webp",
    label: "青緑",
  },
  sumi: {
    far: import.meta.env.BASE_URL + "assets/lobby/sumi-far.webp",
    mid: import.meta.env.BASE_URL + "assets/lobby/sumi-mid.webp",
    label: "水墨",
  },
};
/* 初期テーマは採用確定した A 案（CAM-A 夕景）に合わせて sunset を既定にする。
         ?theme の指定と、ハンバーガー内での手動切替は従来どおり。 */
var themeKey = "sunset";
try {
  var themeParam = new URLSearchParams(window.location.search).get("theme");
  if (themeParam && BG_THEMES[themeParam]) themeKey = themeParam;
} catch (e) {}
var BG_THEME = BG_THEMES[themeKey];
/* テーマ切替：3D側のテクスチャ（window.__applyBgTheme）と代替表示の画像を
         差し替え、切替ボタンの選択状態を合わせる。 */
function setBgTheme(key) {
  if (!BG_THEMES[key]) return;
  themeKey = key;
  BG_THEME = BG_THEMES[key];
  stage.dataset.bgTheme = key;
  var z2t = $("#z2-theme");
  if (z2t) z2t.textContent = BG_THEME.label;
  $all(".theme-btn").forEach(function (b) {
    b.classList.toggle("on", b.getAttribute("data-theme") === key);
  });
  var vista = $(".hf-vista");
  if (vista) vista.src = BG_THEME.far;
  var vistaMid = $(".hf-mid");
  if (vistaMid) vistaMid.src = BG_THEME.mid;
  if (window.__applyBgTheme) window.__applyBgTheme(key);
}
$all(".theme-btn").forEach(function (b) {
  b.addEventListener("click", function () {
    setBgTheme(b.getAttribute("data-theme"));
  });
});
setBgTheme(themeKey);
SOLDIERS.forEach(function (s) {
  s.pose = 0;
});

/* 選択だけを行う（タップでカメラは寄らない。移動はドラッグパン専任）。
         Z6 名前プレート（工程1）：選択中ユニットの名前＋有効な項目だけを出す。
         兵士とヨスガの組み合わせは実際に描画しているキャストを参照する。
         ポーズタブは兵士選択時だけ表示。 */
const poseToggle = $("#pose-toggle"),
  poseOptions = $("#pose-options");
function expandPoses(open) {
  poseToggle.setAttribute("aria-expanded", String(open));
  poseOptions.inert = !open;
  const current = poseOptions.querySelector(".on").textContent;
  $("#pose-current").textContent = open ? "閉じる" : current;
  poseToggle.setAttribute(
    "aria-label",
    open ? "モーションを閉じる" : "モーションを選ぶ　現在は" + current,
  );
  for (const button of poseOptions.children)
    button.setAttribute(
      "aria-pressed",
      String(button.classList.contains("on")),
    );
}
poseToggle.onclick = () => expandPoses(poseOptions.inert);
document.addEventListener(
  "pointerdown",
  (e) => {
    if (!poseOptions.inert && !e.target.closest("#fp-poses"))
      expandPoses(false);
  },
  true,
);
document.addEventListener("keydown", (e) => {
  if (!poseOptions.inert && e.key === "Escape") {
    expandPoses(false);
    poseToggle.focus();
  }
});
function selectSoldier(i) {
  focusedIdx = ((i % SOLDIERS.length) + SOLDIERS.length) % SOLDIERS.length;
  var s = SOLDIERS[focusedIdx];
  $("#fp-poses").style.display = s.kind === "soldier" ? "" : "none";
  $all("#fp-poses .fp-pose").forEach(function (b, bi) {
    b.classList.toggle("on", bi === s.pose);
  });
  expandPoses(false);
  if (window.__ring) {
    var rp =
      (window.__unitPos && window.__unitPos[focusedIdx]) ||
      SOLDIER_POS[focusedIdx];
    window.__ring.position.set(rp.x, 0.05, rp.z);
  }
}
$all("#fp-poses .fp-pose").forEach(function (b) {
  b.addEventListener("click", function () {
    SOLDIERS[focusedIdx].pose = parseInt(b.getAttribute("data-pose"), 10);
    if (window.__applyPose) window.__applyPose(focusedIdx);
    $all("#fp-poses .fp-pose").forEach(function (x, xi) {
      x.classList.toggle("on", xi === SOLDIERS[focusedIdx].pose);
    });
    expandPoses(false);
    poseToggle.focus({ preventScroll: true });
  });
});

/* ===== カメラ：ショット定義と自動カメラ（工程2 §2-3〜§2-6） =====
         操作はドラッグパン（レイヤー別の視差つき）に一本化する。
         ピンチ／ホイールの拡縮と、倍率表示・ズームリセット類のUIは廃止。
         ショットはデータとして持つ：CAM-A「DECK WIDE」FL40／CAM-B「PAIR MEDIUM」
         FL130（縦 fov 8.66°、兵士全身が画面高さの約65%になる工程0の確定構図）。
         フィルム高 19.6875mm の固定（縦横比で FL がずれない扱い）は両ショット共通。
         自動カメラの状態機械（AUTO／HOLD／MANUAL）本体は initScene3D 内に置き、
         ここでは Z8 表示の更新・UI 側からの通知ブリッジ・Z10 の配線だけを持つ。
         fogNear は「カメラ→人物の距離＋2m 以上」に置き、人物へフォグをかけない。 */
var CAM_SHOTS = {
  "CAM-A": {
    name: "DECK WIDE",
    fl: 40,
    fov: 27.65,
    pos: [0.0, 1.6, 12.4],
    look: [1.38, 1.28, 0],
    holdSec: 10,
    moveType: "lateral",
    moveDist: 0.6,
    rollDeg: 0.4,
    fogNear: 15,
    fogFar: 85,
  },
  "CAM-B": {
    name: "PAIR MEDIUM",
    fl: 130,
    fov: 8.66,
    pos: [-5.2183, 0.8746, 19.8678],
    look: [0.07, 1.02, 0],
    holdSec: 8,
    moveType: "dolly",
    moveDist: 0.6,
    rollDeg: -0.3,
    fogNear: 23.5,
    fogFar: 115,
  },
};
var SHOT_ORDER = ["CAM-A", "CAM-B"];
var currentShotId = "CAM-A";
var BASE_POS = null,
  BASE_LOOK = null;
var camModeLabel = reduced ? "MANUAL" : "AUTO";
/* 画角と自動カメラの現在の状態 */
function renderCamInfo() {
  var sh = CAM_SHOTS[currentShotId];
  var el = $("#cam-info");
  stage.dataset.shot = currentShotId;
  if (el)
    el.textContent = currentShotId + " ｜ " + sh.fl + "mm ｜ " + camModeLabel;
  var st = $("#autocam-state");
  if (st) st.textContent = camModeLabel;
  var btn = $("#btn-autocam");
  if (btn) btn.setAttribute("data-mode", camModeLabel);
}
renderCamInfo();
/* initScene3D が登録する状態機械へのブリッジ（未登録の間は無視する） */
var camImpl = null;
function camNotify(kind) {
  if (camImpl) camImpl(kind);
}

/* Z10 配線（工程2）：#28 自動カメラ切替／UI非表示 */
var autocamBtn = $("#btn-autocam");
if (autocamBtn)
  autocamBtn.addEventListener("click", function () {
    camNotify("toggle");
  });
var uihideBtn = $("#btn-uihide");
if (uihideBtn)
  uihideBtn.addEventListener("click", function () {
    stage.classList.add("ui-hidden");
  });
/* UI 非表示中：UI を戻すタップは戻すだけで消費し、背後のキャンバスへ渡さない。
         消費するのは復帰タップに続く click 1回だけ（時刻窓は使わない） */
var uiJustRestored = false;
stage.addEventListener(
  "pointerdown",
  function (e) {
    if (!stage.classList.contains("ui-hidden")) return;
    stage.classList.remove("ui-hidden");
    uiJustRestored = true;
    e.stopPropagation();
    e.preventDefault();
  },
  true,
);
stage.addEventListener(
  "click",
  function (e) {
    if (uiJustRestored) {
      uiJustRestored = false;
      e.stopPropagation();
      e.preventDefault();
    }
  },
  true,
);

function initScene3D() {
  var wrap = $("#scene3d");
  var renderer = new THREE.WebGLRenderer({ antialias: true });
  var drawRatio = 0, drawWidth = 0, drawHeight = 0;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  wrap.appendChild(renderer.domElement);

  var scene = new THREE.Scene();
  scene.background = new THREE.Color(0x1a2639);
  scene.fog = new THREE.Fog(
    0x25344e,
    CAM_SHOTS["CAM-A"].fogNear,
    CAM_SHOTS["CAM-A"].fogFar,
  );
  var shot = CAM_SHOTS[currentShotId];
  var camera = new THREE.PerspectiveCamera(shot.fov, LOBBY_WIDTH / LOBBY_HEIGHT, 0.1, 220);
  camera.position.set(shot.pos[0], shot.pos[1], shot.pos[2]);
  BASE_POS = new THREE.Vector3(shot.pos[0], shot.pos[1], shot.pos[2]);
  BASE_LOOK = new THREE.Vector3(shot.look[0], shot.look[1], shot.look[2]);
  /* 全ショットの基準位置／注視点（切替時はここから BASE_POS／BASE_LOOK へ写す） */
  var SHOT_BASE = {};
  SHOT_ORDER.forEach(function (id) {
    var s = CAM_SHOTS[id];
    SHOT_BASE[id] = {
      pos: new THREE.Vector3(s.pos[0], s.pos[1], s.pos[2]),
      look: new THREE.Vector3(s.look[0], s.look[1], s.look[2]),
    };
  });
  var camPosNow =
    BASE_POS.clone(); /* その時点の実カメラ位置（保持中の動き込み） */

  /* 背景レイヤー：遠層／中層／近層をグループ分けし、パン時に別々の量を動かして視差を作る */
  var farGroup = new THREE.Group();
  scene.add(farGroup);
  var midGroup = new THREE.Group();
  scene.add(midGroup);
  var nearGroup = new THREE.Group();
  scene.add(nearGroup);
  /* ドラッグパン（単位は設計px）。横がメイン、縦は小さめ。端で止まるクランプ付き */
  var panX = 0,
    panY = 0,
    panTX = 0,
    panTY = 0,
    panVelX = 0,
    panVelY = 0;
  var PAN_X_MAX = 240,
    PAN_Y_MAX = 36;
  function clampPanX(v) {
    return Math.max(-PAN_X_MAX, Math.min(PAN_X_MAX, v));
  }
  function clampPanY(v) {
    return Math.max(-PAN_Y_MAX, Math.min(PAN_Y_MAX, v));
  }

  /* ===== 自動カメラ状態機械（工程2 §2-4／§2-6） =====
           AUTO：CAM-A 10秒 → CAM-B 8秒の周期でカット切替（初回は CAM-A から）。
           保持中の動きは CAM-A＝横へ +0.6m 平行移動＋ロール 0°→+0.4°、
           CAM-B＝前へ 0.6m 寄る＋ロール 0°→−0.3°（どちらも ease-in-out sine）。
           切替はカット：直前 0.25秒で全体をボカし（ピーク 6px 相当、canvas への
           CSS filter: blur()）、カット後 0.35秒でピントを戻す（ボケ合計 0.6秒）。
           ボケ中にフレーム落ちが続けば、以後は「明るさを85%へ一瞬落とす」切替へ
           自動で倒す。HOLD：指が触れた瞬間に止まり、その時点の構図と保持の
           残り時間を保持する。全ての指が離れてから 5秒数え（触れている間は
           数えない）、満了したらパンのずれを 1.2秒かけて 0 へ戻し、止めた時点の
           残り時間から AUTO を再開する。MANUAL（#28 で OFF）：CAM-A 固定で
           指パンだけが効き、復帰待ちの後はパンを 0 へ戻すだけで切替は再開しない。
           prefers-reduced-motion の端末は初期 MANUAL。手動 ON で AUTO に入るが
           ボケと保持中の動きは付けない（素のカットのみ）。
           メニュー表示中は復帰待ちも保持の残り時間も進めない。戻ったときは
           退場時の構図を最初の鮮明なフレームとして出し、戻った時点から
           復帰待ち 5秒を新たに数える。 */
  var camMode = reduced ? "MANUAL" : "AUTO";
  var holdElapsed = 0;
  var holdRemaining = CAM_SHOTS["CAM-A"].holdSec;
  var poseFrozen = 0;
  var cutPhase = "steady"; /* 'steady' | 'pre' | 'post' */
  var cutT = 0;
  var cutFx = "blur"; /* 'blur' | 'dim'（フレーム落ちで自動切替） */
  var slowFrames = 0;
  var plainCut = false;
  var resumeWait = -1;
  var panReturn = null; /* {t, fromX, fromY} */
  var menuFrozen = false;
  var returnPending = false;
  var ptrSet = {},
    ptrCount = 0;
  var _fwd = new THREE.Vector3(),
    _right = new THREE.Vector3(),
    _up = new THREE.Vector3(0, 1, 0);
  function easeSine(p) {
    return 0.5 - 0.5 * Math.cos(Math.PI * Math.max(0, Math.min(1, p)));
  }
  function syncCamLabel() {
    camModeLabel = camMode;
    renderCamInfo();
  }
  function setCanvasFx(v) {
    var c = renderer.domElement;
    if (cutFx === "blur")
      c.style.filter = v > 0.02 ? "blur(" + v.toFixed(2) + "px)" : "";
    else c.style.filter = v < 0.998 ? "brightness(" + v.toFixed(3) + ")" : "";
  }
  function clearCanvasFx() {
    renderer.domElement.style.filter = "";
  }
  function nextShotId() {
    return SHOT_ORDER[
      (SHOT_ORDER.indexOf(currentShotId) + 1) % SHOT_ORDER.length
    ];
  }
  function suppressFidgetNow() {
    var u = units[0];
    if (u && u.fidget && u.fidget.playing) {
      cancelFidget(u);
      setUnitClip(u, "Idle", 1, 0.35);
    }
  }
  function applyShot(id) {
    currentShotId = id;
    BASE_POS.copy(SHOT_BASE[id].pos);
    BASE_LOOK.copy(SHOT_BASE[id].look);
    camera.fov = CAM_SHOTS[id].fov;
    camera.updateProjectionMatrix();
    scene.fog.near = CAM_SHOTS[id].fogNear;
    scene.fog.far = CAM_SHOTS[id].fogFar;
    if (window.__bgApplyShot) window.__bgApplyShot();
    holdElapsed = 0;
    poseFrozen = 0;
    if (id === "CAM-B") suppressFidgetNow();
    syncCamLabel();
  }
  function poseProgressNow() {
    if (camMode === "AUTO")
      return plainCut
        ? 0
        : easeSine(holdElapsed / CAM_SHOTS[currentShotId].holdSec);
    return poseFrozen;
  }
  /* 指が触れた瞬間：カット前のボケ中ならカットを取り消し、カット後の
           ボケ中なら切り替わった後のショットのまま、ボケを即時解除して HOLD。
           入力はその時画面に出ているショットの座標で処理される（切替は
           pointerdown 時点ではまだ起きていない／既に終わっている） */
  function camTouchStart() {
    if (cutPhase !== "steady") {
      cutPhase = "steady";
      clearCanvasFx();
    }
    resumeWait = -1;
    panReturn = null;
    if (camMode === "AUTO") {
      poseFrozen = poseProgressNow();
      holdRemaining = Math.max(
        0,
        CAM_SHOTS[currentShotId].holdSec - holdElapsed,
      );
      camMode = "HOLD";
      syncCamLabel();
    }
  }
  function camTouchEnd() {
    if (ptrCount > 0) return; /* 最後の指が離れるまで復帰待ちは数えない */
    if (camMode === "HOLD" || camMode === "MANUAL") resumeWait = 5;
  }
  camImpl = function (kind) {
    if (kind === "toggle") {
      if (cutPhase !== "steady") {
        cutPhase = "steady";
        clearCanvasFx();
      }
      resumeWait = -1;
      panReturn = null;
      if (camMode === "MANUAL") {
        camMode = "AUTO";
        plainCut = reduced; /* reduced 端末は素のカットのみ */
        holdElapsed = 0;
        poseFrozen = 0;
      } else {
        poseFrozen = poseProgressNow();
        camMode = "MANUAL";
        if (currentShotId !== "CAM-A") applyShot("CAM-A");
      }
      syncCamLabel();
    } else if (kind === "menuOpen") {
      menuFrozen = true;
    } else if (kind === "menuClose") {
      menuFrozen = false;
      if (cutPhase !== "steady") {
        cutPhase = "steady";
        clearCanvasFx();
      }
      if (camMode === "HOLD" || camMode === "MANUAL") resumeWait = 5;
      returnPending = true;
    }
  };
  syncCamLabel();
  /* 奥行き z の面で、設計1pxが何ワールド単位に当たるか（視差の換算に使う）。
           工程2：固定角ではなく、その時のショットの fov と実カメラ位置で計算する */
  function wppAt(z) {
    return (
      (2 *
        Math.tan((CAM_SHOTS[currentShotId].fov * Math.PI) / 360) *
        Math.abs(camPosNow.z - z)) /
      648
    );
  }

  /* セルルックのライト構成（応用3）：環境色→メイン→リム（白飛びしない強さに抑える） */
  var hemi = new THREE.HemisphereLight(0x8fc6d8, 0x1c2739, 0.55);
  scene.add(hemi);
  var main = new THREE.DirectionalLight(0xffd9a8, 1.05);
  main.position.set(-7, 10, -6);
  scene.add(main);
  var fill = new THREE.DirectionalLight(0x6fb7d9, 0.35);
  fill.position.set(5, 4, 10);
  scene.add(fill);
  /* 輪郭光（工程2で選定）：旧ピンク 0xff7ab0 を廃し、施設灯の暖色（琥珀 0xffb35c）に統一。
           光源位置（0, 3, -10）は施設のある奥側で、窓灯り 0xffc37a／出撃の琥珀と色がつながる */
  var rimLight = new THREE.DirectionalLight(0xffb35c, 0.4);
  rimLight.position.set(0, 3, -10);
  scene.add(rimLight);

  var grad = new THREE.DataTexture(
    new Uint8Array([58, 112, 172, 228]),
    4,
    1,
    THREE.RedFormat,
  );
  grad.minFilter = THREE.NearestFilter;
  grad.magFilter = THREE.NearestFilter;
  grad.needsUpdate = true;
  function toon(c) {
    return new THREE.MeshToonMaterial({ color: c, gradientMap: grad });
  }
  var MAT = {
    suit: toon(0x182741),
    suitD: toon(0x0e1830),
    armor: toon(0x22345a),
    pack: toon(0x101c31),
    skin: toon(0xd9a184),
    gun: toon(0x39445c),
    boot: toon(0x131a2a),
    glow: new THREE.MeshBasicMaterial({ color: 0x2fe6c8 }),
    glowDim: new THREE.MeshBasicMaterial({ color: 0x1f8f80 }),
  };
  var rimMat = new THREE.ShaderMaterial({
    uniforms: { c: { value: new THREE.Color(0xffb35c) }, s: { value: 1.05 } },
    vertexShader:
      "varying vec3 vN; varying vec3 vV; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }",
    fragmentShader:
      "uniform vec3 c; uniform float s; varying vec3 vN; varying vec3 vV; void main(){ float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.6); gl_FragColor = vec4(c, 1.0) * f * s; }",
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
  });
  function addRim(mesh) {
    var r = new THREE.Mesh(mesh.geometry, rimMat);
    r.scale.setScalar(1.05);
    r.renderOrder = 5;
    mesh.add(r);
  }
  function box(w, h, d, mat, x, y, z, parent) {
    var m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    (parent || scene).add(m);
    return m;
  }
  function cyl(rt, rb, h, mat, x, y, z, parent, seg) {
    var m = new THREE.Mesh(
      new THREE.CylinderGeometry(rt, rb, h, seg || 14),
      mat,
    );
    m.position.set(x, y, z);
    (parent || scene).add(m);
    return m;
  }
  /* 灯りの窓（ベタ塗りの壁に貼る発光面） */
  var winWarm = new THREE.MeshBasicMaterial({ color: 0xffc37a });
  var winCool = new THREE.MeshBasicMaterial({ color: 0xa8dcff });
  var winDim = new THREE.MeshBasicMaterial({ color: 0x46637e });
  function win(w, h, mat, x, y, z, parent, ry) {
    var m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat || winWarm);
    m.position.set(x, y, z);
    if (ry) m.rotation.y = ry;
    (parent || scene).add(m);
    return m;
  }

  /* ===== 背景の下地：大気のグラデーション =====
           遠層・中層の画像ペアの後ろに敷く空の下地（最終防衛線。通常は
           画像ペアが画面全域を覆うので見えない）。主要被写体（左の格納庫・
           中央奥のドーム・右の管制塔）はデッキの地平線より上に収まる。 */
  (function () {
    var gc = document.createElement("canvas");
    gc.width = 4;
    gc.height = 512;
    var gg = gc.getContext("2d");
    var grd = gg.createLinearGradient(0, 0, 0, 512);
    grd.addColorStop(0, "#8ea6bf");
    grd.addColorStop(0.3, "#b3a58c");
    grd.addColorStop(0.52, "#64788f");
    grd.addColorStop(0.74, "#354862");
    grd.addColorStop(1, "#101b2d");
    gg.fillStyle = grd;
    gg.fillRect(0, 0, 4, 512);
    var gtex = new THREE.CanvasTexture(gc);
    gtex.colorSpace = THREE.SRGBColorSpace;
    var sky = new THREE.Mesh(
      new THREE.PlaneGeometry(170, 78),
      new THREE.MeshBasicMaterial({ map: gtex, fog: false }),
    );
    sky.position.set(0, 9, -64);
    sky.renderOrder = 0;
    farGroup.add(sky);
  })();
  /* ===== 遠層・中層：テーマ別の実レイヤー画像ペア（far／mid） =====
           far（空と山だけの不透明画像）と mid（建物だけの透過画像）は同じ構図の対。
           【深度分離】far は z=-58、mid は z=-52 と奥行きを明確に分ける（旧構成は
           両層とも (0, 7.7, -58) で同一深度に重なり、塔が二重・半透明に揺れた）。
           mid はカメラから見た大きさ・位置が far と一致するよう視線方向に沿って
           縮小・移動してあるので、静止位置では従来どおりピタリ重なる（正本合成と
           同じ構図）。描画順は sky(0) → far(1) → mid(2) と明示し、mid は
           transparent + depthWrite:false で far の上に安定して合成する。
           【被覆】両層とも元画像の周囲に余白を持つ 2688×1344 のキャンバスへ
           描き直してから貼る。far の余白は元画像の鏡像で埋め（山並みと空が継ぎ目
           なく外側へ続く）、mid の余白は透明のまま。平面は余白込みで大きくし、
           パン全域＋カメラの微揺れでも画面端に背景の切れ目が出ない。元画像が
           占める範囲（横 ±29 ワールド／縦は画像下端 -11.14・上端 21.625）は
           従来と同一で静止位置の構図は変わらない。旧クロップで落としていた
           画像下部15%も、デッキ裏の下地として実画像で賄うようになった。
           テクスチャはミップマップ＋異方性フィルタを有効化し、細部の
           チラつきを抑える。テーマ切替はテクスチャの差し替えのみ
           （全テーマ分を先読みしておく）。 */
  var BG_CV_W = 2688,
    BG_CV_H = 1344; /* 余白付きキャンバスの寸法 */
  var BG_IM_W = 1672,
    BG_IM_H = 941; /* 元画像の描画寸法（全テーマで統一） */
  var BG_IM_X = 508,
    BG_IM_Y = 118; /* 元画像の描画位置（左・上余白） */
  var bgMats = { far: null, mid: null };
  var bgSrcCache = {}; /* key -> {far:img, mid:img} 読込済みの元画像 */
  var bgLiveTex = {
    far: null,
    mid: null,
    farB: null,
    midB: null,
  }; /* 余白付きテクスチャ（鮮明版／ぼかし版） */
  var bgMaxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy() || 1);
  function bgBlit(ctx, img, sx, sy, sw, sh, dx, dy, fx, fy) {
    var kx = img.width / BG_IM_W,
      ky = img.height / BG_IM_H;
    ctx.save();
    ctx.translate(dx + (fx ? sw : 0), dy + (fy ? sh : 0));
    ctx.scale(fx ? -1 : 1, fy ? -1 : 1);
    ctx.drawImage(img, sx * kx, sy * ky, sw * kx, sh * ky, 0, 0, sw, sh);
    ctx.restore();
  }
  function bgPaddedTexture(img, mirror, blurScale) {
    var cv = document.createElement("canvas");
    cv.width = BG_CV_W;
    cv.height = BG_CV_H;
    var ctx = cv.getContext("2d");
    var L = BG_IM_X,
      T = BG_IM_Y;
    var R = BG_CV_W - L - BG_IM_W,
      B = BG_CV_H - T - BG_IM_H;
    if (mirror) {
      /* 中央＋上下左右＋四隅を鏡像で敷き詰める（継ぎ目で絵が連続する） */
      bgBlit(ctx, img, 0, 0, BG_IM_W, BG_IM_H, L, T, false, false);
      bgBlit(ctx, img, 0, 0, L, BG_IM_H, 0, T, true, false);
      bgBlit(ctx, img, BG_IM_W - R, 0, R, BG_IM_H, L + BG_IM_W, T, true, false);
      bgBlit(ctx, img, 0, 0, BG_IM_W, T, L, 0, false, true);
      bgBlit(ctx, img, 0, BG_IM_H - B, BG_IM_W, B, L, T + BG_IM_H, false, true);
      bgBlit(ctx, img, 0, 0, L, T, 0, 0, true, true);
      bgBlit(ctx, img, BG_IM_W - R, 0, R, T, L + BG_IM_W, 0, true, true);
      bgBlit(ctx, img, 0, BG_IM_H - B, L, B, 0, T + BG_IM_H, true, true);
      bgBlit(
        ctx,
        img,
        BG_IM_W - R,
        BG_IM_H - B,
        R,
        B,
        L + BG_IM_W,
        T + BG_IM_H,
        true,
        true,
      );
    } else {
      /* mid：余白は透明のまま、元画像だけを所定位置へ描く */
      ctx.drawImage(img, 0, 0, img.width, img.height, L, T, BG_IM_W, BG_IM_H);
    }
    if (blurScale && blurScale < 1) cv = bgBlurredCanvas(cv, blurScale);
    var tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.anisotropy = bgMaxAniso;
    return tex;
  }
  /* ぼかし版の作り方（§2-5）：読み込み時に縮小→拡大して作る。
           CAM-B は 1/4 縮小相当を第一候補とする。近景（デッキ・人物）は
           テクスチャ差し替えの対象外なので常にピントが合う */
  function bgBlurredCanvas(cv, scale) {
    var tw = Math.max(2, Math.round(cv.width * scale)),
      th = Math.max(2, Math.round(cv.height * scale));
    var small = document.createElement("canvas");
    small.width = tw;
    small.height = th;
    var sg = small.getContext("2d");
    sg.imageSmoothingEnabled = true;
    sg.drawImage(cv, 0, 0, tw, th);
    var out = document.createElement("canvas");
    out.width = cv.width;
    out.height = cv.height;
    var og = out.getContext("2d");
    og.imageSmoothingEnabled = true;
    og.drawImage(small, 0, 0, out.width, out.height);
    return out;
  }
  function bgApplyPair(key) {
    var src = bgSrcCache[key];
    if (!src || !src.far || !src.mid || !bgMats.far || !bgMats.mid) return;
    var f = bgPaddedTexture(src.far, true, 1);
    var m = bgPaddedTexture(src.mid, false, 1);
    var fB = bgPaddedTexture(src.far, true, 0.25);
    var mB = bgPaddedTexture(src.mid, false, 0.25);
    if (bgLiveTex.far) bgLiveTex.far.dispose();
    if (bgLiveTex.mid) bgLiveTex.mid.dispose();
    if (bgLiveTex.farB) bgLiveTex.farB.dispose();
    if (bgLiveTex.midB) bgLiveTex.midB.dispose();
    bgLiveTex.far = f;
    bgLiveTex.mid = m;
    bgLiveTex.farB = fB;
    bgLiveTex.midB = mB;
    bgApplyShot();
  }
  /* ショットごとの背景のピント：CAM-A はぼかしなし基準、CAM-B はぼかし版へ切替 */
  function bgApplyShot() {
    if (!bgMats.far || !bgMats.mid || !bgLiveTex.far || !bgLiveTex.mid) return;
    var blur = currentShotId === "CAM-B";
    bgMats.far.map = blur ? bgLiveTex.farB : bgLiveTex.far;
    bgMats.mid.map = blur ? bgLiveTex.midB : bgLiveTex.mid;
    bgMats.far.needsUpdate = true;
    bgMats.mid.needsUpdate = true;
  }
  window.__bgApplyShot = bgApplyShot;
  function bgEnsureTheme(key) {
    if (bgSrcCache[key]) return;
    var src = { far: null, mid: null };
    bgSrcCache[key] = src;
    var loader = new THREE.ImageLoader();
    loader.load(BG_THEMES[key].far, function (img) {
      src.far = img;
      if (key === themeKey) bgApplyPair(key);
    });
    loader.load(BG_THEMES[key].mid, function (img) {
      src.mid = img;
      if (key === themeKey) bgApplyPair(key);
    });
  }
  window.__applyBgTheme = function (key) {
    bgEnsureTheme(key);
    bgApplyPair(key);
  };
  bgMats.far = new THREE.MeshBasicMaterial({ fog: false, depthWrite: true });
  /* 正方形では上下、横長では右にも遠景を延ばす。単位は既存キャンバスのpx。
     両ショットの移動・パン込みで上187、下361、右113が必要（768角〜844×390）。
     元絵の端でUVを折り返し、鮮明版・ぼかし版とも既存テクスチャをそのまま使う。 */
  function farGeometry() {
    var right = BG_IM_X + BG_IM_W,
      bottom = BG_IM_Y + BG_IM_H;
    // 右は夜の月（列1582〜1668付近）に届く前に再度折り返す。
    var end = BG_CV_W + 384;
    var turn = 2 * right - 1720;
    var cols = [
      [0, 0],
      [right, right],
      [turn, 1720],
      [end, 1720 + (end - turn)],
    ];
    // 夜空の月まで複製しないよう、上側だけ元絵の先頭40pxを折り返す。
    // 各行は板上の位置と、そこに対応するテクスチャの行。
    var rows = [
      [-224, BG_IM_Y + 40],
      [-80, BG_IM_Y],
      [40, BG_IM_Y + 40],
      [BG_IM_Y, BG_IM_Y],
      [bottom, bottom],
      [BG_CV_H + 384, 2 * bottom - (BG_CV_H + 384)],
    ];
    var plane = new THREE.PlaneGeometry(93.24, 46.8, cols.length - 1, rows.length - 1);
    var i = 0;
    for (var [y, v] of rows) {
      for (var [x, u] of cols) {
        plane.attributes.position.setXY(
          i,
          (x / BG_CV_W - 0.5) * 93.24,
          (0.5 - y / BG_CV_H) * 46.8,
        );
        plane.attributes.uv.setXY(i++, u / BG_CV_W, 1 - v / BG_CV_H);
      }
    }
    return plane;
  }
  var farImg = new THREE.Mesh(farGeometry(), bgMats.far);
  farImg.position.set(0, 2.34, -58);
  farImg.renderOrder = 1;
  farGroup.add(farImg);
  bgMats.mid = new THREE.MeshBasicMaterial({
    transparent: true,
    fog: false,
    depthWrite: false,
  });
  var midImg = new THREE.Mesh(
    new THREE.PlaneGeometry(84.91, 42.62),
    bgMats.mid,
  );
  midImg.position.set(0, 2.32, -52);
  midImg.renderOrder = 2;
  midGroup.add(midImg);
  Object.keys(BG_THEMES).forEach(bgEnsureTheme);

  /* ===== 近景：管制デッキ（B案「管制デッキ」） =====
           広い円形の観測プラットフォーム。床は canvas 生成の装甲パネル
           アトラス（放射状パネル／継ぎ目／ボルト／擦れ／汚れ）。中央に
           シアンの発光サークルマーキング、床際にも発光ストリップ。
           奥の縁はガラスパネル＋金属支柱の手すり。左端＝ホログラム表示
           コンソール＋カメラポスト、右端＝ホロレーダーコンソール＋
           センサーマスト（パラボラ／アンテナ）。
           テーマ連動：DECK_THEMES で照明・床と設備の色調・発光の強さを
           テーマごとに補正する（夜は発光が映え、昼は抑える）。
           深度：デッキは nearGroup（z≈0 平面）で、far(-58)／mid(-52)
           より明確に手前。プラットフォーム外周の裾（暗いエプロン面）が
           視界外まで続き、パンの全範囲で端や素地が出ない寸法にしてある。 */
  var DECK_C = { x: 0, z: -1.2 },
    DECK_R = 10.6;
  var glowMats = []; /* {mat, base, op}：テーマで明るさを変える発光マテリアル */
  function glowMat(hex, opacity) {
    var m = new THREE.MeshBasicMaterial({ color: hex, depthWrite: false });
    if (opacity !== undefined) {
      m.transparent = true;
      m.opacity = opacity;
    }
    glowMats.push({
      mat: m,
      base: new THREE.Color(hex),
      op: opacity === undefined ? 1 : opacity,
    });
    return m;
  }
  var holoMats = []; /* ホログラム面：テーマで不透明度を変える */
  var holoCycle =
    []; /* ホロ表示の内容切替（工程2）：{scrMat, holoMat, scrTexs, holoTexs, idx} */
  var dynProps =
    []; /* 設備の小さな動き（ホロの浮遊・カメラ首振り・ビーコン点滅） */
  var tintMats = []; /* テーマで色調補正するマテリアル */
  var propMat = new THREE.MeshLambertMaterial({ color: 0x2a3a58 });
  var propDark = new THREE.MeshLambertMaterial({ color: 0x16223a });
  var propMetal = new THREE.MeshLambertMaterial({ color: 0x3d5176 });
  tintMats.push(propMat);

  /* 装甲パネル床のアトラス（1024px、放射状パネル割り） */
  function makeDeckAtlas() {
    var S = 1024,
      cv = document.createElement("canvas");
    cv.width = cv.height = S;
    var g = cv.getContext("2d"),
      C = S / 2;
    var seed = 987654321;
    function rnd() {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    }
    g.fillStyle = "#0d1626";
    g.fillRect(0, 0, S, S);
    var rings = [0.13, 0.26, 0.4, 0.55, 0.7, 0.84, 0.94, 1.0];
    var segs = [8, 10, 14, 18, 22, 26, 30, 30];
    function bolt(x, y) {
      g.beginPath();
      g.arc(x, y, 3.4, 0, 7);
      g.fillStyle = "#5a7099";
      g.fill();
      g.strokeStyle = "rgba(0,0,0,0.65)";
      g.lineWidth = 1;
      g.stroke();
      g.beginPath();
      g.arc(x - 1, y - 1, 1.1, 0, 7);
      g.fillStyle = "rgba(220,235,255,0.5)";
      g.fill();
    }
    for (var ri = 0; ri < rings.length; ri++) {
      var r0 = (ri === 0 ? 0 : rings[ri - 1]) * C,
        r1 = rings[ri] * C,
        n = segs[ri];
      var off = ((ri % 2) * Math.PI) / n + ri * 0.11;
      for (var si = 0; si < n; si++) {
        var a0 = off + (si / n) * Math.PI * 2,
          a1 = off + ((si + 1) / n) * Math.PI * 2;
        var am = (a0 + a1) / 2,
          rm = (r0 + r1) / 2;
        g.beginPath();
        g.arc(C, C, r1, a0, a1);
        if (r0 > 2) g.arc(C, C, r0, a1, a0, true);
        else g.lineTo(C, C);
        g.closePath();
        g.fillStyle = "hsl(219, 44%, " + (8.5 + rnd() * 6.5).toFixed(1) + "%)";
        g.fill();
        g.strokeStyle = "rgba(2,6,14,0.9)";
        g.lineWidth = 3;
        g.stroke();
        /* パネル内の意匠：溝・点検口・注意色の小片 */
        var px = C + Math.cos(am) * rm,
          py = C + Math.sin(am) * rm;
        g.save();
        g.translate(px, py);
        g.rotate(am + Math.PI / 2);
        var pw = Math.max(14, (r1 - r0) * 0.5),
          ph = Math.max(10, (a1 - a0) * rm * 0.42);
        if (rnd() < 0.42) {
          g.fillStyle = "rgba(0,0,0,0.28)";
          g.fillRect(-pw / 2, -ph / 2, pw, ph);
          g.strokeStyle = "rgba(150,200,255,0.10)";
          g.lineWidth = 1;
          g.strokeRect(-pw / 2, -ph / 2, pw, ph);
        }
        if (rnd() < 0.2) {
          g.fillStyle = "rgba(255,179,64,0.20)";
          g.fillRect(-pw / 2, ph / 2 - 3, pw * 0.4, 3);
        }
        if (rnd() < 0.25) {
          g.fillStyle = "rgba(160,200,240,0.13)";
          g.fillRect(-2, -ph / 2, 4, ph);
        }
        g.restore();
        bolt(C + Math.cos(am) * (r1 - 10), C + Math.sin(am) * (r1 - 10));
        if (r0 > 46)
          bolt(C + Math.cos(am) * (r0 + 10), C + Math.sin(am) * (r0 + 10));
      }
    }
    /* 擦れ・引っかき傷 */
    for (var sc = 0; sc < 150; sc++) {
      var sa = rnd() * Math.PI * 2,
        sr = Math.sqrt(rnd()) * C * 0.97;
      var sx = C + Math.cos(sa) * sr,
        sy = C + Math.sin(sa) * sr;
      var sl = 6 + rnd() * 44,
        sang = rnd() * Math.PI * 2;
      g.beginPath();
      g.moveTo(sx, sy);
      g.lineTo(sx + Math.cos(sang) * sl, sy + Math.sin(sang) * sl);
      g.strokeStyle =
        "rgba(190,215,245," + (0.03 + rnd() * 0.08).toFixed(3) + ")";
      g.lineWidth = 1;
      g.stroke();
    }
    /* 汚れ・油染み */
    for (var gr = 0; gr < 90; gr++) {
      var ga = rnd() * Math.PI * 2,
        grr = Math.sqrt(rnd()) * C * 0.95;
      var gx = C + Math.cos(ga) * grr,
        gy = C + Math.sin(ga) * grr,
        grad2 = 18 + rnd() * 80;
      var rg = g.createRadialGradient(gx, gy, 0, gx, gy, grad2);
      rg.addColorStop(
        0,
        "rgba(0,0,0," + (0.05 + rnd() * 0.09).toFixed(3) + ")",
      );
      rg.addColorStop(1, "rgba(0,0,0,0)");
      g.fillStyle = rg;
      g.beginPath();
      g.arc(gx, gy, grad2, 0, 7);
      g.fill();
    }
    /* 中央の摩耗と、塗装のガイドリング（発光マーキングの下地） */
    var cg = g.createRadialGradient(C, C, 0, C, C, C * 0.2);
    cg.addColorStop(0, "rgba(4,8,18,0.4)");
    cg.addColorStop(1, "rgba(4,8,18,0)");
    g.fillStyle = cg;
    g.beginPath();
    g.arc(C, C, C * 0.2, 0, 7);
    g.fill();
    [0.3, 0.45].forEach(function (fr) {
      g.beginPath();
      g.arc(C, C, C * fr, 0, 7);
      g.strokeStyle = "rgba(70,220,255,0.10)";
      g.lineWidth = 7;
      g.stroke();
    });
    return cv;
  }
  var deckAtlasTex = new THREE.CanvasTexture(makeDeckAtlas());
  deckAtlasTex.colorSpace = THREE.SRGBColorSpace;
  deckAtlasTex.anisotropy = bgMaxAniso;
  var deckTopMat = new THREE.MeshLambertMaterial({ map: deckAtlasTex });
  tintMats.push(deckTopMat);
  var deckSideMat = new THREE.MeshLambertMaterial({ color: 0x0c1524 });
  var deckMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(DECK_R, DECK_R + 0.55, 0.42, 72),
    [deckSideMat, deckTopMat, deckSideMat],
  );
  deckMesh.position.set(DECK_C.x, -0.21, DECK_C.z);
  nearGroup.add(deckMesh);
  /* 外周の裾：プラットフォームの周囲を視界外まで覆う暗いエプロン面 */
  var skirt = new THREE.Mesh(
    new THREE.PlaneGeometry(170, 90),
    new THREE.MeshLambertMaterial({ color: 0x0a1322 }),
  );
  skirt.rotation.x = -Math.PI / 2;
  skirt.position.set(0, -0.44, -14);
  nearGroup.add(skirt);

  /* 中央の発光サークルマーキング（同心円＋十字＋目盛り） */
  var marking = new THREE.Group();
  marking.position.set(DECK_C.x, 0.02, DECK_C.z);
  nearGroup.add(marking);
  var markMat = glowMat(0x3fd9f2);
  [
    [2.52, 2.63],
    [1.86, 1.94],
    [1.17, 1.25],
    [0.43, 0.52],
  ].forEach(function (rr) {
    var ringM = new THREE.Mesh(
      new THREE.RingGeometry(rr[0], rr[1], 72),
      markMat,
    );
    ringM.rotation.x = -Math.PI / 2;
    ringM.renderOrder = 2;
    marking.add(ringM);
  });
  var crossA = new THREE.Mesh(new THREE.BoxGeometry(5.3, 0.012, 0.07), markMat);
  crossA.renderOrder = 2;
  marking.add(crossA);
  var crossB = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.012, 5.3), markMat);
  crossB.renderOrder = 2;
  marking.add(crossB);
  for (var tk = 0; tk < 36; tk++) {
    var ta = (tk / 36) * Math.PI * 2,
      tLen = tk % 6 === 0 ? 0.34 : 0.2;
    var tick = new THREE.Mesh(
      new THREE.BoxGeometry(0.05, 0.012, tLen),
      markMat,
    );
    tick.position.set(Math.sin(ta) * 2.19, 0, Math.cos(ta) * 2.19);
    tick.rotation.y = ta;
    tick.renderOrder = 2;
    marking.add(tick);
  }
  var markDisc = new THREE.Mesh(
    new THREE.CircleGeometry(2.63, 48),
    glowMat(0x2fb9d8, 0.05),
  );
  markDisc.rotation.x = -Math.PI / 2;
  markDisc.position.y = -0.006;
  markDisc.renderOrder = 1;
  marking.add(markDisc);
  /* 床際の発光ストリップ（プラットフォーム縁＋側面） */
  var edgeStrip = new THREE.Mesh(
    new THREE.RingGeometry(DECK_R - 0.34, DECK_R - 0.15, 72),
    glowMat(0x2fe6c8),
  );
  edgeStrip.rotation.x = -Math.PI / 2;
  edgeStrip.position.set(DECK_C.x, 0.016, DECK_C.z);
  edgeStrip.renderOrder = 2;
  nearGroup.add(edgeStrip);
  var rimStrip = new THREE.Mesh(
    new THREE.TorusGeometry(DECK_R + 0.06, 0.028, 8, 90),
    glowMat(0x1f8f80),
  );
  rimStrip.rotation.x = Math.PI / 2;
  rimStrip.position.set(DECK_C.x, -0.06, DECK_C.z);
  nearGroup.add(rimStrip);

  /* 奥の縁の手すり：ガラスパネル＋金属支柱＋上段バー（円弧） */
  (function () {
    var RAIL_R = DECK_R - 0.35,
      A0 = Math.PI - 1.25,
      ALEN = 2.5;
    var glass = new THREE.Mesh(
      new THREE.CylinderGeometry(RAIL_R, RAIL_R, 0.94, 64, 1, true, A0, ALEN),
      new THREE.MeshBasicMaterial({
        color: 0x9fd8ef,
        transparent: true,
        opacity: 0.13,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    glass.position.set(DECK_C.x, 0.56, DECK_C.z);
    glass.renderOrder = 3;
    nearGroup.add(glass);
    for (var pa = A0; pa <= A0 + ALEN + 0.001; pa += ALEN / 8) {
      cyl(
        0.05,
        0.065,
        1.1,
        propMetal,
        DECK_C.x + Math.sin(pa) * RAIL_R,
        0.55,
        DECK_C.z + Math.cos(pa) * RAIL_R,
        nearGroup,
      );
      box(
        0.2,
        0.07,
        0.2,
        propDark,
        DECK_C.x + Math.sin(pa) * RAIL_R,
        0.035,
        DECK_C.z + Math.cos(pa) * RAIL_R,
        nearGroup,
      );
    }
    var railGlow = glowMat(0x2fe6c8);
    for (var sa2 = A0; sa2 < A0 + ALEN - 0.001; sa2 += ALEN / 16) {
      var sm = sa2 + ALEN / 32,
        spx = DECK_C.x + Math.sin(sm) * RAIL_R,
        spz = DECK_C.z + Math.cos(sm) * RAIL_R;
      var sry = Math.atan2(Math.cos(sm), -Math.sin(sm)),
        sl2 = RAIL_R * (ALEN / 16) + 0.03;
      var top = box(0.08, 0.07, sl2, propMetal, spx, 1.13, spz, nearGroup);
      top.rotation.y = sry;
      var base = box(0.1, 0.11, sl2, propDark, spx, 0.055, spz, nearGroup);
      base.rotation.y = sry;
      var strip = box(0.03, 0.03, sl2, railGlow, spx, 0.14, spz, nearGroup);
      strip.rotation.y = sry;
      strip.renderOrder = 2;
    }
  })();

  /* コンソール画面／ホログラムの canvas テクスチャ */
  /* ホロ／画面の表示内容はバリアントを3種持ち、数秒ごとに切り替える（工程2 §1-2）。
           内容は図形・記号と確認済みの文言（RADAR／SCAN／DECK／GRID／MAP）だけ。数値は出さない */
  function panelTexture(kind, holo, variant) {
    var v = variant || 0;
    var cv = document.createElement("canvas");
    cv.width = 256;
    cv.height = 160;
    var g = cv.getContext("2d");
    if (!holo) {
      g.fillStyle = "#050f1c";
      g.fillRect(0, 0, 256, 160);
    }
    g.strokeStyle = "rgba(80,225,255,0.9)";
    g.fillStyle = "rgba(80,225,255,0.9)";
    g.lineWidth = 1.6;
    g.font = "700 13px sans-serif";
    if (kind === "radar") {
      [26, 48, 70].forEach(function (r) {
        g.beginPath();
        g.arc(128, 80, r, 0, 7);
        g.stroke();
      });
      g.beginPath();
      g.moveTo(48, 80);
      g.lineTo(208, 80);
      g.moveTo(128, 0);
      g.lineTo(128, 160);
      g.stroke();
      var sa = -0.6 - v * 1.05; /* 掃引線の向きがバリアントごとに変わる */
      g.beginPath();
      g.moveTo(128, 80);
      g.lineTo(128 + Math.cos(sa) * 66, 80 + Math.sin(sa) * 66);
      g.stroke();
      var blips = [
        [168, 52],
        [96, 108],
        [150, 118],
        [84, 44],
        [188, 104],
        [120, 30],
      ];
      for (var bi = 0; bi < 3; bi++) {
        var b = blips[(bi + v) % blips.length];
        g.beginPath();
        g.arc(b[0], b[1], 3.4, 0, 7);
        g.fill();
      }
      g.strokeRect(8, 8, 60, 20);
      g.fillRect(14, 15, 34, 3);
      g.fillRect(14, 21, 22, 3);
      g.fillText(v === 1 ? "SCAN" : "RADAR", 12, 150);
    } else {
      for (var gx = 0; gx <= 256; gx += 32) {
        g.beginPath();
        g.moveTo(gx, 0);
        g.lineTo(gx, 160);
        g.stroke();
      }
      for (var gy = 0; gy <= 160; gy += 32) {
        g.beginPath();
        g.moveTo(0, gy);
        g.lineTo(256, gy);
        g.stroke();
      }
      var sh = 1 - v * 0.14,
        ox = v * 7,
        oy = v * 4; /* 等高線の寄せ具合が変わる */
      function contour(cx, cy, s) {
        g.beginPath();
        g.moveTo(cx, cy - 46 * s);
        g.lineTo(cx + 58 * s, cy - 14 * s);
        g.lineTo(cx + 40 * s, cy + 42 * s);
        g.lineTo(cx - 36 * s, cy + 46 * s);
        g.lineTo(cx - 62 * s, cy - 10 * s);
        g.closePath();
        g.stroke();
      }
      contour(128 + ox, 80 + oy, sh);
      contour(128 + ox, 80 + oy, sh * 0.62);
      [
        [128, 34],
        [186, 66],
        [92, 126],
        [66, 70],
      ].forEach(function (nd) {
        g.beginPath();
        g.arc(nd[0] + ox, nd[1] + oy, 3, 0, 7);
        g.fill();
      });
      /* 記号マーカー（△／◇）：位置がバリアントごとに移る */
      var mk = [
        [40 + v * 26, 44],
        [214, 52 + v * 18],
        [206 - v * 22, 128],
      ];
      mk.forEach(function (mp, mi) {
        g.beginPath();
        if (mi % 2) {
          g.moveTo(mp[0], mp[1] - 6);
          g.lineTo(mp[0] + 6, mp[1]);
          g.lineTo(mp[0], mp[1] + 6);
          g.lineTo(mp[0] - 6, mp[1]);
        } else {
          g.moveTo(mp[0], mp[1] - 7);
          g.lineTo(mp[0] + 6, mp[1] + 5);
          g.lineTo(mp[0] - 6, mp[1] + 5);
        }
        g.closePath();
        g.stroke();
      });
      [26, 44, 18, 56, 34].forEach(function (bh, bi) {
        g.fillRect(14 + bi * 16, 146 - bh, 9, bh);
      });
      g.fillText(v === 2 ? "GRID" : "DECK", 178, 150);
    }
    var tx = new THREE.CanvasTexture(cv);
    tx.colorSpace = THREE.SRGBColorSpace;
    return tx;
  }
  function makeConsole(side, kind) {
    var grp = new THREE.Group();
    grp.position.set(side * 5.4, 0, -3.4);
    grp.rotation.y = -side * 0.38;
    nearGroup.add(grp);
    box(1.7, 0.6, 0.82, propDark, 0, 0.3, 0, grp);
    box(1.78, 0.07, 0.88, propMat, 0, 0.63, 0, grp);
    box(1.72, 0.045, 0.07, glowMat(0x2fe6c8), 0, 0.2, 0.43, grp).renderOrder =
      2;
    var desk = new THREE.Group();
    desk.position.set(0, 0.66, 0.02);
    desk.rotation.x = -0.42;
    grp.add(desk);
    box(1.7, 0.09, 0.86, propMat, 0, 0, 0, desk);
    var scrTexs = [0, 1, 2].map(function (vv) {
      return panelTexture(kind, false, vv);
    });
    var holoTexs = [0, 1, 2].map(function (vv) {
      return panelTexture(kind, true, vv);
    });
    var scr = new THREE.Mesh(
      new THREE.PlaneGeometry(1.46, 0.62),
      new THREE.MeshBasicMaterial({ map: scrTexs[0] }),
    );
    scr.rotation.x = -Math.PI / 2;
    scr.position.y = 0.052;
    desk.add(scr);
    var holoMatC = new THREE.MeshBasicMaterial({
      map: holoTexs[0],
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    holoMatC.userData.baseOp = 0.85;
    holoMats.push(holoMatC);
    holoCycle.push({
      scrMat: scr.material,
      holoMat: holoMatC,
      scrTexs: scrTexs,
      holoTexs: holoTexs,
      idx: 0,
    });
    var holo = new THREE.Mesh(new THREE.PlaneGeometry(1.55, 0.97), holoMatC);
    holo.position.set(0, 1.66, -0.22);
    holo.rotation.x = -0.14;
    holo.renderOrder = 4;
    grp.add(holo);
    dynProps.push(function (t) {
      holo.position.y = 1.66 + Math.sin(t * 0.8 + side * 1.7) * 0.035;
      holo.rotation.y = Math.sin(t * 0.4 + side) * 0.07;
    });
    box(0.3, 0.22, 0.3, propDark, side * -0.95, 0.11, 0.15, grp);
    return grp;
  }
  makeConsole(-1, "map"); /* 左：ホログラム表示コンソール */
  makeConsole(1, "radar"); /* 右：ホロレーダーコンソール */

  /* 左端：カメラポスト（双眼センサーヘッド＋台座） */
  (function () {
    var grp = new THREE.Group();
    grp.position.set(-6.3, 0, -2.6);
    grp.rotation.y = Math.PI / 2 - 0.15;
    nearGroup.add(grp);
    cyl(0.2, 0.26, 0.22, propDark, 0, 0.11, 0, grp);
    cyl(0.13, 0.17, 0.55, propMat, 0, 0.48, 0, grp);
    cyl(0.06, 0.08, 0.8, propMetal, 0, 1.12, 0, grp);
    box(0.5, 0.05, 0.34, glowMat(0x2fe6c8), 0, 0.3, 0, grp).renderOrder = 2;
    var head = new THREE.Group();
    head.position.y = 1.62;
    grp.add(head);
    box(0.56, 0.3, 0.34, propDark, 0, 0, 0, head);
    [-0.14, 0.14].forEach(function (lx) {
      var barrel = cyl(0.085, 0.105, 0.24, propMetal, lx, 0.02, 0.26, head);
      barrel.rotation.x = Math.PI / 2;
      var lens = new THREE.Mesh(
        new THREE.CircleGeometry(0.062, 16),
        glowMat(0x7ae7ff),
      );
      lens.position.set(lx, 0.02, 0.385);
      lens.renderOrder = 2;
      head.add(lens);
    });
    box(0.2, 0.07, 0.2, propMat, 0, 0.19, 0, head);
    dynProps.push(function (t) {
      head.rotation.y = Math.sin(t * 0.3) * 0.32;
    });
  })();

  /* 右端：センサーマスト（パラボラ＋アンテナ） */
  (function () {
    var grp = new THREE.Group();
    grp.position.set(6.8, 0, -3.5);
    nearGroup.add(grp);
    box(0.74, 0.5, 0.74, propDark, 0, 0.25, 0, grp);
    box(0.8, 0.05, 0.8, glowMat(0x2fe6c8), 0, 0.53, 0, grp).renderOrder = 2;
    cyl(0.055, 0.09, 4.3, propMetal, 0, 2.65, 0, grp);
    box(0.7, 0.06, 0.06, propMat, 0, 3.35, 0, grp);
    box(0.5, 0.06, 0.06, propMat, 0, 4.25, 0, grp);
    var dishGrp = new THREE.Group();
    dishGrp.position.set(-0.52, 3.95, 0);
    dishGrp.rotation.z = -0.8;
    dishGrp.rotation.x = 0.3;
    grp.add(dishGrp);
    var dish = new THREE.Mesh(
      new THREE.SphereGeometry(0.82, 22, 10, 0, Math.PI * 2, 0, 0.85),
      new THREE.MeshLambertMaterial({
        color: 0x3d5176,
        side: THREE.DoubleSide,
      }),
    );
    dishGrp.add(dish);
    cyl(0.018, 0.018, 0.55, propMetal, 0, 0.3, 0, dishGrp);
    var feed = new THREE.Mesh(
      new THREE.SphereGeometry(0.05, 10, 8),
      glowMat(0x7ae7ff),
    );
    feed.position.y = 0.55;
    dishGrp.add(feed);
    var dish2 = new THREE.Mesh(
      new THREE.SphereGeometry(0.45, 18, 8, 0, Math.PI * 2, 0, 0.85),
      dish.material,
    );
    dish2.position.set(0.42, 3.2, 0);
    dish2.rotation.z = 0.9;
    grp.add(dish2);
    cyl(0.014, 0.014, 1.5, propMetal, 0.2, 5.45, 0, grp);
    cyl(0.012, 0.012, 1.0, propMetal, -0.2, 5.2, 0, grp);
    var beaconMat = glowMat(0xff5d5d, 1);
    var beacon = new THREE.Mesh(
      new THREE.SphereGeometry(0.05, 10, 8),
      beaconMat,
    );
    beacon.position.set(0.2, 6.22, 0);
    grp.add(beacon);
    dynProps.push(function (t) {
      beaconMat.opacity = 0.25 + 0.75 * Math.abs(Math.sin(t * 2.1));
    });
  })();

  /* 手すり内側の低い備品ボックス（両端） */
  [
    [-8.7, -4.9, 0.5],
    [8.8, -4.5, -0.4],
  ].forEach(function (bp) {
    box(1.1, 0.55, 0.7, propDark, bp[0], 0.28, bp[1], nearGroup).rotation.y =
      bp[2];
    box(
      1.14,
      0.04,
      0.06,
      glowMat(0x1f8f80),
      bp[0],
      0.42,
      bp[1] + 0.36,
      nearGroup,
    ).rotation.y = bp[2];
  });

  /* ===== 世界の動き（工程2 §1-2） =====
           中景の灯り類は midGroup ローカル座標（中層板 z=-52 の手前 -51.3）に置き、
           パン時は中景と一緒に動く。位置は中層画像の実測対応：
           塔の頂部（14.5, 19.1）／塔の管制室（14.5, 12.4）／ドーム（4.0, 2.9）／
           格納庫扉の脇（-9.6, 0.9）／タンク群の上（15.2〜17.4, 0.4〜）。 */
  function midDot(x, y, r, color) {
    var m = new THREE.Mesh(
      new THREE.CircleGeometry(r, 16),
      new THREE.MeshBasicMaterial({
        color: color,
        transparent: true,
        opacity: 0.9,
        fog: false,
        depthWrite: false,
      }),
    );
    m.position.set(x, y, -51.3);
    m.renderOrder = 3;
    midGroup.add(m);
    return m;
  }
  /* 管制塔の航空障害灯：ゆっくり点滅、2つだけ（頂部と管制室脇で交互） */
  var towerBc1 = midDot(14.5, 19.1, 0.3, 0xff4a3c);
  var towerBc2 = midDot(14.5, 12.4, 0.24, 0xff4a3c);
  dynProps.push(function (t) {
    var ph = Math.pow(0.5 + 0.5 * Math.sin(t * ((Math.PI * 2) / 3.4)), 3);
    towerBc1.material.opacity = 0.12 + 0.88 * ph;
    towerBc2.material.opacity = 0.12 + 0.88 * (1 - ph);
  });
  /* レーダードームの回転灯：ドーム頂部を小さく周回する琥珀の点 */
  var domeLight = midDot(4.0, 2.9, 0.22, 0xffc37a);
  dynProps.push(function (t) {
    domeLight.position.x = 4.0 + Math.cos(t * 0.9) * 0.85;
    domeLight.position.y = 2.9 + Math.sin(t * 0.9) * 0.28;
  });
  /* 格納庫扉の作業灯：暖色の小さな灯り（わずかに明滅） */
  var hangarWork = midDot(-8.8, 0.45, 0.32, 0xffc37a);
  dynProps.push(function (t) {
    hangarWork.material.opacity =
      0.5 + 0.13 * Math.sin(t * 7.3) * Math.sin(t * 3.1);
  });
  /* タンク群からの排気の湯気：板ポリのスプライト5枚がゆっくり立ち上る */
  var steamTex = (function () {
    var cv = document.createElement("canvas");
    cv.width = cv.height = 128;
    var g = cv.getContext("2d");
    var rg = g.createRadialGradient(64, 64, 4, 64, 64, 62);
    rg.addColorStop(0, "rgba(226,236,246,0.85)");
    rg.addColorStop(0.55, "rgba(226,236,246,0.35)");
    rg.addColorStop(1, "rgba(226,236,246,0)");
    g.fillStyle = rg;
    g.fillRect(0, 0, 128, 128);
    var tx = new THREE.CanvasTexture(cv);
    tx.colorSpace = THREE.SRGBColorSpace;
    return tx;
  })();
  var steams = [];
  for (var si2 = 0; si2 < 5; si2++) {
    var sm2 = new THREE.Mesh(
      new THREE.PlaneGeometry(3.4, 4.6),
      new THREE.MeshBasicMaterial({
        map: steamTex,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        fog: false,
      }),
    );
    sm2.position.set(15.2 + (si2 % 3) * 1.1, 0.6, -51.2);
    sm2.renderOrder = 3;
    midGroup.add(sm2);
    steams.push({ m: sm2, ph: si2 / 5, bx: 15.2 + (si2 % 3) * 1.1 });
  }
  dynProps.push(function (t) {
    steams.forEach(function (s) {
      var pp = (t * 0.085 + s.ph) % 1; /* 約12秒で立ち上って消える */
      s.m.position.y = 0.4 + pp * 4.6;
      s.m.position.x = s.bx + Math.sin(t * 0.5 + s.ph * 6.28) * 0.3 + pp * 0.9;
      var sc2 = 0.7 + pp * 0.9;
      s.m.scale.set(sc2, sc2, 1);
      s.m.material.opacity = 0.15 * Math.sin(pp * Math.PI);
    });
  });
  /* 輸送機／ドローンの灯火：中景と遠景の間（z=-55）を横切る小さな灯り。
           初回は起動後 4〜8 秒、以後 20〜30 秒に 1 回。画面を覆う大きさにはしない */
  var droneGroup = new THREE.Group();
  scene.add(droneGroup);
  var drone = new THREE.Group();
  var droneCore = new THREE.Mesh(
    new THREE.CircleGeometry(0.17, 12),
    new THREE.MeshBasicMaterial({
      color: 0xfff2cf,
      fog: false,
      transparent: true,
    }),
  );
  drone.add(droneCore);
  var droneTail = new THREE.Mesh(
    new THREE.PlaneGeometry(1.7, 0.16),
    new THREE.MeshBasicMaterial({
      color: 0xffc37a,
      fog: false,
      transparent: true,
      opacity: 0.35,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  droneTail.position.x = -0.95;
  drone.add(droneTail);
  var droneRed = new THREE.Mesh(
    new THREE.CircleGeometry(0.09, 10),
    new THREE.MeshBasicMaterial({
      color: 0xff5d5d,
      fog: false,
      transparent: true,
    }),
  );
  droneRed.position.set(0.28, -0.14, 0);
  drone.add(droneRed);
  drone.position.set(0, 13.5, -55);
  drone.visible = false;
  droneGroup.add(drone);
  var droneState = { next: 4 + Math.random() * 4, t0: -1, dur: 9, y: 13.5 };
  dynProps.push(function (t) {
    if (droneState.t0 < 0 && t >= droneState.next) droneState.t0 = t;
    if (droneState.t0 >= 0) {
      var dp = (t - droneState.t0) / droneState.dur;
      if (dp >= 1) {
        droneState.t0 = -1;
        droneState.next = t + 20 + Math.random() * 10;
        drone.visible = false;
      } else {
        drone.visible = true;
        drone.position.x = -46 + 92 * dp;
        drone.position.y = droneState.y + Math.sin(dp * Math.PI * 2) * 0.4;
        droneRed.material.opacity = 0.3 + 0.7 * Math.abs(Math.sin(t * 4));
      }
    } else drone.visible = false;
  });
  /* 夜露で濡れたデッキ床の照り返し：施設灯とホロ表示が床に縦長に映る
           発光板（加算合成・静止）。コンソール／カメラポストの手前に置く */
  [
    [-5.4, -1.6, 0x2fe6c8, 0.15],
    [5.4, -1.6, 0x2fe6c8, 0.15],
    [-6.3, -0.9, 0x7ae7ff, 0.11],
    [3.9, 2.9, 0xffc37a, 0.08],
  ].forEach(function (rf) {
    var rm = glowMat(rf[2], rf[3]);
    rm.blending = THREE.AdditiveBlending;
    var rp2 = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 2.7), rm);
    rp2.rotation.x = -Math.PI / 2;
    rp2.position.set(rf[0], 0.03, rf[1]);
    rp2.renderOrder = 2;
    nearGroup.add(rp2);
  });

  /* テーマ連動：照明・色調・発光の補正 */
  var deckPt = new THREE.PointLight(0x39c2ff, 0.6, 13, 2);
  deckPt.position.set(DECK_C.x, 1.7, DECK_C.z);
  nearGroup.add(deckPt);
  var DECK_THEMES = {
    dawn: {
      hemiSky: 0x9fc4de,
      hemiGnd: 0x2a2f3a,
      hemiI: 0.55,
      main: 0xffd9a8,
      mainI: 1.05,
      fill: 0x6fb7d9,
      fillI: 0.35,
      rimI: 0.4,
      tint: 0xf5ead9,
      glow: 0.9,
      holo: 0.85,
      fog: 0x25344e,
      ptI: 0.6,
    },
    day: {
      hemiSky: 0xcfe6ff,
      hemiGnd: 0x35404e,
      hemiI: 0.8,
      main: 0xfff1d6,
      mainI: 1.3,
      fill: 0x8fd0f5,
      fillI: 0.5,
      rimI: 0.22,
      tint: 0xffffff,
      glow: 0.5,
      holo: 0.6,
      fog: 0x2c4258,
      ptI: 0.25,
    },
    sunset: {
      hemiSky: 0xe8a877,
      hemiGnd: 0x2c2333,
      hemiI: 0.5,
      main: 0xff9a4d,
      mainI: 1.15,
      fill: 0x51779e,
      fillI: 0.3,
      rimI: 0.55,
      tint: 0xf7cfae,
      glow: 0.95,
      holo: 0.9,
      fog: 0x382e3c,
      ptI: 0.8,
    },
    night: {
      hemiSky: 0x5f7fa8,
      hemiGnd: 0x0a0f18,
      hemiI: 0.38,
      main: 0x9db8e8,
      mainI: 0.55,
      fill: 0x3d6f9e,
      fillI: 0.32,
      rimI: 0.5,
      tint: 0x93a9cc,
      glow: 1.15,
      holo: 1.0,
      fog: 0x111a29,
      ptI: 1.3,
    },
  };
  function applyDeckTheme(key) {
    var th = DECK_THEMES[key] || DECK_THEMES.dawn;
    // Match the legacy scene's irradiance with the game's physical lighting units.
    hemi.color.setHex(th.hemiSky);
    hemi.groundColor.setHex(th.hemiGnd);
    hemi.intensity = Math.PI * th.hemiI;
    main.color.setHex(th.main);
    main.intensity = Math.PI * th.mainI;
    fill.color.setHex(th.fill);
    fill.intensity = Math.PI * th.fillI;
    rimLight.intensity = Math.PI * th.rimI;
    tintMats.forEach(function (m) {
      m.color.setHex(th.tint);
    });
    glowMats.forEach(function (gm) {
      gm.mat.color.copy(gm.base).multiplyScalar(th.glow);
      if (gm.op < 1) gm.mat.opacity = gm.op * Math.min(1, th.glow);
    });
    holoMats.forEach(function (m) {
      m.opacity = m.userData.baseOp * th.holo;
    });
    scene.fog.color.setHex(th.fog);
    deckPt.intensity = th.ptI;
  }
  var bgApplyOrig = window.__applyBgTheme;
  window.__applyBgTheme = function (key) {
    bgApplyOrig(key);
    applyDeckTheme(key);
  };
  applyDeckTheme(themeKey);

  /* ===== キャストモデル：ゲーム内の骨入れ済みGLBを実際に配置 =====
           兵士1体＋バディ1体を GLTFLoader で読み込み、待機は各GLBの Idle クリップを再生する。
           ファイルの割当は MODEL_FILES で、並びを差し替えるだけで変更できる。 */

  /* ===== 徘徊（歩行）は恒常的に無効：2026-11-27 本人確定「歩行なしで」 =====
           ロビーのキャスト全員（兵士 m1 とバディのヨスガ）は、持ち場で待機（Idle）
           クリップのみを再生し、一切移動・旋回しない。これが恒常状態であり、
           通常運用で true に戻すことはない。
           徘徊を再開する場合の戻し先はこのフラグだけ：WANDER_ENABLED を true に
           すると、(1) モデル読み込み時の徘徊状態（u.wander）の生成と Run クリップ
           割当（setupRunClip）、(2) 毎フレームの updateWander 実行、の両ゲートが
           同時に開く。それ以外の箇所（タップ選択・ポーズ切替・背景・パン・UI）は
           徘徊の有無に依存しない。Run クリップ自体は GLB 読み込み時に従来どおり
           actions へ登録される（徘徊無効でも読み込みには影響しない）。
           注意：2026-11-27 のキャスト変更でロビーは兵士1＋バディ1の2体構成になり、
           旧徘徊対象だった index 2（f1）は存在しない。再開する際は徘徊対象の
           インデックス（生成側の対象指定と updateWander の [0, 2]）を現キャストに
           合わせて見直すこと。バディは再開後も徘徊対象に含めない想定。 */
  var WANDER_ENABLED = false;
  var units = [],
    hitList = [],
    shadowList = [];
  var unitPos = SOLDIER_POS.map(function (p) {
    return { x: p.x, z: p.z };
  });
  window.__unitPos = unitPos;
  SOLDIER_POS.forEach(function (p, i) {
    /* 接地シャドウとタップ判定は、モデルの到着前から用意しておく。
             大きさは体格に合わせて SOLDIER_POS の個別値（バディは小さめ）を使う */
    var shadow = new THREE.Mesh(
      new THREE.CircleGeometry(p.shadowR || 0.46, 24),
      new THREE.MeshBasicMaterial({
        color: 0x000000,
        transparent: true,
        opacity: 0.38,
        depthWrite: false,
      }),
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.set(p.x, 0.035, p.z);
    nearGroup.add(shadow);
    shadowList.push(shadow);
    var hitH = p.hitH || 1.95,
      hitR = p.hitR || 0.46;
    var hit = new THREE.Mesh(
      new THREE.CylinderGeometry(hitR, hitR, hitH, 8),
      new THREE.MeshBasicMaterial({
        transparent: true,
        opacity: 0,
        depthWrite: false,
        colorWrite: false,
      }),
    );
    hit.position.set(p.x, hitH / 2, p.z);
    hit.userData.idx = i;
    nearGroup.add(hit);
    hitList.push(hit);
  });

  function setUnitClip(u, name, ts, fade, def) {
    if (!u.actions[name]) name = "Idle";
    var next = u.actions[name];
    if (!next) return;
    var once = !!(def?.once && name === def.clip);
    var still = reduced && !u.isBuddy && def;
    if (u.currentName === name && !once && !still) {
      next.timeScale = ts;
      return;
    }
    var prev = u.currentName ? u.actions[u.currentName] : null;
    var f = fade == null ? 0.28 : fade;
    if (still) u.mixer.stopAllAction();
    next.reset();
    next.enabled = true;
    next.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, once ? 1 : Infinity);
    next.clampWhenFinished = once;
    next.timeScale = ts;
    if (!still && prev && prev !== next) {
      next.fadeIn(f);
      prev.fadeOut(f);
    }
    next.play();
    u.currentName = name;
    u.poseOnce = once && !still ? next : null;
    if (still) {
      next.time = def.still;
      next.paused = true;
      u.mixer.update(0);
    }
    if (!u.isBuddy) stage.dataset.soldierMotion = name;
  }
  /* 従来の頭部固定角はヨスガと既存フィジェット用の基準姿勢として残す。
     兵士の選択モーション4種だけは、焼き込んだ別トラックが頭と首を動かす。 */
  var HEAD_FIX = [
    { x: (-12 * Math.PI) / 180, y: 0 } /* 兵士 Head：下向き12° */,
    {
      x: (-25 * Math.PI) / 180,
      y: (-10 * Math.PI) / 180,
    } /* ヨスガ head：上向き25°＋兵士側ヨー10° */,
  ];
  function applyHeadFix(u) {
    if (!u || !u.headBone || !u.headRest || !u.headFix) return;
    u.headBone.quaternion.copy(u.headRest).multiply(u.headFix);
  }
  function setupHeadFix(u, gltf, idx) {
    var head = null;
    u.group.traverse(function (o) {
      if (!head && o.isBone && o.name.toLowerCase() === "head") head = o;
    });
    if (!head) {
      u.group.traverse(function (o) {
        if (!head && o.isBone && o.name.toLowerCase().indexOf("head") === 0)
          head = o;
      });
    }
    if (!head) return;
    u.headBone = head;
    /* 復元値：Idle クリップの head トラック先頭キー（クリップ本来のローカル姿勢）。
             トラックが無い場合は読み込み直後のバインド姿勢を使う */
    var rest = null;
    gltf.animations.forEach(function (clip) {
      if (rest || clip.name !== "Idle") return;
      clip.tracks.forEach(function (tr) {
        if (
          !rest &&
          tr.name === head.name + ".quaternion" &&
          tr.values.length >= 4
        ) {
          rest = new THREE.Quaternion(
            tr.values[0],
            tr.values[1],
            tr.values[2],
            tr.values[3],
          );
        }
      });
    });
    u.headRest = rest || head.quaternion.clone();
    var fix = HEAD_FIX[idx] || { x: 0, y: 0 };
    u.headFix = new THREE.Quaternion().setFromEuler(
      new THREE.Euler(fix.x, fix.y, 0, "YXZ"),
    );
    /* 全クリップから head ボーンのトラックを外す（ミキサーに head を書かせない） */
    gltf.animations.forEach(function (clip) {
      clip.tracks = clip.tracks.filter(function (tr) {
        return tr.name.indexOf(head.name + ".") !== 0;
      });
    });
  }
  function applyPoseToUnit(u, poseIdx) {
    /* 待機フィジェット（2026-11-27 案A）：ポーズ切替が常に優先する。
             兵士にポーズが適用されたら、再生中のフィジェットは打ち切って
             状態をクリアし、タイマーを引き直す（cancelFidget は下のスケジューラ側） */
    if (!u.isBuddy) cancelFidget(u);
    /* バディは BUDDY_POSE_CLIPS（全て Idle）を使い、待機以外を再生しない */
    var table = u.isBuddy ? BUDDY_POSE_CLIPS : POSE_CLIPS;
    var def = table[poseIdx] || table[0];
    setUnitClip(u, def.clip, def.ts, undefined, def);
    if (u.isBuddy) applyHeadFix(u);
  }
  function onSoldierMotionFinished(u, action) {
    if (u.poseOnce !== action) return;
    u.poseOnce = null;
    SOLDIERS[0].pose = 0;
    applyPoseToUnit(u, 0);
    if (focusedIdx !== 0) return;
    $all("#fp-poses .fp-pose").forEach(function (b, i) {
      b.classList.toggle("on", i === 0);
    });
    expandPoses(!poseOptions.inert);
  }
  window.__applyPose = function (i) {
    var u = units[i];
    if (!u) return;
    if (u.wander && u.wander.mode !== "idle")
      return; /* 休眠ガード：徘徊中はポーズを上書きしない（徘徊は 2026-11-27 以降無効のため通常は常にポーズが反映される） */
    applyPoseToUnit(u, SOLDIERS[i].pose);
  };

  /* ===== 待機フィジェット・スケジューラ（2026-11-27 案A：本人が採用した最小セット） =====
           対象は兵士 m1-standard（兵士、units[0]）のみ。バディ（ヨスガ）は対象外で、
           従来どおり自前の Idle ループだけを再生する。
           仕組みの要点：
           - 基本はロビー専用 Idle（POSE_CLIPS[0]＝待機ポーズ）のループ再生。
           - 待機ポーズの間だけ 15〜40 秒の一様ランダムでタイマーを数え、満了したら
             GLB 内蔵の作り込みクリップをワンショットで差し込む。手続き的な骨回転
             （旧 applyLife のような層）は使わず、使うのはクリップだけ。
           - 抽選は 20% で Lobby_IdleAlive（24 秒を丸ごと差し込み）、残り 80% は
             Lobby_Squat / Lobby_WeaponCare から 1 本。ただし短い 2 本については
             前回と同じクリップを続けて引かない（引いたら引き直す。前回が
             IdleAlive のときは短い 2 本と名前が重ならないのでそのまま通る）。
           - 差し込みは LoopOnce・繰り返し 1 回・入り／戻りとも 0.35 秒の
             クロスフェード。終わったら基本の Idle ループへ戻し、タイマーを引き直す。
           - ポーズ切替（applyPoseToUnit）が来たらフィジェットは打ち切り
             （ポーズ側の表示が常に優先）。待機ポーズ以外ではタイマーは進まない。 */
  var FIDGET_MIN = 15,
    FIDGET_MAX = 40; /* 差し込み間隔（秒）の一様ランダム範囲 */
  var FIDGET_FADE = 0.35; /* 入り／戻りのクロスフェード（秒） */
  var FIDGET_ALIVE_RATE = 0.2; /* Lobby_IdleAlive を引く確率 */
  var FIDGET_ALIVE = "Lobby_IdleAlive";
  var FIDGET_SHORTS = ["Lobby_Squat", "Lobby_WeaponCare"];
  function fidgetNextTimer() {
    return FIDGET_MIN + Math.random() * (FIDGET_MAX - FIDGET_MIN);
  }
  function ensureFidget(u) {
    if (!u.fidget)
      u.fidget = {
        timer: fidgetNextTimer(),
        last: null,
        playing: false,
        name: null,
        action: null,
      };
    return u.fidget;
  }
  /* 抽選：20% で長い待機（IdleAlive）、残りは短い 2 本から。前回と同じ短い
           クリップは引き直す */
  function pickFidgetClip(u) {
    if (Math.random() < FIDGET_ALIVE_RATE && u.actions[FIDGET_ALIVE])
      return FIDGET_ALIVE;
    var name = null,
      guard = 0;
    do {
      name = FIDGET_SHORTS[Math.floor(Math.random() * FIDGET_SHORTS.length)];
      guard++;
    } while (name === u.fidget.last && guard < 16);
    if (!u.actions[name]) {
      /* 抽選したクリップが無い場合の保険：もう一方 → IdleAlive の順に探す */
      var alt = name === FIDGET_SHORTS[0] ? FIDGET_SHORTS[1] : FIDGET_SHORTS[0];
      if (u.actions[alt]) name = alt;
      else if (u.actions[FIDGET_ALIVE]) name = FIDGET_ALIVE;
      else return null;
    }
    return name;
  }
  /* フィジェット開始（専用処理）：setUnitClip は LoopRepeat を強制するため
           ワンショット再生には使えない。ここでは LoopOnce・繰り返し 1 回
           （clampWhenFinished=false）で開始し、u.currentName はフィジェット名へ
           更新して既存コードとの整合を保つ */
  function startFidget(u, name) {
    var next = u.actions[name];
    if (!next) return false;
    var prev = u.currentName ? u.actions[u.currentName] : null;
    var f = ensureFidget(u);
    next.reset();
    next.enabled = true;
    next.setLoop(THREE.LoopOnce, 1);
    next.clampWhenFinished = false;
    next.timeScale = 1;
    next.fadeIn(FIDGET_FADE);
    next.play();
    if (prev && prev !== next) prev.fadeOut(FIDGET_FADE);
    u.currentName = name;
    f.playing = true;
    f.name = name;
    f.action = next;
    f.last = name;
    return true;
  }
  /* ポーズ切替時の打ち切り：再生状態をクリアし、タイマーを引き直す。
           前回クリップ（last）は「同じものを続けて引かない」判定のため残す。
           実際のクリップ遷移は、この直後に applyPoseToUnit が行う setUnitClip の
           クロスフェードに任せる */
  function cancelFidget(u) {
    if (!u || !u.fidget) return;
    u.fidget.playing = false;
    u.fidget.name = null;
    u.fidget.action = null;
    u.fidget.timer = fidgetNextTimer();
  }
  /* 毎フレームの更新（animate から mixer.update の後に、同じ実効 dt で呼ばれる）。
           再生中は終了検出だけを行い、カウントダウンは「兵士が読み込み済み・
           選択中ポーズが待機（POSE_CLIPS[0]）・フィジェット再生中でない」ときだけ進める */
  function updateFidget(dt) {
    if (currentShotId === "CAM-B")
      return; /* 工程2：CAM-B の間はフィジェット抑止（タイマーも進めない。CAM-A に戻ったら再開） */
    var u = units[0];
    if (!u || u.isBuddy || !u.actions || !u.actions["Idle"]) return;
    var f = ensureFidget(u);
    if (f.playing) {
      var act = f.action,
        clip = act ? act.getClip() : null;
      var dur = clip ? clip.duration : 0;
      var done =
        !act || !act.isRunning() || (dur > 0 && act.time >= dur - 0.02);
      if (done) {
        f.playing = false;
        f.name = null;
        f.action = null;
        setUnitClip(u, "Idle", 1, FIDGET_FADE); /* 基本ループへ 0.35 秒で戻す */
        f.timer = fidgetNextTimer();
      }
      return;
    }
    if (dt <= 0) return;
    if (!SOLDIERS[0] || SOLDIERS[0].pose !== 0)
      return; /* 待機ポーズ以外では動かない */
    f.timer -= dt;
    if (f.timer > 0) return;
    var name = pickFidgetClip(u);
    if (!name || !startFidget(u, name)) f.timer = fidgetNextTimer();
  }

  /* ===== ロビーの日常モーション：無効化済み =====
           仮の手続きモーション層（applyLife：呼吸・重心移動・伸び・屈伸・銃の手入れ）は
           姿勢が壊れるため完全に停止。兵士はロビー専用の焼き込みクリップを再生する。
           骨への直接回転やグループ位置の上書きは行わない。 */
  function applyLife() {
    /* disabled: no procedural bone offsets */
  }

  if (GLTFLoader) {
    var gltfLoader = new GLTFLoader();
    MODEL_FILES.forEach(function (url, i) {
      gltfLoader.load(
        url,
        function (gltf) {
          var g = gltf.scene;
          g.position.set(SOLDIER_POS[i].x, 0, SOLDIER_POS[i].z);
          g.rotation.y = SOLDIER_POS[i].ry;
          g.scale.setScalar(MODEL_SCALE[i]);
          nearGroup.add(g);
          var u = {
            group: g,
            mixer: null,
            actions: {},
            currentName: null,
            isBuddy: !!(SOLDIERS[i] && SOLDIERS[i].kind === "buddy"),
          };
          /* 頭部固定角の準備（復元値の実測と head トラックの除去）は
                 アクション生成より前に行う */
          setupHeadFix(u, gltf, i);
          applyHeadFix(u);
          var mixer = new THREE.AnimationMixer(g);
          var actions = {};
          gltf.animations.forEach(function (clip) {
            actions[clip.name] = mixer.clipAction(clip);
          });
          if (!u.isBuddy) {
            bakedSoldierMotions.forEach(function (spec) {
              actions[spec.name] = mixer.clipAction(makeBakedSoldierClip(spec));
            });
            mixer.addEventListener("finished", function (event) {
              onSoldierMotionFinished(u, event.action);
            });
          }
          u.mixer = mixer;
          u.actions = actions;
          units[i] = u;
          /* 待機フィジェット（2026-11-27 案A）の状態は兵士（index 0）だけが持つ。
                 バディには作らない（スケジューラの対象外） */
          if (i === 0 && !u.isBuddy) ensureFidget(u);
          /* 徘徊状態（u.wander）の生成は WANDER_ENABLED が true のときだけ行う。
                 2026-11-27 の本人確定で徘徊は恒常無効（WANDER_ENABLED = false）のため、
                 現在はどの兵士にも wander が作られず、全員が持ち場で待機のみとなる。
                 （旧仕様：徘徊できるのは本編 Run クリップを使う m1-standard（0）と
                 f1-standard（2）だけ。状態機械は idle → run → idle。Run クリップの
                 割当は setupRunClip、動きの詳細は徘徊コントローラ側のコメント参照。
                 再開時は WANDER_ENABLED を true に戻すだけでこの分岐が復活する。） */
          if (WANDER_ENABLED && (i === 0 || i === 2)) {
            u.wander = {
              mode: "idle",
              timer: 2.4 + i * 1.3,
              tx: SOLDIER_POS[i].x,
              tz: SOLDIER_POS[i].z,
              mx: SOLDIER_POS[i].x,
              mz: SOLDIER_POS[i].z,
              hasSeg2: false,
              s: 0,
              psi: SOLDIER_POS[i].ry,
              omega: 0,
              p: 0,
              runAction: null,
              stopping: false,
            };
            setupRunClip(i, u, gltf);
          }
          applyPoseToUnit(u, SOLDIERS[i].pose);
          /* 2体の待機モーションが揃って見えないよう、開始位置をずらす */
          var cur = u.actions[u.currentName];
          if (u.isBuddy && cur && cur.getClip())
            cur.time = (i * 0.83) % Math.max(cur.getClip().duration, 0.01);
        },
        undefined,
        function () {
          selectSoldier(0);
          sceneReady = false;
          stage.classList.add("no-3d");
        },
      );
    });
  } else {
    sceneReady = false;
    stage.classList.add("no-3d");
  }

  var ring = new THREE.Mesh(
    new THREE.RingGeometry(0.46, 0.54, 40),
    new THREE.MeshBasicMaterial({
      color: 0x2fe6c8,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(SOLDIER_POS[0].x, 0.05, SOLDIER_POS[0].z);
  nearGroup.add(ring);
  window.__ring = ring;

  /* 操作：ドラッグ＝パン（レイヤー別の視差＋慣性）／タップ＝兵士の選択のみ。
           ピンチ拡大とホイール拡大は廃止。2本目の指はピンチにせず、ドラッグを中断するだけ。
           ドラッグとタップは、移動量と時間で判定を分ける（ドラッグ後にタップ扱いにしない）。 */
  var ray = new THREE.Raycaster(),
    ptr = new THREE.Vector2();
  var selectedLock =
    -1; /* タップで選択中の兵士。何もない場所のタップで解除（徘徊は無効化済みのため選択中も兵士は動かない） */
  var cw = document.querySelector(".char-window");
  var dragId = null,
    dragStart = null,
    panStart = null,
    lastMove = null,
    movedPx = 0;
  function onUi(e) {
    return !!e.target.closest("button, .focus-plate, .hexrail, .cam-tools");
  }
  function stageScale() {
    return stageScaleNow || 1;
  }
  cw.addEventListener("pointerdown", function (e) {
    if (onUi(e)) return;
    if (!ptrSet[e.pointerId]) {
      ptrSet[e.pointerId] = true;
      ptrCount++;
    }
    camTouchStart(); /* 工程2：指が触れた瞬間に自動カメラを止める（HOLD） */
    if (dragId !== null) {
      dragId = null;
      dragStart = null;
      panVelX = 0;
      panVelY = 0;
      return;
    }
    dragId = e.pointerId;
    dragStart = { x: e.clientX, y: e.clientY, t: Date.now() };
    panStart = { x: panTX, y: panTY };
    lastMove = { x: e.clientX, y: e.clientY, t: Date.now() };
    movedPx = 0;
    panVelX = 0;
    panVelY = 0;
    try {
      cw.setPointerCapture(e.pointerId);
    } catch (err) {}
  });
  cw.addEventListener("pointermove", function (e) {
    if (dragId === null || e.pointerId !== dragId || !dragStart) return;
    var sc = stageScale();
    var sdx = e.clientX - dragStart.x,
      sdy = e.clientY - dragStart.y;
    var ldx = e.clientX - lastMove.x,
      ldy = e.clientY - lastMove.y;
    var dx, dy;
    if (viewRotated) {
      /* 回転表示中は画面の移動量をステージ座標へ回し戻す（90°時計回りの逆変換） */
      dx = sdy / sc;
      dy = -sdx / sc;
    } else {
      dx = sdx / sc;
      dy = sdy / sc;
    }
    movedPx = Math.max(movedPx, Math.hypot(dx, dy));
    panTX = clampPanX(panStart.x + dx);
    panTY = clampPanY(panStart.y + dy);
    var now = Date.now(),
      dtm = Math.max(1, now - lastMove.t);
    if (viewRotated) {
      panVelX = (ldy / sc / dtm) * 1000;
      panVelY = (-ldx / sc / dtm) * 1000;
    } else {
      panVelX = (ldx / sc / dtm) * 1000;
      panVelY = (ldy / sc / dtm) * 1000;
    }
    lastMove = { x: e.clientX, y: e.clientY, t: now };
  });
  function ptrEnd(e) {
    if (ptrSet[e.pointerId]) {
      delete ptrSet[e.pointerId];
      ptrCount--;
    }
    if (dragId === null || e.pointerId !== dragId) {
      camTouchEnd();
      return;
    }
    var wasTap = dragStart && Date.now() - dragStart.t < 400 && movedPx < 10;
    if (lastMove && Date.now() - lastMove.t > 80) {
      panVelX = 0;
      panVelY = 0;
    }
    dragId = null;
    dragStart = null;
    if (!wasTap) {
      camTouchEnd();
      return;
    }
    panVelX = 0;
    panVelY = 0;
    var rect = renderer.domElement.getBoundingClientRect();
    if (viewRotated) {
      /* 回転表示中はキャンバスの見かけの矩形とステージ座標の対応が90°ずれる */
      var ru = (e.clientX - rect.left) / rect.width;
      var rv = (e.clientY - rect.top) / rect.height;
      ptr.x = rv * 2 - 1;
      ptr.y = ru * 2 - 1;
    } else {
      ptr.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      ptr.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    }
    ray.setFromCamera(ptr, camera);
    var hits = ray.intersectObjects(hitList, false);
    if (hits.length) {
      selectedLock = hits[0].object.userData.idx;
      selectSoldier(selectedLock);
    } else
      selectedLock =
        -1; /* 選択解除（徘徊は 2026-11-27 以降恒常無効のため再開しない） */
    camTouchEnd(); /* ユニットのタップ選択でも自動カメラは HOLD のまま（復帰待ちを開始） */
  }
  cw.addEventListener("pointerup", ptrEnd);
  cw.addEventListener("pointercancel", function (e) {
    if (ptrSet[e.pointerId]) {
      delete ptrSet[e.pointerId];
      ptrCount--;
    }
    if (e.pointerId === dragId) {
      dragId = null;
      dragStart = null;
      panVelX = 0;
      panVelY = 0;
    }
    camTouchEnd();
  });

  /* ===== 兵士の徘徊コントローラ：【無効化済み・休眠コード】 =====
           2026-11-27 本人確定「歩行なしで」により徘徊は恒常的に無効。
           WANDER_ENABLED = false の間、このセクションのコードは一切実行されない
           （u.wander は生成されず、updateWander は先頭で即 return する）。
           キャスト全員（兵士1＋バディ1）が持ち場で待機（Idle）クリップのみを再生し、移動・旋回しない。
           再開する場合：WANDER_ENABLED を true に戻すだけ（生成側・更新側の
           両ゲートがこのフラグで開く）。以下は休眠中の旧仕様メモ。

           ――― 旧仕様（m1-standard＝0 と f1-standard＝2 の2体のみ）：本編 Run 方式 ―――
           移動モーションはゲーム本編の正規 Run クリップ（凍結原本 GLB 内蔵）を使う。
           状態機械は idle → run → idle のみ。開始は待機ポーズから Run への専用
           クロスフェード（0.30s）、停止は既存 setUnitClip 経由で待機ポーズへ戻す。
           f1 自前の Run は周期 0.2917s でループが閉じない（関節角で最大49°の段差）
           ため使わない。f1 と m1 はジョイント名・順序・レストポーズが完全一致する
           ので、unit 2 の Run には unit 0（m1）の Run クリップを流用する
           （読み込み順への対応とフォールバックは setupRunClip を参照）。

           凍結 GLB 内の Run は、支持脚の接地移動から求まる進行軸が
           モデルの正面（バイザー側）と逆向きに作られていることが実測で判明している。
           正方向再生のまま正面を進行方向へ向けると、支持脚が地面を大きく滑って
           しまう。そのためロビーでは Run を「逆再生」で提示する：アクションは
           paused のままにし、毎フレーム、移動距離から進めた位相 p（0..1、p は
           移動距離 / 歩幅 で前進）に対して action.time = (1 - p) * 周期 をセット
           する。ポーズ列は本編 Run そのもので、正面＝進行方向のまま脚が接地する。
           位相は距離駆動なので、加速・減速・旋回で速度が変わっても脚は滑らない。
           旋回は移動中のルート回転のみ（支持脚ピボット・位相テーブル・
           ルートモーション抽出は行わない）。骨を実行時に手続きで回すことはしない
           （動かすのは位置・向き・クリップ時刻・重みだけ）。f3-recon（3）と
           r2m2-blast（1）は対象外：その場で待機のみ、位置も動かさない。 */
  var RUN_PERIOD_M1 = 0.625; /* m1 Run 周期 s（凍結GLB実測） */
  var RUN_STRIDE_M1 = 1.244; /* m1 Run 歩幅 m/周期（実測） */
  var RUN_CRUISE = 1.99; /* m1 Run 自然速度 m/s（実測：歩幅 / 周期） */
  var RUN_PERIOD_F1 = 0.2917; /* f1 自前 Run 周期 s（フォールバック専用） */
  var RUN_STRIDE_F1 = 1.137; /* f1 自前 Run 歩幅 m/周期（フォールバック専用） */
  var RUN_CRUISE_F1 = 3.9; /* f1 自前 Run 自然速度 m/s（フォールバック専用） */
  var CRUISE_FACTOR = {
    0: 1.0,
    2: 0.97,
  }; /* 巡航速度の個体係数：m1 ×1.00 / f1 ×0.97 */
  var RUN_ACCEL = 2.2; /* 加速 m/s^2 */
  var RUN_DECEL = 2.6; /* 減速上限 m/s^2 */
  var RUN_FADE = 0.3; /* 待機ポーズとのクロスフェード s */
  var K_HEAD_RUN = 2.5; /* 方位誤差→目標角速度 1/s */
  var TAU_OMEGA = 0.12; /* 角速度の応答時定数 s */
  var FINAL_STRAIGHT_DIST = 0.35; /* 最終目標までこの残距離未満では旋回を止める（到着直前の方位ふらつき防止） */
  var WANDER_R = 3.1,
    WANDER_C = { x: 0, z: -0.2 };
  var EDGE_MARGIN = 0.5; /* 経路点のデッキ縁マージン m */
  var sharedRunClip =
    null; /* unit 0（m1）の Run AnimationClip。unit 2 と共有する */
  function wrapAng(a) {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  }
  /* 自己チェック：各 unit が使う Run クリップの duration と出所を記録する */
  function recordWanderCheck(i, dur, src) {
    window.__wanderCheck = window.__wanderCheck || [];
    var chk = { unit: i, runDuration: dur, runSource: src };
    for (var k = 0; k < window.__wanderCheck.length; k++) {
      if (window.__wanderCheck[k].unit === i) {
        window.__wanderCheck[k] = chk;
        console.log("[wander-check] " + JSON.stringify(chk));
        return;
      }
    }
    window.__wanderCheck.push(chk);
    console.log("[wander-check] " + JSON.stringify(chk));
  }
  /* Run クリップの割当：unit 0 は自前の Run を共有変数へ保持する。
           unit 2 は m1 の Run クリップを自 mixer へ clipAction でバインドして流用
           する。unit 2 が先に読み込まれた場合は f1 自前クリップを暫定フォール
           バックとし、unit 0 の読み込み完了時点で unit 2 が待機中なら m1 の
           クリップへ差し替える。unit 0 が読めなかった場合のみ f1 自前クリップ
           （個別定数 周期0.2917 / 歩幅1.137 / 自然速度3.90）が正式なフォール
           バックになる。 */
  function setupRunClip(i, u, gltf) {
    if (i === 0) {
      var rc = null;
      for (var k = 0; k < gltf.animations.length; k++) {
        if (gltf.animations[k].name === "Run") {
          rc = gltf.animations[k];
          break;
        }
      }
      if (!rc) return;
      sharedRunClip = rc;
      u.runCfg = {
        period: RUN_PERIOD_M1,
        stride: RUN_STRIDE_M1,
        cruise: RUN_CRUISE * (CRUISE_FACTOR[0] || 1),
        source: "shared-m1",
      };
      recordWanderCheck(0, rc.duration, "shared-m1");
      var u2 = units[2];
      if (u2 && u2.wander && u2.wander.mode === "idle") {
        u2.actions["Run"] = u2.mixer.clipAction(rc);
        u2.runCfg = {
          period: RUN_PERIOD_M1,
          stride: RUN_STRIDE_M1,
          cruise: RUN_CRUISE * (CRUISE_FACTOR[2] || 1),
          source: "shared-m1",
        };
        recordWanderCheck(2, rc.duration, "shared-m1");
      }
    } else if (i === 2) {
      if (sharedRunClip) {
        u.actions["Run"] = u.mixer.clipAction(sharedRunClip);
        u.runCfg = {
          period: RUN_PERIOD_M1,
          stride: RUN_STRIDE_M1,
          cruise: RUN_CRUISE * (CRUISE_FACTOR[2] || 1),
          source: "shared-m1",
        };
        recordWanderCheck(2, sharedRunClip.duration, "shared-m1");
      } else if (u.actions["Run"]) {
        u.runCfg = {
          period: RUN_PERIOD_F1,
          stride: RUN_STRIDE_F1,
          cruise: RUN_CRUISE_F1 * (CRUISE_FACTOR[2] || 1),
          source: "own",
        };
        recordWanderCheck(2, u.actions["Run"].getClip().duration, "own");
      }
    }
  }
  /* ===== 経路決定（従来どおり） ===== */
  function wanderPointOk(i, x, z) {
    if (Math.hypot(x - WANDER_C.x, z - WANDER_C.z) > WANDER_R - EDGE_MARGIN)
      return false; /* 縁から0.5m以上内側 */
    for (var j = 0; j < unitPos.length; j++) {
      if (j === i) continue;
      if (Math.hypot(x - unitPos[j].x, z - unitPos[j].z) < 1.2)
        return false; /* 他兵士から1.2m以上 */
      var wj = units[j] && units[j].wander;
      if (wj && wj.mode !== "idle" && Math.hypot(x - wj.tx, z - wj.tz) < 1.2)
        return false;
    }
    return true;
  }
  function pickWanderPath(i, w) {
    var pos = unitPos[i];
    /* 1区間目：現在の向き ±25°以内・1.8〜3.0m。試行回数を使い切っても
             取れなければ null を返し、その回は徘徊を見送って待機を続ける
             （呼び出し側が待機時間を再設定し、満了時に再挑戦する）。範囲の拡大や
             縁マージン・他兵士間隔の緩和はしない */
    for (var k = 0; k < 32; k++) {
      var ang = w.psi + ((Math.random() * 2 - 1) * 25 * Math.PI) / 180;
      var d = 1.8 + Math.random() * (3.0 - 1.8);
      var x1 = pos.x + -Math.sin(ang) * d,
        z1 = pos.z + -Math.cos(ang) * d;
      if (!wanderPointOk(i, x1, z1)) continue;
      /* 2区間目（確率0.5）：1区間目の終点で 60〜110°曲がり、さらに 1.2〜2.0m。
               取れなければ1区間目だけで直進して止まる */
      if (Math.random() < 0.5) {
        var bend =
          (((60 + Math.random() * 50) * Math.PI) / 180) *
          (Math.random() < 0.5 ? -1 : 1);
        var ang2 = ang + bend,
          d2 = 1.2 + Math.random() * 0.8;
        var x2 = x1 + -Math.sin(ang2) * d2,
          z2 = z1 + -Math.cos(ang2) * d2;
        if (wanderPointOk(i, x2, z2))
          return { mx: x1, mz: z1, x: x2, z: z2, hasSeg2: true };
      }
      return { mx: x1, mz: z1, x: x1, z: z1, hasSeg2: false };
    }
    return null;
  }
  function clampWanderPos(pos) {
    /* 安全網：徘徊範囲（中心 WANDER_C・半径 WANDER_R）の外へ出ないクランプ */
    var ox = pos.x - WANDER_C.x,
      oz = pos.z - WANDER_C.z;
    var od = Math.hypot(ox, oz);
    if (od > WANDER_R) {
      pos.x = WANDER_C.x + (ox / od) * WANDER_R;
      pos.z = WANDER_C.z + (oz / od) * WANDER_R;
    }
  }
  /* Run 開始（専用処理）：アクションは paused のまま位相 p=0 から始め、
           待機ポーズから 0.30s でクロスフェードする。setUnitClip は paused と
           時刻の直接セットを扱わないため、開始だけはここで行う（停止は
           setUnitClip 経由）。 */
  function startRun(u, w) {
    var ra = u.actions["Run"];
    if (!ra || !u.runCfg) return false;
    var prev = u.currentName ? u.actions[u.currentName] : null;
    w.p = 0;
    ra.reset();
    ra.enabled = true;
    ra.setLoop(THREE.LoopRepeat, Infinity);
    ra.timeScale = 1;
    ra.paused = true;
    ra.time = u.runCfg.period; /* (1 - p) * 周期（p=0） */
    ra.fadeIn(RUN_FADE);
    ra.play();
    if (prev && prev !== ra) prev.fadeOut(RUN_FADE);
    u.currentName = "Run";
    w.runAction = ra;
    return true;
  }
  function toIdleRun(u, i, w) {
    w.mode = "idle";
    w.timer = 4 + Math.random() * 10;
    w.s = 0;
    w.omega = 0;
    w.stopping = false;
    w.hasSeg2 = false;
    w.runAction = null;
    applyPoseToUnit(u, SOLDIERS[i].pose);
  }
  function updateWander(dt) {
    if (!WANDER_ENABLED)
      return; /* 徘徊は恒常無効（2026-11-27 本人確定）。再開時はフラグを true に戻す */
    if (dt <= 0) return;
    [0, 2].forEach(function (i) {
      var u = units[i];
      if (!u || !u.wander) return;
      var w = u.wander,
        pos = unitPos[i];

      /* ===== 待機 ===== */
      if (w.mode === "idle") {
        if (selectedLock === i) return; /* タップ選択中は出発しない */
        w.timer -= dt;
        if (w.timer <= 0) {
          if (!u.actions["Run"] || !u.runCfg) {
            w.timer = 1;
            return;
          }
          var path = pickWanderPath(i, w);
          if (!path) {
            w.timer = 2;
            return;
          }
          w.mx = path.mx;
          w.mz = path.mz;
          w.tx = path.x;
          w.tz = path.z;
          w.hasSeg2 = path.hasSeg2;
          w.stopping = false;
          w.s = 0;
          w.omega = 0;
          if (startRun(u, w)) w.mode = "run";
          else w.timer = 2;
        }
        return;
      }

      /* ===== Run（距離位相で逆再生提示、旋回はルート回転のみ） ===== */
      /* タップ選択されたら、停止予測点（現在位置 + 前方 × (速度²/(2×2.6) + 0.15)、
               徘徊エリア内にクランプ）を目標にして通常の到着手順で止める */
      if (selectedLock === i && !w.stopping) {
        w.stopping = true;
        w.hasSeg2 = false;
        var stopDist = (w.s * w.s) / (2 * RUN_DECEL) + 0.15;
        var sp = {
          x: pos.x + -Math.sin(w.psi) * stopDist,
          z: pos.z + -Math.cos(w.psi) * stopDist,
        };
        clampWanderPos(sp);
        w.tx = sp.x;
        w.tz = sp.z;
      }
      var tx = w.hasSeg2 ? w.mx : w.tx,
        tz = w.hasSeg2 ? w.mz : w.tz;
      var dx = tx - pos.x,
        dz = tz - pos.z;
      var dist = Math.hypot(dx, dz);
      /* 1区間目の終点に近づいたら止まらず通過し、目標を2区間目の終点へ */
      if (w.hasSeg2 && dist <= 0.85) {
        w.hasSeg2 = false;
        tx = w.tx;
        tz = w.tz;
        dx = tx - pos.x;
        dz = tz - pos.z;
        dist = Math.hypot(dx, dz);
      }
      /* 到着：残距離 < 0.12 かつ速度 < 0.3 で、フェードで待機へ移る */
      if (!w.hasSeg2 && dist < 0.12 && w.s < 0.3) {
        toIdleRun(u, i, w);
        return;
      }
      var cfg = u.runCfg;
      /* 方位誤差。最終目標までの残距離が 0.35m 未満の間は旋回を止め、err を
               0 として扱って現在の方位のまま減速して到着させる。残距離が小さいと
               目標方位の計算が不安定になり、停止時の向きが大きく振れるため。 */
      var finalDist = Math.hypot(w.tx - pos.x, w.tz - pos.z);
      var err =
        !w.hasSeg2 && finalDist < FINAL_STRAIGHT_DIST
          ? 0
          : wrapAng(Math.atan2(-dx, -dz) - w.psi);
      /* 旋回：角速度目標 = clamp(2.5 × err, ±omegaLim)、
               omegaLim = min(2.2, 1.8 / max(速度, 0.2))、時定数 0.12 で追従 */
      var omegaLim = Math.min(2.2, 1.8 / Math.max(w.s, 0.2));
      var omegaTgt = Math.max(-omegaLim, Math.min(omegaLim, K_HEAD_RUN * err));
      w.omega += (omegaTgt - w.omega) * Math.min(1, dt / TAU_OMEGA);
      w.psi = wrapAng(w.psi + w.omega * dt);
      u.group.rotation.y = w.psi;
      /* 速度：目標速度 = min(巡航速度, max(0, (残距離 − 0.10) × 1.6))。
               旋回中は max(0.45, cos(err)) を掛ける。加速 2.2 m/s^2、
               減速は 2.6 m/s^2 を上限として滑らかに追従する */
      var sTgt =
        Math.min(cfg.cruise, Math.max(0, (dist - 0.1) * 1.6)) *
        Math.max(0.45, Math.cos(err));
      if (sTgt > w.s) w.s = Math.min(sTgt, w.s + RUN_ACCEL * dt);
      else w.s = Math.max(sTgt, w.s - RUN_DECEL * dt);
      /* 前進（移動方向は常に向き psi と一致）と位相（距離駆動） */
      var stepLen = w.s * dt;
      pos.x += -Math.sin(w.psi) * stepLen;
      pos.z += -Math.cos(w.psi) * stepLen;
      clampWanderPos(pos);
      w.p = (w.p + stepLen / cfg.stride) % 1;
      /* 逆再生提示：action.time = (1 - p) * 周期（根拠はブロック冒頭コメント） */
      if (w.runAction) w.runAction.time = (1 - w.p) * cfg.period;
    });
  }
  sceneReady = true;
  var clock3 = new THREE.Timer(),
    sceneTime = 0,
    prepared = -1;
  var holoCycleT = 0;
  function animate() {
    requestAnimationFrame(animate);
    clock3.update();
    var titleOn = stage.classList.contains("title-on");
    // タイトル中は初回とモデルが揃った時だけ描画を準備する。カメラの時計は止めておく。
    var loaded = titleOn && units.filter(Boolean).length;
    if (
      document.hidden ||
      document.body.inert ||
      stage.classList.contains("no-3d") ||
      menuFrozen ||
      (titleOn && prepared === loaded)
    ) {
      clock3.getDelta();
      return;
    }
    if (titleOn) prepared = loaded;
    // 裏でのリサイズで最後の描画を消さず、再描画時に表示倍率に合わせる。
    // 拡張方向にかかわらず描画ピクセルの総量を抑える。
    var ratio = Math.min(
      2,
      (window.devicePixelRatio || 1) * Math.min(1, stageScaleNow),
    ) * Math.sqrt((LOBBY_WIDTH * LOBBY_HEIGHT) / (stageWidthNow * stageHeightNow));
    if (ratio > 0 && (ratio !== drawRatio || stageWidthNow !== drawWidth || stageHeightNow !== drawHeight)) {
      camera.aspect = stageWidthNow / stageHeightNow;
      // 基準構図の大きさを保ち、高さが増えた分だけ上下も映す。
      camera.zoom = LOBBY_HEIGHT / stageHeightNow;
      camera.filmGauge = 19.6875 * camera.aspect;
      camera.updateProjectionMatrix();
      renderer.setDrawingBufferSize(stageWidthNow, stageHeightNow, ratio);
      drawRatio = ratio;
      drawWidth = stageWidthNow;
      drawHeight = stageHeightNow;
    }
    var dt = Math.min(clock3.getDelta(), titleOn ? 0 : 0.05);
    sceneTime += dt;
    var t = sceneTime;
    /* パン：ターゲットへ滑らかに追随し、指を離したあとは慣性で少し滑って端で止まる */
    if (dragId === null && (panVelX || panVelY)) {
      var nx = panTX + panVelX * dt,
        ny = panTY + panVelY * dt;
      panTX = clampPanX(nx);
      panTY = clampPanY(ny);
      if (panTX !== nx) panVelX = 0;
      if (panTY !== ny) panVelY = 0;
      var fr = Math.pow(0.08, dt);
      panVelX *= fr;
      panVelY *= fr;
      if (Math.abs(panVelX) < 3) panVelX = 0;
      if (Math.abs(panVelY) < 3) panVelY = 0;
    }
    /* ===== 自動カメラの進行（工程2） =====
             メニュー表示中と、メニューから戻った最初のフレームは時計を進めない
             （退場時の構図がそのまま最初の鮮明なフレームになる） */
    var dtCam = dt;
    if (menuFrozen || returnPending) {
      dtCam = 0;
      returnPending = false;
    }
    if (dtCam > 0) {
      /* 復帰待ち：最後の指が離れてから 5秒。満了でパンを 1.2秒かけて 0 へ戻す */
      if (
        (camMode === "HOLD" || camMode === "MANUAL") &&
        resumeWait > 0 &&
        ptrCount === 0 &&
        !panReturn
      ) {
        resumeWait -= dtCam;
        if (resumeWait <= 0) {
          resumeWait = -1;
          panReturn = { t: 0, fromX: panTX, fromY: panTY };
        }
      }
      if (panReturn) {
        panReturn.t += dtCam;
        var prp = easeSine(panReturn.t / 1.2);
        panTX = panReturn.fromX * (1 - prp);
        panTY = panReturn.fromY * (1 - prp);
        panVelX = 0;
        panVelY = 0;
        if (panReturn.t >= 1.2) {
          panTX = 0;
          panTY = 0;
          panReturn = null;
          if (camMode === "HOLD") {
            /* 止めた時点の残り時間から AUTO を再開（MANUAL では再開しない） */
            camMode = "AUTO";
            holdElapsed = CAM_SHOTS[currentShotId].holdSec - holdRemaining;
            syncCamLabel();
          }
        }
      }
      /* AUTO：保持の進行とカット（直前 0.25秒ボケ → カット → 0.35秒で復帰） */
      if (camMode === "AUTO" && !panReturn) {
        holdElapsed += dtCam;
        var shNow = CAM_SHOTS[currentShotId];
        if (cutPhase === "steady") {
          if (
            holdElapsed >= (plainCut ? shNow.holdSec : shNow.holdSec - 0.25)
          ) {
            if (plainCut) applyShot(nextShotId());
            else {
              cutPhase = "pre";
              cutT = 0;
            }
          }
        } else if (cutPhase === "pre") {
          cutT += dtCam;
          if (dtCam > 0.045 && cutFx === "blur") {
            slowFrames++;
            if (slowFrames >= 3) cutFx = "dim";
          }
          setCanvasFx(
            cutFx === "blur"
              ? 6 * Math.min(1, cutT / 0.25)
              : 1 - 0.15 * Math.min(1, cutT / 0.25),
          );
          if (cutT >= 0.25) {
            applyShot(nextShotId());
            cutPhase = "post";
            cutT = 0;
          }
        } else if (cutPhase === "post") {
          cutT += dtCam;
          if (dtCam > 0.045 && cutFx === "blur") {
            slowFrames++;
            if (slowFrames >= 3) cutFx = "dim";
          }
          var rem = Math.max(0, 1 - cutT / 0.35);
          setCanvasFx(cutFx === "blur" ? 6 * rem : 1 - 0.15 * rem);
          if (cutT >= 0.35) {
            cutPhase = "steady";
            clearCanvasFx();
          }
        }
      }
    }
    /* カメラの姿勢：ショット基準＋保持中の動き（平行移動／寄り＋ロール）。
             HOLD／MANUAL では触れた時点の進み具合（poseFrozen）で静止する */
    var shDef = CAM_SHOTS[currentShotId];
    var poseP = poseProgressNow();
    var bp2 = SHOT_BASE[currentShotId].pos,
      bl2 = SHOT_BASE[currentShotId].look;
    _fwd.subVectors(bl2, bp2).normalize();
    camPosNow.copy(bp2);
    if (shDef.moveType === "lateral") {
      _right.crossVectors(_fwd, _up).normalize();
      camPosNow.addScaledVector(_right, shDef.moveDist * poseP);
    } else {
      camPosNow.addScaledVector(_fwd, shDef.moveDist * poseP);
    }
    camera.position.copy(camPosNow);
    var rollRad = (shDef.rollDeg * poseP * Math.PI) / 180;
    camera.up.set(Math.sin(rollRad), Math.cos(rollRad), 0);
    camera.lookAt(bl2);
    BASE_POS.copy(bp2);
    BASE_LOOK.copy(bl2);
    var ease = 1 - Math.exp(-dt * 11);
    panX += (panTX - panX) * ease;
    panY += (panTY - panY) * ease;
    /* 視差：遠層が最も遅く、中層が中間、デッキ＋兵士（近層）が最も速い */
    farGroup.position.set(
      panX * 0.16 * wppAt(-58),
      -panY * 0.16 * wppAt(-58),
      0,
    );
    midGroup.position.set(panX * 0.5 * wppAt(-52), -panY * 0.5 * wppAt(-52), 0);
    droneGroup.position.set(
      panX * 0.32 * wppAt(-55),
      -panY * 0.32 * wppAt(-55),
      0,
    );
    nearGroup.position.set(panX * wppAt(0), -panY * wppAt(0), 0);
    /* モデル：GLBの待機クリップのみを進める（手続きモーション層は無効化済み） */
    units.forEach(function (u) {
      if (!u) return;
      u.mixer.update(reduced ? 0 : dt);
    });
    /* 待機フィジェット（2026-11-27 案A）：兵士（units[0]）の差し込み再生の
             カウントダウンと終了検出。mixer を進めた後に、同じ実効 dt
             （reduced 時は 0）で進める。バディはここでは一切触らない */
    updateFidget(reduced ? 0 : dt);
    /* 位置同期：影・タップ判定・選択リングを兵士位置に合わせる。
             徘徊は無効（2026-11-27）のため updateWander は即 return し、
             兵士位置は持ち場（SOLDIER_POS）のまま変わらない */
    updateWander(reduced ? 0 : dt);
    units.forEach(function (u, i) {
      if (!u) return;
      u.group.position.x = unitPos[i].x;
      u.group.position.z = unitPos[i].z;
    });
    shadowList.forEach(function (sh, i) {
      sh.position.x = unitPos[i].x;
      sh.position.z = unitPos[i].z;
    });
    hitList.forEach(function (h, i) {
      h.position.x = unitPos[i].x;
      h.position.z = unitPos[i].z;
    });
    if (focusedIdx >= 0 && unitPos[focusedIdx])
      ring.position.set(unitPos[focusedIdx].x, 0.05, unitPos[focusedIdx].z);
    dynProps.forEach(function (fn) {
      fn(t);
    });
    /* 管制ホログラム表示の内容切替：約4秒ごとにバリアントを進める */
    holoCycleT += dt;
    if (holoCycleT >= 4) {
      holoCycleT = 0;
      holoCycle.forEach(function (hc) {
        hc.idx = (hc.idx + 1) % hc.scrTexs.length;
        hc.scrMat.map = hc.scrTexs[hc.idx];
        hc.scrMat.needsUpdate = true;
        hc.holoMat.map = hc.holoTexs[hc.idx];
        hc.holoMat.needsUpdate = true;
      });
    }
    ring.material.opacity = 0.6 + 0.3 * Math.sin(t * 3);
    renderer.render(scene, camera);
  }
  animate();
}

const menu = $("#menu-overlay");
const burger = $("#btn-burger");
function toggleMenu(open) {
  if (open === menu.classList.contains("open")) return;
  menu.classList.toggle("open", open);
  $("#lobby").inert = open;
  burger.setAttribute("aria-expanded", String(open));
  if (open) $("#return-title").focus({ preventScroll: true });
  else if (document.hasFocus()) burger.focus({ preventScroll: true });
  camNotify(open ? "menuOpen" : "menuClose");
}
burger.onclick = () => toggleMenu(!menu.classList.contains("open"));
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") toggleMenu(false);
});
document.addEventListener("click", (e) => {
  if (e.target.closest("[data-open]") || e.target === menu) toggleMenu(false);
});
$("#ticker").onkeydown = (e) => {
  if (e.key === "Enter" || e.key === " ") {
    e.preventDefault();
    $("#ticker").click();
  }
};
function tick() {
  $("#clock").textContent = new Date().toTimeString().slice(0, 5);
}
tick();
setInterval(tick, 10000);
showMutter();
fitStage();
try {
  initScene3D();
} catch (error) {
  console.warn(error);
  stage.classList.add("no-3d");
}
selectSoldier(0);
document.documentElement.dataset.lobbyReady = "true";
