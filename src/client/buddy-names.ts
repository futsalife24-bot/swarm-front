import { isBuddyId, type KnownBuddyId } from "../shared/buddy-progression";
import { BUDDY_ASSETS } from "./buddy-assets";
// @ts-expect-error ロビーの名簿は素のJSモジュール
import { BUDDY_CAST } from "./lobby/buddyCast.js";

/** 画面に出す名前。新しい34体はロビーの名簿と同じ呼び名を使う。 */
export function buddyName(id: KnownBuddyId): string {
  if (isBuddyId(id)) return BUDDY_ASSETS[id].name;
  return (
    (BUDDY_CAST as { id: string; name: string }[]).find((b) => b.id === id)
      ?.name ?? id
  );
}
