/**
 * 読み込みの段階。prepareBattle（battle-loading.ts）が実際に持つ工程だけを並べる。
 * `match` は prepareBattle が報告する工程名（status.stage）の先頭と照合する。
 */
export const BATTLE_LOADING_STEPS = [
  { label: "素材", match: /^素材/ },
  { label: "敵", match: /^敵の素材/ },
  { label: "マップ・兵士", match: /^(バディ|マップ|遠景|兵士)/ },
  { label: "描画の準備", match: /^描画の準備/ },
] as const;

/** 工程名から段階の位置を返す。完了は段階数、未知の名前は -1（位置を変えない）。 */
export function battleLoadingStepIndex(stage: string) {
  if (stage === "完了") return BATTLE_LOADING_STEPS.length;
  return BATTLE_LOADING_STEPS.findIndex((step) => step.match.test(stage));
}

/** 旧版・改装版共通の読み込み表示。準備処理と開始条件は呼び出し側で管理する。 */
export function battleLoadingMarkup(manualEntry = false) {
  const steps = BATTLE_LOADING_STEPS.map(
    (step, i) =>
      `<li class="pt-step" data-step="${i}" data-state="${i === 0 ? "current" : "pending"}"><i aria-hidden="true"></i>${step.label}</li>`,
  ).join("");
  return `<section class="pt-loading" aria-label="戦場の読み込み"><h1>戦場を準備中</h1><progress id="pt-progress" aria-label="準備の進捗" max="100" value="0"></progress><b id="pt-load-percent">0%</b><div id="pt-load-stage" role="status"><ol class="pt-steps" aria-label="準備の段階">${steps}</ol><span id="pt-load-elapsed">経過 0秒</span></div><small>初回は準備に数十秒かかる場合があります。端末や通信環境によって変わります。</small>${manualEntry ? '<p>自動回復と回復ドロップを活用しましょう。</p><button id="pt-enter" class="primary" hidden>タップで戦場へ</button><div id="pt-load-error"></div>' : ""}</section>`;
}

/** 準備完了時に見出しを切り替え、全段階を点灯する。動きを抑える設定でも同じ内容を出す。 */
export function markBattleLoadingReady() {
  const section = document.querySelector<HTMLElement>(".pt-loading");
  if (!section) return;
  section.dataset.state = "ready";
  setStepStates(section, BATTLE_LOADING_STEPS.length);
  const heading = section.querySelector("h1");
  if (heading) heading.textContent = "準備完了";
}

function setStepStates(section: ParentNode, index: number) {
  section.querySelectorAll<HTMLElement>(".pt-step").forEach((el, i) => {
    el.dataset.state = i < index ? "done" : i === index ? "current" : "pending";
  });
}

/**
 * 呼び出し側の既存進捗更新と併用する。完了またはエラー後は呼ばない。
 * 段階は実測の工程名だけで進み、戻らない（見かけだけの先行はしない）。
 */
export function updateBattleLoadingStatus(status: {
  stage: string;
  elapsedSeconds: number;
}) {
  const section = document.querySelector<HTMLElement>(".pt-loading");
  const elapsed = document.getElementById("pt-load-elapsed");
  if (elapsed) elapsed.textContent = `経過 ${status.elapsedSeconds}秒`;
  if (!section) return;
  const index = battleLoadingStepIndex(status.stage);
  const shown = Number(section.dataset.step ?? 0);
  if (index <= shown && section.dataset.step !== undefined) return;
  if (index < 0) return;
  section.dataset.step = String(index);
  setStepStates(section, index);
}
