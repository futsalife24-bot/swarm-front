// 相棒（タタラ）の固有スキルを、発動・効果・再使用待ちの3つに分けて確かめる。
// 開発版は戦闘の状態、配信版は画面のボタンだけを読む。どちらも押すのは実際のボタン。
import { startPilot, stopPilot } from "./first-loop-helpers.mjs";

/** 発動から再使用できるまでの秒数と、標本の間隔による読み取りの遅れの許容。 */
const RECHARGE = 8;
const TIMING_SLACK = 0.15;

const click = (locator, options) => locator.click(options);
const dismissIntro = async (page, press) => {
  const skip = page.locator("#pt-intro-skip");
  if (await skip.isVisible()) await press(skip, { timeout: 2000 }).catch(() => {});
};

/**
 * ページ側で動く。スキルの判定に使う分だけを読む。
 * 敵との距離と射線は、発動中は技の中心（skillOrigin）、それ以外は相棒の位置から測る。
 */
export function readSkill() {
  const at = performance.now() / 1000;
  const button = document.querySelector("#buddy");
  const view = button && {
    hidden: button.hidden,
    state: button.dataset.state ?? null,
    stage: Number(button.dataset.stage ?? Number.NaN),
    disabled: button.getAttribute("aria-disabled") === "true",
    text: button.querySelector(".bd-skill-sec")?.textContent ?? "",
    label: button.getAttribute("aria-label") ?? "",
  };
  const screen = document.body.dataset.screen;
  // 会敵の紹介が開いている間は、戦闘も操作も止まる。
  const intro = !!document.querySelector("#pt-intro-skip");
  const world = window.__playtest?.world;
  if (!world) return { at, button: view, screen, intro };
  const buddy = world.buddies?.entries.solo;
  const origin = buddy && ((buddy.skillPending && buddy.skillOrigin) || buddy);
  return {
    at,
    button: view,
    screen,
    intro,
    run: world.run,
    time: world.time,
    buddy: buddy && {
      id: buddy.buddyId,
      visible: buddy.visible,
      startedAt: buddy.skillStartedAt ?? -1,
      stage: buddy.skillStage ?? 0,
      lastSkillAt: buddy.lastSkillAt,
      lastAttackAt: buddy.lastAttackAt,
      chargeFrom: buddy.chargeCycleStartedAt,
      charge: Math.max(
        0,
        Math.min(3, Math.floor((world.time - buddy.chargeCycleStartedAt) / 8)),
      ),
    },
    enemies: !origin
      ? []
      : world.enemies
          .filter((e) => e.hp > 0)
          .map((e) => ({
            id: e.id,
            hp: e.hp,
            distance: Math.hypot(e.x - origin.x, e.y - origin.y, e.z - origin.z),
            // 射線を測れない時は「見えていない」とし、効果に数えない。
            seen: window.skillSight?.(world, origin, e) === true,
          })),
  };
}

const reachable = (sample, radius) =>
  new Map(
    sample.enemies
      .filter((e) => e.seen === true && e.distance <= radius)
      .map((e) => [e.id, e.hp]),
  );

/**
 * 押す前から着弾後までの標本で、発動と効果を判定する。
 * numbers = { id: 相棒, attack: 通常攻撃1発の威力, damage: 段階ごとの威力, radius: 段階ごとの半径,
 *   delay: 発動から着弾までの秒数 }
 * 着弾は、押した発動のもので、時刻が発動＋delayに合い、採った2つの標本の間に入ることを求める。
 * 効果と認めるのは、発動した時も着弾の直前も範囲内で射線が通り、着弾後も残っていて、
 * 体力が技の威力ちょうど（同じ区間に相棒の通常攻撃が重なれば、その1発を足した分）減った敵だけ。
 */
