import { frontOwnedTypes } from "../shared/front-upgrades";
import {
  guardMenuExit,
  installMenuNavigation,
  visitCampaignMenu,
} from "./menu-navigation";
import { createFrontExit } from "./front-exit";
import "./boot-screen";
import { installExitConfirmation } from "./exit-confirmation";
installExitConfirmation();
import {
  downloadNetworkDiagnostics,
  diagnosticBuild,
  networkDiagnosticsEnabled,
} from "./diagnostic-export";
import { installLandscapeGuard } from "./landscape";
import { BattleFps } from "./battle-fps";
import {
  readFrontFusionDiscovery,
  recordFrontFusionDiscovery,
} from "./front-fusion-discovery";
import { openFrontBase } from "./front-base";
import { FrontMineVisuals } from "./front-mine-visuals";
import { FrontChestVisuals } from "./front-chest-visuals";
import {
  createSquadEffects,
  menuMotion,
  menuRise,
  menuNew,
  menuTerrain,
  menuTrace,
  menuUnderline,
} from "./menu-effects";
const squadEffects = createSquadEffects();
/** 攻略と併設する生存作戦。武器とコインは共有保存、作戦内の融合は一時状態。 */
import "../style.css";
import "../mobile-ui.css";
import "../menu-ui.css";
import "../menu-theme.css";
import "./coop-lobby.css";
import "./rebuild.css";
import "./playtest.css";
import "./gear-weapon-list.css";
import "./front.css";
import "./front-prep-deck.css";
import "./survival-card.css";
import { installSurvivalCardParallax } from "./survival-card-parallax";
import "./front-reward-ui.css";
import "./front-result-ui.css";
import "./sortie-hud-c4.css";
import { frontResultRewardsMarkup } from "./front-result-ui";
import { mountTriage, TriageState } from "./weapon-triage-ui";
import { setResultWeaponLock } from "./result-weapon-lock";
import { bindResultWeaponActions } from "./result-weapon-actions";
import { frontResultRewards } from "./front-result-rewards";
import {
  frontLevelUpActive,
  frontLevelUpMarkup,
  frontTreasureMarkup,
} from "./front-reward-ui";
import { gearSupplyRows, gearWeaponRows } from "./gear-weapon-list";
import {
  battleLoadingMarkup,
  updateBattleLoadingStatus,
} from "./loading-screen";
import * as T from "three";
import { Renderer } from "./render";
import { Controls } from "./input";
import { FrontLocalMotion } from "./front-local-motion";
import { Sound } from "./audio";
import { prepareBattle } from "./battle-loading";
import { controlsInsideViewport, placeControls, updateScopeButtons } from "./layout";
import { BATTLE_TIPS } from "./battle-tips";
import { FrontSettings } from "./front-settings";
import { hudMarkup, updateCooldowns } from "./hud";
import {
  renderSortieHud,
  resetSortieHudSettle,
  startSortieHudSettle,
} from "./sortie-hud-c4";
import { Minimap } from "./minimap";
import {
  frontUpgradeStrip,
  frontUpgradeDetails,
  frontTradeoffMarkup,
} from "./front-upgrade-ui";
import { openFrontBestiary } from "./front-report-access";
import { CHANGELOG } from "./changelog";
import { frontUpgradeCardMarkup } from "./front-upgrade-ui";
import { homeMarkup } from "./home-screen";
import { mountTitleMotion } from "./title-motion";
import { openOperationPicker } from "./operation-picker";
import { navigateMenu, returnToMenuCard } from "./menu-route";
import {
  showOperationCue,
  cancelOperationCue,
  dismissSortie,
} from "./operation-cue";
import {
  ensureTutorialFlags,
  hasClearedNormalStage,
  migrateTutorialFlags,
} from "./tutorial-flags";
import { completeFirstGuide, showFirstGuide } from "./first-guides";
import { operationCueForResult } from "./operation-cue-assets";
import { frontResultTitle } from "./front-result-title";
import { weaponGrade, type NewWeapon } from "../shared/progression";
import {
  roomBrowserMarkup,
  bindRoomBrowser,
  setRoomBrowserBusy,
} from "./room-browser";
import { validRoomId, normalizeRoomId } from "../shared/room-directory";
import { frontRoomInvite } from "./room-invite";
import { roomAccessInfo } from "./room-access";
import { FrontNetwork, loadFrontNetworkSession } from "./front-network";
import { startWithSaveWriter } from "./save-writer";
import { installCloudSync } from "./cloud-save";
import {
  readFrontCampaign,
  readFrontLoadout,
  readFrontSurvivalLoadout,
  recoverFrontCampaignRewards,
  highestClearedStage,
  nextCampaignStage,
} from "./front-campaign";
import {
  soldier,
  dismantle,
  initializeProgress,
  loadProgress,
  persistProgress,
} from "./progression-save";
import { purchaseVoice, type VoiceShopHost } from "./voice-shop";
import { recordFrontSoloEncounters } from "./progression-front-solo";
import { readFrontProgress } from "./front-progress";
import {
  saveFrontRunRewards,
  type FrontRewardStatus,
} from "./front-reward-status";
import {
  createFrontRun,
  returnFrontRun,
  stepFrontRun,
  chooseFrontUpgrade,
  chooseFrontTradeoff,
  chooseFrontTreasureBranch,
  rerollFrontRunOffer,
  getFrontRunView,
  frontTemporaryWeapons,
  FRONT_RUN_CONFIG,
  type FrontRun,
  type FrontRunView,
  type FrontMode,
  type FrontWeaponKind,
} from "../shared/front-run";
import {
  FRONT_UPGRADE_CATALOG,
  FRONT_FUSION_IDS,
  isFrontFusion,
  FRONT_FAMILY_CARDS,
  FRONT_EVOLUTIONS,
  type FrontUpgradeId,
} from "../shared/front-upgrades";
import { stats, type Weapon } from "../shared/defs";
import { createFrontSurvivalWeapon } from "../shared/front-weapon";
import { STAGES } from "../shared/stages";
import { retireEvents, eye, type World } from "../shared/game";
import {
  createRebuildUiGate,
  acceptRebuildKeydown,
  formatRebuildTime,
  pauseRebuildUi,
  resumeRebuildUi,
} from "./rebuild-ui-state";
const $ = (id: string) => document.getElementById(id)!;
installSurvivalCardParallax($("ui"));
const esc = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );
const controls = new Controls(),
  localMotion = new FrontLocalMotion(),
  sound = new Sound(),
  gate = createRebuildUiGate();
const progressStorage = {
  getItem: (key: string) => localStorage.getItem(key),
  setItem: (key: string, value: string) => localStorage.setItem(key, value),
};
const voiceShop: VoiceShopHost = {
  getVoiceCoins: () => readFrontCampaign(progressStorage).save?.coins ?? 0,
  purchaseVoice: (voice) =>
    purchaseVoice(
      voice,
      () => {
        const save = loadProgress("normal");
        if (!save) throw Error("先に攻略モードでセーブを作成してください。");
        return save;
      },
      persistProgress,
    ),
};
const view = new Renderer(
  $("world") as HTMLCanvasElement,
  FRONT_RUN_CONFIG.enemyCap + 1,
);
const battleFps = new BattleFps();
const minimap = new Minimap();
const settings = new FrontSettings(
  controls,
  sound,
  view,
  minimap,
  voiceShop,
  () => visitCampaignMenu("voiceShop"),
);
let soldierLiveReview: import("./soldier-live-review").LiveReview | undefined;
if (
  import.meta.env.DEV &&
  new URLSearchParams(location.search).has("motionReview")
) {
  void import("./soldier-live-review").then((m) => {
    soldierLiveReview = m.attachLiveReview(view, controls);
  });
}

let localRun: FrontRun | null = null,
  world: World | null = null,
  info: FrontRunView | null = null,
  network: FrontNetwork | null = null;
let screen: "home" | "prep" | "rooms" | "lobby" | "battle" | "loading" = "home",
  mode: FrontMode = "survival",
  kinds: FrontWeaponKind[] = ["rifle", "shotgun"],
  id = "front-solo";
let ready = false,
  overlayKey = "",
  pendingSortieRun = "",
  accumulator = 0,
  previous = performance.now(),
  actionLockUntil = 0,
  choiceFeedbackUntil = 0,
  selectionHint = false,
  noticeUntil = 0,
  loadSerial = 0,
  requestSerial = 0;
let status = "",
  rewardText = "",
  awardedRun = "",
  preparedGeneration = -1;
let connectionFatal = "";
// 任意帰還だけ結果の声を差し替える。自然終了や保存データには作用しない。
let retiredRun = "";
let rewardError = false;
let rewardStatus: FrontRewardStatus | undefined;
let lastHud = "";
let lastRenderKey = "";
let lobbyPreparation: Promise<void> = Promise.resolve();
let campaignBootError = "";
const now = () =>
  network ? Date.now() / 1000 + network.clockOffset : performance.now() / 1000;
