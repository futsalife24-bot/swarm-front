import { flowingSquatClip, startSoldierAction } from "./squat.js";
import { createTrip } from "./deckTrip.js";
import * as THREE from "three";
import { createGltfLoader } from "../gltf-loader";
import { decompressLobbyGzip } from "./gzip";
import { buildDeck, deck } from "./deck.js";
import { cushion, fitting, lampMaps, screenGlass } from "./deckFinishes.js";
import "./fonts.css";
import {
  BUDDY_CAST,
  BUDDY_GENRE_LABEL,
  buddyIndex,
  buddyScale,
  createBuddyWander,
  findBuddy,
  stepBuddyId,
  stepBuddyWander,
} from "./buddyCast.js";
import { BUDDY_IDLE_BLEND, buddyStanding, createBuddyIdle } from "./buddyIdle.js";
const stage = document.querySelector("#stage");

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
/* ================= LOBBY: 3Dシーン（原典の形式：モデルを実際に配置） =================
         構成は3層：遠景＝正本画像プレート／中景＝手続き生成のシルエット帯／近景＝観測デッキ（3D）。
         パン時はレイヤーごとのグループを別々の量だけ動かして視差を作る（遠＜中＜近）。
         キャストは1枚絵ではなく、ゲーム内の骨入れ済みGLBモデル（兵士1体＋バディ1体）を GLTFLoader で読み込んで個別に配置する。
         セルルックは応用3の構造：ベタ塗り（陰影を焼き込まないフラットな色）→環境色→メインライト→
         琥珀のリムライト（フレネルシェル）。顔まわりは凹凸の影を作らず、背景には常時フォグで奥行き。 */
var focusedIdx = 0;
var sceneReady = false;
/* キャストの配置（兵士1＋選択中のバディ1）。hitR/hitH はタップ判定の
         円柱、shadowR は接地シャドウの半径で、体格に合わせて個別に持つ。
         バディは兵士の横（画面右）に少し手前から出発し、ロビー内を歩き回る。
         兵士の向きは工程0の採用向き R1（2026-12-06 確定）ry = −3π/4。 */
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
const MODEL_FILES = ["assets/lobby/m1-v20b.glb.bin"];
const BUDDY_STORAGE_KEY = "swarm-lobby-buddy";
// 最初の約36秒で腰に手・屈伸・見回し・着座から起立までを見せる。
// クリップは等倍で最後まで再生し、長い外出の間にも短い動作を挟む。
const SOLDIER_SEQUENCE = [
  "IdleHandHipR", "Squat", "IdleLookAround",
  "SitDown", "SitQuiet", "SitIdle", "StandUp",
  "IdleContraL", "Stretch", "BenchTrip",
  "IdleHandHipL", "IdleContraR", "Squat", "IdleHandHipR", "IdleLookAround",
  "RailTrip", "IdleContraL", "IdleHandHipL", "IdleAlive",
].map((name) => "Lobby_" + name);

// 元の着座待機と同じ尺と端点を保ち、首と頭の回転幅だけを抑える。
function quietSeatedClip(source) {
  const clip = source.clone();
  for (const track of clip.tracks) {
    if (track.name !== "Head.quaternion" && track.name !== "Neck.quaternion") continue;
    const q = track.values;
    for (let i = 4; i < q.length - 4; i += 4) {
      THREE.Quaternion.slerpFlat(q, i, q, 0, q, i, 0.1);
    }
  }
  return clip;
}

// 転送だけを可逆圧縮。スキン・モーフ・全クリップを含む元のGLBをそのまま渡す。
async function loadCast(loader, file) {
  const url = import.meta.env.BASE_URL + file;
  if (!file.endsWith(".glb.bin")) return loader.loadAsync(url);
  const response = await fetch(url);
  if (!response.ok || !response.body) throw new Error("兵士の読み込み失敗: " + response.status);
  return loader.parseAsync(await decompressLobbyGzip(response.body), "");
}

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

