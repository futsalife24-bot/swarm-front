import {
  SUPPLY_GRANTS,
  weeklySupplyTickets,
} from "../src/shared/supply-grants";
import { japanDay, japanWeek } from "../src/shared/calendar";
import { preservesGrowthSave } from "../src/shared/growth-save-guard";
import { addsRefusedGear, gearLedgerProblem } from "../src/shared/gear-ledger";
import { validGoalProgress } from "../src/shared/sortie-set";
import {
  namesNextBuddy,
  validBuddyProgress,
  type BuddyProgress,
} from "../src/shared/buddy-progression";
import {
  NEXT_BUDDY_SCREEN,
  RELOAD_MESSAGE,
  RELOAD_STATUS,
  SCREEN_HEADER,
  screenVersion,
} from "../src/shared/screen-version";
import { validWeaponGrowth } from "../src/shared/weapon-growth";
import type { Weapon } from "../src/shared/defs";
import { beginDefense, type DefenseSave } from "../src/shared/daily-rewards";
import {
  recordWeekly,
  claimWeekly,
  WEEKLY_MISSIONS,
  type WeeklyProgress,
} from "../src/shared/weekly-missions";

export const cloudReply = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
/** 新しいバディの名前を読めない古い画面からの要求か。 */
export const outdatedScreen = (req: Request) =>
  screenVersion(req.headers.get(SCREEN_HEADER)) < NEXT_BUDDY_SCREEN;
export const reloadReply = () =>
  cloudReply({ error: RELOAD_MESSAGE, reload: true }, RELOAD_STATUS);
