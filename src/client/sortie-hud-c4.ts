import { getMenuReducedMotion } from "./menu-effects";

const reducedMotionMedia =
  typeof matchMedia === "function"
    ? matchMedia("(prefers-reduced-motion: reduce)")
    : undefined;

function copyWeaponCard(target: HTMLElement, source: HTMLElement) {
  target.className = source.className;
  target.dataset.weaponSlot = source.dataset.weaponSlot;
  for (const [index, next] of Array.from(source.children).entries()) {
    const current = target.children.item(index);
    if (!current) target.append(next.cloneNode(true));
    else if (
      current.tagName !== next.tagName ||
      current.className !== next.className
    )
      current.replaceWith(next.cloneNode(true));
    else if (current.innerHTML !== next.innerHTML)
      current.innerHTML = next.innerHTML;
  }
  while (target.children.length > source.children.length)
    target.lastElementChild?.remove();
}

function updateWeaponFace(oldFace: HTMLElement, newFace: HTMLElement) {
  const previousSlot = oldFace.dataset.weaponSlot;
  const previousAmmo = oldFace.dataset.ammo;
  const previousCount = oldFace.dataset.weaponCount;
  const switched =
    previousSlot !== undefined && previousSlot !== newFace.dataset.weaponSlot;
  const oldFront = oldFace.querySelector<HTMLElement>(
    ':scope > .weapon-card[data-position="front"]',
  );
  const oldBack = oldFace.querySelector<HTMLElement>(
    ':scope > .weapon-card[data-position="back"]',
  );
  const newFront = newFace.querySelector<HTMLElement>(
    ':scope > .weapon-card[data-position="front"]',
  );
  const newBack = newFace.querySelector<HTMLElement>(
    ':scope > .weapon-card[data-position="back"]',
  );
  oldFace.className = newFace.className;
  oldFace.dataset.ammo = newFace.dataset.ammo;
  oldFace.dataset.weaponSlot = newFace.dataset.weaponSlot;
  oldFace.dataset.weaponCount = newFace.dataset.weaponCount;
  if (!oldFront || !oldBack || !newFront || !newBack) {
    oldFace.innerHTML = newFace.innerHTML;
    return;
  }

  const oldBackAmmo = oldFace.querySelector<HTMLElement>(
    ":scope > .weapon-back-ammo",
  );
  const newBackAmmo = newFace.querySelector<HTMLElement>(
    ":scope > .weapon-back-ammo",
  );
  if (
    oldBackAmmo &&
    newBackAmmo &&
    oldBackAmmo.textContent !== newBackAmmo.textContent
  )
    oldBackAmmo.textContent = newBackAmmo.textContent;

  if (switched) {
    // The mounted rear card carries the new weapon to the front; the old front
    // retreats without replacing the two moving elements during the transition.
    if (oldFront.dataset.weaponSlot === newBack.dataset.weaponSlot)
      copyWeaponCard(oldFront, newBack);
    else oldFront.querySelector(".hud-sockets")?.remove();
    copyWeaponCard(oldBack, newFront);
    oldFront.dataset.position = "back";
    oldFront.setAttribute("aria-hidden", "true");
    oldBack.dataset.position = "front";
    oldBack.removeAttribute("aria-hidden");
  } else {
    copyWeaponCard(oldFront, newFront);
    if (
      previousCount !== newFace.dataset.weaponCount ||
      oldBack.dataset.weaponSlot === newBack.dataset.weaponSlot
    )
      copyWeaponCard(oldBack, newBack);
  }
  if (
    !switched &&
    previousAmmo !== undefined &&
    previousAmmo !== newFace.dataset.ammo &&
    !newFace.classList.contains("reloading")
  )
    oldFace
      .querySelector('.weapon-card[data-position="front"] .ammo-line b')
      ?.classList.add("ammo-tick");
}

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
    .querySelector('.weapon-hud > .weapon-card[data-position="front"]')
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
    if (name === "weapon-hud") {
      updateWeaponFace(oldFace, newFace);
      continue;
    }
    oldFace.className = newFace.className;
    if (oldFace.innerHTML !== newFace.innerHTML)
      oldFace.innerHTML = newFace.innerHTML;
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
  if (getMenuReducedMotion() || reducedMotionMedia?.matches === true)
    return false;
  document.body.classList.add("hud-settling");
  settleTimer = setTimeout(() => {
    document.body.classList.remove("hud-settling");
    settleTimer = undefined;
  }, 1700);
  return true;
}
