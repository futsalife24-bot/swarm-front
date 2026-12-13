import "./title-menu-cutin.css";

/**
 * タイトル→メニュー専用のカットイン（R7: タイトルからメニューへの遷移モーションをこれ1つに差し替える）。
 * グラデーション見本帳の形式（色の停止点・コード風ラベル・大きな名前）だけを借り、
 * 色と質感（ハッチング・SVG ノイズ）は CSS で自前に作る。canvas には触れない。
 */
export type TitleCutinEffect = "hatching" | "film grain";
export type TitleCutinRoute = {
  /** 遷移先メニュー名（帯の左下に左揃えで大きく出す）。 */
  name: string;
  /** 名前の上に添えるコード風の英字表記。 */
  label: string;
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
  label: string,
  code: string,
  stops: TitleCutinRoute["stops"],
  ink: string,
  effect: TitleCutinEffect,
): TitleCutinRoute => ({ name, label, code, stops, ink, effect });

/** タイトルのボタン → 遷移先。出撃は橙系、基地（編成）は藍系。 */
const ROUTES: Readonly<Record<string, TitleCutinRoute>> = {
  solo: route(
    "ソロ出撃",
    "SOLO SORTIE",
    "sortie-ember",
    ["#1c0d06", "#6e2a0e", "#d4601f", "#f5a052", "#ffe2b8"],
    "#fff6ea",
    "hatching",
  ),
  coop: route(
    "協力出撃",
    "COOP SORTIE",
    "sortie-flare",
    ["#200a0a", "#7a2216", "#e0502e", "#f79a6a", "#ffe0cc"],
    "#fff4ee",
    "hatching",
  ),
  "open-armory": route(
    "基地",
    "ARMORY",
    "base-indigo",
    ["#0e1033", "#272f78", "#4b5cc0", "#93a0ea", "#dfe4ff"],
    "#f3f5ff",
    "hatching",
  ),
  "open-bestiary": route(
    "エネミーレポート",
    "BESTIARY",
    "report-haze",
    ["#15181d", "#3a4049", "#868c94", "#c8c4b8", "#ece7da"],
    "#0f1216",
    "film grain",
  ),
  "home-settings": route(
    "設定・操作",
    "SETTINGS",
    "settings-slate",
    ["#0a161b", "#1c3a44", "#3d6e7c", "#8bbcc6", "#dcf1f1"],
    "#f1fbfb",
    "film grain",
  ),
  "home-tutorial": route(
    "チュートリアル",
    "TUTORIAL",
    "guide-violet",
    ["#140c22", "#3a2464", "#7050b0", "#b9a0e6", "#efe6ff"],
    "#fbf8ff",
    "hatching",
  ),
  "pt-daily-defense": route(
    "日替わり防衛",
    "DAILY DEFENSE",
    "defense-crimson",
    ["#1a080c", "#5a1220", "#a82638", "#e66e78", "#ffd6d0"],
    "#fff3f2",
    "hatching",
  ),
  "pt-buddy-care": route(
    "お世話",
    "BUDDY CARE",
    "buddy-moss",
    ["#0c160d", "#22422a", "#4c8a52", "#a4d29a", "#ecf7dc"],
    "#f5fcef",
    "film grain",
  ),
  "pt-weekly-missions": route(
    "週間ミッション",
    "WEEKLY MISSIONS",
    "weekly-gold",
    ["#1a1305", "#584010", "#a87e1c", "#e4c058", "#fff2c4"],
    "#1a1305",
    "hatching",
  ),
  "pt-supply-box": route(
    "支給ボックス",
    "SUPPLY BOX",
    "supply-cyan",
    ["#05171b", "#0c424e", "#1d8898", "#6ccedb", "#dafbff"],
    "#f0feff",
    "film grain",
  ),
  changelog: route(
    "更新履歴",
    "CHANGELOG",
    "log-sand",
    ["#17140f", "#40382b", "#8a7c62", "#cfc2a2", "#f3ecdb"],
    "#17140f",
    "film grain",
  ),
};
const ROUTE_IDS = Object.keys(ROUTES);
const FALLBACK = ROUTES["open-armory"]!;
const lobbyNames: Record<string, string> = {
  "home-supply": "補給",
  "home-missions": "ミッション",
  "home-workshop": "工房",
};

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
  if (lobbyNames[button.id])
    return {
      ...FALLBACK,
      name: lobbyNames[button.id],
      label: "MENU",
      code: "menu",
    };
  return (
    ROUTES[button.id] ?? { ...FALLBACK, name: "", label: "MENU", code: "menu" }
  );
}

