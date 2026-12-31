import { SUPPLY_RULES } from "../shared/supply-policy";
import { SUPPLY_GRANTS } from "../shared/supply-grants";
import {
  dismantle,
  loadProgress,
  persistProgress,
  type ProgressSave,
} from "./progression-save";
import {
  legacySupplyReceiptKey,
  supplyReceiptKey,
  validSupplyReceipt,
  type SupplyReceipt,
  type SupplySnapshot,
} from "../shared/supply-contract";
import { createSupplyService, type SupplyError } from "./supply-service";
import { createCloudSave } from "./cloud-save";
import { applySupplyReceipt } from "./supply-rewards";
import { getMenuReducedMotion } from "./menu-effects";
import { resourceFrame, shortageNote } from "./resource-frame";
import {
  loadSupplyReveal,
  supplyResults,
  type Reveal,
} from "./supply-presentation";
import "./supply-menu.css";
import { trackOnce } from "./analytics";
import { mountTriage } from "./weapon-triage-ui";
import { setResultWeaponLock } from "./result-weapon-lock";
import { openSupplyResult, shareSupplyResults } from "./supply-result-actions";
import { shouldAdvanceAfterFirstSupply } from "./first-supply-route";

// ロビー表示を理由に口座初期化や日次受取を実行しない。
let confirmedTickets: number | undefined;
export const lastTicketCount = () => confirmedTickets;

