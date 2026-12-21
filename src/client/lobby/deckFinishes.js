import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

export function canvas(width, height = width) {
  const c = document.createElement("canvas");
  c.width = width;
  c.height = height;
  return c.getContext("2d");
}

export function texture(g, anisotropy, color = true) {
  const map = new THREE.CanvasTexture(g.canvas);
  if (color) map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = anisotropy;
  return map;
}

function wash(g, stops, x = 0, y = g.canvas.height) {
  const tone = g.createLinearGradient(0, 0, x, y);
  for (const [at, color] of stops) tone.addColorStop(at, color);
  g.fillStyle = tone;
  g.fillRect(0, 0, g.canvas.width, g.canvas.height);
}

// 素材ごとの大きな明暗を先に描き、塗膜の微粒子・繊維・研磨痕を重ねる。
// 浅い起伏(R)と艶のむら(G)は同じ位置に焼き、フレームごとの生成はしない。
function finish(g, kind) {
  const { width: w, height: h } = g.canvas;
  const brushed = kind === "alloy";
  const cloth = kind === "cover";
  let seed = 5217;
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  for (let i = 0; i < (brushed ? 1800 : 220); i++) {
    g.fillStyle = i % 2 ? "#fffae51c" : "#13213324";
    const length = 1 + rand() ** 3 * (brushed ? h * 0.78 : cloth ? 4 : 45);
    g.fillRect(rand() * w, rand() * h, brushed ? 0.7 : length, brushed ? length : 0.8);
  }
  const relief = canvas(w, h);
  const color = g.getImageData(0, 0, w, h), packed = relief.createImageData(w, h);
  const a = color.data, b = packed.data;
  for (let i = 0; i < a.length; i += 4) {
    const x = (i / 4) % w, y = Math.floor(i / (w * 4));
    const grain = (rand() + rand() - 1) * (cloth ? 43 : 28);
    const nap = cloth ? (((x + (y >> 1)) % 4) - 1.5) * 5 : 0;
    const level = a[i + 1];
    for (let c = 0; c < 3; c++) a[i + c] += grain + nap;
    b[i] = 102 + level * 0.16 + (grain + nap) * 0.35;
    b[i + 1] = 244 - level * 0.38 + grain;
    b[i + 3] = 255;
  }
  g.putImageData(color, 0, 0);
  relief.putImageData(packed, 0, 0);
  const bumpMap = texture(relief, 1, false);
  return { map: texture(g, 1), bumpMap, roughnessMap: bumpMap,
    bumpScale: cloth ? 0.0018 : 0.00065 };
}

function surround(g, x, y, w, h, radius, width, color) {
  g.lineWidth = width;
  g.strokeStyle = color;
  g.beginPath();
  g.roundRect(x, y, w, h, radius);
  g.stroke();
}

// 上の512×336が座面、下は側面専用の帯。角を巻き込む玉縁と押し縫い。
function upholstery() {
  const g = canvas(512, 400);
  wash(g, [[0, "#786965"], [0.048, "#e7d4c2"], [0.24, "#f6ebdf"],
    [0.66, "#d2c5b9"], [0.8, "#f3e4d2"], [0.84, "#8b7c75"],
    [0.86, "#d6c4b6"], [0.9, "#9b8c84"], [0.985, "#655b58"], [1, "#403939"]]);
  g.save();
  g.beginPath();
  g.roundRect(18, 18, 476, 300, 26);
  g.clip();
  // 使い込んだ中央部は明暗が緩やか。角の張力は短い曲線で表す。
  for (let i = 0; i < 62; i++) {
    const x = (i * 239) % 512, y = (i * 107) % 336;
    const bloom = g.createRadialGradient(x, y, 0, x, y, 18 + (i * 17) % 71);
    bloom.addColorStop(0, i % 3 ? "#7a655a19" : "#fff9e83d");
    bloom.addColorStop(1, "#967c6400");
    g.fillStyle = bloom;
    g.fillRect(x - 90, y - 90, 180, 180);
  }
  for (const x of [0, 512]) for (const y of [0, 336]) {
    g.save();
    g.translate(x, y);
    g.scale(x ? -1 : 1, y ? -1 : 1);
    for (const [a, b] of [[31, 75], [48, 54], [82, 38]]) {
      const fold = g.createLinearGradient(19, 19, a, b);
      fold.addColorStop(0, "#54433b80");
      fold.addColorStop(1, "#715d4c00");
      g.strokeStyle = fold;
      g.lineWidth = 2.5;
      g.beginPath(); g.moveTo(20, 20); g.quadraticCurveTo(a * 0.7, b * 0.55, a, b); g.stroke();
    }
    g.restore();
  }
  g.restore();
  for (const [inset, line, color] of [[13, 10, "#79685c3d"], [15, 5, "#fff8ec"],
    [18, 4, "#514642"], [21, 2, "#ffead1"], [28, 3, "#816d5f"]]) {
    surround(g, inset, inset, 512 - inset * 2, 336 - inset * 2, 42 - inset, line, color);
  }
  g.setLineDash([5, 3]);
  surround(g, 28, 28, 456, 280, 14, 1.6, "#fffaf1");
  g.fillStyle = "#3f3837";
  g.fillRect(0, 352, 512, 4);
  g.fillStyle = "#f9ebd9";
  g.fillRect(0, 350, 512, 2);
  return g;
}

