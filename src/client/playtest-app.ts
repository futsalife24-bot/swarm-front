import { navigateGameMenu, retryGameDocument } from "./exit-confirmation";
import {
  destinationLabel,
  installMenuNavigation,
  campaignEntry,
  type MenuDestination,
} from "./menu-navigation";
import { nextStageDropChange } from "../shared/drop-progression";
import type { VoiceSettingsReturn, VoiceTarget } from "./return-context";
import { SUPPLY_GRANTS } from "../shared/supply-grants";
import {
  createBuddyBattleState,
  equipBattleBuddy,
} from "../shared/buddy-combat";
import { buddyWeaponLink } from "../shared/buddy-link";
import { BUDDY_IDS, battleBuddy } from "../shared/buddy-progression";
import { getAdvanceBuddyView } from "./buddy-presentation";
import {
  advancePauseMarkup,
  advanceDownMarkup,
  pauseButtonMarkup,
} from "./advance-pause-ui";
import "./advance-pause-ui.css";
import { mountGameBuddyMenu, attachBuddySkill } from "./buddy-bindings";
import { orihaCareDue, queueOrihaCelebration } from "./buddy-care";
import type { BuddyTab } from "./buddy-ui";
import { mountSupplyMenu } from "./supply-menu";
import { mountSupplyPreview } from "./supply-preview";
import {
  battleLoadingMarkup,
  markBattleLoadingReady,
  updateBattleLoadingStatus,
} from "./loading-screen";
import { playBattleEntry } from "./battle-entry";
import { backgroundMusic, foundryZeroActive } from "./bgm";
import { mountSettingsPage, downloadGameSave } from "./settings-page";
import { mountShop } from "./shop-ui";
import { voiceShopOwnedSummary } from "./voice-shop-ui";
import { purchaseVoice, type VoiceShopHost } from "./voice-shop";
import { localVoiceStorage } from "./voice-purchases";
import {
  normalSaveId,
  campaignNumber,
  SOLO_STAGE_IDS,
  validSoloStage,
} from "../shared/campaign";
import "../style.css";
import "../mobile-ui.css";
import "../menu-ui.css";
import "../menu-theme.css";
import "./playtest.css";
import "./gear-weapon-list.css";
import "./sortie-hud-c4.css";
import { mountTriage, dismantleReview, TriageState } from "./weapon-triage-ui";
import { isGrown, isHit } from "./weapon-triage";
import { promoteWaiting, registerSet, equipSet } from "./progression-save";
import { setButtons } from "./weapon-set-ui";
import { openWeaponDetail } from "./weapon-detail";
import { growthMarkup, bindGrowthUI, growthConfirmation } from "./growth-ui";
import {
  openSurvivalTraining,
  survivalBreakthroughRewardMarkup,
} from "./front-tactics-ui";
import {
  getMenuReducedMotion,
  menuAssemble,
  menuEquip,
  menuGrowthSaved,
  menuTerrain,
} from "./menu-effects";
import {
  resourceFrame,
  resourceWallet,
  bindResourceHelp,
} from "./resource-frame";
import { menuSamples } from "./menu-samples";
import { homeChallengesMarkup, homeMarkup } from "./home-screen";
import { mountLiveLobby } from "./live-lobby";
import { editPlayerName, playerName } from "./player-profile";
import { openOperationPicker } from "./operation-picker";
import { navigateMenu } from "./menu-route";
import {
  captureMenuCard,
  findMenuCard,
  menuCardForDestination,
} from "./menu-card-transition";
import { openWeaponWorkshop } from "./weapon-workshop-ui";
import {
  showOperationCue,
  cancelOperationCue,
  dismissSortie,
} from "./operation-cue";
import { mountTitleMotion, trackTitleAction } from "./title-motion";
import { startArmoryTour } from "./armory-tour";
import { openTutorialGuide } from "./tutorial-guide";
import { watchSupplyVoice } from "./supply-voice";
import { openTutorialConnection } from "./tutorial-connection";
import {
  needsFirstLaunchDownloadChoice,
  openFirstLaunchDownload,
} from "./first-launch-download";
import { TutorialStage } from "./tutorial-stage";
import { TutorialVoice } from "./tutorial-voice";
import { MenuGuide } from "./menu-guide";
import {
  ensureTutorialFlags,
  hasClearedNormalStage,
  markFtueFlag,
  migrateTutorialFlags,
  migrateC7Terminal,
  hasSeen,
  markSeen,
  resetGuides,
} from "./tutorial-flags";
import {
  BattleReminderWatch,
  BuddyGuideWatch,
  GuideCaption,
  completeFirstGuide,
  forgetShownGuides,
  showFirstGuide,
} from "./first-guides";
import { FIRST_SUPPLY_GEAR_NOTICE } from "./first-supply-route";
import { canInstallApp, installApp } from "./app-install";
import { CHANGELOG } from "./changelog";
import { hudMarkup, setControlMarkup, updateCooldowns } from "./hud";
import {
  renderSortieHud,
  resetSortieHudSettle,
  startSortieHudSettle,
} from "./sortie-hud-c4";
import { createPlaytestPreferences } from "./playtest-preferences";
import { FramePacer } from "./frame-pacer";
import { openLayoutEditor } from "./layout-editor";
import { renderLayoutTraining } from "./layout-training";
import * as T from "three";
import { Renderer } from "./render";
import { fieldDefeatSequence } from "./field-defeat-sequence";
import {
  encounterCamera,
  encounterVisible,
  harrowEncounterDistance,
} from "./encounter-camera";
import { prepareBattle, type BattleLoadingStatus } from "./battle-loading";
import { enhanceGameSelects, syncGameSelects } from "./game-select";
import { stagePickerLabel, renderStageOption } from "./stage-picker";
import { Controls } from "./input";
import { Sound } from "./audio";
import { Minimap } from "./minimap";
import {
  defaultLayout,
  parseLayout,
  LAYOUT_KEY,
  placeControls,
  updateScopeButtons,
} from "./layout";
import { installLandscapeGuard } from "./landscape";
import { installZoomGuard } from "./zoom-guard";
import { menuDialog, mountConfirmActions } from "./menu-ui";
import { RewardedAdSession, type AdOutcome } from "./rewarded-ad";

import { openBestiary } from "./bestiary";
import { highestClearedStage, nextCampaignStage } from "./front-campaign";
import { readFrontProgress } from "./front-progress";
import { firstVictoryRoute, nextFtueStep } from "./ftue";
import { grantDefeat } from "./defeat-result";
import {
  bootStageId,
  fallbackOperation,
  knownOperation,
  nextOpenStageId,
  resultOperation,
} from "./next-operation";
import { recordMenuHistory } from "./menu-history";
import {
  confirmUnlockNotice,
  oweRecoveredUnlocks,
  oweUnlockNotice,
  pendingUnlockNotice,
  UNLOCK_NOTICES,
} from "./unlock-notice";
import { resultCloudNote } from "./result-cloud-note";
import { buddyName } from "./buddy-names";
import {
  finishLoopGuide,
  loopGuideActive,
  loopOption,
  loopStep,
  loopUpgrade,
  markLoopAct,
  markLoopVisit,
  readLoopActs,
  readLoopVisits,
  startLoopGuide,
  toggleLoopGuide,
  type LoopAct,
} from "./loop-guide";
import { hasFirstSupplyTen } from "../shared/supply-contract";
import { currentCampaignUnlock } from "./unlock-wiring";
import {
  baseCardView,
  campaignMenuUnlocked,
  type BaseCardEntry,
} from "./unlock-wiring";
import { loadSupplyReveal } from "./supply-presentation";
import { ENEMY_REPORT_NAMES, enemyReportId } from "../shared/enemy-identity";
import { developerProgress } from "./developer-mode";
import { enterFirstPlayCheck } from "./first-play-check";
import {
  developerAuthorized,
  developerRequested,
  openDeveloperLogin,
  exitDeveloperMode,
  checkDeveloperSession,
  returnToNormal,
} from "./developer-access";
import { STAGES, stageFor, mapFor } from "../shared/stages";
import {
  WEAPONS,
  FAMILY_NAMES,
  familyOf,
  stats,
  effectLabel,
  type Family,
  type Kind,
} from "../shared/defs";
import {
  createWorld,
  addPlayer,
  start,
  step,
  finish,
  anomalyTestConfig,
  anomalyTestRecordFrame,
  anomalyTestResultReady,
  createAnomalyTestWorld,
  random,
  eye,
  rayVisible,
  retireEvents,
  type World,
  type Enemy,
  type AnomalyTestConfig,
} from "../shared/game";
import {
  initSolo,
  maxHp,
  useMedkit,
  reviveSolo,
  collectionStep,
  collectRemainingSolo,
} from "../shared/solo-progression";
import {
  SKILLS,
  GRADES,
  YIELDS,
  VARIANCE_KEYS,
  ACCESSORY_NAMES,
  ACCESSORY_VALUES,
  BRANCH_HINT,
  settings,
  victoryCoins,
  stageLabel,
  missionKey,
  weaponStatVariance,
  varianceMark,
  makeWeapon,
  type NewWeapon,
  type StoredWeapon,
  weaponGrade,
  weaponTier,
  type Difficulty,
  type Skill,
  type AccessoryKind,
  type Variances,
} from "../shared/progression";
import {
  loadProgress,
  newSaveKey,
  SaveConflictError,
  initializeProgress,
  persistProgress,
  validateProgress,
  allWeapons,
  soldier,
  spent,
  weaponProtected,
  accessoryProtected,
  canSortie,
  dismantle,
  unlockSkill,
  allocate,
  grantResult,
  appendCollected,
  prepareChoice,
  chooseReward,
  createAccessory,
  synthesize,
  blankLevels,
  type ProgressSave,
  type SaveMode,
} from "./progression-save";
import {
  forgetPendingResult,
  heldResults,
  pendingJournal,
  settleJournal,
  settlePendingResult,
  stashPendingResult,
  type PendingOutcome,
  type PendingResult,
} from "./pending-result";
import { ensureSaveEpoch } from "./save-epoch";
import {
  readBattleCheckpoint,
  writeBattleCheckpoint,
  clearBattleCheckpoint,
  type BattleCheckpoint,
} from "./battle-checkpoint";
import {
  beginRaisingLog,
  raisingLogEnabled,
  raisingLogJson,
  readRaisingLog,
  recordRaisingResult,
  setRaisingLogEnabled,
} from "./raising-log";
import { raisingTick } from "../shared/raising-meter";
import { track, trackOnce } from "./analytics";
import {
  installCloudSync,
  admitDailyDefense,
  inspectCloud,
  transferCode,
  syncCloud,
} from "./cloud-save";
import { openCloudSettings, openWeeklyMissions } from "./continuity-ui";
import { refreshSupplyBox } from "./supply-box";
import { openSupplyBox, supplyBoxCount } from "./supply-box-ui";
import { WEEKLY_MISSIONS } from "../shared/weekly-missions";
import { japanWeek, nextJapanDay } from "../shared/calendar";
import { initDailyDefense } from "../shared/daily-defense";
import {
  defenseStage,
  collectDefense,
  settleDefense,
} from "../shared/daily-rewards";
import { gearWeaponRows, lockMarkup } from "./gear-weapon-list";

// Keep the future ad UI private, including in developer mode, until launch.
const SHOW_AD_UI = false;

