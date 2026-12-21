import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { canvas, texture, cushion, deckFinishes } from "./deckFinishes.js";

// デッキ内の座標はm。ベンチの正面は+Z。椅子と同じく座面の0.453m前が足元。
export const deck = {
  radius: 6.1,
  z: -0.9,
  railRadius: 5.86,
  railHeight: 1.04,
  bench: { x: 2.6, z: -4.46, spacing: 0.74 },
  console: { x: 4.1, z: -2.04 },
  camera: { x: -4.86, z: -0.85 },
  mast: { x: 4.88, z: -0.88 },
  cases: { x: 3.55, z: 1.12 },
};
const TAU = 2 * Math.PI;
const halfArc = 1.82;

// 空、日没の水平線、施設灯の大きな光源を近似。金属部品だけに反射させる。
function reflection() {
  const g = canvas(512, 256);
  const sky = g.createLinearGradient(0, 0, 0, 256);
  for (const [v, color] of [
    [0, "#151e2d"], [0.43, "#27374e"], [0.495, "#c9a48e"],
    [0.54, "#949ead"], [0.75, "#7185a2"], [1, "#303f5b"],
  ]) sky.addColorStop(v, color);
  g.fillStyle = sky;
  g.fillRect(0, 0, 512, 256);
  for (const [x, w, color] of [[32, 48, "#ffe2b0"], [188, 19, "#afdbef"], [358, 72, "#ffd2ac"]]) {
    g.fillStyle = color;
    g.fillRect(x, 128, w, 11);
  }
  const env = texture(g, 1);
  env.mapping = THREE.EquirectangularReflectionMapping;
  return env;
}

