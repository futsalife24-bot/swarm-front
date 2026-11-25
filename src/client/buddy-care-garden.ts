import * as T from "three";

const width = 16;
const rear = -1.17;
const depth = 6;
const beds = [
  { x: -3.12, z: -0.56, width: 1.06 },
  { x: -0.45, z: -0.68, width: 0.85 },
  { x: 3.04, z: -0.74, width: 1.02 },
];
const bench = { x: 2.02, z: -0.27 };
const rocks = [
  { x: -3.3, z: 0.83, size: 0.28 },
  { x: -3.01, z: 0.93, size: 0.17 },
  { x: 2.96, z: 0.99, size: 0.26 },
  { x: 3.31, z: 1.03, size: 0.19 },
];

function texture(
  w: number,
  h: number,
  paint: (ctx: CanvasRenderingContext2D) => void,
) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw Error("広場の素材を作れません。");
  paint(ctx);
  const image = new T.CanvasTexture(canvas);
  image.colorSpace = T.SRGBColorSpace;
  return image;
}

function patch(
  ctx: CanvasRenderingContext2D,
  x: number,
  z: number,
  rx: number,
  rz: number,
  color: string,
) {
  ctx.save();
  ctx.translate(x, z);
  ctx.scale(rx, rz);
  const fade = ctx.createRadialGradient(0, 0, 0.22, 0, 0, 1);
  fade.addColorStop(0, color);
  fade.addColorStop(1, "transparent");
  ctx.fillStyle = fade;
  ctx.fillRect(-1, -1, 2, 2);
  ctx.restore();
}

