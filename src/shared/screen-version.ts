/**
 * 画面の世代。開いたままの古い画面では扱えない名前や形を配り始める時だけ、1増やす。
 * 増やしたサーバーを公開すると、それより古い画面に再読み込みを求める。見た目だけの更新では増やさない。
 *
 * 1: 新しいバディ34体の名前を、保存・補給・協力の部屋で読める。
 * （この仕組みより前の画面は世代を名乗らないので、0として扱う）
 */
export const SCREEN_VERSION = 1;
/**
 * 新しいバディの名前が入った保存・補給・部屋を読むのに要る世代。
 * 世代1の画面は名前を読めるだけで、新しい子は同行なし・未所持に見える。新しい子が戦う版では
 * SCREEN_VERSION と一緒に2へ上げる。上げ忘れると、世代1の画面が断られずに遊び続ける。
 * 改装版の部屋（front-network.ts）は世代を名乗らないので、世代だけで断らない。
 */
export const NEXT_BUDDY_SCREEN = 1;

/** クラウド保存と補給の要求に、画面の世代を添えるヘッダー。 */
export const SCREEN_HEADER = "X-Swarm-Screen";
/** 画面が古い時の応答。409にすると、古い画面が「保存の食い違い」として止まってしまう。 */
export const RELOAD_STATUS = 426;
/** 画面が古い時の切断。4000以上なので、以前の画面も理由を出して再接続をやめる。 */
export const RELOAD_CLOSE = 4010;
export const RELOAD_MESSAGE =
  "ゲームが新しくなっています。画面を再読み込みしてください";

/** 名乗りが無い・読めない時は、世代を持たない古い画面とみなす。 */
export function screenVersion(value: unknown) {
  const version =
    typeof value === "string" && /^\d{1,6}$/.test(value)
      ? Number(value)
      : value;
  return typeof version === "number" &&
    Number.isSafeInteger(version) &&
    version >= 0
    ? version
    : 0;
}
