export function animateShutterStrip(strip: HTMLElement, index: number) {
  const duration = 310;
  const direction = index % 2 ? 1 : -1;
  // 帯ごとに最初の振れ幅と跳ね返る時点を変える。
  const [peak, recoilAt] = [
    [54, 48],
    [48, 44],
    [56, 34],
    [43, 41],
    [51, 36],
    [46, 46],
  ][index] ?? [54, 48];
  return strip.animate(
    [
      {
        offset: 0,
        transform: "translateX(0)",
        easing: "cubic-bezier(.65,0,.25,1)",
      },
      // 開始直後と最初の逆向きの揺れを大きくし、100msで収める。
      { offset: 0, translate: `${-direction * peak}px`, easing: "steps(1)" },
      {
        offset: recoilAt / duration,
        translate: `${direction * Math.round(peak * 0.85)}px`,
        easing: "steps(1)",
      },
      {
        offset: 66 / duration,
        translate: `${-direction * Math.round(peak * 0.65)}px`,
        easing: "steps(1)",
      },
      {
        offset: 84 / duration,
        translate: `${direction * Math.round(peak * 0.25)}px`,
        easing: "steps(1)",
      },
      { offset: 100 / duration, translate: "none" },
      { offset: 1, transform: `translateX(${direction * 102}%)` },
    ],
    { duration, delay: 80 + index * 30, fill: "forwards" },
  );
}
