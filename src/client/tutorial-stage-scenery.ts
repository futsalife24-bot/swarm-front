import * as THREE from "three";
import type { Player, World } from "../shared/game";
import { TUTORIAL_STAGE_MAP } from "../shared/stages";
import type { Renderer } from "./render";

const LIGHT = {
  dock: [0x283e3a, 0xa0ffca, 2.2, 1.15],
  range: [0x53686b, 0xebfcff, 2.35, 2.4],
  movement: [0x2c3342, 0x80ade0, 1.25, 0.75],
  gate: [0x3c4850, 0xa5e9da, 1.65, 1.25],
  field: [0x627d82, 0xd8f4fa, 1.8, 3],
  finish: [0x674b38, 0xffcc96, 2.1, 1.5],
} as const;
export type TutorialZone = keyof typeof LIGHT;

const GATE_Z = -26;
export const GATE_WAIT = 2.0;
export const GATE_WIPE = 0.78;
const clamp = (n: number) => Math.max(0, Math.min(1, n));

export class TutorialStageScenery {
  private root = new THREE.Group();
  private unitBox = new THREE.BoxGeometry();
  private materials = new Map<number, THREE.MeshStandardMaterial>();
  private strips = new Map<number, THREE.MeshBasicMaterial>();
  private signs: THREE.CanvasTexture[] = [];
  private doors = [new THREE.Group(), new THREE.Group()];
  private carrier = new THREE.Group();
  private shadow = new THREE.Mesh(
    new THREE.CircleGeometry(1, 32),
    new THREE.MeshBasicMaterial({
      color: 0x031010,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
    }),
  );
  private echoes: { shape: THREE.Group; material: THREE.MeshBasicMaterial }[] =
    [];
  private dodgeOrigin = new THREE.Vector3();
  private dodge = 1;
  private wasDodging = false;
  private targetRoot = new THREE.Group();
  private targets = new Map<
    number,
    { plate: THREE.Group; age: number; struck: number; fallen: boolean }
  >();
  private lastEvent = 0;
  private flyAt = -1;
  private zone: TutorialZone = "dock";
  private returnSign?: THREE.Mesh;
  private lighting = {
    sky: new THREE.Color(LIGHT.dock[0]),
    fill: new THREE.Color(LIGHT.dock[1]),
    ambient: Number(LIGHT.dock[2]),
    sun: Number(LIGHT.dock[3]),
  };
  private color = new THREE.Color();

  constructor(private readonly view: Renderer) {
    this.root.name = "基礎訓練ドック";
    this.buildFacility();
    this.buildGate();
    this.buildCarrier();
    this.buildEchoes();
    this.root.add(this.targetRoot);
    view.scene.add(this.root);
    view.tutorialLighting = this.lighting;
  }

  private material(color: number, light = false) {
    const palette = light ? this.strips : this.materials;
    if (!palette.has(color))
      if (light) this.strips.set(color, new THREE.MeshBasicMaterial({ color }));
      else
        this.materials.set(
          color,
          new THREE.MeshStandardMaterial({
            color,
            roughness: 0.76,
            metalness: 0.26,
          }),
        );
    return palette.get(color)!;
  }

  private box(
    parent: THREE.Group,
    [x, y, z]: number[],
    [w, h, d]: number[],
    color: number,
    light = false,
  ) {
    const mesh = new THREE.Mesh(this.unitBox, this.material(color, light));
    mesh.position.set(x, y, z);
    mesh.scale.set(w, h, d);
    mesh.receiveShadow = !light;
    parent.add(mesh);
    return mesh;
  }

