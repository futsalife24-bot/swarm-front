import { getMenuReducedMotion } from "./menu-effects";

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
    oldFace.className = newFace.className;
    if (newFace.dataset.ammo !== undefined)
      oldFace.dataset.ammo = newFace.dataset.ammo;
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
  }
  for (const child of Array.from(host.childNodes))
    if (child !== oldRail) child.remove();
  oldRail.after(...Array.from(next.children).filter((el) => el !== newRail));
}

const enteredRuns = new Set<string>();
let settleTimer: ReturnType<typeof setTimeout> | undefined;

// Visual children turn like hinged pages; the untransformed hosts keep their
// original touch targets and pointer handlers throughout the entrance.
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
  if (
    getMenuReducedMotion() ||
    matchMedia("(prefers-reduced-motion: reduce)").matches
  )
    return false;
  document.body.classList.add("hud-settling");
  settleTimer = setTimeout(() => {
    document.body.classList.remove("hud-settling");
    settleTimer = undefined;
  }, 1700);
  return true;
}
