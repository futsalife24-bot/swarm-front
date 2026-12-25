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