async function launch(resume?: BattleCheckpoint, daily?: { day: string }) {
  if (sampleMenus || !canSortie(save, stage, difficulty)) return;
  if (!resume) track("sortie");
  if (!resume && mode === "normal")
    trackOnce("first_sortie", "ftue:first-sortie");
  const generation = ++loadingGeneration;
  loadReady = false;
  paused = false;
  setScreen("loading");
  void sound.say("loading");
  void sound.prepareControlScene("battle");
  const p = soldier(save);
  world = createWorld(
    crypto.randomUUID(),
    crypto.getRandomValues(new Uint32Array(1))[0],
    campaignNumber(stage),
  );
  initSolo(
    world,
    stage,
    difficulty,
    mode === "test",
    p.levels,
    save.accessories.find((a) => a.id === p.accessory),
  );
  world.solo!.acquired = save.serial;
  const actor = addPlayer(
    world,
    "solo",
    p.equipped.map((id) => save.inventory.find((w) => w.id === id)!),
  );
  actor.hp = maxHp(world);
  const selectedBuddy = battleBuddy(save.buddies);
  if (!daily && selectedBuddy) {
    world.buddies = createBuddyBattleState(world);
    equipBattleBuddy(
      world.buddies,
      actor,
      selectedBuddy.id,
      selectedBuddy.level,
      { link: buddyWeaponLink(actor.weapons) },
    );
  }
  if (daily) initDailyDefense(world, daily.day);
  if (resume) world = structuredClone(resume.world);
  const tips = [
    "自動回復と回復ドロップを活用しましょう。",
    "街区には、本筋とは違う道があるかもしれません。",
    "装備中の武器とロックした武器は解体から保護されます。",
    "自動回復は最大HPの半分まで。回復品は満タンなら残ります。",
  ];
  ui.innerHTML = battleLoadingMarkup(true);
  ui.querySelector(".pt-loading p")!.textContent =
    tips[Math.floor(Math.random() * tips.length)];
  const progress = (n: number, status: BattleLoadingStatus) => {
    if (generation !== loadingGeneration) return;
    ($("pt-progress") as HTMLProgressElement).value = n;
    $("pt-load-percent").textContent = `${n}%`;
    updateBattleLoadingStatus(status);
  };
  try {
    await prepareBattle(
      view,
      world,
      "solo",
      () => generation !== loadingGeneration || screen !== "loading",
      progress,
    );
    if (generation !== loadingGeneration || screen !== "loading") return;
    loadReady = true;
    markBattleLoadingReady();
    $("pt-enter").hidden = false;
    bind("pt-enter", () => {
      void (async () => {
        if (!loadReady || generation !== loadingGeneration) return;
        if (daily) {
          loadReady = false;
          try {
            const granted = await admitDailyDefense(world!.run, daily.day);
            save = loadProgress("normal")!;
            world!.defense!.day = granted.daily!.day;
            world!.solo!.acquired = save.serial;
          } catch (error) {
            loadReady = true;
            $("pt-load-error").textContent = (error as Error).message;
            return;
          }
        }
        // 戦闘の開始処理を先に確定し、入場の円形ワイプの終了は待たない（R7-1）。
        const entrySource = document.querySelector<HTMLElement>(".pt-loading");
        if (!resume) start(world!);
        if (!daily) beginRaisingLog(world!, "solo", !!resume);
        firstBattleVoice = undefined;
        if (
          !resume &&
          !daily &&
          !developerMode &&
          mode === "normal" &&
          stage === 1 &&
          hasSeen("ftue:tutorial-campaign") &&
          !hasSeen("ftue:tutorial-sortie")
        ) {
          markSeen("ftue:tutorial-sortie");
          markSeen(`ftue:tutorial-run:${world!.run}`);
          tutorialVoice.replace("tut2-first-sortie");
        }
        if (hasSeen(`ftue:tutorial-run:${world!.run}`)) {
          firstBattleVoice = {
            run: world!.run,
            killed: hasSeen("ftue:tutorial-kill"),
            hurt: hasSeen("ftue:tutorial-hurt"),
          };
        }
        controls.input.yaw = world!.players[0].yaw;
        controls.input.pitch = world!.players[0].pitch;
        accumulator = 0;
        previous = performance.now();
        battleUI();
        checkpointNow();
        // 「戦闘の基本」は戦場が見えてからせり上がりで出す。
        playBattleEntry(entrySource, () => {
          if (resume || daily || screen !== "battle") return;
          if (firstBattleVoice?.run === world?.run && firstBattleVoice) {
            void sound.say("tutorial-combat");
          } else if (!hasSeen("ftue:tutorial-sortie") || developerMode) {
            tutorial(
              "combat",
              "戦闘の基本",
              "全WAVEの敵を倒せばクリア。タッチ：左スティックで移動、右側ドラッグで照準、射撃を長押し。PC：WASDで移動、右ドラッグで照準、左クリック長押しで射撃。時間・救急箱なしは追加目標です。",
            );
          }
        });
      })();
    });
  } catch (error) {
    if (generation !== loadingGeneration) return;
    loadReady = false;
    $("pt-load-error").innerHTML =
      `<p>${esc((error as Error).message)}</p><button id="pt-load-retry">再試行</button><button id="pt-load-home">ホームへ戻る</button>`;
    bind("pt-load-retry", () => {
      if (resume) {
        void launch(resume);
        return;
      }
      if (daily) {
        void launch(undefined, daily);
        return;
      }
      retryGameDocument(retryKey, { mode, stage, difficulty });
    });
    bind("pt-load-home", () => {
      loadingGeneration++;
      home();
    });
  }
}
function anomalyRetryWorld(previous: World, config: AnomalyTestConfig): World {
  const seed = config.seed ?? previous.anomalyTest?.baseSeed ?? previous.seed;
  const next = createAnomalyTestWorld(seed, config);
  const lastResult = previous.anomalyTest?.lastResult;
  if (lastResult) next.anomalyTest!.lastResult = structuredClone(lastResult);
  return next;
}
async function launchAnomalyTest(
  config: AnomalyTestConfig = {},
  retryOf?: World,
) {
  if (!developerMode || !anomalyTestUi) return;
  const generation = ++loadingGeneration;
  loadReady = false;
  paused = false;
  setScreen("loading");
  void sound.say("loading");
  void sound.prepareControlScene("battle");
  world = retryOf?.anomalyTest
    ? anomalyRetryWorld(retryOf, config)
    : createAnomalyTestWorld(
        crypto.getRandomValues(new Uint32Array(1))[0],
        config,
      );
  ui.innerHTML = battleLoadingMarkup(true);
  ui.querySelector(".pt-loading p")!.textContent =
    "テスト出撃は保存に影響しません。";
  const progress = (n: number, status: BattleLoadingStatus) => {
    if (generation !== loadingGeneration) return;
    ($("pt-progress") as HTMLProgressElement).value = n;
    $("pt-load-percent").textContent = `${n}%`;
    updateBattleLoadingStatus(status);
  };
  try {
    await prepareBattle(
      view,
      world,
      "solo",
      () => generation !== loadingGeneration || screen !== "loading",
      progress,
    );
    if (generation !== loadingGeneration || screen !== "loading") return;
    loadReady = true;
    markBattleLoadingReady();
    $("pt-enter").hidden = false;
    bind("pt-enter", () => {
      if (!loadReady || generation !== loadingGeneration) return;
      const entrySource = document.querySelector<HTMLElement>(".pt-loading");
      start(world!);
      controls.input.yaw = world!.players[0].yaw;
      controls.input.pitch = world!.players[0].pitch;
      accumulator = 0;
      previous = performance.now();
      battleUI();
      playBattleEntry(entrySource);
    });
  } catch (error) {
    if (generation !== loadingGeneration) return;
    loadReady = false;
    $("pt-load-error").innerHTML =
      `<p>${esc((error as Error).message)}</p><button id="pt-load-retry">再試行</button><button id="pt-load-home">開発者ホームへ戻る</button>`;
    bind("pt-load-retry", () => void launchAnomalyTest(config, retryOf));
    bind("pt-load-home", () => {
      loadingGeneration++;
      home();
    });
  }
}
function openAnomalyTestSettings() {
  if (!anomalyTestUi || !world?.anomalyTest || screen !== "battle") return;
  paused = true;
  controls.reset();
  const current = world;
  anomalyTestUi.openAnomalyTestSettings(
    current,
    dialog,
    () => {
      paused = false;
      controls.reset();
    },
    (config) => {
      void launchAnomalyTest(config, current);
    },
  );
}
function exitAnomalyTest() {
  paused = false;
  document.getElementById("pt-anomaly-settings")?.remove();
  world = null;
  notice = "";
  home();
}
function finishAnomalyTestRound() {
  const w = world;
  if (!w?.anomalyTest || screen !== "battle") return;
  if (w.phase === "battle") finish(w, false, "テストを終了しました");
  showAnomalyTestResult();
}
function showAnomalyTestResult() {
  const w = world;
  if (!w?.anomalyTest || !anomalyTestUi) return;
  setScreen("anomaly-result");
  header(
    w.phase === "victory" ? "テスト出撃完了" : "テスト出撃結果",
    anomalyTestUi.anomalyTestResultMarkup(w),
    false,
  );
  bind(
    "pt-anomaly-retry",
    () => void launchAnomalyTest(anomalyTestConfig(w), w),
  );
  bind("pt-anomaly-edit", () => {
    const config = anomalyTestConfig(w);
    world = null;
    void openAnomalyTestPreparationScreen(config);
  });
  bind("pt-anomaly-home", exitAnomalyTest);
}
async function openAnomalyTestPreparationScreen(initial?: AnomalyTestConfig) {
  const from = screen;
  if (!developerMode || (from !== "home" && from !== "anomaly-result")) return;
  anomalyTestUi ??= await import("./anomaly-test");
  if (!developerMode || screen !== from) return;
  setScreen("anomaly-test");
  const unit = soldier(save);
  const armory = {
    weapons: unit.equipped.flatMap((id) => {
      const weapon = save.inventory.find((item) => item.id === id);
      return weapon ? [structuredClone(weapon)] : [];
    }),
    levels: { ...unit.levels },
    accessory: structuredClone(
      save.accessories.find((item) => item.id === unit.accessory),
    ),
  };
  anomalyTestUi.openAnomalyTestPreparation(ui, {
    start: (config) => launchAnomalyTest(config),
    back: home,
    armory,
    initial,
  });
}
function pauseAnomalyTest() {
  paused = true;
  controls.reset();
  let openingSettings = false;
  const d = dialog(
    "テスト出撃",
    '<button id="pt-resume" class="primary">再開</button><button id="pt-anomaly-settings">テスト出撃設定</button><button id="pt-anomaly-exit">テストを終了</button>',
  );
  d.querySelector<HTMLButtonElement>("#pt-resume")!.onclick = () => d.close();
  d.querySelector<HTMLButtonElement>("#pt-anomaly-settings")!.onclick = () => {
    openingSettings = true;
    d.close();
    openAnomalyTestSettings();
  };
  d.querySelector<HTMLButtonElement>("#pt-anomaly-exit")!.onclick = () => {
    d.close();
    finishAnomalyTestRound();
  };
  d.addEventListener("close", () => {
    if (openingSettings) return;
    paused = false;
    controls.reset();
  });
}
/** 戦闘中の初回ガイドの1行（HUD の状態欄に一定時間だけ出す。戦闘は止めない）。 */
const battleCaption = new GuideCaption();
/** 画面の初回ガイド（G1・G5・G6・G9・G10）。1行の案内は既存の状態欄に出す。 */
function guide(key: Parameters<typeof showFirstGuide>[0]) {
  if (developerMode || sampleMenus) return false;
  return showFirstGuide(key, { say: tutorialVoice.sayGuide }, (text) => {
    const node = ui.querySelector(".pt-status");
    if (node && !notice) node.textContent = text;
  });
}
const buddyWatch = new BuddyGuideWatch();
const battleReminderWatch = new BattleReminderWatch();
/** G3: バディを連れた最初の戦闘の開始10秒後。固有スキルの初発動か戦闘終了で既読。 */
function buddyGuide(w: World) {
  if (developerMode) return;
  buddyWatch.update(w, "solo", screen === "battle", sound, (text) =>
    battleCaption.show(text),
  );
}
/** C-6 F4: 進撃ソロだけ。戦闘は止めず、条件が揃ったときだけ1行を出す。 */
function battleReminder(w: World, warn: number) {
  if (developerMode || screen !== "battle" || w.phase !== "battle") return;
  const allowed =
    !!w.solo &&
    !w.defense &&
    !w.anomalyTest &&
    !w.training &&
    !paused &&
    !modalCount &&
    !saving &&
    !document.querySelector(".operation-cue") &&
    !(warn <= 10) &&
    battleCaption.current === "";
  const text = battleReminderWatch.update(w, allowed);
  if (text) battleCaption.show(text);
}
/** 基礎訓練を開く（タイトル・初回の誘いから）。訓練は報酬なし・保存なし。 */
function startTraining(after: () => void, toSortie = false) {
  if (tutorialStage) return;
  sound.controlVoice.stop();
  const weapons =
    save &&
    soldier(save)
      .equipped.map((id) => save.inventory.find((weapon) => weapon.id === id))
      .filter((weapon) => weapon !== undefined);
  setScreen("tutorial-stage");
  tutorialStage = new TutorialStage(
    ui,
    view,
    controls,
    tutorialVoice,
    weapons?.length === 2 ? weapons : undefined,
    toSortie,
    (completed) => {
      if (completed && !developerMode) markSeen("training");
      after();
    },
  );
  world = tutorialStage.world;
  sound.soldierVoiceEnabled = false;
  hud.innerHTML = '<div class="crosshair" aria-hidden="true">+</div>';
  hud.hidden = false;
  $("controls").hidden = false;
  $("pause").hidden = false;
  placeControls(layout);
}
/** 新しい進行で初めて「ソロ → 進撃」に入るときの誘い（1回だけ・断れる）。 */
function offerTraining(next: () => void) {
  if (developerMode || hasSeen("offer")) {
    next();
    return;
  }
  markSeen("offer");
  const d = dialog(
    "基礎訓練",
    "<p>基本操作をひととおり確認できます。あとからタイトルの「チュートリアル」でも受けられます。</p>",
    "riser",
  );
  // R5-1 共通の確認部品（本文 → 下部アクション。右から 受ける／あとで）。
  mountConfirmActions(d, {
    confirmLabel: "基礎訓練を受ける",
    cancelLabel: "あとで",
    confirmId: "pt-offer-training",
    cancelId: "pt-offer-later",
  });
  tutorialVoice.say("tut-offer");
  let chosen = false;
  d.querySelector<HTMLButtonElement>("#pt-offer-training")!.onclick = () => {
    chosen = true;
    d.close();
    tutorialVoice.say("tut2-open-3");
    startTraining(next, true);
  };
  d.querySelector<HTMLButtonElement>("#pt-offer-later")!.onclick = () =>
    d.close();
  d.addEventListener("close", () => {
    if (!chosen) {
      tutorialVoice.replace("tut2-skip-brief");
      next();
    }
  });
}
function tutorial(id: string, title: string, body: string) {
  if (developerMode || save.tutorials.includes(id)) return;
  const n = structuredClone(save);
  n.tutorials.push(id);
  commit(n, () => {
    const d = dialog(
      title,
      `<p>${esc(body)}</p><button id="pt-tutorial-skip">スキップして続ける</button>`,
      "riser",
    );
    // G2（ソロ）: 既存の「戦闘の基本」に管制AIの声を重ねる。
    if (id === "combat") void sound.say("tutorial-combat");
    d.querySelector<HTMLButtonElement>("#pt-tutorial-skip")!.onclick = () =>
      d.close();
  });
}
function battleUI(next: "battle" | "collection" = "battle") {
  resetSortieHudSettle();
  setScreen(next);
  ui.hidden = true;
  hud.hidden = false;
  $("controls").hidden = false;
  $("minimap").hidden = false;
  $("pause").hidden = false;
  controls.enabled = true;
  $("revive").hidden = false;
  if (world?.anomalyTest) {
    const settings = document.createElement("button");
    settings.id = "pt-anomaly-settings";
    settings.className = "pt-battle-button";
    settings.textContent = "テスト出撃設定";
    settings.onclick = () => openAnomalyTestSettings();
    document.body.append(settings);
  }
}
function pause() {
  if (world?.anomalyTest) {
    pauseAnomalyTest();
    return;
  }
  if (!["battle", "collection"].includes(screen) || paused) return;
  cancelOperationCue();
  paused = true;
  controls.reset();
  checkpointNow();
  const d = dialog(
    "一時停止",
    world?.solo && !world.defense
      ? advancePauseMarkup(getAdvanceBuddyView(world, "solo"))
      : '<button id="pt-resume">タップで再開</button><button id="pt-pause-layout">設定・操作</button><button id="pt-retire">リタイア</button>',
    "riser",
    "BATTLE / PAUSE",
  );
  view.drone?.mount(d.querySelector<HTMLElement>(".menu-dialog-body")!);
  d.querySelector<HTMLButtonElement>("#pt-pause-layout")!.onclick = () => {
    const settingsDialog = dialog(
      destinationLabel("settings"),
      "",
      "shutter",
      "SETTINGS",
    );
    mountSettingsPage(settingsDialog, {
      preferences,
      sound,
      battle: true,
      exportSave: () => downloadGameSave(save, mode),
      editLayout: () => {
        settingsDialog.close();
        const previousScreen = screen;
        const collectionNodes =
          previousScreen === "collection" ? [...ui.childNodes] : [];
        const collectionFade = document.querySelector(".pt-fade");
        d.close();
        editControlLayout(() => {
          battleUI(previousScreen === "collection" ? "collection" : "battle");
          if (previousScreen === "collection") {
            ui.replaceChildren(...collectionNodes);
            ui.classList.add("pt-clear");
            ui.hidden = false;
            if (collectionFade) document.body.append(collectionFade);
          }
          paused = false;
          pause();
        });
      },
    });
  };
  d.querySelector<HTMLButtonElement>("#pt-resume")!.onclick = () => d.close();
  d.querySelector<HTMLButtonElement>("#pt-retire")!.onclick = () => {
    confirmAction(
      "リタイア",
      screen === "collection"
        ? "<p>未回収の戦利品を自動回収して結果へ進みます。</p>"
        : world?.defense
          ? "<p>防衛作戦を終了します。今日の再挑戦はできません。保証武器と回収済みの戦利品は残ります。</p>"
          : "<p>敗北になります。コイン・武装片は入りません。未確定武器は失います。</p>",
      () => {
        d.close();
        screen === "collection" ? endCollection() : defeat();
        // 結果画面の敗北案内より後で要求し、最新の撤退確認を優先する。
        void sound.say("retire-ack");
      },
      "リタイアする",
    );
  };
  d.addEventListener("close", () => {
    paused = false;
  });
}
function defeatChoice() {
  if (screen === "down" || screen === "field-defeat") return;
  // 通常の進撃で戦闘不能になった場合のみ。保存失敗・競合なら既存の回復処理を優先する。
  if (!SHOW_AD_UI && mode === "normal" && world?.solo && !world.solo.test && !world.defense && !world.training &&
      !world.front && !world.rebuild && !world.anomalyTest) {
    const ended = world;
    setScreen("field-defeat");
    ui.hidden = true;
    settleDefeat(() => presentFieldDefeat(ended));
    return;
  }
  setScreen("down");
  if (!SHOW_AD_UI && world?.solo && !world.defense) {
    explicitResultCue = world.run;
    settleDefeat(downScreen);
    return;
  }
  discardCheckpoint();
  downScreen();
}
let cancelFieldDefeat: (() => void) | undefined;
let explicitResultCue: string | undefined;
function presentFieldDefeat(ended: World) {
  if (screen !== "field-defeat" || world !== ended) return;
  const key = ended.run + ":failed";
  tutorialVoice.stop();
  const presentation = fieldDefeatSequence({
    showCue: () => {
      showOperationCue("adv-failed", { key, ownedByField: true });
      sound.announce("adv-failed", key);
    },
    cancelCue: cancelOperationCue,
    voice: () => sound.announcementClock("adv-failed"),
    stopVoice: () => sound.stopAnnouncement("adv-failed"),
    onDown: () => {
      cancelFieldDefeat = undefined;
      if (screen !== "field-defeat" || world !== ended) return;
      setScreen("down"); downScreen();
    },
  });
  cancelFieldDefeat = presentation.cancel;
  presentation.start();
}
function downScreen() {
  header(
    "ダウン",
    !SHOW_AD_UI && world?.solo && !world.defense
      ? advanceDownMarkup({
          stageLabel: stageFor(world).name,
          elapsed: Number.isFinite(world.time)
            ? `${Math.floor(world.time / 60)}:${String(Math.floor(world.time % 60)).padStart(2, "0")}`
            : "",
          kills: world.totalKills,
        })
      : `<div class="pt-intro">${SHOW_AD_UI ? `<p>復活成功時はHP50%・2秒無敵。戦況・残弾・救急箱は維持されます。ミッション③は復活後も未達成です。</p><button id="pt-revive" ${mode === "test" && !world!.solo!.revived ? "" : "disabled"}>${mode === "test" ? "テスト広告で復活" : "広告は準備中"}</button>` : ""}<button id="pt-defeat">敗北を確定</button><p id="pt-ad-note"></p></div>`,
    false,
  );
  bind(
    "pt-defeat",
    world && save.receipts.includes(world.run) ? result : defeat,
  );
  bind("pt-revive", () => void requestAd("revive"));
}
async function requestAd(benefit: "revive" | "reward") {
  if (!SHOW_AD_UI || mode !== "test") return;
  const outcome = await adSession.request({
    kind: "development",
    show: (notify) => {
      const d = dialog(
        "テスト広告",
        '<p>実広告ではありません。テストセーブだけに作用します。</p><button data-ad="success">疑似成功</button><button data-ad="cancelled">中断</button><button data-ad="failed">失敗</button><button data-ad="duplicate">成功を二重通知</button>',
      );
      let answered = false;
      d.querySelectorAll<HTMLButtonElement>("[data-ad]").forEach(
        (b) =>
          (b.onclick = () => {
            answered = true;
            const value =
              b.dataset.ad === "duplicate"
                ? "success"
                : (b.dataset.ad as AdOutcome);
            notify(value);
            if (b.dataset.ad === "duplicate") notify("success");
            d.close();
          }),
      );
      d.addEventListener("close", () => {
        if (!answered) notify("cancelled");
      });
    },
  });
  if (outcome === "success") {
    notice = "";
    if (benefit === "revive") {
      if (reviveSolo(world!)) battleUI();
    } else commit(chooseReward(save, true), result);
  } else {
    notice =
      outcome === "cancelled"
        ? "広告を中断しました。再試行できます。"
        : "広告に失敗しました。再試行できます。";
    benefit === "revive" ? ((screen = "battle"), defeatChoice()) : choice();
  }
}
function defeat() {
  if (!world) return;
  if (world.defense) {
    world.phase = "defeat";
    world.reason = "防衛作戦をリタイアしました";
    finishDaily(true);
    return;
  }
  // 任意のリタイア等には従来の結果側演出を残す。通常の戦闘不能は戦場でのみ。
  const run = world.run;
  settleDefeat(() => { explicitResultCue = run; result(); });
}
/** 敗北・リタイアを確定する。コイン・武装片は渡さず、同じ出撃は1回だけ記録する。 */
function settleDefeat(after: () => void) {
  const w = world!;
  recordRaisingResult(w, {
    mode: "campaign",
    outcome: w.players[0].hp > 0 ? "retire" : "defeat",
    stage: w.solo!.stage,
    difficulty: w.solo!.difficulty,
    test: mode === "test",
  });
  finish(w, false, "リタイア／敗北確定");
  // 中断保存は、敗北の保存が済んだ後に commit が消す。
  commit(grantDefeat(save, w), after);
}
function victory() {
  if (!world || screen !== "battle") return;
  if (world.defense) {
    finishDaily();
    return;
  }
  recordRaisingResult(world, {
    mode: "campaign",
    outcome: "victory",
    stage: world.solo!.stage,
    difficulty: world.solo!.difficulty,
    test: mode === "test",
  });
  track("clear");
  if (mode === "normal") trackOnce("first_clear", "ftue:first-clear");
  const w = world,
    s = w.solo!,
    missions = [
      true,
      w.time <= settings(s.stage, s.difficulty, w.campaignPlan).timeLimit,
      s.medkit && !s.revived,
    ],
    items = w.rewards.solo as NewWeapon[];
  const n = grantResult(
    save,
    {
      run: w.run,
      buddyId: w.buddies?.entries.solo?.buddyId ?? null,
      stage: s.stage,
      difficulty: s.difficulty,
      win: true,
      time: w.time,
      kills: w.totalKills,
      missions,
      weapons: items,
      collected: w.pending.solo.length,
      powderCollected: s.powderCollected,
    },
    () => random(w),
  );
  n.serial = Math.max(n.serial, ...items.map((w) => w.acquired + 1));
  if (s.stage === 3 && s.branchReached) n.branch = true;
  const before = battleBuddy(save.buddies),
    grown = battleBuddy(n.buddies);
  buddyGrowthNote =
    before && grown && before.id === grown.id && grown.level > before.level
      ? {
          run: w.run,
          text: `${buddyName(grown.id)} Lv${before.level}→${grown.level}`,
        }
      : undefined;
  commit(n, () => {
    setScreen("collection");
    ui.classList.add("pt-clear");
    ui.innerHTML =
      '<div class="pt-clear-title">STAGE CLEAR<small>残ったアイテムを回収できます</small></div><button id="pt-end-collection">結果へ</button>';
    $("controls").hidden = false;
    hud.hidden = false;
    $("minimap").hidden = false;
    $("pause").hidden = false;
    bind("pt-end-collection", endCollection);
  });
}
async function openDailyDefense() {
  if (developerMode) {
    message("日替わり防衛は通常プレイで利用してください。");
    return;
  }
  try {
    await syncCloud();
    const code = transferCode();
    if (!code)
      throw Error(
        "日替わり防衛にはクラウド保存が必要です。設定から有効にしてください。",
      );
    const remote = await inspectCloud(code);
    if (remote.daily?.day === remote.day)
      throw Error("今日の防衛作戦は挑戦済みです。日本時間0時に更新されます。");
    // A successful retry resolves the previous admission error, including the
    // cloud-required notice shown before cloud saving was enabled.
    notice = "";
    const status = ui.querySelector(".pt-status");
    if (status) status.textContent = "";
    const d = dialog(
      "日替わり武器庫防衛",
      '<p>3分間、中央の武器庫を守ってください。1日1回、再挑戦はできません。開始時の保証武器と回収済み戦利品は敗北しても残ります。</p><p>読み込み後の「タップで戦場へ」で挑戦権を使います。</p><button id="pt-defense-prepare">現在の装備で準備</button>',
    );
    d.querySelector<HTMLButtonElement>("#pt-defense-prepare")!.onclick = () => {
      if (save.result?.choice === "pending") {
        message("戦果の受取りを完了してください。");
        return;
      }
      stage = normalSaveId(defenseStage(save));
      difficulty = "normal";
      d.close();
      void launch(undefined, { day: remote.day });
    };
  } catch (error) {
    message((error as Error).message);
  }
}
function finishDaily(interrupted = false) {
  if (!world?.defense || screen !== "battle") return;
  const w = world,
    d = w.defense!;
  const outcome = interrupted
    ? "interrupted"
    : w.phase === "victory"
      ? "victory"
      : "defeat";
  const collected = collectDefense(save, w.run, w.pending.solo as NewWeapon[]);
  commit(
    settleDefense(collected, w.run, outcome, d.armory.hp, d.maxHp, () =>
      random(w),
    ),
    () => {
      setScreen("daily-cinematic");
      ui.classList.add("pt-clear");
      const ledger = save.dailyDefense!;
      ui.innerHTML = `<div class="daily-cinematic"><strong>${outcome === "victory" ? "武器庫を守り抜いた" : d.armory.hp <= 0 ? "武器庫が破壊された" : "防衛作戦終了"}</strong></div>`;
      sound.announce(
        outcome === "victory"
          ? "daily-victory"
          : d.armory.hp <= 0
            ? "daily-destroyed"
            : "daily-ended",
        `${w.run}:daily-result`,
      );
      const showResult = () => {
        if (
          world !== w ||
          !["daily-cinematic", "daily-result"].includes(screen)
        )
          return;
        setScreen("daily-result");
        backgroundMusic().setScreen("result", outcome === "victory");
        const items = allWeapons(save).filter((item) =>
          item.id.startsWith(w.run + "-"),
        );
        header(
          outcome === "victory" ? "武器庫防衛成功" : "武器庫防衛終了",
          `<p>${esc(w.reason)} · 保証1個 / 道中${ledger.collected.length}個 / 追加${ledger.bonus}個${outcome === "defeat" ? " · 武装片5個" : ""}</p><button id="pt-daily-home">ホームへ戻る</button><section data-result-triage></section>`,
          false,
        );
        organizeRewards(items);
        bind("pt-daily-home", home);
      };
      setTimeout(showResult, interrupted ? 0 : 2400);
      void syncCloud();
    },
  );
}
/** 勝利後に残った自分のドロップを、その戦果へ加える。回収済みの戦果はそのまま返す。 */
function withRemainingDrops(owner: ProgressSave) {
  const r = owner.result;
  if (!r?.win || r.collectionDone || !world?.solo || world.run !== r.run)
    return owner;
  collectRemainingSolo(world);
  const known = new Set(r.weapons.map((w) => w.id));
  const items = (world.pending.solo as NewWeapon[]).filter(
    (w) => !known.has(w.id),
  );
  const powder = Math.max(
    0,
    (world.solo.powderCollected ?? 0) - (r.powderCollected ?? 0),
  );
  return items.length || powder ? appendCollected(owner, items, powder) : owner;
}
function endCollection() {
  if (!save.result) return;
  const collected = withRemainingDrops(save);
  commit(
    prepareChoice(collected, () => (world ? random(world) : Math.random())),
    choice,
  );
}
function choice() {
  if (!SHOW_AD_UI) {
    world = null;
    // 通常報酬は保存済みなので、受領状態を確定して戦果を開く。
    commit(chooseReward(save, false), result);
    return;
  }
  setScreen("choice");
  world = null;
  const r = save.result!;
  header(
    "報酬を受け取る",
    `<div class="pt-intro"><h2>通常武器 ${r.weapons.length}個 · ${resourceFrame("coins", r.coins + r.firstCoins, "gain")}</h2><p>報酬は保存済みです。</p>${SHOW_AD_UI ? `<p>広告成功で武器 ${r.collected + 2}個を追加抽選・毎回 ${resourceFrame("coins", r.coins, "gain")}。初回限定報酬は対象外です。</p>` : ""}<button id="pt-normal-reward" class="primary">受け取る</button>${SHOW_AD_UI ? `<button id="pt-ad-reward" ${mode === "test" ? "" : "disabled"}>${mode === "test" ? "テスト広告で追加報酬" : "広告は準備中"}</button>` : ""}</div>`,
    false,
  );
  bind("pt-normal-reward", () => commit(chooseReward(save, false), result));
  bind("pt-ad-reward", () => void requestAd("reward"));
}
function announceUnlockStage() {
  if (developerMode) return;
  const stage = oweUnlockNotice(save);
  if (!stage) return;
  markSeen(`ftue:unlock:${stage}`);
  const status = ui.querySelector<HTMLElement>(".pt-status");
  // 別の知らせが出ている時は譲る。予約は残るため、次の出撃準備で見せる。
  if (notice || !status || status.textContent?.trim()) return;
  const text = UNLOCK_NOTICES[stage];
  status.textContent = text;
  confirmUnlockNotice(status, stage);
  const clear = () => {
    if (status.textContent === text) status.textContent = "";
  };
  if (getMenuReducedMotion() || typeof status.animate !== "function") {
    window.setTimeout(clear, 4000);
    return;
  }
  const appear = status.animate(
    [
      { opacity: 0, transform: "translateY(6px)" },
      { opacity: 1, transform: "translateY(0)" },
    ],
    { duration: 200, easing: "ease-out" },
  );
  void appear.finished
    .then(() => {
      window.setTimeout(() => {
        const disappear = status.animate(
          [
            { opacity: 1, transform: "translateY(0)" },
            { opacity: 0, transform: "translateY(-4px)" },
          ],
          { duration: 300, easing: "ease-in" },
        );
        void disappear.finished.then(clear, clear);
      }, 4000);
    })
    .catch(clear);
}
function organizeRewards(items: StoredWeapon[], state?: TriageState) {
  if (!items.length || save.result?.choice === "pending") return;
  const apply = (next: ProgressSave) => {
    persistCampaignProgress(next);
    save = next;
    return save;
  };
  releaseRewardDetails = mountTriage(ui.querySelector("[data-result-triage]")!, items, save, {
    lock(id, expected) {
      if (save.locks.includes(id) !== expected) throw Error("ロック状態が変わりました。");
      const next = structuredClone(save);
      next.locks = expected ? next.locks.filter(x => x !== id) : [...next.locks, id];
      return apply(next);
    },
    dismantle(before, ids) {
      if (before !== save) throw new SaveConflictError();
      return apply(dismantle(before, ids));
    },
  }, state);
}

