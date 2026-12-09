import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) =>
  readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

// Leading hypothesis (not confirmed on the reporter's device): an app added from
// a sortie page without the manifest may lack the manifest's landscape/fullscreen
// settings and stop at the portrait start gate. These tests only pin the HTML and
// manifest values: both entry pages reference the same landscape fullscreen manifest.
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
