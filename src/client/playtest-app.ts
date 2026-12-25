import { navigateGameMenu, retryGameDocument } from "./exit-confirmation";
import {
  destinationLabel,
  installMenuNavigation,
  readMenuDestination,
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
import { BUDDY_IDS, buddyLevel } from "../shared/buddy-progression";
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
import { hasFirstSupplyTen } from "../shared/supply-contract";
import { currentCampaignUnlock } from "./unlock-wiring";
import {
  baseCardView,
  campaignMenuUnlocked,
  type BaseCardEntry,
} from "./unlock-wiring";
import { createSupplyService, type SupplyError } from "./supply-service";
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
import { recoverUnsavedResult } from "./save-recovery";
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
  const selectedBuddy = save.buddies?.selected;
  if (!daily && selectedBuddy && save.buddies?.owned[selectedBuddy]) {
    world.buddies = createBuddyBattleState(world);
    equipBattleBuddy(
      world.buddies,
      actor,
      selectedBuddy,
      buddyLevel(save.buddies.owned[selectedBuddy]!),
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
        : "<p>敗北として進捗コインを受け取ります。未確定武器は失います。</p>",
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
  if (screen === "down") return;
  setScreen("down");
  if (!SHOW_AD_UI && world?.solo && !world.defense) {
    // 復活がないので敗北はここで決まる。この画面で閉じても報酬を失わないよう先に保存する。
    settleDefeat(downScreen);
    return;
  }
  discardCheckpoint();
  downScreen();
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
  settleDefeat(result);
}
/** 倒れた・リタイアした出撃を、画面の操作を待たずに敗北として保存する。 */
function settleDefeat(after: () => void) {
  const w = world!,
    retired = w.players[0].hp > 0;
  recordRaisingResult(w, {
    mode: "campaign",
    outcome: retired ? "retire" : "defeat",
    stage: w.solo!.stage,
    difficulty: w.solo!.difficulty,
    test: mode === "test",
  });
  finish(w, false, "リタイア／敗北確定");
  commit(grantDefeat(save, w, retired), after);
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
function endCollection() {
  if (!save.result) return;
  let collected = save;
  if (world?.solo) {
    collectRemainingSolo(world);
    const known = new Set(save.result.weapons.map((w) => w.id));
    const items = (world.pending.solo as NewWeapon[]).filter(
      (w) => !known.has(w.id),
    );
    const powder = Math.max(
      0,
      (world.solo.powderCollected ?? 0) - (save.result.powderCollected ?? 0),
    );
    if (items.length || powder)
      collected = appendCollected(save, items, powder);
  }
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
function announceUnlockStage(stage: number, first: boolean) {
  if (developerMode || mode !== "normal" || !first) return;
  if (stage !== 2 && stage !== 3) return;
  if (stage === 2 && hasSeen("ftue:unlock:3")) return;
  const flag = stage === 2 ? "ftue:unlock:2" : "ftue:unlock:3";
  if (hasSeen(flag)) return;
  markSeen(flag);
  const status = ui.querySelector<HTMLElement>(".pt-status");
  if (notice || !status || status.textContent?.trim()) return;
  const text =
    stage === 2
      ? "育成・週間ミッションが開きました"
      : "アクセサリ・工房・日替わり防衛・生存カードが開きました";
  status.textContent = text;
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
    `<div class="pt-result"><aside><div class="pt-summary"><span>${Math.floor(r.time)}秒</span><span>${r.kills}撃破</span>${resourceFrame("coins", r.coins * (r.choice === "ad" ? 2 : 1) + r.firstCoins, "gain")}${resourceFrame("powder", (r.powder ?? 0) + (r.defeatPowder ?? 0), "gain")}</div><p>${stageLabel(r.stage)} ${r.difficulty === "normal" ? "通常" : "中難易度"}</p><p>${r.missions.map((v, i) => `${i + 1}${v ? "✓" : "○"}`).join("　")}</p>${r.first ? `<p>初達成 ${r.stage === 21 ? `${resourceFrame("coins", 500, "gain")}＋武器3個` : `${resourceFrame("points", 3, "gain")}${r.stage <= 4 && r.difficulty === "normal" ? resourceFrame("materials", 1, "gain") : ""}`}</p>` : ""}<button id="pt-result-retry" class="primary">装備変更・再出撃</button></aside><section><div data-result-triage></div></section></div>`,
    false,
  );
  const triage = new TriageState();
  triage.open = true;
  organizeRewards(r.weapons, triage);
  if (r.win) {
    const estimate = r.supplyEstimate;
    const fixed = estimate
      ? estimate.first + estimate.stars + estimate.front
      : 0;
    const change = r.first ? nextStageDropChange(r.stage, r.difficulty) : null;
    ui.querySelector(".pt-summary")!.insertAdjacentHTML(
      "beforeend",
      `<span class="pt-ticket-estimate">補給券 最大+${fixed + SUPPLY_GRANTS.weeklyClear + SUPPLY_GRANTS.dailyFirstClear}枚（見込み）</span>`,
    );
    ui.querySelector(".pt-result > section")!.insertAdjacentHTML(
      "afterbegin",
      `<p class="pt-reward-notes">${estimate ? `初回 ${estimate.first}／星 ${estimate.stars}／最高到達 ${estimate.front}／` : ""}週${SUPPLY_GRANTS.weeklyClearCap}回までのクリア +${SUPPLY_GRANTS.weeklyClear}／当日の初クリア +${SUPPLY_GRANTS.dailyFirstClear}（当日未受領時）<br>${transferCode() ? "クラウド同期後に補給へ反映" : "クラウド保存を作ると受け取れます"}${change ? `<br>${esc(change)}` : ""}</p>${survivalBreakthroughRewardMarkup(save, r)}`,
    );
  }
  bind("pt-result-retry", gear);
  if (
    r.win &&
    !developerMode &&
    mode === "normal" &&
    r.first &&
    r.stage === 1
  ) {
    const offer = (ticketsAvailable: number | "cloud-required") => {
      const route = firstVictoryRoute({
        normalMode: mode === "normal",
        developerMode,
        firstVictory: r.first,
        stage: r.stage,
        firstBuddyChosen: save.buddies?.starterChosen === true,
        firstSupplyDone: hasFirstSupplyTen(save.receipts),
        ticketsAvailable,
      });
      if (
        route === "none" ||
        screen !== "result" ||
        save.result?.run !== r.run
      )
        return;
      ftueRouteToSupply = save.buddies?.starterChosen === true;
      const primary = $("pt-result-retry");
      primary.textContent =
        route === "buddy" ? "最初のバディを選ぶ" : "初回補給を受け取る";
      primary.onclick = () => {
        if (route === "buddy") {
          ftueRouteToSupply = true;
          buddy();
        } else {
          supplyFirstTime = true;
          supply();
        }
      };
      primary.insertAdjacentHTML(
        "afterend",
        '<button id="pt-result-ftue-original">装備変更・再出撃</button>',
      );
      bind("pt-result-ftue-original", gear);
    };
    void createSupplyService()
      .status()
      .then(
        (snapshot) => offer(snapshot.tickets),
        (error: SupplyError) => {
          // クラウド保存の作成は補給の画面でできる。案内ごと消さない。
          if (error.cloudRequired) offer("cloud-required");
          else if (
            screen === "result" &&
            save.result?.run === r.run &&
            !hasFirstSupplyTen(save.receipts)
          )
            $("pt-result-retry").insertAdjacentHTML(
              "afterend",
              `<p data-first-supply-later role="status">初回補給10連は、通信できる時に基地の「${destinationLabel("supply")}」で受け取れます。</p>`,
            );
        },
      );
  }
  // 敗北は作戦キュー adv-failed の声が先に鳴るため、勝利の時だけ案内する。
  if (r.win && hasSeen(`ftue:tutorial-run:${r.run}`)) {
    if (!hasSeen("ftue:tutorial-result")) {
      markSeen("ftue:tutorial-result");
      tutorialVoice.replace("tut2-first-clear", "tut-enemy-info");
    }
  } else if (r.win) sound.announce("result-win", `${r.run}:result`);
  if (r.win) guide("result");
  if (r.win) announceUnlockStage(r.stage, r.first);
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
          screen === "collection" ||
          tutorialStage?.playing === true),
      controls.scoped,
      controls.aiming,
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
let firstTitleOpening = false;
let tutorialStage: TutorialStage | undefined;
let firstBattleVoice:
  { run: string; killed: boolean; hurt: boolean } | undefined;
const buddySkill = attachBuddySkill(controls, sound, () =>
  placeControls(layout),
);
let activeBuddyMenu: ReturnType<typeof mountGameBuddyMenu> | undefined;
let activeSupplyMenu: ReturnType<typeof mountSupplyMenu> | undefined;
let ftueRouteToSupply = false;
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
const PENDING_RESULT_KEY = "swarm-front-pending-result-v3";
function forgetPendingResult() {
  try {
    sessionStorage.removeItem(PENDING_RESULT_KEY);
  } catch {
    /* Replay is idempotent. */
  }
}
function showSaveConflict(base: ProgressSave, pending: ProgressSave) {
  saving = pending;
  paused = true;
  controls.enabled = false;
  controls.reset();
  const hasResult =
    !!pending.result &&
    JSON.stringify(base.result) !== JSON.stringify(pending.result);
  const recovery = {
    base: structuredClone(base),
    pending: structuredClone(pending),
  };
  let retained = false;
  if (hasResult) {
    try {
      sessionStorage.setItem(PENDING_RESULT_KEY, JSON.stringify(recovery));
      retained = true;
    } catch {
      /* Keep the in-memory battle result and offer a downloadable copy. */
    }
  }
  const d = dialog(
    "保存データが更新されています",
    `<div id="pt-save-conflict"><p role="status">${hasResult ? "未保存の戦果を、最新の武器庫へ重複しないよう反映します。" : "別の保存更新を検出しました。最新のデータを読み込み、操作をやり直せます。"}</p>${hasResult ? '<button id="pt-recover-result">戦果を最新の保存へ反映</button>' : '<button id="pt-reload-save">最新の保存で再開</button>'}<button id="pt-export-unsaved">未保存データの控えを書き出す</button>${hasResult && !retained ? "<p>このタブの控えを保存できませんでした。反映が済むまで画面を閉じず、先に控えを書き出してください。</p>" : ""}</div>`,
  );
  let completed = false;
  d.querySelector<HTMLButtonElement>("#pt-export-unsaved")!.onclick = () =>
    download(
      new Blob([JSON.stringify(recovery)], { type: "application/json" }),
      "swarm-front-unsaved-result.json",
    );
  const resume = () => {
    try {
      const latest = hasResult
        ? recoverUnsavedResult(recovery.base, recovery.pending)
        : loadProgress("normal");
      if (!latest) throw new Error("最新の保存が見つかりません。");
      if (hasResult) forgetPendingResult();
      save = latest;
      saving = undefined;
      retryAfter = undefined;
      paused = false;
      completed = true;
      d.close();
      notice = hasResult
        ? "未保存の戦果を反映しました。"
        : "最新の保存を読み込みました。操作をやり直してください。";
      home();
    } catch (error) {
      d.querySelector('[role="status"]')!.textContent = (
        error as Error
      ).message;
    }
  };
  d.querySelector<HTMLButtonElement>(
    hasResult ? "#pt-recover-result" : "#pt-reload-save",
  )!.onclick = resume;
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
      previousMenus.push({ screen, family: armoryKind });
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
    } else if (next === "result" && save?.result?.win === false) {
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
        : next === "tutorial-stage"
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
    const journal =
      mode === "normal" ? sessionStorage.getItem(PENDING_RESULT_KEY) : null;
    if (journal) {
      const { base, pending } = JSON.parse(journal) as {
        base: ProgressSave;
        pending: ProgressSave;
      };
      found = recoverUnsavedResult(base, pending);
      forgetPendingResult();
      notice = "未保存だった戦果を復元しました。";
    }
    // 既存のプレイヤーには訓練の誘いと初回ガイドを自動で出さない（判断点5）。
    if (mode === "normal") {
      ensureTutorialFlags(!!found);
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
      return;
    }
    save = promoteWaiting(found, localStorage);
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
    if (save.result?.choice === "pending") {
      if (!save.result.collectionDone) {
        commit(prepareChoice(save, Math.random), choice);
        return;
      }
      choice();
    } else home();
  } catch (e) {
    setScreen("blocked");
    let pendingJournal: string | null = null;
    try {
      pendingJournal = sessionStorage.getItem(PENDING_RESULT_KEY);
    } catch {
      /* Storage can be unavailable; keep the original error visible. */
    }
    ui.innerHTML = `<section class="pt-screen"><h1>保存を読めません</h1><p>${esc((e as Error).message)}</p><p>上書きは停止しています。</p><button id="pt-export">保存を書き出す</button>${pendingJournal ? '<p>未保存の戦果の控えが残っています。書き出して保管できます。保存できる状態になったら再試行してください。</p><button id="pt-export-unsaved">未保存の戦果を書き出す</button><button id="pt-retry-recovery">復元を再試行</button>' : ""}</section>`;
    bind("pt-export", () =>
      download(
        new Blob([localStorage.getItem(newSaveKey(mode)) ?? ""]),
        `progression-${mode}.json`,
      ),
    );
    if (pendingJournal) {
      bind("pt-export-unsaved", () =>
        download(
          new Blob([pendingJournal!], { type: "application/json" }),
          "unsaved-result.json",
        ),
      );
      bind("pt-retry-recovery", () => loadMode(mode));
    }
  }
}
function onboard() {
  showHome(false);
}
function home() {
  if (save.result?.choice === "pending") {
    choice();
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
  if (newTutorialCampaign) markSeen("ftue:tutorial-campaign");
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
    p = soldier(save);
  header(
    "出撃準備",
    `<div class="gear-workspace"><aside class="gear-brief"><section class="mission-select"><div class="section-label"><span>01 出撃先</span></div><select id="pt-stage" aria-label="ステージ">${SOLO_STAGE_IDS.map((id) => `<option value="${id}" ${id === stage ? "selected" : ""}>${esc(stagePickerLabel(save, id))}</option>`).join("")}</select><div class="pt-difficulty"><select id="pt-difficulty" aria-label="難易度"><option value="normal">通常</option><option value="medium">ハード</option><option value="expert" disabled>EXPERT（未解放）</option></select><small title="クリア報酬">${resourceFrame("coins", victoryCoins(stage, difficulty), "gain")}</small></div></section><section class="equipment-select"><div class="section-label"><span>02 入替先</span><small>一覧タップで変更</small></div><div class="loadout-slots">${p.equipped
      .map((id, i) => {
        const w = save.inventory.find((w) => w.id === id)!;
        return `<button data-gear-slot="${i}" aria-pressed="${selectedGearSlot === i}"><span class="slot-number">0${i + 1}</span><span class="slot-info"><small class="pt-grade-${weaponTier(w)}">装備${i + 1} ${selectedGearSlot === i ? "選択中 · " : ""}${weaponGrade(w)}</small><b>${esc(WEAPONS[w.kind].name)}</b><strong>${esc(effectLabel(w))}</strong></span><i>入替先 ›</i></button>`;
      })
      .join(
        "",
      )}</div>${setButtons(save)}</section></aside><section class="gear-arsenal"><div class="slot-hint"><b>所持武器</b><span>タップで比較・装備変更</span></div>${weaponList(allWeapons(save), "gear")}</section></div><footer class="gear-footer field-footer"><p class="status">${!ready ? "通常ステージのクリアで解放されます。" : save.pending.length ? `整理待ち ${save.pending.length}丁（出撃できます）${save.pending.length >= 60 ? " 武器一覧でまとめて整理できます" : ""}` : `装備${selectedGearSlot + 1}を選択中 · 一覧タップで入替`}<small>${m.map((v, i) => `${v ? "✓" : "○"} ${["クリア", cfg.timeLimit + "秒以内", "救急箱・復活なし"][i]}`).join(" · ")}</small></p><button id="pt-start" class="primary" ${ready ? "" : "disabled"}>ソロ出撃 ↗</button></footer>`,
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
  if (firstSupplyGearNotice) {
    firstSupplyGearNotice = false;
    const status = ui.querySelector(".gear-footer .status")!;
    status.firstChild!.textContent = FIRST_SUPPLY_GEAR_NOTICE;
  }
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
  guide("gear");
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
  setScreen("workshop");
  openWeaponWorkshop(ui, localStorage, () => {
    save = loadProgress("normal") ?? save;
    backToMenu();
  });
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
      ${card("pt-base-buddy", "buddy", "バディ", "編成・育成・招集", buddyUnchosen ? "最初の1体 未選択" : `所持 ${Object.keys(save.buddies?.owned ?? {}).length}/${BUDDY_IDS.length}体`)}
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
  guide("base");
}
let supplyFirstTime = false;
let firstSupplyGearNotice = false;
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
  const supplyGuide = guide("supply");
  if (developerMode) {
    activeSupplyMenu = mountSupplyPreview(
      ui.querySelector(".pt-supply")!,
      () => sound.effectsVolume,
    );
    return;
  }
  const firstTimeSupply = supplyFirstTime;
  supplyFirstTime = false;
  if (
    hasSeen("ftue:tutorial-campaign") &&
    highestClearedStage(save) >= 1 &&
    save.buddies?.starterChosen &&
    !hasSeen("ftue:tutorial-supply") &&
    !(save.receipts ?? []).some((receipt) => receipt.startsWith("supply:"))
  ) {
    markSeen("ftue:tutorial-supply");
    if (!supplyGuide) tutorialVoice.say("tut-supply");
    tutorialVoice.say("tut2-first-supply");
  }
  activeSupplyMenu = mountSupplyMenu(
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
        if (!firstTimeSupply) return;
        firstSupplyGearNotice = true;
        queueMicrotask(() => gear());
      },
      prefetch: () => {
        void createSupplyService()
          .status()
          .then(() => void loadSupplyReveal())
          .catch(() => undefined);
      },
    },
  );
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
      if (firstStarter && ftueRouteToSupply) {
        supplyFirstTime = true;
        ftueRouteToSupply = false;
        queueMicrotask(() => supply());
      }
    },
    () => screen === "battle",
    sound,
    { tab, persist: persistCampaignProgress },
  );
  // G10: 最初の1体が未選択のときだけ。最初の1体を選んだら既読。
  if (save.buddies?.starterChosen) completeFirstGuide("buddy-menu");
  else guide("buddy-menu");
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
  setScreen("growth");
  const p = soldier(save);
  header(
    "兵士の育成",
    `<div class="pt-growth">${growthMarkup(p.levels, save.unlocked, save.materials)}<p id="pt-point-preview" aria-live="polite">${resourceFrame("points", spent(p.levels), "used")} / ${save.points}</p><button id="pt-allocate">配分を確定</button><button id="pt-growth-cancel">編集をキャンセル</button></div>`,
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
loadMode("normal");
const requestedMenu = readMenuDestination(
  new URLSearchParams(location.search).get("menu"),
);
if (requestedMenu && (screen === "intro" || screen === "home")) {
  navigateCampaignMenu(requestedMenu);
} else if (
  new URLSearchParams(location.search).get("base") === "1" &&
  (screen === "intro" || screen === "home")
) {
  // Use the ordinary entry so new saves still require confirmation, while
  // blocked saves and pending rewards retain their recovery screen.
  if (!campaignMenuUnlocked("base", currentUnlock()))
    navigateCampaignMenu("title");
  else $("open-armory").click();
}
if (
  new URLSearchParams(location.search).get("solo") === "1" &&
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
        checkpointNow();
      }
    } catch {
      /* The ordinary save-conflict path preserves unresolved local work. */
    }
  });
}
let checkpointAt = 0;
let checkpointErrorShown = false;
function discardCheckpoint() {
  if (developerMode || mode !== "normal") return;
  try {
    clearBattleCheckpoint();
  } catch {
    /* A result receipt also prevents replay. */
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
if (!developerMode && save && screen === "home") {
  try {
    const checkpoint = readBattleCheckpoint(save);
    if (checkpoint) {
      const d = dialog(
        "中断した作戦",
        `<p>${stageLabel(checkpoint.world.solo!.stage)}・${Math.floor(checkpoint.world.time)}秒時点から再開できます。直前の最大約5秒は戻る場合があります。</p><button id="pt-resume-battle">作戦を再開</button><button id="pt-discard-battle">中断した作戦を終了</button>`,
      );
      d.querySelector(".dialog-close")?.remove();
      d.addEventListener("cancel", (e) => e.preventDefault());
      d.querySelector<HTMLButtonElement>("#pt-resume-battle")!.onclick = () => {
        stage = checkpoint.world.solo!.stage;
        difficulty = checkpoint.world.solo!.difficulty;
        d.close();
        void launch(checkpoint);
      };
      d.querySelector<HTMLButtonElement>("#pt-discard-battle")!.onclick =
        () => {
          // 戦闘中のリタイアと同じ扱い。進捗コインを渡してから中断保存を消す。
          let next = save;
          try {
            next = grantDefeat(save, checkpoint.world, true);
          } catch {
            /* 記録できない古い中断保存でも、終了は必ずできるようにする。 */
          }
          const coins = next.coins - save.coins;
          const closed = () => {
            discardCheckpoint();
            d.close();
            if (coins)
              message(`中断した作戦を終了しました。進捗コイン +${coins}`);
          };
          if (next === save) closed();
          else commit(next, closed);
        };
    }
  } catch (error) {
    message((error as Error).message);
  }
}
const unauthorizedDeveloper = developerRequested && !developerMode;
const retryLaunch =
  sampleMenus || unauthorizedDeveloper
    ? null
    : sessionStorage.getItem(retryKey);
if (!sampleMenus && !unauthorizedDeveloper) sessionStorage.removeItem(retryKey);
if (retryLaunch && save && save.result?.choice !== "pending") {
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
