import fs from "node:fs";
import path from "node:path";

const unique = (items) => [...new Set(items)].sort();
const matches = (text, pattern) =>
  [...text.matchAll(pattern)].map((match) => match[1]);
function section(text, start, end) {
  const first = text.indexOf(start),
    last = text.indexOf(end, first + start.length);
  if (first < 0 || last < 0)
    throw new Error(`Runtime asset catalog source changed: ${start}`);
  return text.slice(first, last);
}
function one(text, pattern, label) {
  const values = matches(text, pattern);
  if (values.length !== 1)
    throw new Error(`Runtime asset catalog source changed: ${label}`);
  return values[0];
}
/** Only current loader references; never enumerate all of public/. */
export function collectCurrentAssetPacks(root) {
  const source = (file) => fs.readFileSync(path.join(root, file), "utf8");
  const motion = source("src/client/enemy-motion-assets.ts");
  const trooper = source("src/client/standard-trooper.ts");
  const weapon = source("src/client/weapon-model-url.ts");
  if (
    !weapon.includes('"realism-v2"') ||
    !weapon.includes('"unique-v1"') ||
    !weapon.includes("assets/weapons/${directory}/${model}_${rarity}.glb")
  )
    throw new Error("Weapon loader layout changed");
  const actors = [
    `assets/characters/${one(trooper, /(swarm-soldier-mo20261222\.glb\?v=[a-f0-9]+)/g, "soldier")}`,
    ...matches(motion, /"(assets\/enemies\/[^"\n]+\.glb(?:\?[^"\n]+)?)"/g),
    one(
      source("src/client/bastion-view.ts"),
      /"(assets\/enemies\/bastion[^"\n]+\.glb\?rev=[a-f0-9]+)"/g,
      "bastion",
    ),
  ];
  if (actors.length !== 11)
    throw new Error("Enemy motion catalog changed; review current actors");
  const buddies = matches(
    source("src/client/buddy-assets.ts"),
    /file: "([a-z0-9-]+\.glb)"/g,
  ).map((file) => `assets/buddy/${file}`);
  // 2026-12-02 試作3体（ヒトミ／シズク／ツギホ）は肖像webpが未配置。登録だけの肖像は
  // 事前保存に含めない（配置されれば自動で入る）。GLBは必ず実在を要求する。
  const buddyPortraits = matches(
    source("src/client/buddy-assets.ts"),
    /portrait: "([^"\n]+\.webp)"/g,
  )
    .map((file) => `assets/buddy/portraits/${file}`)
    .filter((file) => fs.existsSync(path.join(root, "public", file)));
  if (buddies.length !== 7 || unique(buddies).length !== 7)
    throw new Error("Buddy asset catalog changed; review adopted models");
  const originalWeapons = ["rifle", "shotgun", "rocket"];
  const uniqueWeapons = [
    "smg",
    "slug",
    "heavy",
    "sniper",
    "laser",
    "grenade",
    "sticky",
    "kick",
    "medic",
  ];
  const weapons = [...originalWeapons, ...uniqueWeapons].flatMap((kind) =>
    Array.from(
      { length: 5 },
      (_, rarity) =>
        `assets/weapons/${originalWeapons.includes(kind) ? "realism-v2" : "unique-v1"}/${kind}_${rarity}.glb`,
    ),
  );
  const audio = source("src/client/audio.ts");
  const levels = section(audio, "const LEVELS", "const BASE");
  const keys = matches(levels, /^  (\w+): /gm);
  if (keys.length < 25) throw new Error("Combat sound catalog changed");
  const soundBase = (name) =>
    one(
      audio,
      new RegExp("const " + name + " = `[^`]*?(assets/audio/[^`]+)`;", "g"),
      name,
    );
  const se = keys.map(
    (key) =>
      (key !== "impact" &&
      ["impactShell", "impactHard", "impactSoft"].includes(key)
        ? soundBase("AR_HIT")
        : ["rifle", "rocket", "rocketBurst"].includes(key)
          ? soundBase("SE_V2")
          : key === "shotgun"
            ? soundBase("SELECTED")
            : soundBase("BASE")) +
      key +
      ".wav",
  );
  const soldier = source("src/client/soldier-voice.ts");
  const voices = matches(
    section(soldier, "export const SOLDIER_VOICES", "export type SoldierClip"),
    /id: "([^"]+)"/g,
  ).map(
    (id) =>
      one(soldier, /SOLDIER_PATH = "([^"]+)"/g, "soldier voice path") +
      id +
      ".wav",
  );
  const anomaly = source("src/client/anomaly-voice.ts");
  const profiles = [
    ...matches(
      section(anomaly, "export const ANOMALY_VOICES", "} as const"),
      /^  (\w+): \{/gm,
    ),
    ...matches(
      section(anomaly, "export const ANOMALY_VOICE_PROFILES", "} as const"),
      /^  "([^"]+)": \{/gm,
    ),
  ];
  const anomalyBase = one(
    anomaly,
    /ANOMALY_VOICE_PATH = "([^"]+)"/g,
    "anomaly voice path",
  );
  const anomalyVoices = profiles.flatMap((id) =>
    [0, 1].map((variant) => `${anomalyBase}${id}-${variant}.wav`),
  );
  const upgrade = source("src/shared/front-upgrades.ts");
  const ids = matches(
    section(
      upgrade,
      "export const FRONT_UPGRADE_CATALOG",
      "export interface FrontUpgradeOffer",
    ),
    /id: "([a-z-]+)"/g,
  );
  const fusions = matches(
    section(upgrade, "export const FRONT_FUSION_IDS", "] as const"),
    /"([a-z-]+)"/g,
  );
  const upgradeUi = source("src/client/front-upgrade-ui.ts");
  const atlas = section(upgradeUi, "const atlasIds", "const icon");
  const atlasCount = Number(
    one(atlas, /FRONT_FUSION_IDS\.slice\(0, (\d+)\)/g, "fusion atlas count"),
  );
  const atlasIds = new Set([
    ...matches(atlas, /"([a-z-]+)"/g),
    ...fusions.slice(0, atlasCount),
  ]);
  if (!upgradeUi.includes("rebuild/upgrades/${id}.png"))
    throw new Error("Upgrade icon layout changed");
  const tradeoffIds = matches(
    section(
      source("src/shared/front-tradeoffs.ts"),
      "export const FRONT_TRADEOFFS",
      "\n} as const;",
    ),
    /^  "?([a-z-]+)"?:/gm,
  );
  if (tradeoffIds.length !== 18)
    throw new Error("Tradeoff icon catalog changed");
  const cardArt = source("src/client/survival-card-art.ts");
  const artIds = new Set(matches(cardArt, /^  "([a-z-]+)":/gm));
  const artFiles = matches(cardArt, /"(rebuild\/card-art\/[^"\n]+\.webp)"/g);
  if (artIds.size !== artFiles.length || !artFiles.length)
    throw new Error("Survival card art catalog changed");
  const layerIds = matches(
    section(
      cardArt,
      "export const SURVIVAL_CARD_LAYER_IDS = [",
      "] as const satisfies readonly FrontUpgradeId[];",
    ),
    /"([a-z-]+)"/g,
  );
  if (
    layerIds.length !== ids.length ||
    new Set(layerIds).size !== layerIds.length ||
    layerIds.some((id) => !ids.includes(id))
  )
    throw new Error("Survival card layers differ from the upgrade catalog");
  const layerFiles = layerIds.flatMap((id) =>
    ["bg", "mid", "fg"].map(
      (layer) => `rebuild/card-art/real34/${id}-${layer}.png`,
    ),
  );
  const cardFrames = matches(
    source("src/client/survival-card.css"),
    /url\("\/(rebuild\/card-art\/[^"\n]+\.webp)"\)/g,
  );
  if (cardFrames.length !== 2)
    throw new Error("Survival card frame catalog changed");
  if (
    !source("src/client/gear-weapon-list.ts").includes(
      'assets/ui/weapon-${locked ? "locked" : "unlocked"}.png',
    )
  )
    throw new Error("Gear icon layout changed");
  const icons = ids
    .filter((id) => !atlasIds.has(id) && !artIds.has(id))
    .map((id) => `rebuild/upgrades/${id}.png`);
  const ui = [
    one(
      source("src/client/home-screen.ts"),
      /(assets\/ui\/title-logo-v\d+\.png)/g,
      "title logo",
    ),
    one(
      source("src/client/home-screen.css"),
      /(assets\/ui\/title-atmosphere-v\d+\.png)/g,
      "title atmosphere",
    ),
    "assets/ui/weapon-locked.png",
    "assets/ui/weapon-unlocked.png",
    one(upgradeUi, /(rebuild\/upgrades\/fusion-atlas\.png)/g, "fusion atlas"),
    ...icons,
    ...tradeoffIds.map((id) => `rebuild/tradeoffs/${id}.png`),
    ...artFiles.flatMap((file) => [file, file.replace(".webp", "-thumb.webp")]),
    ...layerFiles,
    ...cardFrames,
  ];
  const mapSource = source("src/shared/stages.ts");
  const names = matches(
    section(mapSource, "export const MAPS", "\n];"),
    /^    name: "([^"]+)"/gm,
  );
  if (names.length !== 6)
    throw new Error("Map loader catalog changed; review map packs");
  const mapLoader = source("src/client/map-assets.ts");
  if (!mapLoader.includes("mapFiles.map[assetIndex]"))
    throw new Error("Map loader catalog source changed");
  const mapFiles = JSON.parse(source("src/client/assets/map-files.json"));
  if (
    mapFiles.map.length !== names.length ||
    mapFiles.distant.length !== names.length - 1 ||
    mapFiles.defense.length !== names.length
  )
    throw new Error("Map count differs from the downloadable map catalog");
  const maps = names.map((label, index) => ({
    id: `map-${index}`,
    label: `${label}（進撃）`,
    description:
      "通常・高台ルート共通。遠景を含みます。音楽は別の任意保存です。",
    urls: [
      mapFiles.map[index],
      ...(mapFiles.distant[index] ? [mapFiles.distant[index]] : []),
    ],
  }));
  const survival = [
    {
      id: "map-survival-0",
      label: `生存：${names[0]}`,
      description: "現行の新規生存で使う戦場素材です。",
      urls: [mapFiles.defense[0]],
    },
  ];
  const bgm = source("src/client/bgm.ts");
  const music = unique([
    ...matches(
      section(bgm, "export const MAP_MUSIC", "] as const"),
      /"([^"]+)"/g,
    ),
    ...matches(
      section(bgm, "export type MusicTrack", "type MusicWorld"),
      /"([^"]+)"/g,
    ),
  ]);
  const movies = matches(
    source("src/client/encounter-film-files.ts"),
    /"(assets\/encounters\/[^"\n]+\.mp4\?v=[a-f0-9]+)"/g,
  );
  const html = source("index.html");
  const lobby = matches(
    source("lobby.html") + "\n" + source("src/client/lobby/scene.js"),
    /"\/?(assets\/lobby\/[a-z0-9-]+\.(?:glb(?:\.bin)?|webp))"/g,
  );
  // ロビーのバディ34体（合計約223MB）は共通データへ混ぜず、任意パックに閉じる。
  // 名簿は buddyCast.js の file: が正本で、ここでは件数と重複だけを検証する。
  const lobbyBuddies = matches(
    source("src/client/lobby/buddyCast.js"),
    /file: "([a-z0-9-]+\.glb)"/g,
  ).map((file) => `assets/lobby-buddy/${file}`);
  if (lobbyBuddies.length !== 34 || unique(lobbyBuddies).length !== 34)
    throw new Error("Lobby buddy catalog changed; review the 34 buddies");
  // 待機モーション（1体約20KB）は本体と同じ任意パックへ入れる。
  const lobbyBuddyIdles = matches(
    source("src/client/lobby/buddyCast.js"),
    /idle: "([a-z0-9-]+\.glb)"/g,
  ).map((file) => `assets/lobby-buddy-idle/${file}`);
  if (lobbyBuddyIdles.length !== 28 || unique(lobbyBuddyIdles).length !== 28)
    throw new Error("Lobby buddy idle catalog changed; review the 28 idles");
  const webmanifest = one(
    html,
    /rel="manifest" href="%BASE_URL%([^"]+)"/g,
    "webmanifest",
  );
  const install = JSON.parse(source(`public/${webmanifest}`));
  const shell = unique([
    webmanifest,
    ...matches(html, /href="%BASE_URL%([^"\n]+\.png)"/g),
    ...install.icons.map((icon) => icon.src),
    ...matches(source("src/client/media-session.ts"), /\}([^`\s]+\.png)`/g),
    one(
      source("src/client/playtest.css"),
      /(assets\/fonts\/[^\s")]+\.ttf)/g,
      "font",
    ),
  ]);
  const images = unique(
    [...shell, ...lobby, ...buddyPortraits, ...ui].filter((url) =>
      /\.(?:png|webp|jpe?g)(?:\?|$)/i.test(url),
    ),
  );
  if (!layerFiles.every((url) => images.includes(url)))
    throw new Error("Survival card layers are missing from the image pack");
  return [
    {
      id: "app",
      label: "ゲーム本体",
      description:
        "この版の画面・プログラム・表示設定。共通データと一緒に保存します。",
      urls: shell,
    },
    {
      id: "common",
      label: "共通データ",
      description: "現行の兵士・ANOMALY・武器・戦闘音・必要な画面素材。",
      urls: unique([
        ...lobby,
        ...actors,
        ...buddies,
        ...buddyPortraits,
        ...weapons,
        ...se,
        ...voices,
        ...anomalyVoices,
        ...ui,
      ]),
    },
    {
      id: "images",
      label: "カードなどの画像",
      description:
        "三択カード102層・カード枠・アイコン・ロビー背景などの画像だけを保存。",
      optional: true,
      urls: images,
    },
    ...maps,
    ...survival,
    {
      id: "bgm",
      label: "音楽（任意）",
      description: "メニュー・全マップの現行BGM。戦闘データには含みません。",
      optional: true,
      urls: music.map((track) => `assets/audio/bgm-v1/${track}.mp3`),
    },
    {
      id: "lobby-buddies",
      label: "ロビーのバディ（任意）",
      description:
        "ロビーで切り替えられるバディ34体のモデル。選択した1体だけ読み込むため、保存しなくても表示できます。",
      optional: true,
      urls: [...lobbyBuddies, ...lobbyBuddyIdles],
    },
    {
      id: "movies",
      label: "会敵ムービー（任意）",
      description: "レポートから開く現行10本。戦闘には不要です。",
      optional: true,
      urls: movies,
    },
  ];
}