const modeNames = {
  survival: "生存戦",
  defense: "防衛戦",
  daily: "日替わり防衛",
};
const familyNames = {
  explosion: "爆発",
  piercing: "貫通",
  interception: "迎撃",
  generic: "補強",
};
function clearInput() {
  localMotion.reset();
  controls.enabled = false;
  controls.reset();
  network?.discardPendingInput();
  accumulator = 0;
  previous = performance.now();
  if (document.pointerLockElement) document.exitPointerLock();
}
let discoveredFusions = readFrontFusionDiscovery(progressStorage).ids;
let discoveryRetryAt = 0;
function observeFusions() {
  if (
    !info ||
    info.growthVersion !== 3 ||
    performance.now() < discoveryRetryAt ||
    !FRONT_FUSION_IDS.some(
      (f) => info!.levels[f] > 0 && !discoveredFusions.includes(f),
    )
  )
    return;
  const result = recordFrontFusionDiscovery(progressStorage, info);
  if (result.error) {
    discoveryRetryAt = performance.now() + 5000;
    notice(result.error, 5);
  } else discoveredFusions = result.ids;
}
function setView() {
  if (localRun) {
    world = localRun.world;
    info = getFrontRunView(localRun, id);
    if (!network) recordFrontSoloEncounters(world, progressStorage);
    observeFusions();
  }
}
const { leave, leaveToHome, leaveForMenu } = createFrontExit(clearRun, home);
function clearRun() {
  resetSortieHudSettle();
  releaseResultWeaponActions();
  loadSerial++;
  pendingSortieRun = "";
  network?.close();
  network = null;
  view.enemyMotion.reset();
  localRun = null;
  world = null;
  info = null;
  ready = false;
  choiceFeedbackUntil = 0;
  clearInput();
  Object.assign(gate, createRebuildUiGate());
  $("hud").replaceChildren();
  lastHud = "";
  $("controls").hidden = true;
  $("pause").hidden = true;
}
function notice(text: string, seconds = 3, duringSelection = false) {
  selectionHint = duringSelection;
  $("rebuild-notice").textContent = text;
  $("rebuild-notice").hidden = false;
  noticeUntil = performance.now() + seconds * 1000;
}
/** 生存側の初回ガイド（G2・G11〜G14・G16）。1行の案内は既存の通知欄に出す（止めない）。 */
const guide = (key: Parameters<typeof showFirstGuide>[0]) =>
  showFirstGuide(key, sound, (text) =>
    notice(text, 6, key === "card" || key === "fusion"),
  );
// 旧画面を直接使う開発用の単体確認に限る。通常の生存ルートには生成しない。
const standalonePreview =
  import.meta.env.DEV &&
  location.pathname.endsWith("/front.html") &&
  !location.search;
