import * as T from "three";
import { GLTFLoader, type GLTF } from "three/addons/loaders/GLTFLoader.js";
import {
  BUDDY_ASSETS,
  type BuddyAppearance,
  type BuddyKind,
  type BuddyMotion,
} from "./buddy-assets";
import {
  buddyFollowTarget,
  buddyPathClear,
  type BuddyPoint,
} from "./buddy-follow";
import { sampleBuddySkillPose } from "./buddy-skill-motion";
import {
  buddySkillNumbers,
  type BuddyCombatEntry,
} from "../shared/buddy-combat";
import { mapFor } from "../shared/stages";
import { eye, visible, type World } from "../shared/game";
import { supportHeight } from "../shared/terrain";
import {
  buddyGroundSpeed,
  buddyUsesGroundMovement,
} from "../shared/buddy-locomotion";
import { buddyFollowTimeScale } from "./buddy-gait";

/**
 * 接地移動の個体の表示補間の係数（1/s）。権威側は 20Hz（dt 0.05）で進むので、
 * 時定数 1/20 秒 = 1 snapshot 区間ぶんだけ均す。巡航 5.6 単位/s での表示の遅れは
 * 約 0.28 単位（体高の約0.4倍）で、吸着（従来の 7: 時定数約0.14秒・目標へ寄せる）は起きない。
 */
export const BUDDY_GROUND_SMOOTHING = 20;

/** 素材の原点から足元までの高さ（m）。既存の採用GLBは足元原点なので0。 */
export function buddyModelLift(kind: BuddyKind) {
  const def = BUDDY_ASSETS[kind];
  return "lift" in def ? def.lift : 0;
}
/** 各loadの所有物だけを解放。別の兵士・敵・バディへ共有しない。 */
export function disposeBuddyModel(model: T.Object3D) {
  const geometries = new Set<T.BufferGeometry>(),
    materials = new Set<T.Material>();
  model.traverse((o) => {
    if (!(o instanceof T.Mesh)) return;
    geometries.add(o.geometry);
    for (const m of Array.isArray(o.material) ? o.material : [o.material])
      materials.add(m);
    if (o instanceof T.SkinnedMesh) o.skeleton.dispose();
  });
  for (const g of geometries) g.dispose();
  const textures = new Set<T.Texture>();
  for (const m of materials) {
    for (const value of Object.values(m))
      if (value instanceof T.Texture) textures.add(value);
    m.dispose();
  }
  for (const texture of textures) texture.dispose();
}
interface Entry extends BuddyAppearance {
  root: T.Group;
  model?: T.Group;
  mixer?: T.AnimationMixer;
  actions?: Map<string, T.AnimationAction>;
  motion?: string;
  skillPlaybackAt?: number;
  tataraLeap?: { startedAt: number; landing: BuddyPoint };
  position?: BuddyPoint;
  /** 接地移動の個体: 最後に見た権威側の寄せ直し時刻。 */
  relocatedAt?: number;
  /** 直近の移動速度（検証用。Idle/Follow の判定に使った値）。 */
  speed?: number;
  error?: string;
  loading?: Promise<void>;
}