function result() {
  setScreen("result");
  const r = save.result!;
  world = null;
  header(
    r.win ? "戦果" : "敗北",
    `<div class="pt-result"><aside><div class="pt-summary"><span>${Math.floor(r.time)}秒</span><span>${r.kills}撃破</span>${resourceFrame("coins", r.coins * (r.choice === "ad" ? 2 : 1) + r.firstCoins, "gain")}${resourceFrame("powder", r.powder ?? 0, "gain")}</div><p>${knownOperation(r) ? `${stageLabel(r.stage)} ${r.difficulty === "normal" ? "通常" : "中難易度"}` : "作戦の記録を確認できません"}</p><p>${r.missions.map((v, i) => `${i + 1}${v ? "✓" : "○"}`).join("　")}</p>${r.first ? `<p>初達成 ${r.stage === 21 ? `${resourceFrame("coins", 500, "gain")}＋武器3個` : `${resourceFrame("points", 3, "gain")}${r.stage <= 4 && r.difficulty === "normal" ? resourceFrame("materials", 1, "gain") : ""}`}</p>` : ""}<button id="pt-result-retry" class="primary">装備変更・再出撃</button></aside><section><div data-result-triage></div></section></div>`,
    false,
  );
  const triage = new TriageState();
  triage.open = true;
  organizeRewards(r.weapons, triage);
  if (
    r.win === false &&
    knownOperation(r) &&
    Number.isFinite(r.time) &&
    r.time >= 0 &&
    r.time <= Number.MAX_SAFE_INTEGER &&
    Number.isSafeInteger(r.kills) &&
    r.kills >= 0 &&
    Array.isArray(r.missions) &&
    r.missions.length === 3 &&
    r.missions[0] === false && r.missions[1] === false && r.missions[2] === false &&
    r.first === false &&
    r.coins === 0 &&
    r.firstCoins === 0 &&
    (r.powder === undefined || r.powder === 0) &&
    Array.isArray(r.weapons) && r.weapons.length === 0 &&
    r.choice === "normal"
  ) {
    const next = r.kills === 0 ? "まずは1体。装備を見直して、もう一度。" : `${r.kills}体撃破。次はどの装備で挑む？`;
    $("pt-result-retry").insertAdjacentHTML(
      "beforebegin",
      `<p class="pt-reward-notes">${next}</p>`,
    );
  }
  if (r.win) {
    const estimate = r.supplyEstimate;
    const fixed = estimate
      ? estimate.first + estimate.stars + estimate.front
      : 0;
    const change = r.first && knownOperation(r) ? nextStageDropChange(r.stage, r.difficulty) : null;
    ui.querySelector(".pt-summary")!.insertAdjacentHTML(
      "beforeend",
      `<span class="pt-ticket-estimate">補給券 最大+${fixed + SUPPLY_GRANTS.weeklyClear + SUPPLY_GRANTS.dailyFirstClear}枚（見込み）</span>`,
    );
    ui.querySelector(".pt-result > section")!.insertAdjacentHTML(
      "afterbegin",
      `<p class="pt-reward-notes">${estimate ? `初回 ${estimate.first}／星 ${estimate.stars}／最高到達 ${estimate.front}／` : ""}週${SUPPLY_GRANTS.weeklyClearCap}回までのクリア +${SUPPLY_GRANTS.weeklyClear}／当日の初クリア +${SUPPLY_GRANTS.dailyFirstClear}（当日未受領時）<br>${resultCloudNote(transferCode)}${change ? `<br>${esc(change)}` : ""}</p>${survivalBreakthroughRewardMarkup(save, r)}`,
    );
  }
  if (buddyGrowthNote?.run === r.run)
    ui.querySelector(".pt-summary")!.insertAdjacentHTML(
      "beforeend",
      `<span>${esc(buddyGrowthNote.text)}</span>`,
    );
  // 再起動で起動時の「次の面」が選ばれていても、この戦果と同じ面・難易度へ戻す。
  const retry = () => {
    const operation = resultOperation(r, save);
    if (!operation)
      gearNotice = "前回の作戦を確認できません。出撃先を選び直してください";
    ({ stage, difficulty } = operation ?? fallbackOperation(save));
    gear();
  };
  bind("pt-result-retry", retry);
  // 次の行動は保存データだけで決める。補給券・クラウド保存・通信の結果を待たない。
  const nextStage = nextOpenStageId(save);
  const guideStep = loopGuideActive()
    ? loopStep(save, readLoopActs(save))
    : null;
  const route = firstVictoryRoute({
    normalMode: mode === "normal",
    developerMode,
    firstVictory: r.win && r.first && r.difficulty === "normal",
    stage: r.stage,
    firstBuddyChosen: save.buddies?.starterChosen === true,
    hasNextStage: nextStage !== null,
    // 武装片が足りない時は工房へ送らず、次の作戦を主ボタンにする。
    workshopNext: guideStep?.kind === "workshop" && !guideStep.upgrade.short,
  });
  if (route !== "none") {
    const primary = $("pt-result-retry");
    primary.textContent =
      route === "buddy"
        ? "最初のバディを選ぶ"
        : route === "workshop"
          ? "工房で武器を強化"
          : `次の作戦へ｜${stageLabel(nextStage!)}`;
    bind(
      "pt-result-retry",
      route === "buddy"
        ? chooseFirstBuddy
        : route === "workshop"
          ? openBaseWorkshop
          : goToNextOperation,
    );
    // 同じ面をもう一度遊ぶ道は常に残す。これを選んでも「あとで」とは記録しない。
    primary.insertAdjacentHTML(
      "afterend",
      '<button id="pt-result-ftue-original">装備変更・再出撃</button>',
    );
    bind("pt-result-ftue-original", retry);
    if (route === "workshop" && nextStage !== null) {
      // 工房を後回しにすると本人が選んだ時だけ記録する。
      primary.insertAdjacentHTML(
        "afterend",
        `<button id="pt-result-loop-later">あとで｜次の作戦 ${stageLabel(nextStage)}</button>`,
      );
      bind("pt-result-loop-later", () => {
        markLoopAct("workshop-later", save);
        goToNextOperation();
      });
    }
  }
  // 敗北は作戦キュー adv-failed の声が先に鳴るため、勝利の時だけ案内する。
  const guidedResult = route !== "none" && menuGuided();
  if (guidedResult) {
    const primary = $("pt-result-retry");
    const later = document.getElementById("pt-result-loop-later");
    const owned = new Set(allWeapons(save).map((w) => w.id));
    const loot = r.weapons.length && r.weapons.every((w) => owned.has(w.id))
      ? `初クリア時に武器を${r.weapons.length}丁獲得。今の所持状況は戦果の一覧で確認できます。`
      : "";
    const explain = (postpone: boolean) => {
      const target = postpone ? later : primary;
      const first = r.stage === 1 && route === "buddy";
      menuGuide.show({
        id: "result-" + (postpone ? "later" : route),
        title: `ST${r.stage} クリア`,
        target,
        text: first
          ? `基地と補給が開きました。${loot}「最初のバディを選ぶ」に進みましょう。`
          : `「${target?.textContent}」をタップ。${r.stage === 2 ? "育成は任意です。" : r.stage === 3 ? "工房はあとでも大丈夫です。" : ""}`,
        line: first ? "cleared" : undefined,
        alternative: later
          ? {
              label: postpone ? "工房を見る" : "あとで進む",
              show: () => explain(!postpone),
            }
          : undefined,
      });
    };
    explain(false);
    if (menuGuide.active) completeFirstGuide("result");
  } else if (r.win && hasSeen(`ftue:tutorial-run:${r.run}`)) {
    if (!hasSeen("ftue:tutorial-result")) {
      markSeen("ftue:tutorial-result");
      tutorialVoice.replace("tut2-first-clear", "tut-enemy-info");
    }
  } else if (r.win) sound.announce("result-win", `${r.run}:result`);
  if (r.win && !guidedResult) guide("result");
  announceUnlockStage();
}
function report() {
  modalCount++;
  controls.enabled = false;
  openBestiary({
    voiceVolume: sound.effectsVolume,
    controlVoice: sound,
    encounters: save.encounters,
    clearedStages: highestClearedStage(save),
    onClose: () => {
      modalCount--;
      controls.reset();
    },
  });
}
function encounter() {
  if (!world || world.anomalyTest || encounterActive || modalCount) return;
  const soldier = world.players.find((p) => p.id === "solo");
  if (!soldier || soldier.hp <= 0) return;
  for (const e of world.enemies) {
    const key = enemyReportId(e);
    if (!key || save.encounters[key] === "solo") continue;
    if (view.spawnEffects.active(e.id)) continue;
    // Let the normal renderer place an asynchronously loaded model before freezing it.
    if (e.kind === "bastion") {
      if (!view.bastion.placed(e.id) && !view.bastion.error) continue;
    } else {
      const visual = e.segments
        ? view.foundryWorms.get(e.id)
        : view.structures.get(e.kind);
      if (
        e.segments
          ? !(visual && (("view" in visual && visual.view) || visual.error))
          : !(visual && (("batch" in visual && visual.batch) || visual.error))
      )
        continue;
    }
    const pos = new T.Vector3(e.x, eye(e), e.z),
      projected = pos.clone().project(view.camera);
    if (
      !encounterVisible(
        e.kind,
        projected,
        Math.hypot(e.x - soldier.x, e.z - soldier.z),
        rayVisible(
          e,
          {
            x: view.camera.position.x,
            y: view.camera.position.y - 1.2,
            z: view.camera.position.z,
          },
          mapFor(world).blocks,
        ),
      )
    )
      continue;
    const n = structuredClone(save);
    n.encounters[key] = "solo";
    commit(n, () => {
      // A save conflict opens its own dialog without starting a cutscene.
      encounterActive = true;
      if (key === "boss" && foundryZeroActive(world))
        backgroundMusic().setBossBattle(true);
      sound.announce("anomaly-new");
      const d = dialog(
        `新たなANOMALYを確認：${names[key]}`,
        '<p>エネミーレポートに記録しました。</p><button id="pt-intro-skip">スキップして戦闘へ</button>',
      );
      d.classList.add("pt-cutscene");
      d.dataset.enemy = key;
      const title = d.querySelector("h2")!;
      const [family, variant] = names[key].split(" / ");
      title.innerHTML = `${esc(family)}${variant ? `<span class="pt-intro-variant">${esc(variant)}</span>` : ""}`;
      d.querySelector(".eyebrow")!.textContent = "ANOMALY // FIRST CONTACT";
      const oldPosition = view.camera.position.clone(),
        oldQuaternion = view.camera.quaternion.clone(),
        oldFov = view.camera.fov;
      const distance =
        e.kind === "harrow"
          ? harrowEncounterDistance(view.camera.aspect)
          : Math.max(6, (e.size ?? 1) * (e.kind === "boss" ? 12 : 5)) *
            (e.segments ? 1 : 1.35);
      const cameraPose = encounterCamera(
        view.camera.clone(),
        pos,
        view.encounterFront(e),
        distance,
        e.kind === "harrow" ? 0 : 0.14,
      );
      // Keep the rendered world frozen; only the camera moves after the bars enter.
      let elapsed = 0,
        previous = performance.now(),
        animation = 0;
      let idle: ReturnType<Renderer["encounterIdle"]>,
        idleTime = 0;
      const introPacer = new FramePacer();
      const animate = (now: number) => {
        if (!d.open) return;
        const delta = document.hidden ? 0 : Math.min(now - previous, 50);
        elapsed += delta;
        previous = now;
        const bars = Math.min(1, Math.max(0, (elapsed - 180) / 320));
        const zoom = Math.min(1, Math.max(0, (elapsed - 500) / 1200));
        const eased = zoom * zoom * (3 - 2 * zoom);
        d.style.setProperty("--intro-bars", String(bars));
        d.dataset.phase =
          elapsed < 180
            ? "freeze"
            : elapsed < 500
              ? "bars"
              : zoom < 1
                ? "zoom"
                : "text";
        const pose = cameraPose(eased);
        view.camera.position.copy(pose.position);
        view.camera.quaternion.copy(pose.quaternion);
        view.camera.fov = T.MathUtils.lerp(oldFov, 40, eased);
        view.camera.updateProjectionMatrix();
        if (zoom === 1) {
          if (!d.classList.contains("pt-cutscene-ready")) {
            idle = view.encounterIdle(e);
            d.classList.add("pt-cutscene-ready");
            d.querySelector<HTMLButtonElement>("#pt-intro-skip")!.focus({
              preventScroll: true,
            });
          } else idleTime += delta / 1000;
          idle?.update(idleTime);
        }
        if (
          !document.hidden &&
          introPacer.next(delta / 1000, view.frameRate) !== null
        )
          view.renderer.render(view.scene, view.camera);
        animation = requestAnimationFrame(animate);
      };
      d.dataset.phase = "freeze";
      animation = requestAnimationFrame(animate);
      d.querySelector<HTMLButtonElement>("#pt-intro-skip")!.onclick = () =>
        d.close();
      d.addEventListener("close", () => {
        cancelAnimationFrame(animation);
        idle?.restore();
        view.camera.position.copy(oldPosition);
        view.camera.quaternion.copy(oldQuaternion);
        view.camera.fov = oldFov;
        view.camera.updateProjectionMatrix();
        encounterActive = false;
      });
    });
    break;
  }
}
function openDeveloperEntry() {
  if (developerMode) {
    void exitDeveloperMode();
    return;
  }
  if (document.querySelector("#developer-login")) return;
  modalCount++;
  controls.enabled = false;
  openDeveloperLogin("playtest", () => {
    modalCount--;
    controls.reset();
  });
}
function editControlLayout(returnTo: () => void) {
  const weapons = ["battle", "collection"].includes(screen)
    ? world?.players[0]?.weapons
    : save
      ? soldier(save).equipped.map((id) =>
          save.inventory.find((w) => w.id === id)!,
        )
      : undefined;
  setScreen("layout");
  openLayoutEditor(
    ui,
    layout,
    (next) => {
      localStorage.setItem(LAYOUT_KEY, JSON.stringify(next));
      layout = next;
      placeControls(layout);
    },
    returnTo,
    { config: { controls, view, sound, weapons } },
  );
  ui.querySelector('[data-layout-button="revive"]')!.innerHTML =
    "<span>救急箱</span><small>1 / H</small>";
  ui.querySelector('option[value="revive"]')!.textContent = "救急箱";
}
/** 設定を開く。resume があれば、ショップから戻った音声設定を元の状態で開き直す。 */
function settingsUI(resume?: VoiceSettingsReturn) {
  const d = dialog(destinationLabel("settings"), "", "shutter", "SETTINGS");
  mountSettingsPage(d, {
    preferences,
    sound,
    voiceShop: voiceShopHost,
    openVoiceShop: openVoiceShopScreen,
    resume,
    developer: currentUnlock().entries.settingsDeveloper.open
      ? {
          label: developerMode ? "通常モードへ戻る" : "管理者モード",
          open: () => {
            d.close();
            openDeveloperEntry();
          },
        }
      : undefined,
    exportSave: () => downloadGameSave(save, mode),
    openCloud: developerMode
      ? undefined
      : () =>
          openCloudSettings(dialog, () => {
            d.close();
            loadMode("normal");
          }),
    editLayout: () => {
      const returnTo =
        screen === "gear" ? gear : () => (save ? home() : onboard());
      d.close();
      editControlLayout(returnTo);
    },
  });
  const held = developerMode ? [] : heldResults(localStorage);
  if (held.length) {
    const button = document.createElement("button");
    button.id = "pt-held-export";
    button.textContent = `保管中の戦果（${held.length}件）を書き出す`;
    button.onclick = () =>
      download(
        new Blob([JSON.stringify(held)], { type: "application/json" }),
        "swarm-front-held-results.json",
      );
    d.querySelector("#pt-save-export")?.after(button);
  }
  const developerEntry = d.querySelector<HTMLButtonElement>(
    "#pt-developer-entry",
  );
  if (developerEntry) {
    if (developerMode) {
      const note = document.createElement("p");
      note.textContent =
        "全ステージ・全敵情報・全武器レア度・アクセサリを解放。変更は再読み込みでリセットされ、通常の進行は変更しません。";
      developerEntry.after(note);
      const firstPlayEntry = document.createElement("button");
      firstPlayEntry.id = "pt-firstplay-entry";
      firstPlayEntry.textContent = "初回プレイ確認モード";
      firstPlayEntry.className = "settings-developer-entry";
      firstPlayEntry.onclick = () => {
        d.close();
        confirmAction(
          "初回プレイ確認モード",
          "<p>初めてプレイする人の導線を、完全に新規の状態で確認できます。</p><p>現在の保存データは退避して保管し、確認モードの間は一切変更しません。確認を終了すると、退避した保存データがそのまま戻ります。</p><p>確認モードは通常のプレイヤーとして起動します（管理者モードの全解放は効きません）。</p>",
          () => {
            void enterFirstPlayCheck()
              .then(() => navigateGameMenu(import.meta.env.BASE_URL, true))
              .catch((error: unknown) =>
                message(
                  error instanceof Error
                    ? error.message
                    : "確認モードを開始できませんでした。",
                ),
              );
          },
          "確認モードを開始",
        );
      };
      note.after(firstPlayEntry);
    }
  }
}

