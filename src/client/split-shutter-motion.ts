export function animateShutterStrip(strip: HTMLElement, index: number) {
  const duration = 310;
  const direction = index % 2 ? 1 : -1;
  return strip.animate(
    [
      {
        offset: 0,
        transform: "translateX(0)",
        easing: "cubic-bezier(.65,0,.25,1)",
      },
      // 同じ帯の中で、もとの移動に最初の33msだけ小さな横ずれを足す。
      { offset: 0, translate: `${-direction * 8}px`, easing: "steps(1)" },
      {
        offset: 16 / duration,
        translate: `${direction * 5}px`,
        easing: "steps(1)",
      },
      { offset: 33 / duration, translate: "none" },
      { offset: 1, transform: `translateX(${direction * 102}%)` },
    ],
    { duration, delay: 80 + index * 30, fill: "forwards" },
  );
}