/** 保存のどこかに新しいバディの名前があるか。以前の画面はこの保存を「形式が不正」と読む。 */
function holdsNextBuddy(save: Record<string, unknown>) {
  const buddies = save.buddies as BuddyProgress | undefined;
  const goal = save.goal as { buddy?: unknown } | undefined;
  return namesNextBuddy([
    ...Object.keys(buddies?.owned ?? {}),
    ...(buddies?.draws ?? []).map((draw) => draw.buddyId),
    goal?.buddy,
  ]);
}
export async function cloudHash(value: string) {
  return Array.from(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)),
    ),
    (n) => n.toString(16).padStart(2, "0"),
  ).join("");
}
export async function cloudBody(req: Request) {
  if (!req.headers.get("Content-Type")?.startsWith("application/json"))
    throw Error("JSONが必要です");
  const reader = req.body?.getReader();
  if (!reader) throw Error("保存データがありません");
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > 1_048_576) {
      await reader.cancel();
      throw Error("保存データは1MBまでです");
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, at);
    at += chunk.length;
  }
  return JSON.parse(new TextDecoder().decode(bytes)) as Record<string, unknown>;
}
// The vault is a backup, not an authority proving legitimately earned equipment.
export function validCloudSave(
  value: unknown,
): value is Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const s = value as Record<string, unknown>;
  if (s.buddies !== undefined && !validBuddyProgress(s.buddies)) return false;
  if (s.goal !== undefined && !validGoalProgress(s.goal)) return false;
  if (gearLedgerProblem(s)) return false;
  const growth = s.survival as Record<string, number> | undefined;
  if (
    growth &&
    (!Number.isFinite(growth.bestSeconds) ||
      growth.bestSeconds < 0 ||
      growth.bestSeconds > 3601 ||
      ![
        growth.bestKills,
        growth.runs,
        growth.weapons,
        growth.highestClearedStage,
      ].every((n) => Number.isSafeInteger(n) && n >= 0) ||
      growth.highestClearedStage > 25)
  )
    return false;
  for (const key of ["inventory", "pending"]) {
    if (
      !Array.isArray(s[key]) ||
      (s[key] as unknown[]).some(
        (w) => !w || typeof w !== "object" || !validWeaponGrowth(w as Weapon),
      )
    )
      return false;
  }
  return (
    s.version === 2 &&
    s.mode === "normal" &&
    !!s.missions &&
    typeof s.missions === "object" &&
    !Array.isArray(s.missions) &&
    ["inventory", "pending", "soldiers", "receipts"].every((k) =>
      Array.isArray(s[k]),
    ) &&
    ["coins", "points", "materials", "powder", "serial"].every(
      (k) => Number.isSafeInteger(s[k]) && Number(s[k]) >= 0,
    )
  );
}
interface Vault {
  credential: string;
  version: number;
  updatedAt: number;
  save: Record<string, unknown>;
  lastMutation: string;
  protectedVersion?: number;
  daily?: { day: string; run: string; startedAt: number };
  /**
   * Which supply account consumed this vault's one-time initial grant:
   * "cloud" = the vault-bound account, "legacy:<id>" = a migrated device account.
   * Survives saves; disappears only with the whole vault (see supply-vault.ts).
   */
  supplyGrant?: string;
  supplyEarned?: number;
  supplyClearDay?: string;
}
interface VaultStorage {
  get<T>(key: string): Promise<T | undefined>;
  put(key: string, value: unknown): Promise<void>;
  deleteAll(): Promise<void>;
}
/** Store the bounded save as one atomic SQLite row, avoiding KV's per-value limit. */
export function sqlVaultStorage(storage: DurableObjectStorage): VaultStorage {
  storage.sql.exec(
    "CREATE TABLE IF NOT EXISTS player_vault (id INTEGER PRIMARY KEY CHECK(id = 1), payload TEXT NOT NULL)",
  );
  return {
    async get<T>() {
      const row = storage.sql
        .exec<{ payload: string }>(
          "SELECT payload FROM player_vault WHERE id = 1",
        )
        .toArray()[0];
      return row ? (JSON.parse(row.payload) as T) : undefined;
    },
    async put(_key, value) {
      storage.sql.exec(
        "INSERT INTO player_vault (id, payload) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET payload = excluded.payload",
        JSON.stringify(value),
      );
    },
    async deleteAll() {
      storage.sql.exec("DELETE FROM player_vault");
    },
  };
}
export async function playerVault(
  req: Request,
  storage: VaultStorage,
  initialize = false,
  now = Date.now(),
) {
  const action = new URL(req.url).pathname.split("/").pop();
  const token = req.headers.get("Authorization")?.replace(/^Bearer /, "") ?? "";
  if (!/^[a-f0-9]{64}$/.test(token))
    return cloudReply({ error: "引き継ぎコードを確認してください" }, 401);
  const credential = await cloudHash(token);
  let state = await storage.get<Vault>("vault");
  if (initialize) {
    if (state) return cloudReply({ error: "既に作成されています" }, 409);
    const body = await cloudBody(req);
    if (!validCloudSave(body.save))
      return cloudReply({ error: "通常プレイの保存が必要です" }, 400);
    // 比べる現行保存が無いので、受け付けない記録は1件でもあれば断る。
    if (addsRefusedGear({}, body.save))
      return cloudReply(
        { error: "端末からは追加できない受領記録が含まれています" },
        400,
      );
    const pending = body.save.weeklyPending;
    if (
      pending !== undefined &&
      (!Array.isArray(pending) ||
        pending.length > 128 ||
        !pending.every(
          (id) =>
            typeof id === "string" &&
            (body.save as Record<string, unknown[]>).receipts.includes(id),
        ))
    )
      return cloudReply({ error: "週間実績の形式が不正です" }, 400);
    const weekly = body.save.weekly as WeeklyProgress | undefined;
    const week = japanWeek(now);
    if (
      weekly !== undefined &&
      (!weekly ||
        typeof weekly !== "object" ||
        !/^\d{4}-\d{2}-\d{2}$/.test(weekly.week) ||
        weekly.week > week ||
        ![weekly.campaign, weekly.defense, weekly.claimed].every(
          (items) =>
            Array.isArray(items) &&
            items.every((id) => typeof id === "string") &&
            new Set(items).size === items.length,
        ) ||
        weekly.campaign.length > 10 ||
        weekly.defense.length > 3 ||
        weekly.claimed.some(
          (id) => !WEEKLY_MISSIONS.some((mission) => mission.id === id),
        ))
    )
      return cloudReply(
        { error: "週間ミッションの記録と日付を確認してください" },
        400,
      );
    // Recreating a cloud backup must retain this week's progress and claims.
    // Only old weeks expire; queued offline wins are merged below exactly once.
    let initial = {
      ...body.save,
      weekly: weekly?.week === week ? weekly : undefined,
    } as {
      coins: number;
      weekly?: WeeklyProgress;
    } & Record<string, unknown>;
    let earned = 0,
      clearDay: string | undefined;
    const day = japanDay(now);
    for (const run of (pending ?? []) as string[]) {
      if (initial.weekly?.campaign.includes(run)) continue;
      const before = initial.weekly?.campaign.length ?? 0;
      initial = recordWeekly(initial, "campaign", run, now);
      if ((initial.weekly?.campaign.length ?? 0) > before) {
        earned += SUPPLY_GRANTS.weeklyClear;
      }
      if (clearDay !== day) {
        earned += SUPPLY_GRANTS.dailyFirstClear;
        clearDay = day;
      }
    }
    initial.weeklyPending = [];
    state = {
      credential,
      version: 1,
      updatedAt: now,
      save: initial,
      supplyEarned: earned,
      supplyClearDay: clearDay,
      lastMutation: "",
    };
    await storage.put("vault", state);
  } else if (!state || state.credential !== credential) {
    return cloudReply({ error: "引き継ぎコードを確認してください" }, 401);
  }
  if (!state) return cloudReply({ error: "保存がありません" }, 404);
  // 何も変えずに断る。古い画面は「未送信」のまま待ち、再読み込みのあとで続きから同期する。
  if (
    !initialize &&
    action !== "delete" &&
    outdatedScreen(req) &&
    holdsNextBuddy(state.save)
  )
    return reloadReply();
  const result = () =>
    cloudReply({
      version: state!.version,
      updatedAt: state!.updatedAt,
      save: state!.save,
      serverNow: now,
      day: japanDay(now),
      week: japanWeek(now),
      daily: state!.daily ?? null,
    });
  if (initialize || req.method === "GET") return result();
  if (action === "delete" && req.method === "POST") {
    await storage.deleteAll();
    return cloudReply({ ok: true });
  }
  if (req.method !== "POST")
    return cloudReply({ error: "操作が違います" }, 405);
  const body = await cloudBody(req);
  if (action === "daily") {
    if (typeof body.run !== "string" || !/^[a-zA-Z0-9-]{16,80}$/.test(body.run))
      return cloudReply({ error: "作戦IDが不正です" }, 400);
    if (state.daily?.run === body.run) return result();
    if (state.daily?.day === japanDay(now)) {
      return cloudReply(
        { error: "今日の挑戦権は使用済みです", daily: state.daily },
        409,
      );
    }
    if (body.day !== japanDay(now))
      return cloudReply(
        { error: "日付が更新されました。確認し直してください" },
        409,
      );
    if (body.version !== state.version)
      return cloudReply(
        { error: "別端末の進行が更新されています", conflict: true },
        409,
      );
    if (
      (state.save.result as { choice?: string } | undefined)?.choice ===
      "pending"
    )
      return cloudReply({ error: "戦果の受取りを完了してください" }, 409);
    const rng = () =>
      crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296;
    const granted = beginDefense(
      state.save as unknown as DefenseSave,
      japanDay(now),
      body.run,
      rng,
    );
    state.save = recordWeekly(
      granted as DefenseSave & { coins: number },
      "defense",
      body.run,
      now,
    ) as unknown as Record<string, unknown>;
    state.daily = { day: japanDay(now), run: body.run, startedAt: now };
    state.version++;
    state.protectedVersion = state.version;
    state.updatedAt = now;
    await storage.put("vault", state);
    return result();
  }
  if (action === "weekly") {
    if (body.version !== state.version)
      return cloudReply(
        { error: "別端末の進行が更新されています", conflict: true },
        409,
      );
    if (typeof body.id !== "string")
      return cloudReply({ error: "ミッションを選んでください" }, 400);
    const previousClaimed =
      (state.save.weekly as WeeklyProgress | undefined)?.week === japanWeek(now)
        ? (state.save.weekly as WeeklyProgress).claimed.includes(body.id)
        : false;
    state.save = claimWeekly(
      state.save as { coins: number; weekly?: WeeklyProgress },
      body.id,
      now,
    );
    if (!previousClaimed)
      state.supplyEarned =
        (state.supplyEarned ?? 0) + weeklySupplyTickets(body.id);
    state.version++;
    state.protectedVersion = state.version;
    state.updatedAt = now;
    await storage.put("vault", state);
    return result();
  }
  if (
    action !== "save" ||
    !validCloudSave(body.save) ||
    typeof body.mutation !== "string" ||
    !/^[a-f0-9-]{36}$/.test(body.mutation)
  )
    return cloudReply({ error: "保存形式が不正です" }, 400);
  if (state.lastMutation === body.mutation) {
    // A later daily/weekly grant can advance the vault without replacing this ID.
    // Never acknowledge the old payload as if it contained that newer reward.
    if (state.version !== Number(body.version) + 1)
      return cloudReply(
        {
          error:
            "保存後に別端末の報酬が更新されました。保存を比較してください。",
          conflict: true,
        },
        409,
      );
    return result();
  }
  if (!Number.isSafeInteger(body.version) || body.version !== state.version)
    return cloudReply(
      {
        error: "別端末の進行が更新されています",
        conflict: true,
        version: state.version,
        updatedAt: state.updatedAt,
      },
      409,
    );
  // Conflict resolution may change the CAS version, but must retain the version
  // on which this device's progress was based. Reject rollback across a reward.
  if (
    (state.protectedVersion ?? 0) > 0 &&
    (!Number.isSafeInteger(body.basisVersion) ||
      Number(body.basisVersion) < state.protectedVersion! ||
      Number(body.basisVersion) > state.version)
  )
    return cloudReply(
      {
        error:
          "別端末で防衛・週間報酬が更新されています。報酬を守るため上書きできません。保存を比較してクラウドを採用してください。",
        conflict: true,
      },
      409,
    );
  const pending = body.save.weeklyPending;
  if (!preservesGrowthSave(state.save, body.save))
    return cloudReply(
      {
        error:
          "武器成長・生存戦果が新しい端末で更新されています。クラウドを採用してください。",
        conflict: true,
      },
      409,
    );
  if (addsRefusedGear(state.save, body.save))
    return cloudReply(
      {
        error: "端末からは追加できない受領記録が含まれています",
        conflict: true,
      },
      409,
    );
  const receivedReceipts = body.save.receipts as unknown[];
  if (
    pending !== undefined &&
    (!Array.isArray(pending) ||
      pending.length > 128 ||
      !pending.every(
        (id) => typeof id === "string" && receivedReceipts.includes(id),
      ))
  )
    return cloudReply({ error: "週間実績の形式が不正です" }, 400);
  let incoming = { ...body.save, weekly: state.save.weekly } as {
    coins: number;
    weekly?: WeeklyProgress;
  } & Record<string, unknown>;
  const day = japanDay(now);
  for (const run of (pending ?? []) as string[]) {
    if (!(state.save.receipts as unknown[]).includes(run)) {
      const before =
        incoming.weekly?.week === japanWeek(now)
          ? incoming.weekly.campaign.length
          : 0;
      incoming = recordWeekly(incoming, "campaign", run, now);
      if ((incoming.weekly?.campaign.length ?? 0) > before) {
        state.supplyEarned =
          (state.supplyEarned ?? 0) + SUPPLY_GRANTS.weeklyClear;
      }
      if (state.supplyClearDay !== day) {
        state.supplyEarned =
          (state.supplyEarned ?? 0) + SUPPLY_GRANTS.dailyFirstClear;
        state.supplyClearDay = day;
      }
    }
  }
  incoming.weeklyPending = [];
  const defenseChanged =
    state.daily &&
    JSON.stringify(state.save.dailyDefense) !==
      JSON.stringify(incoming.dailyDefense);
  state.save = incoming;
  state.version++;
  if (defenseChanged) state.protectedVersion = state.version;
  state.updatedAt = now;
  state.lastMutation = body.mutation;
  // Keep the admission separate from uploaded progress, so a save rollback cannot
  // buy another attempt. A delayed retry can still fetch the already granted item.
  await storage.put("vault", state);
  return result();
}

