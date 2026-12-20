import { getMenuReducedMotion } from "./menu-effects";

const reducedMotionMedia =
  typeof matchMedia === "function"
    ? matchMedia("(prefers-reduced-motion: reduce)")
    : undefined;

// The HUD text changes throughout a run. Keep the three faces mounted so their
// opening motion is not restarted by the next HP, timer, or ammo update.
export function renderSortieHud(
  host: HTMLElement,
  markup: string,
  weaponExtra = "",
) {
  const next = document.createElement("div");
  next.innerHTML = markup;
  next
    .querySelector(".weapon-hud")
    ?.insertAdjacentHTML("beforeend", weaponExtra);
  const oldRail = host.querySelector<HTMLElement>(".hud-rail");
  const newRail = next.querySelector<HTMLElement>(".hud-rail");
  if (!oldRail || !newRail) {
    host.replaceChildren(...next.childNodes);
    return;
  }
  for (const name of ["vitals", "mission-hud", "weapon-hud"]) {
    const oldFace = oldRail.querySelector<HTMLElement>(`.${name}`);
    const newFace = newRail.querySelector<HTMLElement>(`.${name}`);
    if (!oldFace || !newFace) continue;
    const previousAmmo = oldFace.dataset.ammo;
    const switched =
      name === "weapon-hud" &&
      oldFace.dataset.weaponSlot !== undefined &&
      oldFace.dataset.weaponSlot !== newFace.dataset.weaponSlot;
    const reduced =
      name === "weapon-hud" &&
      (getMenuReducedMotion() || reducedMotionMedia?.matches === true);
    const keepSwap =
      name === "weapon-hud" &&
      oldFace.classList.contains("c4-weapon-swap") &&
      !switched &&
      !reduced;
    oldFace.className = newFace.className + (keepSwap ? " c4-weapon-swap" : "");
    if (newFace.dataset.ammo !== undefined)
      oldFace.dataset.ammo = newFace.dataset.ammo;
    if (name === "weapon-hud" && newFace.dataset.weaponSlot !== undefined)
      oldFace.dataset.weaponSlot = newFace.dataset.weaponSlot;
    if (oldFace.innerHTML !== newFace.innerHTML) {
      oldFace.innerHTML = newFace.innerHTML;
      if (
        name === "weapon-hud" &&
        previousAmmo !== undefined &&
        previousAmmo !== newFace.dataset.ammo &&
        !newFace.classList.contains("reloading")
      )
        oldFace.querySelector(".ammo-line b")?.classList.add("ammo-tick");
    }
    if (switched && !reduced) {
      // Flush the removed class so a second fast switch starts at the fold again.
      void oldFace.offsetWidth;
      oldFace.classList.add("c4-weapon-swap");
    }
  }
  for (const child of Array.from(host.childNodes))
    if (child !== oldRail) child.remove();
  oldRail.after(...Array.from(next.children).filter((el) => el !== newRail));
}

const enteredRuns = new Set<string>();
let settleTimer: ReturnType<typeof setTimeout> | undefined;

// Control faces materialize over stationary touch targets. Buddy keeps its
// own renderer and receives the same non-hinged entrance through CSS.
function prepareControlFaces() {
  for (const element of document.querySelectorAll<HTMLElement>(
    "#controls > :is(button:not(#buddy), #move), #pause",
  )) {
    if (element.querySelector(":scope > .c4-control-face")) continue;
    const face = document.createElement("div");
    face.className = "c4-control-face";
    face.append(...Array.from(element.childNodes));
    element.append(face);
  }
}

export function resetSortieHudSettle() {
  if (settleTimer) clearTimeout(settleTimer);
  settleTimer = undefined;
  document.body.classList.remove("hud-settling");
}

/** Once per run, when the battle actually becomes operable. Respawn and reconnect keep the face set. */
export function startSortieHudSettle(run: string) {
  prepareControlFaces();
  if (enteredRuns.has(run)) return false;
  enteredRuns.add(run);
  resetSortieHudSettle();
  document
    .querySelector("#hud .weapon-hud")
    ?.classList.remove("c4-weapon-swap");
  if (getMenuReducedMotion() || reducedMotionMedia?.matches === true)
    return false;
  document.body.classList.add("hud-settling");
  settleTimer = setTimeout(() => {
    document.body.classList.remove("hud-settling");
    settleTimer = undefined;
  }, 1700);
  return true;
}