export function cushion(width, height, depth, radius = 0.022) {
  const pad = new RoundedBoxGeometry(width, height, depth, 2, radius);
  const uv = pad.attributes.uv;
  const top = pad.groups[2]; // BoxGeometry の +Y 面
  for (let i = 0; i < uv.count; i++) {
    const up = i >= top.start && i < top.start + top.count;
    uv.setY(i, up ? 0.16 + uv.getY(i) * 0.84 : 0.155 * uv.getY(i));
  }
  return pad;
}

// 操作卓とケースの銘板は広い面だけ。小口には無地の中央部分を使う。
export function fitting(w, h, d, labeled) {
  const box = new RoundedBoxGeometry(w, h, d, 1, Math.min(0.016, h * 0.24, w * 0.12, d * 0.12));
  if (labeled) {
    const face = box.groups[h > d ? 4 : 2];
    const uv = box.attributes.uv;
    for (let i = 0; i < uv.count; i++) {
      if (i < face.start || i >= face.start + face.count)
        uv.setXY(i, 0.08 + 0.84 * uv.getX(i), 0.39 + 0.22 * uv.getY(i));
    }
  }
  return box;
}

function alloy() {
  const g = canvas(256, 384);
  wash(g, [[0, "#718493"], [0.046, "#d0dbe2"], [0.12, "#8f9da9"], [0.28, "#f5e6ce"],
    [0.39, "#adc1cf"], [0.6, "#788aa0"], [0.79, "#c2d4da"], [0.91, "#f7f4e7"],
    [1, "#718493"]], 256, 0);
  return g;
}

function enamel(panel) {
  const g = canvas(512, 256);
  wash(g, [[0, "#8195a2"], [0.055, "#f0f2e9"], [0.18, "#c2d2d9"],
    [0.73, "#9faebf"], [0.95, "#798b9a"], [1, "#b2c8d6"]]);
  if (panel) {
    surround(g, 18, 14, 476, 228, 12, 8, "#c6d3d9");
    surround(g, 18, 13, 476, 228, 12, 5, "#344356");
    surround(g, 23, 19, 466, 218, 9, 2, "#ecf3ed");
    g.fillStyle = "#304158";
    g.fillRect(38, 189, 98, 31);
    g.fillStyle = "#fff5d9";
    g.fillRect(45, 196, 8, 17);
    g.fillRect(60, 196, 63, 4);
    g.fillRect(60, 205, 32, 4);
    g.fillStyle = "#ffb455";
    g.fillRect(401, 36, 66, 7);
  }
  return g;
}

