// 管制AI・兵士ボイスの任意ダウンロード用パックを作る。
// 原本: assets-src/voice-<set>-<voice>-v<N>/*.{wav,mp3}（公開物には含めない）
// 出力: public/assets/voice-packs/<role>-voice-<voice>-v<PACK>.bin と
//       src/client/control-voice-pack-catalog.ts（容量・SHA-256・収録本数）
// 使い方: node scripts/build-voice-packs.mjs [ffmpegのパス]
//   ffmpeg は引数 → 環境変数 FFMPEG → PATH の順に探す。
// パック形式（SFVP v1）:
//   "SFVP" | u8 形式版(1) | 3バイト0 | u32LE 目次JSONの長さ | 目次JSON(UTF-8) | 音声データ
//   目次: { format: 1, voice, version, codec: "mp3", clips: [{ key, offset, length }] }
//   offset は音声データ先頭からのバイト位置。key は "voice-<set>-<voice>-v<N>/<台詞ID>"。
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { ENEMY_REPORT_COMMENTARY } from "../src/client/enemy-report-commentary.ts";
import {
  LMF_CONTROL_VOICES,
  LMF_SOLDIER_VOICES,
} from "../src/client/lmf-voices.ts";

const run = promisify(execFile);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SOURCE = path.join(root, "assets-src");
const OUTPUT = path.join(root, "public", "assets", "voice-packs");
const CATALOG = path.join(
  root,
  "src",
  "client",
  "control-voice-pack-catalog.ts",
);
const ORIGINAL_VOICES = ["hiromi", "hiyori", "yoko"];
const ORIGINAL_PACK_VERSION = 7;
const LMF_CONTROL_PACK_VERSION = 2;
const LMF_PACK_VERSION = 1;
const RASERU_PACK_VERSION = 3;
const RASERU_REPLACED_KEY = "voice-control-raseru-v1/enemy-report-calyx";
const NIKORASU_PACK_VERSION = 3;
const NIKORASU_REPLACED_KEY =
  "voice-control-nikorasu-v1/report-calyx-form-a-short";
const MAX_PACK_BYTES = 25 * 1024 * 1024;
// 容量上限に近い声では、追加する解説だけ音声向けの低ビットレートにする。
const COMMENTARY_BITRATES = { raseru: 40, ryua: 32, monshitto: 32 };
const SORTIE_LINES = new Set(
  JSON.parse(
    fs.readFileSync(
      new URL("./voice-sortie-lines.json", import.meta.url),
      "utf8",
    ),
  ),
);
/** 出撃中の管制ボイスに焼き込む無線音（mid）。 */
const RADIO_MID = {
  lowHz: 300,
  highHz: 3400,
  compressorThreshold: 0.125,
  compressorRatio: 3,
  compressorAttackMs: 10,
  compressorReleaseMs: 80,
  driveDb: 2,
  limiter: 0.95,
  noiseSeconds: 0.09,
  noiseDb: -14,
  noiseSeed: 949,
};
const SAMPLE_RATE = 44100;
/** 声の台詞向け: モノラル 44.1kHz・MP3 64kbps（全ブラウザの decodeAudioData で展開できる形式）。 */
const encodeArgs = (bitrate) => [
  "-ac",
  "1",
  "-ar",
  String(bitrate < 64 ? SAMPLE_RATE / 2 : SAMPLE_RATE),
  "-c:a",
  "libmp3lame",
  "-b:a",
  `${bitrate}k`,
  "-map_metadata",
  "-1",
  "-id3v2_version",
  "0",
];

const ffmpeg = process.argv[2] || process.env.FFMPEG || "ffmpeg";
const temp = fs.mkdtempSync(path.join(os.tmpdir(), "swarm-voice-pack-"));

function radioFilters() {
  const p = RADIO_MID;
  const band = `highpass=f=${p.lowHz},lowpass=f=${p.highHz}`;
  const compressor = `acompressor=threshold=${p.compressorThreshold}:ratio=${p.compressorRatio}:attack=${p.compressorAttackMs}:release=${p.compressorReleaseMs}`;
  const speech = `[0:a]aformat=sample_rates=${SAMPLE_RATE}:channel_layouts=mono,${band},${compressor},volume=${p.driveDb}dB,alimiter=limit=${p.limiter}:level=false:latency=1[speech]`;
  const noise = `anoisesrc=color=white:sample_rate=${SAMPLE_RATE}:duration=${p.noiseSeconds}:seed=${p.noiseSeed},${band},volume=${p.noiseDb}dB,asplit=2[head][tail]`;
  return [
    "-filter_complex",
    `${speech};${noise};[head][speech][tail]concat=n=3:v=0:a=1[radio]`,
    "-map",
    "[radio]",
  ];
}

