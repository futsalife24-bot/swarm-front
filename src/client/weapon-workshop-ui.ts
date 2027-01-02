import { WEAPONS, stats, type Kind } from "../shared/defs";
import { weaponGrade } from "../shared/progression";
import {
  weaponLevel,
  weaponModLimit,
  WEAPON_MOD_NAMES,
  type WeaponMod,
} from "../shared/weapon-growth";
import {
  conversionCost,
  modificationCost,
  convertWeapon,
  modifyWeapon,
  armoryLevelLimit,
  levelUpCost,
  levelPlan,
  levelUpWeapon,
} from "./weapon-workshop";
import {
  loadProgress,
  initializeProgress,
  persistProgress,
  type ProgressSave,
} from "./progression-save";
import { showGrowthResult } from "./weapon-growth-motion";
import { resourceFrame, shortageNote } from "./resource-frame";
import "./weapon-workshop.css";
type StorageAccess = Pick<Storage, "getItem" | "setItem">;
const esc = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );
/** 強化結果の数字が動き終わる（0.6秒）まで、次の強化を受け付けない。 */
export const LEVEL_REPEAT_MS = 700;
export function openWeaponWorkshop(
  root: HTMLElement,
  storage: StorageAccess,
  back: () => void,
  initialId?: string,
  /** レベル強化の保存に成功した後だけ呼ぶ。開いただけ・保存失敗では呼ばない。 */
  onLevelUp?: () => void,
) {
  let save =
    loadProgress("normal", storage) ?? initializeProgress("normal", storage);
  let id = initialId ?? save.inventory[0]?.id;
  let target: Kind = "smg",
    key: WeaponMod = "damage";
  let goal: number | undefined;
  /** 強化の保存直後は、同じ位置に次の強化ボタンが出る。連打で続けて消費させない。 */
  let nextLevelAt = 0;
  let busy = false,
    notice = "武装片を使い、武器個体の基礎性能を恒久的に変更します。";
  function draw() {
    const w =
      save.inventory.find((item) => item.id === id) ?? save.inventory[0];
    if (!w) {
      back();
      return;
    }
    id = w.id;
    if (target === w.kind)
      target = (Object.keys(WEAPONS) as Kind[]).find((k) => k !== w.kind)!;
    let converted: ProgressSave | undefined,
      modified: ProgressSave | undefined,
      conversionError = "",
      modError = "";
    try {
      converted = convertWeapon(save, id, target);
    } catch (e) {
      conversionError = (e as Error).message;
    }
    try {
      modified = modifyWeapon(save, id, key);
    } catch (e) {
      modError = (e as Error).message;
    }
    const plan = levelPlan(w, save.powder, goal);
    const atCap = plan.current >= plan.limit;
    const canRaise = plan.target > plan.current;
    const damageAt = (level: number) =>
      stats({ ...w, level }).damage.toFixed(1);
    const upgrade = `<section class="workshop-level field-detail" aria-label="レベル強化">
      <h2>レベル強化 <small>Lv${plan.current}/${plan.limit}</small></h2>
      <p>${atCap ? "上限到達" : `次のLv · 武装片 ${levelUpCost(w)} · 威力 ${damageAt(plan.current)} → ${damageAt(plan.current + 1)}`}</p>
      <div class="workshop-goal" role="group" aria-label="目標レベル">
        <strong>目標 Lv${plan.target}</strong>
        <button data-goal="-1" aria-label="目標を1下げる" ${canRaise ? "" : "disabled"}>−</button>
        <button data-goal="1" aria-label="目標を1上げる" ${plan.target >= plan.maximum ? "disabled" : ""}>＋</button>
        <button data-goal="5" ${plan.target >= plan.maximum ? "disabled" : ""}>＋5</button>
        <button data-goal="max" ${plan.target >= plan.maximum ? "disabled" : ""}>最大</button>
      </div>
      <p class="workshop-total">合計 武装片 <b>${plan.total}</b> · 強化後の威力 <b>${damageAt(plan.target)}</b></p>
      <button id="workshop-level" ${canRaise ? "" : "disabled"}>Lv${plan.target} まで強化</button>
      ${!atCap && plan.maximum === plan.current ? `<small class="workshop-short">${shortageNote("powder", save.powder, levelUpCost(w))}</small>` : ""}
    </section>`;
    const metrics = (next?: ProgressSave) => {
      const item = next?.inventory.find((item) => item.id === id) ?? w,
        d = stats(item);
      return `火力 ${d.damage.toFixed(1)} · 装填 ${d.mag}${"speed" in d ? ` · 弾速 ${Number(d.speed).toFixed(1)}m/s` : ""}`;
    };
    root.innerHTML = `<section class="panel field-panel menu-screen pt-screen weapon-workshop" data-menu-card-destination="menu-koubou" aria-label="工房"><header class="menu-header field-header"><div><div class="eyebrow">BASE / WORKSHOP</div><h1>工房</h1></div><nav><button id="workshop-back">戻る</button></nav></header><div class="resource-wallet field-resource" aria-label="所持アイテム">${resourceFrame("powder", save.powder)}</div><label>対象武器<select id="workshop-weapon">${save.inventory.map((item) => `<option value="${esc(item.id)}" ${item.id === id ? "selected" : ""}>Lv${weaponLevel(item)}/${armoryLevelLimit(item)} ${esc(WEAPONS[item.kind].name)} / ${weaponGrade(item)}</option>`).join("")}</select></label><p>Lv${weaponLevel(w)}/${armoryLevelLimit(w)} · ${weaponGrade(w)} · ${metrics()} · 改造：${Object.entries(
      WEAPON_MOD_NAMES,
    )
      .map(
        ([k, name]) =>
          `${name} ${w.mods?.[k as WeaponMod] ?? 0}/${weaponModLimit(w, k as WeaponMod)}`,
      )
      .join(
        "、",
      )}</p><div class="workshop-actions">${upgrade}<section class="field-detail"><h2>同レベル変換</h2><label>別武器種<select id="workshop-kind">${(
      Object.keys(WEAPONS) as Kind[]
    )
      .filter((k) => k !== w.kind)
      .map(
        (k) =>
          `<option value="${k}" ${target === k ? "selected" : ""}>${esc(WEAPONS[k].name)}</option>`,
      )
      .join(
        "",
      )}</select></label><p>${metrics(converted)}</p><small class="workshop-rule-copy" tabindex="0" aria-label="同レベル変換の説明">個体・レベル・品質・改造段階を維持。非対応の特殊効果は解除、弾速改造は休眠保存。</small><button id="workshop-convert" ${converted ? "" : "disabled"}>武装片 ${conversionCost(w)}で変換</button><p>${shortageNote("powder", save.powder, conversionCost(w)) || esc(conversionError)}</p></section><section><h2>性能を選んで改造</h2><label>性能<select id="workshop-mod">${Object.entries(
      WEAPON_MOD_NAMES,
    )
      .map(
        ([k, name]) =>
          `<option value="${k}" ${key === k ? "selected" : ""}>${name}${k === "speed" && !("speed" in WEAPONS[w.kind]) ? "（対象外）" : ""}</option>`,
      )
      .join(
        "",
      )}</select></label><p>${metrics(modified)}</p><small class="workshop-rule-copy" tabindex="0" aria-label="性能改造の説明">火力・弾速は最大10段階、1段階+5%。装填数は約10%・最低1発ずつ、重ロケット3／ロケット4／擲弾系5／その他10段階。変換先の上限超過分は休眠保存。ラン内の強化・融合は持ち越しません。</small><button id="workshop-modify" ${modified ? "" : "disabled"}>武装片 ${modificationCost(w, key)}で改造</button><p>${shortageNote("powder", save.powder, modificationCost(w, key)) || esc(modError)}</p></section></div><p id="workshop-status" role="status">${esc(notice)}</p></section>`;
    const $ = (selector: string) =>
      root.querySelector<HTMLButtonElement>(selector)!;
    $("#workshop-back").onclick = back;
    $("#workshop-weapon").onchange = (e) => {
      id = (e.target as HTMLSelectElement).value;
      goal = undefined;
      draw();
    };
    $("#workshop-kind").onchange = (e) => {
      target = (e.target as HTMLSelectElement).value as Kind;
      draw();
    };
    $("#workshop-mod").onchange = (e) => {
      key = (e.target as HTMLSelectElement).value as WeaponMod;
      draw();
    };
    const confirm = (candidate: ProgressSave, action: string) => {
      if (busy || root.querySelector("dialog[open]")) return;
      const dialog = document.createElement("dialog");
      dialog.className = "workshop-confirm field-panel field-confirm";
      const destination = candidate.inventory.find((item) => item.id === id)!;
      dialog.innerHTML = `<h2>${action}を確定</h2><p>${esc(WEAPONS[w.kind].name)} → ${esc(WEAPONS[destination.kind].name)} / Lv${weaponLevel(destination)}・${weaponGrade(destination)}</p><p>${resourceFrame("powder", save.powder)} → ${resourceFrame("powder", candidate.powder)}</p><p>${metrics()} → ${metrics(candidate)}</p><p role="status"></p><div class="confirm-actions field-footer"><button data-cancel>戻る</button><button data-commit class="primary">${action}して保存</button></div>`;
      root.append(dialog);
      dialog.showModal();
      dialog.querySelector<HTMLButtonElement>("[data-cancel]")!.onclick =
        () => {
          dialog.close();
          dialog.remove();
        };
      let committed = false;
      dialog.querySelector<HTMLButtonElement>("[data-commit]")!.onclick =
        () => {
          if (committed || busy) return;
          busy = true;
          try {
            persistProgress(candidate, storage);
            committed = true;
            save = candidate;
            notice = `${action}を保存しました。`;
            dialog.close();
            dialog.remove();
            draw();
          } catch (e) {
            dialog.querySelector('[role="status"]')!.textContent = (
              e as Error
            ).message;
          } finally {
            busy = false;
          }
        };
      dialog.addEventListener("cancel", () => dialog.remove(), { once: true });
    };
    $("#workshop-convert").onclick = () => {
      if (converted) confirm(converted, "変換");
    };
    $("#workshop-modify").onclick = () => {
      if (modified) confirm(modified, "改造");
    };
    root
      .querySelectorAll<HTMLButtonElement>("[data-goal]")
      .forEach((button) => {
        button.onclick = () => {
          const step = button.dataset.goal!;
          goal =
            step === "max"
              ? plan.maximum
              : Math.min(
                  plan.maximum,
                  Math.max(plan.current, plan.target + Number(step)),
                );
          draw();
          root
            .querySelector<HTMLButtonElement>(
              `[data-goal="${step}"]:not(:disabled)`,
            )
            ?.focus({ preventScroll: true });
        };
      });
    $("#workshop-level").onclick = () => {
      if (busy || !canRaise || Date.now() < nextLevelAt) return;
      busy = true;
      try {
        const candidate = levelUpWeapon(save, w.id, plan.target);
        persistProgress(candidate, storage);
        save = candidate;
        nextLevelAt = Date.now() + LEVEL_REPEAT_MS;
        onLevelUp?.();
        goal = undefined;
        notice = `レベル強化を保存しました。Lv${plan.target} · 威力 ${damageAt(plan.target)}`;
        draw();
        showGrowthResult(
          root.querySelector(".workshop-level")!,
          plan.current,
          plan.target,
          stats(w).damage,
          Number(damageAt(plan.target)),
          plan.target === plan.limit,
        );
      } catch (error) {
        $("#workshop-status").textContent = (error as Error).message;
      } finally {
        busy = false;
      }
    };
  }
  draw();
}
