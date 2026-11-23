import { guardMenuExit } from "./menu-navigation";
import { readFrontFusionDiscovery } from "./front-fusion-discovery";
import "./front-base.css";
import {
  FRONT_BASE_IDS,
  FRONT_SURVIVAL_BASE_IDS,
  FRONT_FUSIONS,
  FRONT_FUSION_IDS,
  FRONT_UPGRADE_CATALOG as catalog,
  isFrontFusion,
  type FrontUpgradeId,
} from "../shared/front-upgrades";
import {
  readFrontCampaign,
  readFrontLoadout,
  saveFrontLoadout,
  validateFrontLoadout,
  FRONT_CAMPAIGN_UNLOCKS,
  readFrontSurvivalLoadout,
  saveFrontSurvivalExclusions,
} from "./front-campaign";
import { FRONT_SURVIVAL_UNLOCKS } from "../shared/front-progression";
import { FRONT_ELEMENT_NAMES } from "../shared/front-elements";
import { readFrontDecks, saveFrontDeck } from "./front-decks";
import { readFrontProgress, type FrontStorage } from "./front-progress";
import {
  frontUpgradeCardView,
  frontUpgradeEffect,
  frontUpgradeIconMarkup,
} from "./front-upgrade-ui";
import { renderSurvivalCardM } from "./survival-card";
import { menuMotion, menuTrace } from "./menu-effects";

