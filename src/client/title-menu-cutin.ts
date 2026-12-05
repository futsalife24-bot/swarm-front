import "./title-menu-cutin.css";

/**
 * タイトル→メニュー専用のカットイン（R7: タイトルからメニューへの遷移モーションをこれ1つに差し替える）。
 * グラデーション見本帳の形式（色の停止点・コード風ラベル・大きな名前）だけを借り、
 * 色と質感（ハッチング・SVG ノイズ）は CSS で自前に作る。canvas には触れない。
 */
export type TitleCutinEffect = "hatching" | "film grain";
export type TitleCutinRoute = {
  /** 遷移先メニュー名（帯の中央に大きく出す）。 */
  name: string;
  /** 仕様風の英字ラベル。 */
  code: string;
  /** 暗→明の5停止点（0/25/50/75/100%）。 */
  stops: readonly [string, string, string, string, string];
  /** 名前の文字色。 */
  ink: string;
  effect: TitleCutinEffect;
};

const route = (
  name: string,
  code: string,
  stops: TitleCutinRoute["stops"],
  ink: string,
  effect: TitleCutinEffect,
): TitleCutinRoute => ({ name, code, stops, ink, effect });

/** タイトルのボタン → 遷移先。出撃は橙系、基地（編成）は藍系。 */
const ROUTES: Readonly<Record<string, TitleCutinRoute>> = {
  solo: route(
    "ソロ出撃",
    "sortie-ember",
    ["#1c0d06", "#6e2a0e", "#d4601f", "#f5a052", "#ffe2b8"],
    "#fff6ea",
    "hatching",
  ),
  coop: route(
    "協力出撃",
    "sortie-flare",
    ["#200a0a", "#7a2216", "#e0502e", "#f79a6a", "#ffe0cc"],
    "#fff4ee",
    "hatching",
  ),
  "open-armory": route(
    "基地",
    "base-indigo",
    ["#0e1033", "#272f78", "#4b5cc0", "#93a0ea", "#dfe4ff"],
    "#f3f5ff",
    "hatching",
  ),
  "open-bestiary": route(
    "エネミーレポート",
    "report-haze",
    ["#15181d", "#3a4049", "#868c94", "#c8c4b8", "#ece7da"],
    "#0f1216",
    "film grain",
  ),
  "home-settings": route(
    "設定・操作",
    "settings-slate",
    ["#0a161b", "#1c3a44", "#3d6e7c", "#8bbcc6", "#dcf1f1"],
    "#f1fbfb",
    "film grain",
  ),
  "home-tutorial": route(
    "チュートリアル",
    "guide-violet",
    ["#140c22", "#3a2464", "#7050b0", "#b9a0e6", "#efe6ff"],
    "#fbf8ff",
    "hatching",
  ),
  "pt-daily-defense": route(
    "日替わり防衛",
    "defense-crimson",
    ["#1a080c", "#5a1220", "#a82638", "#e66e78", "#ffd6d0"],
    "#fff3f2",
    "hatching",
  ),
  "pt-buddy-care": route(
    "お世話",
    "buddy-moss",
    ["#0c160d", "#22422a", "#4c8a52", "#a4d29a", "#ecf7dc"],
    "#f5fcef",
    "film grain",
  ),
  "pt-weekly-missions": route(
    "週間ミッション",
    "weekly-gold",
    ["#1a1305", "#584010", "#a87e1c", "#e4c058", "#fff2c4"],
    "#1a1305",
    "hatching",
  ),
  "pt-supply-box": route(
    "支給ボックス",
    "supply-cyan",
    ["#05171b", "#0c424e", "#1d8898", "#6ccedb", "#dafbff"],
    "#f0feff",
    "film grain",
  ),
  changelog: route(
    "更新履歴",
    "log-sand",
    ["#17140f", "#40382b", "#8a7c62", "#cfc2a2", "#f3ecdb"],
    "#17140f",
    "film grain",
  ),
};
const ROUTE_IDS = Object.keys(ROUTES);
const FALLBACK = ROUTES["open-armory"]!;

/**
 * タイトル画面（共通ナビなし）のボタンだけが対象。そのほかの画面・ダイアログ内のボタンは undefined。
 * 名前が決まっていないボタンは遷移先の見出しで後から埋める（name が空）。
 */
export function titleCutinRoute(
  root: HTMLElement,
  button: HTMLButtonElement | null | undefined,
): TitleCutinRoute | undefined {
  if (
    !button ||
    document.body.dataset.screen !== "title" ||
    !root.contains(button) ||
    !button.closest(".home-command,.home-footer")
  )
    return undefined;
  return ROUTES[button.id] ?? { ...FALLBACK, name: "", code: "menu" };
}

const BEAT = { enter: 300, hold: 320, exit: 300 } as const;
export const TITLE_CUTIN_DURATION = BEAT.enter + BEAT.hold + BEAT.exit;