// 単位はm。赤に浅い段差、緑に粗さを格納し、同じ継ぎ目を色と光沢で共有する。
function floorMaps(anisotropy) {
  const size = 2048, r = deck.radius;
  const paint = canvas(size), relief = canvas(size / 2);
  let seed = 721;
  function rand() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  for (const g of [paint, relief]) {
    const s = g.canvas.width / (2 * r);
    g.setTransform(s, 0, 0, s, s * r, s * (r - deck.z));
    g.fillStyle = g === paint ? "#1c242d" : "rgb(65,242,0)";
    g.fillRect(-r, deck.z - r, r * 2, r * 2);
  }
  // 目地は長い一枚板の間だけ。丸孔やボルト列は作らない。
  for (let row = 0; row < 8; row++) {
    const z = -7.44 + row * 1.68;
    for (let x = -9.2 + (row % 2) * 1.55; x < r; x += 3.1) {
      const slab = new Path2D();
      slab.roundRect(x + 0.008, z + 0.008, 3.084, 1.664, 0.038);
      const light = 26 + rand() * 7;
      const tint = paint.createLinearGradient(x, z, x + 0.4, z + 1.68);
      tint.addColorStop(0, 'hsl(209, 31%, ' + (light + 4) + '%)');
      tint.addColorStop(1, 'hsl(214, 29%, ' + (light - 2) + '%)');
      paint.fillStyle = tint;
      paint.fill(slab);
      paint.strokeStyle = "#9da6ae";
      paint.lineWidth = 0.008;
      paint.stroke(slab);
      relief.fillStyle = 'rgb(131,' + (168 + rand() * 46) + ',0)';
      relief.fill(slab);
      relief.strokeStyle = "rgb(150,158,0)";
      relief.lineWidth = 0.017;
      relief.stroke(slab);
    }
  }
  // 分割された薄い塗装。人物の足元に発光板を置かない。
  function arc(radius, start, end, width, color) {
    for (const g of [paint, relief]) {
      g.beginPath();
      g.arc(0, -0.1, radius, start, end);
      g.lineWidth = width;
      g.strokeStyle = g === paint ? color : "rgb(138,222,0)";
      g.stroke();
    }
  }
  for (let i = 0; i < 4; i++) {
    const a = i * TAU / 4;
    arc(1.88, a + 0.13, a + 1.44, 0.044, "#bbc6c4");
    arc(1.97, a + 0.13, a + 0.4, 0.095, "#dca453");
  }
  for (const side of [-1, 1]) {
    paint.fillStyle = "#edae57";
    // 作業帯の四隅と、左右の端末手前にある面一の点検蓋。
    for (const end of [-1, 1]) {
      const x = side * 2.43, z = end * 1.72 - 0.56;
      paint.fillRect(x, z, -side * 0.34, -end * 0.052);
      paint.fillRect(x, z, -side * 0.052, -end * 0.72);
    }
    for (const g of [paint, relief]) {
      g.save();
      g.translate(side * 3.62, -0.84);
      g.rotate(side * 0.38);
      for (const [inset, color, height] of [
        [0, "#1d2731", "rgb(95,185,0)"],
        [0.018, "#92a0a9", "rgb(140,120,0)"],
        [0.042, "#384859", "rgb(128,172,0)"],
      ]) {
        g.beginPath();
        g.roundRect(-0.74 + inset, -0.315 + inset, 1.48 - 2 * inset, 0.63 - 2 * inset, 0.06);
        g.fillStyle = g === paint ? color : height;
        g.fill();
      }
      for (const edge of [-1, 1]) {
        g.fillStyle = g === paint ? "#bd9050" : "rgb(133,186,0)";
        g.fillRect(edge * 0.56 - 0.052, -0.2, 0.104, 0.4);
        g.fillStyle = g === paint ? "#243343" : "rgb(103,228,0)";
        g.fillRect(edge * 0.56 - 0.033, -0.11, 0.066, 0.22);
      }
      g.restore();
    }
  }
  // 施工時の研磨方向、擦れた塗膜、部分的な艶のむら。シードは再入場でも固定。
  for (let i = 0; i < 5200; i++) {
    const x = rand() * 12 - 6, z = rand() * 12 - 7;
    const w = 0.015 + rand() ** 3 * 0.52, h = 0.002 + rand() * 0.006;
    paint.fillStyle = i % 2 ? "rgba(219,226,229,.18)" : "rgba(32,43,56,.26)";
    paint.fillRect(x, z, w, h);
    relief.fillStyle = "rgb(126,106,0)";
    relief.fillRect(x, z, w, h);
  }
  for (const g of [paint, relief]) {
    const n = g.canvas.width, image = g.getImageData(0, 0, n, n), a = image.data;
    for (let i = 0; i < a.length; i += 4) {
      const noise = (rand() + rand() - 1) * (g === paint ? 19 : 26);
      if (g === paint) {
        a[i] += noise; a[i + 1] += noise; a[i + 2] += noise;
      } else {
        a[i] += noise * 0.18; a[i + 1] += noise;
      }
    }
    g.putImageData(image, 0, 0);
  }
  // 固定物の足元にだけ柔らかい接触影を焼き込む。
  function shade(x, z, w, d, angle = 0) {
    paint.save();
    paint.translate(x, z);
    paint.rotate(angle);
    paint.scale(w, d);
    const occlusion = paint.createRadialGradient(0, 0, 0.12, 0, 0, 1);
    occlusion.addColorStop(0, "rgba(5,12,22,.85)");
    occlusion.addColorStop(0.55, "rgba(6,14,24,.56)");
    occlusion.addColorStop(1, "rgba(8,17,32,0)");
    paint.fillStyle = occlusion;
    paint.fillRect(-1, -1, 2, 2);
    paint.restore();
  }
  shade(deck.bench.x, deck.bench.z, 1.08, 0.52);
  shade(deck.camera.x, deck.camera.z, 0.49, 0.42);
  shade(deck.mast.x, deck.mast.z, 0.76, 0.67);
  shade(-0.84, -0.27, 0.55, 0.4, -Math.PI / 4);
  for (const s of [-1, 1]) {
    shade(s * deck.console.x, deck.console.z, 1.42, 0.84, s * 0.38);
    shade(s * deck.cases.x, deck.cases.z, 0.94, 0.58, s * 0.42);
  }
  const surface = texture(relief, anisotropy, false);
  return { map: texture(paint, anisotropy), bumpMap: surface, roughnessMap: surface };
}