function home() {
  if (!standalonePreview) return visitCampaignMenu("title");
  previewHome();
}
function recoverRewards() {
  try {
    recoverFrontCampaignRewards(localStorage);
    return "";
  } catch (error) {
    return (error as Error).message;
  }
}
function previewHome() {
  cancelOperationCue();
  document.body.classList.remove("playtest");
  screen = "home";
  document.body.dataset.screen = "title";
  const progress = readFrontProgress(progressStorage);
  const recoveryError = recoverRewards();
  const campaign = readFrontCampaign(progressStorage);
  $("ui").innerHTML = homeMarkup({
    stage: STAGES[nextCampaignStage(campaign.save) - 1],
    inventoryCount: campaign.save?.inventory.length ?? 0,
    error:
      recoveryError || campaignBootError || progress.error || campaign.error,
  });
  $("ui").querySelector(".command-heading .eyebrow")!.textContent =
    "出撃メニュー";
  $("solo").onclick = () =>
    openOperationPicker("solo", {
      advance: () => {
        navigateMenu(import.meta.env.BASE_URL + "?solo=1");
      },
      survival: () => {
        mode = "survival";
        prep();
      },
    });
  $("coop").onclick = () =>
    openOperationPicker("coop", {
      advance: () => {
        navigateMenu(import.meta.env.BASE_URL + "?coop=1");
      },
      survival: () => {
        mode = "survival";
        rooms();
      },
    });
  $("open-armory").onclick = () =>
    navigateMenu(import.meta.env.BASE_URL + "?base=1");
  $("open-bestiary").onclick = () =>
    openFrontBestiary(progressStorage, sound.effectsVolume, sound);
  $("home-settings").onclick = () => menuSettings(home);
  $("home-tutorial").textContent = "操作ガイド";
  $("home-tutorial").onclick = () =>
    menuDialog(
      "操作と作戦",
      `<p>左側で移動、右側で視点を操作。射撃・装填・回避を組み合わせて敵を倒します。ボタン配置とジャイロは「設定・操作」で変更できます。</p><h2>出撃前に確認</h2><ul>${BATTLE_TIPS.map((tip) => `<li>${esc(tip)}</li>`).join("")}</ul><p>パソコン：移動 WASD・射撃 クリック・装填 R・回避 Space・ジャンプ F・蘇生 E。武器2本の作戦はQで切替できます。</p><p>生存戦は専用ライフル1本から開始。除外していない獲得済みの通常カードが抽選対象になり、ランダムな3択から強化を選びます。進撃を突破すると新しいカードが加わります。基地の「生存カード」で効果と融合素材を確認できます。防衛戦では従来の候補設定を使用します。</p><p>作戦中の強化は最大6枠。素材2種をそれぞれ最大段階まで育てると融合が抽選候補に登場し、2枠が1枠にまとまります。融合した強化も3段階まで育成できます。一時停止の強化状況でも素材と段階を確認できます。</p>`,
      home,
    );
  $("ui").querySelector(".fine")!.textContent =
    "進行はこの端末に保存されます。ソロは通信サーバー不要。";
  $("changelog").onclick = () =>
    menuDialog(
      "更新履歴",
      CHANGELOG.slice(0, 8)
        .map(
          (r) =>
            `<h2>${esc(r.date)}</h2><ul>${r.items.map((v) => `<li>${esc(v)}</li>`).join("")}</ul>`,
        )
        .join(""),
      home,
    );
  $("ui").querySelector("#export")?.remove();
  mountTitleMotion($("ui"));
}
let selectedFrontSlot = 0;
function readModeLoadout() {
  return mode === "survival"
    ? readFrontSurvivalLoadout(progressStorage)
    : readFrontLoadout(progressStorage);
}
let frontLoadout = readModeLoadout();
let ownedEquipment: string[] = [];
function frontEquipment(targetMode = mode): Weapon[] {
  if (targetMode === "survival")
    return [createFrontSurvivalWeapon("front-lobby", "front-client")];
  const campaign = readFrontCampaign(progressStorage);
  const save = campaign.save;
  if (save && save.inventory.length >= 2) {
    if (
      ownedEquipment.length !== 2 ||
      ownedEquipment.some((id) => !save.inventory.some((w) => w.id === id))
    )
      ownedEquipment = [...soldier(save).equipped];
    if (ownedEquipment.length !== 2)
      ownedEquipment = save.inventory.slice(0, 2).map((w) => w.id);
    return ownedEquipment.map((id) =>
      structuredClone(save.inventory.find((w) => w.id === id)!),
    );
  }
  return frontTemporaryWeapons("front-lobby", "front-client", kinds);
}
function frontWeaponRows() {
  if (mode === "survival") {
    const weapon = stats(frontEquipment()[0]);
    const growth = readFrontSurvivalLoadout(progressStorage);
    return `<div class="front-menu-content"><h2>${esc(weapon.name)}</h2><p>生存戦専用の無属性ライフル。戦闘中のカードで育てます。</p><p>威力 ${weapon.damage} · 装弾 ${weapon.mag} · 装填 ${weapon.reload}秒</p><h2>獲得済みカード ${growth.unlocked.length}種類</h2><p>抽選 ${growth.pool.length}種 · 除外 ${growth.plan.excluded.length}/${growth.exclusions} · 再抽選 ${growth.rerolls}回</p><p>進撃突破で新カード。抽選の調整は基地へ。</p></div>`;
  }
  const save = readFrontCampaign(progressStorage).save;
  if (!save) return gearSupplyRows(kinds);
  const preview = structuredClone(save);
  soldier(preview).equipped = frontEquipment().map((w) => w.id);
  return gearWeaponRows(
    preview.inventory,
    preview,
    false,
    new Set(),
    selectedFrontSlot,
  );
}
function menuDialog(title: string, content: string, back: () => void) {
  cancelOperationCue();
  document.body.classList.add("playtest");
  document.body.dataset.screen = "prep";
  $("ui").innerHTML =
    `<section class="panel menu-screen pt-screen front-menu"><header class="menu-header"><h1>${title}</h1><nav><button id="front-dialog-back">戻る</button></nav></header><div class="front-menu-content">${content}</div></section>`;
  $("front-dialog-back").onclick = back;
  if (title === "更新履歴")
    menuNew($("ui").querySelector(".front-menu-content h2"));
  if (title === "操作と作戦") {
    // Mark the opened guide itself, not the back button.
    menuUnderline($("ui").querySelector(".menu-header h1"));
    menuMotion(
      $("ui").querySelector(".front-menu-content"),
      [
        { opacity: 0.7, transform: "translateY(4px)" },
        { opacity: 1, transform: "translateY(0)" },
      ],
      260,
    );
  }
}
function menuSettings(back: () => void) {
  cancelOperationCue();
  settings.open($("ui"), back, true);
}
function base(back: () => void = home) {
  cancelOperationCue();
  document.body.classList.add("playtest");
  document.body.dataset.screen = "prep";
  openFrontBase($("ui"), progressStorage, back, {
    allUnlocked: mode === "survival",
  });
}
// This loadout is a run-local draft; acknowledge selection without a saved cue.
function animateFrontSelection() {
  menuMotion(
    $("ui").querySelector(`[data-front-slot="${selectedFrontSlot}"]`),
    [{ opacity: 0.65 }, { opacity: 1 }],
    180,
  );
}
function prep(coop = false) {
  cancelOperationCue();
  frontLoadout = readModeLoadout();
  try {
    if (!readFrontCampaign(progressStorage).save)
      initializeProgress("normal", localStorage);
  } catch (error) {
    notice((error as Error).message, 5);
    if (!$("ui").childElementCount) home();
    return;
  }
  document.body.classList.add("playtest");
  screen = "prep";
  document.body.dataset.screen = "prep";
  if (coop && mode === "survival") {
    openFrontBase($("ui"), progressStorage, coop ? returnToLobby : home, {
      allUnlocked: true,
      departure: {
        coop,
        onApply: () => {
          frontLoadout = readModeLoadout();
          if (frontLoadout.error) throw new Error(frontLoadout.error);
          if (coop) {
            if (!network || network.ws?.readyState !== 1 || network.retry)
              throw new Error("部屋へ再接続してから準備完了にしてください。");
            network.upgradePool = frontLoadout.pool;
            network.survivalUpgradePool = [...frontLoadout.pool];
            network.survivalPlan =
              readFrontSurvivalLoadout(progressStorage).plan;
            network.equipment(frontEquipment());
            network.preparation(false);
            returnToLobby();
          } else void solo();
        },
        onSettings: () => menuSettings(() => prep(coop)),
      },
    });
    return;
  }
  weaponPrep(coop);
}
/** Defense/daily retain their existing two-weapon equipment editor. */
function weaponPrep(coop: boolean) {
  $("ui").innerHTML =
    `<section class="panel gear field-panel menu-screen pt-screen front-prep"><header class="menu-header"><h1>出撃準備</h1><nav><button id="front-base">生存カード</button><button id="front-back">${coop ? "部屋を退出" : "タイトルへ"}</button></nav></header><div class="gear-workspace"><aside class="gear-brief"><section class="mission-select"><div class="section-label"><span>01 出撃先</span></div>${
      coop
        ? `<p class="front-room-mode">${modeNames[mode]}<small>参加した部屋の作戦</small></p>`
        : `<select id="front-mode" aria-label="作戦">${Object.entries(modeNames)
            .map(
              ([value, name]) =>
                `<option value="${value}" ${mode === value ? "selected" : ""}>${name}</option>`,
            )
            .join("")}</select>`
    }</section><section class="equipment-select"><div class="section-label"><span>${mode === "survival" ? "02 専用武器" : "02 入替先"}</span><small>${mode === "survival" ? "カードで強化" : "一覧タップで変更"}</small></div><div class="loadout-slots">${frontEquipment()
      .map(
        (weapon, i) =>
          `<button data-front-slot="${i}" ${mode === "survival" ? "disabled" : ""} aria-pressed="${selectedFrontSlot === i}"><span class="slot-number">0${i + 1}</span><span class="slot-info"><small>${mode === "survival" ? "生存戦専用" : `装備${i + 1} ${selectedFrontSlot === i ? "選択中" : ""}`}</small><b>${esc(stats(weapon).name)}</b></span><i>${mode === "survival" ? "固定" : "入替先 ›"}</i></button>`,
      )
      .join(
        "",
      )}</div></section></aside><section class="gear-arsenal">${frontWeaponRows()}</section></div><footer class="gear-footer field-footer"><p class="status">${mode === "survival" ? "専用武器1種類 · カードでビルドを育成" : `装備${selectedFrontSlot + 1}を選択中 · 一覧タップで入替`}<small>${coop ? "準備完了後、部隊長が出撃します" : mode === "survival" ? "生存カードの候補を確認して出撃" : "攻略の所持武器と自分の強化候補を使用"}</small></p><button id="front-launch" class="primary">${coop ? "準備完了" : "ソロ出撃 ↗"}</button></footer></section>`;
  $("ui")
    .querySelectorAll<HTMLButtonElement>("[data-front-slot]")
    .forEach((button) => {
      button.onclick = () => {
        selectedFrontSlot = Number(button.dataset.frontSlot);
        prep(coop);
      };
    });
  $("front-back").onclick = coop ? leaveToHome : home;
  $("front-base").onclick = () => base(() => prep(coop));
  if (!coop) {
    $("front-mode").onchange = () => {
      mode = ($("front-mode") as HTMLSelectElement).value as FrontMode;
      prep();
    };
  }
  // G11: 生存戦の出撃準備を初めて開いた。
  if (mode === "survival") guide("survival");
  menuTerrain(
    $("ui").querySelector(".mission-select"),
    ["survival", "defense", "daily"].indexOf(mode),
  );
  $("ui")
    .querySelectorAll<HTMLElement>("[data-front-weapon-row], [data-row]")
    .forEach((row) => {
      let startX = 0,
        startY = 0,
        moved = false;
      row.onpointerdown = (event) => {
        startX = event.clientX;
        startY = event.clientY;
        moved = false;
      };
      row.onpointermove = (event) => {
        if (Math.hypot(event.clientX - startX, event.clientY - startY) > 8)
          moved = true;
      };
      row.onclick = () => {
        if (moved) return;
        if (row.dataset.row) {
          const previousSlot = ownedEquipment.indexOf(row.dataset.row);
          if (previousSlot >= 0)
            ownedEquipment[previousSlot] = ownedEquipment[selectedFrontSlot];
          ownedEquipment[selectedFrontSlot] = row.dataset.row;
          prep(coop);
          animateFrontSelection();
          return;
        }
        const kind = row.dataset.frontWeaponRow as FrontWeaponKind;
        const previousSlot = kinds.indexOf(kind);
        if (previousSlot >= 0) kinds[previousSlot] = kinds[selectedFrontSlot];
        kinds[selectedFrontSlot] = kind;
        prep(coop);
        animateFrontSelection();
      };
    });
  $("ui")
    .querySelectorAll<HTMLButtonElement>("[data-lock]")
    .forEach((button) => {
      button.disabled = true;
      button.title = "ロックは攻略モードの倉庫で変更";
    });
  $("front-launch").onclick = () => {
    const launchButton = $("front-launch") as HTMLButtonElement;
    if (launchButton.disabled) return;
    launchButton.disabled = true;
    try {
      const saved = readFrontCampaign(progressStorage).save;
      if (
        mode !== "survival" &&
        saved &&
        soldier(saved).equipped.join("|") !== ownedEquipment.join("|")
      ) {
        const next = structuredClone(saved);
        soldier(next).equipped = frontEquipment().map((w) => w.id);
        persistProgress(next, localStorage);
      }
    } catch (error) {
      launchButton.disabled = false;
      notice((error as Error).message, 5);
      return;
    }
    frontLoadout = readModeLoadout();
    if (frontLoadout.error) {
      launchButton.disabled = false;
      notice(frontLoadout.error, 5);
      return;
    }
    if (coop && network) {
      network.upgradePool = frontLoadout.pool;
      network.survivalPlan = readFrontSurvivalLoadout(progressStorage).plan;
      network.equipment(frontEquipment());
      network.preparation(false);
      preparedGeneration = -1;
      screen = "lobby";
      paintLobby();
      void prepareLobby();
    } else void solo();
  };
}
async function solo() {
  frontLoadout = readModeLoadout();
  if (frontLoadout.error) {
    notice(frontLoadout.error, 5);
    return;
  }
  localRun = createFrontRun(
    {
      runId: crypto.randomUUID(),
      seed: crypto.getRandomValues(new Uint32Array(1))[0],
      mode,
      clearedStage: highestClearedStage(
        readFrontCampaign(progressStorage).save,
      ),
      fusion: true,
      ...(mode === "survival" ? { survivalBuildVersion: 1 as const } : {}),
      players: [
        {
          id,
          equipment: frontEquipment(),
          pool: frontLoadout.pool,
          ...(mode === "survival"
            ? { rerolls: readFrontSurvivalLoadout(progressStorage).rerolls }
            : {}),
        },
      ],
    },
    now(),
  );
  setView();
  await loadBattle();
}
/** Leaving the editor does not imply readiness; only its explicit save action does. */
function returnToLobby() {
  if (!network) {
    home();
    return;
  }
  preparedGeneration = -1;
  screen = "lobby";
  paintLobby();
  void prepareLobby();
}
async function loadBattle() {
  resetSortieHudSettle();
  cancelOperationCue();
  if (!world) return;
  const current = ++loadSerial;
  screen = "loading";
  document.body.classList.remove("playtest");
  ready = false;
  clearInput();
  document.body.dataset.screen = "battle";
  $("ui").innerHTML = battleLoadingMarkup();
  void sound.say("loading");
  void sound.prepareControlScene("battle");
  try {
    if (
      network?.assetReady &&
      world.stage === network.stage &&
      world.players.every((p) => view.players.get(p.id)?.userData.trooper)
    ) {
      view.render(world, id, 0, 0, 0, undefined, false);
    } else
      await prepareBattle(
        view,
        world,
        id,
        () => current !== loadSerial,
        (n, status) => {
          if (current !== loadSerial) return;
          updateBattleLoadingStatus(status);
          const el = document.getElementById("pt-load-percent");
          const bar = document.getElementById(
            "pt-progress",
          ) as HTMLProgressElement | null;
          if (el) el.textContent = `${n}%`;
          if (bar) bar.value = n;
        },
      );
    if (current !== loadSerial) return;
    // A portrait launch can finish loading before iOS reports its landscape
    // visual viewport. Keep the local simulation gated until the targets fit.
    while (current === loadSerial) {
      // Wait two frames to catch a late viewport update before validating.
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      );
      if (current !== loadSerial) return;
      if (
        !matchMedia("(orientation: portrait)").matches &&
        controlsInsideViewport(settings.layout)
      ) break;
      const detail = document.getElementById("pt-load-detail");
      if (detail) detail.textContent = "横向きに戻して操作を確認中";
      await new Promise<void>((resolve) => setTimeout(resolve, 150));
    }
    if (current !== loadSerial) return;
    ready = true;
    screen = "battle";
    // 初回3択を読み終えてから中央の出撃演出を出す。
    pendingSortieRun = world.run;
    overlayKey = "";
    paintOverlay();
  } catch (error) {
    if (current !== loadSerial) return;
    $("ui").innerHTML =
      `<section class="pause-card field-panel rebuild-panel"><h1>読み込みを完了できませんでした</h1><p>${esc((error as Error).message)}</p><button id="front-back">戻る</button></section>`;
    $("front-back").onclick = leave;
  }
}
function endpoint() {
  return (
    import.meta.env.VITE_SERVER_URL ??
    (import.meta.env.PROD ? `${location.origin}/api` : "http://127.0.0.1:8787")
  );
}
let turnstileToken = "";
async function mountHumanCheck() {
  const holder = document.getElementById("turnstile-room-create");
  if (!holder) return;
  turnstileToken = "";
  if (
    ["localhost", "127.0.0.1"].includes(
      new URL(($("endpoint") as HTMLInputElement).value).hostname,
    )
  ) {
    holder.textContent = "ローカルでは作成キーを使用します。";
    return;
  }
  try {
    const res = await fetch(endpoint() + "/turnstile-config", {
        signal: AbortSignal.timeout(7000),
      }),
      data = await res.json();
    if (!res.ok || typeof data.siteKey !== "string") throw Error();
    const api = () =>
      (
        window as unknown as {
          turnstile?: {
            render: (el: HTMLElement, options: Record<string, unknown>) => void;
          };
        }
      ).turnstile;
    if (!api())
      await new Promise<void>((resolve, reject) => {
        const script = document.createElement("script");
        script.src =
          "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
        script.onload = () => resolve();
        script.onerror = () => reject(Error());
        document.head.append(script);
      });
    if (!holder.isConnected) return;
    api()!.render(holder, {
      sitekey: data.siteKey,
      theme: "dark",
      action: "create-room",
      callback: (token: string) => {
        turnstileToken = token;
      },
      "expired-callback": () => {
        turnstileToken = "";
      },
      "error-callback": () => {
        turnstileToken = "";
      },
    });
  } catch {
    if (holder.isConnected)
      holder.textContent =
        "人間確認を読み込めません。部屋への参加は利用できます。";
  }
}
function rooms() {
  cancelOperationCue();
  document.body.dataset.screen = "rooms";
  document.body.classList.remove("playtest");
  screen = "rooms";
  // 生存の募集入口。進撃は共通タイトルの別導線を維持する。
  mode = "survival";
  $("ui").innerHTML = roomBrowserMarkup(endpoint(), status).replace(
    "CO-OP / SQUAD",
    "生存 · 1〜4人",
  );
  $("home").onclick = home;
  const current = $("ui").firstElementChild as HTMLElement;
  bindRoomBrowser(
    current,
    async (code) => {
      connectRoom(code, ($("endpoint") as HTMLInputElement).value);
    },
    "front-v1",
  );
  $("launch").onclick = async () => {
    const button = $("launch") as HTMLButtonElement;
    setRoomBrowserBusy(current, true);
    try {
      const target = new URL(($("endpoint") as HTMLInputElement).value);
      if (
        !["http:", "https:"].includes(target.protocol) ||
        target.username ||
        target.password
      )
        throw Error("接続先を確認してください");
      const net = new FrontNetwork(
        target.href.replace(/\/$/, ""),
        networkDiagnosticsEnabled(),
      );
      try {
        const code = await net.create(
          turnstileToken,
          ($("creation-key") as HTMLInputElement).value,
          {
            name: ($("room-name") as HTMLInputElement).value,
            listed:
              ($("room-visibility") as HTMLSelectElement).value === "public",
            ruleset: "front-v1",
            mode,
          },
        );
        if (current.isConnected) connectRoom(code, net.endpoint);
      } finally {
        net.close();
        turnstileToken = "";
      }
    } catch (error) {
      notice((error as Error).message, 5);
      if (button.isConnected) {
        setRoomBrowserBusy(current, false);
        void mountHumanCheck();
      }
    }
  };
  void mountHumanCheck();
  const session = loadFrontNetworkSession();
  if (session) {
    const button = document.createElement("button");
    button.textContent = "切断した部隊へ復帰";
    button.onclick = () =>
      connectRoom(session.code, session.endpoint, session.token);
    current.querySelector("header")!.append(button);
  }
}
function connectRoom(code: string, target: string, token = "") {
  connectionFatal = "";
  network?.close();
  view.enemyMotion.reset();
  network = new FrontNetwork(target, networkDiagnosticsEnabled());
  localRun = null;
  world = null;
  info = null;
  preparedGeneration = -1;
  screen = "lobby";
  ready = false;
  const net = network;
  let inputReady = false;
  net.setInputSource(() => {
    const input =
      network === net &&
      inputReady &&
      controls.enabled &&
      canOperateBattle() &&
      document.hasFocus()
        ? controls.read()
        : undefined;
    if (input) localMotion.sample(input);
    return input;
  });
  net.clearedStage = highestClearedStage(
    readFrontCampaign(progressStorage).save,
  );
  net.preparing = true;
  // 参加先の作戦はwelcomeで確定する。生存戦はその時点で専用武器に置き換える。
  net.equip = frontEquipment("defense");
  const survivalLoadout = readFrontSurvivalLoadout(progressStorage);
  net.survivalUpgradePool = survivalLoadout.pool;
  net.survivalPlan = survivalLoadout.plan;
  frontLoadout = readModeLoadout();
  net.upgradePool = frontLoadout.pool;
  net.onStatus = (message, fatal) => {
    status = message;
    if (fatal || net.retry > 0) {
      inputReady = false;
      clearInput();
    }
    if (fatal && info?.phase !== "victory" && info?.phase !== "defeat") {
      connectionFatal = message;
      clearInput();
    }
    notice(message, 5);
    if (screen === "lobby") paintLobby();
  };
  net.ready = () => {
    // A reconnect gets a welcome before its first state. Don't replace the
    // active scene with a lobby preview while waiting for that state.
    const returning = screen === "battle" && ready && id === net.id;
    id = net.id;
    mode = net.mode;
    // Welcome/reconnect must not replace an open deck draft or force prep on entry.
    if (screen !== "prep" && !returning) returnToLobby();
  };
  net.onLobby = () => {
    view.enemyMotion.reset();
    if (screen === "prep") return;
    screen = "lobby";
    paintLobby();
    void prepareLobby();
  };
  net.onChat = renderFrontLobbyChat;
  net.onWorld = (snapshot, first) => {
    if (!net.frontView || snapshot.front?.version !== "front-v1") {
      notice("改装版の戦場を確認できません");
      return;
    }
    const phase = info?.phase;
    const tradeoffPending = info?.tradeoffPending;
    const evolvedCount = info?.evolved.length ?? 0;
    const previousLevels = info?.levels;
    const previousWorld = world;
    world = snapshot;
    info = net.frontView;
    if (first || (info.phase !== "combat" && info.phase !== "boss"))
      view.enemyMotion.reset();
    if (info.phase === "combat" || info.phase === "boss")
      view.enemyMotion.receive(snapshot, performance.now());
    inputReady = true;
    observeFusions();
    const newFusions = FRONT_FUSION_IDS.filter(
      (f) => info!.levels[f] > 0 && !previousLevels?.[f],
    );
    if (info.growthVersion === 3 && newFusions.length)
      notice(
        `融合 · ${newFusions.map((f) => FRONT_UPGRADE_CATALOG[f].name).join("・")}`,
        2,
      );
    else if (info.growthVersion !== 3 && info.evolved.length > evolvedCount)
      notice(
        `${info?.growthVersion === 3 ? "融合進化" : "自動進化"} · ${info.evolved.map((f) => FRONT_EVOLUTIONS[f].name).join("・")}`,
        4,
      );
    if (
      phase !== info.phase ||
      tradeoffPending !== info.tradeoffPending ||
      info.phase === "selection" ||
      now() < info.resumeUntil
    )
      clearInput();
    localMotion.receive(snapshot, id, performance.now());
    if (first) {
      // The first snapshot of a reconnected socket can still be the same run.
      // Establish a new audio baseline before consuming its retained events.
      sound.update(null, id, 0, false);
      if (
        screen !== "battle" ||
        !ready ||
        !view.resumeBattle(previousWorld, snapshot, id)
      ) {
        void loadBattle();
        return;
      }
      clearInput();
      lastRenderKey = "";
    }
    if (screen !== "loading") {
      screen = "battle";
      paintOverlay();
    }
  };
  net.connect(code, token);
  paintLobby();
}
function renderFrontLobbyChat() {
  const log = document.getElementById("chat-log");
  if (!log || !network) return;
  const atBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 36;
  const ids = new Set(
    [...log.children].map((row) => (row as HTMLElement).dataset.id),
  );
  for (const message of network.messages) {
    if (ids.has(message.id)) continue;
    const row = document.createElement("li");
    row.dataset.id = message.id;
    const name = document.createElement("b");
    name.textContent = message.name;
    const text = document.createElement("span");
    text.textContent = message.text;
    row.append(name, text);
    log.append(row);
  }
  while (log.children.length > 50) log.firstElementChild?.remove();
  if (atBottom) log.scrollTop = log.scrollHeight;
}
function paintLobby() {
  if (!network || screen !== "lobby") return;
  const net = network;
  const access = roomAccessInfo(net.roomListed);
  const previousInput = document.getElementById(
    "chat-input",
  ) as HTMLInputElement | null;
  const draft = previousInput?.value ?? "";
  const focused = document.activeElement === previousInput;
  const selection = previousInput?.selectionStart ?? draft.length;
  const members = net.members;
  const present = members.filter((m) => m.connected);
  const host = present[0]?.id;
  const online = net.ws?.readyState === 1 && !net.retry;
  const canStart =
    online &&
    host === net.id &&
    present.length > 0 &&
    present.every((m) => m.ready);
  const lobbyStatus = !online
    ? status
    : net.preparing
      ? net.mode === "survival"
        ? "カードデッキを確認して準備完了にしてください"
        : "装備を確認して準備完了にしてください"
      : canStart
        ? "全員の準備が整いました"
        : !net.assetReady && status.startsWith("戦場を準備中")
          ? status
          : host === net.id
            ? "隊員の準備完了を待っています"
            : "ホストの出撃を待っています";
  document.body.classList.remove("playtest");
  document.body.dataset.screen = "lobby";
  // G16: 協力ロビーに初めて入った。自分の準備完了で既読。
  guide("lobby");
  if (!net.preparing && members.find((m) => m.id === net.id)?.ready)
    completeFirstGuide("lobby");
  $("ui").innerHTML =
    `<section class="panel lobby field-panel front-lobby front-unified-lobby"><header class="lobby-header field-header"><div><div class="eyebrow">CO-OP / SQUAD</div><h1>協力ロビー <span class="room-access-label" data-access="${access.state}">${access.label}</span></h1><div class="lobby-room"><small class="lobby-room-name">${esc(net.roomName)}</small><span class="lobby-room-id">部屋ID <code id="front-room-password">${esc(net.roomId || "接続中")}</code><button id="front-copy-password" aria-label="部屋IDをコピー" title="部屋IDをコピー" ${net.roomId ? "" : "disabled"}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V4H4v12h4"/></svg></button></span></div></div><div class="lobby-share"><button id="front-copy" ${net.roomId ? "" : "disabled"}>招待リンクを共有</button></div><span>${present.length} / 4 人</span><button id="front-leave">退出</button></header><div class="lobby-workspace"><section class="lobby-mission field-detail" aria-label="出撃情報"><div class="eyebrow">SURVIVAL</div><h2>${esc(modeNames[net.mode])}</h2><p>${net.mode === "survival" ? "出撃から60分で帰還・保存猶予2分。" : "協力して作戦に挑みます。"}</p><p class="front-room-access fine">${esc(access.detail)}${net.roomListed === true ? " 直接招待する場合は部屋IDまたはリンクを共有できます。" : ""}</p><div class="lobby-actions"><p class="status" role="status">${esc(lobbyStatus)}</p><button id="front-edit-loadout" ${online ? "" : "disabled"}>${net.mode === "survival" ? "カードデッキ編成" : "出撃準備・装備変更"}</button><button class="primary" id="front-start" ${canStart ? "" : "disabled"}>全員で出撃 ↗</button></div></section><section class="lobby-squad" aria-label="参加メンバー"><div class="squad-heading"><h2>参加メンバー</h2><small>装備 / 状況</small></div><div class="squad-cards">${Array.from(
      { length: 4 },
      (_, i) => {
        const m = members[i];
        if (!m)
          return `<article class="squad-member field-detail empty"><span class="member-number">0${i + 1}</span><div><b>参加待ち</b><small>${net.roomListed === true ? "部屋一覧から参加できます" : "招待リンクから参加できます"}</small></div></article>`;
        return `<article data-fx-member="${esc(m.id)}" class="squad-member field-detail ${m.id === net.id ? "self" : ""}"><div class="member-heading"><b><span class="member-number">0${i + 1}</span> ${esc(m.name || `隊員 ${i + 1}`)}${m.id === net.id ? "（あなた）" : ""}</b><span class="member-status ${m.connected && m.ready ? "is-ready" : "is-preparing"}">${!m.connected ? "切断中" : m.ready ? "準備完了" : "準備中…"}</span></div><div class="member-weapons">${[
          ...(net.mode === "survival" ? [0] : [0, 1]),
        ]
          .map((slot) => {
            const w = m.weapons?.[slot];
            return `<span><small>${slot + 1}</small> ${w ? `${net.mode === "survival" ? "専用" : weaponGrade(w)} · ${esc(stats(w).name)}` : "装備を確認中"}</span>`;
          })
          .join("")}</div></article>`;
      },
    ).join(
      "",
    )}</div></section><section class="lobby-chat" aria-label="部隊チャット"><h2>チャット</h2><ol id="chat-log" role="log" aria-live="polite" aria-relevant="additions"></ol><form id="chat-form"><label class="sr-only" for="chat-input">メッセージ</label><input id="chat-input" maxlength="400" autocomplete="off" placeholder="メッセージを入力…" ${online ? "" : "disabled"}><button type="submit" ${online ? "" : "disabled"}>送信</button><p id="chat-status" role="status"></p></form></section></div></section>`;
  const chatInput = $("chat-input") as HTMLInputElement;
  chatInput.value = draft;
  if (focused) {
    chatInput.focus();
    chatInput.setSelectionRange(selection, selection);
  }
  $("chat-form").onsubmit = (event) => {
    event.preventDefault();
    if (!chatInput.value.trim()) return;
    if (Array.from(chatInput.value.trim()).length > 200) {
      $("chat-status").textContent = "200文字以内で入力してください。";
      return;
    }
    if (net.sendChat(chatInput.value)) {
      chatInput.value = "";
      $("chat-status").textContent = "";
    } else
      $("chat-status").textContent =
        "少し待ってから送信してください。接続中のロビーで送信できます。";
  };
  renderFrontLobbyChat();
  squadEffects(net, net.members, [
    ...$("ui").querySelectorAll("[data-fx-member]"),
  ]);
  $("front-leave").onclick = leave;
  $("front-edit-loadout").onclick = () => {
    net.preparation(true);
    prep(true);
  };
  $("front-start").onclick = () => net.send({ type: "start" });
  $("front-copy").onclick = () => {
    const url = frontRoomInvite(location.href, net.roomId);
    if (!url) return;
    void navigator.clipboard.writeText(url).then(
      () => notice("招待リンクをコピーしました"),
      () => notice("コピーできません。画面の部屋IDを共有してください。", 8),
    );
  };
  $("front-copy-password").onclick = () => {
    if (!net.roomId) return;
    void navigator.clipboard.writeText(net.roomId).then(
      () => notice("部屋IDをコピーしました"),
      () =>
        notice("コピーできません。画面の部屋IDを選択して共有してください。", 8),
    );
  };
}
async function prepareLobby() {
  const net = network;
  if (
    !net ||
    net.preparing ||
    net.assetReady ||
    preparedGeneration === net.preparationGeneration
  )
    return;
  const generation = net.preparationGeneration;
  const members = net.members.filter((member) => member.connected);
  if (
    !members.length ||
    members.some(
      (member) => member.weapons?.length !== (net.mode === "survival" ? 1 : 2),
    )
  )
    return;
  preparedGeneration = generation;
  const previousPreparation = lobbyPreparation;
  let finished!: () => void;
  lobbyPreparation = new Promise<void>((resolve) => {
    finished = resolve;
  });
  const preview = createFrontRun(
    {
      runId: "front-preview",
      fusion: true,
      seed: 1,
      mode: net.mode,
      ...(net.mode === "survival" ? { survivalBuildVersion: 1 as const } : {}),
      players: members.map((member) => ({
        id: member.id,
        equipment: member.weapons!,
      })),
    },
    now(),
  );
  preview.world.stage = net.stage;
  try {
    await previousPreparation;
    if (
      network !== net ||
      screen !== "lobby" ||
      net.preparationGeneration !== generation
    )
      return;
    await prepareBattle(
      view,
      preview.world,
      net.id,
      () =>
        network !== net ||
        screen !== "lobby" ||
        net.preparationGeneration !== generation,
      (percentage, detail) => {
        if (
          network !== net ||
          screen !== "lobby" ||
          net.preparationGeneration !== generation
        )
          return;
        status = `戦場を準備中 ${percentage}% · ${detail.stage} · 経過 ${detail.elapsedSeconds}秒`;
        paintLobby();
      },
    );
    if (
      network === net &&
      screen === "lobby" &&
      net.preparationGeneration === generation
    ) {
      net.setAssetReady(true, generation);
      paintLobby();
    }
  } catch (error) {
    if (
      network === net &&
      screen === "lobby" &&
      net.preparationGeneration === generation
    ) {
      preparedGeneration = -1;
      status = `${status} · ${(error as Error).message}`;
      paintLobby();
    }
  } finally {
    finished();
  }
}
function request(offer: NonNullable<FrontRunView["offer"]>) {
  return {
    runId: world!.run,
    offerId: offer.id,
    revision: offer.revision,
    requestId: `${world!.run}:${id}:${++requestSerial}`,
  };
}
function choose(cardId: FrontUpgradeId) {
  completeFirstGuide("card");
  if (
    !info?.offer ||
    frontLevelUpActive(info, now()) ||
    choiceFeedbackUntil ||
    performance.now() < actionLockUntil
  )
    return;
  if (!localRun && (!network || network.closed || network.ws?.readyState !== 1))
    return;
  const offer = info.offer,
    req = { ...request(offer), cardId };
  clearInput();
  const before = info.evolved.length;
  if (localRun) {
    if (!chooseFrontUpgrade(localRun, id, req, now())) return;
    setView();
    if (info!.growthVersion === 3 && isFrontFusion(cardId))
      notice(`融合 · ${FRONT_UPGRADE_CATALOG[cardId].name}`, 2);
    else if (info!.evolved.length > before)
      notice(
        `${info?.growthVersion === 3 ? "融合進化" : "自動進化"} · ${info!.evolved.map((f) => FRONT_EVOLUTIONS[f].name).join("・")}`,
        4,
      );
  } else network?.send({ type: "frontChoose", request: req });
  sound.unlock();
  sound.play("menu");
  choiceFeedbackUntil =
    performance.now() + FRONT_RUN_CONFIG.resumeSeconds * 1000;
  actionLockUntil = choiceFeedbackUntil;
  const selection = $("ui").querySelector<HTMLElement>(".rebuild-selection");
  if (selection) {
    selection.style.setProperty(
      "--choice-feedback-ms",
      `${FRONT_RUN_CONFIG.resumeSeconds * 1000}ms`,
    );
    selection.classList.add("is-choosing");
    selection
      .querySelectorAll<HTMLButtonElement>("button")
      .forEach((button) => {
        button.disabled = true;
        if (button.dataset.card)
          button.classList.add(
            button.dataset.card === cardId ? "is-picked" : "is-dismissed",
          );
      });
  }
  paintOverlay();
}
function pause() {
  if (screen !== "battle" || !ready) return;
  cancelOperationCue();
  choiceFeedbackUntil = 0;
  clearInput();
  pauseRebuildUi(
    gate,
    network
      ? "自分の操作を停止中。部隊の戦闘は続きます。"
      : "戦闘を一時停止しています。",
  );
  paintOverlay();
  // R7 C: 一時停止の開きは、パネルだけのせり上がり（画面全体は動かさない）。
  menuRise(document.querySelector<HTMLElement>("#ui .front-pause"));
}
let lastViewport = {
  width: window.visualViewport?.width ?? innerWidth,
  height: window.visualViewport?.height ?? innerHeight,
};
function protectViewportChange(event?: Event) {
  const width = window.visualViewport?.width ?? innerWidth;
  const height = window.visualViewport?.height ?? innerHeight;
  const major = event?.type === "orientationchange" ||
    Math.abs(width - lastViewport.width) >= 12 ||
    Math.abs(height - lastViewport.height) >= 12;
  lastViewport = { width, height };
  clearInput();
  if (major && screen === "battle" && ready && !gate.paused) pause();
  placeControls(settings.layout);
}
let triageRun = "",
  triageState = new TriageState();
