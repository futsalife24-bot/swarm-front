import "./anomaly-test.css";
import { BUDDY_IDS, isBuddyId } from "../shared/buddy-progression";
import { BUDDY_ASSETS } from "./buddy-assets";
import {
  ANOMALY_ACTION_NAMES,
  ANOMALY_BOSS_IDS,
  ANOMALY_MAX_BOSS,
  ANOMALY_STAGE_LABELS,
  anomalySkillsFor,
  anomalySkillLabel,
  anomalyStageIds,
  type AnomalySkillId,
  type AnomalyTestAction,
  type AnomalyTestStance,
} from "../shared/anomaly-test";
import {
  ANOMALY_TEST_LIMIT,
  anomalyTestConfig,
  anomalyTestBossCount,
  anomalyTestCompare,
  anomalyTestCurrentCount,
  anomalyTestMetrics,
  anomalyTestTotalCount,
  createAnomalyTestWorld,
  requestAnomalyTestUpdates,
  type AnomalyTestConfig,
  type AnomalyTestEnemySetting,
  type AnomalyTestLoadout,
  type World,
} from "../shared/game";
import {
  ENEMY_REPORT_NAMES,
  type EnemyReportId,
} from "../shared/enemy-identity";

const esc = (value: unknown) =>
  String(value).replace(
    /[&<>"']/g,
    (character) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[character]!,
  );

type DialogFactory = (title: string, body: string) => HTMLDialogElement;

interface EnemyDraft {
  count: number;
  action: AnomalyTestAction;
  skill?: AnomalySkillId;
  sequence?: AnomalySkillId[];
  stance?: AnomalyTestStance;
}

export interface AnomalyTestPreparationOptions {
  start: (config: AnomalyTestConfig) => Promise<void>;
  back: () => void;
  armory?: Pick<AnomalyTestConfig, "weapons" | "levels" | "accessory">;
  initial?: AnomalyTestConfig;
}

const enemyIds: EnemyReportId[] = [
  "crawler",
  ...(Object.keys(ENEMY_REPORT_NAMES) as EnemyReportId[]).filter(
    (id) => id !== "crawler",
  ),
];
const isBossId = (id: EnemyReportId) =>
  (ANOMALY_BOSS_IDS as readonly string[]).includes(id);

const defaultDrafts = (): Record<EnemyReportId, EnemyDraft> => {
  const drafts = Object.fromEntries(
    enemyIds.map((id) => [id, { count: 0, action: "free" as const }]),
  ) as Record<EnemyReportId, EnemyDraft>;
  drafts.crawler.count = 1;
  drafts.harrow.stance = "ground";
  return drafts;
};

const ensureDraftSkills = (id: EnemyReportId, draft: EnemyDraft) => {
  const skills = anomalySkillsFor(id, draft.stance);
  if (draft.action === "repeat" && !skills.some((s) => s.id === draft.skill))
    draft.skill = skills[0]?.id;
  if (draft.action === "sequence" && !draft.sequence?.length)
    draft.sequence = skills.map((skill) => skill.id);
};

const draftsFromConfig = (
  config?: AnomalyTestConfig,
): Record<EnemyReportId, EnemyDraft> => {
  const drafts = defaultDrafts();
  for (const [id, value] of Object.entries(config?.enemies ?? {}) as [
    EnemyReportId,
    Partial<AnomalyTestEnemySetting>,
  ][]) {
    const current = drafts[id];
    if (!current) continue;
    drafts[id] = {
      ...current,
      ...value,
      count: value.count ?? current.count,
      sequence: value.sequence ? [...value.sequence] : current.sequence,
    };
  }
  for (const id of enemyIds) ensureDraftSkills(id, drafts[id]);
  return drafts;
};

const countDrafts = (
  drafts: Record<EnemyReportId, EnemyDraft>,
  ids: readonly EnemyReportId[],
) => ids.reduce((sum, id) => sum + drafts[id].count, 0);

const draftSummary = (drafts: Record<EnemyReportId, EnemyDraft>) => {
  const total = countDrafts(drafts, enemyIds);
  const bosses = countDrafts(drafts, ANOMALY_BOSS_IDS);
  return `合計 ${Number.isNaN(total) ? "—" : total}体 · ボス ${Number.isNaN(bosses) ? "—" : bosses}体`;
};

const validateDrafts = (
  drafts: Record<EnemyReportId, EnemyDraft>,
  edited?: EnemyReportId,
): { id?: EnemyReportId; message: string } => {
  let total = 0;
  let bosses = 0;
  for (const id of enemyIds) {
    const draft = drafts[id];
    if (
      !Number.isSafeInteger(draft.count) ||
      draft.count < 0 ||
      draft.count > ANOMALY_TEST_LIMIT
    )
      return {
        id,
        message: `${ENEMY_REPORT_NAMES[id]} は0〜${ANOMALY_TEST_LIMIT}の整数で指定してください`,
      };
    total += draft.count;
    if (isBossId(id)) bosses += draft.count;
    if (
      draft.action === "repeat" &&
      !anomalySkillsFor(id, draft.stance).some(
        (skill) => skill.id === draft.skill,
      )
    )
      return { id, message: `${ENEMY_REPORT_NAMES[id]} の技を選んでください` };
    if (draft.action === "sequence") {
      const allowed = anomalySkillsFor(id, draft.stance).map(
        (skill) => skill.id,
      );
      if (
        !draft.sequence?.length ||
        draft.sequence.some((s) => !allowed.includes(s))
      )
        return {
          id,
          message: `${ENEMY_REPORT_NAMES[id]} の順番を選んでください`,
        };
    }
  }
  if (total > ANOMALY_TEST_LIMIT)
    return {
      id: edited ?? enemyIds.find((id) => drafts[id].count > 0),
      message: `合計は${ANOMALY_TEST_LIMIT}体までです。現在${total}体です`,
    };
  if (bosses > ANOMALY_MAX_BOSS)
    return {
      id:
        edited && isBossId(edited)
          ? edited
          : ANOMALY_BOSS_IDS.find((id) => drafts[id].count > 0),
      message: `HARROW・CATENA・FOUNDRY ZEROは合計${ANOMALY_MAX_BOSS}体までです。現在${bosses}体です`,
    };
  return { message: "" };
};

const enemySettings = (drafts: Record<EnemyReportId, EnemyDraft>) =>
  Object.fromEntries(
    enemyIds.map((id) => {
      const draft = drafts[id];
      return [
        id,
        {
          count: draft.count,
          action: draft.action,
          skill: draft.action === "repeat" ? draft.skill : undefined,
          sequence:
            draft.action === "sequence"
              ? [...(draft.sequence ?? [])]
              : undefined,
          stance: draft.stance,
        },
      ];
    }),
  ) as AnomalyTestConfig["enemies"];

const actionOptions = (action: AnomalyTestAction) =>
  (Object.keys(ANOMALY_ACTION_NAMES) as AnomalyTestAction[])
    .map(
      (value) =>
        `<option value="${value}" ${value === action ? "selected" : ""}>${esc(ANOMALY_ACTION_NAMES[value])}</option>`,
    )
    .join("");

const skillOptions = (
  id: EnemyReportId,
  stance: AnomalyTestStance | undefined,
  selected?: AnomalySkillId,
) =>
  anomalySkillsFor(id, stance)
    .map(
      (skill) =>
        `<option value="${skill.id}" ${skill.id === selected ? "selected" : ""}>${esc(skill.label)}</option>`,
    )
    .join("");

const sequenceText = (id: EnemyReportId, draft: EnemyDraft) => {
  const sequence = draft.sequence ?? anomalySkillsFor(id, draft.stance);
  return sequence
    .map((skill) =>
      typeof skill === "string" ? anomalySkillLabel(skill) : skill.label,
    )
    .join(" → ");
};

const enemyRow = (
  id: EnemyReportId,
  draft: EnemyDraft,
  current?: number,
) => `<article class="anomaly-test-enemy" data-enemy="${id}">
  <header><b>${esc(ENEMY_REPORT_NAMES[id])}</b>${isBossId(id) ? "<small>ボス枠</small>" : ""}${current === undefined ? "" : `<small>現在 ${current}体</small>`}</header>
  <div class="anomaly-test-count-row"><button type="button" data-count-step="-1" aria-label="${esc(ENEMY_REPORT_NAMES[id])}の体数を減らす">−</button><input data-count type="number" min="0" max="${ANOMALY_TEST_LIMIT}" step="1" value="${draft.count}" aria-label="${esc(ENEMY_REPORT_NAMES[id])}の設定数"><button type="button" data-count-step="1" aria-label="${esc(ENEMY_REPORT_NAMES[id])}の体数を増やす">＋</button></div>
  <select data-action aria-label="${esc(ENEMY_REPORT_NAMES[id])}の行動">${actionOptions(draft.action)}</select>
  ${id === "harrow" ? `<label data-stance-row>姿勢<select data-stance><option value="ground" ${draft.stance === "ground" ? "selected" : ""}>地上歩行</option><option value="air" ${draft.stance === "air" ? "selected" : ""}>飛行</option></select></label>` : ""}
  <label data-skill-row hidden>技<select data-skill>${skillOptions(id, draft.stance, draft.skill)}</select></label>
  <p class="anomaly-test-sequence" data-sequence-row hidden></p>
  <small class="anomaly-test-error" data-error-for="${id}"></small>
</article>`;

const updateEnemyRow = (
  row: HTMLElement,
  id: EnemyReportId,
  draft: EnemyDraft,
) => {
  const skillRow = row.querySelector<HTMLElement>("[data-skill-row]")!;
  const sequenceRow = row.querySelector<HTMLElement>("[data-sequence-row]")!;
  skillRow.hidden = draft.action !== "repeat";
  sequenceRow.hidden = draft.action !== "sequence";
  if (!skillRow.hidden)
    skillRow.querySelector<HTMLSelectElement>("select")!.innerHTML =
      skillOptions(id, draft.stance, draft.skill);
  if (!sequenceRow.hidden)
    sequenceRow.textContent = `順番: ${sequenceText(id, draft)}`;
};

const wireEnemyRows = (
  root: HTMLElement,
  drafts: Record<EnemyReportId, EnemyDraft>,
  onChange: (id: EnemyReportId) => void,
) => {
  for (const id of enemyIds) {
    const row = root.querySelector<HTMLElement>(`[data-enemy="${id}"]`)!;
    const countInput = row.querySelector<HTMLInputElement>("[data-count]")!;
    const action = row.querySelector<HTMLSelectElement>("[data-action]")!;
    const stance = row.querySelector<HTMLSelectElement>("[data-stance]");
    const skill = row.querySelector<HTMLSelectElement>("[data-skill]")!;
    countInput.oninput = () => {
      drafts[id].count = countInput.valueAsNumber;
      onChange(id);
    };
    row
      .querySelectorAll<HTMLButtonElement>("[data-count-step]")
      .forEach((button) => {
        button.onclick = () => {
          countInput.value = String(
            Number(countInput.value || 0) + Number(button.dataset.countStep),
          );
          countInput.dispatchEvent(new Event("input", { bubbles: true }));
        };
      });
    action.onchange = () => {
      drafts[id].action = action.value as AnomalyTestAction;
      ensureDraftSkills(id, drafts[id]);
      updateEnemyRow(row, id, drafts[id]);
      onChange(id);
    };
    if (stance) {
      stance.onchange = () => {
        drafts[id].stance = stance.value as AnomalyTestStance;
        drafts[id].sequence = anomalySkillsFor(id, drafts[id].stance).map(
          (entry) => entry.id,
        );
        drafts[id].skill = anomalySkillsFor(id, drafts[id].stance)[0]?.id;
        updateEnemyRow(row, id, drafts[id]);
        onChange(id);
      };
    }
    skill.onchange = () => {
      drafts[id].skill = skill.value as AnomalySkillId;
      onChange(id);
    };
    updateEnemyRow(row, id, drafts[id]);
  }
};

function showDraftError(
  root: HTMLElement,
  drafts: Record<EnemyReportId, EnemyDraft>,
  edited?: EnemyReportId,
) {
  const result = validateDrafts(drafts, edited);
  for (const field of root.querySelectorAll<HTMLElement>("[data-error-for]")) {
    field.textContent =
      field.dataset.errorFor === result.id ? result.message : "";
  }
  return result.message;
}

export { createAnomalyTestWorld };

export function openAnomalyTestPreparation(
  container: HTMLElement,
  options: AnomalyTestPreparationOptions,
) {
  const config = options.initial;
  const drafts = draftsFromConfig(config);
  const mode = config?.mode ?? "observe";
  const stage = config?.stage ?? 1;
  const difficulty = config?.difficulty ?? "normal";
  const loadout = config?.loadout ?? "standard";
  const buddyOptions = BUDDY_IDS.map(
    (id) => `<option value="${id}" ${id === config?.buddyId ? "selected" : ""}>${esc(BUDDY_ASSETS[id].name)}</option>`,
  ).join("");
  const stages = anomalyStageIds();
  const stageOptions = stages
    .map(
      (id) =>
        `<option value="${id}" ${id === stage ? "selected" : ""}>${esc(ANOMALY_STAGE_LABELS[id])}</option>`,
    )
    .join("");
  container.innerHTML = `<section class="panel menu-screen pt-screen anomaly-test-preparation">
    <header class="menu-header"><div><div class="eyebrow">DEVELOPER TEST</div><h1>テスト出撃</h1></div></header>
    <div class="anomaly-test-content" role="region" aria-label="設定と説明" tabindex="0">
      <div class="anomaly-test-controls">
        <label>モード<select id="pt-anomaly-mode"><option value="observe" ${mode === "observe" ? "selected" : ""}>観察</option><option value="live" ${mode === "live" ? "selected" : ""}>実戦</option></select></label>
        <label>強さの基準<select id="pt-anomaly-stage">${stageOptions}</select></label>
        <label>難易度<select id="pt-anomaly-difficulty"><option value="normal" ${difficulty === "normal" ? "selected" : ""}>通常</option><option value="hard" ${difficulty === "hard" ? "selected" : ""}>ハード</option></select></label>
        <label>装備<select id="pt-anomaly-loadout"><option value="standard" ${loadout === "standard" ? "selected" : ""}>基準装備</option><option value="armory" ${loadout === "armory" ? "selected" : ""} ${options.armory ? "" : "disabled"}>開発者兵舎の装備</option></select></label>
        <label>バディ<select id="pt-anomaly-buddy"><option value="">なし</option>${buddyOptions}</select></label>
      </div>
      <div class="anomaly-test-roster-heading"><span>ANOMALY</span><span>体数</span><span>行動</span></div>
      <div class="anomaly-test-enemy-list">${enemyIds.map((id) => enemyRow(id, drafts[id])).join("")}</div>
      <p>地形は武器庫防衛拠点です。観察では自機が倒れず、倒した指定個体が補充されます。結果や報酬は通常の進行に反映されません。</p>
    </div>
    <footer class="anomaly-test-actions">
      <p id="pt-anomaly-message" class="pt-status" role="status"></p>
      <b id="pt-anomaly-summary">${esc(draftSummary(drafts))}</b>
      <button id="pt-anomaly-back">開発者ホームへ戻る</button><button id="pt-anomaly-start" class="primary">テスト出撃 ↗</button>
    </footer>
  </section>`;
  const message = container.querySelector<HTMLElement>("#pt-anomaly-message")!;
  const summary = container.querySelector<HTMLElement>("#pt-anomaly-summary")!;
  let edited: EnemyReportId | undefined;
  wireEnemyRows(container, drafts, (id) => {
    edited = id;
    summary.textContent = draftSummary(drafts);
    message.textContent = showDraftError(container, drafts, edited);
  });
  container.querySelector<HTMLButtonElement>("#pt-anomaly-back")!.onclick =
    options.back;
  container.querySelector<HTMLButtonElement>("#pt-anomaly-start")!.onclick =
    () => {
      message.textContent = showDraftError(container, drafts, edited);
      if (message.textContent) return;
      const selectedLoadout = container.querySelector<HTMLSelectElement>(
        "#pt-anomaly-loadout",
      )!.value as AnomalyTestLoadout;
      const selectedStage =
        container.querySelector<HTMLSelectElement>("#pt-anomaly-stage")!.value;
      const selectedBuddy = container.querySelector<HTMLSelectElement>("#pt-anomaly-buddy")!.value;
      const config: AnomalyTestConfig = {
        buddyId: isBuddyId(selectedBuddy) ? selectedBuddy : undefined,
        mode: container.querySelector<HTMLSelectElement>("#pt-anomaly-mode")!
          .value as AnomalyTestConfig["mode"],
        stage: stages.find((id) => String(id) === selectedStage),
        difficulty: container.querySelector<HTMLSelectElement>(
          "#pt-anomaly-difficulty",
        )!.value as AnomalyTestConfig["difficulty"],
        loadout: selectedLoadout,
        enemies: enemySettings(drafts),
        ...(selectedLoadout === "armory" && options.armory
          ? options.armory
          : {}),
      };
      void options.start(config);
    };
}

const damageMeasure = (world: World) =>
  world.anomalyTest?.mode === "observe"
    ? { label: "無敵で防いだ相当量", key: "blocked" as const }
    : { label: "累積被ダメージ", key: "damage" as const };

const metricSummary = (world: World) => {
  const metrics = anomalyTestMetrics(world);
  const damage = damageMeasure(world);
  return `95パーセンタイル ${metrics.p95.toFixed(1)}ms · ${damage.label} ${metrics[damage.key].toFixed(1)} · 撃破数 ${metrics.kills} · 経過時間 ${metrics.elapsed.toFixed(1)}秒`;
};

export function openAnomalyTestSettings(
  world: World,
  dialog: DialogFactory,
  onResume: () => void,
  onRestart: (config: AnomalyTestConfig) => void,
) {
  if (!world.anomalyTest) throw Error("ANOMALYテストではありません");
  const drafts = draftsFromConfig(world.anomalyTest);
  const summary = () =>
    `${draftSummary(drafts)} · 実出現 ${anomalyTestTotalCount(world)}体 · ボス ${anomalyTestBossCount(world)}体`;
  const d = dialog(
    "テスト出撃設定",
    `<div class="anomaly-test-setting-grid"><article class="anomaly-test-summary"><small>編成</small><b id="pt-anomaly-draft-summary">${esc(summary())}</b><small>計測</small><b>${esc(metricSummary(world))}</b></article><div class="anomaly-test-enemy-list">${enemyIds
      .map((id) => enemyRow(id, drafts[id], anomalyTestCurrentCount(world, id)))
      .join(
        "",
      )}</div><p id="pt-anomaly-message" role="status">確定すると次のシミュレーション更新で差分を反映します。一時停止と背景時間は計測に含みません。</p><footer class="anomaly-test-setting-actions"><button id="pt-anomaly-restart">同条件でやり直す</button><button id="pt-anomaly-cancel">キャンセル</button><button id="pt-anomaly-apply" class="primary">確定</button></footer></div>`,
  );
  const message = d.querySelector<HTMLElement>("#pt-anomaly-message")!;
  const draftSummaryNode = d.querySelector<HTMLElement>(
    "#pt-anomaly-draft-summary",
  )!;
  const guidance = message.textContent!;
  let edited: EnemyReportId | undefined;
  const hasError = () => {
    const error = showDraftError(d, drafts, edited);
    message.textContent = error || guidance;
    draftSummaryNode.textContent = summary();
    return Boolean(error);
  };
  wireEnemyRows(d, drafts, (id) => {
    edited = id;
    hasError();
  });
  d.querySelector<HTMLButtonElement>("#pt-anomaly-cancel")!.onclick = () =>
    d.close();
  d.querySelector<HTMLButtonElement>("#pt-anomaly-restart")!.onclick = () => {
    if (hasError()) return;
    const base = anomalyTestConfig(world);
    d.close();
    onRestart({
      ...base,
      enemies: { ...base.enemies, ...enemySettings(drafts) },
    });
  };
  d.querySelector<HTMLButtonElement>("#pt-anomaly-apply")!.onclick = () => {
    if (hasError()) return;
    const changes = enemyIds.filter((id) => {
      const current = world.anomalyTest!.enemies[id];
      const draft = drafts[id];
      return (
        current.count !== draft.count ||
        current.action !== draft.action ||
        current.skill !==
          (draft.action === "repeat" ? draft.skill : undefined) ||
        current.stance !== draft.stance ||
        JSON.stringify(current.sequence) !==
          JSON.stringify(
            draft.action === "sequence" ? draft.sequence : undefined,
          )
      );
    });
    try {
      requestAnomalyTestUpdates(
        world,
        changes.map((id) => {
          const draft = drafts[id];
          return {
            id,
            count: draft.count,
            action: {
              action: draft.action,
              skill: draft.action === "repeat" ? draft.skill : undefined,
              sequence:
                draft.action === "sequence"
                  ? [...(draft.sequence ?? [])]
                  : undefined,
              stance: draft.stance,
            },
          };
        }),
      );
      d.close();
    } catch (error) {
      message.textContent = (error as Error).message;
    }
  };
  d.addEventListener("close", onResume);
  return d;
}

const comparisonMarkup = (world: World) => {
  const comparison = anomalyTestCompare(world);
  if (!comparison) return "<p>比較できる直前の試行がありません。</p>";
  if (!comparison.sameConditions)
    return "<p>条件変更あり：編成・行動・装備・バディ・難易度が揃っていないため数値差を表示しません。</p>";
  const row = (label: string, before: number, after: number, unit: string) =>
    `<tr><th>${esc(label)}</th><td>${before.toFixed(1)}${unit}</td><td>${after.toFixed(1)}${unit}</td><td>${(after - before >= 0 ? "+" : "") + (after - before).toFixed(1)}${unit}</td></tr>`;
  const damage = damageMeasure(world);
  return `<table class="anomaly-test-compare"><thead><tr><th>項目</th><th>直前</th><th>今回</th><th>差</th></tr></thead><tbody>${row("95パーセンタイル", comparison.previous.metrics.p95, comparison.current.metrics.p95, "ms")}${row(damage.label, comparison.previous.metrics[damage.key], comparison.current.metrics[damage.key], "")}${row("撃破数", comparison.previous.metrics.kills, comparison.current.metrics.kills, "")}${row("経過時間", comparison.previous.metrics.elapsed, comparison.current.metrics.elapsed, "秒")}</tbody></table>`;
};

export function anomalyTestResultMarkup(world: World): string {
  const test = world.anomalyTest;
  if (!test) throw Error("ANOMALYテストではありません");
  const result = test.lastResult;
  const title = world.phase === "victory" ? "試行完了" : "試行終了";
  const damage = damageMeasure(world);
  return `<section class="anomaly-test-result">
    <div class="anomaly-test-content" role="region" aria-label="試行結果と比較" tabindex="0">
      <p class="pt-status">${esc(result?.reason ?? title)}</p>
      <div class="anomaly-test-summary">
        <article><small>${esc(damage.label)}</small><b>${test.metrics[damage.key].toFixed(1)}</b></article>
        <article><small>撃破数</small><b>${test.metrics.kills}</b></article>
        <article><small>経過時間</small><b>${test.metrics.elapsed.toFixed(1)}秒</b></article>
        <article><small>描画負荷（95パーセンタイル）</small><b>${anomalyTestMetrics(world).p95.toFixed(1)}ms</b></article>
      </div>
      <h2>同条件比較</h2>${comparisonMarkup(world)}
    </div>
    <footer class="anomaly-test-actions">
      <button id="pt-anomaly-edit">編成を変更</button><button id="pt-anomaly-home">開発者ホームへ</button><button id="pt-anomaly-retry" class="primary">同条件で再挑戦</button>
    </footer>
  </section>`;
}

export function anomalyTestHudDetail(world: World, fps: number): string {
  if (!world.anomalyTest) return "";
  const roster = enemyIds
    .filter((id) => world.anomalyTest!.enemies[id].count > 0)
    .map(
      (id) =>
        `${ENEMY_REPORT_NAMES[id]} ${world.anomalyTest!.enemies[id].count}`,
    )
    .join(" / ");
  return `実出現 ${anomalyTestTotalCount(world)}体 · ボス ${anomalyTestBossCount(world)}体 · ${fps}FPS · ${roster || "空の戦場"}`;
}