const BEAT = { enter: 300, hold: 320, exit: 300 } as const;
export const TITLE_CUTIN_DURATION = BEAT.enter + BEAT.hold + BEAT.exit;
/** 帯を先に描いてから滑り込みの時計を始めるまでの待ち（ビートの外）。 */
export const TITLE_CUTIN_PREROLL = 50;
const PREROLL = TITLE_CUTIN_PREROLL;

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

/**
 * 粒子（SVG feTurbulence ノイズ）の 180px タイル。CSS の `--cutin-grain` へ渡す。
 * ブレンドなしで重ねられるよう、明るい粒は白・暗い粒は黒にし、中間からの離れ具合を透明度にする。
 */
const GRAIN_SRC =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='180' height='180'%3E%3Cfilter id='n' color-interpolation-filters='sRGB'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.85' numOctaves='3' stitchTiles='stitch'/%3E%3CfeColorMatrix values='.33 .33 .33 0 0 .33 .33 .33 0 0 .33 .33 .33 0 0 .66 .66 .66 0 -.5'/%3E%3CfeComponentTransfer%3E%3CfeFuncR type='discrete' tableValues='0 1'/%3E%3CfeFuncG type='discrete' tableValues='0 1'/%3E%3CfeFuncB type='discrete' tableValues='0 1'/%3E%3CfeFuncA type='table' tableValues='1 0 1'/%3E%3C/feComponentTransfer%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E";
const setGrain = (layer: HTMLElement) =>
  layer.style.setProperty("--cutin-grain", `url("${GRAIN_SRC}")`);

/** 長い名前ほど小さくする（本番と事前描画で同じ大きさにする）。 */
const nameSize = (name: string) =>
  `${Math.max(0.55, Math.min(1, 5 / Math.max(1, [...name].length)))}`;

/**
 * 左下に左揃えで置く「英字ラベル＋大きな名前」。名前の文字数を CSS へ渡し、
 * 決まった幅（見本バーと右下の注記の間）に収まる大きさまで下げる（本番と事前描画で共通）。
 */
function titleBlock(label: string, name: string) {
  const block = element("div", "title-cutin-title");
  const title = element("div", "title-cutin-name", name);
  title.style.setProperty("--cutin-name-size", nameSize(name));
  title.style.setProperty(
    "--cutin-name-chars",
    String(Math.max(1, [...name].length)),
  );
  block.append(element("div", "title-cutin-label", label), title);
  return block;
}

/** 帯の中身（停止点の列・番号・効果名・英字ラベルと大きな名前・コード風の注記）。 */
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
  const title = titleBlock(route.label, name);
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

let warmed = false;
/**
 * 初回のカットインで滑り込みが飛ばないよう、待機中に帯を1回だけ描いて外す。
 * 粒子のデコード・等幅/見出しフォントの読み込み・全メニュー名の大きな文字面を、
 * 本番と同じ構成（帯と文字面はそれぞれ合成レイヤー）でほぼ透明（opacity .01）に描く。
 */