// デッキの金属・塗装・ガラスにだけ反射を足し、M1とヨスガの材質は変えない。
export function buildDeck(parent, anisotropy, glow) {
  const envMap = reflection();
  const count = 9;
  const finishes = deckFinishes(envMap, count);
  const { steel, dark, housing, seat, glass } = finishes;
  const amber = glow(0xffbc63);
  const cyan = glow(0x65e7d9);

  function add(name, geometry, mat, x, y, z, group = parent) {
    const obj = new THREE.Mesh(geometry, mat);
    obj.name = name;
    obj.position.set(x, y, z);
    group.add(obj);
    return obj;
  }
  function block(group, mat, w, h, d, x, y, z, bevel = 0.012) {
    return add("", new RoundedBoxGeometry(w, h, d, 1, bevel), mat, x, y, z, group);
  }
  function assembly(name, x, z) {
    const g = new THREE.Group();
    g.name = name;
    g.position.set(x, 0, z);
    parent.add(g);
    return g;
  }

  const r = deck.radius, z = deck.z;
  const surface = new THREE.MeshStandardMaterial({
    ...floorMaps(anisotropy), metalness: 0.48, roughness: 1,
    bumpScale: 0.016, envMap, envMapIntensity: 0.53,
  });
  const floor = add("DeckFloor", new THREE.CircleGeometry(r, 96), surface, 0, 0, z);
  floor.rotation.x = -Math.PI / 2;
  add("DeckShell", new THREE.CylinderGeometry(r, r + 0.12, 0.42, 96), dark, 0, -0.212, z);
  floor.receiveShadow = true;

  // 連続する丸い笠木。中心線の半径をガラス・支柱と合わせる。
  function pipe(radius, tube, sweep, mat, simple = false) {
    const torus = new THREE.TorusGeometry(radius, tube, simple ? 4 : 12, simple ? 48 : 96, sweep * 2);
    // 丸管は長手に研磨。円周方向へ平板の模様を引き延ばさない。
    if (mat === steel) {
      const uv = torus.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i), uv.getX(i) * 24);
    }
    torus.rotateZ(Math.PI / 2 - sweep);
    torus.rotateX(-Math.PI / 2);
    return torus;
  }
  function arc(name, radius, tube, y, mat, sweep = halfArc) {
    return add(name, pipe(radius, tube, sweep, mat), mat, 0, y, z);
  }
  arc("DeckEdge", r - 0.048, 0.046, -0.016, steel, Math.PI);
  arc("DeckEdgeLight", r + 0.045, 0.014, -0.13, cyan, Math.PI);
  const rr = deck.railRadius, top = deck.railHeight;
  arc("DeckRailCap", rr, 0.041, top - 0.041, steel);
  arc("DeckRailChannel", rr, 0.033, top - 0.105, dark);
  arc("DeckRailSill", rr, 0.073, 0.075, dark);
  arc("DeckRailGuide", rr - 0.043, 0.012, 0.15, cyan);
  // 床と面一の見切りは従来の塗装を維持。
  const trim = new THREE.MeshStandardMaterial({
    color: 0x263443, metalness: 0.52, roughness: 0.46, envMap, envMapIntensity: 0.72,
  });
  const curb = add("DeckCurb", new THREE.RingGeometry(rr - 0.18, rr + 0.14, 96), trim, 0, 0.002, z);
  curb.rotation.x = -Math.PI / 2;
  const pane = new THREE.CylinderGeometry(rr, rr, 0.84, 96, 1, true,
    Math.PI - halfArc, halfArc * 2);
  add("DeckRailGlass", pane, glass, 0, 0.52, z).renderOrder = 3;
  for (let i = 0; i <= count; i++) {
    const a = halfArc * (2 * i / count - 1);
    const post = assembly("DeckRailPost" + i, rr * Math.sin(a), z - rr * Math.cos(a));
    post.rotation.y = -a;
    block(post, dark, 0.235, 0.095, 0.21, 0, 0.0475, 0.012);
    block(post, finishes.strut, 0.108, 0.9, 0.112, 0, 0.52, 0);
    block(post, steel, 0.16, 0.085, 0.135, 0, 0.895, 0);
    block(post, steel, 0.158, 0.16, 0.14, 0, 0.18, 0);
    block(post, amber, 0.065, 0.025, 0.009, 0, 0.894, 0.069, 0.003);
  }

  // 背もたれなしの二人掛け。天面の高さと奥行は現在の椅子と共通。
  const bench = assembly("LobbyBench", deck.bench.x, deck.bench.z);
  block(bench, dark, 1.46, 0.065, 0.36, 0, 0.3495, 0);
  block(bench, steel, 1.46, 0.018, 0.376, 0, 0.385, 0);
  for (const side of [-1, 1]) {
    const x = side * 0.555;
    block(bench, dark, 0.14, 0.04, 0.4, x, 0.02, 0);
    block(bench, steel, 0.116, 0.026, 0.375, x, 0.053, 0);
    block(bench, housing, 0.085, 0.256, 0.285, x, 0.193, 0);
    block(bench, steel, 0.055, 0.24, 0.02, x, 0.17, 0.145);
    block(bench, amber, 0.15, 0.016, 0.009, x, 0.347, 0.184, 0.003);
    const cx = side * deck.bench.spacing / 2;
    block(bench, dark, 0.628, 0.016, 0.41, cx, 0.402, 0);
    const pad = add("", cushion(0.64, 0.05, 0.42), seat, cx, 0.435, 0, bench);
    pad.name = side < 0 ? "S1" : "S2";
  }
  bench.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  // 小さく映る金具の面取りと丸管の分割を軽くする。座面・ガラス・床は元の形状。
  function reduceFitting(o) {
    const g = o.geometry, p = g.parameters;
    if (g.type === "TorusGeometry") {
      o.geometry = pipe(p.radius, p.tube, p.arc / 2, o.material, true);
    } else if (g.type === "RoundedBoxGeometry" && p.segments === 1 && o.material !== finishes.panel) {
      o.geometry = new THREE.BoxGeometry(p.width, p.height, p.depth);
    } else return;
    g.dispose();
  }

  // 軽量時、硬質部品の明暗を頂点に一度だけ記録。面の向きと研磨は残す。
  function shadeMetal(o) {
    const normal = o.geometry.attributes.normal;
    const tint = new THREE.BufferAttribute(new Float32Array(normal.count * 3), 3);
    const n = new THREE.Vector3();
    for (let i = 0; i < normal.count; i++) {
      n.fromBufferAttribute(normal, i).transformDirection(o.matrixWorld);
      const top = 0.42 + n.y * 0.25;
      const warm = Math.max(0, -0.3 * n.x + 0.51 * n.y - 0.26 * n.z);
      tint.setXYZ(i, top + warm, top + warm * 0.68, top * 1.25 + warm * 0.45);
    }
    o.geometry.setAttribute("color", tint);
  }

  function simplifyDeck() {
    const replacements = new Map();
    const reliefs = new Set();
    for (const mat of [surface, trim, ...Object.values(finishes)]) {
      if (mat.bumpMap) reliefs.add(mat.bumpMap);
      const lit = mat === surface || mat === trim || mat === seat || mat === finishes.chair;
      const Shader = lit ? THREE.MeshLambertMaterial : THREE.MeshBasicMaterial;
      const simple = new Shader({
        name: mat.name, vertexColors: !lit && mat !== glass,
        map: mat.map, transparent: mat.transparent, opacity: mat.opacity,
        side: mat.side, depthWrite: mat.depthWrite,
      });
      simple.color = mat.color;
      simple.forceSinglePass = mat.forceSinglePass;
      if (mat === surface) {
        // 空の反射を外した分だけ、夕景でも塗装と目地が判別できる明るさを補う。
        simple.emissiveMap = mat.map;
        simple.emissive.setScalar(0.28);
      }
      replacements.set(mat, simple);
    }
    parent.traverse((o) => {
      if (o.isMesh && (replacements.has(o.material) || o.material === amber || o.material === cyan))
        reduceFitting(o);
      const simple = replacements.get(o.material);
      if (simple) {
        if (simple.vertexColors) shadeMetal(o);
        o.material = simple;
      }
    });
    for (const mat of replacements.keys()) mat.dispose();
    for (const map of reliefs) map.dispose();
    envMap.dispose();
  }
  return { ...finishes, surface, simplifyDeck };
}
