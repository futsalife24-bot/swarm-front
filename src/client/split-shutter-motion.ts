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
      // 左右に跳ねる横ずれを、帯が滑り始めてから120msで弱める。
      { offset: 0, translate: `${-direction * 28}px`, easing: "steps(1)" },
      {
        offset: 22 / duration,
        translate: `${direction * 20}px`,
        easing: "steps(1)",
      },
      {
        offset: 46 / duration,
        translate: `${-direction * 14}px`,
        easing: "steps(1)",
      },
      {
        offset: 68 / duration,
        translate: `${direction * 9}px`,
        easing: "steps(1)",
      },
      {
        offset: 94 / duration,
        translate: `${-direction * 5}px`,
        easing: "steps(1)",
      },
      { offset: 120 / duration, translate: "none" },
      { offset: 1, transform: `translateX(${direction * 102}%)` },
    ],
    { duration, delay: 80 + index * 30, fill: "forwards" },
  );
}
