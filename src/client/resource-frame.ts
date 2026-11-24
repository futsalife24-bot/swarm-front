import "./resource-frame.css";

const resources = {
  coins: {
    name: "コイン",
    icon: '<circle cx="16" cy="16" r="12"/><circle cx="16" cy="16" r="8"/><path d="M19 11h-5v10h5M11 14h8M11 18h8"/>',
  },
  powder: {
    name: "武装片",
    icon: '<path d="m5 8 10-4 4 8-7 8-8-3Zm15 8 7-3 2 10-9 5-5-5Z"/><path d="m8 10 5 4 3-5m5 11 4 3"/>',
  },
  materials: {
    name: "解放素材",
    icon: '<path d="m16 3 10 8v13l-10 5-10-5V11Z"/><path d="m6 11 10 5 10-5M16 16v13m-5-18 5-4 5 4"/>',
  },
  points: {
    name: "育成ポイント",
    icon: '<path d="m16 3 12 7v12l-12 7-12-7V10Z"/><path d="m10 17 6-7 6 7m-6-7v14"/>',
  },
  /** 補給ポッド専用。基地の所持札（resourceWallet）には並べない。 */
  tickets: {
    name: "補給券",
    icon: '<path d="M4 9h24v4a3 3 0 0 0 0 6v4H4v-4a3 3 0 0 0 0-6Z"/><path d="M12 9v14" stroke-dasharray="2 2"/>',
  },
} as const;

export type ResourceKind = keyof typeof resources;
type WalletKind = Exclude<ResourceKind, "tickets">;
const walletKinds: readonly WalletKind[] = [
  "coins",
  "powder",
  "materials",
  "points",
];
const resourceHelp: Record<Exclude<ResourceKind, "tickets">, string> = {
  coins:
    "作戦のクリア報酬で獲得します。兵士の育成で配分を戻して確定するときに500コインを使います。",
  powder:
    "武器やアクセサリの解体で獲得します。アクセサリの通常作成に10個、種類を指定した作成に30個使います。",
  materials:
    "通常ST1〜4の初クリアで獲得します。育成項目を1つ解放するのに1個使います。",
  points:
    "各作戦・難易度の初クリアで獲得します。兵士ごとに能力へ配分できます。レベルごとの表示は累計必要ポイントです。",
};

/** Wallet buttons share the game's modal lifecycle, including input suspension. */
export function bindResourceHelp(
  root: HTMLElement,
  open: (title: string, body: string) => void,
) {
  root
    .querySelectorAll<HTMLButtonElement>("[data-resource-help]")
    .forEach((button) => {
      button.onclick = () => {
        const kind = button.dataset.resourceHelp as WalletKind;
        open(resources[kind].name, `<p>${resourceHelp[kind]}</p>`);
      };
    });
}
export function resourceFrame(
  kind: ResourceKind,
  amount: number,
  purpose: "owned" | "gain" | "cost" | "used" | "short" = "owned",
  /** 札の右端に説明ボタンの「i」を入れる（R2-3。押せる範囲は32×32px以上）。 */
  info = false,
): string {
  const item = resources[kind];
  const label = {
    owned: "所持",
    gain: "獲得",
    cost: "消費",
    used: "使用",
    short: "不足",
  }[purpose];
  const number = Math.max(0, Math.trunc(amount)).toLocaleString("ja-JP");
  const description = `${item.name} ${label} ${number}`;
  const sign = purpose === "gain" ? "+" : purpose === "cost" ? "−" : "";
  return `<span class="resource-frame field-resource resource-${kind}" data-resource="${kind}" data-purpose="${purpose}" role="img" aria-label="${description}" title="${description}"><svg class="resource-icon" viewBox="0 0 32 32" aria-hidden="true" focusable="false">${item.icon}</svg>${purpose === "used" ? `<span class="resource-purpose">${label}</span>` : ""}<strong class="resource-amount">${sign}${number}</strong>${info ? '<span class="resource-help-mark" aria-hidden="true"></span>' : ""}</span>`;
}

/** 残高不足を見える文字で示す（「あと」＋不足分の札）。足りているときは空。 */
export function shortageNote(
  kind: ResourceKind,
  have: number,
  need: number,
): string {
  return need > have
    ? `<span class="resource-short">あと${resourceFrame(kind, need - have, "short")}</span>`
    : "";
}

export function resourceWallet(save: Record<WalletKind, number>): string {
  return `<div class="resource-wallet field-resource" aria-label="所持アイテム">${walletKinds.map((kind) => `<button type="button" class="resource-help" data-resource-help="${kind}" aria-label="${resources[kind].name}の説明・所持${save[kind]}">${resourceFrame(kind, save[kind], "owned", true)}</button>`).join("")}</div>`;
}
