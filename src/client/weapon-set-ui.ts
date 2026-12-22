import { soldier, type ProgressSave } from "./progression-save";

export function setButtons(save: ProgressSave) {
  const p = soldier(save);
  return '<div class="weapon-sets">' + [0, 1, 2].map(i => {
    const set = p.sets?.[i];
    const label = "セット" + (i + 1);
    if (!set) return `<button data-set-save="${i}" aria-label="${label} ＋ 今の装備を登録">${label}<br>＋ 登録</button>`;
    const missing = set.ids.some(id => !save.inventory.some(w => w.id === id));
    const active = set.ids.every((id, slot) => p.equipped[slot] === id);
    return `<div><button data-set-load="${i}" aria-pressed="${active}" ${missing ? "disabled" : ""}>${missing ? "武器なし・再登録" : (active ? "✓ " : "") + label}</button><button data-set-save="${i}" aria-label="${label}に登録">登録</button></div>`;
  }).join("") + "</div>";
}
