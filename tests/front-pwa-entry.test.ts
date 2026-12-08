import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) =>
  readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

// Android Chrome installs the app from whichever page is open. A page without
// the manifest becomes a browser-framed shortcut that cannot open in landscape
// and therefore always stops at the portrait start gate.
describe("PWAの入口ページ", () => {
  const manifest = JSON.parse(read("public/manifest.webmanifest"));

  it("manifestは横向き全画面で、どの入口から入れても同じアプリになる", () => {
    expect(manifest).toMatchObject({
      display: "fullscreen",
      orientation: "landscape",
      start_url: "./",
      scope: "./",
    });
  });

  it.each(["index.html", "front.html"])(
    "%s は同じmanifestを参照する",
    (page) => {
      const html = read(page);
      const links = [
        ...html.matchAll(/<link\b[^>]*\brel="manifest"[^>]*>/g),
      ].map((match) => /\bhref="([^"]+)"/.exec(match[0])?.[1]);
      expect(links).toEqual(["%BASE_URL%manifest.webmanifest"]);
    },
  );
});