export function judgeSkillUse(samples, numbers) {
  const no = (reason) => ({ used: false, reason });
  const [first] = samples;
  if (!first?.buddy) return no("同行中の相棒がいない");
  if (samples.some((s) => !s.run || s.run !== first.run || !s.buddy))
    return no("別の戦闘に入れ替わった");
  if (samples.some((s) => s.buddy.id !== numbers.id))
    return no("別の相棒に入れ替わった");
  if (first.buddy.charge < 1) return no("チャージが溜まる前の標本");
  const cast = samples.findIndex(
    (s) => s.buddy.startedAt > first.buddy.startedAt,
  );
  if (cast < 1) return no("スキルが発動していない");
  const startedAt = samples[cast].buddy.startedAt;
  const stage = samples[cast].buddy.stage;
  if (
    samples[cast].buddy.charge !== 0 ||
    samples[cast].buddy.chargeFrom !== startedAt
  )
    return no("発動してもチャージが0に戻らない");
  const impact = samples.findIndex(
    (s, i) => i > cast && s.buddy.lastSkillAt > first.buddy.lastSkillAt,
  );
  if (impact < 0) return no("発動した後の着弾を採れていない");
  const before = samples[impact - 1],
    after = samples[impact];
  const hitAt = after.buddy.lastSkillAt;
  if (samples.slice(cast, impact + 1).some((s) => s.buddy.startedAt !== startedAt))
    return no("着弾までに発動が入れ替わった");
  if (!(Math.abs(hitAt - startedAt - numbers.delay) <= TIMING_SLACK))
    return no("着弾の時刻が、発動からの着弾時間と合わない");
  if (!(before.time < hitAt && hitAt <= after.time))
    return no("着弾が、採った標本の間に入っていない");
  // 再使用まで採れていなくても、すでに矛盾した標本は効果に数えない。
  const sequence = skillSequence(samples, cast);
  if (sequence.final) return { ...no(sequence.reason), final: true };
  const damage = numbers.damage[stage - 1],
    radius = numbers.radius[stage - 1];
  if (!(damage > 0) || !(radius > 0)) return no("発動した段階を読めない");
  const attacked = after.buddy.lastAttackAt !== before.buddy.lastAttackAt;
  const expected = attacked ? [damage, damage + numbers.attack] : [damage];
  const atCast = reachable(samples[cast], radius);
  const left = new Map(after.enemies.map((e) => [e.id, e.hp]));
  const targets = [...reachable(before, radius)].filter(([id]) =>
    atCast.has(id),
  );
  const hits = targets
    .filter(([id]) => left.has(id))
    .map(([id, hp]) => ({ id, loss: hp - left.get(id) }))
    .filter(({ loss }) =>
      expected.some((value) => Math.abs(loss - value) <= value * 0.02),
    );
  return {
    used: true,
    at: hitAt,
    run: first.run,
    startedAt,
    stage,
    hits,
    // 倒れて消えた敵は、減った量を確かめられないため件数だけを残す。
    vanished: targets.filter(([id]) => !left.has(id)).length,
    reason: hits.length
      ? null
      : targets.length
        ? "発動したが、範囲内の敵の体力が技の威力どおりに減っていない"
        : "発動した時に、範囲内で射線の通る敵がいない",
  };
}