// 一枚の円筒に全スパンを描く。積層端は濃く、中央は背景が透ける。
// 空と施設灯の広い映り込みは連続させ、継ぎ目だけ支柱の位置に合わせる。
function glazing(spans) {
  const g = canvas(2048, 128);
  wash(g, [[0, "#092037df"], [0.085, "#153749a6"], [0.102, "#bff9ffb5"],
    [0.117, "#41788985"], [0.25, "#5e96ac58"], [0.57, "#5096ae2e"],
    [0.81, "#39768e5c"], [0.908, "#7ce8eaac"], [0.925, "#245468ad"], [1, "#132b3bec"]]);
  g.save();
  g.transform(1, 0, -0.48, 1, 0, 0);
  for (const [x, width] of [[48, 105], [306, 62], [645, 135], [876, 54],
    [1037, 80], [1196, 115], [1515, 95], [1744, 46], [1910, 142]]) {
    const sheen = g.createLinearGradient(x, 0, x + width, 0);
    for (const [t, a] of [[0, 0], [0.15, 0.07], [0.17, 0.26], [0.25, 0.13], [1, 0]])
      sheen.addColorStop(t, "rgba(211,244,255," + a + ")");
    g.fillStyle = sheen;
    g.fillRect(x, 0, width, 128);
  }
  g.restore();
  for (let i = 0; i <= spans; i++) for (const side of [-1, 1]) {
    const x = i * 2048 / spans;
    g.fillStyle = "#102f42b8"; g.fillRect(x, 0, side * 9, 128);
    g.fillStyle = "#a2f4ffee"; g.fillRect(x + side * 9, 0, side * 1.3, 128);
  }
  return g;
}

export function lampMaps() {
  const strip = canvas(8, 64), lens = canvas(128);
  wash(strip, [[0, "#35454b"], [0.16, "#87aaa8"], [0.44, "#ffffff"],
    [0.64, "#f1feff"], [0.88, "#91bcbc"], [1, "#49525b"]]);
  const optic = lens.createRadialGradient(58, 57, 6, 64, 64, 64);
  for (const [at, color] of [[0, "#efffff"], [0.36, "#64dced"], [0.7, "#255a87"],
    [0.83, "#132436"], [0.9, "#9ee4fd"], [1, "#142f45"]]) optic.addColorStop(at, color);
  lens.fillStyle = optic;
  lens.fillRect(0, 0, 128, 128);
  lens.fillStyle = "#f1ffffde";
  lens.beginPath();
  lens.ellipse(45, 37, 15, 6, -0.54, 0, Math.PI * 2);
  lens.fill();
  return { strip: texture(strip, 1), lens: texture(lens, 1) };
}

// 傾斜面の奥は水平な天板に埋まる。露出部分だけに表示を収め、周囲は燻したガラス。
export function screenGlass(display) {
  const g = canvas(512, 320);
  wash(g, [[0, "#0b1c28"], [0.21, "#152c3c"], [0.37, "#081822"],
    [0.67, "#061523"], [0.86, "#213949"], [1, "#0b1420"]], 480, 110);
  surround(g, 8, 115, 496, 197, 8, 2, "#5d8190");
  g.drawImage(display, 152, 122, 208, 182);
  wash(g, [[0, "#b6e5ff00"], [0.29, "#b6e5ff00"], [0.296, "#def7ff30"],
    [0.42, "#b6e5ff00"], [0.83, "#b6e5ff00"], [1, "#ffe0ae2d"]], 465, 142);
  return g.canvas;
}

export function deckFinishes(envMap, spans) {
  const brushed = finish(alloy(), "alloy");
  brushed.map.wrapT = brushed.bumpMap.wrapT = THREE.RepeatWrapping;
  const paint = finish(enamel(false), "paint");
  const panel = finish(enamel(true), "paint");
  const fabric = finish(upholstery(), "cover");
  const make = (name, maps, color, metalness, roughness, intensity = 0.92) =>
    new THREE.MeshStandardMaterial({ name: "Deck/" + name, ...maps, color, metalness,
      roughness, envMap, envMapIntensity: intensity });
  const glassMap = texture(glazing(spans), 1);
  const glass = make("glass", { map: glassMap }, 0xb4e0ed, 0.28, 0.14, 1.12);
  Object.assign(glass, { transparent: true, side: THREE.DoubleSide, depthWrite: false,
    forceSinglePass: true, emissiveMap: glassMap });
  glass.emissive.setScalar(0.46);
  const dish = make("ceramic", paint, 0x91abc1, 0.28, 0.57);
  dish.side = THREE.DoubleSide;
  return {
    dark: make("graphite", paint, 0x49576a, 0.4, 0.79),
    housing: make("enamel", paint, 0x8097a9, 0.38, 0.65),
    strut: make("strut", brushed, 0x718a9d, 0.58, 0.62),
    steel: make("steel", brushed, 0xdce4ef, 0.72, 0.46, 1.25),
    panel: make("inlay", panel, 0x8a9eac, 0.32, 0.62),
    seat: make("saddle", fabric, 0xbc693b, 0, 0.91),
    chair: make("slate", fabric, 0x507785, 0, 0.94),
    dish, glass,
  };
}
