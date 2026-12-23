import {
  BUDDY_SKILL_PLACEMENT,
  pickBuddySkillPlacement,
  type BuddySkillLabelSide,
} from "./buddy-ui-placement";

export const CONTROL_IDS = [
  "move",
  "fire",
  "dodge",
  "jump",
  "reload",
  "swap",
  "revive",
  "pause",
  "scope",
  "scope2",
  "buddy",
] as const;
export type ControlId = (typeof CONTROL_IDS)[number];
export const LABELS: Record<ControlId, string> = {
  move: "移動",
  fire: "射撃",
  dodge: "回避",
  jump: "ジャンプ",
  reload: "装填",
  swap: "切替",
  revive: "蘇生",
  pause: "一時停止",
  scope: "スコープ",
  scope2: "スコープ2",
  buddy: "バディ",
};
export interface Placement {
  x: number;
  y: number;
  size: number;
  opacity?: number;
}
export interface Layout {
  version: 1;
  opacity: number;
  secondScope: boolean;
  buttons: Record<ControlId, Placement>;
}
export const LAYOUT_KEY = "swarm-front-controls-v1";
export const HUD_HEIGHT = 88;
export const defaultLayout = (): Layout => ({
  version: 1,
  opacity: 0.8,
  secondScope: false,
  buttons: {
    move: { x: 0.12, y: 0.73, size: 1 },
    fire: { x: 0.9, y: 0.55, size: 1 },
    dodge: { x: 0.77, y: 0.86, size: 1 },
    jump: { x: 0.64, y: 0.43, size: 1 },
    reload: { x: 0.77, y: 0.43, size: 1 },
    swap: { x: 0.92, y: 0.19, size: 1 },
    revive: { x: 0.64, y: 0.84, size: 1 },
    pause: { x: 0.5, y: 0.95, size: 0.7 },
    scope: { x: 0.77, y: 0.19, size: 1 },
    scope2: { x: 0.27, y: 0.35, size: 1 },
    buddy: { x: 0.92, y: 0.86, size: 1 },
  },
});
export function parseLayout(raw: string | null): Layout {
  if (raw === null) return defaultLayout();
  const v = JSON.parse(raw) as Layout;
  if (v?.buttons && !v.buttons.jump)
    v.buttons.jump = defaultLayout().buttons.jump;
  // `pause` arrived after the first layouts were saved. Fill it in rather than
  // rejecting an arrangement the player already tuned.
  if (v?.buttons && !v.buttons.pause)
    v.buttons.pause = defaultLayout().buttons.pause;
  if (v?.buttons && !v.buttons.scope)
    v.buttons.scope = defaultLayout().buttons.scope;
  if (v?.buttons && !v.buttons.scope2)
    v.buttons.scope2 = defaultLayout().buttons.scope2;
  if (v?.buttons && !v.buttons.buddy)
    v.buttons.buddy = defaultLayout().buttons.buddy;
  if (v && v.secondScope === undefined) v.secondScope = false;
  if (
    !v ||
    v.version !== 1 ||
    typeof v.secondScope !== "boolean" ||
    !Number.isFinite(v.opacity) ||
    v.opacity < 0.4 ||
    v.opacity > 1 ||
    !v.buttons ||
    !CONTROL_IDS.every((id) => {
      const b = v.buttons[id];
      return (
        b &&
        [b.x, b.y, b.size].every(Number.isFinite) &&
        b.x >= 0 &&
        b.x <= 1 &&
        b.y >= 0 &&
        b.y <= 1 &&
        b.size >= 0.7 &&
        b.size <= 1.4 &&
        (b.opacity === undefined ||
          (Number.isFinite(b.opacity) && b.opacity >= 0.4 && b.opacity <= 1))
      );
    })
  )
    throw Error(
      "配置データを読めません。標準配置で表示します。保存済みの武器は保持されます。",
    );
  return v;
}
export interface Insets {
  left: number;
  right: number;
  top: number;
  bottom: number;
}
export const NO_INSETS: Insets = { left: 0, right: 0, top: 0, bottom: 0 };
export function arena(width: number, height: number, insets = NO_INSETS) {
  return {
    left: insets.left + 8,
    top: insets.top + HUD_HEIGHT,
    width: Math.max(1, width - insets.left - insets.right - 16),
    height: Math.max(1, height - insets.top - insets.bottom - HUD_HEIGHT - 8),
  };
}
export function resolveLayout(
  layout: Layout,
  width: number,
  height: number,
  insets = NO_INSETS,
  includeBuddy = true,
) {
  const a = arena(width, height, insets),
    scale = Math.max(0.85, Math.min(1.15, width / 900, height / 400));
  const box = (
    id: ControlId,
    b: Placement,
  ): {
    id: ControlId;
    left: number;
    top: number;
    size: number;
    label?: BuddySkillLabelSide;
  } => {
    const base = id === "move" ? 112 : id === "fire" ? 84 : 56;
    const size = Math.min(
      a.height,
      a.width,
      Math.max(44, base * b.size * scale),
    );
    // Old saved defaults place scope/swap 2.3px into the weapon panel.
    // Lift only that exact old position; user-arranged positions stay untouched.
    let yRatio =
      b.y === 0.13 &&
      ((id === "scope" && b.x === 0.77) || (id === "swap" && b.x === 0.92))
        ? 0.19
        : b.y;
    // On very short screens the lifted scope would meet the default reload.
    // Move only that default reload enough to keep the same 4px control gap.
    const scope = layout.buttons.scope;
    if (
      id === "reload" &&
      b.x === 0.77 &&
      b.y === 0.43 &&
      b.size === 1 &&
      scope.x === 0.77 &&
      (scope.y === 0.13 || scope.y === 0.19) &&
      scope.size === 1
    )
      yRatio = Math.max(yRatio, 0.19 + (size + 4.25) / a.height);
    const x = Math.max(size / 2, Math.min(a.width - size / 2, b.x * a.width)),
      y = Math.max(size / 2, Math.min(a.height - size / 2, yRatio * a.height));
    return {
      id,
      left: a.left + x - size / 2,
      top: a.top + y - size / 2,
      size,
    };
  };
  const rects = CONTROL_IDS.filter(
    (id) =>
      (id !== "scope2" || layout.secondScope) &&
      (id !== "buddy" || includeBuddy),
  ).map((id) => box(id, layout.buttons[id]));
  const buddy = layout.buttons.buddy;
  if (
    includeBuddy &&
    buddy.x === BUDDY_SKILL_PLACEMENT.x &&
    buddy.y === BUDDY_SKILL_PLACEMENT.y &&
    buddy.size === BUDDY_SKILL_PLACEMENT.size
  ) {
    const { rect, placement } = pickBuddySkillPlacement(
      rects.filter((r) => r.id !== "buddy"),
      (p) => box("buddy", p),
    );
    rects[rects.findIndex((r) => r.id === "buddy")] = {
      ...rect,
      label: placement.label,
    };
  }
  return rects;
}
export function overlaps(rects: ReturnType<typeof resolveLayout>) {
  return rects.some((a, i) =>
    rects
      .slice(i + 1)
      .some(
        (b) =>
          a.left < b.left + b.size + 4 &&
          a.left + a.size + 4 > b.left &&
          a.top < b.top + b.size + 4 &&
          a.top + a.size + 4 > b.top,
      ),
  );
}
export function readInsets(): Insets {
  const style = getComputedStyle(document.documentElement),
    read = (key: string) =>
      parseFloat(style.getPropertyValue("--safe-" + key)) || 0;
  return {
    left: read("left"),
    right: read("right"),
    top: read("top"),
    bottom: read("bottom"),
  };
}
/** Reuse the existing control appearance in every game entry point. */
export function ensureScopeControls() {
  if (!document.getElementById("buddy")) {
    const controls = document.getElementById("controls");
    if (controls) {
      // The advance entry replaces this inert placeholder with its skill UI.
      const buddy = document.createElement("button");
      buddy.id = "buddy";
      buddy.type = "button";
      buddy.hidden = true;
      buddy.textContent = LABELS.buddy;
      buddy.setAttribute("aria-label", "バディ固有スキル");
      controls.append(buddy);
    }
  }
  if (!document.getElementById("jump")) {
    const dodge = document.getElementById("dodge");
    if (dodge) {
      const jump = dodge.cloneNode(false) as HTMLButtonElement;
      jump.id = "jump";
      jump.textContent = "ジャンプ";
      jump.setAttribute("aria-label", "ジャンプ（F）");
      dodge.after(jump);
    }
  }
  const primary = document.getElementById("scope");
  if (!primary || document.getElementById("scope2")) return;
  const secondary = primary.cloneNode(true) as HTMLButtonElement;
  secondary.id = "scope2";
  secondary.hidden = true;
  secondary.setAttribute("aria-label", "スコープ2");
  primary.after(secondary);
}
export function updateScopeButtons(
  layout: Layout,
  state: { visible: boolean; available: boolean; scoped: boolean },
) {
  ensureScopeControls();
  for (const id of ["scope", "scope2"] as const) {
    const button = document.getElementById(id) as HTMLButtonElement | null;
    if (!button) continue;
    button.hidden = !state.visible || (id === "scope2" && !layout.secondScope);
    button.disabled = !state.available;
    button.setAttribute("aria-pressed", String(state.scoped));
    button.setAttribute(
      "aria-label",
      (id === "scope2" ? "スコープ2" : "スコープ") +
        (state.scoped ? "を解除" : "を使用"),
    );
    const face = button.querySelector<HTMLElement>(":scope > .c4-control-face");
    if (face) face.textContent = state.scoped ? "解除" : "スコープ";
    else button.textContent = state.scoped ? "解除" : "スコープ";
  }
}
export function placeControls(layout: Layout) {
  ensureScopeControls();
  const viewport = typeof window === "undefined" ? undefined : window.visualViewport;
  const width = viewport?.width ?? innerWidth;
  const height = viewport?.height ?? innerHeight;
  const offsetLeft = viewport?.offsetLeft ?? 0;
  const offsetTop = viewport?.offsetTop ?? 0;
  const secondary = document.getElementById("scope2");
  if (secondary && !layout.secondScope) secondary.hidden = true;
  const includeBuddy =
    document.getElementById("buddy")?.dataset.buddyActive === "true";
  let rects = resolveLayout(
    layout,
    width,
    height,
    readInsets(),
    includeBuddy,
  );
  const fallback = overlaps(rects);
  if (fallback)
    rects = resolveLayout(
      { ...defaultLayout(), secondScope: layout.secondScope },
      width,
      height,
      readInsets(),
      includeBuddy,
    );
  for (const r of rects) {
    const el = document.getElementById(r.id)!;
    if (r.id === "buddy") el.dataset.label = r.label ?? "below";
    el.dataset.hudSide =
      r.left + r.size / 2 < width / 2 ? "left" : "right";
    Object.assign(el.style, {
      left: r.left + offsetLeft + "px",
      top: r.top + offsetTop + "px",
      right: "auto",
      bottom: "auto",
      width: r.size + "px",
      height: r.size + "px",
      opacity: String(layout.buttons[r.id].opacity ?? layout.opacity),
    });
  }
  return fallback;
}

/** Measure the rendered hit targets, including the visual viewport on iOS. */
export function controlsInsideViewport(layout: Layout) {
  placeControls(layout);
  const viewport = window.visualViewport;
  const left = viewport?.offsetLeft ?? 0;
  const top = viewport?.offsetTop ?? 0;
  const right = left + (viewport?.width ?? innerWidth);
  const bottom = top + (viewport?.height ?? innerHeight);
  for (const id of CONTROL_IDS) {
    const button = document.getElementById(id);
    if (!button || button.hidden) continue;
    const measured = button.getBoundingClientRect();
    const rect = measured.width && measured.height ? measured : {
      left: parseFloat(button.style.left), top: parseFloat(button.style.top),
      right: parseFloat(button.style.left) + parseFloat(button.style.width),
      bottom: parseFloat(button.style.top) + parseFloat(button.style.height),
    };
    // The styled element is also the pointer hit target.
    if (rect.left < left - 1 || rect.top < top - 1 ||
        rect.right > right + 1 || rect.bottom > bottom + 1) return false;
  }
  return true;
}