/** 両版で同じ表示の順序を追う。開発版は戦闘側の発動標本、配信版は発動表示を起点にする。 */
function skillSequence(samples, cast, name) {
  const no = (reason, final = true) => ({ ok: false, final, reason });
  const dev = cast !== null;
  const clock = dev ? "time" : "at";
  if (!samples.length) return no("スキルボタンの標本がない", false);
  if (samples.some((s) => s.screen !== "battle"))
    return no("スキルの確認中に戦闘画面を離れた");
  if (samples.some((s) => s.button?.hidden !== false))
    return no("スキルボタンが消えた");
  if (
    samples.some((s, i) =>
      !Number.isFinite(s[clock]) || (i > 0 && s[clock] < samples[i - 1][clock]),
    )
  )
    return no("標本の時間を読めないか、時間が逆戻りした");
  let startedAt;
  if (dev) {
    startedAt = samples[cast].buddy.startedAt;
    if (
      cast < 1 ||
      !Number.isFinite(startedAt) ||
      !(samples[cast - 1].time < startedAt && startedAt <= samples[cast].time)
    )
      return no("発動時刻が、発動直前と直後の標本の間に入っていない");
  }

  let phase = "before";
  let readyAfter, sawReady = false;
  for (const [i, s] of samples.entries()) {
    const { state, stage, disabled, text, label } = s.button;
    if (!dev && !label?.startsWith(`${name}の固有スキル`))
      return no("別の相棒のスキルが表示されている");
    if (!Number.isInteger(stage) || stage < 0 || stage > 3)
      return no("ボタンの段階を読めない");
    // 会敵紹介で操作が止まる間も画面とボタンは確認し、遷移の証拠には使わない。
    if (s.intro && state === "unavailable" && disabled === true && text === "—")
      continue;
    if (state === "ready") {
      const expected = stage === 3 ? "MAX" : String(stage);
      if (stage < 1 || disabled !== false || text !== expected)
        return no("使用可能の表示と、押せる状態が合わない");
    } else if (state === "active" || state === "cooldown") {
      const expected = state === "active" ? "発動" : "0";
      if (stage !== 0 || disabled !== true || text !== expected)
        return no("発動・再使用待ちの表示と、段階か操作可否が合わない");
    } else return no("再使用を待つ間に、使えない状態になった");

    if (s.intro) {
      if (state !== (phase === "before" || phase === "again" ? "ready" : phase))
        return no("会敵紹介中にスキルの表示が変わった");
      continue;
    }
    if (phase === "before") {
      if (dev && i < cast && state !== "ready") return no("発動前に表示が切り替わった");
      // 発動直後だけ、戦闘側よりボタンの描き替えが遅れることがある。
      if (dev && i >= cast && s.time - startedAt > TIMING_SLACK)
        return no("発動しても使用可能の表示のまま");
      if (state === "ready") {
        if (!dev || i < cast) sawReady = true;
        continue;
      }
      if (!sawReady) return no("押す前に使用可能になっていない");
      if (state !== "active") return no("発動の表示が出ない");
      if (!dev) startedAt = s.at;
      phase = "active";
    } else if (phase === "active") {
      if (state === "ready") return no("発動後に再使用待ちにならない");
      if (state === "cooldown") phase = "cooldown";
    } else if (phase === "cooldown") {
      if (state === "active") return no("再使用待ちの途中で再発動した");
      if (state === "ready") {
        readyAfter = s[clock] - startedAt;
        if (readyAfter < RECHARGE - TIMING_SLACK)
          return no("8秒のチャージを待たずに再使用できている");
        phase = "again";
      }
    } else if (state !== "ready") return no("再使用可能になった後に表示が逆戻りした");
  }
  if (phase === "before") return no("発動の表示が出ない", false);
  if (phase === "active") return no("発動後に再使用待ちにならない", false);
  if (phase !== "again") return no("再使用できる状態に戻らない", false);
  return { ok: true, readyAfter };
}

/** 開発版: 同一戦闘・同じ相棒の1回の発動であることを、再使用まで確認する。 */
export function judgeRecharge(samples, used, id) {
  const no = (reason) => ({ ok: false, final: true, reason });
  const cast = samples.findIndex((s) => s.buddy?.startedAt === used.startedAt);
  if (cast < 0) return no("発動の標本がない");
  if (
    samples.some(
      (s, i) =>
        s.run !== used.run ||
        s.buddy?.id !== id ||
        (i >= cast && s.buddy.startedAt !== used.startedAt),
    )
  )
    return no("再使用を待つ間に、戦闘か相棒か発動が入れ替わった");
  return skillSequence(samples, cast);
}

