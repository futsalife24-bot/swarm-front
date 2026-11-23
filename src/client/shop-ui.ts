import { menuTicker } from "./menu-effects";
import { resourceFrame } from "./resource-frame";
import type { VoiceShopHost } from "./voice-shop";
import { mountVoiceTab, type VoiceShopConfirm } from "./voice-shop-ui";
import type { VoiceTarget } from "./return-context";

const categories = [{ id: "voice", label: "ボイス", mount: mountVoiceTab }];

export function mountShop(
  root: HTMLElement,
  shop: VoiceShopHost,
  confirm: VoiceShopConfirm,
  /** 設定から案内された商品。ボイスタブの該当する役割・行を開く。 */
  target?: VoiceTarget,
) {
  root.innerHTML = `<div class="shop-toolbar"><div class="shop-tabs" role="tablist" aria-label="商品カテゴリ"></div><span data-shop-balance></span></div><div class="shop-panel" id="shop-panel" role="tabpanel" tabindex="0"></div>`;
  const tablist = root.querySelector<HTMLElement>(".shop-tabs")!;
  const panel = root.querySelector<HTMLElement>(".shop-panel")!;
  const balance = root.querySelector<HTMLElement>("[data-shop-balance]")!;
  let shown: number | undefined;
  /** 残高の変化は、その数値だけを number ticker で送る（R7 E）。値は即座に確定済み。 */
  const refreshBalance = () => {
    const next = shop.getVoiceCoins();
    balance.innerHTML = resourceFrame("coins", next);
    if (shown !== undefined && shown !== next)
      menuTicker(
        balance.querySelector<HTMLElement>(".resource-amount"),
        shown,
        next,
      );
    shown = next;
  };

  const buttons = categories.map(({ id, label }, index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.role = "tab";
    button.id = `shop-tab-${id}`;
    button.textContent = label;
    button.setAttribute("aria-controls", panel.id);
    button.onclick = () => select(index);
    button.onkeydown = (event) => {
      const count = categories.length;
      const targets: Record<string, number> = {
        ArrowLeft: (index + count - 1) % count,
        ArrowRight: (index + 1) % count,
        Home: 0,
        End: count - 1,
      };
      const next = targets[event.key];
      if (next === undefined) return;
      event.preventDefault();
      select(next);
      buttons[next].focus();
    };
    return button;
  });

  function select(index: number) {
    const selected = buttons[index];
    if (selected.ariaSelected === "true") return;
    buttons.forEach((button) => {
      button.ariaSelected = String(button === selected);
      button.tabIndex = button === selected ? 0 : -1;
    });
    panel.setAttribute("aria-labelledby", selected.id);
    panel.replaceChildren();
    refreshBalance();
    categories[index].mount(panel, shop, confirm, refreshBalance, target);
  }

  tablist.append(...buttons);
  select(0);
}
