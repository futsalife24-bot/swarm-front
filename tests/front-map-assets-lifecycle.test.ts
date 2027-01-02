import { expect, it, vi } from "vitest";
import * as T from "three";
import { MapAssets } from "../src/client/map-assets";

function model() {
  const scene = new T.Group();
  const texture = new T.Texture();
  const material = new T.MeshStandardMaterial({ map: texture });
  const geometry = new T.BoxGeometry();
  scene.add(new T.Mesh(geometry, material));
  return { scene, geometry, material, texture };
}

function loaderFor(
  assets: MapAssets,
  loadAsync: (url: string) => Promise<{ scene: T.Group }>,
) {
  (assets as unknown as { loader: { loadAsync: typeof loadAsync } }).loader = {
    loadAsync,
  };
}

it("releases the previous map's distant scenery when switching maps", async () => {
  const assets = new MapAssets(new T.Scene());
  const near = model();
  const distant = model();
  const geometryDisposed = vi.spyOn(distant.geometry, "dispose");
  const materialDisposed = vi.spyOn(distant.material, "dispose");
  const textureDisposed = vi.spyOn(distant.texture, "dispose");
  let distantLoads = 0;
  let nearLoads = 0;
  loaderFor(assets, async (url) => ({
    scene: url.includes("distant_")
      ? distantLoads++ === 0
        ? distant.scene
        : model().scene
      : nearLoads++ === 0
        ? near.scene
        : model().scene,
  }));

  assets.select(0);
  await vi.waitFor(() => expect(assets.distantStatus[0].state).toBe("ready"));
  expect(assets.distantGroups[0].children).toHaveLength(1);

  assets.select(1, false);
  expect(assets.distantGroups[0].children).toHaveLength(0);
  expect(assets.distantStatus[0].state).toBe("idle");
  expect(geometryDisposed).toHaveBeenCalledOnce();
  expect(materialDisposed).toHaveBeenCalledOnce();
  expect(textureDisposed).toHaveBeenCalledOnce();

  assets.select(0);
  await vi.waitFor(() => expect(assets.distantStatus[0].state).toBe("ready"));
  expect(distantLoads).toBe(2);
  expect(assets.distantGroups[0].children).toHaveLength(1);
});

it("disposes distant scenery that finishes loading after a map switch", async () => {
  const assets = new MapAssets(new T.Scene());
  const distant = model();
  const geometryDisposed = vi.spyOn(distant.geometry, "dispose");
  const current = model();
  const currentGeometryDisposed = vi.spyOn(current.geometry, "dispose");
  let finishDistant!: (value: { scene: T.Group }) => void;
  loaderFor(assets, (url) =>
    url.includes("distant_0")
      ? new Promise((resolve) => {
          finishDistant = resolve;
        })
      : url.includes("distant_1")
        ? Promise.resolve({ scene: current.scene })
        : Promise.resolve({ scene: model().scene }),
  );

  assets.select(0);
  assets.select(1);
  await vi.waitFor(() => expect(assets.distantStatus[1].state).toBe("ready"));
  finishDistant({ scene: distant.scene });
  await vi.waitFor(() => expect(assets.distantStatus[0].state).toBe("idle"));
  expect(assets.distantGroups[0].children).toHaveLength(0);
  expect(geometryDisposed).toHaveBeenCalledOnce();
  expect(assets.distantGroups[1].children).toHaveLength(1);
  expect(currentGeometryDisposed).not.toHaveBeenCalled();
});

it("keeps a deferred revisit idle even if the first A finishes after A → B → A", async () => {
  const assets = new MapAssets(new T.Scene());
  const old = model();
  const disposed = [old.geometry, old.material, old.texture].map((resource) =>
    vi.spyOn(resource, "dispose"),
  );
  let loads = 0;
  loaderFor(assets, async (url) => {
    if (!url.includes("distant_")) return model();
    return ++loads === 1 ? old : model();
  });

  assets.select(0);
  assets.select(1, false);
  assets.select(0, false);
  await Promise.resolve();
  expect(assets.distantGroups[0].children).toHaveLength(0);
  expect(assets.distantStatus[0].state).toBe("idle");
  for (const dispose of disposed) expect(dispose).toHaveBeenCalledOnce();

  assets.select(0, true, false);
  expect(loads).toBe(1);
  assets.select(0);
  assets.select(0);
  await Promise.resolve();
  expect(loads).toBe(2);
  expect(assets.distantStatus[0].state).toBe("ready");
  expect(assets.distantGroups[0].children).toHaveLength(1);
});

it.each(["resolve", "reject"])(
  "ignores a late %s from A after its replacement has loaded",
  async (outcome) => {
    const assets = new MapAssets(new T.Scene());
    const old = model();
    const current = model();
    const oldDispose = vi.spyOn(old.geometry, "dispose");
    const currentDispose = vi.spyOn(current.geometry, "dispose");
    let finish!: () => void;
    let loads = 0;
    loaderFor(assets, (url) => {
      if (!url.includes("distant_0")) return Promise.resolve(model());
      if (++loads > 1) return Promise.resolve(current);
      return new Promise((resolve, reject) => {
        finish = () =>
          outcome === "resolve" ? resolve(old) : reject(new Error("stale"));
      });
    });

    assets.select(0);
    assets.select(1, false);
    assets.select(0);
    await Promise.resolve();
    expect(loads).toBe(2);
    expect(assets.distantStatus[0].state).toBe("ready");
    finish();
    await Promise.resolve();
    await Promise.resolve();
    expect(assets.distantStatus[0]).toEqual({ state: "ready", error: "" });
    expect(assets.distantGroups[0].children).toHaveLength(1);
    expect(assets.distantGroups[0].children[0]).toBe(current.scene);
    expect(currentDispose).not.toHaveBeenCalled();
    expect(oldDispose).toHaveBeenCalledTimes(outcome === "resolve" ? 1 : 0);
  },
);