function weeklyMissionsUI() {
  openWeeklyMissions(dialog, () => {
    save = loadProgress("normal")!;
    home();
  });
}
function supplyBoxUI(initialized: boolean) {
  openSupplyBox(
    dialog,
    {
      // コインは既存の進行保存へ加える。進行の開始前は受け取れない（箱に残る）。
      addCoins: initialized
        ? (amount) => {
            const next = structuredClone(save);
            next.coins = Math.min(Number.MAX_SAFE_INTEGER, next.coins + amount);
            persistProgress(next);
            save = next;
          }
        : undefined,
    },
    updateSupplyBadge,
  );
}
function updateSupplyBadge() {
  const button = ui.querySelector<HTMLButtonElement>("#pt-supply-box");
  if (!button) return;
  const count = supplyBoxCount();
  const badge = button.querySelector<HTMLElement>(".weekly-notification")!;
  const marked = currentFtueStep(screen === "home")?.kind === "supplyBox";
  badge.textContent = String(count);
  badge.hidden = count === 0 || !marked;
  button.setAttribute(
    "aria-label",
    count && marked ? `支給ボックス、未受取${count}件` : "支給ボックス",
  );
}
function updateWeeklyBadge() {
  const button = ui.querySelector<HTMLButtonElement>("#pt-weekly-missions");
  if (!button) return;
  // This is a local display hint; rewards still use the server's week and ledger.
  let count = 0;
  try {
    const weekly = loadProgress("normal")?.weekly;
    if (weekly?.week === japanWeek(Date.now()))
      count = WEEKLY_MISSIONS.filter(
        (mission) =>
          weekly[mission.kind].length >= mission.target &&
          !weekly.claimed.includes(mission.id),
      ).length;
  } catch {
    /* Keep the title usable when save recovery is required. */
  }
  const badge = button.querySelector<HTMLElement>(".weekly-notification")!;
  badge.textContent = String(count);
  badge.hidden = count === 0;
  button.setAttribute(
    "aria-label",
    count ? `週間ミッション、受取可能な報酬${count}件` : "週間ミッション",
  );
}
let buddyCareDayTimer: ReturnType<typeof setTimeout> | undefined;
function updateBuddyCareBadge() {
  clearTimeout(buddyCareDayTimer);
  const button = ui.querySelector<HTMLButtonElement>("#pt-buddy-care");
  if (!button) return;
  let buddies = save?.buddies;
  if (mode === "normal") {
    try {
      buddies = loadProgress("normal")?.buddies ?? buddies;
    } catch {
      // 保存の復旧が必要なときもタイトルを開けるようにする。
    }
  }
  const now = Date.now();
  const due = orihaCareDue(buddies, now);
  button.querySelector<HTMLElement>(".weekly-notification")!.hidden = !due;
  button.setAttribute("aria-label", due ? "お世話、今日はまだ" : "お世話");
  buddyCareDayTimer = setTimeout(updateBuddyCareBadge, nextJapanDay(now) - now);
}
function generator() {
  if (mode !== "test") return;
  const d = dialog(
    "TEST DATA 指定生成",
    `<label>武器 <select id="pt-gen-kind">${Object.keys(WEAPONS)
      .map((k) => `<option value="${k}">${k}</option>`)
      .join(
        "",
      )}</select></label><label>レア <select id="pt-gen-rarity">${GRADES.map((r, i) => `<option value="${i}">${r}</option>`).join("")}</select></label>${VARIANCE_KEYS.map((k) => `<label>${k} 補正% <input data-variance="${k}" type="number" min="-10" max="20" step="1" value="0"></label>`).join("")}<button id="pt-gen-weapon">武器を生成</button><label>アクセサリ <select id="pt-gen-accessory">${Object.entries(
      ACCESSORY_NAMES,
    )
      .map(([k, v]) => `<option value="${k}">${v}</option>`)
      .join(
        "",
      )}</select></label><label>R <input id="pt-gen-accessory-rarity" type="number" min="1" max="6" value="1"></label><button id="pt-gen-accessory-add">アクセサリを生成</button>`,
  );
  d.querySelector<HTMLButtonElement>("#pt-gen-weapon")!.onclick = () => {
    try {
      const n = structuredClone(save),
        v = Object.fromEntries(
          [...d.querySelectorAll<HTMLInputElement>("[data-variance]")].map(
            (e) => [e.dataset.variance, Number(e.value)],
          ),
        ) as Variances,
        w = makeWeapon(
          `test-${crypto.randomUUID()}`,
          (d.querySelector("#pt-gen-kind") as HTMLSelectElement).value as Kind,
          Number(
            (d.querySelector("#pt-gen-rarity") as HTMLSelectElement).value,
          ),
          v,
          true,
          n.serial++,
        );
      const same = n.inventory.filter((a) => a.kind === w.kind).length;
      if (same < 16 && n.inventory.length < 160) n.inventory.push(w);
      else n.pending.push(w);
      commit(n, () => {
        d.close();
        armory();
      });
    } catch (e) {
      message((e as Error).message);
    }
  };
  d.querySelector<HTMLButtonElement>("#pt-gen-accessory-add")!.onclick = () => {
    const rarity = Number(
      (d.querySelector("#pt-gen-accessory-rarity") as HTMLInputElement).value,
    );
    if (!Number.isInteger(rarity) || rarity < 1 || rarity > 6) return;
    const n = structuredClone(save);
    n.accessories.push({
      id: `test-accessory-${n.serial++}`,
      kind: (d.querySelector("#pt-gen-accessory") as HTMLSelectElement)
        .value as AccessoryKind,
      rarity,
      locked: false,
      testData: true,
    });
    commit(n, () => {
      d.close();
      accessories();
    });
  };
}
function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob),
    a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
async function shareWeapon(w: StoredWeapon) {
  try {
    const { shareImage } = await import("./weapon-sharing");
    await shareImage(w);
  } catch (e) {
    message((e as Error).message);
  }
}
let previous = performance.now(),
  accumulator = 0,
  anomalyFps = 60,
  anomalyFrameWasActive = false;
document.addEventListener("visibilitychange", () => {
  anomalyFrameWasActive = false;
});
function frame(now: number) {
  requestAnimationFrame(frame);
  const frameMs = Math.max(0, now - previous);
  previous = now;
  const dt = Math.min(0.1, frameMs / 1000);
  if (renderLayoutTraining(dt)) return;
  const active = !document.hidden && !paused && !modalCount && !saving;
  const anomalyBattle = active && screen === "battle" && world?.anomalyTest;
  if (anomalyBattle && anomalyFrameWasActive && frameMs > 0) {
    anomalyFps = anomalyFps * 0.9 + Math.min(240, 1000 / frameMs) * 0.1;
    anomalyTestRecordFrame(world!, frameMs);
  }
  anomalyFrameWasActive = Boolean(anomalyBattle);
  const local = tutorialStage ? "training" : "solo";
  controls.enabled =
    active &&
    (screen === "battle" ||
      screen === "collection" ||
      tutorialStage?.canControl === true);
  controls.setScopeAvailable(controls.enabled && !!world?.players[0]?.hp);
  if (controls.enabled && (controls.input.fire || controls.scoped))
    dismissSortie();
  buddySkill.update(
    screen === "battle" ? world : null,
    "solo",
    controls.enabled,
  );
  updateScopeButtons(layout, {
    visible: controls.enabled,
    available: controls.scopeAvailable,
    scoped: controls.scoped,
  });
  $("scope-overlay").hidden = !controls.scoped;
  if (tutorialStage) {
    $("controls").hidden = hud.hidden = !tutorialStage.canControl;
    tutorialStage.frame(dt, active);
  } else if (active && world && screen === "battle") {
    accumulator += dt;
    while (
      accumulator >= 0.05 &&
      world.phase === "battle" &&
      world.players[0].hp > 0
    ) {
      const input = controls.read();
      if (input.revive) useMedkit(world);
      const p = world.players[0];
      const hp = p.hp,
        kills = p.kills;
      step(world, { solo: input });
      raisingTick(world);
      if (firstBattleVoice && firstBattleVoice.run === world.run) {
        if (!firstBattleVoice.killed && p.kills > kills) {
          firstBattleVoice.killed = true;
          markSeen("ftue:tutorial-kill");
          tutorialVoice.say("tut2-first-kill");
        }
        if (!firstBattleVoice.hurt && p.hp < hp) {
          firstBattleVoice.hurt = true;
          markSeen("ftue:tutorial-hurt");
          tutorialVoice.say("tut2-first-hurt");
        }
      }
      accumulator -= 0.05;
    }
    if (world.defense) {
      const ledger = save.dailyDefense;
      const fresh = (world.pending.solo as NewWeapon[]).filter(
        (w) => !ledger?.collected.includes(w.id),
      );
      if (fresh.length && !commit(collectDefense(save, world.run, fresh)))
        return;
      if (world.phase === "victory" || world.phase === "defeat") finishDaily();
    } else if (world.anomalyTest) {
      if (anomalyTestResultReady(world)) showAnomalyTestResult();
    } else if (world.phase === "victory") victory();
    else if (world.players[0].hp <= 0) defeatChoice();
  } else if (active && world && screen === "collection") {
    const before = world.pending.solo.length,
      beforePowder = world.solo!.powderCollected ?? 0;
    collectionStep(world, controls.read(), dt);
    const powder = (world.solo!.powderCollected ?? 0) - beforePowder;
    if (world.pending.solo.length > before || powder)
      commit(
        appendCollected(
          save,
          world.pending.solo.slice(before) as NewWeapon[],
          powder,
        ),
      );
    if (world.solo!.collection >= 10 && !saving) endCollection();
  } else accumulator = 0;
  if (world && screen === "battle") {
    const foundry = foundryZeroActive(world);
    backgroundMusic().setBossBattle(
      foundry && Boolean(world.anomalyTest || save.encounters.boss === "solo"),
    );
  }
  if (world && ["battle", "collection"].includes(screen)) {
    const p = world.players[0],
      s = world.solo!,
      cfg = settings(s.stage, s.difficulty, world.campaignPlan),
      warn =
        s.waveCompleteAt !== null && world.wave < stageFor(world).waves.length
          ? cfg.waveWait[world.wave - 1] - (world.time - s.waveCompleteAt)
          : Infinity;
    const anomalyLabels = world.anomalyTest
      ? {
          mission: "テスト出撃",
          detail:
            anomalyTestUi?.anomalyTestHudDetail(
              world,
              Math.round(anomalyFps),
            ) ?? "",
          weapon:
            world.anomalyTest.loadout === "armory" ? "兵舎装備" : "基準装備",
          help: "WASD 移動 · マウス 照準/射撃 · R 装填 · Q 切替 · SPACE 回避 · ESC 一時停止",
        }
      : undefined;
    buddyGuide(world);
    if (screen === "battle") battleReminder(world, warn);
    renderSortieHud(
      hud,
      hudMarkup(
        world,
        "solo",
        [
          p.swapCd > 0 ? "切替中" : "",
          s.branchReached ? "クリアで分岐解放" : "",
          s.powderCollected ? `武装片 +${s.powderCollected}（勝利時）` : "",
          warn <= 10 ? `増援まで ${Math.ceil(warn)}秒` : "",
          battleCaption.current,
        ]
          .filter(Boolean)
          .join(" · "),
        maxHp(world),
        world.defense
          ? `防衛 ${Math.max(0, Math.ceil(world.defense.duration - world.time))}秒 · 武器庫 ${Math.ceil(world.defense.armory.hp)} / ${world.defense.maxHp}`
          : s.waveCompleteAt !== null && Number.isFinite(warn)
            ? `次波まで ${Math.max(0, Math.ceil(warn))}秒`
            : undefined,
        anomalyLabels,
        view.delayedHp,
      ),
    );
    if (active && screen === "battle") startSortieHudSettle(world.run);
    if (screen === "battle" && !world.defense && warn > 0 && warn <= 10)
      sound.announce("wave-incoming", `${world.run}:incoming:${world.wave}`);
    updateCooldowns(world, "solo", true);
    const med = $("revive") as HTMLButtonElement;
    med.disabled = !s.medkit || p.hp <= 0 || p.hp >= maxHp(world);
    setControlMarkup(
      med,
      `<span>救急箱</span><small>${s.medkit ? "1 / H" : "使用済み"}</small>`,
    );
    med.setAttribute(
      "aria-label",
      s.medkit ? "救急箱で全快" : "救急箱 使用済み",
    );
    hud.querySelector(".pc-help")!.textContent =
      "WASD 移動 · マウス 照準/射撃 · R 装填 · Q 切替 · SPACE 回避 · F ジャンプ · H 救急箱";
    minimap.draw(world, "solo", controls.input.yaw, now);
  }
  sound.update(
    world,
    local,
    controls.input.yaw,
    active && (screen === "battle" || tutorialStage?.playing === true),
  );
  const rendered =
    !encounterActive &&
    view.render(
      world,
      local,
      dt,
      controls.input.yaw,
      controls.input.pitch,
      undefined,
      active &&
        (screen === "battle" ||
          screen === "collection" || screen === "field-defeat" ||
          tutorialStage?.playing === true),
      controls.scoped,
      controls.aiming,
      true, false, screen === "field-defeat",
    );
  // Only what both the picture and the sound have taken is retired, so an
  // introduction that skips drawing keeps its events for the next frame.
  if (world)
    retireEvents(
      world,
      Math.min(view.consumed(world.run), sound.consumed(world.run)),
    );
  // A new spawn must exist in the scene before the camera freezes for its introduction.
  if (rendered && active && screen === "battle" && !encounterActive)
    encounter();
}

const $ = (id: string) => document.getElementById(id)!;
const esc = (v: unknown) =>
  String(v).replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );
const developerMode = developerAuthorized && developerRequested;
const developerVoiceData = developerMode
  ? new Map<string, string>()
  : undefined;
const voiceStorage = developerVoiceData && {
  getItem: (key: string) =>
    developerVoiceData.get(key) ?? localStorage.getItem(key),
  setItem: (key: string, value: string) =>
    void developerVoiceData.set(key, value),
};
const ui = $("ui"),
  hud = $("hud"),
  controls = new Controls(),
  view = new Renderer($("world") as HTMLCanvasElement, 120),
  sound = new Sound(undefined, voiceStorage),
  minimap = new Minimap();
const tutorialVoice = new TutorialVoice(sound);
const menuGuide = new MenuGuide(sound, tutorialVoice);
function menuGuided() {
  return (
    mode === "normal" &&
    !developerMode &&
    !sampleMenus &&
    menuGuide.available &&
    loopGuideActive()
  );
}
let firstTitleOpening = false;
let tutorialStage: TutorialStage | undefined;
let firstBattleVoice:
  { run: string; killed: boolean; hurt: boolean } | undefined;
const buddySkill = attachBuddySkill(controls, sound, () =>
  placeControls(layout),
);
let activeBuddyMenu: ReturnType<typeof mountGameBuddyMenu> | undefined;
let activeSupplyMenu: ReturnType<typeof mountSupplyMenu> | undefined;
/** 最初のバディを選んだ後、次の作戦の出撃準備へ進むか。バディ画面を離れたら解除する。 */
let ftueRouteToNext = false;
let buddyGrowthNote: { run: string; text: string } | undefined;
document.body.classList.add("playtest");
void document.fonts.load('700 32px "Rajdhani"').catch(() => {});
let mode: SaveMode = "normal",
  save!: ProgressSave,
  world: World | null = null,
  screen = "home",
  stage = 1,
  difficulty: Difficulty = "normal",
  paused = false,
  modalCount = 0,
  loadingGeneration = 0,
  notice = "",
  saving: ProgressSave | undefined,
  retryAfter: (() => void) | undefined;
const voiceShopHost: VoiceShopHost = {
  voiceStorage: voiceStorage ?? localVoiceStorage(),
  getVoiceCoins: () => save?.coins ?? 0,
  auditionVoice: (role, voice, onProgress) =>
    sound.auditionVoice(role, voice, onProgress),
  purchaseVoice: (voice) =>
    purchaseVoice(
      voice,
      () => {
        if (!save || saving) throw Error("攻略の保存を確認してください。");
        return save;
      },
      (next) => {
        persistCampaignProgress(next);
        save = next;
      },
      voiceStorage,
    ),
};
const retryKey = developerMode
  ? "swarm-front-developer-retry"
  : "swarm-front-playtest-retry";
const sampleMenus =
  developerMode &&
  new URLSearchParams(location.search).get("menuSample") === "1";

function currentUnlock() {
  return currentCampaignUnlock(save, { developerMode, mode });
}

function currentFtueStep(initialized: boolean) {
  if (developerMode || mode !== "normal") return undefined;
  return nextFtueStep(initialized ? save : null, {
    supplyBoxClaimable: initialized && supplyBoxCount() > 0,
  });
}
let gearOrganizing = false;
let selectedGearSlot = 0;
let armoryKind: Family | "all" | null = null;
const weaponGenres: Record<Family, string> = FAMILY_NAMES;
let filter = "all",
  sort = "acquired",
  rarityFilter = "all",
  favoritesOnly = false,
  checked = new Set<string>(),
  listScroll = 0,
  perfScroll = 0,
  encounterActive = false,
  loadReady = false;
let anomalyTestUi: typeof import("./anomaly-test") | undefined;
const adSession = new RewardedAdSession();
const names = ENEMY_REPORT_NAMES;
const preferences = createPlaytestPreferences(controls, sound, view, minimap);
installZoomGuard();
function pauseCurrentScreen() {
  if (tutorialStage) tutorialStage.pause();
  else pause();
}
installLandscapeGuard(pauseCurrentScreen);
let layout = defaultLayout();
try {
  layout = parseLayout(localStorage.getItem(LAYOUT_KEY));
} catch {
  /* Keep default controls if old layout is unreadable. */
}
placeControls(layout);
window.addEventListener("resize", () => {
  view.resize();
  placeControls(layout);
});
window.addEventListener("blur", pauseCurrentScreen);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) pauseCurrentScreen();
});
document.addEventListener(
  "click",
  () => {
    sound.unlock();
    tutorialVoice.resume();
  },
  true,
);
$("pause").innerHTML = pauseButtonMarkup;
$("pause").onclick = pauseCurrentScreen;
document.addEventListener("keydown", (e) => {
  if (tutorialStage) {
    if (e.code === "KeyH" && !e.repeat) tutorialStage.heal();
    if (e.code === "Escape") tutorialStage.pause();
    return;
  }
  if (
    e.code === "KeyH" &&
    screen === "battle" &&
    !paused &&
    !modalCount &&
    world
  )
    useMedkit(world);
  if (e.code === "Escape" && screen === "battle") pause();
});
function bind(id: string, fn: () => void) {
  const e = document.getElementById(id);
  if (e)
    e.onclick = () => {
      try {
        return fn();
      } catch (error) {
        message((error as Error).message);
      }
    };
}
function message(text: string) {
  notice = text;
  const node = ui.querySelector(".pt-status");
  if (node) node.textContent = text;
  else dialog("お知らせ", `<p>${esc(text)}</p>`);
}
function dialog(
  title: string,
  content: string,
  motion: "screen" | "riser" | "shutter" = "screen",
  /** 見出しの上の分類（R3-2）。指定が無い補助ダイアログは SYSTEM。 */
  eyebrow = "SYSTEM",
) {
  modalCount++;
  controls.enabled = false;
  // Native dialogs need a free pointer, including first encounters while firing.
  if (document.pointerLockElement) document.exitPointerLock();
  const d = menuDialog(esc(title), content, eyebrow, motion);
  d.addEventListener("close", () => {
    modalCount--;
    controls.reset();
  });
  return d;
}
function confirmAction(
  title: string,
  content: string,
  action: () => void,
  /** 結果が分かる名前（R5-1）。「確定」だけにしない。 */
  confirmLabel: string,
  danger = false,
) {
  const d = dialog(title, content, "riser");
  // R5-1 共通の確認部品：本文 → 下部アクション（右から 確定／キャンセル）。
  // 長い素材・報酬一覧の外（本文の下）に置き、短い横画面でも見失わない。
  const { confirm } = mountConfirmActions(d, {
    confirmLabel,
    confirmId: "pt-confirm",
    cancelId: "pt-cancel",
    danger,
  });
  confirm.onclick = () => {
    d.close();
    try {
      action();
    } catch (e) {
      message((e as Error).message);
    }
  };
  return d;
}
/** 読み込んだ保存が属する履歴の印。未保存の戦果を、別の進行へ合流させないために控えへ添える。 */
let saveEpoch: string | null = null;
function captureSaveEpoch(loaded: ProgressSave | null) {
  if (developerMode || mode !== "normal" || !loaded) return null;
  const epoch = ensureSaveEpoch(localStorage, newSaveKey("normal"));
  // 読んだ後に置き換わった保存の印を、読んだ保存のものとして覚えない。
  return loadProgress("normal")?.revision === loaded.revision ? epoch : null;
}
const exportUnsaved = (journal: string) =>
  download(
    new Blob([journal], { type: "application/json" }),
    "swarm-front-unsaved-result.json",
  );