const luminance = (hex: string) => {
  const value = Number.parseInt(hex.slice(1), 16);
  const channel = (shift: number) => {
    const c = ((value >> shift) & 255) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(16) + 0.7152 * channel(8) + 0.0722 * channel(0);
};

const element = (tag: string, className: string, text?: string) => {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

/** 帯の中身（停止点の列・番号・効果名・大きな名前・コード風の注記）。 */
function drawBand(band: HTMLElement, route: TitleCutinRoute, name: string) {
  const id = ROUTE_IDS.findIndex((key) => ROUTES[key] === route);
  const index = id < 0 ? ROUTE_IDS.length : id + 1;
  band.dataset.effect = route.effect === "hatching" ? "hatching" : "grain";
  route.stops.forEach((stop, i) =>
    band.style.setProperty(`--cutin-${i}`, stop),
  );
  band.style.setProperty("--cutin-ink", route.ink);

  const face = element("div", "title-cutin-face");
  const swatches = element("div", "title-cutin-stops");
  route.stops.forEach((stop, i) => {
    const cell = element("div", "title-cutin-stop");
    cell.style.background = stop;
    cell.style.color = luminance(stop) > 0.35 ? "#14161a" : "#f4f1ea";
    cell.append(
      element("span", "", `${i * 25}%`),
      element("span", "", stop.toUpperCase()),
    );
    swatches.append(cell);
  });
  const head = element("div", "title-cutin-head");
  const count = element("span", "title-cutin-count");
  count.append(
    element("b", "", String(index).padStart(2, "0")),
    document.createTextNode(`/${String(ROUTE_IDS.length).padStart(2, "0")}`),
  );
  head.append(count, element("span", "title-cutin-tag", route.effect));
  const title = element("div", "title-cutin-name", name);
  title.style.setProperty(
    "--cutin-name-size",
    `${Math.max(0.55, Math.min(1, 5 / Math.max(1, [...name].length)))}`,
  );
  const spec = element("dl", "title-cutin-spec");
  const rows: [string, string][] =
    route.effect === "hatching"
      ? [
          ["effect", "hatching"],
          ["period", "12 px"],
        ]
      : [
          ["effect", "film grain"],
          ["amount", "6% lightness"],
        ];
  spec.append(element("dt", "title-cutin-var", `--cutin-${route.code}`));
  for (const [key, value] of rows) {
    spec.append(element("dt", "", key), element("dd", "", value));
  }
  face.append(swatches, head, title, spec);
  band.append(face);
}

/**
 * 滑り込み約300ms → 中央ホールド320ms（この間に凍結したタイトルを外し、裏の遷移先を見せる準備）
 * → 同じ方向へ通過して退出約300ms。返す Animation は呼び出し側が取り消す。
 */
export function playTitleMenuCutin(
  layer: HTMLElement,
  freeze: HTMLElement,
  route: TitleCutinRoute,
  name: string,
): Animation[] {
  layer.classList.add("title-cutin");
  freeze.classList.add("title-cutin-freeze");
  const band = element("div", "title-cutin-band");
  const edge = element("div", "title-cutin-edge");
  layer.append(freeze, edge, band);
  drawBand(band, route, name || route.name);
  const total = TITLE_CUTIN_DURATION;
  const inAt = BEAT.enter / total;
  const outAt = (BEAT.enter + BEAT.hold) / total;
  // R7-5 の出入り曲線を区間ごとに使い分ける（入りは減速、出は加速）。
  const slide = (from: string, to: string) => [
    { offset: 0, transform: from, easing: "cubic-bezier(.2,.75,.25,1)" },
    { offset: inAt, transform: "translateX(0) skewX(-14deg)" },
    {
      offset: outAt,
      transform: "translateX(0) skewX(-14deg)",
      easing: "cubic-bezier(.65,0,.85,.35)",
    },
    { offset: 1, transform: to },
  ];
  const options: KeyframeAnimationOptions = {
    duration: total,
    fill: "forwards",
  };
  const bandMotion = band.animate(
    slide(
      "translateX(-170vw) skewX(-14deg)",
      "translateX(170vw) skewX(-14deg)",
    ),
    options,
  );
  // 先行する細い光の帯で進行方向を読ませる。
  const edgeMotion = edge.animate(
    slide(
      "translateX(-150vw) skewX(-14deg)",
      "translateX(190vw) skewX(-14deg)",
    ),
    options,
  );
  // 文字だけ少し遅れて止まり、抜ける時は先に流れる（帯の中の奥行き）。
  const face = band.querySelector<HTMLElement>(".title-cutin-face")!;
  const faceMotion = face.animate(
    [
      {
        offset: 0,
        transform: "translateX(-14vw) skewX(14deg)",
        easing: "cubic-bezier(.2,.75,.25,1)",
      },
      { offset: inAt, transform: "translateX(0) skewX(14deg)" },
      { offset: outAt, transform: "translateX(2vw) skewX(14deg)" },
      { offset: 1, transform: "translateX(18vw) skewX(14deg)" },
    ],
    options,
  );
  // 帯が画面を覆い切ったホールド開始時点で、凍結したタイトルを外す。
  const freezeMotion = freeze.animate(
    [
      { offset: 0, opacity: 1 },
      { offset: inAt, opacity: 1, easing: "steps(1, end)" },
      { offset: Math.min(1, inAt + 0.001), opacity: 0 },
      { offset: 1, opacity: 0 },
    ],
    options,
  );
  return [bandMotion, edgeMotion, faceMotion, freezeMotion];
}
