import type { MenuDestination } from "./menu-navigation";
import {
  unlockState,
  type UnlockEntry,
  type UnlockState,
  type UnlockContext,
} from "./unlock-stage";
import { hasSeen } from "./tutorial-flags";
import type { ProgressSave } from "./progression-save";

const UNLOCK_TERMINAL_FLAGS = [
  "ftue:unlock:all",
  "ftue:unlock:1",
  "ftue:unlock:2",
  "ftue:unlock:3",
] as const;

export function currentCampaignUnlock(
  save: ProgressSave | null,
  context: UnlockContext,
) {
  return unlockState(
    save,
    { seen: UNLOCK_TERMINAL_FLAGS.filter((flag) => hasSeen(flag)) },
    context,
  );
}

const NAV_UNLOCK_ENTRIES: Partial<Record<MenuDestination, UnlockEntry>> = {
  base: "base",
  armory: "weapons",
  workshop: "workshop",
  supply: "supply",
  voiceShop: "base",
  report: "enemyReport",
};

export type BaseCardEntry =
  | "weapons"
  | "accessories"
  | "growth"
  | "buddy"
  | "supply"
  | "voiceShop"
  | "survivalCards"
  | "workshop";

export interface BaseCardView {
  disabled: boolean;
  ariaDisabled: boolean;
  status: string;
}

export function campaignMenuUnlocked(
  destination: MenuDestination,
  unlock: UnlockState,
) {
  const entry = NAV_UNLOCK_ENTRIES[destination];
  return !entry || unlock.entries[entry].open;
}

export function baseCardView(
  unlock: UnlockState,
  entry: BaseCardEntry,
  openStatus: string,
  modeDisabled = false,
): BaseCardView {
  const unlockEntry = entry === "voiceShop" ? "base" : entry;
  const { open, reason } = unlock.entries[unlockEntry];
  return {
    disabled: modeDisabled || !open,
    ariaDisabled: !open,
    status: open ? openStatus : reason,
  };
}