function lawnTexture() {
  return texture(512, 256, (ctx) => {
    ctx.scale(512 / width, 256 / depth);
    ctx.translate(width / 2, -rear);
    const turf = ctx.createLinearGradient(0, rear, 0, rear + depth);
    turf.addColorStop(0, "#566a43");
    turf.addColorStop(0.44, "#6a804a");
    turf.addColorStop(1, "#4d6544");
    ctx.fillStyle = turf;
    ctx.fillRect(-width / 2, rear, width, depth);

    let seed = 17;
    const random = () => {
      seed = (1664525 * seed + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let i = 0; i < 150; i++) {
      patch(
        ctx,
        (random() - 0.5) * width,
        rear + random() * depth,
        0.16 + random() * 0.63,
        0.08 + random() * 0.37,
        i % 2 ? "#c1bd641f" : "#123b2e35",
      );
    }

    const trail = new Path2D();
    trail.moveTo(-1.62, rear - 0.22);
    trail.bezierCurveTo(-1.65, -0.82, -2.44, -0.79, -2.42, -0.24);
    trail.bezierCurveTo(-2.48, 0.58, -1.63, 1.27, -1.35, 1.9);
    trail.bezierCurveTo(-1.06, 2.55, -0.84, 3.2, -0.14, rear + depth);
    ctx.lineWidth = 0.84;
    ctx.strokeStyle = "#87724d";
    ctx.stroke(trail);
    ctx.lineWidth = 0.67;
    ctx.strokeStyle = "#b79b6d";
    ctx.stroke(trail);
    for (const { x, z, width } of beds) {
      patch(ctx, x + 0.08, z + 0.14, width * 0.72, 0.43, "#403e2f");
    }
    patch(ctx, bench.x, bench.z + 0.31, 0.93, 0.62, "#8f7953");
    patch(ctx, bench.x + 0.12, bench.z, 0.73, 0.33, "#273a2d99");
    for (const { x, z, size } of rocks) {
      patch(ctx, x + 0.08, z + 0.06, size * 1.5, size, "#303e2ea6");
    }

    const flecks = ["#233e3136", "#ede2a140", "#a2b96b70"];
    for (const color of flecks) {
      ctx.fillStyle = color;
      for (let i = 0; i < 950; i++) {
        const x = (random() - 0.5) * width;
        const z = rear + random() * depth;
        ctx.fillRect(x, z, 0.02 + random() * 0.045, 0.018 + random() * 0.026);
      }
    }
    ctx.strokeStyle = "#c3c18064";
    ctx.lineWidth = 0.012;
    ctx.beginPath();
    for (let i = 0; i < 460; i++) {
      const x = (random() - 0.5) * width;
      const z = rear + random() * depth;
      if (x > -3.05 && x < -0.82) continue;
      ctx.moveTo(x - 0.035, z - 0.018);
      ctx.lineTo(x, z + 0.011);
      ctx.lineTo(x + 0.022, z - 0.031);
    }
    ctx.stroke();
  });
}

export function gardenContactShadow() {
  return texture(64, 64, (ctx) => {
    const fade = ctx.createRadialGradient(32, 32, 6, 32, 32, 32);
    fade.addColorStop(0, "rgba(20, 30, 21, .79)");
    fade.addColorStop(0.55, "rgba(26, 35, 23, .44)");
    fade.addColorStop(1, "transparent");
    ctx.fillStyle = fade;
    ctx.fillRect(0, 0, 64, 64);
  });
}

export function makeBuddyGarden() {
  const garden = new T.Group();
  const lawn = new T.Mesh(
    new T.PlaneGeometry(width, depth),
    new T.MeshBasicMaterial({ map: lawnTexture() }),
  );
  lawn.rotation.x = -Math.PI / 2;
  lawn.position.z = rear + depth / 2;
  garden.add(lawn);

  const box = new T.BoxGeometry();
  const stone = new T.DodecahedronGeometry(1);
  const leaves = new T.IcosahedronGeometry(1, 1);
  const solid = (color: number) => new T.MeshLambertMaterial({ color });
  const metal = solid(0x354f48);
  const cap = solid(0x71816b);
  const curb = solid(0x7a7864);
  const clay = solid(0x795641);
  const wood = solid(0x9e7046);
  const distantWall = new T.MeshBasicMaterial({ color: 0x80968a });
  const distantRim = new T.MeshBasicMaterial({ color: 0xa4ae95 });

  type Dimensions = readonly [number, number, number];
  function place(
    shape: T.BufferGeometry,
    surface: T.Material,
    at: Dimensions,
    size: Dimensions,
    yaw = 0,
  ) {
    const object = new T.Mesh(shape, surface);
    object.position.set(...at);
    object.scale.set(...size);
    object.rotation.y = yaw;
    garden.add(object);
  }

  // 菜園の向こうに、基地側の壁と低い手すりを置く。
  for (const x of [-4.5, 0.1, 4.6]) {
    place(box, distantWall, [x, -0.26, -1.94], [4.05, 0.51, 0.34]);
    place(box, distantRim, [x, 0.01, -1.94], [4.12, 0.055, 0.39]);
  }
  for (const x of [-3.25, 2.68]) {
    place(box, distantWall, [x, 0.13, -2.04], [0.46, 0.52, 0.32]);
  }
  for (const [start, end] of [
    [-8, -2.13],
    [-1.1, 8],
  ]) {
    const span = end - start;
    const middle = (start + end) / 2;
    place(box, curb, [middle, 0.025, rear], [span, 0.085, 0.22]);
    for (const y of [0.19, 0.36]) {
      place(box, metal, [middle, y, rear], [span, 0.045, 0.045]);
    }
    const count = Math.ceil(span / 0.8);
    for (let i = 0; i <= count; i++) {
      const x = start + (span * i) / count;
      place(box, metal, [x, 0.225, rear], [0.07, 0.45, 0.08]);
      place(box, cap, [x, 0.455, rear], [0.09, 0.035, 0.1]);
    }
  }

  const foliage = [solid(0x587548), solid(0x78904d), solid(0x4b6b4d)];
  const flower = solid(0xd3b876);
  for (const { x, z, width } of beds) {
    place(box, clay, [x, 0.074, z], [width, 0.15, 0.34]);
    place(box, curb, [x, 0.158, z], [width + 0.05, 0.05, 0.39]);
    for (let i = 0; i < foliage.length; i++) {
      const offset = x + (i - 1) * width * 0.32;
      place(
        leaves,
        foliage[i],
        [offset, 0.255, z],
        [0.23, 0.19 + (i % 2) * 0.06, 0.17],
        x + i,
      );
      place(
        leaves,
        foliage[(i + 2) % foliage.length],
        [offset + 0.06, 0.235, z + 0.11],
        [0.15, 0.11, 0.12],
        i,
      );
      place(
        stone,
        flower,
        [offset - 0.04, 0.37, z + 0.11],
        [0.049, 0.043, 0.045],
      );
    }
  }

  const rockSurfaces = [solid(0x73786b), solid(0x959785)];
  rocks.forEach(({ x, z, size }, i) => {
    place(
      stone,
      rockSurfaces[i % 2],
      [x, size * 0.39, z],
      [size, size * 0.61, size * 0.78],
      i * 0.7,
    );
  });
  for (const [x, z, size] of [
    [1.63, 0.38, 0.19],
    [1.85, 0.69, 0.16],
    [2.18, 0.82, 0.13],
  ]) {
    place(stone, curb, [x, 0.015, z], [size, 0.045, 0.13], x);
  }

  const { x, z } = bench;
  for (const offset of [-0.46, 0.46]) {
    place(box, metal, [x + offset, 0.13, z], [0.075, 0.26, 0.32]);
    place(box, metal, [x + offset, 0.35, z - 0.15], [0.065, 0.36, 0.055]);
  }
  for (const offset of [-0.11, 0, 0.11]) {
    place(box, wood, [x, 0.27, z + offset], [1.08, 0.035, 0.1]);
  }
  for (const y of [0.39, 0.49]) {
    place(box, wood, [x, y, z - 0.12], [1.08, 0.086, 0.035]);
  }
  return garden;
}
