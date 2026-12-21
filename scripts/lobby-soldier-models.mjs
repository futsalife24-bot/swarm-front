import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

// Workers の1ファイル上限に合わせる。GLBの再出力・間引きは行わない。
// .gz はサーバーが自動展開し事前保存のハッシュも変わるため、バイナリとして扱う。
export function prepareLobbySoldier(root) {
  const file = join(root, "assets-src/lobby-v20b/m1-standard.glb");
  const lobby = join(root, "public/assets/lobby");
  const name = "m1-v20b.glb.bin";
  // Vite は public を一括コピーする。以前の生成物が残っていれば配信に混ぜない。
  const stale = readdirSync(lobby).find((f) => f.endsWith("-v20b.glb.bin") && f !== name);
  if (stale) throw new Error("旧ロビー生成物を public/assets/lobby から退避してください: " + stale);
  const target = join(lobby, name);
  const packed = gzipSync(readFileSync(file));
  if (packed.length > 25 * 1024 * 1024)
    throw new Error("ロビー兵士の配信サイズ超過: m1");
  if (!existsSync(target) || !readFileSync(target).equals(packed))
    writeFileSync(target, packed);
}