async function encode(file, radio, bitrate = 64) {
  const out = path.join(
    temp,
    `${createHash("sha1").update(file).digest("hex")}.mp3`,
  );
  await run(ffmpeg, [
    "-hide_banner",
    "-loglevel",
    "error",
    "-y",
    "-i",
    file,
    ...(radio ? radioFilters() : []),
    ...encodeArgs(bitrate),
    out,
  ]);
  return fs.readFileSync(out);
}

async function pool(items, size, work) {
  const results = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: size }, async () => {
      while (next < items.length) {
        const index = next++;
        results[index] = await work(items[index]);
      }
    }),
  );
  return results;
}

/** 差し替え対象を除き、旧版のクリップがすべて一致することを確認する。 */
function compatiblePrevious(file, clips, encoded, addedClips, excludedKey) {
  const previous = fs.readFileSync(path.join(OUTPUT, file));
  const dataStart = 12 + previous.readUInt32LE(8);
  const index = JSON.parse(previous.toString("utf8", 12, dataStart));
  const newAudio = new Map(clips.map(({ key }, i) => [key, encoded[i]]));
  if (index.clips.length + addedClips !== clips.length)
    throw Error(`既存台詞の本数が一致しません: ${file}`);
  if (
    excludedKey &&
    (!newAudio.has(excludedKey) ||
      !index.clips.some(({ key }) => key === excludedKey))
  )
    throw Error(`差し替え対象が見つかりません: ${file} ${excludedKey}`);
  for (const { key, offset, length } of index.clips) {
    if (key === excludedKey) continue;
    const start = dataStart + offset;
    if (!newAudio.get(key)?.equals(previous.subarray(start, start + length)))
      throw Error(`既存台詞が一致しません: ${file} ${key}`);
  }
  return {
    url: `assets/voice-packs/${file}`,
    sha256: createHash("sha256").update(previous).digest("hex"),
  };
}

