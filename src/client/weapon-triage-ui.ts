import { WEAPONS } from "../shared/defs";
import {
  growthRefund,
  weaponYield,
  weaponGrade,
  weaponTier,
  weaponStatVariance,
  VARIANCE_KEYS,
  type StoredWeapon,
} from "../shared/progression";
import {
  allWeapons,
  weaponProtected,
  type ProgressSave,
} from "./progression-save";
import { gearWeaponRows } from "./gear-weapon-list";
import { closeMenuDialog, menuDialog, mountConfirmActions } from "./menu-ui";
import { resourceFrame } from "./resource-frame";
import { openWeaponDetail } from "./weapon-detail";
import { compareWeapon } from "./weapon-compare";
import { resultReasons, isGrown } from "./weapon-triage";
import "./weapon-triage.css";

export class TriageState {
  checked?: Set<string>;
  filter = 0;
  open?: boolean;
  message = "";
  scroll = 0;
}

type Actions = {
  lock: (id: string, expected: boolean) => ProgressSave;
  dismantle: (save: ProgressSave, ids: string[]) => ProgressSave;
};

function summary(items: StoredWeapon[]) {
  const total = items.reduce((n, w) => n + weaponYield(w), 0);
  return `${items.length}丁 → ${resourceFrame("powder", total, "gain")}`;
}

export function dismantleReview(w: StoredWeapon) {
  const warning = [
    weaponTier(w) === 4 ? "LR" : "",
    VARIANCE_KEYS.some((k) => weaponStatVariance(w, k) >= 20) ? "最大補正あり" : "",
    isGrown(w) ? "育成済み" : "",
  ].filter(Boolean);
  const refund = growthRefund(w);
  const note = isGrown(w) && w.invested === undefined
    ? "<br>この武器の過去の強化分は記録がないため、基本分のみ戻ります"
    : "";
  return `<p>${weaponGrade(w)} ${WEAPONS[w.kind].name} ${warning.length ? "⚠ " + warning.join("・") : ""}　基本 ${weaponYield(w) - refund} ＋ 育成分 ${refund}${note}</p>`;
}

