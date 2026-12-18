const layerShift = [-14, 6, 24] as const;

function viewportFor(target: EventTarget | null): HTMLElement | null {
  if (!(target instanceof Element)) return null;
  return (
    target
      .closest<HTMLElement>('.sc-card[data-size="L"]')
      ?.querySelector<HTMLElement>(".sc-parallax-viewport") ?? null
  );
}

export function setSurvivalCardTilt(viewport: HTMLElement, tilt: number) {
  const art = viewport.querySelector<HTMLElement>(".sc-parallax");
  if (!art || art.children.length !== 3) return;
  const s = Math.max(-1, Math.min(1, tilt));
  art.style.transform = `matrix(${1 - 0.06 * s * s},${-0.075 * s},${0.045 * s},1,0,0)`;
  layerShift.forEach((shift, index) => {
    (art.children[index] as HTMLElement).style.transform =
      `translateX(${(Math.round(s * shift) * 100) / 352}%)`;
  });
}

/** 3択の親に一度だけ付ける。既存のbuttonのクリック処理はそのまま使う。 */
export function installSurvivalCardParallax(root: HTMLElement) {
  const move = (event: PointerEvent) => {
    const viewport = viewportFor(event.target);
    if (!viewport) return;
    const rect = viewport.getBoundingClientRect();
    if (rect.width <= 0) return;
    setSurvivalCardTilt(
      viewport,
      (2 * (event.clientX - rect.left)) / rect.width - 1,
    );
  };
  root.addEventListener("pointerdown", move, { passive: true });
  root.addEventListener("pointermove", move, { passive: true });
  root.addEventListener("pointerout", (event) => {
    const viewport = viewportFor(event.target);
    if (!viewport) return;
    const card = viewport.closest<HTMLElement>(".sc-card");
    if (
      card &&
      !(
        event.relatedTarget instanceof Node &&
        card.contains(event.relatedTarget)
      )
    )
      setSurvivalCardTilt(viewport, 0);
  });
  root.addEventListener("pointercancel", (event) => {
    const viewport = viewportFor(event.target);
    if (viewport) setSurvivalCardTilt(viewport, 0);
  });
}
