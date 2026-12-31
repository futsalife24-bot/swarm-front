import { applyBuddyAction, type BuddyAction } from "./buddy-controller";
import {
  readBuddyCare,
  recordOrihaCare,
  takeOrihaCelebration,
} from "./buddy-care";
import { getBuddySkillView, getBuddyUiState } from "./buddy-presentation";
import {
  mountBuddyMenu,
  createBuddySkillButton,
  type BuddyTab,
} from "./buddy-ui";
import type { BuddyId } from "../shared/buddy-progression";
import { BUDDY_RECRUIT_RULES } from "../shared/buddy-progression";
import { persistProgress, type ProgressSave } from "./progression-save";
import type { Controls } from "./input";
import type { Sound } from "./audio";
import type { World } from "../shared/game";
import type { Weapon } from "../shared/defs";
import "./buddy-bindings.css";

/** Claudeの表示契約を既存保存へ接続。保存成功後だけ呼出元の状態を差し替える。 */
export function mountGameBuddyMenu(
  host: HTMLElement,
  getSave: () => ProgressSave,
  saved: (save: ProgressSave, loadout: boolean) => void,
  inBattle: () => boolean,
  sound: Sound,
  {
    tab,
    persist = persistProgress,
    weapons,
  }: {
    tab?: BuddyTab;
    persist?: (save: ProgressSave) => void;
    /** 進撃の装備と違う武器で出撃する画面（協力）だけが渡す。 */
    weapons?: () => readonly Weapon[];
  } = {},
) {
  const view = (save: ProgressSave) => getBuddyUiState(save, weapons?.());
  const act = (action: BuddyAction) => {
    const result = applyBuddyAction(getSave(), action, {
      inBattle: inBattle(),
      persist,
    });
    saved(result.save, true);
    return result;
  };
  const saveCare = (next: ProgressSave) => {
    if (inBattle()) throw Error("お世話は基地で行ってください。");
    persist(next);
    saved(next, false);
  };
  return mountBuddyMenu(
    host,
    view(getSave()),
    {
      requestId: () => crypto.randomUUID(),
      chooseStarter: (id) =>
        view(act({ kind: "starter", buddyId: id as BuddyId }).save),
      equip: (id) =>
        view(act({ kind: "equip", buddyId: id as BuddyId | null }).save),
      breakthrough: (id) =>
        view(act({ kind: "breakthrough", buddyId: id as BuddyId }).save),
      draw: (requestId) => {
        const result = act({ kind: "draw", requestId });
        return {
          state: view(result.save),
          outcome: {
            ...result.receipt!,
            fragmentsGained: result.receipt!.duplicate
              ? BUDDY_RECRUIT_RULES.duplicateFragments
              : 0,
          },
        };
      },
      care: {
        read: () => readBuddyCare(getSave().buddies),
        care: (kind) => {
          const { save, entry } = recordOrihaCare(getSave(), kind);
          saveCare(save);
          return entry;
        },
        celebrate: () => {
          const current = getSave();
          const next = takeOrihaCelebration(current);
          if (next === current) return false;
          saveCare(next);
          return true;
        },
      },
      sound: (cue) => sound.play(cue),
    },
    { tab },
  );
}

export function attachBuddySkill(
  controls: Controls,
  sound: Sound,
  place: () => void,
) {
  const skill = createBuddySkillButton({
    keyHint: "G",
    // 自動チャージ方式：押した瞬間に送る。離した時は何もしない（長押し強化は廃止）。
    onActivate: () => controls.activateBuddySkill(),
    onHoldStart: () => controls.activateBuddySkill(),
    onHoldEnd: () => {},
    sound: (cue) => sound.play(cue),
  });
  skill.element.id = "buddy";
  skill.element.hidden = true;
  skill.element.title =
    "固有スキル（G）：自動でチャージ（8秒で1段階・最大3段階）。押すと溜まった段階を全部使って発動";
  skill.element.dataset.buddyActive = "false";
  const placeholder = document.getElementById("buddy");
  if (placeholder) placeholder.replaceWith(skill.element);
  else document.getElementById("controls")!.append(skill.element);
  return {
    update(world: World | null, ownerId: string, active: boolean) {
      const state = getBuddySkillView(world, ownerId, active);
      const changed =
        (skill.element.dataset.buddyActive === "true") !== !!state;
      skill.element.dataset.buddyActive = String(!!state);
      skill.update(state);
      if (changed) place();
    },
  };
}
