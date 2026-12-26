import { readFileSync } from "node:fs";
import vm from "node:vm";
import { expect, it, vi } from "vitest";

it("keeps the working shell when an update fetches HTTP 503", async () => {
  const scope = "https://game.example/swarm-front/";
  const entries = new Map([[scope, new Response("working shell")]]);
  const put = vi.fn(async (key: URL, response: Response) => {
    entries.set(String(key), response.clone());
  });
  const skipWaiting = vi.fn(async () => {});
  const handlers = new Map<string, (event: any) => void>();
  vm.runInNewContext(readFileSync("public/sw.js", "utf8"), {
    URL,
    Response,
    self: {
      registration: { scope },
      skipWaiting,
      addEventListener: (name: string, handler: (event: any) => void) =>
        handlers.set(name, handler),
    },
    caches: {
      open: async () => ({ put }),
    },
    fetch: async () => new Response("maintenance", { status: 503 }),
  });

  let installation: Promise<void> | undefined;
  handlers.get("install")!({
    waitUntil: (promise: Promise<void>) => {
      installation = promise;
    },
  });
  await expect(installation).rejects.toThrow();
  expect(await entries.get(scope)!.text()).toBe("working shell");
  expect(put).not.toHaveBeenCalled();
  expect(skipWaiting).not.toHaveBeenCalled();
});

it("keeps the old entry when a new hashed script returns HTTP 503", async () => {
  const scope = "https://game.example/swarm-front/";
  const oldHtml = '<script src="/swarm-front/assets/old.js"></script>';
  const newHtml = '<script src="/swarm-front/assets/new.js"></script>';
  const newScript = new URL("assets/new.js", scope).href;
  const entries = new Map([[scope, new Response(oldHtml)]]);
  const put = vi.fn(async (key: URL, response: Response) => {
    entries.set(String(key), response.clone());
  });
  const skipWaiting = vi.fn(async () => {});
  const handlers = new Map<string, (event: any) => void>();
  vm.runInNewContext(readFileSync("public/sw.js", "utf8"), {
    URL,
    Response,
    self: {
      registration: { scope },
      skipWaiting,
      addEventListener: (name: string, handler: (event: any) => void) =>
        handlers.set(name, handler),
    },
    caches: { open: async () => ({ put }) },
    fetch: async (url: URL) =>
      String(url) === newScript
        ? new Response("maintenance", { status: 503 })
        : new Response(newHtml),
  });

  let installation: Promise<void> | undefined;
  handlers.get("install")!({
    waitUntil: (promise: Promise<void>) => {
      installation = promise;
    },
  });
  await expect(installation).rejects.toThrow();
  expect(await entries.get(scope)!.text()).toBe(oldHtml);
  expect(entries.has(newScript)).toBe(false);
  expect(skipWaiting).not.toHaveBeenCalled();
});

it("publishes the new entry after its linked script is cached", async () => {
  const scope = "https://game.example/swarm-front/";
  const html = '<script src="/swarm-front/assets/new.js"></script>';
  const newScript = new URL("assets/new.js", scope).href;
  const writes: string[] = [];
  const skipWaiting = vi.fn(async () => {});
  const handlers = new Map<string, (event: any) => void>();
  vm.runInNewContext(readFileSync("public/sw.js", "utf8"), {
    URL,
    Response,
    self: {
      registration: { scope },
      skipWaiting,
      addEventListener: (name: string, handler: (event: any) => void) =>
        handlers.set(name, handler),
    },
    caches: {
      open: async () => ({
        put: async (key: URL) => {
          writes.push(String(key));
        },
      }),
    },
    fetch: async (url: URL) =>
      new Response(String(url) === newScript ? "new script" : html),
  });

  let installation: Promise<void> | undefined;
  handlers.get("install")!({
    waitUntil: (promise: Promise<void>) => {
      installation = promise;
    },
  });
  await expect(installation).resolves.toBeUndefined();
  expect(writes).toEqual([newScript, scope]);
  expect(skipWaiting).toHaveBeenCalledOnce();
});
