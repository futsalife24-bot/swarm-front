/** Short, verified help for the loading screen and the existing guide. */
export const BATTLE_TIPS = [
  "設定・操作の「データを事前ダウンロード」で素材を保存できます。通信が安定した場所でどうぞ。",
  "音が聞こえないときは、設定・操作の音量と試聴、端末の消音を確認してください。",
  "操作ボタンは設定・操作の「操作ボタンの配置」で動かせます。",
  "出撃は横向きで。途中で画面を回したら、横向きに戻して再開してください。",
  "生存戦は専用の武器から始まり、戦闘中にカードを選んで強くしていく作戦です。",
] as const;

let next = 0;
export function nextBattleTip() {
  const tip = BATTLE_TIPS[next % BATTLE_TIPS.length]!;
  next++;
  return tip;
}