let releaseResultWeaponActions = () => {};
function paintOverlay() {
  if (screen !== "battle" || !ready || !info || !world) return;
  if (settings.opened) return;
  if (
    choiceFeedbackUntil &&
    !gate.paused &&
    !connectionFatal &&
    info.phase !== "victory" &&
    info.phase !== "defeat"
  )
    return;
  const offer = info.offer,
    levelUp = frontLevelUpActive(info, now()),
    treasureRevealed = !!info.treasure && now() >= info.treasure.endsAt - 1.95,
    key = [
      connectionFatal,
      world.run,
      gate.paused,
      info.phase,
      offer?.id,
      info.tradeoffOffer?.id,
      info.tradeoffPending,
      info.picks,
      info.rerollsRemaining,
      info.resumeUntil > now(),
      levelUp,
      info.treasure?.id,
      info.treasureBranch,
      treasureRevealed,
      rewardText,
    ].join(":");
  if (key === overlayKey) return;
  releaseResultWeaponActions();
  overlayKey = key;
  const ui = $("ui");
  if (info.phase === "selection" || info.phase === "treasure")
    cancelOperationCue();
  ui.dataset.phase = info.phase;
  $("pause").hidden =
    gate.paused || info.phase === "victory" || info.phase === "defeat";
  if (connectionFatal) {
    ui.innerHTML = `<section class="pause-card field-panel rebuild-panel"><h1>接続を終了しました</h1><p>${esc(connectionFatal)}</p><button id="front-leave" class="primary">タイトルへ</button></section>`;
    $("front-leave").onclick = leave;
  } else if (
    gate.paused &&
    info.phase !== "victory" &&
    info.phase !== "defeat"
  ) {
    ui.innerHTML = `<section class="pause-card field-panel rebuild-panel front-pause"><header><h1>${network ? "操作を停止中" : "一時停止"}</h1><button id="front-resume" class="primary">再開</button></header>${network || info.returnAt != null ? `<p class="front-pause-note">${gate.pauseReason}${info.returnAt !== null && info.returnAt !== undefined ? ` · 帰還まで ${formatRebuildTime(Math.max(0, info.returnAt - now()))}` : ""}</p>` : ""}${frontUpgradeDetails(info, import.meta.env.BASE_URL, discoveredFusions)}<div class="pause-actions"><button id="front-settings">設定・操作</button>${network ? '<button id="front-diagnostics">通信診断を保存</button>' : ""}<button id="front-leave">タイトルへ</button></div></section>`;
    document
      .getElementById("front-diagnostics")
      ?.addEventListener("click", () => {
        downloadNetworkDiagnostics(network?.diagnostics.details());
      });
    $("front-settings").onclick = () =>
      settings.open(ui, () => {
        overlayKey = "";
        clearInput();
        paintOverlay();
      });
    $("front-resume").onclick = () => {
      if (matchMedia("(orientation: portrait)").matches ||
          !controlsInsideViewport(settings.layout)) return;
      clearInput();
      resumeRebuildUi(gate, false);
      paintOverlay();
    };
    const exitDialog = document.createElement("dialog");
    exitDialog.className = "front-owned-dialog front-leave-dialog";
    exitDialog.setAttribute("aria-labelledby", "front-leave-title");
    exitDialog.innerHTML = `<h2 id="front-leave-title">途中退出しますか？</h2><p>${network ? "部隊から退出します。" : "この出撃を終了します。"}途中退出では今回の武器・コインを受け取れません。作戦中の強化も失われます。${!network && info.mode === "survival" ? "ソロは60秒後の「帰還して戦果を保存」で受け取れます。" : "切断中も作戦は継続し、結果確定後は2分以内に再接続して保存できます。"}</p><div class="confirm-actions"><button id="front-leave-cancel" autofocus>キャンセル</button><button id="front-leave-confirm" class="primary">戦果なしで退出</button></div>`;
    ui.append(exitDialog);
    exitDialog.addEventListener("keydown", (event) => event.stopPropagation());
    $("front-leave").onclick = () => exitDialog.showModal();
    $("front-leave-cancel").onclick = () => exitDialog.close();
    $("front-leave-confirm").onclick = () => {
      exitDialog.close();
      void sound.say("retire-ack");
      leave();
    };
    if (localRun?.fusion && localRun.mode === "survival" && world.time >= 60) {
      const back = document.createElement("button");
      back.textContent = "帰還して戦果を保存";
      back.onclick = () => {
        if (localRun && returnFrontRun(localRun)) {
          retiredRun = localRun.world.run;
          resumeRebuildUi(gate, false);
          setView();
          overlayKey = "";
        }
      };
      ui.querySelector("header")?.append(back);
    }
  } else if (info.phase === "treasure") {
    ui.innerHTML = frontTreasureMarkup(
      info,
      import.meta.env.BASE_URL,
      treasureRevealed,
    );
    if (info.treasureBranch === "pending" && info.treasure) {
      const treasureId = info.treasure.id;
      const runId = world.run;
      const chooseBranch = (branch: "random" | "tradeoff") => {
        const request = { runId, treasureId, branch };
        clearInput();
        if (localRun && chooseFrontTreasureBranch(localRun, id, request)) {
          setView();
          paintOverlay();
        } else network?.chooseTreasureBranch(request);
      };
      // 引けなかった側のボタンは描画されないため、存在する場合だけ配線する。
      const randomButton = document.getElementById("front-treasure-random");
      if (randomButton) randomButton.onclick = () => chooseBranch("random");
      const tradeoffButton = document.getElementById("front-treasure-tradeoff");
      if (tradeoffButton)
        tradeoffButton.onclick = () => chooseBranch("tradeoff");
    }
    const chest = `${world.run}:treasure:${info.treasure?.id}`;
    if (treasureRevealed) sound.announce("boss-reward", `${chest}:reward`);
    else sound.announce("treasure", chest);
  } else if (info.tradeoffOffer) {
    const offer = info.tradeoffOffer;
    const runId = world.run;
    ui.innerHTML = frontTradeoffMarkup(offer, import.meta.env.BASE_URL);
    const decide = (accept: boolean) => {
      const request = { runId, offerId: offer.id, accept };
      clearInput();
      if (localRun && chooseFrontTradeoff(localRun, id, request)) {
        setView();
        paintOverlay();
      } else network?.decideTradeoff(request);
    };
    $("front-tradeoff-accept").onclick = () => decide(true);
    $("front-tradeoff-decline").onclick = () => decide(false);
  } else if (info.tradeoffPending) {
    ui.innerHTML =
      '<section class="pause-card field-panel rebuild-panel" role="status">部隊が代償カードを選択中</section>';
  } else if (levelUp) {
    ui.innerHTML = frontLevelUpMarkup(settings.snapshot().levelUpEffect);
    sound.announce("levelup", `${world.run}:levelup:${info.picks}`);
  } else if (info.phase === "selection" && offer) {
    // G12: 初めてのカード3択。G13: 融合が初めて候補に出た。
    if (
      !guide("card") &&
      info.growthVersion === 3 &&
      offer.cardIds.some((card) => isFrontFusion(card))
    )
      guide("fusion");
    ui.innerHTML = `<section class="pause-card field-panel rebuild-panel rebuild-selection"><header><button id="front-choice-owned" aria-haspopup="dialog">現在の強化 ${info.growthVersion === 3 ? `${frontOwnedTypes(info)}/6枠` : `${info.picks}/${info.maxPicks}`}</button><h1 class="front-choice-title">強化を選べ</h1><div class="rebuild-selection-actions">${info.selectionDeadline !== null ? '<span id="front-countdown"></span>' : ""}${offer.kind === "additional" ? `<button id="rebuild-reroll" ${info.canReroll ? "" : "disabled"}>再抽選 残り${info.rerollsRemaining}</button>` : ""}</div></header><div class="rebuild-cards">${offer.cardIds
      .map((card) =>
        frontUpgradeCardMarkup(info!, card, import.meta.env.BASE_URL),
      )
      .join(
        "",
      )}</div><dialog id="front-owned-dialog" class="front-owned-dialog" aria-label="現在の強化"><header><button id="front-owned-close">3択へ戻る</button></header>${frontUpgradeDetails(info, import.meta.env.BASE_URL, discoveredFusions)}${info.selectionDeadline !== null ? '<p class="front-owned-deadline">部隊の選択時間は進みます。</p>' : ""}</dialog></section>`;
    const ownedDialog = $("front-owned-dialog") as HTMLDialogElement;
    $("front-choice-owned").onclick = () => ownedDialog.showModal();
    $("front-owned-close").onclick = () => ownedDialog.close();
    ownedDialog.addEventListener("keydown", (event) => event.stopPropagation());
    ui.querySelectorAll<HTMLButtonElement>("[data-card]").forEach(
      (button) =>
        (button.onclick = () => choose(button.dataset.card as FrontUpgradeId)),
    );
    const reroll = document.getElementById("rebuild-reroll");
    if (reroll)
      reroll.onclick = () => {
        if (performance.now() < actionLockUntil) return;
        const req = request(offer);
        if (localRun) {
          rerollFrontRunOffer(localRun, id, req, now());
          setView();
        } else network?.send({ type: "frontReroll", request: req });
        actionLockUntil = performance.now() + 300;
        paintOverlay();
      };
  } else if (info.phase === "selection") {
    ui.innerHTML =
      '<div class="rebuild-resume-cue" role="status">部隊の選択を待っています<span id="front-countdown"></span></div>';
  } else if (info.phase === "victory" || info.phase === "defeat") {
    const survivalResult = info.mode === "survival" && info.growthVersion === 3;
    const resultData = survivalResult
      ? frontResultRewards(
          world,
          info,
          id,
          rewardStatus,
          readFrontCampaign(progressStorage).save,
        )
      : null;
    const rewards = resultData
      ? frontResultRewardsMarkup(resultData)
      : `<p>${esc(rewardText)}</p>`;
    const retryButton = rewardError
      ? '<button id="front-retry-save">保存を再試行</button>'
      : "";
    ui.innerHTML = `<section class="pause-card field-panel rebuild-panel front-result-panel"><header><h1>${frontResultTitle(info.mode, info.phase)}</h1>${survivalResult ? retryButton : ""}<button id="front-leave" class="primary">タイトルへ</button></header><p>${esc(world.reason)}</p><div class="rebuild-result"><b>${formatRebuildTime(world.time)}</b><b>取得 ${info.picks}${info.growthVersion === 3 ? "回" : `/${info.maxPicks}`}</b><b>1回の攻撃で最大 ${info.maxChain}体を連鎖撃破</b></div><p>${(info.growthVersion === 3 ? FRONT_FUSION_IDS.filter((f) => info!.levels[f] > 0).map((f) => FRONT_UPGRADE_CATALOG[f].name) : info.evolved.map((f) => FRONT_EVOLUTIONS[f].name)).join("・") || (info.growthVersion === 3 ? "融合なし" : "未進化")}</p>${rewards}${survivalResult ? (rewardError ? `<p role="alert">${esc(rewardText)}</p>` : "") : retryButton}</section>`;
    $("front-leave").onclick = leave;
    guardMenuExit($("front-leave").closest("section")!, (proceed) => {
      if (rewardError) {
        $("front-retry-save").focus();
        return;
      }
      leaveForMenu(() => {
        screen = "home";
        proceed();
      });
    });
    const panel = ui.querySelector<HTMLElement>("[data-front-triage]");
    if (panel && resultData?.save) {
      if (triageRun !== world.run) {
        triageRun = world.run;
        triageState = new TriageState();
      }
      const redraw = (next: NonNullable<ReturnType<typeof loadProgress>>) => {
        queueMicrotask(() => {
          if (panel.isConnected) {
            overlayKey = "";
            paintOverlay();
          }
        });
        return next;
      };
      releaseResultWeaponActions = mountTriage(
        panel,
        resultData.weapons.map((row) => row.weapon),
        resultData.save,
        {
          lock: (key, expected) =>
            redraw(setResultWeaponLock(progressStorage, key, expected)),
          dismantle: (save, ids) => {
            const next = dismantle(save, ids);
            persistProgress(next, progressStorage);
            return redraw(next);
          },
        },
        triageState,
      );
    } else if (survivalResult)
      releaseResultWeaponActions = bindResultWeaponActions(
        ui,
        (world.rewards[id] ?? []) as NewWeapon[],
        progressStorage,
        () => {
          overlayKey = "";
          paintOverlay();
        },
      );
    document
      .getElementById("front-retry-save")
      ?.addEventListener("click", () => {
        awardedRun = "";
        overlayKey = "";
      });
  } else {
    ui.replaceChildren();
    if (pendingSortieRun === world.run) {
      pendingSortieRun = "";
      showOperationCue(mode === "survival" ? "srv-sortie" : "adv-sortie", {
        key: `${world.run}:sortie`,
      });
      sound.announce(
        mode === "survival"
          ? "srv-sortie"
          : mode === "defense"
            ? "def-sortie"
            : "adv-sortie",
        `${world.run}:sortie`,
      );
      // G2（協力の最初の戦闘）と G14（防衛戦の最初の出撃）。
      if (network) guide("battle-multi");
      else if (mode === "defense") guide("defense");
    }
  }
}
const marks = new T.InstancedMesh(
  new T.TorusGeometry(0.62, 0.1, 4, 12),
  new T.MeshBasicMaterial({ color: 0xffcb69 }),
  FRONT_RUN_CONFIG.enemyCap + 1,
);
const orbs = new T.InstancedMesh(
  new T.OctahedronGeometry(0.3),
  new T.MeshBasicMaterial({ color: 0x98ebc8 }),
  160,
);
const mineVisuals = new FrontMineVisuals(view.scene);
const chestVisuals = new FrontChestVisuals(view.scene);
const marker = new T.Object3D();
const warnings = new T.InstancedMesh(
  new T.TorusGeometry(1, 0.05, 4, 32),
  new T.MeshBasicMaterial({
    color: 0xffcb69,
    transparent: true,
    opacity: 0.75,
  }),
  32,
);
warnings.frustumCulled = false;
marks.count = orbs.count = warnings.count = 0;
marks.frustumCulled = orbs.frustumCulled = false;
view.scene.add(marks, orbs, warnings);
/** 生存側の時間・局面のアナウンス（HUD の表示条件と同じ閾値。key で1回だけ）。 */
function frontVoice(view: FrontRunView) {
  if (!world) return;
  const run = world.run;
  if (view.phase === "boss")
    sound.announce("final-large", `${run}:final-large`);
  if (
    !(view.growthVersion === 3 && view.mode === "survival") &&
    world.time >= 480 &&
    world.time < 540
  )
    sound.announce("time-warning", `${run}:time-warning`);
  if (view.returnAt != null && view.returnAt - now() <= 300)
    sound.announce("return-soon", `${run}:return-soon`);
}
function paintBattle() {
  if (!world || !info) return;
  const p = world.players.find((p) => p.id === id);
  if (!p) return;
  const hud = hudMarkup(
    world,
    id,
    status,
    info.maxHp,
    undefined,
    {
      mission: modeNames[info.mode],
      englishMission: info.mode === "survival" ? "SURVIVAL" : "MISSION",
      time: formatRebuildTime(world.time),
      expRatio: info.nextXpThreshold === null ? 1 : info.xp / info.nextXpThreshold,
      detail: `経験値 ${info.xp}${info.nextXpThreshold === null ? "" : `/${info.nextXpThreshold}`}${world.defense ? ` · 拠点 ${Math.max(0, Math.ceil(world.defense.armory.hp))}` : ""}${info.returnAt != null && info.returnAt - now() <= 300 ? ` · 帰還まで ${formatRebuildTime(Math.max(0, info.returnAt - now()))}` : ""}${!(info.growthVersion === 3 && info.mode === "survival") && world.time >= 480 ? ` · 残り ${Math.max(0, Math.ceil(540 - world.time))}秒` : ""}`,
      weapon: `強化 ${info.growthVersion === 3 ? `${frontOwnedTypes(info)}/6枠` : `${info.picks}/${info.maxPicks}`}${info.growthVersion !== 3 && info.evolved.length ? ` · ${info.evolved.map((f) => FRONT_EVOLUTIONS[f].name).join("・")}` : ""}`,
      help: `WASD 移動 · マウス 照準/射撃 · R 装填${world.front?.survivalBuildVersion === 1 ? "" : " · Q 切替"} · SPACE 回避 · F ジャンプ${world.players.length > 1 ? " · E 蘇生" : ""}`,
    },
    view.delayedHp,
  );
  const upgradeStrip = frontUpgradeStrip(info, import.meta.env.BASE_URL);
  const sockets =
    info.growthVersion === 3
      ? `<div class="hud-sockets">${upgradeStrip}${'<i class="hud-socket" aria-hidden="true"></i>'.repeat(Math.max(0, 6 - frontOwnedTypes(info)))}</div>`
      : upgradeStrip;
  if (lastHud !== hud + sockets) {
    renderSortieHud($("hud"), hud, sockets);
    lastHud = hud + sockets;
  }
  minimap.draw(world, id, controls.input.yaw, performance.now());
  const state = world.front!;
  let count = 0;
  for (const e of world.enemies)
    if (
      e.hp > 0 &&
      state.players[id]?.statuses[e.id]?.marked &&
      count < FRONT_RUN_CONFIG.enemyCap + 1
    ) {
      marker.position.set(e.x, eye(e) + 0.8, e.z);
      marker.quaternion.copy(view.camera.quaternion);
      marker.updateMatrix();
      marks.setMatrixAt(count++, marker.matrix);
    }
  marks.count = count;
  marks.instanceMatrix.needsUpdate = true;
  marker.rotation.set(0, 0, 0);
  count = 0;
  for (const orb of state.orbs) {
    marker.position.set(orb.x, orb.y + 0.45, orb.z);
    marker.updateMatrix();
    orbs.setMatrixAt(count++, marker.matrix);
  }
  orbs.count = count;
  orbs.instanceMatrix.needsUpdate = true;
  mineVisuals.update(state.mines, state.players, world.time, id);
  chestVisuals.update(state.chests ?? []);
  count = 0;
  marker.rotation.set(Math.PI / 2, 0, 0);
  for (const warning of info.spawnWarnings) {
    if (count >= 32) break;
    marker.position.set(warning.x, 0.08, warning.z);
    marker.scale.setScalar(warning.radius);
    marker.updateMatrix();
    warnings.setMatrixAt(count++, marker.matrix);
  }
  warnings.count = count;
  warnings.instanceMatrix.needsUpdate = true;
  marker.scale.setScalar(1);
  const countdown = document.getElementById("front-countdown");
  if (countdown && info.selectionDeadline !== null)
    countdown.textContent = `残り ${Math.max(0, Math.ceil(info.selectionDeadline - now()))}秒`;
}
function canOperateBattle() {
  return (
    screen === "battle" &&
    ready &&
    !gate.paused &&
    !document.hidden &&
    !!info &&
    !info.tradeoffPending &&
    (info.phase === "combat" || info.phase === "boss") &&
    now() >= info.resumeUntil &&
    !choiceFeedbackUntil &&
    (!network || (!network.closed && network.ws?.readyState === 1))
  );
}
function frame(time: number) {
  network?.diagnostics.frame(time, document.hidden);
  requestAnimationFrame(frame);
  const wallDt = Math.max(0, (time - previous) / 1000),
    dt = Math.min(0.1, wallDt);
  previous = time;
  if (choiceFeedbackUntil && time >= choiceFeedbackUntil) {
    choiceFeedbackUntil = 0;
    overlayKey = "";
    clearInput();
  }
  let active = canOperateBattle();
  const predictedPosition = network
    ? localMotion.update(
        controls.previewMovement(),
        wallDt,
        active && !document.hidden && document.hasFocus(),
        performance.now(),
      )
    : undefined;
  controls.enabled = active;
  controls.setScopeAvailable(active);
  soldierLiveReview?.beforeFrame(world, id, active);
  if (
    localRun &&
    ready &&
    !gate.paused &&
    !document.hidden &&
    !choiceFeedbackUntil
  ) {
    if (active) {
      accumulator += dt;
      while (accumulator >= 0.05 && active) {
        const phase = localRun.phase;
        stepFrontRun(localRun, { [id]: controls.read() }, 0.05, now());
        accumulator -= 0.05;
        if (phase !== localRun.phase) {
          clearInput();
          active = false;
        }
      }
    } else {
      accumulator = 0;
      stepFrontRun(localRun, {}, 0.05, now());
    }
    setView();
  }
  $("controls").hidden = !active;
  $("swap").hidden = world?.front?.survivalBuildVersion === 1;
  $("minimap").hidden =
    screen !== "battle" ||
    !ready ||
    !info ||
    (info.phase !== "combat" && info.phase !== "boss");
  if (active && screen === "battle" && world) startSortieHudSettle(world.run);
  $("scope-overlay").hidden = !controls.scoped;
  updateScopeButtons(settings.layout, {
    visible: active,
    available: controls.scopeAvailable,
    scoped: controls.scoped,
  });
  if (time > noticeUntil || (selectionHint && info?.phase !== "selection"))
    $("rebuild-notice").hidden = true;
  if (screen === "battle" && ready && world && info) {
    if (
      (info.phase === "victory" || info.phase === "defeat") &&
      awardedRun !== world.run
    ) {
      rewardStatus = saveFrontRunRewards(
        progressStorage,
        localStorage,
        {
          id: world.run,
          won: info.phase === "victory",
          mode: info.mode,
          day: info.day,
          at: Date.now(),
        },
        info.growthVersion === 3 &&
          info.mode === "survival" &&
          info.rewardEligible
          ? world.time
          : null,
        rewardStatus,
        info.growthVersion === 3 &&
          info.mode === "survival" &&
          info.rewardEligible &&
          "clearedStage" in info
          ? {
              weapons: (world.rewards[id] ?? []) as NewWeapon[],
              kills: world.players.find((p) => p.id === id)?.kills ?? 0,
              clearedStage: info.clearedStage,
              ...(info.rewardPolicy === "team-v1"
                ? {
                    team: {
                      version: 1 as const,
                      kills: world.totalKills,
                      size: world.players.length,
                    },
                  }
                : {}),
              treasureCoins: info.treasureCoins,
            }
          : undefined,
      );
      const resultCue = operationCueForResult(
        info.mode === "survival" ? "survival" : "advance",
        info.phase,
      );
      showOperationCue(resultCue, { key: `${world.run}:result` });
      sound.announce(
        retiredRun === world.run ? "retire-ack" : resultCue,
        `${world.run}:result`,
      );
      awardedRun = world.run;
      rewardError = rewardStatus.error;
      rewardText = rewardStatus.text;
    }
    paintOverlay();
    if (active && (controls.input.fire || controls.scoped)) dismissSortie();
    paintBattle();
    $("revive").hidden = world.players.length <= 1;
    updateCooldowns(world, id, world.players.length <= 1);
    for (const buttonId of ["dodge", "reload", "revive"]) {
      const detail = document.querySelector(`#${buttonId} small`);
      if (detail?.textContent)
        detail.textContent = detail.textContent
          .replace("READY", "準備完了")
          .replace(/s$/, "秒");
    }
    sound.controlVoice.mode = network ? "multi" : "solo";
    // A kill can open the reward screen in the very same simulation step.
    // Count that last batch without playing combat cues over the choices.
    const rewardPause =
      !active &&
      !gate.paused &&
      !document.hidden &&
      (info.phase === "selection" || info.phase === "treasure");
    sound.update(world, id, controls.input.yaw, active, rewardPause);
    if (active) frontVoice(info);
    const renderKey = [
      world.run,
      world.time,
      info.phase,
      info.picks,
      info.tradeoffs?.join(","),
      controls.input.yaw,
      controls.input.pitch,
      innerWidth,
      innerHeight,
    ].join(":");
    if (
      active ||
      (network && (info.phase === "combat" || info.phase === "boss")) ||
      renderKey !== lastRenderKey
    ) {
      view.render(
        world,
        id,
        dt,
        controls.input.yaw,
        controls.input.pitch,
        predictedPosition,
        active,
        controls.scoped,
        controls.aiming,
        true,
        rewardPause,
      );
      soldierLiveReview?.capture(world, id);
      network?.diagnostics.rendered();
      lastRenderKey = renderKey;
    }
    if (localRun)
      retireEvents(
        world,
        Math.min(view.consumed(world.run), sound.consumed(world.run)),
      );
  }
  battleFps.update(
    time,
    view.renderer.info.render.frame,
    screen === "battle" && ready,
    active,
    network?.diagnostics.read(),
  );
}