/**
 * Called by a vault-bound supply account (see supply-vault.ts) to prove the
 * vault credential and consume the vault's one-time initial supply grant.
 * `claim` is "cloud" for the vault's own account or "legacy:<id>" when a
 * pre-existing device account (which already received its grant) migrates in.
 * Repeating the same "cloud" claim stays granted, so a lost write is retryable.
 */
export async function vaultSupplyGrant(req: Request, storage: VaultStorage) {
  const token = req.headers.get("Authorization")?.replace(/^Bearer /, "") ?? "";
  if (!/^[a-f0-9]{64}$/.test(token))
    return cloudReply({ error: "引き継ぎコードを確認してください" }, 401);
  const state = await storage.get<Vault>("vault");
  if (!state || state.credential !== (await cloudHash(token)))
    return cloudReply({ error: "引き継ぎコードを確認してください" }, 401);
  const body = await cloudBody(req);
  const claim = body.claim;
  if (
    typeof claim !== "string" ||
    (claim !== "cloud" && !/^legacy:[a-f0-9]{32}$/.test(claim))
  )
    return cloudReply({ error: "指定が不正です" }, 400);
  if (!state.supplyGrant) {
    state.supplyGrant = claim;
    await storage.put("vault", state);
  }
  return cloudReply({
    grant: claim === "cloud" && state.supplyGrant === "cloud",
  });
}