export function warmTitleMenuCutin() {
  if (warmed || typeof document === "undefined") return;
  warmed = true;
  const image = new Image();
  image.src = GRAIN_SRC;
  const names = ROUTE_IDS.map((key) => ROUTES[key]!.name).join("");
  const heading =
    getComputedStyle(document.documentElement)
      .getPropertyValue("--menu-heading")
      .trim() || '"Segoe UI"';
  const fonts = document.fonts;
  void Promise.allSettled([
    image.decode(),
    fonts?.load(`800 64px ${heading}, "Yu Gothic UI", sans-serif`, names),
    fonts?.load(
      '16px ui-monospace, "Cascadia Mono", Consolas, monospace',
      "0123456789%#/-ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz",
    ),
  ]).then(() => {
    if (document.hidden) {
      warmed = false;
      return;
    }
    const layer = element("div", "title-cutin-warm");
    layer.setAttribute("aria-hidden", "true");
    layer.inert = true;
    layer.setAttribute("popover", "manual");
    setGrain(layer);
    const edge = element("div", "title-cutin-edge");
    edge.style.transform = "translateX(0) skewX(-14deg)";
    layer.append(edge);
    // ハッチングと粒子の両方の帯を、ホールド位置で描く。
    for (const key of ["solo", "open-bestiary"]) {
      const route = ROUTES[key]!;
      const band = element("div", "title-cutin-band");
      layer.append(band);
      drawBand(band, route, route.name);
      band.style.transform = "translateX(0) skewX(-14deg)";
      const face = band.querySelector<HTMLElement>(".title-cutin-face")!;
      face.style.transform = "skewX(14deg)";
      // 遷移先ごとに字と大きさが違うので、ほかの名前も本番と同じ大きさで重ねて描く。
      if (key === "solo")
        for (const other of ROUTE_IDS) {
          const { label, name } = ROUTES[other]!;
          face.append(titleBlock(label, name));
        }
    }
    document.body.append(layer);
    try {
      layer.showPopover();
    } catch {
      /* Fixed stacking on older browsers. */
    }
    // 描画（ラスタライズ）が済むまで数フレーム残してから外す。
    requestAnimationFrame(() =>
      requestAnimationFrame(() => setTimeout(() => layer.remove(), 150)),
    );
  });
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
  /** 裏で開いた遷移先（画面型ダイアログ）。滑り込み中は凍結したタイトルの下で見えないので描かない。 */
  behind?: HTMLElement,
  /** 帯が画面を覆い切ったホールド開始（または取り消し・終了）で1回呼ぶ。 */
  onCovered?: () => void,
): Animation[] {
  layer.classList.add("title-cutin");
  setGrain(layer);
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
  // 帯が最初に描かれてから時計を始める: 最初の数フレームは帯を定位置にほぼ透明で置いて
  // ラスタライズを先に済ませ（凍結したタイトルの上なので見えない）、その後に滑り込みを始める。
  // 合成の変形だけで動かすので、ここで描いたタイルは滑り込み中もそのまま使われる。
  // ビート（滑り込み・ホールド・退出）の長さは変えない。
  band.style.transform = "translateX(0) skewX(-14deg)";
  band.style.opacity = "0.01";
  const options: KeyframeAnimationOptions = {
    duration: total,
    delay: PREROLL,
    fill: "forwards",
  };
  const bandMotion = band.animate(
    slide(
      "translateX(-170vw) skewX(-14deg)",
      "translateX(170vw) skewX(-14deg)",
    ).map((frame) => ({ ...frame, opacity: 1 })),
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
  face.style.transform = "skewX(14deg)";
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
  const motions = [bandMotion, edgeMotion, faceMotion, freezeMotion];
  // 最初のフレームの描画が先描きの時間より長くかかった場合（初回の描画コスト）は、
  // その分だけ滑り込みの開始を後ろへずらす。それまでのフレームは先描き（帯はほぼ透明）なので戻りは見えない。
  // 取り消し・一時停止されたものには触れない。
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      if (!motions.every((motion) => motion.playState === "running")) return;
      const late = Number(bandMotion.currentTime ?? 0) - PREROLL;
      if (late > 0)
        for (const motion of motions)
          motion.effect?.updateTiming({ delay: PREROLL + late });
    }),
  );
  // 遷移先ダイアログの初回描画（影・切り抜きなどの初回コスト）が滑り込みと重なると、帯の入りが飛ぶ。
  // 滑り込み中は凍結したタイトルが全面を覆っていて遷移先は見えないので、描く面積を 0 にしておき
  // （CSS の [data-title-cutin-behind]。フォーカスには影響しない）、ホールド開始で戻す。
  behind?.setAttribute("data-title-cutin-behind", "");
  if (behind || onCovered)
    untilHold(bandMotion, () => {
      behind?.removeAttribute("data-title-cutin-behind");
      onCovered?.();
    });
  return motions;
}

/** 先描き（delay）を除いた、滑り込みの開始からの経過時間。 */
const activeTime = (motion: Animation) =>
  Number(motion.currentTime ?? 0) -
  Number(motion.effect?.getTiming().delay ?? 0);

/** 帯が画面を覆い切るホールド開始で `done` を呼ぶ。取り消し・一時停止・終了のときもすぐ呼ぶ。 */
function untilHold(motion: Animation, done: () => void) {
  const watch = () => {
    if (motion.playState === "running" && activeTime(motion) < BEAT.enter) {
      requestAnimationFrame(watch);
      return;
    }
    done();
  };
  requestAnimationFrame(watch);
}