/** 起動時に反映できなかった控えを知らせる。今の保存での続行は止めない。 */
function showPendingOutcome(
  outcome: PendingOutcome,
  resume?: HTMLDialogElement,
) {
  if (outcome.kind !== "held" && outcome.kind !== "failed") return;
  const failed = outcome.kind === "failed";
  const kept = outcome.kind === "held" && outcome.stored;
  const content = `<div id="pt-pending-outcome"><p role="status">${esc(outcome.reason)}</p><p>${
    failed
      ? "戦果はまだ反映していません。控えはこのタブに残っています。"
      : `この戦果は反映していません。今の保存は変えていません。${kept ? "控えはこの端末に保管しました。設定からも書き出せます。" : "控えを端末へ保管できなかったため、このタブに残しています。"}`
  }${kept ? "" : "タブを閉じる前に書き出してください。"}</p><button id="pt-export-unsaved">未保存データの控えを書き出す</button>${failed && !resume ? '<button id="pt-retry-recovery">復元を再試行</button>' : ""}</div>`;
  // 再開後に別のダイアログが残って操作を塞がないよう、同じ案内にまとめる。
  const d = resume ?? dialog("未保存の戦果", content);
  if (resume)
    resume
      .querySelector(".menu-dialog-body")!
      .insertAdjacentHTML("beforeend", content);
  d.querySelector<HTMLButtonElement>("#pt-export-unsaved")!.onclick = () =>
    exportUnsaved(outcome.journal);
  if (failed && !resume)
    d.querySelector<HTMLButtonElement>("#pt-retry-recovery")!.onclick = () => {
      d.close();
      loadMode("normal");
    };
}
function showSaveConflict(base: ProgressSave, pending: ProgressSave) {
  // 勝利の保存が重なった時は回収時間を開けないため、残ったドロップも控えに含める。
  pending = withRemainingDrops(pending);
  saving = pending;
  paused = true;
  controls.enabled = false;
  controls.reset();
  const hasResult =
    !!pending.result &&
    JSON.stringify(base.result) !== JSON.stringify(pending.result);
  const recovery: PendingResult = {
    base,
    pending,
    issued: { key: newSaveKey("normal"), epoch: saveEpoch },
  };
  const journal = JSON.stringify(recovery);
  // 置けなければ戦果はこの画面にだけある。前の控えは消さずに残っている。
  const retained =
    hasResult && stashPendingResult(recovery, sessionStorage, localStorage);
  const d = dialog(
    "保存データが更新されています",
    `<div id="pt-save-conflict"><p role="status">${hasResult ? "未保存の戦果を、最新の武器庫へ重複しないよう反映します。" : "別の保存更新を検出しました。最新のデータを読み込み、操作をやり直せます。"}</p>${hasResult ? '<button id="pt-recover-result">戦果を最新の保存へ反映</button>' : '<button id="pt-reload-save">最新の保存で再開</button>'}<button id="pt-export-unsaved">未保存データの控えを書き出す</button>${hasResult && !retained ? "<p>このタブの控えを保存できませんでした。反映が済むまで画面を閉じず、先に控えを書き出してください。</p>" : ""}</div>`,
  );
  let completed = false;
  const status = d.querySelector('[role="status"]')!;
  const main = d.querySelector<HTMLButtonElement>(
    hasResult ? "#pt-recover-result" : "#pt-reload-save",
  )!;
  /** 最新の保存で画面を開き直す。開けた後にだけ、この案内を閉じる。 */
  const resumeWith = (latest: ProgressSave | null, text: string) => {
    if (!latest) throw new Error("最新の保存が見つかりません。");
    save = latest;
    saveEpoch = captureSaveEpoch(latest);
    saving = undefined;
    retryAfter = undefined;
    paused = false;
    notice = text;
    try {
      home();
    } catch (error) {
      saving = pending;
      paused = true;
      throw error;
    }
    completed = true;
    d.close();
  };
  const attempt = (action: () => void) => () => {
    try {
      action();
    } catch (error) {
      status.textContent = (error as Error).message;
    }
  };
  /** 適用しなかった戦果。保管か書き出しが済むまで、続行で失わせない。 */
  const continueWithout = (reason: string, kept: boolean) => {
    status.textContent = `${reason}この戦果は反映せず、今の保存は変えていません。${kept ? "控えはこの端末に残しました。" : "控えを端末へ保管できません。先に書き出してください。"}`;
    main.textContent = "最新の保存で続ける";
    main.disabled = !kept;
    main.onclick = attempt(() =>
      resumeWith(
        loadProgress("normal"),
        "最新の保存を読み込みました。未保存の戦果は反映していません。",
      ),
    );
  };
  d.querySelector<HTMLButtonElement>("#pt-export-unsaved")!.onclick = () => {
    exportUnsaved(journal);
    main.disabled = false;
  };
  const resume = attempt(() => {
    if (!hasResult) {
      resumeWith(
        loadProgress("normal"),
        "最新の保存を読み込みました。操作をやり直してください。",
      );
      return;
    }
    const outcome = settleJournal(journal, localStorage);
    if (outcome.kind === "failed") throw new Error(outcome.reason);
    // 復旧の後は戦果画面を通らないため、解放の説明は次の出撃準備で見せる。
    if (outcome.kind === "recovered")
      oweRecoveredUnlocks(outcome.save, outcome.base);
    // 前の戦果の控えが残っている時は、それを消さない。
    if (
      (outcome.kind === "recovered" ||
        (outcome.kind === "held" && outcome.stored)) &&
      pendingJournal(sessionStorage) === journal
    )
      forgetPendingResult(sessionStorage);
    if (outcome.kind === "recovered")
      resumeWith(outcome.save, "未保存の戦果を反映しました。");
    else if (outcome.kind === "held")
      continueWithout(outcome.reason, outcome.stored || retained);
  });
  main.onclick = resume;
  if (hasResult) {
    d.querySelector(".dialog-close")?.remove();
    d.addEventListener("cancel", (event) => event.preventDefault());
  } else
    d.addEventListener("close", () => {
      if (!completed) resume();
    });
}
function persistCampaignProgress(next: ProgressSave) {
  if (developerMode) validateProgress(next);
  else persistProgress(next);
}
function commit(next: ProgressSave, after: () => void = () => {}) {
  if (saving) return false;
  next = queueOrihaCelebration(save, next);
  try {
    persistCampaignProgress(next);
  } catch (e) {
    if (e instanceof SaveConflictError) {
      showSaveConflict(save, next);
      return false;
    }
    saving = next;
    retryAfter = after;
    controls.enabled = false;
    const d = dialog(
      "保存を再試行",
      `<p>${esc((e as Error).message)}</p><button id="pt-save-retry">保存を再試行</button>`,
    );
    d.querySelector(".dialog-close")?.remove();
    d.addEventListener("cancel", (e) => e.preventDefault());
    d.querySelector<HTMLButtonElement>("#pt-save-retry")!.onclick = () => {
      const n = saving!,
        a = retryAfter!;
      saving = undefined;
      retryAfter = undefined;
      d.close();
      commit(n, a);
    };
    return false;
  }
  save = next;
  // 印の初回書込みに失敗していても、保存できた時に付け直す。以後の控えを履歴不明にしない。
  saveEpoch ??= captureSaveEpoch(save);
  if (world && next.receipts.includes(world.run)) discardCheckpoint();
  after();
  checkpointNow();
  return true;
}
let releaseRewardDetails: (() => void) | undefined;
let releaseSupplyVoice: (() => void) | undefined;
const previousMenus: { screen: string; family: Family | "all" | null }[] = [];
let returningToMenu = false;
/** ショップへ入った入口が音声設定のときだけ持つ戻り文脈。 */
let shopReturn: VoiceSettingsReturn | undefined;
function navigateCampaignMenu(destination: MenuDestination) {
  // The workshop reads and saves directly. Refresh its owner before a drawer exit.
  if (mode === "normal" && ui.querySelector(".weapon-workshop")) {
    save = loadProgress("normal") ?? save;
  }
  if (!campaignMenuUnlocked(destination, currentUnlock()))
    return save ? home() : onboard();
  if (destination === "settings") return settingsUI();
  if (destination === "title") return save ? home() : onboard();
  enterMenu(() => {
    if (destination === "armory") armoryKind = "all";
    const routes = {
      base,
      gear,
      armory,
      workshop: openBaseWorkshop,
      supply,
      voiceShop: () => openVoiceShopScreen(),
      report,
    };
    routes[destination]();
  });
}
function backToMenu() {
  // 設定の音声設定から入ったショップは、入口の画面へ戻したうえで音声設定を開き直す。
  const voiceSettings = screen === "voiceShop" ? shopReturn : undefined;
  shopReturn = undefined;
  const previous = previousMenus.pop();
  const routes: Record<string, () => void> = {
    home,
    base,
    gear,
    armory,
    workshop: openBaseWorkshop,
    buddy,
    growth,
    accessories,
    supply,
    voiceShop: () => openVoiceShopScreen(),
  };
  if (previous?.screen === "armory") armoryKind = previous.family;
  returningToMenu = true;
  try {
    (routes[previous?.screen ?? ""] ?? home)();
  } finally {
    returningToMenu = false;
  }
  if (voiceSettings) settingsUI(voiceSettings);
}
function setScreen(next: string) {
  if (screen === "field-defeat" && next !== screen) {
    cancelFieldDefeat?.(); cancelFieldDefeat = undefined;
  }
  menuGuide.leave();
  clearTimeout(buddyCareDayTimer);
  if (tutorialStage && next !== "tutorial-stage") {
    tutorialStage.dispose();
    tutorialStage = undefined;
    world = null;
    sound.soldierVoiceEnabled = true;
  }
  releaseRewardDetails?.();
  releaseRewardDetails = undefined;
  activeBuddyMenu?.destroy();
  activeBuddyMenu = undefined;
  activeSupplyMenu?.destroy();
  activeSupplyMenu = undefined;
  releaseSupplyVoice?.();
  releaseSupplyVoice = undefined;
  if (next !== screen) {
    if (["home", "intro", "battle", "loading", "choice"].includes(next))
      previousMenus.length = 0;
    else if (
      !returningToMenu &&
      [
        "home",
        "base",
        "gear",
        "armory",
        "workshop",
        "buddy",
        "supply",
        "voiceShop",
        "growth",
        "accessories",
      ].includes(screen)
    )
      recordMenuHistory(previousMenus, { screen, family: armoryKind }, next);
    cancelOperationCue();
    if (next === "battle") {
      showOperationCue("adv-sortie", { key: `${world?.run}:sortie` });
      if (!firstBattleVoice || firstBattleVoice.run !== world?.run)
        sound.announce(
          world?.defense ? "daily-sortie" : "adv-sortie",
          `${world?.run}:sortie`,
        );
    } else if (next === "collection") {
      showOperationCue("adv-complete", { key: `${world?.run}:complete` });
      // 回収時間の案内（G4 の既存 stage-clear）。作戦達成の声と1本の枠を取り合うため、こちらを鳴らす。
      sound.announce("stage-clear", `${world?.run}:complete`);
    } else if (next === "result" && save?.result?.win === false && explicitResultCue === save.result.run) {
      explicitResultCue = undefined;
      showOperationCue("adv-failed", { key: `${save.result.run}:failed` });
      sound.announce("adv-failed", `${save.result.run}:failed`);
    }
  }
  backgroundMusic().setScreen(next, save?.result?.win === true, world);
  queueMicrotask(() => {
    enhanceGameSelects(ui, "#pt-difficulty, #pt-bulk-grade");
    enhanceGameSelects(ui, "#pt-stage", (option, button) =>
      renderStageOption(save, option, button),
    );
  });
  if (document.pointerLockElement) document.exitPointerLock();
  if (next !== "buddy") ftueRouteToNext = false;
  if (next !== "gear") gearOrganizing = false;
  if (next !== "battle") battleCaption.clear();
  if (screen === "buddy" && save?.buddies?.starterChosen)
    completeFirstGuide("buddy-menu");
  if (next !== "armory") armoryKind = null;
  screen = next;
  document.body.classList.toggle(
    "tutorial-stage-active",
    next === "tutorial-stage",
  );
  document.body.dataset.screen =
    next === "home" || next === "intro"
      ? "title"
      : next === "collection" || next === "daily-cinematic"
        ? "stage-clear"
        : next === "tutorial-stage" || next === "field-defeat"
          ? "battle"
          : next;
  controls.reset();
  controls.enabled = false;
  hud.hidden = true;
  $("controls").hidden = true;
  $("minimap").hidden = true;
  $("pause").hidden = true;
  $("scope-overlay").hidden = true;
  ui.hidden = false;
  ui.classList.remove("pt-clear");
  document
    .querySelectorAll(".pt-battle-button,.pt-fade")
    .forEach((e) => e.remove());
}
function header(title: string, body: string, nav = true) {
  setScreen(screen);
  const eyebrow =
    screen === "gear"
      ? "LOADOUT / SOLO"
      : screen === "base"
        ? "BASE"
        : screen === "buddy"
          ? "BASE / BUDDY"
          : screen === "armory"
            ? "BASE / ARSENAL"
            : screen === "growth"
              ? "BASE / PERSONNEL"
              : screen === "accessories"
                ? "BASE / EQUIPMENT"
                : screen === "supply"
                  ? "BASE / SUPPLY"
                  : screen === "voiceShop"
                    ? "SHOP / VOICE"
                    : "OPERATION / RESULTS";
  const panel =
    screen === "gear" ? "gear" : screen === "result" ? "result" : "armory";
  const cardDestination = menuCardForDestination(screen, armoryKind);
  ui.innerHTML = `<section class="panel ${panel} field-panel menu-screen pt-screen"${cardDestination ? ` data-menu-card-destination="${cardDestination}"` : ""}><header class="menu-header"><div><div class="eyebrow">${eyebrow}${developerMode ? " · 管理者モード" : mode === "test" ? " · TEST DATA" : ""}</div><h1>${esc(title)}</h1></div><nav>${sampleMenus && nav ? '<button id="pt-home">サンプル終了</button>' : ""}</nav></header><p class="pt-status" role="status">${esc(notice)}</p>${["base", "armory", "growth", "accessories"].includes(screen) ? resourceWallet(save) : ""}${body}</section>`;
  bindResourceHelp(ui, dialog);
  if (sampleMenus && nav)
    bind("pt-home", () => {
      const url = new URL(location.href);
      url.searchParams.delete("menuSample");
      location.href = url.href;
    });
}

function loadMode(next: SaveMode) {
  if (developerMode) {
    mode = "test";
    save = sampleMenus ? menuSamples() : developerProgress();
    if (sampleMenus) gear();
    else home();
    return;
  }

  mode = next;
  try {
    sessionStorage.setItem("swarm-front-playtest-mode", mode);
    let found = loadProgress(mode);
    saveEpoch = captureSaveEpoch(found);
    let unsaved: PendingOutcome = { kind: "none" };
    // 既存のプレイヤーには訓練の誘いと初回ガイドを自動で出さない（判断点5）。
    if (mode === "normal") {
      ensureTutorialFlags(!!found);
      // 控えで何が起きても、読めている保存での起動は止めない。
      unsaved = settlePendingResult(
        sessionStorage,
        localStorage,
        // 復元した戦果は戦果画面を通らない。解放の説明は次の出撃準備で見せる。
        oweRecoveredUnlocks,
      );
      if (unsaved.kind === "recovered") {
        found = unsaved.save;
        notice = "未保存だった戦果を復元しました。";
      }
      migrateTutorialFlags(hasClearedNormalStage(found));
      let frontRuns = 0;
      try {
        frontRuns = readFrontProgress(localStorage).progress.runs;
      } catch {
        /* Storage failures use the same session-only record as F1. */
      }
      migrateC7Terminal(!!found, frontRuns > 0, highestClearedStage(found));
      firstTitleOpening =
        !developerRequested &&
        !found &&
        !hasSeen("ftue:unlock:all") &&
        !hasSeen("ftue:start") &&
        !hasSeen("training") &&
        !hasSeen("offer") &&
        !new URLSearchParams(location.search).has("menu");
    }
    if (!found) {
      onboard();
      showPendingOutcome(unsaved);
      return;
    }
    // 武器の繰り上げでも進行の版が変わるので、中断が有効な間は先に保存しない。
    let checkpoint: BattleCheckpoint | null = null;
    let checkpointError = "";
    if (
      found.result?.choice !== "pending" &&
      found.dailyDefense?.state !== "active"
    ) {
      try {
        checkpoint = readBattleCheckpoint(found);
      } catch (error) {
        checkpointError = (error as Error).message;
      }
    }
    save = checkpoint ? found : promoteWaiting(found, localStorage);
    // 通常起動の出撃先はロビーの「次の作戦」と揃える。中断再開・再試行は後で上書きする。
    stage = bootStageId(save);
    if (save.dailyDefense?.state === "active") {
      const interrupted = settleDefense(
        save,
        save.dailyDefense.run,
        "interrupted",
        0,
        1,
        Math.random,
      );
      if (
        !commit(interrupted, () => {
          notice =
            "中断した防衛作戦の保証武器と保存済み戦利品を保持しています。";
        })
      )
        return;
    }
    if (checkpoint) {
      home();
      offerBattleResume(checkpoint, unsaved);
      return checkpoint;
    }
    home();
    showPendingOutcome(unsaved);
    if (checkpointError) message(checkpointError);
  } catch (e) {
    setScreen("blocked");
    const unsavedJournal = pendingJournal(sessionStorage);
    ui.innerHTML = `<section class="pt-screen"><h1>保存を読めません</h1><p>${esc((e as Error).message)}</p><p>上書きは停止しています。</p><button id="pt-export">保存を書き出す</button>${unsavedJournal ? '<p>未保存の戦果の控えが残っています。書き出して保管できます。保存できる状態になったら再試行してください。</p><button id="pt-export-unsaved">未保存の戦果を書き出す</button><button id="pt-retry-recovery">復元を再試行</button>' : ""}</section>`;
    bind("pt-export", () =>
      download(
        new Blob([localStorage.getItem(newSaveKey(mode)) ?? ""]),
        `progression-${mode}.json`,
      ),
    );
    if (unsavedJournal) {
      bind("pt-export-unsaved", () => exportUnsaved(unsavedJournal));
      bind("pt-retry-recovery", () => loadMode(mode));
    }
  }
}
function onboard() {
  showHome(false);
}
/**
 * 進行の続きへ戻る共通の入口。受け取り途中の戦果があれば、回収の途中でもその続きから開く。
 * 起動と、保存の重なりからの復帰の両方が使う。
 */
function home() {
  if (save.result?.choice === "pending") {
    if (save.result.collectionDone) choice();
    else commit(prepareChoice(save, Math.random), choice);
    return;
  }
  showHome(true);
}
function beginProgress() {
  const newTutorialCampaign =
    mode === "normal" &&
    !hasSeen("ftue:start") &&
    !hasSeen("ftue:first-sortie") &&
    !hasSeen("ftue:unlock:all") &&
    (!hasSeen("training") || hasSeen("ftue:opening"));
  save = initializeProgress(mode);
  saveEpoch = captureSaveEpoch(save);
  stage = bootStageId(save);
  if (mode === "normal" && nextCampaignStage(save) === 1) startLoopGuide();
  if (newTutorialCampaign) {
    markSeen("ftue:tutorial-campaign");
    if (!developerMode && hasSeen("ftue:opening") && loopGuideActive())
      menuGuide.startNew();
  }
  if (mode === "normal") trackOnce("ftue_start", "ftue:start");
}
/**
 * 初回起動のデータ保存の選択（2026-11-28 本人指示）。進行データが無く未選択の
 * ときだけ、開始処理の前に選択画面を挟む。選択は tutorial-flags に残るため、
 * 2回目以降と既存プレイヤーには出ない。
 */
function gateFirstLaunchDownload(next: () => void) {
  if (
    developerMode ||
    mode !== "normal" ||
    loadProgress("normal") ||
    !needsFirstLaunchDownloadChoice()
  )
    return next();
  openFirstLaunchDownload(next);
}

function enterMenu(after: () => void) {
  return screen !== "intro"
    ? after()
    : confirmAction(
        "新しい進行を開始",
        "<p>所持武器は1人プレイと協力プレイで共通です。以前の武器は性能を保って引き継ぎ、元の保存データも控えとして残します。</p>",
        () => {
          gateFirstLaunchDownload(() => {
            beginProgress();
            after();
          });
        },
        "開始する",
      );
}

/** 本人が「次の作戦」を選んだ時だけ出撃先を進める。再描画・再出撃・中断再開では呼ばない。 */
function goToNextOperation() {
  const next = nextOpenStageId(save);
  if (next !== null) {
    stage = next;
    difficulty = "normal";
  }
  gear();
}
/** 相棒選択は端末の保存だけで進める。選んだ後は次の作戦の出撃準備へ。 */
function chooseFirstBuddy() {
  ftueRouteToNext = true;
  buddy();
}
/** 最初の一周の次の行動。案内していない時は undefined。 */
function currentLoopGuide(initialized: boolean) {
  if (!initialized || developerMode || mode !== "normal" || !loopGuideActive())
    return undefined;
  const step = loopStep(save, readLoopActs(save));
  if (step.kind === "done") {
    finishLoopGuide();
    return undefined;
  }
  const run = {
    sortie: () => offerTraining(goToNextOperation),
    buddy: chooseFirstBuddy,
    workshop: () =>
      offerLoopTask(
        "工房で武器を強化",
        step.kind === "workshop" && step.upgrade.short
          ? `強化には武装片があと${step.upgrade.short}個必要です。進撃の勝利や武器の解体で集まります。`
          : `武装片${step.kind === "workshop" ? step.upgrade.cost : 0}個で武器のLvを1上げられます。強化した武器は次の出撃から使えます。`,
        "工房を開く",
        openBaseWorkshop,
        "workshop-later",
      ),
    survival: () =>
      offerLoopTask(
        "生存に挑戦",
        "進撃とは別の、任意のモードです。行わなくても次の作戦へ進めます。",
        "生存を開く",
        () => {
          markLoopVisit("survival");
          navigateMenu(import.meta.env.BASE_URL + "front?solo=1");
        },
        "survival-later",
      ),
    complete: () => {
      // 完了の台詞と出撃準備の初回説明を重ねない。
      if (menuGuide.active) completeFirstGuide("gear");
      finishLoopGuide();
      goToNextOperation();
      menuGuide.finish();
    },
  }[step.kind];
  return {
    heading: step.kind === "complete" ? "一周の案内を完了" : "最初の一周・次へ",
    label: step.label,
    note: step.note,
    run,
    ready: (card: HTMLElement) => {
      if (!menuGuided()) return;
      const title =
        step.kind === "complete" ? "一周の案内を完了" : "最初の一周";
      const text = {
        sortie: `「${step.label}」をタップして出撃準備へ。`,
        buddy: "「バディを選ぶ」をタップ。中央の34体は展示用です。",
        workshop: "「工房で武器強化」をタップ。「工房を開く」か「あとで」を選べます。",
        survival: "「生存に挑戦」をタップ。「生存を開く」か「あとで」を選べます。",
        complete: "「進撃 ST4へ」で案内を終え、次の出撃準備に進めます。",
      }[step.kind];
      menuGuide.show({
        id: "lobby-" + step.kind,
        target: card,
        title,
        text,
        line:
          step.kind === "sortie" && step.stage === 1 ? "welcome" : undefined,
      });
    },
  };
}
/** 工房と生存は、開くか「あとで」かを本人が選ぶ。Escで閉じただけなら何も記録しない。 */
function offerLoopTask(
  title: string,
  body: string,
  openLabel: string,
  open: () => void,
  later: LoopAct,
) {
  const d = dialog(title, `<p>${body}</p>`, "riser");
  const actions = mountConfirmActions(d, {
    confirmLabel: openLabel,
    cancelLabel: "あとで",
    confirmId: "pt-loop-open",
    cancelId: "pt-loop-later",
  });
  actions.confirm.onclick = () => {
    d.close();
    open();
  };
  actions.cancel.onclick = () => {
    markLoopAct(later, save);
    d.close();
    home();
  };
  // Enterの連打で「あとで」を選ばせない。
  actions.confirm.focus({ preventScroll: true });
}
/** 出撃準備の下部帯に、一周ガイド中だけ任意ボタンを1個添える。 */
function mountLoopOption() {
  if (developerMode || mode !== "normal" || !loopGuideActive()) return;
  const option = loopOption(save, stage, readLoopVisits(), currentUnlock());
  if (!option) return;
  const button = document.createElement("button");
  button.id = "pt-loop-option";
  button.textContent = option.label;
  $("pt-start").before(button);
  bind(
    "pt-loop-option",
    {
      next: goToNextOperation,
      buddy: chooseFirstBuddy,
      growth: () => growth(),
      supply: () => supply(),
    }[option.kind],
  );
  return option;
}