/** 基地の新補給。保存成功済みの結果だけを表示レイヤーへ渡す。 */
export function mountSupplyMenu(
  host: HTMLElement,
  getSave: () => ProgressSave,
  saved: (save: ProgressSave) => void,
  chooseStarter: () => void,
  getVolume: () => number = () => 1,
  options: {
    firstTime?: boolean;
    /** 補給券を確認できた後の演出素材の先読み。口座への照会はしない。 */
    prefetch?: () => void;
    onDraw?: () => void;
    onFirstTenAcknowledged?: () => void;
    /** 補給は任意。どの状態でも押せる「出撃準備へ」の行き先。 */
    onContinue?: () => void;
  } = {},
) {
  let releaseTriage = () => {};
  let closed = false;
  // 通信・保存・接続先は既定のまま、画面が残っているかだけを渡す。
  const service = createSupplyService(
    undefined,
    undefined,
    undefined,
    () => !closed,
  );
  let snapshot: SupplySnapshot | null = null;
  let busy = false,
    needsCloud = false,
    reveal: Reveal | null = null;
  host.innerHTML = `<div data-supply-triage></div><div class="supply-menu">
    <section>
      <div class="supply-route">
        <p><strong>補給は任意です。</strong>${options.onContinue ? '<span class="supply-skip-cloud">クラウド保存なしで出撃準備へ。</span>' : ""}
          <span${options.firstTime ? " data-supply-ftue-note" : ""}>開くだけでは抽選品を受け取りません。</span></p>
        ${options.onContinue ? '<button type="button" data-supply-continue>出撃準備へ</button>' : ""}
      </div>
      <p class="supply-wallet">${resourceFrame("tickets", 0).replace('class="resource-amount"', 'class="resource-amount supply-count" data-supply-count')}<span class="supply-short" data-supply-short role="status"></span>
        <button type="button" data-supply-starter hidden>先にバディを1体選ぶ</button>
      </p>
      <div class="supply-actions"><button type="button" data-supply-draw="1" disabled>1回 · 1枚</button><button type="button" data-supply-draw="10"${options.firstTime ? ' class="primary"' : ""} disabled>10連 · 10枚</button><button type="button" data-supply-recover hidden>前回の補給を再開</button><button type="button" data-supply-cloud hidden>クラウド保存を作成</button><button type="button" data-supply-refresh>再確認</button></div>
      <p class="supply-guarantee">10連は最後の1個がSR以上確定</p>
      <p data-supply-credit role="status" hidden></p>
      <p class="supply-feedback" data-supply-feedback role="status" aria-live="polite"></p>
      <small>無料の補給券です。初回${SUPPLY_RULES.initialTickets}枚（クラウド保存1つに1回）。以後は初回クリア${SUPPLY_GRANTS.firstClear}枚・星②③各${SUPPLY_GRANTS.star}枚・最高到達各${SUPPLY_GRANTS.frontStage}枚・週${SUPPLY_GRANTS.weeklyClearCap}回までのクリア各${SUPPLY_GRANTS.weeklyClear}枚・その日の最初のクリア${SUPPLY_GRANTS.dailyFirstClear}枚・週間ミッションで入手。日次配布はありません。バディ招集券とは別です。</small>
      <small>補給券はクラウド保存（引き継ぎコード）に紐づき、初回10枚はクラウド保存1つにつき1回です。通信できるときに利用できます。クラウド保存を削除すると補給券も引き継げません。</small>
    </section>
    <section><h2>排出内容・確率</h2><table class="supply-rates"><thead><tr><th>通常1枠</th><th>確率</th></tr></thead><tbody>
      ${Object.entries(SUPPLY_RULES.weights)
        .map(
          ([key, weight]) =>
            `<tr><td>${key === "buddy" ? "バディ" : key === "shard" ? `武装片${SUPPLY_RULES.shardAmount}個` : `${key}武器`}</td><td>${Number((weight * 100).toFixed(1))}%</td></tr>`,
        )
        .join("")}
      </tbody></table><small>10連は最後の1個がSR以上確定。通常抽選で対象が0個なら最後の1枠が${Object.entries(
        SUPPLY_RULES.guaranteeWeights,
      )
        .map(
          ([key, weight]) =>
            `${key === "buddy" ? "バディ" : key}${weight * 100}%`,
        )
        .join(
          "／",
        )}になります。SR以上の1個を最後に配置します。武器はLv1でLRは対象外。同じ区分内は均等です。</small>
      <small>所持済みバディは突破素材${SUPPLY_RULES.duplicateBuddyFragments}個になります。確定演出やタップ・長押し・スキップで抽選結果は変わりません。</small>
    </section></div>`;
  const $ = <T extends HTMLElement>(selector: string) =>
    host.querySelector<T>(selector)!;
  $("[data-supply-count]").textContent = "確認中…";
  const feedback = (message: string) => {
    if (!closed) $("[data-supply-feedback]").textContent = message;
  };
  const update = () => {
    if (closed) return;
    let pending;
    try {
      pending = service.pendingRequest();
    } catch (error) {
      host
        .querySelectorAll<HTMLButtonElement>(
          "[data-supply-draw],[data-supply-recover]",
        )
        .forEach((b) => (b.disabled = true));
      feedback((error as Error).message);
      return;
    }
    const credit = $("[data-supply-credit]");
    if (snapshot?.credited?.past) {
      credit.hidden = false;
      credit.textContent = `過去の達成分 +${snapshot.credited.past}枚`;
    }
    const hasStarter = !!getSave().buddies?.starterChosen;
    confirmedTickets = snapshot?.tickets;
    $("[data-supply-count]").textContent = snapshot
      ? snapshot.tickets.toLocaleString("ja-JP")
      : needsCloud
        ? "未作成"
        : "確認中…";
    // 券が足りない理由は見える文字で示す（10連に必要な枚数まで）。
    $("[data-supply-short]").innerHTML =
      snapshot && snapshot.tickets < 10
        ? `10連まで${shortageNote("tickets", snapshot.tickets, 10)}`
        : "";
    host
      .querySelectorAll<HTMLButtonElement>("[data-supply-draw]")
      .forEach((button) => {
        button.disabled =
          busy ||
          !hasStarter ||
          !snapshot ||
          !!snapshot.pending ||
          snapshot.tickets < Number(button.dataset.supplyDraw) ||
          !!pending;
      });
    const recover = $<HTMLButtonElement>("[data-supply-recover]");
    recover.hidden = !snapshot?.pending && !pending;
    recover.disabled = busy;
    $<HTMLButtonElement>("[data-supply-refresh]").disabled = busy;
    const cloud = $<HTMLButtonElement>("[data-supply-cloud]");
    cloud.hidden = !needsCloud;
    cloud.disabled = busy;
    $("[data-supply-starter]").hidden = hasStarter;
  };
  const present = async (receipt: SupplyReceipt) => {
    if (closed) return;
    if (!validSupplyReceipt(receipt))
      throw Error("補給の確定結果を確認できません");
    // 別画面で更新された保存を読み直し、受領IDを持つ1回の保存へまとめる。
    const panel = host.querySelector<HTMLElement>("[data-supply-triage]")!;
    releaseTriage();
    panel.replaceChildren();
    // 待つ間に保存か口座が替わっていれば書かない。結果はサーバーに未受領のまま残る。
    service.assertOwner(receipt.requestId);
    const current = loadProgress("normal") ?? getSave();
    const next = applySupplyReceipt(current, receipt);
    if (next !== current) persistProgress(next);
    saved(next);
    const results = supplyResults(
      receipt.rewards,
      new Set(Object.keys(current.buddies?.owned ?? {})),
    );
    const module = await loadSupplyReveal();
    if (closed) return;
    let finished = false;
    const onClose = async () => {
      if (finished || reveal?.state().waiting !== "final") return;
      finished = true;
      try {
        // 受領確認を送ると、サーバーの未受領は消える。演出の間に進行が替わり、今の保存に
        // 受領の記録が無ければ送らない。
        const received = loadProgress("normal")?.receipts ?? [];
        if (
          !received.includes(supplyReceiptKey(receipt)) &&
          !received.includes(legacySupplyReceiptKey(receipt))
        ) {
          feedback(
            "端末の進行が替わったため、受領の確認を送りませんでした。補給を開き直して確認してください。",
          );
          busy = false;
          update();
          return;
        }
        const acknowledged = await service.acknowledge(receipt.requestId);
        // 受領は最後まで済ませる。離れた後に届いた応答では、画面も行き先も変えない。
        if (closed) return;
        snapshot = acknowledged;
        if (
          shouldAdvanceAfterFirstSupply(
            options.firstTime === true,
            receipt.count,
            true,
          )
        )
          options.onFirstTenAcknowledged?.();
        else {
          const weapons = receipt.rewards.flatMap((r) =>
            r.type === "weapon" ? [r.weapon] : [],
          );
          const latest = loadProgress("normal");
          if (weapons.length && latest)
            releaseTriage = mountTriage(
              panel,
              weapons,
              latest,
              {
                lock: (id, expected) => {
                  const updated = setResultWeaponLock(
                    localStorage,
                    id,
                    expected,
                  );
                  saved(updated);
                  return updated;
                },
                dismantle: (save, ids) => {
                  const updated = dismantle(save, ids);
                  persistProgress(updated);
                  saved(updated);
                  return updated;
                },
              },
              undefined,
              "今回の補給",
            );
        }
        feedback("補給を受領しました。");
      } catch (error) {
        feedback(
          `受領は保存済みです。再確認してください。${(error as Error).message}`,
        );
      }
      busy = false;
      update();
    };
    reveal?.destroy();
    reveal = module.createSupplyReveal(document.body, {
      label: "補給券",
      reduced: getMenuReducedMotion(),
      sound: getVolume() > 0,
      volume: getVolume(),
      assetBase: new URL(
        import.meta.env.BASE_URL + "supply-reveal/assets/",
        location.origin,
      ).href,
      finalActions: [
        { id: "share", label: "Xで共有" },
        { id: "close", label: "次へ", primary: true },
      ],
      onResult: (r: Parameters<typeof openSupplyResult>[0]) => {
        if (!closed) openSupplyResult(r, saved);
      },
      onShare: shareSupplyResults,
      onClose,
    }) as Reveal;
    await reveal!.ready;
    if (closed) {
      reveal!.destroy();
      return;
    }
    feedback("確定した補給を保存しました。");
    await reveal!.play(results);
  };
  const refresh = async () => {
    if (busy || closed) return;
    busy = true;
    feedback("補給券を確認しています…");
    update();
    try {
      snapshot = await service.status();
      if (closed) return;
      needsCloud = false;
      feedback(
        snapshot.pending
          ? "前回の確定した補給を再開できます。"
          : "補給券を確認しました。",
      );
    } catch (error) {
      needsCloud = (error as SupplyError).cloudRequired === true;
      feedback((error as Error).message);
    } finally {
      busy = false;
      update();
    }
  };
  const draw = async (count: 1 | 10) => {
    if (busy || closed) return;
    options.onDraw?.();
    busy = true;
    feedback("補給を要請しています…");
    update();
    try {
      snapshot = await service.draw(count);
      if (!snapshot.pending) throw Error("確定結果を再確認してください");
      if (count === 10) trackOnce("first_supply10", "ftue:first-supply10");
      await present(snapshot.pending);
    } catch (error) {
      busy = false;
      feedback((error as Error).message);
      update();
    }
  };
  const recover = async () => {
    if (busy || closed) return;
    busy = true;
    update();
    try {
      snapshot = await service.status();
      // 離れた画面からは、新しい抽選を送らない。次に開いた時に再開できる。
      if (closed) return;
      if (snapshot.pending) await present(snapshot.pending);
      else {
        const pending = service.pendingRequest();
        if (pending?.phase === "draw") {
          snapshot = await service.draw(pending.count);
          if (snapshot.pending) await present(snapshot.pending);
          else {
            // 続ける補給はもう無い。残っていた要求は片付いているため、次を引ける。
            busy = false;
            feedback(
              `受け取っていない補給はありません。前回の補給は、受取り済みか、行われていません。補給券は残り${snapshot.tickets}枚です。${
                snapshot.tickets < pending.count
                  ? "同じ回数を引くには足りません。"
                  : ""
              }`,
            );
            update();
          }
        } else {
          busy = false;
          feedback("受領状況を確認しました。");
          update();
        }
      }
    } catch (error) {
      busy = false;
      feedback((error as Error).message);
      update();
    }
  };
  host
    .querySelectorAll<HTMLButtonElement>("[data-supply-draw]")
    .forEach(
      (b) =>
        (b.onclick = () => void draw(Number(b.dataset.supplyDraw) as 1 | 10)),
    );
  $("[data-supply-recover]").onclick = () => void recover();
  $("[data-supply-refresh]").onclick = () => void refresh();
  $("[data-supply-cloud]").onclick = async () => {
    if (busy || closed) return;
    busy = true;
    feedback("クラウド保存を作成しています…");
    update();
    try {
      await createCloudSave();
      busy = false;
      await refresh();
    } catch (error) {
      busy = false;
      feedback((error as Error).message);
      update();
    }
  };
  $("[data-supply-starter]").onclick = chooseStarter;
  // 離れても受領IDは端末とサーバーに残り、次に開いた時に「前回の補給を再開」できる。
  if (options.onContinue)
    $("[data-supply-continue]").onclick = options.onContinue;
  // 先読みは最初の照会が済んでから。照会を二重に走らせない。
  void refresh().then(() => {
    if (!closed && snapshot) options.prefetch?.();
  });
  return {
    destroy() {
      closed = true;
      releaseTriage();
      reveal?.destroy();
    },
  };
}