/** Daily cap counted only from authenticated requests (see cloudRateCount). */
export const AUTHENTICATED_DAILY_CAP = 20000;
/** Per-address request window enforced at the Worker entry (see Gate). */
export const PER_ADDRESS_PER_MINUTE = 60;

/**
 * Rate-limit key for a client address. IPv6 clients usually own a whole /64,
 * so every address inside one /64 shares a single key.
 */
export function clientAddress(ip: string) {
  if (!ip.includes(":")) return ip;
  const [head, tail = ""] = ip.toLowerCase().split("%")[0].split("::");
  const left = head ? head.split(":") : [];
  const right = ip.includes("::") && tail ? tail.split(":") : [];
  // Expand "::" so the first four 16-bit groups are always the /64 prefix.
  const groups = ip.includes("::")
    ? [
        ...left,
        ...Array(Math.max(0, 8 - left.length - right.length)).fill("0"),
        ...right,
      ]
    : left;
  return (
    groups
      .slice(0, 4)
      .map((g) => (parseInt(g, 16) || 0).toString(16))
      .join(":") + "::/64"
  );
}

interface RateState {
  day: string;
  total: number;
}
const rateState = async (storage: DurableObjectStorage, day: string) => {
  const saved = await storage.get<RateState>("cloud-rate");
  return saved?.day === day ? saved : { day, total: 0 };
};

