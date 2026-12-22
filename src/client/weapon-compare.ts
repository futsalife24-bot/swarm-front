import { WEAPONS, stats, effectLabel } from "../shared/defs";
import { weaponGrade, type StoredWeapon } from "../shared/progression";
import type { ProgressSave } from "./progression-save";
import { comparisonTarget } from "./weapon-triage";
import { menuDialog } from "./menu-ui";

export function compareWeapon(w: StoredWeapon, save: ProgressSave) {
  const other = comparisonTarget(w, save);
  if (!other)
    return menuDialog("手持ちと比較", "<p>同じ武器種はありません</p>");
  const d = menuDialog(
    WEAPONS[w.kind].name + " · 手持ちと比較",
    `<div class="weapon-comparison"><button>育成をそろえて</button><button>今の性能</button><table></table></div>`,
  );
  const buttons = d.querySelectorAll<HTMLButtonElement>(
    ".weapon-comparison button",
  );
  const render = (current: boolean) => {
    buttons.forEach((b, i) =>
      b.setAttribute("aria-pressed", String(i === Number(current))),
    );
    const values = (item: StoredWeapon) => {
      const s = stats(current ? item : { ...item, level: 1, mods: undefined });
      return [s.damage, s.mag, s.reload, s.range, 1 / s.interval];
    };
    const a = values(w),
      b = values(other);
    d.querySelector("table")!.innerHTML =
      `<thead><tr><th>性能</th><th>選択 ${weaponGrade(w)}</th><th>手持ち ${weaponGrade(other)}</th><th>選択の差</th></tr></thead><tbody>${[
        "威力",
        "装弾",
        "装填秒",
        "射程m",
        "連射/秒",
      ]
        .map((label, i) => {
          const diff = Number((a[i] - b[i]).toFixed(3));
          return `<tr><th>${label}</th><td>${+a[i].toFixed(3)}</td><td>${+b[i].toFixed(3)}</td><td>${diff === 0 ? "＝" : (i === 2 ? -diff : diff) > 0 ? "▲" : "▼"} ${diff > 0 ? "+" : ""}${diff}</td></tr>`;
        })
        .join(
          "",
        )}<tr><th>効果</th><td>${effectLabel(w)}</td><td>${effectLabel(other)}</td><td></td></tr></tbody>`;
  };
  buttons.forEach((b, i) => (b.onclick = () => render(i === 1)));
  render(false);
  return d;
}
