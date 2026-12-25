import type { Renderer } from "./render";
import type { Enemy, World } from "../shared/game";
import { mapFor, stageFor, type TroopKind } from "../shared/stages";
import { VIEW_MAPS } from "./map-assets";
import { loadStandardTrooper } from "./standard-trooper";
import { loadProgressionWeapons } from "./progression-weapons";
import { InstancedMesh, Vector4 } from "three";

// Background tabs can suspend animation frames. Keep preparation and its deadline alive.
const nextPreparationFrame = () =>
  new Promise<void>((resolve) => {
    let frame: number;
    const finish = () => {
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      resolve();
    };
    const timer = setTimeout(finish, 80);
    frame = requestAnimationFrame(finish);
  });

export type BattleLoadingStatus = {
  stage: string;
  elapsedSeconds: number;
};

/** Covers downloads, actor attachment and the first GPU compile, with one deadline. */
export async function prepareBattle(
  view: Renderer,
  world: World,
  id: string,
  cancelled: () => boolean,
  progress: (value: number, status: BattleLoadingStatus) => void = () => {},
) {
  const began = performance.now();
  let pending = "素材";
  let percentage = 0;
  let lastReport = "";
  const report = (value = percentage) => {
    percentage = value;
    const elapsedSeconds = Math.floor((performance.now() - began) / 1000);
    const key = `${value}:${pending}:${elapsedSeconds}`;
    if (key === lastReport) return;
    lastReport = key;
    progress(value, { stage: pending, elapsedSeconds });
  };
  const check = () => {
    if (cancelled()) throw new Error("準備を中止しました");
    report();
    if (performance.now() - began > 60000)
      throw new Error(
        `読み込みに時間がかかっています（${pending}）。通信を確認して再試行してください。`,
      );
  };
  const wait = async (promise: Promise<unknown>) => {
    let settled = false,
      error: unknown;
    void promise.then(
      () => {
        settled = true;
      },
      (e) => {
        error = e;
        settled = true;
      },
    );
    while (!settled) {
      check();
      await new Promise((r) => setTimeout(r, 30));
    }
    check();
    if (error) throw error;
  };
  // Paint the loading screen before synchronous geometry/material work.
  await nextPreparationFrame();
  await nextPreparationFrame();
  check();
  report(5);
  const stageWaves = stageFor(world).waves;
  const waves =
    world.front || world.rebuild || world.anomalyTest
      ? []
      : world.defense
        ? stageWaves.slice(0, 1)
        : stageWaves;
  const plannedKinds = new Set<Enemy["kind"]>();
  for (const wave of waves) {
    for (const kind of Object.keys(wave.troops) as TroopKind[])
      if (wave.troops[kind]) plannedKinds.add(kind);
    if (world.defense) continue;
    for (const form of wave.bosses) {
      // Segmented worms use their separate renderer.
      if (form !== "worm")
        plannedKinds.add(form === "harrow" ? "harrow" : "boss");
    }
  }
  if (world.defense && !plannedKinds.size) plannedKinds.add("crawler");
  const additionalKinds = new Set(
    world.enemies.filter((enemy) => !enemy.segments).map((enemy) => enemy.kind),
  );
  // Timed FRONT/rebuild spawns do not come from the campaign wave plan.
  if (world.front || world.rebuild)
    for (const kind of ["crawler", "spitter", "hornet", "boss"] as const)
      additionalKinds.add(kind);
  if (world.anomalyTest)
    for (const kind of [...view.structures.keys(), "bastion" as const]) {
      const setting = world.anomalyTest.enemies[kind];
      if ((setting.pendingCount ?? setting.count) > 0)
        additionalKinds.add(kind);
    }
  const structures = [...view.structures].filter(
    ([kind]) => plannedKinds.has(kind) || additionalKinds.has(kind),
  );
  const prepareBastion =
    (world.front?.growthVersion === 3 && !world.defense) ||
    plannedKinds.has("bastion") ||
    additionalKinds.has("bastion");
  const enemyModels = Promise.all(
    structures.map(([, motion]) => motion.load()),
  );
  await wait(
    Promise.all([
      loadStandardTrooper(),
      ...(world.defense ? [view.defenseVisual.load()] : []),
      // 失敗しても簡易形状で戦えるため、BASTIONの読込は準備の失敗にしない。
      ...(prepareBastion ? [view.bastion.load()] : []),
      loadProgressionWeapons(world.players.flatMap((p) => p.weapons)),
    ]),
  );
  pending = "敵の素材";
  report(35);
  await wait(enemyModels);
  for (const [kind, motion] of structures)
    if (plannedKinds.has(kind) && motion.error) throw new Error(motion.error);
  pending = "マップ・兵士";
  if (
    world.buddies &&
    !world.front &&
    !world.rebuild &&
    !world.defense &&
    !world.training
  ) {
    pending = "バディ";
    report(50);
    try {
      await wait(view.prepareBuddies(world));
    } catch (error) {
      view.cancelBuddyPreparation(world);
      throw error;
    }
    pending = "マップ・兵士";
  }
  report(55);
  const mapIndex = VIEW_MAPS.indexOf(mapFor(world));
  // A failed daily map download must be retryable without spending participation.
  if (world.defense && view.mapAssets.status[mapIndex].state === "error")
    view.mapAssets.status[mapIndex] = { state: "idle", error: "" };
  while (true) {
    check();
    // Actor preparation must continue in background tabs, without drawing every frame.
    view.render(world, id, 0, 0, 0, undefined, false, false, false, false);
    view.mapAssets.select(mapIndex, true);
    const map = view.mapAssets.status[mapIndex],
      distant = view.mapAssets.distantStatus[mapIndex];
    const models = world.players.map((p) => view.players.get(p.id));
    pending =
      map.state !== "ready"
        ? "マップ"
        : !world.defense &&
            mapFor(world).biome !== "cave" &&
            distant.state !== "ready"
          ? "遠景"
          : `兵士 ${models.filter((m) => m?.userData.trooper).length}/${models.length}`;
    report();
    if (
      map.state === "error" ||
      distant.state === "error" ||
      models.some((m) => m?.userData.trooperError)
    )
      throw new Error(
        "マップまたは兵士を読み込めません。通信を確認して再試行してください。",
      );
    if (
      map.state === "ready" &&
      (world.defense ||
        mapFor(world).biome === "cave" ||
        distant.state === "ready") &&
      models.every((m) => m?.userData.trooper)
    )
      break;
    await nextPreparationFrame();
  }
  pending = "描画の準備（シェーダー）";
  report(85);
  await wait(view.renderer.compileAsync(view.scene, view.camera));
  // Three 0.185.1 defers uniform/attribute discovery to first use. Without
  // KHR_parallel_shader_compile, compileAsync may resolve before the driver
  // finishes linking; transparent two-sided variants also need both programs.
  // Finish this work behind the loading screen, preserving shader diagnostics.
  const programs = [...(view.renderer.info.programs ?? [])];
  // Uniform discovery can be either a cheap lookup or a synchronous link.
  // Give a slow link its own frame, but don't pay a whole refresh per cached
  // program. Cap both CPU time and batch size, even on coarse device clocks.
  let sliceStarted = performance.now(),
    sliceCount = 0;
  for (let i = 0; i < programs.length; i++) {
    check();
    programs[i].getUniforms();
    pending = `描画の準備（プログラム ${i + 1}/${programs.length}）`;
    report(Math.round(85 + (8 * (i + 1)) / programs.length));
    if (
      ++sliceCount >= 5 ||
      performance.now() - sliceStarted >= 3 ||
      i + 1 === programs.length
    ) {
      await nextPreparationFrame();
      sliceStarted = performance.now();
      sliceCount = 0;
    }
  }
  check();
  // Some drivers defer GPU work until an actual draw, even after link/uniform
  // preparation. Draw one representative of each enemy/arrival behind loading,
  // then wait for its GPU fence without blocking the browser with gl.finish().
  // World, animation state, transforms and the normal viewport stay unchanged.
  const roots = [
    ...structures.flatMap(([, motion]) =>
      motion.batch ? [motion.batch.group] : [],
    ),
    ...view.spawnEffects.preparationRoots,
    ...(prepareBastion ? view.bastion.preparationRoots : []),
  ];
  const visibility = roots.map((root) => [root, root.visible] as const);
  const warmCamera = view.camera.clone();
  warmCamera.position.set(0, 2, 7);
  warmCamera.lookAt(0, 1, 0);
  warmCamera.updateMatrixWorld();
  const gl = view.renderer.getContext();
  if (!("fenceSync" in gl))
    throw new Error("このブラウザーでは描画を準備できません。");
  // Warm one group at a time and yield between groups. A single large first
  // render can block message/ping handling long enough to disconnect a lobby.
  for (const [index, root] of roots.entries()) {
    pending = `描画の準備（GPU ${index + 1}/${roots.length}）`;
    check();
    // Resizes can happen while awaiting the previous GPU fence. Restore the
    // current canvas viewport, not the one from before the entire warmup.
    const viewport = view.renderer.getViewport(new Vector4());
    const scissor = view.renderer.getScissor(new Vector4());
    const scissorTest = view.renderer.getScissorTest();
    const instances: [InstancedMesh, number, boolean][] = [];
    let fence: WebGLSync | null = null;
    try {
      for (const [other] of visibility) other.visible = false;
      root.visible = true;
      root.traverse((object) => {
        if (object instanceof InstancedMesh) {
          instances.push([object, object.count, object.frustumCulled]);
          object.count = Math.min(1, object.instanceMatrix.count);
          object.frustumCulled = false;
        }
      });
      view.renderer.setViewport(0, 0, 64, 64);
      view.renderer.setScissor(0, 0, 64, 64);
      view.renderer.setScissorTest(true);
      view.renderer.render(view.scene, warmCamera);
      fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      if (!fence) throw new Error("描画を準備できません。再試行してください。");
      gl.flush();
    } finally {
      for (const [object, count, culled] of instances) {
        object.count = count;
        object.frustumCulled = culled;
      }
      for (const [object, visible] of visibility) object.visible = visible;
      view.renderer.setViewport(viewport);
      view.renderer.setScissor(scissor);
      view.renderer.setScissorTest(scissorTest);
    }
    let yieldedToGPU = false;
    try {
      while (true) {
        check();
        const result = gl.clientWaitSync(fence, 0, 0);
        if (result === gl.WAIT_FAILED)
          throw new Error("描画を準備できません。再試行してください。");
        if (result !== gl.TIMEOUT_EXPIRED) break;
        await nextPreparationFrame();
        yieldedToGPU = true;
      }
    } finally {
      gl.deleteSync(fence);
    }
    // Yield between groups even when the fence is already signalled. If we
    // just yielded for this fence, another idle refresh adds no useful work.
    report(Math.round(93 + (6 * (index + 1)) / roots.length));
    if (!yieldedToGPU) await nextPreparationFrame();
  }
  check();
  view.renderer.render(view.scene, view.camera);
  pending = "完了";
  report(100);
}
