import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

// Workers の1ファイル上限に合わせる。GLBの再出力・間引きは行わない。
// .gz はサーバーが自動展開し事前保存のハッシュも変わるため、バイナリとして扱う。
export function prepareLobbySoldiers(root) {
  for (const id of ["m1", "f1"]) {
    const file = join(root, "assets-src/lobby-v20b", id + "-standard.glb");
    const target = join(root, "public/assets/lobby", id + "-v20b.glb.bin");
    const packed = gzipSync(readFileSync(file));
    if (packed.length > 25 * 1024 * 1024)
      throw new Error("ロビー兵士の配信サイズ超過: " + id);
    if (!existsSync(target) || !readFileSync(target).equals(packed))
      writeFileSync(target, packed);
  }
}
