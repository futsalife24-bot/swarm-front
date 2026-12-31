/**
 * 戦果に添えるクラウド保存の状態。接続情報が壊れていても戦果の操作は止めない。
 * 壊れた情報は消さず、その内容も例外文も表示しない。
 */
export function resultCloudNote(readCode: () => string | null) {
  try {
    return readCode()
      ? "クラウド同期後に補給へ反映"
      : "クラウド保存を作ると受け取れます";
  } catch {
    return "クラウド接続情報を確認できません。戦果は端末に保存済みです";
  }
}