function guideGear(option: ReturnType<typeof mountLoopOption>) {
  if (!menuGuided()) return guide("gear");
  const start = $("pt-start") as HTMLButtonElement;
  if (start.disabled) return;
  const step = loopStep(save, readLoopActs(save));
  if (step.kind === "done") return;
  if (
    step.kind === "complete" ||
    step.kind === "survival" ||
    step.kind === "workshop"
  ) {
    // 戦果から直接ST4準備へ進んだときも、ロビーの既存の選択肢に戻れる。
    queueMicrotask(() => {
      if (screen !== "gear" || !start.isConnected) return;
      const previous = previousMenus.at(-1)?.screen ?? "home";
      const before = previousMenus.at(-2)?.screen ?? "home";
      const route =
        previous === "home"
          ? "「戻る」でロビーへ。"
          : previous === "base" && before === "home"
            ? "「戻る」で基地へ。もう一度「戻る」でロビーへ。"
            : "ロビーに着くまで「戻る」を押してください。";
      menuGuide.show({
        id: "return-lobby",
        title: "ST3 クリア｜次の作戦 ST4",
        target: ui.querySelector("[data-menu-back]"),
        text: `${stageLabel(stage)}を選択中。${route}工房と生存は後回しにできます。`,
      });
    });
    return;
  }
  const extra = document.getElementById("pt-loop-option");
  const showStart = () =>
    menuGuide.show({
      id: "gear",
      title: `出撃準備　ST${stage}`,
      target: start,
      text: "準備ができたら「ソロ出撃」をタップ。装備を変えるときは案内を中断できます。",
    });
  if (extra && option) {
    const optional = option.kind === "supply" || option.kind === "growth";
    menuGuide.show({
      id: "gear-" + option.kind,
      title: optional ? "任意の準備" : "出撃準備",
      target: extra,
      text:
        option.kind === "supply"
          ? "「補給（任意）」で内容を確認できます。抽選せずに進めます。"
          : option.kind === "growth"
            ? `「${option.label}」で能力を確認できます。ポイントは使わずに進めます。`
            : `「${option.label}」から続けましょう。`,
      alternative: optional ? { label: "あとで", show: showStart } : undefined,
    });
  } else showStart();
  if (menuGuide.active) completeFirstGuide("gear");
}

function showHome(initialized: boolean) {
  world = null;
  setScreen(initialized ? "home" : "intro");
  if (!developerMode && mode === "normal") {
    try {
      refreshSupplyBox();
    } catch {
      /* 読めない保存は上書きしない。箱を開いたときに理由を出す。 */
    }
  }
  const ftueStep = currentFtueStep(initialized);
  const unlock = currentUnlock();
  ui.innerHTML = homeMarkup({
    stage:
      mode === "normal"
        ? STAGES[nextCampaignStage(initialized ? save : null) - 1]
        : stageFor({
            stage: campaignNumber(stage),
            solo: { stage, difficulty },
          }),
    inventoryCount: initialized ? save.inventory.length : 0,
    pendingCount: initialized ? save.pending.length : 0,
    install: canInstallApp(),
    nextStep: ftueStep,
    unlock,
  });
  if (canInstallApp()) bind("install", () => installApp());
  const enter = enterMenu;
  bind("solo", () => {
    void sound.say("pick-operation");
    openOperationPicker("solo", {
      advance: () => enter(() => offerTraining(gear)),
      survival: () => {
        navigateMenu(import.meta.env.BASE_URL + "front?solo=1");
      },
    });
  });
  if (!developerMode) {
    ui.querySelector(".home-challenges")!.insertAdjacentHTML(
      "beforeend",
      homeChallengesMarkup({ unlock, mode, developerMode }),
    );
    if (unlock.entries.dailyDefense.open)
      bind("pt-daily-defense", () =>
        enter(() => {
          return trackTitleAction(ui, openDailyDefense);
        }),
      );
    if (unlock.entries.buddy.open) {
      bind("pt-buddy-care", () => enter(() => base("care")));
      updateBuddyCareBadge();
    }
    if (unlock.entries.weekly.open) {
      bind("pt-weekly-missions", weeklyMissionsUI);
      updateWeeklyBadge();
    }
    if (mode === "normal") {
      bind("pt-supply-box", () => supplyBoxUI(initialized));
      updateSupplyBadge();
    }
  }
  if (unlock.entries.base.open) bind("open-armory", () => enter(base));
  if (developerMode)
    ui.querySelector(".home-utilities")!.insertAdjacentHTML(
      "beforeend",
      '<button id="pt-anomaly-test">テスト出撃</button><button id="pt-menu-sample">武器48丁で表示を試す</button>',
    );
  if (developerMode)
    bind("pt-menu-sample", () => {
      const url = new URL(location.href);
      url.searchParams.set("menuSample", "1");
      location.href = url.href;
    });
  if (developerMode)
    bind("pt-anomaly-test", () => {
      void (async () => {
        try {
          await openAnomalyTestPreparationScreen();
        } catch (error) {
          message((error as Error).message);
        }
      })();
    });
  if (unlock.entries.enemyReport.open)
    bind("open-bestiary", () => enter(report));
  bind("home-settings", settingsUI);
  bind("home-tutorial", () =>
    openTutorialGuide(dialog, {
      armoryTour:
        mode === "normal" && unlock.entries.tutorialWeaponUpgradeGuide.open
          ? () =>
              enterMenu(() => {
                base();
                startArmoryTour(sound, {
                  list: () => {
                    armoryKind = familyOf(save.inventory[0].kind);
                    armory();
                  },
                  workshop: openBaseWorkshop,
                });
              })
          : undefined,
      training: () =>
        initialized
          ? startTraining(() => home())
          : gateFirstLaunchDownload(() => startTraining(() => showHome(false))),
      replayGuides: () => {
        resetGuides();
        forgetShownGuides();
      },
      // ST4をクリアした後は案内する内容が無いため出さない。
      loop:
        initialized &&
        !developerMode &&
        mode === "normal" &&
        loopStep(save, {}).kind !== "done"
          ? {
              active: loopGuideActive(),
              toggle: () => {
                if (toggleLoopGuide(save)) menuGuide.start();
                else menuGuide.skip();
                home();
              },
              paused: menuGuide.paused,
              resume:
                loopGuideActive() && !menuGuide.active
                  ? () => {
                      menuGuide.start();
                      home();
                    }
                  : undefined,
            }
          : undefined,
    }),
  );
  bind("coop", () => {
    void sound.say("pick-operation");
    openOperationPicker("coop", {
      advance: () => {
        navigateMenu(
          location.hostname.endsWith(".trycloudflare.com")
            ? "https://swarm-front.melosalife-24.workers.dev/?coop=1"
            : import.meta.env.BASE_URL + "?coop=1",
        );
      },
      survival: () => {
        navigateMenu(import.meta.env.BASE_URL + "front?coop=1");
      },
    });
  });
  bind("changelog", () =>
    dialog(
      "更新履歴",
      CHANGELOG.map(
        (r) =>
          `<section class="release-entry"><h3>${esc(r.date)}</h3><ul>${r.items.map((t) => `<li>${esc(t)}</li>`).join("")}</ul></section>`,
      ).join(""),
    ),
  );
  if (mode === "test")
    ui.querySelector(".connection-dot")!.textContent = developerMode
      ? "管理者モード · 全解放"
      : "TEST DATA";
  if (developerMode) {
    ui.querySelector(".fine")!.textContent =
      "全解放の検証用。変更は再読み込みでリセット。通常進行は変更しません。";
    ui.querySelector(".home-utilities")!.insertAdjacentHTML(
      "beforeend",
      '<button id="pt-developer-exit">通常モード<br>へ戻る</button>',
    );
    bind("pt-developer-exit", () => exitDeveloperMode());
    ui.querySelector(".home-utilities")!.insertAdjacentHTML(
      "beforeend",
      `<button id="pt-raising-tools">戦い方の記録<br>${raisingLogEnabled() ? "ON" : "OFF"}</button>`,
    );
    bind("pt-raising-tools", () => {
      const d = dialog(
        "戦い方の記録",
        `<p>記録はこの端末だけに保存します。</p><button id="pt-raising-toggle">記録を${raisingLogEnabled() ? "OFF" : "ON"}にする</button><button id="pt-raising-export">JSONを書き出す</button><p id="pt-raising-note" role="status"></p>`,
      );
      d.querySelector<HTMLButtonElement>("#pt-raising-toggle")!.onclick = () => {
        const on = !raisingLogEnabled();
        if (!setRaisingLogEnabled(on)) {
          d.querySelector("#pt-raising-note")!.textContent =
            "この端末では記録の設定を保存できません。";
          return;
        }
        d.querySelector("#pt-raising-toggle")!.textContent =
          `記録を${on ? "OFF" : "ON"}にする`;
        $("pt-raising-tools").innerHTML = `戦い方の記録<br>${on ? "ON" : "OFF"}`;
      };
      d.querySelector<HTMLButtonElement>("#pt-raising-export")!.onclick = () => {
        if (!readRaisingLog().length)
          d.querySelector("#pt-raising-note")!.textContent = "記録はまだありません。";
        else
          download(
            new Blob([raisingLogJson()], { type: "application/json" }),
            "swarm-raising-log.json",
          );
      };
    });
  }
  let resumeMusic: (() => void) | undefined;
  if (mode === "normal" && !developerMode && (initialized || !firstTitleOpening)) {
    mountLiveLobby(ui, {
      stage: STAGES[nextCampaignStage(initialized ? save : null) - 1],
      get coins() {
        return initialized ? save.coins : 0;
      },
      get powder() {
        return initialized ? save.powder ?? 0 : 0;
      },
      unlock,
      guide: currentLoopGuide(initialized),
      sortieBuddy: (() => {
        const selected = initialized ? battleBuddy(save.buddies) : null;
        return selected ? buddyName(selected.id) : null;
      })(),
      supply: () => enter(supply),
      missions: () => enter(weeklyMissionsUI),
      workshop: () => enter(openBaseWorkshop),
    });
  }
  mountTitleMotion(
    ui,
    firstTitleOpening && !initialized
      ? {
          start: () => {
            markSeen("ftue:opening");
            firstTitleOpening = false;
          },
          freeze: () => {
            sound.stop();
            resumeMusic = backgroundMusic().suspend();
          },
          ready: (reduced) => {
            // 初回だけ、接続の前にデータ保存の選択を挟む（2026-11-28 本人指示）。
            gateFirstLaunchDownload(() => {
              backgroundMusic().setScreen("tutorial-connection");
              resumeMusic?.();
              openTutorialConnection(
                ui.querySelector(".title-logo svg"),
                tutorialVoice,
                reduced,
                (train) => {
                  markSeen("offer");
                  try {
                    beginProgress();
                    if (train) {
                      tutorialVoice.replace("tut2-open-3");
                      startTraining(home);
                    } else {
                      tutorialVoice.replace("tut2-skip-brief");
                      home();
                    }
                  } catch (error) {
                    showHome(false);
                    message((error as Error).message);
                  }
                },
              );
            });
          },
        }
      : undefined,
  );
  if (
    initialized &&
    !developerMode &&
    mode === "normal" &&
    hasSeen("ftue:opening") &&
    !playerName()
  ) {
    const entry = document.querySelector(".title-entry");
    if (entry)
      entry.addEventListener("swarm-title-ready", requireName, { once: true });
    else requireName();
  }
  // 本人決定: タイトル画面では読み上げない。home の明示試聴は別経路で維持。
}

function requireName() {
  if (!playerName())
    void editPlayerName(true).then((saved) => {
      if (!saved && screen === "home") requireName();
    });
}

function gear() {
  if (save.result?.choice === "pending") {
    choice();
    return;
  }
  if (screen !== "gear") selectedGearSlot = 0;
  setScreen("gear");
  const cfg = settings(stage, difficulty),
    m = save.missions[missionKey(stage, difficulty)] ?? [false, false, false];
  const ready = canSortie(save, stage, difficulty),
    p = soldier(save),
    ally = battleBuddy(save.buddies);
  const labels = ["クリア", `${cfg.timeLimit}秒以内`, "救急箱・復活なし"];
  const [, timeGoal, kitGoal] = labels;
  const showNextGoal =
    mode === "normal" &&
    !developerMode &&
    !sampleMenus &&
    ready &&
    Array.isArray(m) &&
    m.length === 3 &&
    m[0] === true &&
    typeof m[1] === "boolean" &&
    typeof m[2] === "boolean" &&
    (!m[1] || !m[2]);
  const missionText = showNextGoal
    ? `クリア済み · ${
        m[1]
          ? `${timeGoal}達成 · 次は${kitGoal}？`
          : m[2]
            ? `次は${timeGoal}？ · ${kitGoal}達成`
            : `次は${timeGoal}？ ${kitGoal}？`
      }`
    : m.map((v, i) => `${v ? "✓" : "○"} ${labels[i]}`).join(" · ");
  header(
    "出撃準備",
    `<div class="gear-workspace"><aside class="gear-brief"><section class="mission-select"><div class="section-label"><span>01 出撃先</span></div><select id="pt-stage" aria-label="ステージ">${SOLO_STAGE_IDS.map((id) => `<option value="${id}" ${id === stage ? "selected" : ""}>${esc(stagePickerLabel(save, id))}</option>`).join("")}</select><div class="pt-difficulty"><select id="pt-difficulty" aria-label="難易度"><option value="normal">通常</option><option value="medium">ハード</option><option value="expert" disabled>EXPERT（未解放）</option></select><small title="クリア報酬">${resourceFrame("coins", victoryCoins(stage, difficulty), "gain")}</small></div></section><section class="equipment-select"><div class="section-label"><span>02 入替先</span><small>一覧タップで変更</small></div><div class="loadout-slots">${p.equipped
      .map((id, i) => {
        const w = save.inventory.find((w) => w.id === id)!;
        return `<button data-gear-slot="${i}" aria-pressed="${selectedGearSlot === i}"><span class="slot-number">0${i + 1}</span><span class="slot-info"><small class="pt-grade-${weaponTier(w)}">装備${i + 1} ${selectedGearSlot === i ? "選択中 · " : ""}${weaponGrade(w)}</small><b>${esc(WEAPONS[w.kind].name)}</b><strong>${esc(effectLabel(w))}</strong></span><i>入替先 ›</i></button>`;
      })
      .join(
        "",
      )}</div>${setButtons(save)}</section></aside><section class="gear-arsenal"><div class="slot-hint"><b>所持武器</b><span>タップで比較・装備変更</span></div>${weaponList(allWeapons(save), "gear")}</section></div><footer class="gear-footer field-footer"><p class="status">${!ready ? "通常ステージのクリアで解放されます。" : save.pending.length ? `整理待ち ${save.pending.length}丁（出撃できます）${save.pending.length >= 60 ? " 武器一覧でまとめて整理できます" : ""}` : `${ally ? `相棒 ${esc(buddyName(ally.id))} Lv${ally.level} · ` : ""}装備${selectedGearSlot + 1}を選択中 · 一覧タップで入替`}<small>${missionText}</small></p><button id="pt-start" class="primary" ${ready ? "" : "disabled"}>ソロ出撃 ↗</button></footer>`,
  );
  ui.querySelectorAll<HTMLButtonElement>("[data-set-save]").forEach(button => {
    const slot = Number(button.dataset.setSave);
    const register = () => commit(registerSet(save, slot), gear);
    button.onclick = () => {
      if (p.sets?.[slot])
        confirmAction("セットを上書き", `<p>セット${slot + 1}を今の装備に変更します。</p>`, register, "上書きする");
      else register();
    };
  });
  ui.querySelectorAll<HTMLButtonElement>("[data-set-load]").forEach(button => {
    button.onclick = () => commit(equipSet(save, Number(button.dataset.setLoad)), gear);
  });
  if (gearNotice) {
    const status = ui.querySelector(".gear-footer .status")!;
    status.firstChild!.textContent = gearNotice;
    gearNotice = "";
  } else if (ready && mode === "normal" && !developerMode) {
    // 戦果で見せ終わらなかった解放の説明を、見せ終わるまでここで出す。
    const unlocked = pendingUnlockNotice();
    if (unlocked) {
      const text = ui.querySelector(".gear-footer .status")!.firstChild!;
      text.textContent = UNLOCK_NOTICES[unlocked];
      confirmUnlockNotice(text, unlocked);
    }
  }
  const option = mountLoopOption();
  // Use the existing header toolbar slot; keep the arsenal available for rows.
  const toolbar = ui.querySelector(".pt-list-tools")!;
  const headerNode = ui.querySelector(".menu-header")!;
  headerNode.insertBefore(toolbar, headerNode.querySelector("nav"));
  ($("pt-difficulty") as HTMLSelectElement).value = difficulty;
  $("pt-stage").onchange = () => {
    stage = Number(($("pt-stage") as HTMLSelectElement).value);
    gear();
  };
  menuTerrain(ui.querySelector(".mission-select"), stage);
  $("pt-difficulty").onchange = () => {
    difficulty = ($("pt-difficulty") as HTMLSelectElement).value as Difficulty;
    gear();
  };
  bind("pt-start", () => void launch());
  guideGear(option);
  if (sampleMenus) {
    ($("pt-start") as HTMLButtonElement).disabled = true;
    $("pt-start").textContent = "サンプル表示中";
    ui.querySelector(".gear-footer .status small")!.innerHTML =
      `<span class="pt-var-low"><sup>${varianceMark(-10)}</sup> 0%未満</span> · <span class="pt-var-good"><sup>${varianceMark(10)}</sup> 0%超〜+10%</span> · <span class="pt-var-great"><sup>${varianceMark(19)}</sup> +10%超（+20%除く）</span> · <span class="pt-var-max"><sup>${varianceMark(20)}</sup> +20%</span>`;
  }
  ui.querySelectorAll<HTMLButtonElement>("[data-gear-slot]").forEach(
    (b) =>
      (b.onclick = () => {
        selectedGearSlot = Number(b.dataset.gearSlot);
        gear();
      }),
  );
  bindList("gear");
}

