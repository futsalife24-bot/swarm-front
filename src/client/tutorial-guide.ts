import {
  bindFieldTabKeys,
  fieldTabCrossfade,
  mountFieldTabs,
  selectFieldTab,
} from "./field-tabs";
const sections = [
  {
    label: "各ページ",
    entries: [
      [
        "出撃準備",
        "ステージ・難易度・装備を選んで出撃します。まずは現在挑戦できるステージから始めましょう。",
      ],
      [
        "協力プレイ",
        "部屋を作るか、招待から参加して仲間と出撃します。協力プレイには通信が必要です。現在は調整中・試遊対象外です。",
      ],
      [
        "基地",
        "武器の比較・整理、アクセサリの作成・装備・合成、兵士の育成、バディの編成、補給、ショップでの声の購入、生存カードの確認を行います。工房では武装片を使って武器を強化できます。",
      ],
      [
        "エネミーレポート",
        "敵の特徴と対処を確認できます。苦手な敵に出会ったら見直しましょう。",
      ],
      [
        "設定・操作",
        "操作方法や各種設定を確認・変更できます。自分に合う設定で遊びましょう。",
      ],
    ],
  },
  {
    label: "システム",
    entries: [
      [
        "武器と装備",
        "手に入れた武器の性能を比較し、出撃準備で装備を選びます。大切な武器はロックして保護できます。",
      ],
      [
        "戦利品と育成",
        "戦闘で得た報酬を確認し、基地で装備の整理や兵士の強化につなげましょう。",
      ],
      [
        "進行と保存",
        "戦利品はこの端末に保存されます。所持武器はソロと協力プレイで共通です。ソロは通信サーバーなしで遊べます。",
      ],
    ],
  },
  {
    label: "進め方",
    entries: [
      [
        "最初の一周",
        "進撃ST1 → バディを選ぶ → ST2 → ST3 → 工房で武器強化 → 生存（任意）の順に案内します。任意の準備は、ST1クリア後に装備と補給、ST2クリア後に兵士の育成を案内します。工房はST3クリア後に開きます。工房と生存は「あとで」を選べ、どれも行わずに次の作戦へ進めます。",
      ],
      [
        "1. 出撃を準備",
        "ロビーの「ソロ」から「進撃」を選び、ステージと装備を確認します。一周の案内中は「最初の一周・次へ」から直接進めます。",
      ],
      [
        "2. 戦場に挑戦",
        "出撃したら周囲の敵と状況を確認しながら戦います。敵への対処に迷ったら、タイトルのエネミーレポートが手がかりになります。",
      ],
      [
        "3. 報酬を確認",
        "戦闘が終わったら戦果を確認します。手に入れた武器を比べて、次の出撃に使う装備を選びましょう。ソロの進撃では、敗北・リタイア・中断した作戦の終了でコインと武装片は入りません。生存は別のルールで、生存時間に応じた報酬があります。",
      ],
      [
        "4. 基地で準備を整える",
        "ST1クリア後は「基地」から「バディ」や「補給」を開けます。補給が不要なら「出撃準備へ」を選べます。",
      ],
    ],
  },
];

export interface TutorialGuideActions {
  armoryTour?: () => void;
  /** 基礎訓練を受け直す。修了は解放・報酬に影響しない。 */
  training: () => void;
  /** 各画面の初回説明を再表示。一周の進行とは独立。 */
  replayGuides: () => void;
  /** 最初の一周の案内。本人が止める・再開する（既存のプレイヤーは再開した時だけ）。 */
  loop?: {
    active: boolean;
    toggle: () => void;
    resume?: () => void;
    paused?: boolean;
  };
}

/** Read-only title guide; opening it never initializes or changes progression. */
export function openTutorialGuide(
  openDialog: (title: string, content: string) => HTMLDialogElement,
  actions?: TutorialGuideActions,
) {
  const d = openDialog(
    "チュートリアル",
    (actions
      ? '<div class="tutorial-actions">' +
        '<button type="button" class="primary" id="tutorial-training">基礎訓練を受ける</button>' +
        (actions.armoryTour
          ? '<button type="button" id="tutorial-armory">武器強化の実画面案内</button>'
          : "") +
        (actions.loop
          ? `<button type="button" id="tutorial-loop">最初の一周の案内を${actions.loop.active ? "止める" : "表示"}</button>`
          : "") +
        (actions.loop?.resume
          ? `<button type="button" id="tutorial-menu-resume">吹き出し案内を${actions.loop.paused ? "再開" : "再表示"}</button>`
          : "") +
        '<button type="button" id="tutorial-replay">各画面の初回説明を再表示</button><small id="tutorial-replay-status" role="status"></small></div>'
      : "") +
      sections
        .map(
          (section, i) =>
            `<section id="tutorial-panel-${i}" role="tabpanel" aria-labelledby="tutorial-tab-${i}" tabindex="0" ${i ? "hidden" : ""}><div class="tutorial-entries">${section.entries.map(([title, body]) => `<section><h3>${title}</h3><p>${body}</p></section>`).join("")}</div></section>`,
        )
        .join(""),
  );
  d.classList.add("tutorial-guide");
  if (actions) {
    const armory = d.querySelector<HTMLButtonElement>("#tutorial-armory");
    if (armory)
      armory.onclick = () => {
        d.close();
        actions.armoryTour?.();
      };
    const loop = d.querySelector<HTMLButtonElement>("#tutorial-loop");
    const resume = d.querySelector<HTMLButtonElement>("#tutorial-menu-resume");
    if (resume)
      resume.onclick = () => {
        d.close();
        actions.loop?.resume?.();
      };
    if (loop)
      loop.onclick = () => {
        d.close();
        actions.loop?.toggle();
      };
    d.querySelector<HTMLButtonElement>("#tutorial-training")!.onclick = () => {
      d.close();
      actions.training();
    };
    d.querySelector<HTMLButtonElement>("#tutorial-replay")!.onclick = () => {
      actions.replayGuides();
      d.querySelector("#tutorial-replay-status")!.textContent =
        "各画面を初めて開いたときの案内を、もう一度表示します。";
    };
  }
  const body = d.querySelector<HTMLElement>(".menu-dialog-body")!;
  const tabs = document.createElement("div");
  tabs.className = "tutorial-tabs field-tabs";
  tabs.setAttribute("role", "tablist");
  tabs.setAttribute("aria-label", "チュートリアルの項目");
  tabs.innerHTML = sections
    .map(
      (s, i) =>
        `<button type="button" id="tutorial-tab-${i}" role="tab" aria-controls="tutorial-panel-${i}" aria-selected="${i === 0}" tabindex="${i ? -1 : 0}">${s.label}</button>`,
    )
    .join("");
  body.before(tabs);
  const buttons = [...tabs.querySelectorAll<HTMLButtonElement>("button")];
  const select = (index: number, animate = true) => {
    selectFieldTab(tabs, index);
    buttons.forEach((_, i) => {
      d.querySelector<HTMLElement>(`#tutorial-panel-${i}`)!.hidden =
        i !== index;
    });
    body.scrollTop = 0;
    // R7 G: tab indicator（selectFieldTab）＋中身のクロスフェードだけ。
    if (animate)
      fieldTabCrossfade(
        d.querySelector(`#tutorial-panel-${index} .tutorial-entries`),
      );
  };
  select(0, false);
  mountFieldTabs(tabs);
  bindFieldTabKeys(tabs);
  buttons.forEach((button, i) => {
    button.onclick = () => select(i);
  });
}
