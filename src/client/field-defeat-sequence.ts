/** 進撃ソロの保存済み敗北にだけ使う表示。ゲーム時計・報酬・保存に触れない。 */
const FALL_MS = 2400; // 同梱兵士GLBのDownクリップ（2.4秒）
const START_WAIT_MS = 6500; // 導入済み音声の準備が遅い場合。ミュート/欠落はこの時間を待たない。
const STALLED_MS = 1500;
const HARD_LIMIT_MS = 30000;
export function fieldDefeatSequence(options: {
  showCue: () => void;
  cancelCue: () => void;
  voice: () => number | "waiting" | "ended";
  stopVoice: () => void;
  onDown: () => void;
}) {
  const shield = document.createElement("div"), skip = document.createElement("button");
  shield.className = "field-defeat-guard";
  shield.tabIndex = -1; shield.setAttribute("role", "group"); shield.setAttribute("aria-label", "作戦失敗の演出");
  skip.className = "field-defeat-skip"; skip.type = "button"; skip.textContent = "演出をスキップ";
  shield.append(skip); document.body.append(shield);
  const abort = new AbortController();
  let done = false, timer: ReturnType<typeof setTimeout> | undefined, cueAt = 0,
    lastProgress = 0, advancedAt = 0, playing = false;
  let armed = "";
  function stop(advance: boolean) {
    if (done) return;
    done = true; clearTimeout(timer); abort.abort(); shield.remove();
    try { options.cancelCue(); options.stopVoice(); } finally { if (advance) options.onDown(); }
  }
  const hide = () => { if (document.hidden) stop(true); };
  document.addEventListener("visibilitychange", hide, { signal: abort.signal });
  window.addEventListener("pagehide", () => stop(true), { signal: abort.signal });
  // Escapeもクリックも同じ出口。長押しから新画面へ入力を持ち越さない。
  window.addEventListener("keydown", e => {
    if (e.key === "Tab") {
      e.preventDefault(); e.stopImmediatePropagation(); armed = ""; skip.focus({preventScroll:true}); return;
    }
    if (e.key === " " || e.key === "Enter") {
      e.preventDefault(); e.stopImmediatePropagation();
      if (!e.repeat && e.target === skip && document.activeElement === skip) armed = e.key;
      return;
    }
    if (e.key === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat) stop(true); }
  }, { capture: true, signal: abort.signal });
  window.addEventListener("keyup", e => {
    if (e.key !== " " && e.key !== "Enter") return;
    e.preventDefault(); e.stopImmediatePropagation();
    const activate = e.key === armed && e.target === skip && document.activeElement === skip; armed = "";
    if (activate) stop(true);
  }, {capture:true, signal:abort.signal});
  skip.addEventListener("click", e => { e.preventDefault(); e.stopPropagation(); stop(true); }, { signal: abort.signal });
  function watch() {
    if (done) return;
    const now=performance.now(), elapsed=now-cueAt;
    try {
      const state=options.voice();
      if (typeof state==="number" && state>lastProgress+.015) { lastProgress=state; advancedAt=now; playing=true; }
      // 無音・未導入・エラー・自動再生拒否では画像だけ。再生中は設定速度での実際の終了まで待つ。
      if (elapsed>=2860 && (state==="ended" || (playing ? now-advancedAt>=STALLED_MS : elapsed>=START_WAIT_MS) || elapsed>=HARD_LIMIT_MS)) { stop(true); return; }
    } catch { stop(true); return; }
    timer=setTimeout(watch,80);
  }
  return {
    start() {
      if (done) return;
      if (document.hidden) { stop(true);return; }
      shield.focus({preventScroll:true});
      timer=setTimeout(()=>{
        if (done) return;
        if (document.hidden) { stop(true);return; }
        cueAt=advancedAt=performance.now();
        try { options.showCue(); } catch { stop(true);return; }
        watch();
      },FALL_MS);
    },
    cancel: () => stop(false),
  };
}