export function mountTriage(
  host: HTMLElement,
  items: StoredWeapon[],
  save: ProgressSave,
  actions: Actions,
  state = new TriageState(),
  title = "今回の戦果",
) {
  const ids = new Set(items.map((w) => w.id));
  const dialogs = new Set<HTMLDialogElement>();
  const track = (d: HTMLDialogElement) => {
    dialogs.add(d);
    d.addEventListener("close", () => dialogs.delete(d), { once: true });
  };
  const report = (e: unknown) => {
    host.querySelector<HTMLElement>('[role="status"]')!.textContent = (
      e as Error
    ).message;
  };
  const render = () => {
    const reason = resultReasons(save, ids);
    const rows = allWeapons(save)
      .filter((w) => ids.has(w.id))
      .sort((a, b) => Number(!reason(a)) - Number(!reason(b)));
    const byId = new Map(rows.map((w) => [w.id, w]));
    const candidates = rows.filter((w) => !reason(w));
    const checked = (state.checked ??= new Set(candidates.map((w) => w.id)));
    for (const id of checked)
      if (!byId.has(id) || weaponProtected(save, id)) checked.delete(id);
    const shown = rows.filter(
      (w) => !state.filter || Boolean(reason(w)) === (state.filter === 1),
    );
    const selected = () => rows.filter((w) => checked.has(w.id));
    const missing = items.filter((w) => !byId.has(w.id));
    const scroll =
      host.querySelector(".triage-list")?.scrollTop ?? state.scroll;
    const heading = host.matches(".pt-result [data-result-triage]") && !missing.length
      ? `武器獲得${items.length}丁｜残す${rows.length - candidates.length}・整理候補${candidates.length}（全て所持中）`
      : `${title} ${items.length}丁　残す ${rows.length - candidates.length} ・ 整理候補 ${candidates.length}`;
    host.innerHTML = `<details class="weapon-triage" ${(state.open ?? items.length > 3) ? "open" : ""}><summary>${heading}</summary>
  <div class="triage-tools">${["すべて", "残す", "整理候補"].map((t, i) => `<button data-filter="${i}" aria-pressed="${state.filter === i}">${t}</button>`).join("")}</div>
  <div class="triage-list">${gearWeaponRows(shown, save, true, checked)}
  ${state.filter ? "" : missing.map((w) => `<p>${weaponGrade(w)} ${WEAPONS[w.kind].name} · ${save.weaponReceipts?.ids.includes(w.id) ? "解体済み" : "未保存"}</p>`).join("")}</div>
  <div class="triage-tools"><span data-total></span><span role="status"></span><button class="field-danger" data-scrap>選択を解体</button></div></details>`;
    const details = host.querySelector("details")!;
    details.ontoggle = () => {
      if (details.isConnected) state.open = details.open;
    };
    host.querySelector<HTMLElement>('[role="status"]')!.textContent =
      state.message;
    const scrap = host.querySelector<HTMLButtonElement>("[data-scrap]")!;
    const update = () => {
      scrap.disabled = !checked.size;
      const hidden = checked.size - shown.filter(w => checked.has(w.id)).length;
      host.querySelector("[data-total]")!.innerHTML =
        state.message && !checked.size ? "" : "選択 " + summary(selected()) + (hidden ? `（表示外 ${hidden}丁を含む）` : "");
    };
    update();
    host.querySelectorAll<HTMLButtonElement>("[data-filter]").forEach(
      (b, i) =>
        (b.onclick = () => {
          state.filter = i;
          state.scroll = 0;
          host.querySelector(".triage-list")!.scrollTop = 0;
          render();
        }),
    );
    host.querySelectorAll<HTMLElement>("[data-row]").forEach((row) => {
      const w = byId.get(row.dataset.row!)!;
      const lock = save.locks.includes(w.id);
      const toggle = () => {
        save = actions.lock(w.id, lock);
        checked.delete(w.id);
        state.scroll = 0;
        host.querySelector(".triage-list")!.scrollTop = 0;
        render();
      };
      const check = row.querySelector<HTMLInputElement>("[data-check]")!;
      check.onchange = () => {
        state.message = "";
        host.querySelector('[role="status"]')!.textContent = "";
        if (check.checked) checked.add(w.id);
        else checked.delete(w.id);
        update();
      };
      row.querySelector<HTMLButtonElement>("[data-lock]")!.onclick = () => {
        try {
          toggle();
        } catch (e) {
          report(e);
        }
      };
      row.querySelector<HTMLButtonElement>("[data-detail]")!.onclick = () =>
        track(
          openWeaponDetail(w, {
            locked: lock,
            compareSave: save,
            onLock: (d) => {
              toggle();
              d.close();
            },
          }),
        );
      const compare = document.createElement("button");
      compare.textContent = "比較";
      compare.onclick = () => track(compareWeapon(w, save));
      const label = document.createElement("small");
      label.textContent = reason(w);
      row.querySelector(".pt-identity")!.append(label, compare);
    });
    const scroller = host.querySelector<HTMLElement>(".triage-list")!;
    scroller.scrollTop = scroll;
    scroller.onscroll = () => {
      state.scroll = scroller.scrollTop;
    };
    scrap.onclick = () => {
      const list = selected(),
        before = save;
      if (!list.length) return;
      const d = menuDialog(
        "選択を解体",
        `<p>${summary(list)}</p>${list
          .map(dismantleReview)
          .join("")}`,
        "ARSENAL",
        "riser",
      );
      track(d);
      const { confirm } = mountConfirmActions(d, {
        cancelLabel: "やめる",
        confirmLabel: "解体する",
        danger: true,
      });
      confirm.onclick = () => {
        if (confirm.disabled || !d.open || !host.isConnected) return;
        confirm.disabled = true;
        d.close();
        try {
          save = actions.dismantle(
            before,
            list.map((w) => w.id),
          );
          state.message = `${list.length}丁を解体 武装片 +${save.powder - before.powder}`;
          state.filter = 0;
          state.scroll = 0;
          scroller.scrollTop = 0;
          render();
        } catch (e) {
          report(e);
        }
      };
    };
  };
  render();
  return () => dialogs.forEach(closeMenuDialog);
}