const catalog = [];
const packSpecs = [
  ...ORIGINAL_VOICES.map((voice) => ({
    voice,
    role: "control",
    sets: "control|tutorial",
    version: ORIGINAL_PACK_VERSION,
    previousVersion: 6,
    optional: false,
  })),
  ...LMF_CONTROL_VOICES.map((voice) => ({
    voice,
    role: "control",
    sets: "control",
    version:
      voice === "raseru"
        ? RASERU_PACK_VERSION
        : voice === "nikorasu"
          ? NIKORASU_PACK_VERSION
          : LMF_CONTROL_PACK_VERSION,
    previousVersion: voice === "nikorasu" ? LMF_CONTROL_PACK_VERSION : 1,
    optional: true,
  })),
  ...LMF_SOLDIER_VOICES.map((voice) => ({
    voice,
    role: "soldier",
    sets: "soldier",
    version: LMF_PACK_VERSION,
    optional: true,
  })),
];
try {
  fs.mkdirSync(OUTPUT, { recursive: true });
  for (const {
    voice,
    role,
    sets: sourceSets,
    version,
    previousVersion,
    optional,
  } of packSpecs) {
    const folders = fs
      .readdirSync(SOURCE, { withFileTypes: true })
      .filter(
        (d) =>
          d.isDirectory() &&
          new RegExp(`^voice-(${sourceSets})-${voice}-v\\d+$`).test(d.name),
      )
      .map((d) => d.name)
      .sort();
    if (optional && !folders.length) {
      console.warn(`原本フォルダがないためスキップ: ${role}-voice-${voice}`);
      continue;
    }
    const sources = folders.flatMap((folder) =>
      fs
        .readdirSync(path.join(SOURCE, folder))
        .filter((name) => /\.(wav|mp3)$/i.test(name))
        .sort()
        .map((name) => ({
          key: `${folder}/${name.slice(0, -4)}`,
          file: path.join(SOURCE, folder, name),
        })),
    );
    if (!sources.length)
      throw Error(`原本ファイルがありません: ${role}-voice-${voice}`);
    if (new Set(sources.map(({ key }) => key)).size !== sources.length)
      throw Error(
        `拡張子を除いた台詞名が重複しています: ${role}-voice-${voice}`,
      );
    const commentaryKeys = new Set();
    if (role === "control") {
      const sourceKeys = new Set(sources.map(({ key }) => key));
      for (const anomaly of Object.keys(ENEMY_REPORT_COMMENTARY)) {
        const key = `voice-control-${voice}-v1/enemy-report-${anomaly}`;
        if (!sourceKeys.has(key)) throw Error(`解説の原本がありません: ${key}`);
        commentaryKeys.add(key);
      }
    }
    const radio = optional && role === "control";
    const encoded = await pool(sources, 8, (source) =>
      encode(
        source.file,
        radio &&
          SORTIE_LINES.has(
            source.key.split("/")[1].replace(/(?:-[ab])?(?:-short)?$/, ""),
          ),
        commentaryKeys.has(source.key) ? COMMENTARY_BITRATES[voice] : undefined,
      ),
    );
    let offset = 0;
    const clips = sources.map((s, i) => {
      const clip = { key: s.key, offset, length: encoded[i].length };
      offset += encoded[i].length;
      return clip;
    });
    const index = Buffer.from(
      JSON.stringify({
        format: 1,
        voice,
        version,
        codec: "mp3",
        clips,
      }),
      "utf8",
    );
    const header = Buffer.alloc(12);
    header.write("SFVP", 0, "ascii");
    header.writeUInt8(1, 4);
    header.writeUInt32LE(index.length, 8);
    const pack = Buffer.concat([header, index, ...encoded]);
    const file = `${role}-voice-${voice}-v${version}.bin`;
    if (pack.length > MAX_PACK_BYTES)
      throw Error(
        `音声パックが25 MiBを超えています: ${file} (${pack.length} bytes)`,
      );
    const nikorasuReplacement = voice === "nikorasu" && role === "control";
    const previous = previousVersion
      ? compatiblePrevious(
          `${role}-voice-${voice}-v${previousVersion}.bin`,
          clips,
          encoded,
          nikorasuReplacement ? 0 : commentaryKeys.size,
          nikorasuReplacement ? NIKORASU_REPLACED_KEY : undefined,
        )
      : undefined;
    const replaced =
      voice === "raseru" && role === "control"
        ? {
            ...compatiblePrevious(
              `control-voice-raseru-v${LMF_CONTROL_PACK_VERSION}.bin`,
              clips,
              encoded,
              0,
              RASERU_REPLACED_KEY,
            ),
            excludedKey: RASERU_REPLACED_KEY,
          }
        : nikorasuReplacement
          ? { ...previous, excludedKey: NIKORASU_REPLACED_KEY }
          : undefined;
    const destination = path.join(OUTPUT, file);
    if (!optional && fs.existsSync(destination)) {
      if (!pack.equals(fs.readFileSync(destination)))
        throw Error(
          `既存版と生成結果が一致しません。既存ファイルは保持します: ${file}`,
        );
    } else fs.writeFileSync(destination, pack);
    const sourceBytes = sources.reduce(
      (n, s) => n + fs.statSync(s.file).size,
      0,
    );
    const sets = Object.fromEntries(
      folders.map((folder) => [
        folder,
        sources.filter((s) => s.key.startsWith(`${folder}/`)).length,
      ]),
    );
    catalog.push({
      role,
      voice,
      url: `assets/voice-packs/${file}`,
      bytes: pack.length,
      sha256: createHash("sha256").update(pack).digest("hex"),
      clips: clips.length,
      sets,
      previous,
      replaced,
    });
    console.log(
      `${file}: ${clips.length} clips, ${(pack.length / 1048576).toFixed(2)} MiB (原本 ${(sourceBytes / 1048576).toFixed(1)} MiB)`,
    );
  }
  const body = catalog
    .map(
      (p) =>
        `  {\n    role: "${p.role}",\n    voice: "${p.voice}",\n    url: "${p.url}",\n    bytes: ${p.bytes},\n    sha256: "${p.sha256}",\n    clips: ${p.clips},\n    sets: ${JSON.stringify(p.sets)},\n${p.previous ? `    previous: ${JSON.stringify(p.previous)},\n` : ""}${p.replaced ? `    replaced: ${JSON.stringify(p.replaced)},\n` : ""}  },`,
    )
    .join("\n");
  const prettier = await import("prettier");
  fs.writeFileSync(
    CATALOG,
    await prettier.format(
      `// 自動生成: node scripts/build-voice-packs.mjs（手で編集しない）\n// 管制AI・兵士ボイスの任意ダウンロード用パック一覧。\nimport type { ControlVoiceId } from "./control-voice";\nimport type { LmfSoldierVoiceId } from "./lmf-voices";\nexport type ControlVoicePackEntry = (\n  | { role: "control"; voice: ControlVoiceId }\n  | { role: "soldier"; voice: LmfSoldierVoiceId }\n) & {\n  url: string;\n  bytes: number;\n  sha256: string;\n  clips: number;\n  sets: Record<string, number>;\n  previous?: { url: string; sha256: string };\n  replaced?: { url: string; sha256: string; excludedKey: string };\n};\nexport type VoicePackRole = ControlVoicePackEntry["role"];\nexport const CONTROL_VOICE_PACK_FORMAT = 1;\nexport const CONTROL_VOICE_PACKS: readonly ControlVoicePackEntry[] = [\n${body}\n];\n`,
      { parser: "typescript" },
    ),
  );
} finally {
  fs.rmSync(temp, { recursive: true, force: true });
}