// タップは選択リングだけを移動し、再生中の動作には触れない。
function selectSoldier(i) {
  focusedIdx = i;
  if (window.__ring) {
    var rp =
      (window.__unitPos && window.__unitPos[focusedIdx]) ||
      SOLDIER_POS[focusedIdx];
    window.__ring.position.set(rp.x, 0.009, rp.z);
  }
}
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
    pos: [-0.77, 1.88, 9.6],
    look: [0.82, 1.15, 0],
    holdSec: 10,
    moveType: "lateral",
    moveDist: 0.36,
    rollDeg: 0.4,
    fogNear: 15,
    fogFar: 85,
  },
  "CAM-B": {
    name: "PAIR MEDIUM",
    fl: 130,
    fov: 8.66,
    pos: [-0.63, 1.39, 18.95],
    look: [0.03, 0.98, 0],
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
  var tripBlend = 0, tripLookX = 0;
  const tripLook = new THREE.Vector3();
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
  // 影はデッキ床だけに投影。顔やバディの材質には影を落とさない。
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  main.castShadow = true;
  Object.assign(main.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, far: 28 });
  main.shadow.camera.updateProjectionMatrix();
  main.shadow.mapSize.set(1024, 1024);
  main.shadow.bias = -0.00025;
  main.shadow.normalBias = 0.008;
  main.shadow.radius = 2.5;
  main.shadow.intensity = 0.72;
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
    // 右手をつく位置（横307mm）まで平面を保つ。
    const geometry = mat === chair ? cushion(w, h, d, 0.011) :
      mat.isMeshStandardMaterial ? fitting(w, h, d, mat === panel) : new THREE.BoxGeometry(w, h, d);
    var m = new THREE.Mesh(geometry, mat);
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

  /* 近景はすべて同じ座標系に置き、パン時も接地位置を保つ。 */
  const lamps = lampMaps();
  var glowMats = []; /* {mat, base, op}：テーマで明るさを変える発光マテリアル */
  function glowMat(hex, opacity, map = lamps.strip) {
    var m = new THREE.MeshBasicMaterial({ name: "Deck/lamp", color: hex, map, depthWrite: false });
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
  const { dark: propDark, steel: propMetal, housing: propMat, chair, panel, dish: dishMat, surface, simplifyDeck } =
    buildDeck(nearGroup, bgMaxAniso, glowMat);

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
    var tx = new THREE.CanvasTexture(holo ? cv : screenGlass(cv));
    tx.colorSpace = THREE.SRGBColorSpace;
    return tx;
  }
  function makeConsole(side, kind) {
    var grp = new THREE.Group();
    grp.name = side < 0 ? "DeckConsoleMap" : "DeckConsoleRadar";
    grp.position.set(side * deck.console.x, 0, deck.console.z);
    grp.rotation.y = -side * 0.38;
    nearGroup.add(grp);
    box(1.7, 0.6, 0.82, propDark, 0, 0.3, 0, grp).castShadow = true;
    box(1.52, 0.22, 0.04, panel, 0, 0.417, 0.413, grp);
    for (const x of [-0.77, 0.77]) {
      box(0.065, 0.55, 0.06, propMetal, x, 0.31, 0.42, grp);
      box(0.17, 0.08, 0.93, propMat, x, 0.04, 0, grp);
    }
    box(1.78, 0.07, 0.88, propMat, 0, 0.63, 0, grp);
    // 前面の連結材は左右の脚の内側で止め、光は細い溝だけに残す。
    box(1.42, 0.045, 0.07, propDark, 0, 0.2, 0.43, grp);
    box(1.38, 0.008, 0.008, glowMat(0x2fe6c8), 0, 0.215, 0.47, grp);
    var desk = new THREE.Group();
    desk.position.set(0, 0.66, 0.02);
    desk.rotation.x = -0.42;
    grp.add(desk);
    box(1.7, 0.09, 0.86, panel, 0, 0, 0, desk);
    var scrTexs = [0, 1, 2].map(function (vv) {
      return panelTexture(kind, false, vv);
    });
    var holoTexs = [0, 1, 2].map(function (vv) {
      return panelTexture(kind, true, vv);
    });
    var scr = new THREE.Mesh(
      new THREE.PlaneGeometry(1.46, 0.62),
      new THREE.MeshBasicMaterial({ name: "Deck/display", map: scrTexs[0] }),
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
    grp.name = "DeckPost";
    grp.position.set(deck.camera.x, 0, deck.camera.z);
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
      var barrel = cyl(0.085, 0.105, 0.24, propMetal, lx, 0.02, 0.26, head, 32);
      barrel.rotation.x = Math.PI / 2;
      var lens = new THREE.Mesh(
        new THREE.CircleGeometry(0.062, 32),
        glowMat(0x7ae7ff, 1, lamps.lens),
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
    grp.name = "DeckMast";
    grp.position.set(deck.mast.x, 0, deck.mast.z);
    nearGroup.add(grp);
    const flangeCanvas = document.createElement("canvas");
    flangeCanvas.width = flangeCanvas.height = 128;
    const fctx = flangeCanvas.getContext("2d");
    fctx.fillStyle = "#465562";
    fctx.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 22; i++) {
      fctx.fillStyle = i % 3 === 0 ? "#d1d9df28" : "#283b4924";
      fctx.fillRect(0, (i * 47) % 128, 128, 0.8);
    }
    const flangeMap = new THREE.CanvasTexture(flangeCanvas);
    flangeMap.colorSpace = THREE.SRGBColorSpace;
    flangeMap.minFilter = THREE.LinearMipmapLinearFilter;
    const flangeMetal = new THREE.MeshBasicMaterial({
      name: "Deck/mast-flange", map: flangeMap,
    });
    box(0.74, 0.5, 0.74, propDark, 0, 0.25, 0, grp);
    box(0.8, 0.05, 0.8, propDark, 0, 0.525, 0, grp);
    const flange = cyl(0.39, 0.39, 0.06, flangeMetal, 0, 0.58, 0, grp, 48);
    flange.name = "DeckMastFlange";
    const edge = new THREE.Mesh(
      new THREE.TorusGeometry(0.397, 0.006, 6, 64), glowMat(0x2fe6c8),
    );
    edge.rotation.x = Math.PI / 2;
    edge.position.y = 0.565;
    grp.add(edge);
    const boltMat = new THREE.MeshStandardMaterial({
      name: "Deck/mast-bolts", color: 0x617482, metalness: 0.68,
      roughness: 0.7, envMap: propMetal.envMap, envMapIntensity: 0.4,
    });
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      const bolt = cyl(0.021, 0.021, 0.016, boltMat,
        Math.cos(a) * 0.31, 0.618, Math.sin(a) * 0.31, grp, 6);
      bolt.name = `DeckMastBolt${i + 1}`;
    }
    cyl(0.12, 0.13, 0.16, propDark, 0, 0.68, 0, grp, 32);
    // 円筒専用の低コントラストな縦研磨。ミップマップで遠景のモアレを抑える。
    const hairline = document.createElement("canvas");
    hairline.width = 128;
    hairline.height = 256;
    const hctx = hairline.getContext("2d");
    hctx.fillStyle = "#c5cbd0";
    hctx.fillRect(0, 0, 128, 256);
    for (let i = 0; i < 28; i++) {
      const x = (i * 73) % 128;
      hctx.fillStyle = i % 3 === 0 ? "#eff1f258" : "#56687742";
      hctx.fillRect(x, 0, 0.85, 256);
    }
    const hairlineMap = new THREE.CanvasTexture(hairline);
    hairlineMap.colorSpace = THREE.SRGBColorSpace;
    hairlineMap.minFilter = THREE.LinearMipmapLinearFilter;
    const mastMetal = new THREE.MeshStandardMaterial({
      name: "Deck/mast-hairline", map: hairlineMap, color: 0x8396a4,
      metalness: 0.62, roughness: 0.63, envMap: propMetal.envMap,
      envMapIntensity: 0.72,
    });
    cyl(0.055, 0.09, 4.3, mastMetal, 0, 2.65, 0, grp, 32);
    box(0.7, 0.06, 0.06, propMat, 0, 3.35, 0, grp);
    box(0.5, 0.06, 0.06, propMat, 0, 4.25, 0, grp);
    var dishGrp = new THREE.Group();
    dishGrp.position.set(-0.52, 3.95, 0);
    dishGrp.rotation.z = -0.8;
    dishGrp.rotation.x = 0.3;
    grp.add(dishGrp);
    var dish = new THREE.Mesh(
      new THREE.SphereGeometry(0.82, 22, 10, 0, Math.PI * 2, 0, 0.85),
      dishMat,
    );
    dishGrp.add(dish);
    cyl(0.018, 0.018, 0.55, propMetal, 0, 0.3, 0, dishGrp);
    var feed = new THREE.Mesh(
      new THREE.SphereGeometry(0.05, 10, 8),
      glowMat(0x7ae7ff, 1, lamps.lens),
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
    var beaconMat = glowMat(0xff5d5d, 1, lamps.lens);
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

  // ケースと灯体を一緒に回し、側面から浮かせない。
  for (const side of [-1, 1]) {
    const group = new THREE.Group();
    group.name = side < 0 ? "DeckCaseL" : "DeckCaseR";
    group.position.set(side * deck.cases.x, 0, deck.cases.z);
    group.rotation.y = -side * 0.42;
    nearGroup.add(group);
    box(1.1, 0.5, 0.7, propDark, 0, 0.25, 0, group).castShadow = true;
    box(0.4, 0.08, 0.044, propMat, 0, 0.32, 0.36, group);
    box(1.14, 0.055, 0.72, panel, 0, 0.525, 0, group);
    box(1.04, 0.025, 0.022, glowMat(0x1f8f80), 0, 0.42, 0.35, group);
    for (const x of [-0.38, 0.38]) {
      box(0.065, 0.14, 0.04, propMetal, x, 0.45, 0.353, group);
    }
  }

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
  /* テーマ連動：照明・色調・発光の補正 */
  var deckPt = new THREE.PointLight(0x39c2ff, 0.6, 13, 2);
  deckPt.position.set(0, 1.7, deck.z);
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
    surface.color.setHex(th.tint).lerp(new THREE.Color(0x92bbe8), 0.7);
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

  /* 兵士は持ち場に固定（徘徊は無効）。バディだけがロビー内を歩き回る。 */
  var WANDER_ENABLED = false;
  var units = [],
    hitList = [],
    shadowList = [];
  var unitPos = SOLDIER_POS.map(function (p) {
    return { x: p.x, z: p.z };
  });
  window.__unitPos = unitPos;
  const contact = document.createElement("canvas");
  contact.width = contact.height = 96;
  const ink = contact.getContext("2d");
  const fade = ink.createRadialGradient(48, 48, 6, 48, 48, 48);
  fade.addColorStop(0, "#000");
  fade.addColorStop(0.65, "rgba(0,0,0,0.6)");
  fade.addColorStop(1, "rgba(0,0,0,0)");
  ink.fillStyle = fade;
  ink.fillRect(0, 0, 96, 96);
  const shadowMap = new THREE.CanvasTexture(contact);
  SOLDIER_POS.forEach(function (p, i) {
    /* 接地シャドウとタップ判定は、モデルの到着前から用意しておく。
             大きさは体格に合わせて SOLDIER_POS の個別値（バディは小さめ）を使う */
    var shadow = new THREE.Mesh(
      new THREE.CircleGeometry(p.shadowR || 0.46, 24),
      new THREE.MeshBasicMaterial({
        color: 0x000000,
        transparent: true,
        opacity: 0.7,
        map: shadowMap,
        depthWrite: false,
      }),
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.set(p.x, 0.005, p.z);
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

  // GLBの前方は -Z。兵士の等倍のローカル座標に固定し、骨盤には追従させない。
  function addSeat(group) {
    const seat = new THREE.Group();
    seat.name = "LobbySeat";
    seat.position.z = 0.453;
    group.add(seat);
    box(0.64, 0.06, 0.42, chair, 0, 0.43, 0, seat);
    box(0.64, 0.008, 0.42, propMetal, 0, 0.396, 0, seat);
    box(0.6, 0.032, 0.38, propDark, 0, 0.376, 0, seat);
    box(0.5, 0.035, 0.048, propDark, 0, 0.135, 0.135, seat);
    // デッキの手すりと同じ鋼色。座面の縁より下に識別灯を収める。
    const marker = glowMat(0x258c8c);
    for (const side of [-1, 1]) {
      const x = side * 0.25;
      for (const z of [-0.135, 0.135]) {
        box(0.055, 0.34, 0.05, propMetal, x, 0.2, z, seat);
      }
      box(0.085, 0.04, 0.35, propDark, x, 0.02, 0, seat);
      box(0.008, 0.012, 0.16, marker, side * 0.301, 0.38, 0, seat);
    }
  }

  function playSoldierMotion(u, index) {
    const previous = u.actions[u.currentName];
    u.motionIndex = index % SOLDIER_SEQUENCE.length;
    u.currentName = SOLDIER_SEQUENCE[u.motionIndex];
    if (u.currentName === "Lobby_BenchTrip" || u.currentName === "Lobby_RailTrip") {
      u.mixer.stopAllAction();
      u.actions.Lobby_IdleAlive.reset().setEffectiveWeight(1).play();
      u.mixer.update(0);
      u.trip = createTrip(u, SOLDIER_POS[0], u.currentName === "Lobby_BenchTrip");
      u.tripTime = 0;
      stage.dataset.soldierMotion = u.currentName;
      return;
    }
    const action = u.actions[u.currentName];
    startSoldierAction(u.mixer, previous, action);
    stage.dataset.soldierMotion = action.getClip().name;
  }

  // v20bの終端・始端は同じ姿勢。境界をまたいだ時間だけ次へ渡し、
  // 予備動作を飛ばさず、直前のクリップのモーフも残さない。
  function advanceUnit(u, dt) {
    if (!u.isBuddy && !u.wander?.runAction) {
      const action = u.actions[u.currentName];
      const left = u.trip
        ? u.trip.duration - u.tripTime
        : action.getClip().duration - action.time;
      if (dt >= left) {
        if (u.trip) {
          u.trip = null;
          const home = SOLDIER_POS[0];
          unitPos[0].x = home.x;
          unitPos[0].z = home.z;
          u.group.rotation.y = home.ry;
        }
        playSoldierMotion(u, u.motionIndex + 1);
        dt -= left;
      }
      if (u.trip) {
        u.tripTime += dt;
        const p = u.trip.pose(u.tripTime);
        unitPos[0].x = p.x;
        unitPos[0].z = p.z;
        return;
      }
    }
    u.mixer.update(dt);
  }

  const gltfLoader = createGltfLoader();
  MODEL_FILES.forEach(function (file, i) {
    loadCast(gltfLoader, file)
      .then(function (gltf) {
        var g = gltf.scene;
        g.position.set(SOLDIER_POS[i].x, 0, SOLDIER_POS[i].z);
        g.rotation.y = SOLDIER_POS[i].ry;
        var u = {
          group: g,
          mixer: null,
          actions: {},
          currentName: null,
          isBuddy: false,
        };
        const anchor = new THREE.Group();
        anchor.position.copy(g.position);
        anchor.rotation.copy(g.rotation);
        nearGroup.add(anchor);
        addSeat(anchor);
        g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
        u.mixer = new THREE.AnimationMixer(g);
        for (const clip of gltf.animations) {
          if (SOLDIER_SEQUENCE.includes(clip.name) || clip.name === "Lobby_Walk")
            u.actions[clip.name] = u.mixer.clipAction(
              clip.name === "Lobby_Squat" ? flowingSquatClip(clip) : clip,
            );
          if (clip.name === "Lobby_SitIdle")
            u.actions.Lobby_SitQuiet = u.mixer.clipAction(quietSeatedClip(clip));
        }
        if (WANDER_ENABLED && i === 0) {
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
          setupRunClip(u, gltf);
        }
        stage.dataset.soldier = "m1";
        playSoldierMotion(u, reduced ? SOLDIER_SEQUENCE.indexOf("Lobby_IdleAlive") : 0);
        u.mixer.update(0);
        nearGroup.add(g);
        units[i] = u;
      })
      .catch(function (error) {
        console.warn("ロビーのモデルを表示できません", file, error);
        selectSoldier(0);
        sceneReady = false;
        stage.classList.add("no-3d");
      });
  });

  /* ===== ロビーのバディ（34体から1体を選択表示） =====
           モデルは選択時に1体だけ遅延読み込みする（1体約3〜12MB）。
           歩き・浮遊・這うの全ジャンルが、モーション再生しながら
           デッキ中央を移動し、目標ごとに滑らかに向きを変える。 */
  var buddyWander = createBuddyWander({
    x: SOLDIER_POS[1].x,
    z: SOLDIER_POS[1].z,
    heading: SOLDIER_POS[1].ry,
  });
  var buddyState = { id: null, loadToken: 0, speed: 0, pace: 1, baseY: 0 };
  function renderBuddyLabel(buddy, note) {
    var nameEl = $("#buddy-name");
    var metaEl = $("#buddy-meta");
    if (nameEl) nameEl.textContent = buddy.name;
    if (metaEl)
      metaEl.textContent =
        BUDDY_GENRE_LABEL[buddy.genre] +
        " ｜ " +
        (buddyIndex(buddy.id) + 1) +
        "/" +
        BUDDY_CAST.length +
        (note ? " ｜ " + note : "");
  }
  function disposeBuddyGroup(group) {
    group.traverse(function (o) {
      if (o.geometry) o.geometry.dispose();
      var materials = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
      materials.forEach(function (material) {
        Object.values(material).forEach(function (value) {
          if (value && value.isTexture) value.dispose();
        });
        material.dispose();
      });
    });
  }
  function loadBuddy(id) {
    var buddy = findBuddy(id);
    var token = ++buddyState.loadToken;
    var previousId = buddyState.id;
    stage.dataset.buddyId = buddy.id;
    stage.dataset.buddyState = "loading";
    renderBuddyLabel(buddy, "読み込み中");
    loadCast(gltfLoader, "assets/lobby-buddy/" + buddy.file)
      .then(function (gltf) {
        if (token !== buddyState.loadToken) {
          disposeBuddyGroup(gltf.scene);
          return;
        }
        var clip =
          gltf.animations.find(function (c) { return c.name === buddy.clip; }) ||
          gltf.animations.find(function (c) { return /_Float$/.test(c.name); }) ||
          gltf.animations.find(function (c) {
            return ["Walk", "Follow", "Idle"].includes(c.name);
          }) ||
          gltf.animations[0];
        if (!clip) throw new Error("バディのモーションがありません: " + buddy.id);
        var scale = buddyScale(buddy);
        var g = gltf.scene;
        g.scale.setScalar(scale);
        g.position.set(buddyWander.x, buddy.lift * scale, buddyWander.z);
        g.rotation.y = buddyWander.heading;
        g.traverse(function (o) { if (o.isMesh) o.castShadow = true; });
        var mixer = new THREE.AnimationMixer(g);
        var action = mixer.clipAction(clip);
        // 歩き・這うは足の接地速度に合わせて前進する。少し速めに回し、
        // ロビー内を移動していることが分かる速さにする。浮遊は等倍のまま漂う。
        var pace = buddy.genre === "float" ? 1 : 1.7;
        action.timeScale = buddy.genre === "float" ? 1 : pace * buddyWander.speedRatio;
        action.play();
        mixer.update(0);
        var old = units[1];
        if (old) {
          nearGroup.remove(old.group);
          if (old.mixer) old.mixer.uncacheRoot(old.group);
          disposeBuddyGroup(old.group);
        }
        units[1] = {
          group: g,
          mixer: mixer,
          actions: {},
          currentName: clip.name,
          isBuddy: true,
          buddyAction: action,
          buddyIdle: null,
        };
        if (buddy.idle) loadBuddyIdle(buddy, units[1], action);
        buddyState.id = buddy.id;
        buddyState.pace = pace;
        buddyState.baseY = g.position.y;
        // 足滑りを避けるため、接地速度×表示倍率×再生倍率をそのまま前進速度にする。
        buddyState.speed =
          buddy.genre === "float" ? 0.32 : buddy.speed * scale * pace;
        unitPos[1].x = buddyWander.x;
        unitPos[1].z = buddyWander.z;
        var displayHeight = Math.max(0.35, buddy.height * scale);
        shadowList[1].scale.setScalar(
          Math.min(1.7, Math.max(0.85, displayHeight / 0.85)),
        );
        hitList[1].scale.set(1, displayHeight / SOLDIER_POS[1].hitH, 1);
        hitList[1].position.y = displayHeight / 2;
        nearGroup.add(g);
        stage.dataset.buddyState = "ready";
        renderBuddyLabel(buddy);
        try {
          window.localStorage.setItem(BUDDY_STORAGE_KEY, buddy.id);
        } catch (e) {}
      })
      .catch(function (error) {
        if (token !== buddyState.loadToken) return;
        console.warn("ロビーのバディを表示できません", buddy.file, error);
        stage.dataset.buddyState = "error";
        if (previousId && previousId !== buddy.id) {
          stage.dataset.buddyId = previousId;
          renderBuddyLabel(findBuddy(previousId), "切り替え失敗");
        } else {
          renderBuddyLabel(buddy, "読み込み失敗");
        }
      });
  }
  // 待機は小さな別ファイル。本体を先に出し、届いたら重ねる。読めなければ従来の動きのまま。
  function loadBuddyIdle(buddy, unit, moveAction) {
    loadCast(gltfLoader, "assets/lobby-buddy-idle/" + buddy.idle)
      .then(function (gltf) {
        if (units[1] !== unit) return;
        var blend = BUDDY_IDLE_BLEND[buddy.genre];
        unit.buddyIdle = createBuddyIdle(unit.mixer, moveAction, gltf.animations[0], blend);
        unit.buddySettle = blend.settle;
        // 動きを減らす設定では、待機の最初の姿勢で静止させる。
        if (!reduced) unit.buddyIdle.startMoving(buddyWander);
      })
      .catch(function (error) {
        console.warn("バディの待機を読み込めません", buddy.idle, error);
      });
  }
  function updateBuddyWander(dt) {
    var u = units[1];
    if (!u || !u.isBuddy) return;
    stepBuddyWander(buddyWander, dt, {
      speed: buddyState.speed,
      pause: u.buddyIdle ? u.buddyIdle.pause : undefined,
    });
    if (u.buddyIdle && dt > 0) {
      u.buddyIdle.step(dt, buddyStanding(buddyWander, u.buddySettle));
      u.group.position.y = buddyState.baseY + u.buddyIdle.lift * u.group.scale.y;
    }
    unitPos[1].x = buddyWander.x;
    unitPos[1].z = buddyWander.z;
    u.group.rotation.y = buddyWander.heading;
    // 歩き・這うは実移動に追従し、接地したままの休止中は止める（待機を持つ体は上で待機へ移る）。
    if (u.buddyAction) {
      var buddy = findBuddy(buddyState.id);
      var target =
        buddy.genre === "float" ? 1 : buddyState.pace * buddyWander.speedRatio;
      u.buddyAction.timeScale +=
        (target - u.buddyAction.timeScale) * (target ? 1 - Math.exp(-dt * 24) : 1);
    }
    window.__buddyLobby = {
      id: buddyState.id,
      x: buddyWander.x,
      z: buddyWander.z,
      heading: buddyWander.heading,
      moving: buddyWander.moving,
      idle: u.buddyIdle ? u.buddyIdle.state.weight : null,
    };
  }
  var buddyPrev = $("#buddy-prev");
  var buddyNext = $("#buddy-next");
  if (buddyPrev)
    buddyPrev.addEventListener("click", function () {
      loadBuddy(stepBuddyId(stage.dataset.buddyId, -1));
    });
  if (buddyNext)
    buddyNext.addEventListener("click", function () {
      loadBuddy(stepBuddyId(stage.dataset.buddyId, 1));
    });
  var initialBuddyId = BUDDY_CAST[0].id;
  try {
    var buddyParam = new URLSearchParams(window.location.search).get("buddy");
    var storedBuddyId = window.localStorage.getItem(BUDDY_STORAGE_KEY);
    if (buddyParam && BUDDY_CAST.some(function (b) { return b.id === buddyParam; }))
      initialBuddyId = buddyParam;
    else if (
      storedBuddyId &&
      BUDDY_CAST.some(function (b) { return b.id === storedBuddyId; })
    )
      initialBuddyId = storedBuddyId;
  } catch (e) {}
  loadBuddy(initialBuddyId);

  var ring = new THREE.Mesh(
    new THREE.RingGeometry(0.483, 0.517, 64),
    new THREE.MeshBasicMaterial({
      color: 0x2fe6c8,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(SOLDIER_POS[0].x, 0.009, SOLDIER_POS[0].z);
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
    return !!e.target.closest("button, .hexrail, .cam-tools");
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
           キャスト全員（兵士1＋バディ1）が持ち場に留まり、移動・旋回しない。
           再開する場合：WANDER_ENABLED を true に戻すだけ（生成側・更新側の
           両ゲートがこのフラグで開く）。以下は休眠中の旧仕様メモ。

           ――― 旧仕様：本編 Run 方式 ―――
           移動モーションはゲーム本編の正規 Run クリップ（凍結原本 GLB 内蔵）を使う。
           状態機械は idle → run → idle のみ。開始は待機ポーズから Run への専用
           クロスフェード（0.30s）、停止時は待機ポーズへ戻す。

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
  var RUN_ACCEL = 2.2; /* 加速 m/s^2 */
  var RUN_DECEL = 2.6; /* 減速上限 m/s^2 */
  var RUN_FADE = 0.3; /* 待機ポーズとのクロスフェード s */
  var K_HEAD_RUN = 2.5; /* 方位誤差→目標角速度 1/s */
  var TAU_OMEGA = 0.12; /* 角速度の応答時定数 s */
  var FINAL_STRAIGHT_DIST = 0.35; /* 最終目標までこの残距離未満では旋回を止める（到着直前の方位ふらつき防止） */
  var WANDER_R = 3.1,
    WANDER_C = { x: 0, z: -0.2 };
  var EDGE_MARGIN = 0.5; /* 経路点のデッキ縁マージン m */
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
  function setupRunClip(u, gltf) {
    const run = gltf.animations.find((clip) => clip.name === "Run");
    if (!run) return;
    u.runCfg = {
      period: RUN_PERIOD_M1,
      stride: RUN_STRIDE_M1,
      cruise: RUN_CRUISE,
      source: "m1",
    };
    recordWanderCheck(0, run.duration, "m1");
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
           待機ポーズから 0.30s でクロスフェードする。 */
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
    playSoldierMotion(u, 0);
  }
  function updateWander(dt) {
    if (!WANDER_ENABLED)
      return; /* 徘徊は恒常無効（2026-11-27 本人確定）。再開時はフラグを true に戻す */
    if (dt <= 0) return;
    units.forEach(function (u, i) {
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
  // モデル表示後も約13fpsを下回り続ける端末だけ、静的な接触影と塗装を残して軽くする。
  // 描画の待ち時間で動作やカメラの時計を早送りしない。
  let slowDeckFrames = 0, renderScale = 1;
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
    const elapsed = clock3.getDelta();
    if (!titleOn && units[0] && units[1] && renderScale === 1) {
      // 150ms超が続く場合だけ、素材を軽くするまでの待ち時間を短くする。
      // 単発の長い停止は通常の1フレームで相殺する。再生時計には加算しない。
      slowDeckFrames = elapsed > 0.075
        ? slowDeckFrames + (elapsed > 0.15 ? 2 : 1)
        : Math.max(0, slowDeckFrames - 2);
      if (slowDeckFrames >= 16) {
        renderScale = 0.75;
        renderer.shadowMap.enabled = main.castShadow = false;
        main.shadow.dispose();
        simplifyDeck();
      }
    }
    // 裏でのリサイズで最後の描画を消さず、再描画時に表示倍率に合わせる。
    // 拡張方向にかかわらず描画ピクセルの総量を抑える。
    var ratio = Math.min(
      2,
      (window.devicePixelRatio || 1) * Math.min(1, stageScaleNow),
    ) * renderScale * Math.sqrt((LOBBY_WIDTH * LOBBY_HEIGHT) / (stageWidthNow * stageHeightNow));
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
    var dt = Math.min(elapsed, titleOn ? 0 : 0.05);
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
        // 外出時は進行中のカットだけ終え、同じショットから引いて戻す。
        // HOLD中は補正もその場で止め、再開時に現在位置へ追いつく。
        const follow = units[0]?.trip && cutPhase === "steady";
        tripBlend = THREE.MathUtils.clamp(tripBlend + (follow ? 1 : -1) * dtCam / 4, 0, 1);
        tripLookX += (unitPos[0].x - tripLookX) * (1 - Math.exp(-dtCam * 2));
        if (!follow && !tripBlend) holdElapsed += dtCam;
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
    if (camMode === "MANUAL") tripBlend = 0;
    const weight = easeSine(tripBlend);
    const close = currentShotId === "CAM-B";
    camera.position.z += weight * (close ? 2.5 : 1);
    tripLook.copy(bl2);
    tripLook.x += (tripLookX - bl2.x) * weight * (close ? 0.78 : 0.6);
    camera.lookAt(tripLook);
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
    units.forEach(function (u) {
      if (u) advanceUnit(u, reduced ? 0 : dt);
    });
    /* 位置同期：影・タップ判定・選択リングを兵士位置に合わせる。
             徘徊は無効（2026-11-27）のため updateWander は即 return し、
             外出中だけ advanceUnit が位置を更新する */
    updateWander(reduced ? 0 : dt);
    updateBuddyWander(reduced ? 0 : dt);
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
      ring.position.set(unitPos[focusedIdx].x, 0.009, unitPos[focusedIdx].z);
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
fitStage();
try {
  initScene3D();
} catch (error) {
  console.warn(error);
  stage.classList.add("no-3d");
}
selectSoldier(0);
document.documentElement.dataset.lobbyReady = "true";