function metricValue(w: StoredWeapon, key: string) {
  const d = stats(w);
  return key === "power"
    ? d.damage
    : key === "reload"
      ? d.reload
      : key === "range"
        ? d.range
        : key === "rate"
          ? 1 / d.interval
          : d.mag;
}
function weaponList(items: StoredWeapon[], context: string) {
  const shown = items
    .filter((w) =>
      context === "armory"
        ? armoryKind === "all" || familyOf(w.kind) === armoryKind
        : filter === "all" || familyOf(w.kind) === filter,
    )
    .filter(
      (w) => rarityFilter === "all" || weaponTier(w) === Number(rarityFilter),
    )
    .filter((w) => !favoritesOnly || save.locks.includes(w.id))
    .sort((a, b) =>
      sort === "favorites"
        ? Number(save.locks.includes(b.id)) -
            Number(save.locks.includes(a.id)) || a.acquired - b.acquired
        : sort === "acquired"
          ? a.acquired - b.acquired
          : sort === "rarity"
            ? weaponTier(b) - weaponTier(a)
            : sort === "reload"
              ? metricValue(a, sort) - metricValue(b, sort)
              : metricValue(b, sort) - metricValue(a, sort),
    );
  const choices = (key: string, values: string[][], selected: string) =>
    values
      .map(
        ([value, label]) =>
          `<button type="button" data-list-choice="${key}" data-value="${value}" aria-pressed="${value === selected}">${label}</button>`,
      )
      .join("");
  const toolbar = `<div class="pt-list-tools">${context === "armory" ? '<button id="pt-genres">‹ ジャンル</button>' : ""}<details class="pt-view-menu" name="weapon-tools"><summary>ソート・絞り込み</summary><div class="pt-view-options"><fieldset><legend>並び順</legend>${choices(
    "sort",
    [
      ["acquired", "入手順"],
      ["favorites", "お気に入り"],
      ["rarity", "レア度"],
      ["power", "威力"],
      ["mag", "装弾"],
      ["reload", "装填"],
      ["range", "射程"],
      ["rate", "連射"],
    ],
    sort,
  )}</fieldset><fieldset><legend>武器種</legend>${choices(
    "kind",
    [["all", "全武器"], ...Object.entries(weaponGenres)],
    context === "armory" ? armoryKind! : filter,
  )}</fieldset><fieldset><legend>レア度</legend>${choices("rarity", [["all", "すべて"], ...GRADES.map((g, i) => [String(i), g])], rarityFilter)}</fieldset><fieldset><legend>お気に入り（ロック）</legend>${choices(
    "favorites",
    [
      ["all", "すべて"],
      ["only", "お気に入りのみ"],
    ],
    favoritesOnly ? "only" : "all",
  )}</fieldset><button type="button" id="pt-view-close">閉じる</button></div></details><span>${shown.length}丁</span>${context === "gear" ? `<button id="pt-organize" aria-pressed="${gearOrganizing}">${gearOrganizing ? "整理終了" : "整理"}</button>` : ""}${context === "armory" || (context === "gear" && gearOrganizing) ? `<details class="pt-bulk-menu" name="weapon-tools"><summary>${context === "gear" ? "一括操作" : "整理"}</summary><div class="pt-bulk-options"><label><select id="pt-bulk-grade" aria-label="一括選択のレア度">${GRADES.map((r, i) => `<option value="${i}">${r}以下</option>`).join("")}</select></label><label><input type="checkbox" id="pt-include-good">当たり補正も含める</label><label><input type="checkbox" id="pt-include-grown">育成済みも含める</label><button id="pt-bulk-select">一括選択</button><button id="pt-dismantle">選択を解体 (${checked.size})</button></div></details>` : ""}</div>`;
  return (
    toolbar +
    gearWeaponRows(
      shown,
      save,
      context === "armory" || (context === "gear" && gearOrganizing),
      checked,
      context === "gear" ? selectedGearSlot : undefined,
    )
  );
}

function bindList(context: string) {
  if (context === "gear")
    bind("pt-organize", () => {
      gearOrganizing = !gearOrganizing;
      checked.clear();
      gear();
    });
  const redraw = () => {
    const menu = ui.querySelector<HTMLDetailsElement>(".pt-bulk-menu");
    const grade = ui.querySelector<HTMLSelectElement>("#pt-bulk-grade")?.value;
    const includeGood =
      ui.querySelector<HTMLInputElement>("#pt-include-good")?.checked;
    const grown = ui.querySelector<HTMLInputElement>("#pt-include-grown")?.checked;
    const open = menu?.open ?? false;
    const viewOpen =
      ui.querySelector<HTMLDetailsElement>(".pt-view-menu")?.open ?? false;
    const focused = document.activeElement as HTMLElement | null;
    const choice = focused?.dataset.listChoice;
    const value = focused?.dataset.value;
    context === "result" ? result() : context === "gear" ? gear() : armory();
    const nextMenu = ui.querySelector<HTMLDetailsElement>(".pt-bulk-menu");
    if (nextMenu) nextMenu.open = open;
    const nextView = ui.querySelector<HTMLDetailsElement>(".pt-view-menu");
    if (nextView) nextView.open = viewOpen;
    if (choice)
      ui.querySelector<HTMLButtonElement>(
        `[data-list-choice="${choice}"][data-value="${value}"]`,
      )?.focus();
    const nextGrade = ui.querySelector<HTMLSelectElement>("#pt-bulk-grade");
    if (nextGrade && grade !== undefined) {
      nextGrade.value = grade;
      syncGameSelects(ui);
    }
    const nextIncludeGood =
      ui.querySelector<HTMLInputElement>("#pt-include-good");
    const nextGrown = ui.querySelector<HTMLInputElement>("#pt-include-grown");
    if (nextGrown) nextGrown.checked = grown ?? false;
    if (nextIncludeGood) nextIncludeGood.checked = includeGood ?? false;
  };
  const viewMenu = ui.querySelector<HTMLDetailsElement>(".pt-view-menu")!;
  bind("pt-view-close", () => {
    viewMenu.open = false;
    viewMenu.querySelector<HTMLElement>("summary")!.focus();
  });
  viewMenu.onkeydown = (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      viewMenu.open = false;
      viewMenu.querySelector<HTMLElement>("summary")!.focus();
    }
  };
  ui.querySelectorAll<HTMLButtonElement>("[data-list-choice]").forEach(
    (button) => {
      button.onclick = () => {
        const value = button.dataset.value!;
        if (button.dataset.listChoice === "sort") sort = value;
        else if (button.dataset.listChoice === "rarity") rarityFilter = value;
        else if (button.dataset.listChoice === "favorites")
          favoritesOnly = value === "only";
        else if (context === "armory") armoryKind = value as Family | "all";
        else filter = value;
        if (button.dataset.listChoice !== "sort") checked.clear();
        listScroll = 0;
        redraw();
      };
    },
  );
  const list = ui.querySelector<HTMLElement>(".pt-weapon-list")!;
  list.scrollTop = listScroll;
  list.scrollLeft = perfScroll;
  list.onscroll = () => {
    listScroll = list.scrollTop;
    perfScroll = list.scrollLeft;
  };
  ui.querySelectorAll<HTMLElement>("[data-row]").forEach((row) => {
    if (
      context === "gear" &&
      !gearOrganizing &&
      row.dataset.row !== soldier(save).equipped[selectedGearSlot] &&
      save.inventory.some((w) => w.id === row.dataset.row)
    ) {
      const button = row.querySelector<HTMLButtonElement>("[data-detail]")!;
      button.setAttribute(
        "aria-label",
        button
          .getAttribute("aria-label")!
          .replace(/ 詳細$/, " を装備" + (selectedGearSlot + 1) + "へ"),
      );
    }
    let origin = { x: 0, y: 0 };
    row.onpointerdown = (e) => {
      origin = { x: e.clientX, y: e.clientY };
    };
    row.onclick = (e) => {
      if (
        (e.target as Element).closest("[data-lock],[data-check]") ||
        (e.detail !== 0 &&
          Math.hypot(e.clientX - origin.x, e.clientY - origin.y) > 8)
      )
        return;
      const w = allWeapons(save).find((w) => w.id === row.dataset.row)!;
      if (
        w.id !== soldier(save).equipped[selectedGearSlot] &&
        context === "gear" &&
        !gearOrganizing &&
        save.inventory.some((item) => item.id === w.id)
      )
        equipWeapon(w.id, selectedGearSlot, gear);
      else detail(w, context, undefined, row);
    };
  });
  ui.querySelectorAll<HTMLButtonElement>("[data-lock]").forEach(
    (b) =>
      (b.onclick = (event) => {
        event.stopPropagation();
        toggleLock(b.dataset.lock!, () => {
          const locked = save.locks.includes(b.dataset.lock!);
          b.setAttribute("aria-pressed", String(locked));
          b.innerHTML = lockMarkup(locked);
          if (context !== "result") {
            const checkbox = b
              .closest("[data-row]")
              ?.querySelector<HTMLInputElement>("[data-check]");
            if (locked) checked.delete(b.dataset.lock!);
            if (checkbox) {
              checkbox.disabled = weaponProtected(save, b.dataset.lock!);
              checkbox.checked = checked.has(b.dataset.lock!);
            }
            const action = document.getElementById("pt-dismantle");
            if (action) action.textContent = `選択を解体 (${checked.size})`;
          }
          if (favoritesOnly || sort === "favorites") redraw();
        });
      }),
  );
  ui.querySelectorAll<HTMLInputElement>("[data-check]").forEach(
    (b) =>
      (b.onchange = () => {
        b.checked
          ? checked.add(b.dataset.check!)
          : checked.delete(b.dataset.check!);
        $("pt-dismantle").textContent = `選択を解体 (${checked.size})`;
      }),
  );
  bind("pt-bulk-select", () => {
    const grade = Number(($("pt-bulk-grade") as HTMLSelectElement).value),
      grown = ($("pt-include-grown") as HTMLInputElement).checked,
      include = ($("pt-include-good") as HTMLInputElement).checked;
    checked = new Set(
      allWeapons(save)
        .filter(
          (w) =>
            (context === "armory"
              ? armoryKind === "all" || familyOf(w.kind) === armoryKind
              : filter === "all" || familyOf(w.kind) === filter) &&
            (rarityFilter === "all" ||
              weaponTier(w) === Number(rarityFilter)) &&
            (!favoritesOnly || save.locks.includes(w.id)) &&
            weaponTier(w) <= grade &&
            !weaponProtected(save, w.id) &&
            (include || !isHit(w)) && (grown || !isGrown(w)),
        )
        .map((w) => w.id),
    );
    redraw();
  });
  bind("pt-dismantle", () => dismantleUI([...checked], redraw));
}
function toggleLock(id: string, after: () => void) {
  const apply = () => {
    const n = structuredClone(save);
    n.locks = n.locks.includes(id)
      ? n.locks.filter((x) => x !== id)
      : [...n.locks, id];
    commit(n, after);
  };
  if (save.locks.includes(id))
    confirmAction(
      "ロックを解除",
      `<p>${esc(WEAPONS[allWeapons(save).find((w) => w.id === id)!.kind].name)} のロックを解除します。</p>`,
      apply,
      "ロックを解除する",
    );
  else apply();
}
function openBaseWorkshop() {
  if (mode !== "normal") return;
  markLoopVisit("workshop");
  setScreen("workshop");
  openWeaponWorkshop(
    ui,
    localStorage,
    () => {
      save = loadProgress("normal") ?? save;
      backToMenu();
    },
    // 案内中は、強化がそのまま次の出撃に出る装備中の武器から見せる。
    loopGuideActive() ? loopUpgrade(save)?.id : undefined,
    () => markLoopAct("upgraded", save),
  );
}
function openVoiceShopScreen(target?: VoiceTarget, back?: VoiceSettingsReturn) {
  if (!developerMode && mode !== "normal") return;
  shopReturn = back;
  setScreen("voiceShop");
  header(destinationLabel("voiceShop"), '<div class="pt-shop"></div>');
  mountShop(
    ui.querySelector(".pt-shop")!,
    voiceShopHost,
    (title, content, action, confirmLabel) => {
      const confirmDialog = confirmAction(
        title,
        content,
        action,
        confirmLabel ?? "購入する",
      );
      confirmDialog.dataset.voiceShopConfirm = "true";
      return confirmDialog;
    },
    target,
  );
}
function base(tab?: "care") {
  setScreen("base");
  if (tab) return buddy(tab);
  const unlock = currentUnlock();
  const ftueStatus = !developerMode && mode === "normal";
  const buddyUnchosen = save.buddies?.starterChosen !== true;
  const firstSupplyDone = hasFirstSupplyTen(save.receipts);
  const pendingCount = save.pending.length;
  const card = (
    id: string,
    entry: BaseCardEntry,
    label: string,
    subtitle: string,
    status: string,
    modeDisabled = false,
  ) => {
    const view = baseCardView(unlock, entry, status, modeDisabled);
    const cardId = menuCardForDestination(
      entry === "weapons" ? "armory" : entry,
    );
    return `<button id="${id}" class="field-card" data-menu-card="${cardId}"${view.disabled ? " disabled" : ""}${view.ariaDisabled ? ' aria-disabled="true"' : ""}><strong>${label}</strong><span>${subtitle}</span><small class="field-card-status">${esc(view.status)}</small></button>`;
  };
  const bindCard = (
    id: string,
    entry: BaseCardEntry,
    onClick: () => void,
    modeDisabled = false,
  ) => {
    if (!baseCardView(unlock, entry, "", modeDisabled).disabled)
      bind(id, onClick);
  };
  header(
    "基地",
    `<div class="pt-base-menu field-card-grid">
      ${card("pt-base-weapons", "weapons", destinationLabel("armory"), "一覧・比較・整理", ftueStatus && pendingCount ? `整理待ち ${pendingCount}丁` : `${allWeapons(save).length}丁を所持`)}
      ${card("pt-base-accessories", "accessories", "アクセサリ", "作成・装備・合成", `${save.accessories.length}個を所持`)}
      ${card("pt-base-growth", "growth", "育成", "兵士の能力を強化", `育成ポイント ${save.points.toLocaleString("ja-JP")}`)}
      ${card("pt-base-buddy", "buddy", "バディ", "編成・育成・招集", buddyUnchosen ? "最初の1体 未選択" : `所持 ${BUDDY_IDS.filter((id) => save!.buddies?.owned[id]).length}/${BUDDY_IDS.length}体`)}
      ${card("pt-base-supply", "supply", destinationLabel("supply"), developerMode ? "10連の演出確認" : "補給券で1回・10連", developerMode ? "確認用・取得なし" : mode === "normal" ? (firstSupplyDone ? "初回10連 実施済み" : "初回10連 未実施") : "通常プレイで利用できます", !(developerMode || mode === "normal"))}
      ${card("pt-base-voice-shop", "voiceShop", destinationLabel("voiceShop"), "管制AI・兵士の声を購入", mode === "normal" || developerMode ? voiceShopOwnedSummary(voiceShopHost.voiceStorage) : "通常プレイで利用できます", !developerMode && mode !== "normal")}
      ${card("pt-base-survival", "survivalCards", "生存カード", "強化候補・デッキ設定", (save.survival?.runs ?? 0) > 0 ? `${save.survival!.runs}回挑戦` : "未挑戦")}
      ${card("pt-base-workshop", "workshop", destinationLabel("workshop"), "武器のレベル強化・変換・改造", mode === "normal" ? `武装片 ${save.powder.toLocaleString("ja-JP")}` : "通常プレイで利用できます", mode !== "normal")}
    </div>`,
  );
  bindCard("pt-base-workshop", "workshop", openBaseWorkshop, mode !== "normal");
  bindCard("pt-base-weapons", "weapons", armory);
  bindCard("pt-base-accessories", "accessories", accessories);
  bindCard("pt-base-growth", "growth", growth);
  bindCard("pt-base-buddy", "buddy", buddy);
  bindCard(
    "pt-base-supply",
    "supply",
    supply,
    !(developerMode || mode === "normal"),
  );
  bindCard(
    "pt-base-voice-shop",
    "voiceShop",
    () => openVoiceShopScreen(),
    !developerMode && mode !== "normal",
  );
  bindCard("pt-base-survival", "survivalCards", () =>
    navigateMenu(import.meta.env.BASE_URL + "front?cards=1", {
      id: "menu-survival",
      picture: captureMenuCard(findMenuCard(ui, "menu-survival")),
    }),
  );
  if (menuGuided() && !save.buddies?.starterChosen && !tab) {
    menuGuide.show({
      id: "base-buddy",
      title: "基地",
      target: $("pt-base-buddy"),
      text: "「バディ」から最初の1体を選べます。",
    });
    if (menuGuide.active) completeFirstGuide("base");
  } else guide("base");
}
/** 次に開く出撃準備で1回だけ出す案内。 */
let gearNotice = "";
/** 補給から出撃準備へ戻る。履歴の扱いは setScreen が共通メニューと同じ規則で決める。 */
function returnFromSupply() {
  gear();
}
function supply() {
  if (!developerMode && mode !== "normal") return;
  setScreen("supply");
  header(
    developerMode
      ? `${destinationLabel("supply")}・演出確認`
      : destinationLabel("supply"),
    '<div class="pt-supply"></div>',
  );
  void sound.prepareControlScene("supply");
  releaseSupplyVoice = watchSupplyVoice((id) => sound.announce(id));
  const guided = menuGuided();
  const supplyGuide = !guided && guide("supply");
  if (developerMode) {
    activeSupplyMenu = mountSupplyPreview(
      ui.querySelector(".pt-supply")!,
      () => sound.effectsVolume,
    );
    return;
  }
  const firstTimeSupply = loopGuideActive() && !hasFirstSupplyTen(save.receipts);
  markLoopVisit("supply");
  if (
    hasSeen("ftue:tutorial-campaign") &&
    highestClearedStage(save) >= 1 &&
    save.buddies?.starterChosen &&
    !hasSeen("ftue:tutorial-supply") &&
    !(save.receipts ?? []).some((receipt) => receipt.startsWith("supply:"))
  ) {
    markSeen("ftue:tutorial-supply");
    if (!guided) {
      if (!supplyGuide) tutorialVoice.say("tut-supply");
      tutorialVoice.say("tut2-first-supply");
    }
  }
  let mounted: typeof activeSupplyMenu;
  /** この補給画面がまだ表示中か。離れた後や入り直した後の応答には、画面を動かさせない。 */
  const showing = () =>
    screen === "supply" && !!mounted && activeSupplyMenu === mounted;
  mounted = activeSupplyMenu = mountSupplyMenu(
    ui.querySelector(".pt-supply")!,
    () => save,
    (next) => {
      save = next;
    },
    buddy,
    () => sound.effectsVolume,
    {
      firstTime: firstTimeSupply,
      onDraw: () => tutorialVoice.stop(),
      onFirstTenAcknowledged: () => {
        if (!firstTimeSupply || !showing()) return;
        queueMicrotask(() => {
          if (!showing()) return;
          gearNotice = FIRST_SUPPLY_GEAR_NOTICE;
          returnFromSupply();
        });
      },
      // 未作成・通信断・上限・受領待ちのどれでも、進撃へ戻る道を閉じない。
      onContinue: returnFromSupply,
      prefetch: () => {
        void loadSupplyReveal().catch(() => undefined);
      },
    },
  );
  if (guided) {
    menuGuide.show({
      id: "supply",
      title: "補給は任意",
      target: ui.querySelector("[data-supply-continue]"),
      text: "補給券を使わず「出撃準備へ」。補給はあとから基地でも開けます。",
    });
    if (menuGuide.active) completeFirstGuide("supply");
  }
}
function buddy(tab: BuddyTab = "roster") {
  setScreen("buddy");
  header("バディ", '<div class="pt-buddy"></div>');
  ui.querySelector(".pt-screen")!.classList.add("pt-buddy-screen");
  activeBuddyMenu = mountGameBuddyMenu(
    ui.querySelector(".pt-buddy")!,
    () => save,
    (next) => {
      const firstStarter =
        save.buddies?.starterChosen !== true &&
        next.buddies?.starterChosen === true;
      save = next;
      if (firstStarter && ftueRouteToNext) {
        ftueRouteToNext = false;
        const chosen = battleBuddy(next.buddies);
        if (chosen)
          gearNotice = `${buddyName(chosen.id)}が同行 · 武器は一覧タップで装備`;
        queueMicrotask(goToNextOperation);
      }
    },
    () => screen === "battle",
    sound,
    { tab, persist: persistCampaignProgress },
  );
  // G10: 最初の1体が未選択のときだけ。最初の1体を選んだら既読。
  if (save.buddies?.starterChosen) completeFirstGuide("buddy-menu");
  else if (menuGuided()) {
    const root = ui.querySelector<HTMLElement>(".pt-buddy")!;
    const pick = () =>
      menuGuide.show({
        id: "buddy-pick",
        title: "最初のバディ",
        target: root.querySelector(".bd-starter-options"),
        text: "7体から好きな1体をタップ。ほかの6体も招集で仲間にできます。",
        line: "buddy",
      });
    pick();
    root.addEventListener("click", (event) => {
      if (
        !menuGuided() ||
        !(event.target as Element).closest("[data-bd=starter-pick]")
      )
        return;
      const name = root.querySelector(
        "[aria-checked=true] .bd-starter-name strong",
      )?.textContent;
      menuGuide.show({
        id: "buddy-confirm",
        title: `${name ?? "バディ"}を選択中`,
        target: root.querySelector("[data-bd=starter-confirm]"),
        text: "「このバディで始める」で確定。初回の選び直しはできません。同行はあとで変更できます。",
        alternative: { label: "選び直す", show: pick },
      });
    });
  } else guide("buddy-menu");
}
function armory() {
  if (screen !== "armory") listScroll = perfScroll = 0;
  setScreen("armory");
  if (!armoryKind) {
    checked.clear();
    header(
      destinationLabel("armory"),
      `<div class="pt-armory-genres field-card-grid">${(Object.keys(weaponGenres) as Family[]).map((family) => `<button class="field-card" data-menu-card="${menuCardForDestination("armory", family)}" data-genre="${family}"><strong>${weaponGenres[family]}</strong><span class="field-card-status">${allWeapons(save).filter((w) => familyOf(w.kind) === family).length}丁</span><small>武器一覧へ ›</small></button>`).join("")}</div>`,
    );
    ui.querySelectorAll<HTMLButtonElement>("[data-genre]").forEach(
      (b) =>
        (b.onclick = () => {
          armoryKind = b.dataset.genre as Family;
          listScroll = perfScroll = 0;
          armory();
        }),
    );
    return;
  }
  checked = new Set(
    [...checked].filter(
      (id) =>
        allWeapons(save).some((w) => w.id === id) && !weaponProtected(save, id),
    ),
  );
  header(
    armoryKind === "all"
      ? destinationLabel("armory")
      : weaponGenres[armoryKind],
    `<p class="pt-armory-summary">保管 ${save.inventory.length}／160 ・ 整理待ち ${save.pending.length}</p>${weaponList(allWeapons(save), "armory")}`,
  );
  const toolbar = ui.querySelector(".pt-list-tools")!;
  ui.querySelector(".menu-header")!.insertBefore(
    toolbar,
    ui.querySelector(".menu-header nav"),
  );
  bindList("armory");
  const genreBack = $("pt-genres");
  genreBack.onclick = () => {
    if (armoryKind === "all") return backToMenu();
    armoryKind = null;
    armory();
  };
}
function dismantleUI(ids: string[], redraw: () => void = armory) {
  const items = allWeapons(save).filter((w) => ids.includes(w.id));
  if (!items.length) return;
  const n = dismantle(save, ids);
  confirmAction(
    "武器を解体",
    `<p>${items.length}丁 → ${resourceFrame("powder", n.powder - save.powder, "gain")}</p>${items.map(dismantleReview).join("")}`,
    () =>
      commit(n, () => {
        checked.clear();
        redraw();
      }),
    "解体する",
    true,
  );
}
function equipWeapon(id: string, slot: number, after: () => void) {
  if (!save.inventory.some((w) => w.id === id) || (slot !== 0 && slot !== 1))
    return;
  const source = [...ui.querySelectorAll<HTMLElement>("[data-row]")]
    .find((e) => e.dataset.row === id)
    ?.getBoundingClientRect();
  const n = structuredClone(save),
    p = soldier(n),
    other = p.equipped.indexOf(id);
  if (other === slot) {
    after();
    return;
  }
  if (other >= 0)
    [p.equipped[slot], p.equipped[other]] = [
      p.equipped[other],
      p.equipped[slot],
    ];
  else p.equipped[slot] = id;
  commit(n, () => {
    markFtueFlag("ftue:equip");
    // Reuse the combat switch clip, including first-gesture decoding.
    void sound.load().then(() => sound.play("switch"));
    after();
    // Start from the tapped row as re-rendered (now marked E), not its old rect.
    menuEquip(
      ui,
      ui.querySelector(`[data-gear-slot="${slot}"]`),
      ui.querySelector(`[data-row="${CSS.escape(id)}"] .pt-identity`) ?? source,
    );
  });
}
function detail(
  w: StoredWeapon,
  context: string,
  redraw?: () => void,
  sourceRow?: HTMLElement,
) {
  const isResult = context === "result" || context === "daily-result";
  const refresh =
    redraw ??
    (() =>
      context === "result" ? result() : context === "gear" ? gear() : armory());
  const d = openWeaponDetail(w, {
    dialog,
    sourceRow,
    locked: save.locks.includes(w.id),
    onLock: () =>
      toggleLock(w.id, () => {
        d.close();
        refresh();
      }),
    onShare: () => shareWeapon(w),
  });
  const actions = d.querySelector<HTMLElement>(".weapon-detail-actions")!;
  if (!isResult && !save.pending.some((item) => item.id === w.id)) {
    for (const slot of [0, 1]) {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.slot = String(slot);
      button.textContent = "装備" + (slot + 1) + "へ";
      button.onclick = () =>
        equipWeapon(w.id, slot, () => {
          d.close();
          refresh();
        });
      actions.append(button);
    }
  }
  if (
    mode === "normal" &&
    currentUnlock().entries.weaponWorkshopButton.open &&
    !isResult &&
    save.inventory.some((item) => item.id === w.id)
  ) {
    const workshop = document.createElement("button");
    workshop.type = "button";
    workshop.dataset.menuCardOpener = "menu-koubou";
    workshop.textContent = "レベル強化・変換・改造";
    workshop.onclick = () => {
      d.close();
      setScreen("workshop");
      openWeaponWorkshop(
        ui,
        localStorage,
        () => {
          save = loadProgress("normal")!;
          refresh();
        },
        w.id,
        () => markLoopAct("upgraded", save),
      );
    };
    actions.append(workshop);
  }
}