/** 着弾の届く範囲に、射線の通る敵がいるか。 */
export const enemyInReach = (sample, radius) =>
  !!sample.buddy?.visible && reachable(sample, radius * 0.8).size > 0;

async function waitSkill(page, press, limitMs, reason, ready) {
  const deadline = Date.now() + limitMs;
  while (Date.now() < deadline) {
    await dismissIntro(page, press);
    const sample = await page.evaluate(readSkill);
    if (sample.screen !== "battle")
      throw Error("スキルの確認中に戦闘が終わった");
    if (ready(sample)) return sample;
    await page.waitForTimeout(100);
  }
  throw Error(reason);
}

/**
 * 発動・着弾・再使用の瞬間を取りこぼさないよう、ページの中で細かく採る。
 * 戦闘と表示がずれた途中を読まないよう、ゲームがその回の描画を終えた後に読む。
 */
const startSampling = (page) =>
  page.evaluate(`(() => {
    const read = ${readSkill.toString()};
    const samples = (window.skillSamples = [read()]);
    window.skillSampler = setInterval(
      () => requestAnimationFrame(() => samples.push(read())),
      40,
    );
  })()`);
const takeSamples = (page) =>
  page.evaluate(() => window.skillSamples.splice(0));
const stopSampling = (page) =>
  page.evaluate(() => {
    clearInterval(window.skillSampler);
    return window.skillSamples.splice(0);
  });

/**
 * 開発版: 操縦で敵のいる場所まで進み、射撃を止めてからスキルだけを使う。
 * 敵の体力は書き換えない。範囲を外した時は溜め直して、3回まで試す。
 */