function tataraLanding(
  world: World,
  buddy: BuddyCombatEntry,
  reducedMotion: boolean,
) {
  const origin = buddy.skillOrigin ?? buddy;
  const blocks = mapFor(world).blocks;
  let closest = buddySkillNumbers("tatara", buddy.skillStage ?? 1).radius;
  let landing = origin;
  for (const enemy of world.enemies) {
    const dx = enemy.x - origin.x,
      dz = enemy.z - origin.z;
    const distance = Math.hypot(dx, enemy.y - origin.y, dz);
    if (enemy.hp <= 0 || distance < 0.1 || distance > closest) continue;
    if (
      !visible(origin, { x: enemy.x, y: eye(enemy) - 1.2, z: enemy.z }, blocks)
    )
      continue;
    // 敵の手前へ跳ぶ。着地と復帰は外観だけで、権威側の着弾中心は動かさない。
    const travel = Math.min(2.25, Math.max(0, Math.hypot(dx, dz) - 0.65));
    const fraction =
      (travel / Math.max(0.1, Math.hypot(dx, dz))) * (reducedMotion ? 0.25 : 1);
    const x = origin.x + dx * fraction,
      z = origin.z + dz * fraction;
    const target = { x, y: supportHeight(x, z, blocks, origin.y + 0.05), z };
    if (!buddyPathClear(origin, target, BUDDY_ASSETS.tatara.radius, blocks))
      continue;
    closest = distance;
    landing = target;
  }
  return { x: landing.x, y: landing.y, z: landing.z };
}
function reducedMotionReader() {
  const query =
    typeof window !== "undefined"
      ? window.matchMedia?.("(prefers-reduced-motion: reduce)")
      : undefined;
  return () =>
    query?.matches === true ||
    (typeof document !== "undefined" &&
      document.documentElement.dataset.menuReducedMotion === "true");
}
/** 外観のみ。所有者の位置は実World／既存兵士描画を参照し、戦闘・保存を変更しない。 */
export class BuddyVisuals {
  readonly entries = new Map<string, Entry>();
  private run = "";
  private disposed = false;
  // 地形の影は静的キャッシュ。動くモデルを焼き込むと退出後も影が残る。
  shadows = false;
  constructor(
    private scene: T.Scene,
    private load: (kind: BuddyKind) => Promise<GLTF> = (kind) =>
      new GLTFLoader().loadAsync(
        `${import.meta.env.BASE_URL}assets/buddy/${BUDDY_ASSETS[kind].file}`,
      ),
    private reducedMotion: () => boolean = reducedMotionReader(),
  ) {}

  private remove(key: string) {
    const e = this.entries.get(key);
    if (!e) return;
    this.entries.delete(key); // 遅れて完了するloadを無効化する。
    this.scene.remove(e.root);
    e.mixer?.stopAllAction();
    if (e.model) {
      e.mixer?.uncacheRoot(e.model);
      disposeBuddyModel(e.model);
    }
  }
  clear() {
    for (const key of this.entries.keys()) this.remove(key);
    this.run = "";
  }
  dispose() {
    this.disposed = true;
    this.clear();
  }

  tataraImpact(owner: string, startedAt?: number) {
    const leap = this.entries.get(owner)?.tataraLeap;
    return leap && leap.startedAt === startedAt ? leap.landing : undefined;
  }