function growth() {
  tutorial(
    "growth",
    "兵士の育成",
    "通常ST1〜4の初クリアで解放素材、各面・難易度の初クリアでポイントを獲得します。兵士ごとに配分でき、割当を戻す確定には500コイン必要です。",
  );
  markLoopVisit("growth");
  setScreen("growth");
  const p = soldier(save);
  header(
    "兵士の育成",
    `<div class="pt-growth">${growthMarkup(p.levels, save.unlocked, save.materials)}<p id="pt-point-preview" aria-live="polite">${resourceFrame("points", spent(p.levels), "used")} / ${save.points}</p><button id="pt-allocate">配分を確定</button><button id="pt-growth-cancel">配分を取り消す</button></div>`,
  );
  ui.querySelectorAll<HTMLButtonElement>("[data-unlock]").forEach(
    (b) =>
      (b.onclick = () =>
        commit(unlockSkill(save, b.dataset.unlock as Skill), growth)),
  );
  const levels = () => {
    const v = { ...p.levels };
    ui.querySelectorAll<HTMLSelectElement>("[data-level]").forEach(
      (e) => (v[e.dataset.level as Skill] = Number(e.value)),
    );
    return v;
  };
  ui.querySelectorAll("[data-level]").forEach((e) =>
    e.addEventListener("change", () => {
      $("pt-point-preview").innerHTML =
        `${resourceFrame("points", spent(levels()), "used")} / ${save.points}`;
    }),
  );
  bind("pt-allocate", () => {
    const v = levels();
    if (!SKILLS.some((k) => v[k] !== p.levels[k])) return;
    const n = allocate(save, p.id, v);
    const d = confirmAction(
      "育成内容の確認",
      growthConfirmation(p.levels, v),
      () =>
        commit(n, () => {
          growth();
          menuGrowthSaved(
            ui.querySelector(".growth-radar"),
            SKILLS.filter((k) => v[k] !== p.levels[k]),
          );
        }),
      "育成を確定する",
    );
    // 共通の確認部品の下部アクションに、育成確認だけの見た目を足す（構造は共通）。
    d.querySelector(".confirm-actions")!.classList.add(
      "growth-confirm-actions",
    );
  });
  bindGrowthUI(ui, p.levels, save.points, save.coins);
  bind("pt-growth-cancel", growth);
  const growthFooter = document.createElement("footer");
  growthFooter.className = "gear-footer field-footer pt-growth-footer";
  for (const id of ["pt-point-preview", "pt-growth-cancel", "pt-allocate"])
    growthFooter.append($(id));
  ui.querySelector(".pt-screen")!.append(growthFooter);
  ui.querySelector(".pt-growth")!.insertAdjacentHTML(
    "beforebegin",
    `<div class="pt-personnel"><label>登録兵士 <select id="pt-soldier">${save.soldiers.map((p) => `<option value="${esc(p.id)}" ${p.id === save.selectedSoldier ? "selected" : ""}>${esc(p.name)}</option>`).join("")}</select></label><button id="pt-register">兵士を登録</button>${mode === "test" ? '<button id="pt-generator">テスト品を指定生成</button>' : ""}</div>`,
  );
  ui.querySelector(".pt-personnel")!.prepend(
    ui.querySelector(".resource-wallet")!,
  );
  const tactics = document.createElement("button");
  tactics.id = "pt-survival-tactics";
  tactics.textContent = "生存適性";
  tactics.onclick = () => openSurvivalTraining(save, dialog, commit, growth);
  ui.querySelector(".pt-personnel")!.append(tactics);
  bind("pt-register", () => {
    const n = structuredClone(save);
    n.soldiers.push({
      id: `soldier-${n.serial++}`,
      name: `STANDARD TROOPER ${n.soldiers.length + 1}`,
      levels: blankLevels(),
      equipped: [...soldier(n).equipped],
    });
    commit(n, growth);
  });
  $("pt-soldier").onchange = () => {
    const n = structuredClone(save);
    n.selectedSoldier = ($("pt-soldier") as HTMLSelectElement).value;
    commit(n, growth);
  };
  bind("pt-generator", generator);
}
function accessoryEffect(kind: AccessoryKind, rarity: number) {
  const v = ACCESSORY_VALUES[kind][rarity];
  return kind === "pickup"
    ? `回収範囲 ×${v}`
    : kind === "healing"
      ? `最大HPの${Math.round(v * 100)}%回復`
      : `被弾後 ${v}秒で回復開始`;
}
function accessories() {
  tutorial(
    "accessories",
    "アクセサリの作成と合成",
    "武装片で作成します。同種・同レア品は合成して昇格できます。一括合成は消費品と完成品を確認してから実行します。全兵士の登録品とロック品は保護されます。",
  );
  setScreen("accessories");
  header(
    "アクセサリ",
    `<div class="pt-brief"><button id="pt-craft">通常作成 ${resourceFrame("powder", 10, "cost")}</button><select id="pt-accessory-kind">${Object.entries(
      ACCESSORY_NAMES,
    )
      .map(([k, v]) => `<option value="${k}">${v}</option>`)
      .join(
        "",
      )}</select><button id="pt-target-craft">指定作成 ${resourceFrame("powder", 30, "cost")}</button><button id="pt-synthesis">一括合成</button><button id="pt-accessory-off">装備を外す</button></div><div class="pt-accessories">${save.accessories.map((a) => `<div class="accessory-row ${soldier(save).accessory === a.id ? "is-equipped" : ""}" data-rarity="${a.rarity}"><span class="accessory-grade">R${a.rarity}</span><button class="accessory-info" data-accessory-info="${a.id}"><strong>${ACCESSORY_NAMES[a.kind]}</strong><small>${accessoryEffect(a.kind, a.rarity)} · ${soldier(save).accessory === a.id ? "装備中" : save.soldiers.some((p) => p.accessory === a.id) ? "他の兵士に登録" : "詳細を見る"}</small></button><button data-accessory-equip="${a.id}" ${soldier(save).accessory === a.id ? "disabled" : ""}>${soldier(save).accessory === a.id ? "装備中" : "装備"}</button><button data-accessory-lock="${a.id}">${a.locked ? "🔒解除" : "🔓ロック"}</button><button data-accessory-delete="${a.id}" ${accessoryProtected(save, a.id) ? "disabled" : ""}>解体 ${resourceFrame("powder", a.rarity, "gain")}</button></div>`).join("")}</div>`,
  );
  ui.querySelectorAll<HTMLButtonElement>("[data-accessory-info]").forEach(
    (button) =>
      (button.onclick = () => {
        const a = save.accessories.find(
          (item) => item.id === button.dataset.accessoryInfo,
        )!;
        const explanation = {
          pickup: "地面に落ちたアイテムを回収できる距離を広げます。",
          healing: "回復アイテムを拾ったときの回復量を増やします。",
          recovery:
            "ダメージを受けてから自動回復が始まるまでの時間を短縮します。",
        };
        dialog(
          `${ACCESSORY_NAMES[a.kind]} R${a.rarity}`,
          `<p>${explanation[a.kind]}</p><p class="accessory-effect">${accessoryEffect(a.kind, a.rarity)}</p><p>${a.locked ? "ロック中。解体・一括合成から保護されています。" : "兵士に登録した装備は、解体・一括合成から保護されます。"}</p>`,
        );
      }),
  );
  const crafted = (next: ProgressSave, from: string) => {
    const added = next.accessories
      .filter((a) => !save.accessories.some((b) => b.id === a.id))
      .map((a) => a.id);
    return commit(next, () => {
      accessories();
      ui.querySelectorAll<HTMLElement>("[data-accessory-info]").forEach((b) => {
        if (added.includes(b.dataset.accessoryInfo!))
          menuAssemble(ui, b.closest<HTMLElement>(".accessory-row"), $(from));
      });
    });
  };
  bind("pt-craft", () => crafted(createAccessory(save), "pt-craft"));
  bind("pt-target-craft", () =>
    crafted(
      createAccessory(
        save,
        ($("pt-accessory-kind") as HTMLSelectElement).value as AccessoryKind,
      ),
      "pt-target-craft",
    ),
  );
  bind("pt-synthesis", () => {
    const preview = synthesize(save);
    confirmAction(
      "一括合成の確認",
      `<p>消費 ${preview.consumed.length}個 / 完成 ${preview.created.length}個</p>${preview.consumed.map((a) => `<p>消費 ${ACCESSORY_NAMES[a.kind]} R${a.rarity}</p>`).join("")}${preview.created.map((a) => `<p>完成 ${ACCESSORY_NAMES[a.kind]} R${a.rarity}</p>`).join("")}`,
      () => crafted(preview.save, "pt-synthesis"),
      "合成する",
    );
  });
  bind("pt-accessory-off", () => {
    const n = structuredClone(save);
    delete soldier(n).accessory;
    commit(n, accessories);
  });
  ui.querySelectorAll<HTMLButtonElement>("[data-accessory-equip]").forEach(
    (b) =>
      (b.onclick = () => {
        const n = structuredClone(save);
        soldier(n).accessory = b.dataset.accessoryEquip;
        commit(n, accessories);
      }),
  );
  ui.querySelectorAll<HTMLButtonElement>("[data-accessory-lock]").forEach(
    (b) =>
      (b.onclick = () => {
        const a = save.accessories.find(
            (a) => a.id === b.dataset.accessoryLock,
          )!,
          change = () => {
            const n = structuredClone(save);
            n.accessories.find((x) => x.id === a.id)!.locked = !a.locked;
            commit(n, accessories);
          };
        a.locked
          ? confirmAction(
              "ロック解除",
              `<p>${ACCESSORY_NAMES[a.kind]} R${a.rarity}</p>`,
              change,
              "ロックを解除する",
            )
          : change();
      }),
  );
  ui.querySelectorAll<HTMLButtonElement>("[data-accessory-delete]").forEach(
    (b) =>
      (b.onclick = () => {
        const a = save.accessories.find(
          (a) => a.id === b.dataset.accessoryDelete,
        )!;
        if (accessoryProtected(save, a.id)) return;
        confirmAction(
          "アクセサリ解体",
          `<p>${ACCESSORY_NAMES[a.kind]} R${a.rarity} → ${resourceFrame("powder", a.rarity, "gain")}</p>`,
          () => {
            const n = structuredClone(save);
            n.accessories = n.accessories.filter((x) => x.id !== a.id);
            n.powder += a.rarity;
            commit(n, accessories);
          },
          "解体する",
        );
      }),
  );
}

window.addEventListener("app-install-changed", () => {
  if (screen === "home" || screen === "intro") showHome(screen === "home");
});
installMenuNavigation(ui, {
  go: navigateCampaignMenu,
  back: backToMenu,
  enabled: (destination) =>
    campaignMenuUnlocked(destination, currentUnlock()) &&
    (destination !== "workshop" || mode === "normal") &&
    (destination !== "supply" || developerMode || mode === "normal") &&
    (destination !== "voiceShop" || developerMode || mode === "normal"),
});
const entry = campaignEntry(location.search, loadMode("normal"));
const requestedMenu = entry.menu;
if (requestedMenu && (screen === "intro" || screen === "home")) {
  navigateCampaignMenu(requestedMenu);
} else if (
  entry.base &&
  (screen === "intro" || screen === "home")
) {
  // Use the ordinary entry so new saves still require confirmation, while
  // blocked saves and pending rewards retain their recovery screen.
  if (!campaignMenuUnlocked("base", currentUnlock()))
    navigateCampaignMenu("title");
  else $("open-armory").click();
}
if (
  entry.solo &&
  (screen === "intro" ||
    (save && save.result?.choice !== "pending" && screen === "home"))
) {
  const startedProgress = screen === "intro";
  if (startedProgress) beginProgress();
  gear();
}
if (!developerMode) {
  installCloudSync();
  window.addEventListener("swarm-progress-saved", updateWeeklyBadge);
  window.addEventListener("swarm-cloud-progress", updateWeeklyBadge);
  document.addEventListener("visibilitychange", updateWeeklyBadge);
  window.addEventListener("swarm-progress-saved", updateBuddyCareBadge);
  window.addEventListener("swarm-cloud-progress", updateBuddyCareBadge);
  document.addEventListener("visibilitychange", updateBuddyCareBadge);
  setInterval(updateWeeklyBadge, 60000);
  window.addEventListener("swarm-cloud-progress", () => {
    if (mode !== "normal" || saving) return;
    try {
      const latest = loadProgress("normal");
      if (latest) {
        save = latest;
        saveEpoch = captureSaveEpoch(latest);
        checkpointNow();
      }
    } catch {
      /* The ordinary save-conflict path preserves unresolved local work. */
    }
  });
}
let checkpointAt = 0;
let checkpointErrorShown = false;
/** 中断データを消せたかを返す。戦果の保存後は受領記録も再開を防ぐため、失敗しても進める。 */
function discardCheckpoint(previousRun?: string) {
  if (developerMode || mode !== "normal") return true;
  try {
    clearBattleCheckpoint(localStorage, previousRun);
    return true;
  } catch {
    return false;
  }
}
function checkpointNow() {
  if (
    developerMode ||
    mode !== "normal" ||
    saving ||
    !world ||
    screen !== "battle"
  )
    return;
  try {
    writeBattleCheckpoint(world, save);
    checkpointAt = performance.now();
  } catch {
    if (!checkpointErrorShown) {
      checkpointErrorShown = true;
      notice = "戦闘の中断保存ができません。進行保存は保持しています。";
      if (!document.hidden) message(notice);
    }
  }
}
// Persist periodically as mobile operating systems may terminate without pagehide.
setInterval(() => {
  if (performance.now() - checkpointAt >= 5000) checkpointNow();
}, 5000);
window.addEventListener("pagehide", checkpointNow, { capture: true });
function offerBattleResume(
  checkpoint: BattleCheckpoint,
  unsaved: PendingOutcome,
) {
  const d = dialog(
    "中断した作戦",
    `<p>${stageLabel(checkpoint.world.solo!.stage)}・${Math.floor(checkpoint.world.time)}秒時点から再開できます。直前の最大約5秒は戻る場合があります。終了するとコイン・武装片は入りません。</p><button id="pt-resume-battle">作戦を再開</button><button id="pt-discard-battle">中断した作戦を終了</button>`,
  );
  d.querySelector(".dialog-close")?.remove();
  d.addEventListener("cancel", (e) => e.preventDefault());
  d.querySelector<HTMLButtonElement>("#pt-resume-battle")!.onclick = () => {
    stage = checkpoint.world.solo!.stage;
    difficulty = checkpoint.world.solo!.difficulty;
    d.close();
    void launch(checkpoint);
  };
  d.querySelector<HTMLButtonElement>("#pt-discard-battle")!.onclick = () => {
    const discarded = discardCheckpoint(
      checkpoint.world.training === true ? undefined : save.result?.run,
    );
    d.close();
    if (discarded && unsaved.kind === "failed") loadMode("normal");
    if (!discarded)
      message(
        "中断した作戦を端末から消せませんでした。次に起動した時、もう一度表示されることがあります。進行の保存はそのままです。",
      );
  };
  showPendingOutcome(unsaved, d);
}
const unauthorizedDeveloper = developerRequested && !developerMode;
const retryLaunch =
  sampleMenus || unauthorizedDeveloper
    ? null
    : sessionStorage.getItem(retryKey);
if (!sampleMenus && !unauthorizedDeveloper) sessionStorage.removeItem(retryKey);
if (!entry.resume && retryLaunch && save && save.result?.choice !== "pending") {
  try {
    const retry = JSON.parse(retryLaunch);
    if (
      retry.mode === mode &&
      Number.isInteger(retry.stage) &&
      retry.stage >= 1 &&
      validSoloStage(retry.stage) &&
      ["normal", "medium"].includes(retry.difficulty)
    ) {
      stage = retry.stage;
      difficulty = retry.difficulty;
      void launch();
    }
  } catch {
    /* An invalid navigation hint never changes saved progression. */
  }
}
requestAnimationFrame(frame);
if (unauthorizedDeveloper) openDeveloperEntry();
if (developerMode) {
  let checking = false;
  const verify = async () => {
    if (checking || document.hidden) return;
    checking = true;
    if (!(await checkDeveloperSession())) returnToNormal();
    checking = false;
  };
  setInterval(() => {
    void verify();
  }, 60000);
  window.addEventListener("pageshow", (event) => {
    if (event.persisted) void verify();
  });
  document.addEventListener("visibilitychange", () => {
    void verify();
  });
}
if (import.meta.env.DEV)
  Object.defineProperty(window, "__playtest", {
    get: () => ({
      completeDefenseForTest: (win: boolean) => {
        if (!world?.defense || screen !== "battle")
          throw Error("No active defense fixture");
        if (win) world.time = world.defense.duration;
        else world.defense.armory.hp = 0;
        step(world, { solo: controls.read() });
        finishDaily();
      },
      screen,
      mode,
      world: world ? structuredClone(world) : null,
      save: save ? structuredClone(save) : null,
      paused,
      modalCount,
      encounterActive,
      camera: {
        position: view.camera.position.toArray(),
        quaternion: view.camera.quaternion.toArray(),
        fov: view.camera.fov,
      },
      loadReady,
      mapAssets: view.mapAssets.status.map((state) => ({ ...state })),
      trooper: (() => {
        const model = view.players.get("solo");
        const trooper = model?.userData.trooper;
        return trooper
          ? { loaded: true, bones: trooper.bones.length }
          : { loaded: false, error: model?.userData.trooperError ?? null };
      })(),
      input: { ...controls.input },
      renderedEnemies: Object.fromEntries(
        [...view.structures].map(([kind, visual]) => [
          kind,
          [...visual.controller.states.keys()],
        ]),
      ),
    }),
  });
