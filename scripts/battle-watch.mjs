// 初戦が止まらずに続いているかを、連続した標本で判定する。
// 標本を採る処理と判定を分け、判定だけを単体試験で確かめられるようにしている。

/** 採取の間隔と、合格に必要な区間。 */
export const WATCH = Object.freeze({
  intervalMs: 500,
  /** 1区間でこれだけ進めば「前進」。描画が遅い端末でも、動いていれば超える。 */
  minStep: 0.1,
  /** 前進した区間の数。 */
  advances: 10,
  /** 最後に連続して前進しているべき区間の数。 */
  tail: 3,
  /** 会敵の紹介でないのに止まってよい連続区間の上限。 */
  stalls: 1,
  /** 採取の上限。超えたら不合格。 */
  samples: 160,
});

/**
 * ページ側で動く。戦闘の状態を1回分だけ読む。
 * 開発版は診断情報の戦闘時間、配信版はその入口が無いため、戦闘時間だけで進む
 * 相棒の自動チャージ（8秒で1段階・最大3段階）を代わりに読む。
 */
export function readBattle() {
  const base = {
    guide: !!document.querySelector("#pt-tutorial-skip"),
    intro: !!document.querySelector("#pt-intro-skip"),
    dialog: !!document.querySelector("dialog[open]"),
    screen: document.body.dataset.screen ?? null,
  };
  const play = window.__playtest;
  if (play)
    return {
      ...base,
      source: "world",
      run: play.world?.run ?? null,
      time: play.world?.time ?? null,
      phase: play.world?.phase ?? null,
      held: play.paused || play.modalCount > 0 || play.encounterActive,
    };
  const buddy = document.querySelector("#buddy");
  const stage = Number(buddy?.dataset.stage ?? Number.NaN);
  const part = Number.parseFloat(buddy?.style.getPropertyValue("--p") ?? "");
  // 満タンの後は値が動かず、時間の代わりにならない。
  const readable = buddy && !buddy.hidden && stage < 3 && part >= 0;
  return {
    ...base,
    source: "charge",
    run: null,
    time: readable ? (stage + part) * 8 : null,
    phase: null,
    held: base.dialog,
  };
}

/** 1標本だけで不合格と分かる理由。 */
function broken(sample, first) {
  if (sample.guide) return "音声案内・再開後の戦闘に、停止ダイアログが出ている";
  if (!Number.isFinite(sample.time)) return "戦闘時間を読めない";
  if (sample.screen !== "battle") return "戦闘画面ではない";
  if (sample.source !== first.source) return "時間の読み方が途中で変わった";
  if (sample.source === "world") {
    if (!sample.run) return "戦闘を特定できない";
    if (sample.phase !== "battle") return "戦闘が続いていない";
  }
  if (sample.run !== first.run) return "別の戦闘に入れ替わった";
  return null;
}

/**
 * 標本列の判定。{ ok, final, reason }
 * final=true は、標本を増やしても合格にならない不合格。
 */
export function judgeBattleWatch(samples, options = {}) {
  const rule = { ...WATCH, ...options };
  const fail = (reason, final = false) => ({ ok: false, final, reason });
  if (samples.length < 2) return fail("標本が足りない");
  const first = options.after ?? samples[0];
  let last = first.time;
  let stalled = 0,
    advanced = 0,
    tail = 0,
    unexplained = 0;
  for (const [index, sample] of samples.entries()) {
    const reason = broken(sample, first);
    if (reason) return fail(reason, true);
    if (sample.time < last) return fail("戦闘時間が戻った", true);
    last = sample.time;
    // 会敵の紹介は戦闘を止めてよい。それ以外の一時停止は、閉じる途中の1標本だけ許す。
    unexplained = sample.held && !sample.intro ? unexplained + 1 : 0;
    if (unexplained > 1) return fail("紹介以外の理由で戦闘が止まっている", true);
    if (!index) continue;
    const before = samples[index - 1];
    if (sample.held || sample.intro || before.held || before.intro) {
      // 紹介の前後は前進にも停止にも数えない。最後の連続前進は数え直す。
      stalled = 0;
      tail = 0;
      continue;
    }
    if (sample.time - before.time >= rule.minStep) {
      advanced++;
      tail++;
      stalled = 0;
    } else {
      tail = 0;
      stalled++;
      if (stalled > rule.stalls)
        return fail("紹介も案内も無いのに戦闘時間が進まない", true);
    }
  }
  if (advanced < rule.advances)
    return fail(`前進した区間が足りない（${advanced}/${rule.advances}）`);
  if (tail < rule.tail) return fail("最後の区間で戦闘が進んでいない");
  return { ok: true, final: true, reason: null };
}

/** 停止ダイアログを読む間、同じ戦闘の時間がまったく進まないこと。 */
export function judgeBattleHold(samples) {
  if (samples.length < 3) return "標本が足りない";
  const [first] = samples;
  for (const sample of samples) {
    if (!sample.guide) return "停止ダイアログが表示され続けていない";
    if (!Number.isFinite(sample.time)) return "戦闘時間を読めない";
    if (sample.source === "world" && !sample.run) return "戦闘を特定できない";
    if (sample.source !== first.source || sample.run !== first.run)
      return "別の戦闘に入れ替わった";
    if (sample.time !== first.time) return "案内を読む間に戦闘が進んでいる";
  }
  return null;
}

const click = (locator, options) => locator.click(options);

/** 合格するか、合格にならないと決まるまで標本を採る。 */
export async function watchBattle(page, { press = click, ...options } = {}) {
  const samples = [];
  let verdict;
  for (let i = 0; i < WATCH.samples; i++) {
    const sample = await page.evaluate(readBattle);
    samples.push(sample);
    verdict = judgeBattleWatch(samples, options);
    if (verdict.ok)
      return {
        source: sample.source,
        samples: samples.length,
        from: samples[0].time,
        to: sample.time,
      };
    if (verdict.final) break;
    if (sample.intro)
      await press(page.locator("#pt-intro-skip"), { timeout: 2000 }).catch(
        () => {},
      );
    await page.waitForTimeout(WATCH.intervalMs);
  }
  throw Error(`初戦の監視: ${verdict.reason}`);
}

/** 停止していることを1.5秒見て、最後の標本を返す。閉じた後の監視の起点にする。 */
export async function holdBattle(page) {
  const samples = [];
  for (let i = 0; i < 4; i++) {
    if (i) await page.waitForTimeout(WATCH.intervalMs);
    samples.push(await page.evaluate(readBattle));
  }
  const reason = judgeBattleHold(samples);
  if (reason) throw Error(`停止ダイアログの確認: ${reason}`);
  return samples.at(-1);
}
