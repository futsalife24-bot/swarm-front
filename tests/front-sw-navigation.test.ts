import { readFileSync } from "node:fs";
import vm from "node:vm";
import { expect, it, vi } from "vitest";

const scope = "https://game.example/swarm-front/";
const worker = readFileSync("public/sw.js", "utf8");

function navigationWithServerError(cached: boolean, status = 503) {
  const handlers = new Map<string, (event: any) => void>();
  const cache = new Map<string, Response>();
  if (cached) cache.set(scope, new Response("saved game"));
  const put = vi.fn(async (key: string, response: Response) => {
    cache.set(String(key), response.clone());
  });
  vm.runInNewContext(worker, {
    URL,
    Response,
    self: {
      registration: { scope },
      addEventListener: (name: string, handler: (event: any) => void) =>
        handlers.set(name, handler),
    },
    caches: {
      open: async () => ({
        match: async (key: string) => cache.get(String(key))?.clone(),
        put,
      }),
    },
    fetch: async () => new Response("maintenance", { status }),
  });
  let result: Promise<Response> | undefined;
  handlers.get("fetch")!({
    request: { method: "GET", mode: "navigate", url: scope },
    respondWith: (response: Promise<Response>) => {
      result = response;
    },
  });
  return { response: result!, put };
}

it("opens the saved game when navigation receives HTTP 503", async () => {
  const { response, put } = navigationWithServerError(true);
  const result = await response;
  expect(result.status).toBe(200);
  expect(await result.text()).toBe("saved game");
  expect(put).not.toHaveBeenCalled();
});

it("preserves the HTTP error when no saved game exists", async () => {
  const { response, put } = navigationWithServerError(false);
  const result = await response;
  expect(result.status).toBe(503);
  expect(await result.text()).toBe("maintenance");
  expect(put).not.toHaveBeenCalled();
});

it("does not replace an access denial with the saved game", async () => {
  const { response, put } = navigationWithServerError(true, 403);
  const result = await response;
  expect(result.status).toBe(403);
  expect(await result.text()).toBe("maintenance");
  expect(put).not.toHaveBeenCalled();
});