  private add(appearance: BuddyAppearance) {
    const e: Entry = { ...appearance, root: new T.Group() };
    e.root.name = `buddy:${e.key}`;
    e.root.visible = false;
    this.entries.set(e.key, e);
    this.scene.add(e.root);
    e.loading = this.load(e.kind)
      .then((gltf) => {
        if (this.disposed || this.entries.get(e.key) !== e) {
          disposeBuddyModel(gltf.scene);
          return;
        }
        e.model = gltf.scene;
        const names = new Set(gltf.animations.map((c) => c.name));
        const required = [
          "Idle",
          "Follow",
          BUDDY_ASSETS[e.kind].display,
          ...(e.kind === "oriha" ? ["Coil"] : []),
        ];
        if (required.some((name) => !names.has(name)))
          throw new Error("採用GLBの動作が不足しています");
        // Blender→glTFの座標変換済み。等倍、素材の前方+Z。浮遊高も骨に含まれる。
        e.root.add(e.model);
        // 原点がモデル中心の素材は足元が地面に来るよう持ち上げる（root は足元基準のまま）。
        e.model.position.y += buddyModelLift(e.kind);
        e.model.traverse((o) => {
          if (o instanceof T.Mesh) {
            o.castShadow = this.shadows;
            o.receiveShadow = true;
          }
        });
        e.mixer = new T.AnimationMixer(e.model);
        e.actions = new Map(
          gltf.animations.map((c) => [c.name, e.mixer!.clipAction(c)]),
        );
        this.play(e, "Idle");
      })
      .catch((error) => {
        if (this.entries.get(e.key) !== e) return;
        e.error = error instanceof Error ? error.message : String(error);
        if (e.model) {
          disposeBuddyModel(e.model);
          e.model.removeFromParent();
          e.model = undefined;
        }
      });
  }
  /** 出撃準備だけが待つ。通常updateで追加された味方は非同期のまま表示する。 */
  async prepare(world: World, soldiers: ReadonlyMap<string, T.Group>) {
    for (const [key, entry] of this.entries) if (entry.error) this.remove(key);
    this.update(
      world,
      Object.entries(world.buddies?.entries ?? {}).map(([owner, b]) => ({
        key: owner,
        owner,
        kind: b.buddyId,
      })),
      0,
      soldiers,
      undefined,
      true,
    );
    const entries = [...this.entries.values()];
    await Promise.all(entries.map((entry) => entry.loading));
    for (const entry of entries) {
      if (this.entries.get(entry.key) !== entry)
        throw Error("バディの準備を中止しました");
      if (entry.error || !entry.model)
        throw Error(
          `${BUDDY_ASSETS[entry.kind].name}を読み込めません。通信を確認して再試行してください。${entry.error ?? ""}`,
        );
    }
  }
  private play(e: Entry, motion: BuddyMotion) {
    const name = motion === "Display" ? BUDDY_ASSETS[e.kind].display : motion;
    const next = e.actions?.get(name);
    if (!next || (e.motion === name && e.skillPlaybackAt === undefined)) return;
    e.skillPlaybackAt = undefined;
    const previous = e.motion ? e.actions?.get(e.motion) : undefined;
    next.clampWhenFinished = false;
    next
      .reset()
      .setLoop(T.LoopRepeat, Infinity)
      .setEffectiveTimeScale(1)
      .setEffectiveWeight(1)
      .play();
    if (previous !== next) previous?.crossFadeTo(next, 0.18, false);
    e.motion = name;
  }
  private playSkill(e: Entry, startedAt: number, progress: number) {
    const name = BUDDY_ASSETS[e.kind].display;
    const next = e.actions?.get(name);
    if (!next) return;
    if (e.skillPlaybackAt !== startedAt || e.motion !== name) {
      // 絶対時刻へseekするため、前のループとfadeの時刻を混ぜない。
      e.mixer?.stopAllAction();
      next
        .reset()
        .setLoop(T.LoopOnce, 1)
        .setEffectiveTimeScale(0)
        .setEffectiveWeight(1)
        .play();
      next.clampWhenFinished = true;
      e.skillPlaybackAt = startedAt;
      e.motion = name;
    }
    next.time = next.getClip().duration * progress;
    e.mixer?.update(0);
  }
  update(
    world: World | null,
    appearances: readonly BuddyAppearance[],
    dt: number,
    soldiers: ReadonlyMap<string, T.Group>,
    reviewMotion?: BuddyMotion,
    preparing = false,
  ) {
    if (this.disposed) return;
    // 生存・防衛・訓練・別rulesetに入れない。結果とロビーでも解放する。
    if (
      !world ||
      world.front ||
      world.defense ||
      world.training ||
      world.rebuild ||
      (world.phase !== "battle" && !(preparing && world.phase === "lobby"))
    ) {
      this.clear();
      return;
    }
    if (this.run !== world.run) {
      this.clear();
      this.run = world.run;
    }
    const wanted = new Map(
      appearances
        .filter((a) =>
          world.players.some(
            (p) => p.id === a.owner && p.hp > 0 && p.connected,
          ),
        )
        .map((a) => [a.key, a]),
    );
    for (const [key, e] of this.entries) {
      const next = wanted.get(key);
      if (!next || next.kind !== e.kind || next.owner !== e.owner)
        this.remove(key);
    }
    for (const [key, a] of wanted) if (!this.entries.has(key)) this.add(a);
    const delta = Math.max(0, Math.min(0.1, dt));
    const reducedMotion = this.reducedMotion();
    for (const e of this.entries.values()) {
      const p = world.players.find((p) => p.id === e.owner)!;
      const soldier = soldiers.get(p.id);
      const owner = {
        x: soldier?.position.x ?? p.x,
        y: soldier?.position.y ?? p.y ?? 0,
        z: soldier?.position.z ?? p.z,
        yaw: p.yaw,
      };
      const authoritative = world.buddies?.entries[p.id];
      const target = authoritative
        ? authoritative.visible
          ? authoritative
          : null
        : buddyFollowTarget(
            owner,
            BUDDY_ASSETS[e.kind].radius,
            mapFor(world).blocks,
            e.position,
          );
      e.root.visible = !!target && !!e.model;
      if (!target) {
        e.position = undefined;
        e.root.scale.set(1, 1, 1);
        continue;
      }
      const skill = sampleBuddySkillPose(
        e.kind,
        reviewMotion ? undefined : authoritative,
        world.time,
        reducedMotion,
      );
      const ground =
        !!authoritative && buddyUsesGroundMovement(authoritative.buddyId);
      // 寄せ直し（安全弁）は権威側の瞬間移動なので、補間で画面を横切らせず合わせる。
      const relocated = ground && authoritative!.relocatedAt !== e.relocatedAt;
      if (ground) e.relocatedAt = authoritative!.relocatedAt;
      const before = relocated ? undefined : e.position;
      // 発動中は権威側で固定した地点へ合わせ、補間の残りで横滑りさせない。
      // 接地移動の個体は権威側が速度つきで歩くので、補間は通信補正（20Hz snapshot の
      // 1区間 ≒ 時定数 1/20 秒）だけにする。従来の 7 は目標への吸着を作る値。
      const rate = ground ? BUDDY_GROUND_SMOOTHING : 7;
      const t = before && !skill.casting ? 1 - Math.exp(-rate * delta) : 1;
      const position = before
        ? {
            x: T.MathUtils.lerp(before.x, target.x, t),
            y: T.MathUtils.lerp(before.y, target.y, t),
            z: T.MathUtils.lerp(before.z, target.z, t),
          }
        : { x: target.x, y: target.y, z: target.z };
      // 接地移動の個体は権威側の実移動速度（補間で鈍らない）で Idle/Follow と再生倍率を決める。
      const speed = ground
        ? buddyGroundSpeed(authoritative!)
        : before && delta > 0
          ? Math.hypot(position.x - before.x, position.z - before.z) / delta
          : 0;
      e.speed = speed;
      e.position = position;
      e.root.position.set(position.x, position.y + skill.jump, position.z);
      if (skill.casting && e.kind === "tatara" && authoritative) {
        const start = authoritative.skillStartedAt!;
        const impact = authoritative.skillImpactAt!;
        if (e.tataraLeap?.startedAt !== start)
          e.tataraLeap = {
            startedAt: start,
            landing: tataraLanding(world, authoritative, reducedMotion),
          };
        const { landing } = e.tataraLeap;
        const windup = T.MathUtils.clamp(
          (world.time - start) / (impact - start),
          0,
          1,
        );
        const flight = T.MathUtils.smoothstep(windup, 0.24, 1);
        const recovery = T.MathUtils.smoothstep(world.time - impact, 0.06, 0.2);
        const travel = flight * (1 - recovery);
        e.root.position.x += (landing.x - position.x) * travel;
        e.root.position.y += (landing.y - position.y) * travel;
        e.root.position.z += (landing.z - position.z) * travel;
        const dx = landing.x - position.x,
          dz = landing.z - position.z;
        if (Math.hypot(dx, dz) > 0.05) e.root.rotation.y = Math.atan2(dx, dz);
      }
      // 巨大化は足元（root原点）を基点に全体を拡大する。
      e.root.scale.set(
        skill.scaleXZ * skill.giant,
        skill.scaleY * skill.giant,
        skill.scaleXZ * skill.giant,
      );
      const yaw =
        ground && speed > 0.15
          ? Math.atan2(authoritative!.vx ?? 0, -(authoritative!.vz ?? 0))
          : speed > 0.15 && before
            ? Math.atan2(position.x - before.x, -(position.z - before.z))
            : p.yaw;
      if (!before) e.root.rotation.y = Math.PI - yaw;
      if (!skill.casting)
        e.root.rotation.y +=
          Math.atan2(
            Math.sin(Math.PI - yaw - e.root.rotation.y),
            Math.cos(Math.PI - yaw - e.root.rotation.y),
          ) *
          (1 - Math.exp(-10 * delta));
      if (skill.casting) {
        this.playSkill(e, authoritative!.skillStartedAt!, skill.clipProgress);
        continue;
      }
      this.play(
        e,
        reviewMotion ??
          (authoritative &&
          world.time <
            (authoritative.skillStartedAt === undefined
              ? authoritative.displayUntil
              : authoritative.lastAttackAt + 0.3)
            ? "Display"
            : speed > 0.15
              ? "Follow"
              : "Idle"),
      );
      // 二層の速度: Follow の再生倍率 = 実移動速度 ÷ 宣言地面速度（buddy-gait）。
      // 接地移動を有効化していない個体は従来どおり等倍。
      if (ground && e.motion === "Follow")
        e.actions
          ?.get("Follow")
          ?.setEffectiveTimeScale(buddyFollowTimeScale(e.kind, speed));
      e.mixer?.update(delta);
    }
  }
}
