/**
 * 初回起動のデータ保存の選択（2026-11-28）の単体テスト。
 * 配置先: tests/first-launch-download.test.ts（新規ファイル）
 * DOM を使う本体（first-launch-download.ts）は scripts/check-first-launch-download.mjs で確認し、
 * ここではサイズ集計の純粋関数と選択フラグの永続化だけを固定する。
 */
import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import {
  downloadSetBytes,
  selectedAssets,
  type DownloadAsset,
  type DownloadManifest,
} from "../src/client/asset-download";
import {
  clearTutorialSession,
  hasSeen,
  markSeen,
} from "../src/client/tutorial-flags";

const asset = (url: string, body = "data"): DownloadAsset => ({
  url,
  bytes: Buffer.byteLength(body),
  sha256: createHash("sha256").update(body).digest("hex"),
});
const manifest: DownloadManifest = {
  version: 1,
  revision: "a".repeat(64),
  packs: [
    {
      id: "app",
      label: "ゲーム本体",
      description: "説明",
      assets: [asset("index.html", "12345")],
    },
    {
      id: "common",
      label: "共通データ",
      description: "説明",
      assets: [
        asset("assets/characters/swarm-soldier.glb", "1234567"),
        asset("assets/a.wav", "12"),
      ],
    },
    {
      id: "bgm",
      label: "BGM",
      description: "説明",
      optional: true,
      assets: [asset("assets/bgm.mp3", "123")],
    },
  ],
};

describe("初回起動の保存サイズ", () => {
  it("推奨は app と common の合計、すべては全パックの合計", () => {
    expect(downloadSetBytes(manifest, new Set(["app", "common"]))).toBe(
      5 + 7 + 2,
    );
    expect(
      downloadSetBytes(manifest, new Set(manifest.packs.map((p) => p.id))),
    ).toBe(5 + 7 + 2 + 3);
  });
  it("パック間で重なるファイルは二重に数えない", () => {
    const overlapping: DownloadManifest = {
      ...manifest,
      packs: [
        ...manifest.packs,
        {
          id: "extra",
          label: "追加",
          description: "説明",
          assets: [asset("index.html", "12345")],
        },
      ],
    };
    expect(downloadSetBytes(overlapping, new Set(["app", "extra"]))).toBe(5);
    expect(selectedAssets(overlapping, new Set(["app", "extra"]))).toHaveLength(
      1,
    );
  });
});

describe("初回起動の選択フラグ", () => {
  it("ftue:download-choice を記録すると、再表示の判定が消える", () => {
    clearTutorialSession();
    const values = new Map<string, string>();
    const store = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => void values.set(key, value),
    };
    // first-launch-download.ts の FIRST_LAUNCH_DOWNLOAD_FLAG と同じキー。
    expect(hasSeen("ftue:download-choice", store)).toBe(false);
    expect(markSeen("ftue:download-choice", store)).toBe(true);
    expect(hasSeen("ftue:download-choice", store)).toBe(true);
  });
});