window.addEventListener("swarm-cloud-sync-trace", (event) => {
  const detail = (
    event as CustomEvent<
      number | { phase: number; bytes?: number; status?: number }
    >
  ).detail;
  if (typeof detail === "number")
    network?.diagnostics.event(
      detail === 0 ? "cloudStart" : "cloudEnd",
      detail,
    );
  else if (detail?.phase === 2)
    network?.diagnostics.event("cloudRequest", detail.bytes ?? 0);
  else if (detail?.phase === 3)
    network?.diagnostics.event("cloudResponse", detail.status ?? 0);
});

/** Local bounded counters only; no tokens, names, save contents or automatic upload. */
if (networkDiagnosticsEnabled()) {
  Object.defineProperty(window, "swarmNetworkDiagnostics", {
    configurable: true,
    value: () => ({
      ...network?.diagnostics.details(),
      build: diagnosticBuild,
    }),
  });
}
window.addEventListener(
  "keydown",
  (event) => {
    if (!acceptRebuildKeydown(event.code, event.repeat, controls.keys)) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  },
  { capture: true },
);
$("pause").onclick = pause;
window.addEventListener("keydown", (event) => {
  if (event.code === "Escape" && !document.querySelector("dialog[open]")) {
    event.preventDefault();
    pause();
  }
});
window.addEventListener("blur", () => {
  if (screen === "battle") pause();
});
document.addEventListener("visibilitychange", () => {
  network?.diagnostics.visibility(document.hidden);
  if (document.hidden && screen === "battle") pause();
});
window.addEventListener("pagehide", clearInput);
window.addEventListener("resize", protectViewportChange);
window.addEventListener("orientationchange", protectViewportChange);
window.visualViewport?.addEventListener("resize", protectViewportChange);
window.visualViewport?.addEventListener("scroll", protectViewportChange);
installLandscapeGuard(() => {
  clearInput();
  if (screen === "battle") pause();
  const button = document.getElementById("landscape-start");
  if (button) button.textContent = screen === "battle"
    ? "横向きに戻して再開" : "ゲームを開始";
});
installMenuNavigation($("ui"), {
  back: home,
  go: (destination, source) => {
    // 戦果から開くダイアログも閉じた先が共通ロビーになるようにする。
    if (screen === "home" && !standalonePreview && destination !== "gear")
      return visitCampaignMenu(destination, source);
    if (destination === "report")
      return openFrontBestiary(progressStorage, sound.effectsVolume, sound);
    if (destination === "settings") {
      const previous = screen;
      return menuSettings(() =>
        previous === "lobby"
          ? returnToLobby()
          : previous === "prep"
            ? prep(!!network)
            : previous === "rooms"
              ? rooms()
              : home(),
      );
    }
    if (destination === "gear") {
      settings.opened = false;
      return prep(!!network);
    }
    if (network && !window.confirm("部屋を退出して移動しますか？")) return;
    network?.close();
    visitCampaignMenu(destination, source);
  },
});
startWithSaveWriter(async () => {
  installCloudSync();
  try {
    // 既存のプレイヤーには初回ガイドを自動で出さない（判断点5）。
    const tutorialSave = loadProgress("normal", localStorage);
    ensureTutorialFlags(!!tutorialSave);
    migrateTutorialFlags(hasClearedNormalStage(tutorialSave));
  } catch {
    campaignBootError =
      "攻略の保存を読み込めません。元データは保持しています。";
  }
  frontLoadout = readModeLoadout();
  placeControls(settings.layout);
  const navigation = new URL(location.href).searchParams;
  const invitation = navigation.get("frontRoom");
  const invited = invitation && validRoomId(normalizeRoomId(invitation));
  if (standalonePreview) previewHome();
  else {
    const error = recoverRewards() || campaignBootError;
    if (error) notice(error, 6);
    if (!invited && !["cards", "solo", "coop"].some((key) => navigation.get(key) === "1"))
      return navigateMenu(import.meta.env.BASE_URL + (navigation.get("base") === "1" ? "?base=1" : ""));
  }
  if (navigation.get("cards") === "1") {
    base(() =>
      returnToMenuCard(import.meta.env.BASE_URL + "?base=1", "menu-survival"),
    );
    const panel = $("ui").firstElementChild;
    if (panel?.matches(".front-base"))
      panel.setAttribute("data-menu-card-destination", "menu-survival");
  } else if (navigation.get("solo") === "1") prep();
  else if (navigation.get("coop") === "1") rooms();
  if (invited) {
    rooms();
    ($("room-id") as HTMLInputElement).value = invitation;
    notice("招待先を確認し、参加を押してください", 5);
  }
  requestAnimationFrame(frame);
});