const esc = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );
const families = {
  explosion: "爆発",
  piercing: "貫通",
  interception: "迎撃",
  generic: "補強",
};
/** 保存・出撃反映は明示ボタンだけ。詳細閲覧、素材追加、呼び出しは編集中の値に限定。 */
export function openFrontBase(
  root: HTMLElement,
  storage: FrontStorage,
  back: () => void,
  options: {
    allUnlocked?: boolean;
    departure?: {
      coop: boolean;
      onApply: () => void;
      onSettings: () => void;
    };
  } = {},
) {
  const allUnlocked = options.allUnlocked === true;
  const departure = options.departure;
  const baseIds = allUnlocked ? FRONT_SURVIVAL_BASE_IDS : FRONT_BASE_IDS;
  const discovery = readFrontFusionDiscovery(storage);
  const known = (id: FrontUpgradeId) => discovery.ids.includes(id);
  const campaign = readFrontCampaign(storage),
    progress = readFrontProgress(storage).progress;
  const survival = readFrontSurvivalLoadout(storage);
  const acquired = allUnlocked ? survival.unlocked : campaign.unlocked;
  let draft = allUnlocked
      ? { pool: [...survival.pool], error: survival.error }
      : readFrontLoadout(storage),
    decks = readFrontDecks(storage),
    slot = 0;
  let selected: FrontUpgradeId = "blast-core",
    tab: "upgrades" | "fusions" = "upgrades",
    loadoutDirty = false,
    nameDirty = false;
  const icon = (id: FrontUpgradeId, large = false) =>
    frontUpgradeIconMarkup(id, import.meta.env.BASE_URL, false, large);
  const locked = (id: FrontUpgradeId) => !acquired.includes(id);
  const unlock = (id: FrontUpgradeId) =>
    allUnlocked
      ? `進撃${FRONT_SURVIVAL_UNLOCKS.find((r) => r.ids.includes(id))?.stage ?? ""}突破で解放`
      : `攻略${FRONT_CAMPAIGN_UNLOCKS.find((r) => r.ids.includes(id))?.stage ?? ""}クリアで解放`;
  root.innerHTML = `<section class="panel field-panel menu-screen pt-screen front-base${departure ? " front-departure-deck" : ""}" aria-label="生存カード設定・デッキ編成">
    <header class="menu-header field-header base-header"><h1>${departure ? "カードデッキ編成" : "生存カード"}</h1>${departure ? '<small class="front-departure-weapon">武器は固定：ライフル</small>' : ""}<span class="base-service">${progress.wins}勝 · ${progress.credits}功績</span><nav><button id="front-save-pool" class="primary">出撃にセット</button><button id="base-back">${departure ? (departure.coop ? "ロビーへ" : "タイトルへ") : "戻る"}</button></nav></header>
    <div class="base-deck-bar"><label class="sr-only" for="base-slot">保存デッキ</label><select id="base-slot"></select><label class="sr-only" for="base-name">デッキ名</label><input id="base-name" maxlength="24" placeholder="デッキ名（24文字まで）"><button id="base-store">デッキ保存</button><button id="base-load">呼び出す</button><span id="base-count"></span></div>
    <div class="base-workbench"><section class="base-catalog" aria-label="強化候補">
      <div class="base-catalog-heading"><div class="field-tabs" role="tablist" aria-label="強化と融合"><button id="base-upgrades" role="tab" aria-selected="true" aria-controls="base-grid">強化 ${baseIds.length}</button><button id="base-fusions" role="tab" aria-selected="false" aria-controls="base-grid" tabindex="-1">融合 ${FRONT_FUSION_IDS.length}</button></div><span id="base-fusion-count"></span></div>
      <div id="base-grid" role="tabpanel" aria-labelledby="base-upgrades" tabindex="0"></div>
    </section><aside id="base-detail" class="base-detail" aria-label="強化・融合の説明"></aside></div>
    <p id="front-pool-status" role="status">${esc(draft.error || (!allUnlocked && decks.error) || discovery.error || (allUnlocked ? "獲得済みから不要なカードを除外できます。再抽選は作戦ごとに回復。融合は素材育成後に出現。" : "開幕も選んだ候補からランダム3択。候補は6種以上。出撃には「出撃にセット」。"))}</p>
  </section>`;
  const $ = <T extends HTMLElement = HTMLElement>(id: string) =>
    root.querySelector<T>(`#${id}`)!;
  const name = $<HTMLInputElement>("base-name"),
    slots = $<HTMLSelectElement>("base-slot");
  function message(text: string, saved = false) {
    $("front-pool-status").textContent = text;
    if (saved) menuTrace($("front-pool-status"), true);
  }
  function slotOptions() {
    slots.innerHTML = decks.slots
      .map(
        (d, i) =>
          `<option value="${i}" ${slot === i ? "selected" : ""}>${i + 1} · ${esc(d?.name ?? "未保存")}</option>`,
      )
      .join("");
    $("base-load").toggleAttribute("disabled", !decks.slots[slot]);
  }
  function changed() {
    loadoutDirty = true;
    message(
      allUnlocked
        ? departure
          ? "編集中 · 「保存して準備完了」でデッキの変更を反映します。"
          : "編集中 · 「除外を保存」で次の出撃から反映します。"
        : "編集中 · 出撃に使うには「出撃にセット」。デッキ保存で別の構成も残せます。",
    );
    render();
  }
  function detail(focus = false) {
    root
      .querySelectorAll<HTMLElement>("#base-grid [data-inspect]")
      .forEach((button) => {
        const inspecting = button.dataset.inspect === selected;
        button.setAttribute("aria-current", String(inspecting));
        button.closest<HTMLElement>(".sc-card")!.dataset.inspecting =
          String(inspecting);
      });
    const d = catalog[selected],
      fusion = isFrontFusion(selected);
    const recipes = isFrontFusion(selected)
      ? [selected]
      : FRONT_FUSION_IDS.filter(
          (f) =>
            (allUnlocked || known(f)) && FRONT_FUSIONS[f].includes(selected),
        );
    if (fusion && !known(selected)) {
      $("base-detail").innerHTML =
        `<div class="base-detail-scroll"><div class="base-detail-title"><div><small>未発見の融合</small><h2 id="base-detail-name" tabindex="-1">${d.name}</h2></div></div><p>${d.name}＝${allUnlocked ? FRONT_FUSIONS[selected as (typeof FRONT_FUSION_IDS)[number]].map((id) => catalog[id].name).join(" × ") : "？？ × ？？"}</p><p>${allUnlocked ? "素材2種を最大段階へ育てると抽選に登場。初めて融合すると、完成形の詳しい効果を確認できます。" : "作戦中に初めて融合すると、素材と効果をここで確認できます。"}</p><p class="base-fusion-rule">融合元の能力をレベルMAXで融合可能。1枠空く</p></div>`;
      $("base-detail").scrollTop = 0;
      if (focus) $("base-detail-name").focus({ preventScroll: true });
      return;
    }
    $("base-detail").innerHTML =
      `<div class="base-detail-scroll"><div class="base-detail-title ${fusion ? "is-fusion" : ""}">${icon(selected, true)}<div><small>${fusion ? "融合完成形" : `${d.element ? FRONT_ELEMENT_NAMES[d.element] : families[d.family]} · 最大${d.maxLevel}段階`}</small><h2 id="base-detail-name" tabindex="-1">${d.name}</h2></div></div>
      <p class="base-effect">${esc(fusion ? d.description : frontUpgradeEffect(selected, 1))}</p>${fusion ? "" : `<details class="base-ranks"><summary>最大段階の効果</summary><p>${esc(frontUpgradeEffect(selected, d.maxLevel))}</p></details>`}
      ${!fusion && locked(selected) ? `<p class="base-locked-note">${unlock(selected)}</p>` : ""}
      <section class="base-recipes"><h3>${fusion ? "融合レシピ" : "この強化から狙える融合"}</h3>${
        recipes.length
          ? recipes
              .map((f) => {
                const recipe = FRONT_FUSIONS[f],
                  ready = recipe.every((id) => draft.pool.includes(id));
                return `<div class="base-recipe" data-ready="${ready}">${!fusion ? `<button data-detail="${f}" class="base-fusion-result">${icon(f)}<strong>${catalog[f].name}</strong><span aria-hidden="true">›</span></button>` : ""}<div class="base-recipe-materials">${recipe.map((id) => `<button data-detail="${id}" aria-label="${catalog[id].name}の効果を見る">${icon(id)}<span>${catalog[id].name}<small>${locked(id) ? unlock(id) : allUnlocked ? (draft.pool.includes(id) ? "獲得済み・抽選対象" : "除外中・抽選されません") : draft.pool.includes(id) ? "✓ 候補に選択中" : "候補に未選択"}</small></span></button>`).join('<b aria-hidden="true">＋</b>')}</div><p>${allUnlocked ? (recipe.some(locked) ? "未獲得の素材は進撃突破で獲得しよう" : !ready ? "素材の除外を解除すると、この融合を狙えます" : "作戦中に素材2種を最大段階まで育てよう") : ready ? "素材2種を候補に選択済み" : "素材を候補へ加えて、融合を狙おう"}</p>${allUnlocked ? "" : `<button data-add-recipe="${f}" ${recipe.some(locked) || ready ? "disabled" : ""}>${recipe.some(locked) ? "未解放の素材あり" : ready ? "素材を選択済み" : "素材2種を候補に加える"}</button>`}</div>`;
              })
              .join("")
          : `<p class="base-no-recipe">この強化を素材にする${allUnlocked ? "" : "発見済みの"}融合はありません。</p>`
      }<p class="base-fusion-rule">作戦中に素材2種をそれぞれ最大段階へ育てると、融合が抽選候補に登場。2枠が1枠になり、完成形はさらに3段階まで育成できます。</p></section>${fusion ? `<details class="base-ranks"><summary>融合後の詳しい効果</summary><p>1段階：${esc(frontUpgradeEffect(selected, 1))}</p><p>最大段階：${esc(frontUpgradeEffect(selected, 3))}</p></details>` : ""}</div>
      ${allUnlocked && !fusion ? `<label class="base-exclude-control"><input type="checkbox" id="base-exclude" aria-label="${esc(d.name)}を抽選から除外"${!locked(selected) && !draft.pool.includes(selected) ? " checked" : ""}${locked(selected) || draft.error ? " disabled" : ""}><span>抽選から除外</span></label>` : ""}`;
    const exclude = root.querySelector<HTMLInputElement>("#base-exclude");
    if (exclude) {
      const id = selected;
      exclude.onchange = () => {
        if (
          exclude.checked &&
          (acquired.length - draft.pool.length >= survival.exclusions ||
            draft.pool.length <= 6)
        ) {
          exclude.checked = false;
          message(
            survival.exclusions === 0
              ? "除外は進撃2突破、または進撃1突破後の「育成 → 生存適性」で解放できます。"
              : "除外枠がいっぱいです。ほかの除外を解除するか、育成で除外枠を増やしてください。候補は6種以上必要です。",
          );
          return;
        }
        draft.pool = exclude.checked
          ? draft.pool.filter((value) => value !== id)
          : [...draft.pool, id];
        changed();
        $<HTMLInputElement>("base-exclude").focus({ preventScroll: true });
      };
    }
    $("base-detail")
      .querySelectorAll<HTMLButtonElement>("[data-detail]")
      .forEach(
        (b) =>
          (b.onclick = () => {
            selected = b.dataset.detail as FrontUpgradeId;
            detail(true);
          }),
      );
    $("base-detail")
      .querySelectorAll<HTMLButtonElement>("[data-add-recipe]")
      .forEach(
        (b) =>
          (b.onclick = () => {
            const id = b.dataset.addRecipe as (typeof FRONT_FUSION_IDS)[number];
            draft.pool = [...new Set([...draft.pool, ...FRONT_FUSIONS[id]])];
            changed();
            $("base-detail-name").focus({ preventScroll: true });
          }),
      );
    $("base-detail").scrollTop = 0;
    if (focus) $("base-detail-name").focus({ preventScroll: true });
  }
  function render() {
    $("base-count").textContent = allUnlocked
      ? `抽選 ${draft.pool.length}/${acquired.length}種 · 除外 ${acquired.length - draft.pool.length}/${survival.exclusions}`
      : `候補 ${draft.pool.length}種`;
    const readyCount = FRONT_FUSION_IDS.filter(
      (f) =>
        (allUnlocked || known(f)) &&
        FRONT_FUSIONS[f].every((id) => draft.pool.includes(id)),
    ).length;
    $("base-fusion-count").textContent =
      `発見 ${discovery.ids.length}/${FRONT_FUSION_IDS.length} · 狙える融合 ${readyCount}`;
    const grid = $("base-grid"),
      scroll = grid.scrollTop;
    grid.innerHTML = (tab === "upgrades" ? baseIds : FRONT_FUSION_IDS)
      .map((id) => {
        const fusion = isFrontFusion(id),
          active = draft.pool.includes(id);
        return renderSurvivalCardM(
          frontUpgradeCardView(id, import.meta.env.BASE_URL, {
            deck: fusion || allUnlocked ? undefined : active ? "in" : "out",
            excluded:
              allUnlocked && !fusion ? !active && !locked(id) : undefined,
            locked: fusion
              ? known(id) && FRONT_FUSIONS[id].some(locked)
                ? "未獲得の素材あり"
                : undefined
              : locked(id)
                ? unlock(id)
                : undefined,
            undiscovered: fusion && !known(id),
            fusionProgress: fusion
              ? allUnlocked
                ? "素材2種を最大段階へ"
                : `${FRONT_FUSIONS[id].filter((m) => draft.pool.includes(m)).length}/2 素材選択`
              : undefined,
            inspecting: selected === id,
          }),
          !allUnlocked,
        );
      })
      .join("");
    grid.scrollTop = scroll;
    grid.querySelectorAll<HTMLButtonElement>("[data-pool]").forEach((b) => {
      // Chromeのタッチ補正は枠外のタップもcheckboxへ送るため、元の座標で判定する。
      let pointerInside = false;
      const inside = (event: PointerEvent) => {
        const rect = b.getBoundingClientRect();
        return (
          event.clientX >= rect.left &&
          event.clientX < rect.right &&
          event.clientY >= rect.top &&
          event.clientY < rect.bottom
        );
      };
      b.onpointerdown = (event) => {
        pointerInside = inside(event);
      };
      b.onpointerup = (event) => {
        pointerInside = pointerInside && inside(event);
      };
      b.onpointercancel = () => {
        pointerInside = false;
      };
      b.onclick = (event) => {
        const allowed = event.detail === 0 || pointerInside;
        pointerInside = false;
        if (!allowed) return;
        const id = b.dataset.pool as FrontUpgradeId;
        selected = id;
        if (locked(id)) {
          message(unlock(id));
          detail();
          return;
        }
        draft.pool = draft.pool.includes(id)
          ? draft.pool.filter((v) => v !== id)
          : [...draft.pool, id];
        changed();
        const replacement = grid.querySelector<HTMLButtonElement>(
          `[data-pool="${id}"]`,
        )!;
        replacement.focus({ preventScroll: true });
        menuMotion(replacement, [{ opacity: 0.65 }, { opacity: 1 }], 160);
      };
    });
    grid
      .querySelectorAll<HTMLButtonElement>("[data-pool],[data-inspect]")
      .forEach((b) => {
        const showDetail = () => {
          const id = (b.dataset.pool ?? b.dataset.inspect) as FrontUpgradeId;
          if (selected === id) return;
          selected = id;
          detail();
        };
        b.onfocus = showDetail;
        b.onpointerenter = showDetail;
        if (b.dataset.inspect) b.onclick = showDetail;
      });
    detail();
  }
  // 上書き・編集破棄の確認はゲーム内のキーボード対応ダイアログで行う。
  function confirmAction(text: string, label: string, action: () => void) {
    const dialog = document.createElement("dialog");
    dialog.className = "base-confirm field-panel field-confirm";
    dialog.setAttribute("aria-labelledby", "base-confirm-title");
    dialog.innerHTML = `<h2 id="base-confirm-title">${esc(text)}</h2><div class="confirm-actions field-footer"><button data-cancel autofocus>編集を続ける</button><button data-confirm class="primary">${esc(label)}</button></div>`;
    dialog.addEventListener("keydown", (event) => event.stopPropagation());
    root.append(dialog);
    dialog.querySelector<HTMLButtonElement>("[data-cancel]")!.onclick = () =>
      dialog.close();
    dialog.querySelector<HTMLButtonElement>("[data-confirm]")!.onclick = () => {
      dialog.close();
      action();
    };
    dialog.onclose = () => dialog.remove();
    dialog.showModal();
  }
  function attempt(action: () => void) {
    try {
      action();
    } catch (e) {
      message(`保存・反映できませんでした：${(e as Error).message}`);
    }
  }
  $("front-save-pool").onclick = () =>
    attempt(() => {
      if (allUnlocked)
        saveFrontSurvivalExclusions(
          storage,
          acquired.filter((id) => !draft.pool.includes(id)),
        );
      else saveFrontLoadout(storage, draft);
      loadoutDirty = false;
      message(
        allUnlocked
          ? "除外を保存しました。次のソロ・協力出撃から反映します。"
          : nameDirty
            ? "出撃にセットしました。デッキ名の変更は未保存です。"
            : "出撃にセットしました。次のソロ・協力出撃から反映します。",
        true,
      );
      departure?.onApply();
    });
  $("base-store").onclick = () =>
    attempt(() => {
      validateFrontLoadout(storage, draft);
      if (!name.value.trim()) throw new Error("デッキ名を入力してください。");
      const save = () =>
        attempt(() => {
          saveFrontDeck(storage, slot, {
            name: name.value,
            loadout: {
              pool: [...draft.pool],
            },
          });
          decks = readFrontDecks(storage);
          loadoutDirty = false;
          nameDirty = false;
          slotOptions();
          message(
            `「${decks.slots[slot]!.name}」を保存しました。出撃へは「出撃にセット」で反映します。`,
            true,
          );
        });
      if (decks.slots[slot])
        confirmAction(
          `「${decks.slots[slot]!.name}」を上書きしますか？`,
          "上書き保存",
          save,
        );
      else save();
    });
  $("base-load").onclick = () => {
    const load = () =>
      attempt(() => {
        const stored = decks.slots[slot];
        if (!stored) return;
        validateFrontLoadout(storage, stored.loadout);
        draft = { ...structuredClone(stored.loadout), error: "" };
        name.value = stored.name;
        loadoutDirty = false;
        nameDirty = false;
        render();
        message(
          `「${stored.name}」を呼び出しました。出撃に使うには「出撃にセット」。`,
        );
      });
    if (loadoutDirty || nameDirty)
      confirmAction("編集中の変更があります", "変更を破棄して呼び出す", load);
    else load();
  };
  slots.onchange = () => {
    slot = Number(slots.value);
    slotOptions();
  };
  name.oninput = () => {
    nameDirty = true;
  };
  for (const mode of ["upgrades", "fusions"] as const) {
    $("base-" + mode).onclick = () => {
      tab = mode;
      for (const other of ["upgrades", "fusions"]) {
        $("base-" + other).setAttribute(
          "aria-selected",
          String(mode === other),
        );
        $("base-" + other).tabIndex = mode === other ? 0 : -1;
      }
      $("base-grid").setAttribute("aria-labelledby", "base-" + mode);
      $("base-grid").scrollTop = 0;
      if (mode === "fusions") selected = FRONT_FUSION_IDS[0];
      render();
    };
    $("base-" + mode).onkeydown = (e) => {
      if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) {
        e.preventDefault();
        const next =
          e.key === "Home"
            ? "upgrades"
            : e.key === "End"
              ? "fusions"
              : mode === "upgrades"
                ? "fusions"
                : "upgrades";
        $("base-" + next).click();
        $("base-" + next).focus();
      }
    };
  }
  const leaveEditor = (action: () => void, label = "変更を破棄して戻る") =>
    loadoutDirty || nameDirty
      ? confirmAction("編集中の変更があります", label, action)
      : action();
  guardMenuExit($("base-back").closest("section")!, (action) =>
    leaveEditor(action, "変更を破棄して移動"),
  );
  $("base-back").onclick = () => leaveEditor(back);
  slotOptions();
  name.value = decks.slots[slot]?.name ?? "";
  render();
  if (allUnlocked) {
    root
      .querySelector(".front-base")!
      .setAttribute(
        "aria-label",
        departure ? "生存戦のカードデッキ編成" : "生存カード一覧",
      );
    $("front-save-pool").textContent = departure
      ? departure.coop
        ? "保存して準備完了"
        : "保存してソロ出撃"
      : "除外を保存";
    $("front-save-pool").toggleAttribute("disabled", !!survival.error);
    root.querySelector(".base-service")!.textContent =
      `再抽選 ${survival.rerolls}回`;
    const count = $("base-count");
    root.querySelector(".base-deck-bar")!.replaceChildren(count);
    const next = document.createElement("small");
    next.className = "base-next-unlock";
    next.textContent = survival.next
      ? `次は進撃${survival.next.stage}：${survival.next.ids.map((id) => catalog[id].name).join("・")}`
      : "通常カードは全種類獲得済み";
    count.before(next);
  }
}