/**
 * Creation admission (new vault / new supply account). This is the only stage
 * that stops when the authenticated daily cap is reached: unauthenticated
 * requests are already rejected by the account, authenticated ones continue.
 */
export async function cloudAdmission(
  req: Request,
  storage: DurableObjectStorage,
  now = Date.now(),
) {
  const day = japanDay(now);
  const key = await cloudHash(
    clientAddress(req.headers.get("CF-Connecting-IP") ?? "local"),
  );
  if ((await rateState(storage, day)).total >= AUTHENTICATED_DAILY_CAP)
    return cloudReply(
      { error: "本日の新規作成は混雑のため停止中です。翌日お試しください" },
      429,
    );
  const saved = await storage.get<{
    day: string;
    count: number;
    clients: Record<string, number>;
  }>("cloud-admission");
  const state = saved?.day === day ? saved : { day, count: 0, clients: {} };
  if (state.count >= 100 || (state.clients[key] ?? 0) >= 5)
    return cloudReply({ error: "作成回数の上限です。翌日お試しください" }, 429);
  state.count++;
  state.clients[key] = (state.clients[key] ?? 0) + 1;
  await storage.put("cloud-admission", state);
  return cloudReply({ ok: true });
}

/**
 * Count one request that an account object has already authenticated.
 * Never rejects: reaching the cap only closes creation (cloudAdmission).
 * Writes stop once the cap is reached, so a flood cannot grow storage writes.
 */
export async function cloudRateCount(
  storage: DurableObjectStorage,
  now = Date.now(),
) {
  const state = await rateState(storage, japanDay(now));
  if (state.total < AUTHENTICATED_DAILY_CAP) {
    state.total++;
    await storage.put("cloud-rate", state);
  }
  return cloudReply({
    total: state.total,
    saturated: state.total >= AUTHENTICATED_DAILY_CAP,
  });
}

/** Whether an account response proves the credential was accepted. */
export const authenticatedResponse = (status: number) =>
  status !== 401 && status !== 429 && status < 500;

/** Internal only; no public route is exposed. */
export async function vaultSupplyProgress(req: Request, storage: VaultStorage) {
  const token = req.headers.get("Authorization")?.replace(/^Bearer /, "") ?? "";
  if (!/^[a-f0-9]{64}$/.test(token))
    return cloudReply({ error: "引き継ぎコードを確認してください" }, 401);
  const state = await storage.get<Vault>("vault");
  if (!state || state.credential !== (await cloudHash(token)))
    return cloudReply({ error: "引き継ぎコードを確認してください" }, 401);
  return cloudReply({
    earned: state.supplyEarned ?? 0,
    missions: state.save.missions,
  });
}
