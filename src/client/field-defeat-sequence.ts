/** 進撃ソロの保存済み敗北にだけ使う表示。ゲーム時計・報酬・保存に触れない。 */
const FALL_MS = 2400; // 同梱兵士GLBのDownクリップ（2.4秒）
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
  skip.className = "field-defeat-skip"; skip.type = "button"; skip.textContent = "演出をスキップ";
  shield.append(skip); document.body.append(shield);
  const abort = new AbortController();
  let done = false, timer: ReturnType<typeof setTimeout> | undefined, cueAt = 0,
    lastProgress = -1, advancedAt = 0;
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
    if (e.repeat && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); e.stopImmediatePropagation(); return; }
    if (e.key === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat) stop(true); }
  }, { capture: true, signal: abort.signal });
  skip.addEventListener("click", e => { e.preventDefault(); e.stopPropagation(); stop(true); }, { signal: abort.signal });
  function watch() {
    if (done) return;
    const now=performance.now(), elapsed=now-cueAt;
    try {
      const state=options.voice();
      if (typeof state==="number" && state>lastProgress+.015) { lastProgress=state; advancedAt=now; }
      // 無音・未導入・エラー・自動再生拒否では画像だけ。再生中は設定速度での実際の終了まで待つ。
      if (elapsed>=2860 && (state==="ended" || now-advancedAt>=STALLED_MS || elapsed>=HARD_LIMIT_MS)) { stop(true); return; }
    } catch { stop(true); return; }
    timer=setTimeout(watch,80);
  }
  return {
    start() {
      if (done) return;
      if (document.hidden) { stop(true);return; }
      skip.focus({preventScroll:true});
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
