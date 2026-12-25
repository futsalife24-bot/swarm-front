import { expect, it, vi } from "vitest";
import * as T from "three";
import { prepareBattle } from "../src/client/battle-loading";
import { createWorld, addPlayer } from "../src/shared/game";
import { VIEW_MAPS } from "../src/client/map-assets";
import { HARROW_BRANCH } from "../src/shared/stages";
import { createFrontBattleState } from "../src/shared/front-combat";
import type { Renderer } from "../src/client/render";

vi.mock("../src/client/standard-trooper", () => ({
  loadStandardTrooper: async () => {},
}));
vi.mock("../src/client/progression-weapons", () => ({
  loadProgressionWeapons: async () => {},
}));

const stages = [
  { name: "ST1", kinds: ["crawler", "ant"] },
  {
    name: "HARROW分岐",
    kinds: ["crawler", "spitter", "harrow"],
    plan: HARROW_BRANCH,
  },
  {
    name: "FRONT",
    kinds: ["crawler", "spitter", "hornet", "boss"],
    front: true,
  },
];

it.each(stages)("$name GPU準備と描画範囲の復元", async (stage) => {
  const { kinds, plan, front } = stage;
  vi.stubGlobal("requestAnimationFrame", (fn: () => void) => setTimeout(fn, 0));
  vi.stubGlobal("cancelAnimationFrame", clearTimeout);
  try {
    const world = createWorld("viewport-resize", 1, 1);
    world.campaignPlan = plan;
    if (front) world.front = createFrontBattleState();
    addPlayer(world, "one");
    let viewport = new T.Vector4(0, 0, 844, 390);
    let scissor = viewport.clone();
    let scissorTest = false;
    const renderer = {
      info: { programs: [] },
      compileAsync: vi.fn(async () => {}),
      getViewport: vi.fn((out: T.Vector4) => out.copy(viewport)),
      getScissor: vi.fn((out: T.Vector4) => out.copy(scissor)),
      getScissorTest: vi.fn(() => scissorTest),
      setViewport: vi.fn(
        (...args: [T.Vector4] | [number, number, number, number]) => {
          viewport =
            args[0] instanceof T.Vector4
              ? args[0].clone()
              : new T.Vector4(...(args as [number, number, number, number]));
        },
      ),
      setScissor: vi.fn(
        (...args: [T.Vector4] | [number, number, number, number]) => {
          scissor =
            args[0] instanceof T.Vector4
              ? args[0].clone()
              : new T.Vector4(...(args as [number, number, number, number]));
        },
      ),
      setScissorTest: vi.fn((enabled: boolean) => {
        scissorTest = enabled;
      }),
      render: vi.fn(),
      getContext: () => ({
        SYNC_GPU_COMMANDS_COMPLETE: 1,
        TIMEOUT_EXPIRED: 2,
        WAIT_FAILED: 3,
        fenceSync: () => ({}),
        flush: () => {},
        clientWaitSync: () => 1,
        deleteSync: () => {},
      }),
    };
    const structures = new Map(
      ["crawler", "ant", "spitter", "hornet", "harrow", "boss"].map((kind) => [
        kind,
        { batch: { group: new T.Group() }, load: vi.fn(async () => {}) },
      ]),
    );
    const ready = VIEW_MAPS.map(() => ({ state: "ready", error: "" }));
    const view = {
      renderer,
      scene: new T.Scene(),
      camera: new T.PerspectiveCamera(),
      structures,
      spawnEffects: { preparationRoots: [] },
      bastion: { preparationRoots: [], load: async () => {} },
      mapAssets: { status: ready, distantStatus: ready, select: () => {} },
      players: new Map([["one", { userData: { trooper: {} } }]]),
      render: vi.fn(),
    } as unknown as Renderer;

    await prepareBattle(
      view,
      world,
      "one",
      () => false,
      (_, status) => {
        if (!status.stage.includes(`GPU 1/${kinds.length}`)) return;
        viewport = new T.Vector4(0, 0, 1280, 720);
        scissor = viewport.clone();
      },
    );

    expect(viewport.toArray()).toEqual([0, 0, 1280, 720]);
    expect(scissor.toArray()).toEqual([0, 0, 1280, 720]);
    expect(scissorTest).toBe(false);
    for (const [kind, motion] of structures)
      expect(motion.load).toHaveBeenCalledTimes(kinds.includes(kind) ? 1 : 0);
    expect(renderer.render).toHaveBeenCalledTimes(kinds.length + 1);
  } finally {
    vi.unstubAllGlobals();
  }
});
