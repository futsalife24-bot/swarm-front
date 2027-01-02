import {
  bindFieldTabKeys,
  fieldTabCrossfade,
  mountFieldTabs,
  selectFieldTab,
} from "./field-tabs";
const sections = [
  {
    label: "メニューの見方",
    entries: [
      [
        "ひとりで出撃",
        "ロビーで「ソロ」→「進撃」を選びます。出撃準備で武器とステージを決めて「ソロ出撃」へ。",
      ],
      [
        "協力プレイ（調整中）",
        "部屋を作るか、招待で仲間と合流します。通信が必要です。現在は試遊の対象外です。",
      ],
      [
        "基地でできること",
        "兵士を育てたり、バディを編成したりできます。武器を強くしたいときは「工房」へ。",
      ],
      [
        "敵の対処法",
        "「エネミーレポート」で、苦手な敵の特徴と対処法を確認できます。",
      ],
      [
        "操作を見直す",
        "「設定・操作」で、操作方法を確認したり設定を変えたりできます。",
      ],
    ],
  },
  {
    label: "装備・育成",
    entries: [
      [
        "武器を選ぶ",
        "「出撃準備」で性能を比べて装備します。残したい武器はロックしておきましょう。",
      ],
      [
        "兵士を育てる",
        "戦果で報酬を確認したら、「基地」の育成で兵士の能力を伸ばせます。",
      ],
      [
        "戦利品の保存先",
        "戦利品はこの端末に保存されます。武器はソロと協力で共通。ソロは通信サーバーなしで遊べます。",
      ],
    ],
  },
  {
    label: "最初の進め方",
    entries: [
      [
        "1. 進撃ST1に出撃",
        "ロビーの「ソロ」→「進撃」から開始。案内中は「最初の一周・次へ」でも進めます。",
      ],
      [
        "2. ST1のあと：バディを選ぶ",
        "一緒に戦う1体を選びます。装備や補給は任意。補給しないなら「出撃準備へ」でST2へ。",
      ],
      [
        "3. ST2のあと：育成は任意",
        "「基地」で兵士を育てられます。育成を後回しにしてST3へ進んでも大丈夫です。",
      ],
      [
        "4. ST3のあと：工房が開く",
        "工房では武装片を使って武器を強化できます。「工房」と「生存」は「あとで」を選べます。",
      ],
      [
        "敗北したときの報酬",
        "ソロの進撃では、敗北・リタイア・中断した作戦の終了でコインと武装片は入りません。生存は別のルールで、生存時間に応じた報酬があります。",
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
        '<button type="button" class="primary" id="tutorial-training">操作を練習する</button>' +
        (actions.armoryTour
          ? '<button type="button" id="tutorial-armory">武器強化の手順を見る</button>'
          : "") +
        (actions.loop
          ? `<button type="button" id="tutorial-loop">一周ガイドを${actions.loop.active ? "止める" : "始める"}</button>`
          : "") +
        (actions.loop?.resume
          ? `<button type="button" id="tutorial-menu-resume">吹き出し案内を${actions.loop.paused ? "再開" : "もう一度表示"}</button>`
          : "") +
        '<button type="button" id="tutorial-replay">画面のヒントを再表示</button><small id="tutorial-replay-status" role="status">ヒントは次に各画面を開くと出ます。</small></div>'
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
        "再表示を設定しました。次に各画面を開くとヒントが出ます。";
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