  private sign(x: number, y: number, z: number, label: string, accent: string) {
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 128;
    const ink = canvas.getContext("2d")!;
    ink.fillStyle = "#081919";
    ink.fillRect(0, 0, 512, 128);
    ink.fillStyle = accent;
    ink.fillRect(0, 0, 512, 5);
    ink.fillRect(17, 90, 478, 2);
    ink.font = "bold 44px sans-serif";
    ink.textAlign = "center";
    ink.fillText(label, 256, 72);
    ink.globalAlpha = 0.5;
    for (let i = 20; i < 490; i += 22) ink.fillRect(i, 105, 12, 5);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    this.signs.push(map);
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(7.5, 1.875),
      new THREE.MeshBasicMaterial({ map }),
    );
    mesh.position.set(x, y, z);
    this.root.add(mesh);
    return mesh;
  }

  private buildFacility() {
    const deck = 0x34444b;
    this.box(
      this.root,
      [0, -0.16, -4],
      [50, 0.32, 100],
      TUTORIAL_STAGE_MAP.ground,
    );
    for (const b of TUTORIAL_STAGE_MAP.blocks) {
      this.box(
        this.root,
        [b.x, b.h / 2, b.z],
        [b.w, b.h, b.d],
        TUTORIAL_STAGE_MAP.color,
      );
      this.box(
        this.root,
        [b.x, b.h - 0.1, b.z + b.d / 2],
        [b.w, 0.2, 0.08],
        0x1b292e,
      );
    }
    for (const [z, length, color] of [
      [34, 23, 0x59ffc0],
      [7, 26, 0xd6f2ec],
      [-17, 17, 0x537dd4],
      [-41, 26, 0xa5e9da],
    ]) {
      this.box(this.root, [0, 0.014, z], [19, 0.02, length], deck);
      for (const x of [-9.5, 9.5]) {
        this.box(this.root, [x, 0.04, z], [0.13, 0.03, length], color, true);
        for (let offset = -length / 2; offset < length / 2; offset += 4)
          this.box(
            this.root,
            [x, 0.05, z + offset],
            [0.65, 0.04, 0.28],
            color,
            true,
          );
      }
    }
    for (const x of [-21, 21]) {
      this.box(this.root, [x, 5.1, -5], [1.1, 0.55, 95], 0x1c2b31);
      for (const z of [-43, -24, -8, 12, 30, 42])
        this.box(this.root, [x, 3.4, z], [0.85, 6.8, 1.3], 0x27383d);
    }
    for (const z of [27, 35]) {
      for (const x of [-4.4, 4.4]) {
        this.box(this.root, [x, 2.15, z], [0.3, 4.3, 0.6], 0x265b4b);
        this.box(
          this.root,
          [x * 0.96, 2.15, z],
          [0.13, 4.1, 0.7],
          0x5cf0ac,
          true,
        );
      }
      this.box(this.root, [0, 4.15, z], [9, 0.2, 0.6], 0x43816c);
    }
    for (const z of [16, 4, -8]) {
      this.box(this.root, [0, 5.4, z], [43, 0.32, 0.7], 0x4c585b);
      for (const x of [-7.6, 7.6]) {
        this.box(this.root, [x, 5.18, z], [5.5, 0.18, 0.85], 0x526568);
        this.box(this.root, [x, 5.08, z], [5.15, 0.045, 0.58], 0xc6efed, true);
      }
    }
    for (const z of [33, 21, 9, -3, -15, -27, -39])
      for (const x of [-22.96, 22.96]) {
        this.box(this.root, [x, 2.6, z], [0.05, 2.1, 3.25], 0x303a3e);
        for (let row = 0; row < 4; row++)
          this.box(
            this.root,
            [x * 0.996, 2 + row * 0.32, z],
            [0.035, 0.075, 2.8],
            0x638080,
            true,
          );
      }
    for (const z of [11, 5, -1, -7, -13])
      this.box(this.root, [0, 0.04, z], [17.5, 0.02, 0.09], 0x839897, true);
    for (const x of [-7.5, 7.5])
      this.box(this.root, [x, 0.039, 0], [0.07, 0.02, 27], 0x839897, true);
    this.sign(0, 4.55, 26.6, "A　接続ドック", "#70e5ad");
    this.sign(0, 4.5, 5, "B　射撃レーン", "#ecfff9");
    this.sign(-7.5, 4.3, -18, "C　機動エリア", "#98b8f1");
    this.sign(0, 5.4, GATE_Z + 0.7, "D　仕掛けゲート", "#c0e6df");
    this.sign(0, 4, -51.9, "E　最終区画", "#c8efec");
    this.returnSign = this.sign(0, 2.75, 30, "訓練ドックへ帰投", "#ffc999");
    this.returnSign.visible = false;
    // 機動エリアの段差に、踏める範囲が分かる縁を付ける。
    for (const b of TUTORIAL_STAGE_MAP.blocks.filter((block) => block.h < 1))
      this.box(
        this.root,
        [b.x, b.h + 0.015, b.z + b.d / 2 - 0.05],
        [b.w, 0.02, 0.1],
        0xe5af54,
        true,
      );
    for (const x of [-16, 16]) {
      this.box(this.root, [x, 0.58, -43], [2.1, 1.16, 1.6], 0x3e5658);
      this.box(this.root, [x, 0.75, -42.19], [1.7, 0.09, 0.03], 0xa8edc8, true);
    }
  }

  private buildGate() {
    const halfShift = Math.tan(THREE.MathUtils.degToRad(20)) * 2.2;
    this.doors.forEach((door, i) => {
      const s = i === 0 ? -1 : 1;
      const edge = new THREE.Shape();
      edge.moveTo(s * 4.15, 0.15);
      edge.lineTo(-halfShift, 0.15);
      edge.lineTo(halfShift, 4.55);
      edge.lineTo(s * 4.15, 4.55);
      edge.closePath();
      const panel = new THREE.Mesh(
        new THREE.ExtrudeGeometry(edge, { depth: 0.23, bevelEnabled: false }),
        this.material(0x296360),
      );
      door.add(panel);
      for (const y of [0.63, 2.35, 4.08])
        this.box(door, [s * 2.35, y, 0.26], [2.8, 0.09, 0.05], 0x86d8b5, true);
      door.position.z = GATE_Z;
      this.root.add(door);
    });
    for (const x of [-4.2, 4.2])
      this.box(this.root, [x, 2.45, GATE_Z], [0.36, 4.9, 1.1], 0x34464b);
    this.box(this.root, [0, 4.8, GATE_Z], [8.8, 0.4, 1.15], 0x34464b);
  }

  private buildCarrier() {
    for (const z of [-38, -40]) {
      this.box(this.root, [0, 7.1, z], [47, 0.22, 0.25], 0x273b44);
      for (const x of [-21, 21])
        this.box(this.root, [x, 3.55, z], [0.5, 7.1, 0.5], 0x273b44);
    }
    this.carrier.position.set(0, 5.8, -39);
    this.box(this.carrier, [0, 0, 0], [8.5, 1.1, 3.25], 0x2b4145);
    this.box(this.carrier, [0.85, 0.48, 0], [4.4, 0.9, 2.45], 0x506668);
    for (const z of [-2.3, 2.3]) {
      this.box(this.carrier, [-0.3, -0.25, z], [5.3, 0.4, 1.7], 0x364e52);
      this.box(
        this.carrier,
        [0.65, -0.45, z],
        [2.7, 0.08, 0.33],
        0x80fff0,
        true,
      );
    }
    this.box(this.carrier, [4.28, 0.09, 0], [0.08, 0.26, 1.35], 0xf1dda6, true);
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.scale.set(5.7, 3.1, 1);
    this.shadow.position.set(0, 0.065, -37);
    this.carrier.visible = this.shadow.visible = false;
    this.root.add(this.carrier, this.shadow);
  }

  private buildEchoes() {
    const helmet = new THREE.SphereGeometry(0.19, 8, 6);
    const body = new THREE.CapsuleGeometry(0.27, 0.47, 3, 8);
    for (let i = 0; i < 4; i++) {
      const shape = new THREE.Group();
      const material = new THREE.MeshBasicMaterial({
        color: 0x70bfff,
        transparent: true,
        depthWrite: false,
      });
      const torso = new THREE.Mesh(body, material);
      torso.position.set(0, 0.7, 0);
      torso.rotation.z = -0.65;
      const head = new THREE.Mesh(helmet, material);
      head.position.set(0.3, 1.1, 0);
      shape.add(torso, head);
      shape.visible = false;
      this.root.add(shape);
      this.echoes.push({ shape, material });
    }
  }

  private target(id: number) {
    let model = this.targets.get(id);
    if (model) return model;
    const plate = new THREE.Group();
    this.box(plate, [0, 0.32, 0], [0.15, 0.58, 0.14], 0x546667);
    this.box(plate, [0, 0.8, 0], [1.28, 1.1, 0.22], 0x465963);
    this.box(plate, [0, 0.8, 0.12], [1.1, 0.88, 0.02], 0xdfa854, true);
    this.box(plate, [0, 0.8, 0.14], [0.42, 0.4, 0.025], 0x2b4147, true);
    this.box(plate, [0, 0.8, 0.16], [0.14, 0.13, 0.03], 0xffdc82, true);
    this.targetRoot.add(plate);
    model = { plate, age: 0, struck: 9, fallen: false };
    this.targets.set(id, model);
    return model;
  }

  setZone(zone: TutorialZone) {
    this.zone = zone;
    this.view.tutorialIdleTime = zone === "finish" ? 0 : undefined;
    if (this.returnSign) this.returnSign.visible = zone === "finish";
    if (zone === "field") this.flyAt = 0;
  }

  snapPlayer(player: Player) {
    this.view.players
      .get(player.id)
      ?.position.set(player.x, player.y ?? 0, player.z);
    this.dodgeOrigin.set(player.x, player.y ?? 0, player.z);
    this.dodge = 1;
    this.wasDodging = false;
  }

  update(world: World, dt: number, gate: number, reduced: boolean) {
    if (this.view.tutorialIdleTime !== undefined)
      this.view.tutorialIdleTime += dt;
    const [sky, fill, ambient, sun] = LIGHT[this.zone];
    const blend = reduced ? 1 : 1 - Math.exp(-dt * 5);
    this.lighting.sky.lerp(this.color.setHex(sky), blend);
    this.lighting.fill.lerp(this.color.setHex(fill), blend);
    this.lighting.ambient += (ambient - this.lighting.ambient) * blend;
    this.lighting.sun += (sun - this.lighting.sun) * blend;
    const open = reduced ? Number(gate === 1) : gate * gate * (3 - 2 * gate);
    this.doors.forEach((door, i) => {
      door.position.x = (i === 0 ? -1 : 1) * 4.9 * open;
    });
    if (this.flyAt >= 0) this.flyAt += dt;
    const travel = (this.flyAt - 0.5) / 4.8;
    this.carrier.visible = this.shadow.visible =
      !reduced && travel > 0 && travel < 1;
    this.carrier.position.x = -28 + travel * 56;
    this.shadow.position.x = this.carrier.position.x + 2;
    const live = new Set(world.enemies.map((e) => e.id));
    for (const enemy of world.enemies)
      this.target(enemy.id).plate.position.set(enemy.x, enemy.y, enemy.z);
    for (const event of world.events) {
      if (event.id <= this.lastEvent || !["hit", "kill"].includes(event.type))
        continue;
      for (const model of this.targets.values()) {
        if (
          Math.hypot(
            event.x - model.plate.position.x,
            event.z - model.plate.position.z,
          ) > 2
        )
          continue;
        model.struck = 0;
        model.fallen ||= event.type === "kill";
      }
    }
    this.lastEvent = world.events.at(-1)?.id ?? this.lastEvent;
    for (const [id, model] of this.targets) {
      model.age += dt;
      model.struck += dt;
      if (!live.has(id) && (!model.fallen || model.struck > 0.65 || reduced)) {
        model.plate.removeFromParent();
        this.targets.delete(id);
        continue;
      }
      const t = model.age * 13;
      model.plate.scale.y = reduced ? 1 : 1 - Math.cos(t) * Math.exp(-t * 0.44);
      const spring =
        (1 - Math.exp(-model.struck * 28)) *
        Math.cos(model.struck * 20) *
        Math.exp(-model.struck * 4);
      model.plate.rotation.x = reduced
        ? 0
        : model.fallen
          ? (-Math.PI / 2) * clamp(model.struck * 5)
          : -spring;
    }
    this.updateEchoes(world.players[0], dt, reduced);
  }

  private updateEchoes(p: Player, dt: number, reduced: boolean) {
    if (!this.wasDodging) this.dodgeOrigin.set(p.x, p.y ?? 0, p.z);
    if (p.evade > 0 && !this.wasDodging) this.dodge = 0;
    this.wasDodging = p.evade > 0;
    this.dodge += dt;
    this.echoes.forEach(({ shape, material }, i) => {
      shape.visible = !reduced && this.dodge < 0.36 + i * 0.04;
      if (!shape.visible) return;
      shape.position
        .set(p.x, p.y ?? 0, p.z)
        .lerp(this.dodgeOrigin, 0.85 - i * 0.2);
      if (shape.position.distanceToSquared(this.dodgeOrigin) < 0.12) {
        const offset = (4 - i) * 0.22;
        shape.position.x -= Math.cos(p.yaw) * offset;
        shape.position.z -= Math.sin(p.yaw) * offset;
      }
      shape.rotation.y = -p.yaw;
      material.opacity = (0.15 + i * 0.15) * clamp((0.48 - this.dodge) / 0.16);
    });
  }

  dispose() {
    const geometries = new Set<THREE.BufferGeometry>();
    const materials = new Set<THREE.Material>();
    this.root.traverse((node) => {
      if (!(node instanceof THREE.Mesh)) return;
      geometries.add(node.geometry);
      materials.add(node.material);
    });
    for (const geometry of geometries) geometry.dispose();
    for (const material of materials) material.dispose();
    for (const texture of this.signs) texture.dispose();
    this.root.removeFromParent();
    this.view.tutorialLighting = undefined;
    this.view.tutorialIdleTime = undefined;
  }
}
