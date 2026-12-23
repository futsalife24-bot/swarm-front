import "./sortie-load.css";
import { nextBattleTip } from "./battle-tips";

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

/** Describe actual preparation work, never an estimated countdown. */
export function battleLoadingDetail(stage: string) {
  const batch = /^描画の準備（(プログラム|GPU) (\d+)\/(\d+)）$/.exec(stage);
  if (batch) {
    const label = batch[1] === "GPU" ? "描画テスト" : "描画設定";
    return `${label}　${batch[2]} / ${batch[3]}`;
  }
  if (stage.startsWith("描画の準備")) return "光と影を準備中";
  if (stage.startsWith("兵士")) return "隊員を配置中";
  if (stage === "遠景") return "遠景を読み込み中";
  if (stage === "マップ" || stage === "マップ・兵士") return "地形を読み込み中";
  if (stage === "敵の素材") return "敵のモデルを読み込み中";
  if (stage === "バディ") return "バディを準備中";
  if (stage === "完了") return "準備完了";
  return "装備を読み込み中";
}

// Decorative contour plot; no new asset request or extra WebGL context.
const terrain = `<svg class="st-field" viewBox="346 22 264 166" preserveAspectRatio="xMidYMid meet" aria-hidden="true" focusable="false">
  <defs>
    <path id="st-contour" d="M0 -104 C44 -121 102 -82 102 -49 S141 32 95 48 C61 60 45 92 21 98 S-34 111 -48 73 C-67 28 -110 54 -117 5 S-67 -25 -53 -56 S-39 -96 0 -104 Z"/>
    <g id="st-ridge"><use href="#st-contour"/><use href="#st-contour" transform="translate(3 -3) scale(.82)"/><use href="#st-contour" transform="translate(9 -5) scale(.65)"/><use href="#st-contour" transform="translate(16 -9) scale(.49)"/><use href="#st-contour" transform="translate(21 -11) scale(.32)"/><use href="#st-contour" transform="translate(23 -13) scale(.17)"/></g>
  </defs>
  <g fill="none" stroke="currentColor" opacity=".24"><use href="#st-ridge" transform="translate(507 100) rotate(-27) scale(.78 .60)"/></g>
  <path d="M417 168 436 134 471 127 495 100 524 100 552 83" fill="none" stroke="#b1ecdc" stroke-width="2" stroke-dasharray="5 5" opacity=".76"/>
  <g fill="#a8e5d5"><circle cx="417" cy="168" r="3"/><circle cx="471" cy="127" r="3"/><circle cx="524" cy="100" r="3"/></g>
  <g transform="translate(552 83)" fill="none" stroke="#f6c97b">
    <circle r="31" stroke-opacity=".38"/><circle r="19"/>
    <path d="M-43 0h18M25 0h18M0 -43v18M0 25v18" stroke-width="1.5"/>
    <path d="M0-8 8 0 0 8-8 0Z" fill="#f6c97b"/>
  </g></svg>`;

/** 旧版・改装版共通の読み込み表示。準備処理と開始条件は呼び出し側で管理する。 */
export function battleLoadingMarkup(manualEntry = false) {
  const tip = `<p class="battle-tip" role="note"><b>出撃のヒント</b><span>${nextBattleTip()}</span></p>`;
  const steps = BATTLE_LOADING_STEPS.map(
    (step, i) =>
      `<li class="pt-step" data-step="${i}" data-state="${i === 0 ? "current" : "pending"}"><i aria-hidden="true"></i>${step.label}</li>`,
  ).join("");
  if (!manualEntry) {
    return `<section class="pt-loading st-load" aria-label="戦場の読み込み">
      <div class="st-console">
        ${terrain}
        <div class="st-overline" aria-hidden="true">SWARM FRONT <em>//</em> DEPLOYMENT</div>
        <h1>戦場を準備中</h1>
        <div class="st-track">
          <span id="pt-load-detail">${battleLoadingDetail("素材")}</span>
          <b id="pt-load-percent">0%</b>
        </div>
        <progress id="pt-progress" aria-label="準備の進捗" max="100" value="0"></progress>
        <div id="pt-load-stage"><ol class="pt-steps" aria-label="準備の段階" aria-live="polite">${steps}</ol><span id="pt-load-elapsed">経過 0秒</span></div>
        ${tip}
        <small>初回は準備に数十秒かかることがあります。</small>
      </div>
    </section>`;
  }
  return `<section class="pt-loading" aria-label="戦場の読み込み"><h1>戦場を準備中</h1><progress id="pt-progress" aria-label="準備の進捗" max="100" value="0"></progress><b id="pt-load-percent">0%</b><div id="pt-load-stage" role="status"><ol class="pt-steps" aria-label="準備の段階">${steps}</ol><span id="pt-load-elapsed">経過 0秒</span></div>${tip}<small>初回は準備に数十秒かかる場合があります。端末や通信環境によって変わります。</small>${manualEntry ? '<p>自動回復と回復ドロップを活用しましょう。</p><button id="pt-enter" class="primary" hidden>タップで戦場へ</button><div id="pt-load-error"></div>' : ""}</section>`;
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
    if (i === index) el.setAttribute("aria-current", "step");
    else el.removeAttribute("aria-current");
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
  const time = `経過 ${status.elapsedSeconds}秒`;
  if (elapsed && elapsed.textContent !== time) elapsed.textContent = time;
  const detail = document.getElementById("pt-load-detail");
  if (detail) {
    const text = battleLoadingDetail(status.stage);
    if (detail.textContent !== text) detail.textContent = text;
  }
  if (!section) return;
  const index = battleLoadingStepIndex(status.stage);
  const shown = Number(section.dataset.step ?? 0);
  if (index <= shown && section.dataset.step !== undefined) return;
  if (index < 0) return;
  section.dataset.step = String(index);
  setStepStates(section, index);
}