export async function expectBuddySkillInWorld(
  page,
  { press = click, id = "tatara" } = {},
) {
  const numbers = await page.evaluate(async (id) => {
    const { buddyAttackDamage } = await import("/src/shared/buddy-roster.ts");
    const { buddyGrowthFactor } = await import(
      "/src/shared/buddy-progression.ts"
    );
    const { BUDDY_COMBAT, buddySkillNumbers } = await import(
      "/src/shared/buddy-combat.ts"
    );
    const { eye, visible } = await import("/src/shared/game.ts");
    const { mapFor } = await import("/src/shared/stages.ts");
    // 戦闘側の範囲攻撃と同じ射線の取り方。
    window.skillSight = (world, origin, enemy) =>
      visible(
        origin,
        { x: enemy.x, y: eye(enemy) - 1.2, z: enemy.z },
        mapFor(world).blocks,
      );
    const buddy = window.__playtest.world.buddies?.entries.solo;
    if (buddy?.buddyId !== id) return null;
    const growth = buddyGrowthFactor(buddy.level);
    const stages = [1, 2, 3].map((stage) => buddySkillNumbers(id, stage));
    return {
      id,
      attack: buddyAttackDamage(id) * growth,
      damage: stages.map((n) => BUDDY_COMBAT.blastDamage * growth * n.power),
      radius: stages.map((n) => n.radius),
      delay: BUDDY_COMBAT.castDuration[id],
    };
  }, id);
  if (!numbers) throw Error("選んだ相棒が戦闘に同行していない");
  const attempts = [];
  let used,
    samples = [];
  for (let i = 0; i < 3 && !used?.hits?.length; i++) {
    await startPilot(page);
    await waitSkill(
      page,
      press,
      90000,
      "スキルのチャージが溜まらない",
      (s) => s.buddy.charge >= 2 && s.button.state === "ready",
    );
    await stopPilot(page);
    const reached = await waitSkill(
      page,
      press,
      30000,
      "スキルの範囲に敵が来ない",
      (s) =>
        s.button.state === "ready" &&
        enemyInReach(s, numbers.radius[Math.max(1, s.buddy.charge) - 1]),
    ).catch((error) => {
      attempts.push(error.message);
      return null;
    });
    if (!reached) continue;
    await startSampling(page);
    try {
      await press(page.locator("#buddy"), { timeout: 3000 });
    } catch {
      // 押せていない試行は、その間に戦闘の状態が変わっていても効果に数えない。
      await stopSampling(page);
      attempts.push("操作失敗");
      continue;
    }
    await page.waitForTimeout(1800);
    // 採取は、再使用できるまで止めない。
    samples = await takeSamples(page);
    used = judgeSkillUse(samples, numbers);
    attempts.push(used.reason ?? "効果あり");
    if (!used.hits?.length) await stopSampling(page);
    if (used.final) break;
  }
  if (!used?.hits?.length)
    throw Error(`スキルの発動と効果を確かめられない: ${attempts.join(" → ")}`);

  // 再使用待ち: 溜まるまでは、ボタンでもGキーでも発動しない。
  await waitSkill(
    page,
    press,
    10000,
    "発動後にチャージが0へ戻らない",
    (s) => s.buddy.charge === 0 && s.button.stage === 0 && s.button.disabled,
  );
  // 使えないボタンなので、押せなくてもよい。発動しなかったことは標本で確かめる。
  await press(page.locator("#buddy"), { force: true, timeout: 3000 }).catch(
    () => {},
  );
  await page.keyboard.press("KeyG");
  await page.waitForTimeout(1500);
  await startPilot(page);
  const deadline = Date.now() + 90000;
  let recharge;
  do {
    await dismissIntro(page, press);
    samples.push(...(await takeSamples(page)));
    if (samples.at(-1).screen !== "battle")
      throw Error("スキルの確認中に戦闘が終わった");
    // 時刻から計算せず、ボタンが実際に使えるようになるまでの全部を見る。
    recharge = judgeRecharge(samples, used, id);
    if (recharge.ok || recharge.final) break;
    await page.waitForTimeout(200);
  } while (Date.now() < deadline);
  const tail = await stopSampling(page);
  await stopPilot(page);
  if (recharge.ok && tail.length)
    recharge = judgeRecharge([...samples, ...tail], used, id);
  if (!recharge.ok) throw Error(`スキルの再使用: ${recharge.reason}`);
  return {
    id,
    stage: used.stage,
    hits: used.hits.length,
    greatestLoss: Math.max(...used.hits.map((h) => h.loss)),
    expectedLoss: numbers.damage[used.stage - 1],
    vanished: used.vanished,
    attempts,
    blockedWhileCharging: true,
    readyAgainAfter: recharge.readyAfter,
  };
}

/** 配信版のボタン表示の並びから、発動・消費・再使用可能を判定する。 */
export function judgeSkillScreen(all, name) {
  return skillSequence(all, null, name).reason ?? null;
}

/** 配信版: 画面のボタンだけを読む。敵への効果は開発版の検査で確かめる。 */
export async function expectBuddySkillOnScreen(
  page,
  { press = click, name = "タタラ" } = {},
) {
  await waitSkill(
    page,
    press,
    90000,
    "スキルが使用可能にならない",
    (s) => s.button?.state === "ready" && s.button.stage >= 1,
  );
  await startSampling(page);
  await press(page.locator("#buddy"), { timeout: 10000 });
  const samples = [];
  const deadline = Date.now() + 90000;
  let reason;
  do {
    await dismissIntro(page, press);
    samples.push(...(await takeSamples(page)));
    if (samples.at(-1)?.screen !== "battle")
      throw Error("スキルの確認中に戦闘が終わった");
    reason = judgeSkillScreen(samples, name);
    if (!reason) break;
    await page.waitForTimeout(200);
  } while (Date.now() < deadline);
  const tail = await stopSampling(page);
  if (!reason && tail.length) reason = judgeSkillScreen([...samples, ...tail], name);
  if (reason) throw Error(`スキルの表示: ${reason}`);
  return {
    name,
    observed: "ボタンの表示だけ（敵への効果は含まない）",
    cast: true,
    waited: true,
    readyAgain: true,
  };
}
