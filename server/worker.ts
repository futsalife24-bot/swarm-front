import {
  FRONT_PREVIOUS_BASE_IDS,
  FRONT_ELEMENT_IDS,
  FRONT_V2_UPGRADE_IDS,
  createFrontUpgradeState,
  type FrontUpgradeId,
} from "../src/shared/front-upgrades";
import { createFrontRun as createLegacyFrontRun } from "../src/shared/front-legacy-run";
import { adminManifest, adminPage } from "./admin-page";
import {
  createFrontRun,
  stepFrontRun,
  chooseFrontUpgrade,
  chooseFrontTradeoff,
  chooseFrontTreasureBranch,
  frontTradeoffPending,
  rerollFrontRunOffer,
  getFrontRunView,
  frontTemporaryWeapons,
  frontDailySeed,
  forfeitFrontRunPlayer,
  type FrontRun,
  type FrontWeaponKind,
} from "../src/shared/front-run";
import { validFrontClearedStage } from "../src/shared/front-survival";
import { createFrontSurvivalWeapon } from "../src/shared/front-weapon";
import {
  validFrontSurvivalPlan,
  frontSurvivalPlanLoadout,
  type FrontSurvivalPlan,
} from "../src/shared/front-progression";
import {
  exportProjectAnalytics,
  forwardAnalytics,
  legacyEvent,
} from "./project-hub";
import {
  APPS,
  summary,
  appAnalytics,
  exportAppAnalytics,
  expireAppAnalytics,
  readEvent,
  countSwarmAnalytics,
  isSwarmAnalyticsKind,
  type Day,
} from "./app-analytics";
import {
  DEFAULT_PLAYER_NAME,
  CHAT_HISTORY_LIMIT,
  normalizePlayerName,
  normalizeChatText,
  type ChatMessage,
} from "../src/shared/social";
import { STAGES, stageFor, validStage } from "../src/shared/stages";
import { developerAuth } from "./developer-auth";
import {
  playerVault,
  sqlVaultStorage,
  cloudAdmission,
  cloudRateCount,
  cloudBody,
  cloudHash,
  cloudReply,
  clientAddress,
  authenticatedResponse,
  vaultSupplyGrant,
  vaultSupplyProgress,
  validCloudSave,
  PER_ADDRESS_PER_MINUTE,
} from "./player-vault";
import { supplyVault } from "./supply-vault";
import { DurableObject } from "cloudflare:workers";
import { RoomClock } from "./room-clock";
import { RoomNetworkTrace, RoomTraceEvent } from "./room-network-trace";
import {
  StateDelivery,
  deliverState,
  minimumSentEvent,
} from "./state-delivery";
import { creationAccess, turnstileAccess } from "./auth";
import { LIMITS, validBattleWeapon, type Weapon } from "../src/shared/defs";
import type { NewWeapon } from "../src/shared/progression";
import {
  addPlayer,
  createWorld,
  finish,
  neutral,
  retireEvents,
  start,
  step,
  validInput,
  type Input,
  type World,
} from "../src/shared/game";
import { StateDeltaSender } from "../src/shared/state-delta";
import {
  createBuddyBattleState,
  equipBattleBuddy,
  resetBuddyBudget,
  validBuddyEquipment,
  type BuddyEquipment,
} from "../src/shared/buddy-combat";
import { buddyWeaponLink } from "../src/shared/buddy-link";
import { isBuddyId, namesNextBuddy } from "../src/shared/buddy-progression";
import {
  NEXT_BUDDY_SCREEN,
  RELOAD_CLOSE,
  RELOAD_MESSAGE,
  SCREEN_HEADER,
  SCREEN_VERSION,
  screenVersion,
} from "../src/shared/screen-version";
import { encodeState, prepareState } from "../src/shared/state-wire";
import { encodeStateChunks } from "../src/shared/state-chunks";
import {
  roomOptions,
  availableRoomId,
  normalizeRoomId,
  visibleRooms,
  type DirectoryEntry,
  type RoomOptions,
} from "../src/shared/room-directory";

const CATENA_UPDATE_NOTICE =
  "連結型の表示が更新されています。画面を再読み込みして復帰してください";
const stageHasCatena = (stage: number) =>
  validStage(stage) &&
  STAGES[stage - 1].waves.some((wave) => wave.bosses.includes("worm"));
const roomHasCatena = (w: World) =>
  w.enemies.some((enemy) => (enemy.segments?.length ?? 0) > 7) ||
  (w.phase === "battle" &&
    !w.front &&
    stageFor(w).waves.some((wave) => wave.bosses.includes("worm")));

interface Env {
  ROOMS: DurableObjectNamespace<Room>;
  GATE: DurableObjectNamespace<Gate>;
  ALLOWED_ORIGINS?: string;
  ROOM_CREATION_KEY?: string;
  TURNSTILE_SECRET_KEY?: string;
  TURNSTILE_SITE_KEY?: string;
  DEVELOPER_PASSWORD_HASH?: string;
  PROJECT_HUB?: Fetcher;
  PROJECT_HUB_EXPORT_KEY?: string;
}
interface Member {
  buddy?: BuddyEquipment;
  frontSurvivalBuild?: 1;
  frontSurvivalPlan?: FrontSurvivalPlan;
  frontClearedStage?: number;
  frontGrowth?: 2 | 3;
  frontCatalog?: 2 | 3;
  frontOpening?: 2;
  frontSupportRewards?: 1;
  upgradePool?: FrontUpgradeId[];
  initialCards?: FrontUpgradeId[];
  id: string;
  token: string;
  name?: string;
  chatAt?: number;
  profileAt?: number;
  last: number;
  gone: number;
  weapons: Weapon[];
  edits?: number;
  ready?: boolean;
  readyGeneration?: number;
}
interface Saved {
  directory?: RoomOptions & { code: string; roomId: string };
  created: number;
  members: Member[];
  world: World | null;
  interrupted: boolean;
  paused?: boolean;
  resultExpiresAt?: number;
  stage?: number;
  messages?: ChatMessage[];
  preparationGeneration?: number;
  frontRun?: FrontRun;
}
const json = (body: unknown, status = 200) => Response.json(body, { status });
const secret = () => crypto.randomUUID().replaceAll("-", "");
/*
 * Supply/cloud request limits (F-17 H-2), in this order:
 * 1. Per-address window at the Worker entry (IPv6 grouped per /64), held by a
 *    per-address object, so one client cannot spend anyone else's allowance.
 * 2. The account object checks the credential.
 * 3. Only authenticated requests increase the shared daily counter. Reaching
 *    it stops creation only (cloudAdmission); authenticated play continues.
 */
const clientIp = (req: Request) =>
  req.headers.get("CF-Connecting-IP") ?? "local";
async function addressLimit(env: Env, scope: string, req: Request) {
  const key = await cloudHash(clientAddress(clientIp(req)));
  const res = await env.GATE.get(
    env.GATE.idFromName(`rate-address/${scope}/${key}`),
  ).fetch(new Request("https://internal/rate-address"));
  return res.ok ? null : res;
}
async function countAuthenticated(env: Env, counter: string, res: Response) {
  if (!authenticatedResponse(res.status)) return;
  try {
    await env.GATE.get(env.GATE.idFromName(counter)).fetch(
      new Request("https://internal/cloud-rate-count", { method: "POST" }),
    );
  } catch {
    // The account already committed; a lost count must not fail the request.
  }
}
export default {
  async fetch(req: Request, env: Env) {
    const u = new URL(req.url);
    if (u.pathname === "/api/project-hub/export")
      return exportProjectAnalytics(req, env.GATE, env.PROJECT_HUB_EXPORT_KEY);
    // Separate collection CORS: this never opens authentication or gameplay APIs.
    const collect = /^\/api\/analytics\/collect\/(lmfdb|katamon|mayoi)$/.exec(
      u.pathname,
    );
    if (collect) {
      const app = APPS.find((a) => a.id === collect[1]);
      const from = req.headers.get("Origin");
      if (!app?.url || from !== new URL(app.url).origin)
        return json({ error: "接続元が許可されていません" }, 403);
      const headers = {
        "Access-Control-Allow-Origin": from,
        Vary: "Origin",
        "Cache-Control": "no-store",
      };
      if (req.method === "OPTIONS")
        return new Response(null, {
          status: 204,
          headers: {
            ...headers,
            "Access-Control-Allow-Methods": "POST",
            "Access-Control-Allow-Headers": "Content-Type",
          },
        });
      if (req.method !== "POST")
        return new Response(null, { status: 405, headers });
      try {
        const body = await readEvent(req);
        if (env.PROJECT_HUB) {
          const response = await forwardAnalytics(
            env.PROJECT_HUB,
            req,
            app.id,
            body,
          );
          return new Response(response.body, {
            status: response.status,
            headers: { ...headers, "Content-Type": "application/json" },
          });
        }
        const gate = env.GATE.get(
          env.GATE.idFromName("app-analytics/" + app.id),
        );
        const response = await gate.fetch(
          new Request("https://internal/app-analytics-event", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "X-Client": req.headers.get("CF-Connecting-IP") ?? "local",
            },
            body: JSON.stringify(body),
          }),
        );
        return new Response(response.body, {
          status: response.status,
          headers: { ...headers, "Content-Type": "application/json" },
        });
      } catch {
        return Response.json(
          { error: "計測できませんでした" },
          { status: 400, headers },
        );
      }
    }
    // The deployed app and its API share one Worker origin.  Local development
    // still uses the explicitly configured Vite origins.
    const allowedOrigins = (env.ALLOWED_ORIGINS ?? "")
      .split(",")
      .filter(Boolean);
    const origin = req.headers.get("Origin");
    if (origin && origin !== u.origin && !allowedOrigins.includes(origin))
      return json({ error: "接続元が許可されていません" }, 403);
    if (req.method === "OPTIONS")
      return new Response(null, {
        headers: {
          "Access-Control-Allow-Origin":
            origin ?? allowedOrigins[0] ?? u.origin,
          "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
          "Access-Control-Allow-Headers": u.pathname.startsWith("/api/supply/")
            ? `Content-Type,Authorization,${SCREEN_HEADER}`
            : "Content-Type,X-Room-Creation-Key,X-Turnstile-Token",
          Vary: "Origin",
        },
      });
    let res: Response;
    const path = u.pathname.startsWith("/api/")
      ? u.pathname.slice(4)
      : u.pathname;
    if (u.pathname.startsWith("/api/supply/")) {
      if (!/^Bearer [a-f0-9]{64}$/.test(req.headers.get("Authorization") ?? ""))
        return cloudReply({ error: "補給認証を確認してください" }, 401);
      if (
        req.method !== "GET" &&
        (req.method !== "POST" ||
          !origin ||
          (origin !== u.origin && !allowedOrigins.includes(origin)))
      )
        return cloudReply({ error: "接続元と操作を確認してください" }, 403);
      try {
        // `cloud/<vault ID>` = vault-bound account (vault token); a bare ID is
        // a legacy device account, which can only be used or migrated.
        const match =
          /^\/supply\/(?:(cloud)\/)?([a-f0-9]{32})\/(initialize|status|receipts|daily|draw|ack|migrate)$/.exec(
            path,
          );
        if (
          !match ||
          (req.method === "GET") !==
            (match[3] === "status" || match[3] === "receipts") ||
          (match[1] === "cloud" && match[3] === "migrate")
        )
          return cloudReply({ error: "見つかりません" }, 404);
        const limited = await addressLimit(env, "supply", req);
        if (limited) return limited;
        const payload =
          req.method === "POST"
            ? JSON.stringify(await cloudBody(req))
            : undefined;
        const res = await env.GATE.get(
          env.GATE.idFromName(
            (match[1] ? "supply-cloud/" : "supply/") + match[2],
          ),
        ).fetch(
          new Request(
            match[1]
              ? `https://internal/supply-cloud/${match[2]}/${match[3]}`
              : `https://internal/supply/${match[2]}/${match[3]}`,
            {
              method: req.method,
              headers: {
                Authorization: req.headers.get("Authorization") ?? "",
                "Content-Type": "application/json",
                "CF-Connecting-IP": clientIp(req),
                [SCREEN_HEADER]: req.headers.get(SCREEN_HEADER) ?? "",
              },
              ...(payload === undefined ? {} : { body: payload }),
            },
          ),
        );
        await countAuthenticated(env, "supply-admission", res);
        return res;
      } catch {
        return cloudReply({ error: "補給を処理できませんでした" }, 400);
      }
    }
    if (u.pathname.startsWith("/api/cloud/")) {
      if (
        req.method !== "GET" &&
        (req.method !== "POST" || origin !== u.origin)
      )
        return cloudReply({ error: "接続元と操作を確認してください" }, 403);
      try {
        if (path === "/cloud/create" && req.method === "POST") {
          const limited = await addressLimit(env, "cloud", req);
          if (limited) return limited;
          const allowed = await env.GATE.get(
            env.GATE.idFromName("cloud-admission"),
          ).fetch(
            new Request("https://internal/cloud-admission", {
              headers: {
                "CF-Connecting-IP":
                  req.headers.get("CF-Connecting-IP") ?? "local",
              },
            }),
          );
          if (!allowed.ok) return allowed;
          const body = await cloudBody(req);
          if (!validCloudSave(body.save))
            return cloudReply({ error: "通常プレイの保存が必要です" }, 400);
          const id = secret(),
            token = secret() + secret();
          const result = await env.GATE.get(
            env.GATE.idFromName("cloud/" + id),
          ).fetch(
            new Request("https://internal/cloud-initialize", {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                Authorization: "Bearer " + token,
              },
              body: JSON.stringify(body),
            }),
          );
          if (!result.ok) return result;
          return cloudReply({
            ...((await result.json()) as object),
            code: `SF1-${id}-${token}`,
          });
        }
        const match =
          /^\/cloud\/([a-f0-9]{32})\/(save|daily|weekly|delete)$/.exec(path);
        if (!match || (req.method === "GET" && match[2] !== "save"))
          return cloudReply({ error: "見つかりません" }, 404);
        const limited = await addressLimit(env, "cloud", req);
        if (limited) return limited;
        const payload =
          req.method === "POST"
            ? JSON.stringify(await cloudBody(req))
            : undefined;
        const res = await env.GATE.get(
          env.GATE.idFromName("cloud/" + match[1]),
        ).fetch(
          new Request("https://internal/cloud/" + match[2], {
            method: req.method,
            headers: {
              Authorization: req.headers.get("Authorization") ?? "",
              "Content-Type": "application/json",
              [SCREEN_HEADER]: req.headers.get(SCREEN_HEADER) ?? "",
            },
            ...(payload === undefined ? {} : { body: payload }),
          }),
        );
        await countAuthenticated(env, "cloud-admission", res);
        return res;
      } catch {
        return cloudReply(
          {
            error:
              "クラウド保存を処理できません。通信・保存容量を確認してください",
          },
          400,
        );
      }
    }
    if (u.pathname === "/admin/manifest.webmanifest")
      return new Response(adminManifest, {
        headers: {
          "Content-Type": "application/manifest+json; charset=utf-8",
          "Cache-Control": "no-cache",
        },
      });
    if (u.pathname === "/admin/" || u.pathname === "/admin")
      return env.PROJECT_HUB
        ? Response.redirect(
            "https://project-hub.melosalife-24.workers.dev/",
            302,
          )
        : new Response(adminPage, {
            headers: {
              "Content-Type": "text/html; charset=utf-8",
              "Cache-Control": "no-store",
            },
          });
    if (path === "/analytics/event" && req.method === "POST") {
      if (env.PROJECT_HUB) {
        try {
          return await forwardAnalytics(
            env.PROJECT_HUB,
            req,
            "swarm-front",
            await legacyEvent(req),
          );
        } catch {
          return json({ ok: false }, 400);
        }
      }
      const gate = env.GATE.get(env.GATE.idFromName("analytics"));
      res = await gate.fetch(
        new Request("https://internal/analytics-event", req),
      );
    } else if (
      (path === "/developer/analytics" || path === "/developer/apps") &&
      req.method === "GET"
    ) {
      const auth = await env.GATE.get(
        env.GATE.idFromName("developer-access"),
      ).fetch(
        new Request("https://internal/api/developer/session", {
          headers: req.headers,
        }),
      );
      if (
        !auth.ok ||
        !((await auth.json()) as { authenticated?: boolean }).authenticated
      )
        res = json({ error: "認証が必要です" }, 401);
      else if (path === "/developer/apps") {
        const period = Number(u.searchParams.get("days") ?? "7");
        if (![1, 7, 30].includes(period))
          return json({ error: "期間が正しくありません" }, 400);
        const now = Date.now();
        const excludeAdmin = u.searchParams.get("excludeAdmin") ?? "0";
        if (!["0", "1"].includes(excludeAdmin))
          return json({ error: "集計対象が正しくありません" }, 400);
        const apps = await Promise.all(
          APPS.map(async (app) => {
            if (!app.url) return { ...app, status: "unconfigured" };
            try {
              const legacy = app.id === "swarm-front";
              const gate = env.GATE.get(
                env.GATE.idFromName(
                  legacy ? "analytics" : "app-analytics/" + app.id,
                ),
              );
              const r = await gate.fetch(
                new Request(
                  "https://internal/" +
                    (legacy ? "analytics-read" : "app-analytics-read") +
                    "?excludeAdmin=" +
                    excludeAdmin,
                  { headers: { "X-Developer-Verified": "1" } },
                ),
              );
              if (!r.ok) throw Error("read");
              const data = (await r.json()) as { days: Day[] };
              const recorded = data.days.filter(
                (d) => d.views > 0 || d.sorties > 0 || d.clears > 0,
              );
              return {
                ...app,
                status: data.days.length ? "active" : "pending",
                firstDate: recorded[0]?.date ?? null,
                ...summary(data.days, period, now),
              };
            } catch {
              return { ...app, status: "error" };
            }
          }),
        );
        res = json({
          apps,
          updatedAt: now,
          period,
          excludeAdmin: excludeAdmin === "1",
        });
      } else {
        const gate = env.GATE.get(env.GATE.idFromName("analytics"));
        res = await gate.fetch(
          new Request("https://internal/analytics-read", {
            headers: { "X-Developer-Verified": "1" },
          }),
        );
      }
    } else if (path.startsWith("/developer/"))
      res = await env.GATE.get(env.GATE.idFromName("developer-access")).fetch(
        req,
      );
    else if (path === "/health")
      res = json({
        ok: true,
        transport: "websocket",
        authority: "durable-object",
        screen: SCREEN_VERSION,
      });
    else if (path === "/turnstile-config")
      res = env.TURNSTILE_SITE_KEY
        ? json({ siteKey: env.TURNSTILE_SITE_KEY })
        : json({ error: "ルーム作成の準備中です" }, 503);
    else if (
      req.method === "GET" &&
      (path === "/rooms" || /^\/rooms\/(?:[0-9]{3}|[A-Fa-f0-9]{8})$/.test(path))
    ) {
      res = await env.GATE.get(env.GATE.idFromName("admission")).fetch(
        new Request(
          path === "/rooms"
            ? `https://internal/list${u.searchParams.get("ruleset") === "front-v1" ? "?ruleset=front-v1" : ""}`
            : `https://internal/resolve?id=${path.split("/")[2]}${u.searchParams.get("ruleset") === "front-v1" ? "&ruleset=front-v1" : ""}`,
          {
            headers: {
              "X-Client": req.headers.get("CF-Connecting-IP") ?? "local",
            },
          },
        ),
      );
    } else if (path === "/rooms" && req.method === "POST") {
      const local = ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname);
      const access = local
        ? await creationAccess(
            env.ROOM_CREATION_KEY,
            req.headers.get("X-Room-Creation-Key"),
          )
        : await turnstileAccess(
            env.TURNSTILE_SECRET_KEY,
            req.headers.get("X-Turnstile-Token"),
            req.headers.get("CF-Connecting-IP"),
          );
      if (access !== 200) {
        res = json(
          {
            error:
              access === 503
                ? "ルーム作成は現在利用できません"
                : local
                  ? "ローカル作成キーを確認してください"
                  : "人間確認を完了して、もう一度ルームを作成してください",
          },
          access,
        );
      } else {
        const invalidOptions = (error: string, status: number) => {
          const response = json({ error }, status);
          if (origin)
            response.headers.set("Access-Control-Allow-Origin", origin);
          response.headers.set("Vary", "Origin");
          response.headers.set("Cache-Control", "no-store");
          return response;
        };
        const raw = await req.text();
        if (raw.length > 512)
          return invalidOptions("部屋設定が長すぎます", 413);
        let options: RoomOptions;
        try {
          options = roomOptions(raw ? JSON.parse(raw) : {});
        } catch {
          return invalidOptions("部屋設定を確認してください", 400);
        }
        const gate = env.GATE.get(env.GATE.idFromName("admission"));
        const allowed = await gate.fetch(
          new Request("https://internal/create", {
            method: "POST",
            body: JSON.stringify(options),
            headers: {
              "X-Client": req.headers.get("CF-Connecting-IP") ?? "local",
            },
          }),
        );
        if (!allowed.ok) res = allowed;
        else {
          const { code, roomId } = (await allowed.json()) as {
            code: string;
            roomId: string;
          };
          await env.ROOMS.get(env.ROOMS.idFromName(code)).fetch(
            new Request("https://internal/init", {
              method: "POST",
              body: JSON.stringify({ ...options, code, roomId }),
            }),
          );
          res = json({ code, roomId });
        }
      }
    } else if (
      /^\/rooms\/[a-f0-9]{32}$/.test(path) &&
      req.headers.get("Upgrade")?.toLowerCase() === "websocket"
    ) {
      const gate = env.GATE.get(env.GATE.idFromName("admission"));
      const allowed = await gate.fetch(
        new Request("https://internal/connect", {
          headers: {
            "X-Client": req.headers.get("CF-Connecting-IP") ?? "local",
            "X-Room": path.split("/")[2],
          },
        }),
      );
      if (!allowed.ok) res = allowed;
      else
        res = await env.ROOMS.get(
          env.ROOMS.idFromName(path.split("/")[2]),
        ).fetch(req);
    } else res = json({ error: "見つかりません" }, 404);
    if (res.status === 101) return res;
    const out = new Response(res.body, res);
    if (path.startsWith("/rooms") || path.startsWith("/developer/"))
      out.headers.set("Cache-Control", "no-store");
    if (origin) out.headers.set("Access-Control-Allow-Origin", origin);
    out.headers.set("Vary", "Origin");
    return out;
  },
} satisfies ExportedHandler<Env>;
// One bounded admission object: persistent daily cap, per-address creation/connection windows.
export class Gate extends DurableObject<Env> {
  private analyticsClients = new Map<string, { at: number; count: number }>();
  private directoryQueries = new Map<string, { at: number; count: number }>();
  private addressWindow = { window: 0, count: 0 };
  async fetch(req: Request) {
    const internal = new URL(req.url).pathname;
    if (internal === "/app-analytics-export")
      return this.ctx.blockConcurrencyWhile(() =>
        exportAppAnalytics(req, this.ctx.storage),
      );
    if (
      internal === "/app-analytics-read" ||
      internal === "/app-analytics-event"
    ) {
      if (internal === "/app-analytics-event") {
        const now = Date.now(),
          key = req.headers.get("X-Client") ?? "local";
        for (const [id, entry] of this.analyticsClients)
          if (now - entry.at >= 60000) this.analyticsClients.delete(id);
        let entry = this.analyticsClients.get(key);
        if (!entry) {
          if (this.analyticsClients.size >= 1000)
            return json({ ok: false }, 429);
          entry = { at: now, count: 0 };
          this.analyticsClients.set(key, entry);
        }
        if (++entry.count > 60) return json({ ok: false }, 429);
      }
      return this.ctx.blockConcurrencyWhile(() =>
        appAnalytics(req, this.ctx.storage),
      );
    }
    if (internal === "/cloud-admission")
      return this.ctx.blockConcurrencyWhile(() =>
        cloudAdmission(req, this.ctx.storage),
      );
    if (internal === "/cloud-rate-count")
      return this.ctx.blockConcurrencyWhile(() =>
        cloudRateCount(this.ctx.storage),
      );
    if (internal === "/rate-address") {
      // One object per address key: an in-memory minute window, no storage
      // writes. A flooding client keeps its object alive, so the count holds.
      const window = Math.floor(Date.now() / 60000);
      if (this.addressWindow.window !== window)
        this.addressWindow = { window, count: 0 };
      if (++this.addressWindow.count > PER_ADDRESS_PER_MINUTE)
        return cloudReply(
          { error: "同期回数の上限です。端末の進行は保存されています" },
          429,
        );
      return cloudReply({ ok: true });
    }
    if (internal === "/cloud-supply-grant")
      return this.ctx.blockConcurrencyWhile(() =>
        vaultSupplyGrant(req, sqlVaultStorage(this.ctx.storage)),
      );
    if (internal === "/cloud-supply-progress")
      return this.ctx.blockConcurrencyWhile(() =>
        vaultSupplyProgress(req, sqlVaultStorage(this.ctx.storage)),
      );
    const legacySupply = /^\/supply\/([a-f0-9]{32})\/[a-z]+$/.exec(internal);
    if (legacySupply)
      return this.ctx.blockConcurrencyWhile(() =>
        supplyVault(
          req,
          sqlVaultStorage(this.ctx.storage),
          Date.now(),
          undefined,
          {
            legacyId: legacySupply[1],
            migrate: (vault, transfer) =>
              this.env.GATE.get(
                this.env.GATE.idFromName("supply-cloud/" + vault.id),
              ).fetch(
                new Request(
                  `https://internal/supply-cloud/${vault.id}/absorb`,
                  {
                    method: "POST",
                    headers: {
                      Authorization: "Bearer " + vault.token,
                      "Content-Type": "application/json",
                    },
                    body: JSON.stringify(transfer),
                  },
                ),
              ),
          },
        ),
      );
    const cloudSupply = /^\/supply-cloud\/([a-f0-9]{32})\/[a-z]+$/.exec(
      internal,
    );
    if (cloudSupply)
      return this.ctx.blockConcurrencyWhile(() =>
        supplyVault(
          req,
          sqlVaultStorage(this.ctx.storage),
          Date.now(),
          undefined,
          {
            progress: async () => {
              const response = await this.env.GATE.get(
                this.env.GATE.idFromName("cloud/" + cloudSupply[1]),
              ).fetch(
                new Request("https://internal/cloud-supply-progress", {
                  headers: {
                    Authorization: req.headers.get("Authorization") ?? "",
                  },
                }),
              );
              if (!response.ok) return response;
              return (await response.json()) as import("../src/shared/supply-grants").SupplyProgress;
            },
            open: async (claim) => {
              const granted = await this.env.GATE.get(
                this.env.GATE.idFromName("cloud/" + cloudSupply[1]),
              ).fetch(
                new Request("https://internal/cloud-supply-grant", {
                  method: "POST",
                  headers: {
                    Authorization: req.headers.get("Authorization") ?? "",
                    "Content-Type": "application/json",
                  },
                  body: JSON.stringify({ claim }),
                }),
              );
              if (!granted.ok) return granted;
              const result = (await granted.json()) as { grant: boolean };
              // Only a brand-new vault account passes creation admission; a
              // migrating legacy player already has an account.
              if (claim === "cloud") {
                const admission = await this.env.GATE.get(
                  this.env.GATE.idFromName("supply-admission"),
                ).fetch(
                  new Request("https://internal/cloud-admission", {
                    headers: { "CF-Connecting-IP": clientIp(req) },
                  }),
                );
                if (!admission.ok) return admission;
              }
              return { grant: result.grant === true };
            },
          },
        ),
      );
    if (internal === "/cloud-initialize" || internal.startsWith("/cloud/"))
      return this.ctx.blockConcurrencyWhile(() =>
        playerVault(
          req,
          sqlVaultStorage(this.ctx.storage),
          internal === "/cloud-initialize",
        ),
      );
    if (internal === "/analytics-event" || internal === "/analytics-read")
      return this.ctx.blockConcurrencyWhile(() =>
        this.analytics(req, internal),
      );
    if (new URL(req.url).pathname.startsWith("/api/developer/"))
      return this.ctx.blockConcurrencyWhile(() =>
        developerAuth(req, this.ctx.storage, this.env.DEVELOPER_PASSWORD_HASH),
      );
    return this.ctx.blockConcurrencyWhile(() => this.admit(req));
  }
  private async analytics(req: Request, path: string) {
    const now = Date.now();
    type StoredDay = Day & {
      ids: string[];
      admin?: {
        views: number;
        sorties: number;
        clears: number;
        ftueStarts: number;
        firstSorties: number;
        firstClears: number;
        firstSupply10s: number;
        returns: number;
        onlyIds: string[];
      };
    };
    const days =
      (await this.ctx.storage.get<StoredDay[]>("analytics-days")) ?? [];
    const day = new Date(now).toLocaleDateString("sv-SE", {
      timeZone: "Asia/Tokyo",
    });
    let d = days.find((x) => x.date === day);
    if (!d) {
      d = {
        date: day,
        views: 0,
        visitors: 0,
        sorties: 0,
        clears: 0,
        ftueStarts: 0,
        firstSorties: 0,
        firstClears: 0,
        firstSupply10s: 0,
        returns: 0,
        ids: [],
      };
      days.push(d);
    }
    if (path === "/analytics-read") {
      if (req.headers.get("X-Developer-Verified") !== "1")
        return json({ error: "認証が必要です" }, 401);
      const totals = days.reduce(
        (a, x) => ({
          views: a.views + x.views,
          visitors: a.visitors + x.visitors,
          sorties: a.sorties + x.sorties,
          clears: a.clears + x.clears,
          ftueStarts: a.ftueStarts + (x.ftueStarts ?? 0),
          firstSorties: a.firstSorties + (x.firstSorties ?? 0),
          firstClears: a.firstClears + (x.firstClears ?? 0),
          firstSupply10s: a.firstSupply10s + (x.firstSupply10s ?? 0),
          returns: a.returns + (x.returns ?? 0),
        }),
        {
          views: 0,
          visitors: 0,
          sorties: 0,
          clears: 0,
          ftueStarts: 0,
          firstSorties: 0,
          firstClears: 0,
          firstSupply10s: 0,
          returns: 0,
        },
      );
      return json({
        startedAt: days.length
          ? Date.parse(days[0].date + "T00:00:00+09:00")
          : now,
        updatedAt: now,
        totals,
        days: days.map(({ ids, admin, ...x }) =>
          new URL(req.url).searchParams.get("excludeAdmin") === "1" && admin
            ? {
                ...x,
                views: x.views - admin.views,
                sorties: x.sorties - admin.sorties,
                clears: x.clears - admin.clears,
                ftueStarts: (x.ftueStarts ?? 0) - (admin.ftueStarts ?? 0),
                firstSorties: (x.firstSorties ?? 0) - (admin.firstSorties ?? 0),
                firstClears: (x.firstClears ?? 0) - (admin.firstClears ?? 0),
                firstSupply10s:
                  (x.firstSupply10s ?? 0) - (admin.firstSupply10s ?? 0),
                returns: (x.returns ?? 0) - (admin.returns ?? 0),
                visitors: x.visitors - admin.onlyIds.length,
              }
            : x,
        ),
      });
    }
    try {
      const b = (await req.json()) as {
        kind?: string;
        visitor?: string;
        admin?: boolean;
      };
      if (b?.admin !== undefined && typeof b.admin !== "boolean")
        return json({ ok: false }, 400);
      if (!b || !isSwarmAnalyticsKind(b.kind)) return json({ ok: false }, 400);
      if (b.admin) {
        d.admin ??= {
          views: 0,
          sorties: 0,
          clears: 0,
          ftueStarts: 0,
          firstSorties: 0,
          firstClears: 0,
          firstSupply10s: 0,
          returns: 0,
          onlyIds: [],
        };
        countSwarmAnalytics(d.admin, b.kind);
      }
      countSwarmAnalytics(d, b.kind);
      if (
        typeof b.visitor === "string" &&
        /^[a-zA-Z0-9_-]{8,64}$/.test(b.visitor) &&
        !d.ids.includes(b.visitor)
      ) {
        d.ids.push(b.visitor);
        if (b.admin) d.admin!.onlyIds.push(b.visitor);
        d.visitors++;
        if (d.ids.length > 50000) d.ids = d.ids.slice(-50000);
      }
      if (!b.admin && b.visitor && d.admin)
        d.admin.onlyIds = d.admin.onlyIds.filter((id) => id !== b.visitor);
      while (days.length > 365) days.shift();
      await this.ctx.storage.put("analytics-days", days);
      return json({ ok: true });
    } catch {
      return json({ ok: false }, 400);
    }
  }
  private async admit(req: Request) {
    const now = Date.now(),
      day = Math.floor(now / 86400000);
    const url = new URL(req.url);
    // 内部Roomだけが呼ぶ。出撃60分と結果保存2分を登録・接続判定へ一括反映。
    if (url.pathname === "/front-expiry") {
      const update = (await req.json()) as { code: string; expires: number };
      const directory =
        (await this.ctx.storage.get<Record<string, DirectoryEntry>>(
          "directory",
        )) ?? {};
      const state = await this.ctx.storage.get<{
        rooms?: Record<string, number>;
      }>("gate");
      const entry = directory[update.code];
      if (
        !entry ||
        entry.ruleset !== "front-v1" ||
        entry.mode !== "survival" ||
        !state?.rooms ||
        !(state.rooms[update.code] > now) ||
        !Number.isFinite(update.expires) ||
        update.expires <= now ||
        update.expires > now + LIMITS.roomMs + 120000
      )
        return json({ error: "生存部屋の期限を更新できません" }, 409);
      entry.expires = update.expires;
      state.rooms[update.code] = update.expires;
      await this.ctx.storage.put({ directory, gate: state });
      return json({ ok: true });
    }
    if (["/list", "/resolve", "/directory"].includes(url.pathname)) {
      if (url.pathname !== "/directory") {
        for (const [key, entry] of this.directoryQueries)
          if (now - entry.at >= 60000) this.directoryQueries.delete(key);
        const key = req.headers.get("X-Client") ?? "local";
        if (
          !this.directoryQueries.has(key) &&
          this.directoryQueries.size >= 1000
        )
          return json({ error: "受付が混雑しています" }, 429);
        const query = this.directoryQueries.get(key) ?? { at: now, count: 0 };
        this.directoryQueries.set(key, query);
        if (++query.count > 30)
          return json(
            { error: "少し待ってから部屋一覧を更新してください" },
            429,
          );
      }
      const directory =
        (await this.ctx.storage.get<Record<string, DirectoryEntry>>(
          "directory",
        )) ?? {};
      if (url.pathname === "/list")
        return json({
          rooms: visibleRooms(
            Object.values(directory),
            now,
            url.searchParams.get("ruleset") === "front-v1"
              ? "front-v1"
              : undefined,
          ),
        });
      if (url.pathname === "/resolve") {
        const id = normalizeRoomId(url.searchParams.get("id") ?? "");
        const entry = Object.values(directory).find(
          (e) =>
            e.roomId === id &&
            e.expires > now &&
            e.ruleset ===
              (url.searchParams.get("ruleset") === "front-v1"
                ? "front-v1"
                : undefined),
        );
        return entry
          ? json({ code: entry.code })
          : json({ error: "部屋が見つからないか、有効期限切れです" }, 404);
      }
      const update = (await req.json()) as {
        code: string;
        players: number;
        stage: number;
        phase: string;
        updated: number;
      };
      const entry = directory[update.code];
      if (entry && entry.expires > now && update.updated > entry.updated) {
        Object.assign(entry, {
          players: update.players,
          stage: update.stage,
          phase: update.phase,
          updated: update.updated,
        });
        await this.ctx.storage.put("directory", directory);
      }
      return json({ ok: true });
    }
    const state = (await this.ctx.storage.get<{
      day: number;
      total: number;
      connections?: number;
      rooms?: Record<string, number>;
      clients: Record<string, { at: number; c: number; j: number }>;
    }>("gate")) ?? { day, total: 0, clients: {} };
    const create = new URL(req.url).pathname === "/create";
    const rooms = (state.rooms ??= {});
    for (const [code, expires] of Object.entries(rooms))
      if (expires <= now) delete rooms[code];
    // Check the authoritative, bounded creation registry before any admission counter.
    if (!create && !Object.hasOwn(rooms, req.headers.get("X-Room") ?? ""))
      return json({ error: "ルームが存在しないか、有効期限切れです" }, 404);
    if (state.day !== day) {
      state.day = day;
      state.total = 0;
      state.connections = 0;
      state.clients = {};
    }
    const raw = req.headers.get("X-Client") ?? "local";
    const digest = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(raw),
    );
    const key = Array.from(new Uint8Array(digest))
      .slice(0, 12)
      .map((n) => n.toString(16).padStart(2, "0"))
      .join("");
    for (const [k, v] of Object.entries(state.clients))
      if (now - v.at > 600000) delete state.clients[k];
    if (!state.clients[key] && Object.keys(state.clients).length >= 1000)
      return json({ error: "受付が混雑しています" }, 429);
    const c = (state.clients[key] ??= { at: now, c: 0, j: 0 });
    if (
      (create && (c.c >= 10 || state.total >= 100)) ||
      (!create && (c.j >= 60 || (state.connections ?? 0) >= 2000))
    )
      return json(
        { error: "接続回数の上限です。10分後に再試行してください" },
        429,
      );
    let code: string | undefined;
    let roomId: string | undefined;
    let directory: Record<string, DirectoryEntry> | undefined;
    if (create) {
      directory =
        (await this.ctx.storage.get<Record<string, DirectoryEntry>>(
          "directory",
        )) ?? {};
      for (const [key, entry] of Object.entries(directory))
        if (entry.expires <= now) delete directory[key];
      roomId = availableRoomId(Object.values(directory), now);
      if (roomId === undefined)
        return json(
          { error: "部屋IDが使用中です。しばらく待ってから作成してください" },
          503,
        );
      do {
        code = secret();
      } while (Object.hasOwn(rooms, code) || Object.hasOwn(directory, code));
      c.c++;
      state.total++;
      const options = roomOptions(await req.json());
      directory[code] = {
        ...options,
        code,
        roomId,
        expires: now + LIMITS.roomMs,
        updated: now,
        phase: "lobby",
        players: 0,
        stage: 1,
      };
      rooms[code] = now + LIMITS.roomMs;
    } else {
      c.j++;
      state.connections = (state.connections ?? 0) + 1;
    }
    await this.ctx.storage.put(
      directory ? { directory, gate: state } : { gate: state },
    );
    await this.ctx.storage.setAlarm(now + 86400000);
    return json({ ok: true, ...(code ? { code, roomId } : {}) });
  }
  async alarm() {
    if (
      this.ctx.storage.sql
        .exec(
          "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'app_days'",
        )
        .toArray().length
    ) {
      await expireAppAnalytics(this.ctx.storage);
      return;
    }
    await this.ctx.storage.deleteAll();
  }
}
export class Room extends DurableObject<Env> {
  private directorySignature = "";
  private directoryAt = 0;
  private publishDirectory() {
    const entry = this.saved.directory;
    if (!entry) return;
    const state = {
      code: entry.code,
      players: this.saved.members.filter((m) => !m.gone).length,
      stage: this.saved.stage ?? 1,
      phase: this.saved.world?.phase === "battle" ? "battle" : "lobby",
    };
    const signature = JSON.stringify(state),
      now = Date.now();
    if (signature === this.directorySignature && now - this.directoryAt < 30000)
      return;
    this.directorySignature = signature;
    this.directoryAt = Math.max(now, this.directoryAt + 1);
    const updated = this.directoryAt;
    this.ctx.waitUntil(
      this.env.GATE.get(this.env.GATE.idFromName("admission"))
        .fetch(
          new Request("https://internal/directory", {
            method: "POST",
            body: JSON.stringify({ ...state, updated }),
          }),
        )
        .then(() => {})
        .catch(() => {
          this.directorySignature = "";
        }),
    );
  }
  saved: Saved = { created: 0, members: [], world: null, interrupted: false };
  sockets = new Map<
    WebSocket,
    {
      id: string;
      at: number;
      count: number;
      window: number;
      seq: number;
      buddySkillHeld?: boolean;
      /** 画面の世代。名乗らない以前の画面は0。 */
      screen?: number;
      inputReceivedAt?: number;
      inputReceipt?: boolean;
      receiptAt?: number;
      networkTiming?: boolean;
      networkTrace?: RoomNetworkTrace;
      equipmentCache?: boolean;
      stateOmissions?: boolean;
      stateTuples?: boolean;
      stateTupleVersion?: 1 | 2;
      pleatPose?: boolean;
      stateChunks?: boolean;
      stateChunkBudget?: boolean;
      stateDelta?: StateDeltaSender;
      stateDelivery: StateDelivery;
      equipmentKey?: string;
    }
  >();
  inputs: Record<string, { i: Input; at: number }> = {};
  timer: ReturnType<typeof setTimeout> | undefined;
  private clock = new RoomClock();
  private timerGeneration = 0;
  private stateSnapshot = 0;
  private lastTickMs = 0;
  private lastEncodeMs = 0;
  private traceSockets = new Set<WebSocket>();
  private previousTraceTickAt = 0;
  private pendingTraceWrites = 0;
  ticks = 0;
  persisting = false;
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      const saved = await ctx.storage.get<Saved>("room");
      if (saved) {
        this.saved = saved;
        if (saved.frontRun && saved.world) saved.frontRun.world = saved.world;
        if (saved.world?.phase === "battle" && !saved.paused) {
          this.saved.interrupted = true;
          this.saved.world = null;
          this.saved.frontRun = undefined;
          await this.persist();
        }
      }
      for (const ws of ctx.getWebSockets()) {
        const a = ws.deserializeAttachment() as {
          id: string;
          screen?: number;
          stateOmissions?: boolean;
          stateTuples?: boolean;
          stateTupleVersion?: 1 | 2;
          pleatPose?: boolean;
          stateChunks?: boolean;
          stateChunkBudget?: boolean;
          stateDelta?: boolean;
          stateDeltaPlayers?: boolean;
          stateFlow?: boolean;
          inputReceipt?: boolean;
          networkTiming?: boolean;
          networkTrace?: boolean;
          stateDelivery?: unknown;
        };
        this.sockets.set(ws, {
          id: a.id,
          at: Date.now(),
          count: 0,
          window: Date.now(),
          seq: -1,
          screen: screenVersion(a.screen),
          stateOmissions: a.stateOmissions === true,
          stateTuples: a.stateTuples === true,
          stateTupleVersion: a.stateTupleVersion === 2 ? 2 : 1,
          pleatPose: a.pleatPose === true,
          stateChunks: a.stateChunks === true,
          stateChunkBudget:
            a.stateChunks === true && a.stateChunkBudget === true,
          stateDelta:
            a.stateDelta === true
              ? new StateDeltaSender(a.stateDeltaPlayers === true ? 2 : 1)
              : undefined,
          inputReceipt: a.inputReceipt === true,
          networkTiming: a.networkTiming === true,
          networkTrace:
            a.networkTrace === true ? new RoomNetworkTrace() : undefined,
          stateDelivery: new StateDelivery(
            a.stateFlow === true,
            a.stateDelivery,
          ),
        });
        this.stateSnapshot = Math.max(
          this.stateSnapshot,
          this.sockets.get(ws)!.stateDelivery.lastSent,
        );
        if (a.networkTrace === true) this.traceSockets.add(ws);
      }
    });
  }
  invalidatePreparation() {
    this.saved.preparationGeneration =
      (this.saved.preparationGeneration ?? 0) + 1;
    for (const member of this.saved.members) {
      member.ready = false;
      member.readyGeneration = undefined;
    }
  }
  private frontResultExpiresAt() {
    const run = this.saved.frontRun;
    return run?.fusion &&
      run.mode === "survival" &&
      (run.phase === "victory" || run.phase === "defeat")
      ? this.saved.resultExpiresAt
      : undefined;
  }
  private markFrontResult() {
    const run = this.saved.frontRun;
    if (
      run?.fusion &&
      run.mode === "survival" &&
      (run.phase === "victory" || run.phase === "defeat") &&
      this.saved.resultExpiresAt === undefined
    )
      this.saved.resultExpiresAt = Math.min(
        (run.returnAt ?? Infinity) * 1000 + 120000,
        Date.now() + 120000,
      );
  }
  private roomExpiresAt() {
    const run = this.saved.frontRun;
    return run?.fusion &&
      run.mode === "survival" &&
      Number.isFinite(run.returnAt)
      ? Math.min(
          run.returnAt! * 1000 + 120000,
          this.frontResultExpiresAt() ?? Infinity,
        )
      : this.saved.created + LIMITS.roomMs;
  }
  /** 送信時の帰還時刻と復帰期限を同じ精度で表示する。権威側の期限は変えない。 */
  private wireRoomExpiresAt() {
    const run = this.saved.frontRun;
    if (
      run?.fusion &&
      run.mode === "survival" &&
      Number.isFinite(run.returnAt) &&
      this.frontResultExpiresAt() === undefined
    )
      return (Math.round(run.returnAt! * 100) / 100) * 1000 + 120000;
    return this.roomExpiresAt();
  }
  async persist() {
    this.pendingTraceWrites++;
    this.traceAll(RoomTraceEvent.persistStart, this.pendingTraceWrites);
    try {
      await this.ctx.storage.put("room", this.saved);
    } catch (error) {
      this.pendingTraceWrites--;
      this.traceAll(RoomTraceEvent.persistEnd, -1);
      throw error;
    }
    this.pendingTraceWrites--;
    this.traceAll(RoomTraceEvent.persistEnd, this.pendingTraceWrites);
  }
  private traceAll(code: Parameters<RoomNetworkTrace["record"]>[0], value = 0) {
    if (!this.traceSockets.size) return;
    const at = Date.now();
    for (const ws of this.traceSockets)
      this.sockets.get(ws)?.networkTrace?.record(code, this.ticks, value, at);
  }
  async fetch(req: Request) {
    if (new URL(req.url).pathname === "/init") {
      this.saved.created = Date.now();
      const init = (await req.json()) as RoomOptions & {
        code: string;
        roomId: string;
      };
      this.saved.directory = {
        ...roomOptions(init),
        code: init.code,
        roomId: init.roomId,
      };
      if (this.saved.directory.mode === "daily")
        this.saved.stage =
          (frontDailySeed(new Date().toISOString().slice(0, 10)) % 3) + 1;
      await this.persist();
      await this.ctx.storage.setAlarm(this.saved.created + LIMITS.idleMs);
      return json({ ok: true });
    }
    if (!this.saved.created || Date.now() > this.roomExpiresAt())
      return json({ error: "ルームの有効期限が切れました" }, 410);
    if (
      (new URL(req.url).searchParams.get("ruleset") === "front-v1"
        ? "front-v1"
        : undefined) !== this.saved.directory?.ruleset
    )
      return json({ error: "旧版と改装版の部屋は別です" }, 409);
    if (this.sockets.size >= 8) return json({ error: "接続上限です" }, 429);
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ id: "" });
    this.sockets.set(server, {
      id: "",
      at: Date.now(),
      count: 0,
      window: Date.now(),
      seq: -1,
      stateDelivery: new StateDelivery(false),
    });
    setTimeout(() => {
      if (this.sockets.get(server)?.id === "") {
        server.close(4001, "認証がタイムアウトしました");
        this.sockets.delete(server);
      }
    }, 5000);
    return new Response(null, { status: 101, webSocket: client });
  }
  send(ws: WebSocket, data: unknown) {
    const trace = this.sockets.get(ws)?.networkTrace;
    trace?.record(RoomTraceEvent.sendStart, this.ticks, -1);
    const sent = this.sendEncoded(ws, encodeState(data));
    trace?.record(RoomTraceEvent.sendEnd, this.ticks, sent === true ? 2 : 0);
    return sent;
  }
  private sendEncoded(ws: WebSocket, payload: string) {
    try {
      if (new TextEncoder().encode(payload).length > 65536) {
        ws.close(4009, "状態データの上限");
        this.disconnected(ws);
        return;
      }
      ws.send(payload);
      return true;
    } catch {
      this.disconnected(ws);
    }
  }
  error(ws: WebSocket, reason: string, code = 4001) {
    this.send(ws, {
      type: "error",
      reason,
      ...(code === 4008 ? { code } : {}),
    });
    ws.close(code, reason);
    this.disconnected(ws);
  }
  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer) {
    const s = this.sockets.get(ws);
    if (!s) return;
    if (this.saved.interrupted) {
      this.error(
        ws,
        "サーバー再起動で戦闘が中断しました。装備画面から新しいルームへ",
      );
      return;
    }
    if (
      typeof message !== "string" ||
      new TextEncoder().encode(message).length > LIMITS.messageBytes
    ) {
      this.error(ws, "メッセージサイズ上限", 4009);
      return;
    }
    const now = Date.now();
    if (now - s.window >= 1000) {
      s.window = now;
      s.count = 0;
    }
    if (++s.count > 35) {
      this.error(ws, "送信頻度の上限", 4008);
      return;
    }
    let m;
    try {
      m = JSON.parse(message);
    } catch {
      this.error(ws, "不正なJSON");
      return;
    }
    if (!m || typeof m !== "object") {
      this.error(ws, "不正なメッセージ");
      return;
    }
    if (!s.id) {
      if (now >= this.roomExpiresAt()) {
        this.error(ws, "ルームの有効期限が切れました");
        return;
      }
      if (m.type !== "hello") {
        this.error(ws, "最初に参加認証が必要です");
        return;
      }
      if (this.saved.interrupted) {
        this.error(
          ws,
          "サーバー再起動で戦闘が中断しました。装備画面から新しいルームへ",
        );
        return;
      }
      if (
        (this.saved.frontRun?.supportRewards && m.frontSupportRewards !== 1) ||
        (this.saved.frontRun?.world.front?.survivalBuildVersion === 1 &&
          m.frontSurvivalBuild !== 1) ||
        (this.saved.frontRun?.world.front?.catalogVersion === 3 &&
          m.frontCatalog !== 3) ||
        (this.saved.frontRun?.world.front?.catalogVersion === 2 &&
          m.frontCatalog !== 2 &&
          m.frontCatalog !== 3) ||
        (this.saved.frontRun?.world.front?.growthVersion === 3 &&
          m.frontGrowth !== 3) ||
        (this.saved.frontRun?.world.front?.growthVersion === 2 &&
          m.frontGrowth !== 2 &&
          m.frontGrowth !== 3)
      ) {
        this.send(ws, {
          type: "notice",
          reason:
            "強化ルールが更新されています。画面を再読み込みして復帰してください",
        });
        // 旧クライアントのerror処理は復帰トークンを消すので、noticeとcloseで保持する。
        ws.close(4000, "画面を再読み込みして復帰してください");
        return;
      }
      if (
        m.stateTuples !== 2 &&
        this.saved.world &&
        roomHasCatena(this.saved.world)
      ) {
        this.send(ws, { type: "notice", reason: CATENA_UPDATE_NOTICE });
        ws.close(4000, "画面を再読み込みして復帰してください");
        return;
      }
      if (this.screenTooOld(screenVersion(m.screen))) {
        this.requireReload(ws);
        return;
      }
      if (
        m.clearedStage !== undefined &&
        !validFrontClearedStage(m.clearedStage)
      ) {
        this.error(ws, "攻略進度が不正です");
        return;
      }
      let member: Member | undefined;
      if (m.token) {
        member = this.saved.members.find((p) => p.token === m.token);
        if (!member) {
          this.error(ws, "参加者情報が一致しません");
          return;
        }
        if (
          member.gone &&
          now - member.gone > LIMITS.reconnectMs &&
          this.frontResultExpiresAt() === undefined
        ) {
          this.error(ws, "復帰期限（30秒）が切れました。装備画面へ");
          return;
        }
        for (const [old, a] of this.sockets)
          if (old !== ws && a.id === member.id) {
            old.close(4000, "別の接続で復帰しました");
            this.sockets.delete(old);
          }
      } else {
        if (!this.saved.world)
          this.saved.members = this.saved.members.filter(
            (p) => !p.gone || now - p.gone <= LIMITS.reconnectMs,
          );
        if (this.saved.world && this.saved.world.phase !== "lobby") {
          this.error(ws, "進行中のルームには新規参加できません");
          return;
        }
        if (this.saved.members.length >= 4) {
          this.error(ws, "満員です（最大4人）");
          return;
        }
        member = {
          id: secret(),
          token: secret(),
          last: now,
          gone: 0,
          weapons: [],
        };
        this.saved.members.push(member);
      }
      member.frontCatalog =
        m.frontCatalog === 3 ? 3 : m.frontCatalog === 2 ? 2 : undefined;
      member.frontSurvivalBuild =
        m.frontSurvivalBuild === 1 && m.frontGrowth === 3 ? 1 : undefined;
      member.frontSupportRewards = m.frontSupportRewards === 1 ? 1 : undefined;
      member.frontOpening = m.frontOpening === 2 ? 2 : undefined;
      member.frontGrowth =
        m.frontGrowth === 3 ? 3 : m.frontGrowth === 2 ? 2 : undefined;
      if (m.clearedStage !== undefined)
        member.frontClearedStage = Math.max(
          member.frontClearedStage ?? 0,
          m.clearedStage,
        );
      member.name =
        normalizePlayerName(m.name) || member.name || DEFAULT_PLAYER_NAME;
      member.last = now;
      member.gone = 0;
      s.id = member.id;
      s.screen = screenVersion(m.screen);
      s.equipmentCache = m.equipmentCache === 1;
      s.stateOmissions = m.stateOmissions === 1;
      s.stateTuples = m.stateTuples === 1 || m.stateTuples === 2;
      s.stateTupleVersion = m.stateTuples === 2 ? 2 : 1;
      s.pleatPose = m.pleatPose === 1;
      s.stateChunks = m.stateChunks === 1;
      s.stateChunkBudget = s.stateChunks && m.stateChunkBudget === 1;
      s.inputReceipt = m.inputReceipt === 1;
      s.networkTiming = m.networkTiming === 1;
      s.networkTrace =
        s.networkTiming && m.networkTrace === 1 && m.stateChunks === 1
          ? new RoomNetworkTrace()
          : undefined;
      if (s.networkTrace) this.traceSockets.add(ws);
      s.at = now;
      s.stateDelivery = new StateDelivery(m.stateFlow === 1);
      s.stateDelta =
        m.stateDelta === 1 &&
        s.stateDelivery.enabled &&
        s.stateChunks &&
        s.stateTuples
          ? new StateDeltaSender(m.stateDeltaPlayers === 1 ? 2 : 1)
          : undefined;
      this.rememberSocket(ws);
      const p = this.saved.world?.players.find((p) => p.id === s.id);
      if (p) p.connected = true;
      if (this.saved.frontRun)
        stepFrontRun(this.saved.frontRun, {}, 0.05, now / 1000);
      this.markFrontResult();
      this.saved.paused = false;
      this.invalidatePreparation();
      await this.persist();
      await this.ctx.storage.setAlarm(
        Math.min(
          this.roomExpiresAt(),
          this.saved.world?.phase === "battle"
            ? this.roomExpiresAt()
            : this.saved.world
              ? now + 120000
              : this.saved.created + LIMITS.idleMs,
        ),
      );
      this.send(ws, {
        type: "welcome",
        expiresAt: this.wireRoomExpiresAt(),
        inputAck: true,
        ...(s.stateDelta ? { stateDelta: true } : {}),
        ...(s.stateDelta?.version === 2 ? { stateDeltaPlayers: true } : {}),
        ...(s.pleatPose ? { pleatPose: 1 } : {}),
        ...(s.inputReceipt ? { inputReceipt: true } : {}),
        ...(s.stateDelivery.enabled ? { stateFlow: true } : {}),
        id: member.id,
        token: member.token,
        roomId: this.saved.directory?.roomId,
        roomName: this.saved.directory?.name,
        listed: this.saved.directory?.listed,
        ...(this.saved.directory?.ruleset
          ? {
              ruleset: this.saved.directory.ruleset,
              mode: this.saved.directory.mode,
              frontOpening: 2,
              frontSurvivalBuild: 1,
            }
          : {}),
      });
      this.send(ws, {
        type: "chatHistory",
        messages: this.saved.messages ?? [],
      });
      this.broadcast();
      if (this.saved.world?.phase === "battle") this.run();
      return;
    }
    const stateAcknowledged = s.stateDelivery.acknowledge(m.stateAck);
    if (stateAcknowledged) {
      s.networkTrace?.record(RoomTraceEvent.ack, this.ticks, m.stateAck);
      s.stateDelta?.acknowledge(m.stateAck);
      this.rememberSocket(ws);
      // Inputs must update receipt seq and retained intent before releasing
      // the dirty snapshot; otherwise its inputAck is already one input old.
      if (m.type !== "input" && s.stateDelivery.dirty) this.broadcast(ws);
    }
    if (m.type === "stateAck" && s.stateDelivery.enabled) return;
    const member = this.saved.members.find((p) => p.id === s.id)!;
    s.at = now;
    if (m.type === "profile") {
      const name = normalizePlayerName(m.name);
      if (!name || name === member.name || now - (member.profileAt ?? 0) < 1000)
        return;
      member.name = name;
      member.profileAt = now;
      await this.persist();
      this.broadcast();
    } else if (m.type === "chat") {
      if (this.saved.world?.phase === "battle") {
        this.send(ws, {
          type: "notice",
          reason: "チャットは出撃前のロビーで利用できます",
        });
        return;
      }
      const text = normalizeChatText(m.text);
      if (!text) return;
      if (now - (member.chatAt ?? 0) < 1000) {
        this.send(ws, {
          type: "notice",
          reason: "少し待ってから送信してください",
        });
        return;
      }
      member.chatAt = now;
      member.last = now;
      const message: ChatMessage = {
        id: secret(),
        memberId: member.id,
        name: member.name || DEFAULT_PLAYER_NAME,
        text,
        at: now,
      };
      this.saved.messages = [...(this.saved.messages ?? []), message].slice(
        -CHAT_HISTORY_LIMIT,
      );
      await this.persist();
      for (const [peer, identity] of this.sockets)
        if (identity.id) this.send(peer, { type: "chat", message });
    } else if (m.type === "input") {
      try {
        if (!validInput(m.input)) {
          this.error(ws, "入力値が不正です");
          return;
        }
        if (m.input.seq <= s.seq) return;
        s.seq = m.input.seq;
        s.inputReceivedAt = now / 1000;
        // Receipt only, not proof of simulation/application. Never consumes state credit.
        // At most 10 Hz, only while state credit is blocked. Healthy state traffic
        // already carries receipts; avoid redundant per-message scheduling cost.
        if (
          s.inputReceipt &&
          (!s.stateDelivery.enabled || s.stateDelivery.full) &&
          now - (s.receiptAt ?? -Infinity) >= 100
        ) {
          s.receiptAt = now;
          this.send(ws, {
            type: "inputReceipt",
            inputAck: s.seq,
            inputReceivedAt: s.inputReceivedAt,
          });
        }
        if (
          this.saved.frontRun &&
          (this.saved.frontRun.phase === "selection" ||
            frontTradeoffPending(this.saved.frontRun) ||
            now / 1000 < this.saved.frontRun.resumeUntil)
        ) {
          delete this.inputs[s.id];
          s.buddySkillHeld = false;
          return;
        }
        const previous = this.inputs[s.id]?.i;
        if (
          m.input.mx ||
          m.input.mz ||
          m.input.fire ||
          m.input.revive ||
          m.input.dodge ||
          m.input.jump ||
          m.input.swap ||
          m.input.reload ||
          m.input.buddySkill ||
          m.input.buddyCharge ||
          Math.abs(m.input.yaw - (previous?.yaw ?? 0)) > 0.01
        )
          member.last = now;
        // Retain one-shot actions until the next server tick consumes them.
        this.inputs[s.id] = {
          i: {
            ...m.input,
            swap: m.input.swap || previous?.swap || false,
            dodge: m.input.dodge || previous?.dodge || false,
            jump: m.input.jump || previous?.jump || false,
            reload: m.input.reload || previous?.reload || false,
            buddySkill:
              (m.input.buddySkill === true && !s.buddySkillHeld) ||
              previous?.buddySkill ||
              false,
            // Keep the latest hold through ticks, but never latch a release.
            buddyCharge: m.input.buddyCharge === true,
          },
          at: now,
        };
        s.buddySkillHeld = m.input.buddySkill === true;
      } finally {
        if (
          stateAcknowledged &&
          s.stateDelivery.dirty &&
          this.sockets.get(ws) === s
        )
          this.broadcast(ws);
      }
    } else if (
      m.type === "frontChoose" ||
      m.type === "frontReroll" ||
      m.type === "frontTradeoff" ||
      m.type === "frontTreasureBranch"
    ) {
      const run = this.saved.frontRun;
      if (!run || !m.request || typeof m.request !== "object") return;
      const changed =
        m.type === "frontChoose"
          ? chooseFrontUpgrade(run, s.id, m.request, now / 1000)
          : m.type === "frontReroll"
            ? rerollFrontRunOffer(run, s.id, m.request, now / 1000)
            : m.type === "frontTreasureBranch"
              ? chooseFrontTreasureBranch(run, s.id, m.request)
              : chooseFrontTradeoff(run, s.id, m.request);
      if (changed) {
        member.last = now;
        this.inputs = {};
        await this.persist();
        this.broadcast();
      }
    } else if (m.type === "ready" || m.type === "stage") {
      // Completed runs retain their world; players must still ready for a rematch.
      if (this.saved.world?.phase === "battle") return;
      if (m.type === "stage") {
        if (this.saved.directory?.ruleset === "front-v1") return;
        if (s.id !== this.saved.members.find((p) => !p.gone)?.id) return;
        if (!validStage(m.stage) || this.saved.stage === m.stage) return;
        this.saved.stage = m.stage;
        this.invalidatePreparation();
      } else {
        if (typeof m.ready !== "boolean") return;
        // An old load completion must never approve a newer preparation, even
        // when the stage changes A -> B -> A or another player changes gear.
        if (m.preparationGeneration !== (this.saved.preparationGeneration ?? 0))
          return;
        const ready =
          m.ready &&
          member.weapons.length === this.equipmentCount(member) &&
          m.stage === (this.saved.stage ?? 1);
        if (member.ready === ready) return;
        member.ready = ready;
        member.readyGeneration = ready
          ? this.saved.preparationGeneration
          : undefined;
      }
      member.last = now;
      await this.persist();
      this.broadcast();
    } else if (m.type === "equip") {
      if (this.saved.world?.phase === "battle") return;
      if (
        m.buddy !== undefined &&
        m.buddy !== null &&
        (!validBuddyEquipment(m.buddy) ||
          this.saved.directory?.ruleset === "front-v1")
      ) {
        this.error(ws, "バディ装備が不正です");
        return;
      }
      if (
        m.clearedStage !== undefined &&
        !validFrontClearedStage(m.clearedStage)
      ) {
        this.error(ws, "攻略進度が不正です");
        return;
      }
      if (
        !Array.isArray(m.weapons) ||
        m.weapons.length !== this.equipmentCount(member) ||
        !m.weapons.every(validBattleWeapon) ||
        (m.weapons.length === 2 && m.weapons[0].id === m.weapons[1].id)
      ) {
        this.error(ws, "武器定義が不正です");
        return;
      }
      if (
        this.saved.directory?.ruleset === "front-v1" &&
        member.frontGrowth === 3
      ) {
        if (member.frontOpening !== 2 || "initialCards" in m) {
          // 更新前の固定開幕指定を黙って無視しない。保存済み装備・候補は保持する。
          member.frontOpening = undefined;
          this.invalidatePreparation();
          await this.persist();
          this.broadcast();
          this.send(ws, {
            type: "notice",
            reason:
              "開幕の強化ルールが更新されています。画面を再読み込みしてください",
          });
          return;
        }
        try {
          const dedicatedPool = this.equipmentCount(member) === 1;
          if (
            m.frontSurvivalPlan !== undefined &&
            (!dedicatedPool ||
              !validFrontSurvivalPlan(m.frontSurvivalPlan) ||
              (m.clearedStage !== undefined &&
                m.clearedStage !== m.frontSurvivalPlan.clearedStage))
          )
            throw new Error("生存の育成設定が不正です");
          if (!dedicatedPool && !Array.isArray(m.upgradePool))
            throw new Error();
          if (m.upgradePool !== undefined)
            createFrontUpgradeState(
              "validate",
              0,
              undefined,
              m.upgradePool,
              undefined,
              dedicatedPool && member.frontCatalog === 3,
            );
          if (
            member.frontCatalog !== 3 &&
            m.frontSurvivalPlan?.excluded.some((id: FrontUpgradeId) =>
              FRONT_ELEMENT_IDS.includes(id),
            )
          )
            throw new Error("画面を更新してください");
          if (
            !dedicatedPool &&
            member.frontCatalog === undefined &&
            m.upgradePool?.some(
              (id: FrontUpgradeId) => !FRONT_PREVIOUS_BASE_IDS.includes(id),
            )
          )
            throw new Error("画面を更新してください");
        } catch {
          this.send(ws, { type: "notice", reason: "強化候補の設定が不正です" });
          return;
        }
      }
      if ((member.edits ?? 0) >= 120) {
        this.error(ws, "このルームの装備更新上限です。新しいルームへ");
        return;
      }
      member.edits = (member.edits ?? 0) + 1;
      if (m.clearedStage !== undefined)
        member.frontClearedStage = Math.max(
          member.frontClearedStage ?? 0,
          m.clearedStage,
        );
      if (
        this.saved.directory?.ruleset === "front-v1" &&
        member.frontGrowth !== 3 &&
        (m.weapons.some(
          (w: Weapon) => !["rifle", "shotgun", "smg"].includes(w.kind),
        ) ||
          m.weapons[0].kind === m.weapons[1].kind)
      ) {
        this.error(ws, "異なる支給武器を2つ選んでください");
        return;
      }
      member.last = now;
      // Equipment packets never acknowledge asset readiness. Every participant
      // must load and acknowledge the resulting server generation separately.
      this.invalidatePreparation();
      member.weapons = m.weapons.map((w: Weapon | NewWeapon) => ({
        id: w.id,
        kind: w.kind,
        rarity: w.rarity,
        power: w.power,
        effect: w.effect,
        ...(w.level !== undefined ? { level: w.level } : {}),
        ...(w.mods ? { mods: { ...w.mods } } : {}),
        ...(w.rolls ? { rolls: { ...w.rolls } } : {}),
        ...("format" in w
          ? {
              format: 2 as const,
              variance: { ...w.variance },
              testData: false,
              acquired: w.acquired,
            }
          : {}),
      }));
      // 旧クライアントの省略で保存済み選択を消さない。nullだけ明示解除。
      if (m.buddy !== undefined)
        member.buddy =
          m.buddy === null
            ? undefined
            : { id: m.buddy.id, level: m.buddy.level };
      if (this.equipmentCount(member) === 1)
        member.weapons = [createFrontSurvivalWeapon("front-lobby", s.id)];
      if (
        this.saved.directory?.ruleset === "front-v1" &&
        member.frontGrowth === 3
      ) {
        member.frontSurvivalPlan =
          this.equipmentCount(member) === 1 && m.frontSurvivalPlan
            ? structuredClone(m.frontSurvivalPlan)
            : undefined;
        member.upgradePool =
          this.equipmentCount(member) === 1
            ? member.frontSurvivalPlan
              ? frontSurvivalPlanLoadout(member.frontSurvivalPlan).pool
              : [...(m.upgradePool ?? FRONT_V2_UPGRADE_IDS)]
            : [...m.upgradePool];
        if (member.frontCatalog !== 3)
          member.upgradePool = member.upgradePool.filter(
            (id) => !FRONT_ELEMENT_IDS.includes(id),
          );
      }
      if (
        this.saved.directory?.ruleset === "front-v1" &&
        member.frontGrowth !== 3
      )
        member.weapons = frontTemporaryWeapons(
          "front-lobby",
          s.id,
          member.weapons.map((w) => w.kind as FrontWeaponKind),
        );
      await this.persist();
      this.broadcast();
    } else if (m.type === "start") {
      const present = this.saved.members.filter((p) => !p.gone);
      if (s.id !== present[0]?.id || this.saved.world?.phase === "battle")
        return;
      if (
        this.saved.directory?.ruleset === "front-v1" &&
        present.some((p) => p.frontGrowth === 3 && p.frontOpening !== 2)
      ) {
        this.send(ws, {
          type: "notice",
          reason:
            "開幕の強化ルールが更新されています。全員が画面を再読み込みしてから出撃してください",
        });
        return;
      }
      if (
        !present.length ||
        present.some(
          (p) =>
            p.weapons.length !== this.equipmentCount(p) ||
            p.ready !== true ||
            p.readyGeneration !== (this.saved.preparationGeneration ?? 0),
        )
      ) {
        this.send(ws, {
          type: "notice",
          reason: "全員の装備準備を待っています",
        });
        return;
      }
      if (m.stage !== undefined && !validStage(m.stage)) {
        this.error(ws, "ステージが不正です");
        return;
      }
      if (
        this.saved.directory?.ruleset !== "front-v1" &&
        stageHasCatena(this.saved.stage ?? m.stage ?? 1)
      ) {
        const oldPeers = [...this.sockets].filter(
          ([, session]) =>
            session.stateTupleVersion !== 2 &&
            present.some((member) => member.id === session.id),
        );
        if (oldPeers.length) {
          for (const [peer] of oldPeers)
            this.send(peer, { type: "notice", reason: CATENA_UPDATE_NOTICE });
          if (!oldPeers.some(([peer]) => peer === ws))
            this.send(ws, { type: "notice", reason: CATENA_UPDATE_NOTICE });
          return;
        }
      }
      let world: World;
      if (this.saved.directory?.ruleset === "front-v1") {
        if (
          (this.saved.directory.mode === "survival" &&
            present.some((p) => p.frontSurvivalBuild === 1) &&
            present.some((p) => p.frontSurvivalBuild !== 1)) ||
          (present.some((p) => p.frontGrowth === 3) &&
            present.some((p) => p.frontGrowth !== 3)) ||
          new Set(present.map((p) => p.frontCatalog ?? 1)).size > 1 ||
          present.some(
            (p) =>
              p.frontCatalog === undefined &&
              p.upgradePool?.some(
                (id) => !FRONT_PREVIOUS_BASE_IDS.includes(id),
              ),
          )
        ) {
          this.send(ws, {
            type: "notice",
            reason: "全員が画面を更新してから出撃してください",
          });
          return;
        }
        const createRun = (
          options: Parameters<typeof createFrontRun>[0],
          at: number,
        ) =>
          present.every((p) => p.frontGrowth === 2 || p.frontGrowth === 3)
            ? createFrontRun(options, at)
            : createLegacyFrontRun(
                {
                  runId: options.runId,
                  seed: options.seed,
                  mode: options.mode,
                  players: options.players.map((p) => ({
                    id: p.id,
                    weapons: p.weapons,
                  })),
                },
                at,
              );
        const run = createRun(
          {
            runId: secret(),
            seed: crypto.getRandomValues(new Uint32Array(1))[0],
            mode: this.saved.directory.mode,
            fusion: present.every((p) => p.frontGrowth === 3),
            supportRewards: present.every((p) => p.frontSupportRewards === 1),
            clearedStage: present[0]?.frontClearedStage ?? 0,
            catalogVersion: present.every((p) => p.frontCatalog === 3)
              ? 3
              : present.every((p) => p.frontCatalog === 2)
                ? 2
                : 1,
            ...(this.saved.directory.mode === "survival" &&
            present.every((p) => p.frontSurvivalBuild === 1)
              ? { survivalBuildVersion: 1 as const }
              : {}),
            // 出撃前の時間を含めず、出撃開始から60分。
            returnAt: (now + LIMITS.roomMs) / 1000,
            players: present.map((p) => ({
              id: p.id,
              weapons: p.weapons.map((w) => w.kind as FrontWeaponKind),
              equipment: p.weapons,
              pool: p.upgradePool ?? FRONT_PREVIOUS_BASE_IDS,
              ...(p.frontSurvivalPlan
                ? {
                    rerolls: frontSurvivalPlanLoadout(p.frontSurvivalPlan)
                      .rerolls,
                  }
                : {}),
              initialCards: p.initialCards,
            })),
          },
          now / 1000,
        );
        const newRun = run as unknown as FrontRun;
        if (
          newRun.fusion &&
          newRun.mode === "survival" &&
          newRun.returnAt !== undefined
        ) {
          const code = this.saved.directory.code,
            expires = newRun.returnAt * 1000 + 120000;
          const extended = await this.ctx.blockConcurrencyWhile(async () => {
            const extended = await this.env.GATE.get(
              this.env.GATE.idFromName("admission"),
            ).fetch(
              new Request("https://internal/front-expiry", {
                method: "POST",
                body: JSON.stringify({
                  code,
                  expires,
                }),
              }),
            );
            if (extended.ok) {
              this.saved.resultExpiresAt = undefined;
              this.saved.frontRun = newRun;
              this.saved.world = newRun.world;
            }
            return extended;
          });
          if (!extended.ok) {
            this.send(ws, {
              type: "notice",
              reason:
                "出撃期限を確保できませんでした。もう一度出撃してください",
            });
            return;
          }
        }
        this.saved.frontRun = newRun;
        world = run.world;
      } else {
        world = createWorld(
          secret(),
          crypto.getRandomValues(new Uint32Array(1))[0],
          this.saved.stage ?? m.stage ?? 1,
        );
        for (const p of present) addPlayer(world, p.id, p.weapons);
        // 名前だけ受け付ける新しい子は、まだ能力も技も無い。同行なしとして出撃する。
        if (present.some((p) => isBuddyId(p.buddy?.id))) {
          world.buddies = createBuddyBattleState(world);
          for (const member of present) {
            const player = world.players.find((p) => p.id === member.id)!;
            const buddyId = member.buddy?.id;
            if (isBuddyId(buddyId))
              equipBattleBuddy(
                world.buddies,
                player,
                buddyId,
                member.buddy!.level,
                // 連動値は通信で受け取らず、検証済みの装備から求める。
                { link: buddyWeaponLink(player.weapons) },
              );
          }
        }
        for (const p of present) p.last = now;
        start(world);
      }
      for (const p of present) p.last = now;
      this.saved.resultExpiresAt = undefined;
      this.saved.world = world;
      this.saved.paused = false;
      for (const [peer, identity] of this.sockets) {
        identity.stateDelivery.resetEvents(world.run);
        this.rememberSocket(peer);
      }
      this.inputs = {};
      await this.persist();
      await this.ctx.storage.setAlarm(this.roomExpiresAt());
      this.broadcast();
      this.run();
    } else if (m.type === "ping") {
      this.send(ws, { type: "pong" });
      this.publishDirectory();
    } else if (m.type === "leave") {
      if (this.saved.world?.phase === "battle" && this.saved.frontRun)
        forfeitFrontRunPlayer(this.saved.frontRun, s.id);
      ws.close(1000, "退出");
      this.disconnected(ws);
    } else {
      this.error(ws, "未対応のメッセージ");
    }
  }
  private rememberSocket(ws: WebSocket) {
    const s = this.sockets.get(ws);
    if (!s) return;
    // Same-WS hibernation can happen after ticks stop with a dirty final result.
    // This bounded attachment is not part of Saved or the user's save schema.
    ws.serializeAttachment({
      id: s.id,
      screen: s.screen,
      stateOmissions: s.stateOmissions,
      stateTuples: s.stateTuples,
      stateTupleVersion: s.stateTupleVersion,
      pleatPose: s.pleatPose,
      stateChunks: s.stateChunks,
      stateChunkBudget: s.stateChunkBudget,
      stateDelta: !!s.stateDelta,
      stateDeltaPlayers: s.stateDelta?.version === 2,
      inputReceipt: s.inputReceipt,
      networkTiming: s.networkTiming,
      ...(s.networkTrace ? { networkTrace: true } : {}),
      stateFlow: s.stateDelivery.enabled,
      stateDelivery: s.stateDelivery.snapshot(),
    });
  }
  private eventFloor(w: World) {
    return minimumSentEvent(
      [...this.sockets.values()]
        .filter((s) => s.id)
        .map((s) => s.stateDelivery),
      w.eventSerial,
    );
  }
  private equipmentCount(member: Member): number {
    return this.saved.directory?.ruleset === "front-v1" &&
      this.saved.directory.mode === "survival" &&
      member.frontGrowth === 3 &&
      member.frontSurvivalBuild === 1
      ? 1
      : 2;
  }
  /** 部屋に新しいバディを連れた人がいると、以前の画面は届く状態を1つも読めずに止まる。 */
  private screenTooOld(screen: number) {
    return (
      screen < NEXT_BUDDY_SCREEN &&
      namesNextBuddy(this.saved.members.map((p) => p.buddy?.id))
    );
  }
  /** 復帰に使う情報を消さないよう、error ではなく notice と切断で知らせる。 */
  private requireReload(ws: WebSocket) {
    this.send(ws, { type: "notice", reason: RELOAD_MESSAGE });
    ws.close(RELOAD_CLOSE, RELOAD_MESSAGE);
    this.disconnected(ws);
  }
  broadcast(target?: WebSocket) {
    const outdated = [...this.sockets].find(
      ([, s]) => s.id && this.screenTooOld(s.screen ?? 0),
    );
    if (outdated) {
      // 切断の処理がもう一度ここへ来て、残りの人へ配る。
      this.requireReload(outdated[0]);
      return;
    }
    const active = this.saved.world;
    if (active && roomHasCatena(active)) {
      const old = [...this.sockets].find(
        ([, session]) => session.id && session.stateTupleVersion !== 2,
      );
      if (old) {
        const [ws] = old;
        this.send(ws, { type: "notice", reason: CATENA_UPDATE_NOTICE });
        ws.close(4000, "画面を再読み込みして復帰してください");
        this.disconnected(ws);
        return;
      }
    }
    this.publishDirectory();
    const w = this.saved.world;
    if (w)
      for (const s of this.sockets.values())
        if (s.id) s.stateDelivery.resetEvents(w.run);
    const recipients = [...this.sockets].filter(([ws, s]) => {
      if (!s.id || (target && ws !== target)) return false;
      if (w && s.stateDelivery.full) {
        if (!s.stateDelivery.dirty) {
          s.stateDelivery.begin();
          this.rememberSocket(ws);
        }
        return false;
      }
      return true;
    });
    if (!recipients.length) {
      if (w) retireEvents(w, this.eventFloor(w));
      return;
    }
    this.traceAll(RoomTraceEvent.broadcast, recipients.length);
    const members = this.saved.members.map((p) => ({
      id: p.id,
      name: p.name || DEFAULT_PLAYER_NAME,
      ready:
        p.weapons.length === this.equipmentCount(p) &&
        p.ready === true &&
        p.readyGeneration === (this.saved.preparationGeneration ?? 0),
      ...(w?.phase !== "battle" ? { weapons: p.weapons } : {}),
      ...(p.buddy ? { buddy: p.buddy } : {}),
      connected: !p.gone,
    }));
    const metadata = {
      members,
      stage: this.saved.stage ?? 1,
      clearedStage:
        this.saved.frontRun?.clearedStage ??
        this.saved.members.find((p) => !p.gone)?.frontClearedStage ??
        0,
      preparationGeneration: this.saved.preparationGeneration ?? 0,
      ...(this.saved.directory?.ruleset
        ? {
            ruleset: this.saved.directory.ruleset,
            mode: this.saved.directory.mode,
          }
        : {}),
    };
    const state = w ? prepareState(w, this.eventFloor(w), metadata) : undefined;
    this.stateSnapshot = Math.max(Date.now(), this.stateSnapshot + 1);
    const stateId = this.stateSnapshot;
    for (const [ws, s] of recipients) {
      if (!this.sockets.has(ws)) continue;
      if (w) {
        const trace = s.networkTrace;
        let attachedTrace: ReturnType<RoomNetworkTrace["snapshot"]> | undefined;
        const result = deliverState(
          s.stateDelivery,
          stateId,
          w.eventSerial,
          () => {
            trace?.record(RoomTraceEvent.encodeStart, this.ticks);
            const cached =
              !!s.equipmentCache &&
              w.phase === "battle" &&
              s.equipmentKey === state!.equipmentKey;
            const frontMetadata =
              this.saved.frontRun && this.saved.frontRun.upgrades[s.id]
                ? {
                    frontView: getFrontRunView(this.saved.frontRun, s.id),
                    serverNow: Date.now() / 1000,
                    expiresAt: this.wireRoomExpiresAt(),
                  }
                : undefined;
            const recipientMetadata = s.stateDelivery.enabled
              ? {
                  ...frontMetadata,
                  stateId,
                  inputReceivedAt: s.inputReceivedAt,
                  ...(s.networkTiming
                    ? {
                        networkTiming: {
                          tickMs: this.lastTickMs,
                          previousEncodeMs: this.lastEncodeMs,
                          clockDroppedMs: this.clock.droppedMs,
                          stateInFlight: s.stateDelivery.inFlight.length,
                          ...(trace
                            ? {
                                roomTrace: (attachedTrace = trace.snapshot(
                                  this.ticks,
                                  this.clock.droppedMs,
                                  this.pendingTraceWrites,
                                  Date.now(),
                                )),
                              }
                            : {}),
                        },
                      }
                    : {}),
                }
              : frontMetadata;
            const encodingStarted = performance.now();
            let payload = state!.packet(
              s.id,
              cached,
              s.seq,
              recipientMetadata,
              s.stateChunks === true && s.stateOmissions === true,
              s.stateTuples === true,
              s.stateChunks === true,
              s.pleatPose === true,
              s.stateTupleVersion ?? 1,
              61440,
            );
            // Keep 4KiB below the transport ceiling. An old screen cannot
            // reconstruct chunks: retain all combat state or ask it to update.
            if (
              !s.stateChunkBudget &&
              new TextEncoder().encode(payload).length > 61440
            ) {
              this.send(ws, {
                type: "notice",
                reason:
                  "戦況データの表示が更新されています。画面を再読み込みして復帰してください",
              });
              ws.close(4000, "画面を再読み込みして復帰してください");
              this.disconnected(ws);
              return [];
            }
            if (s.stateDelta) {
              try {
                payload = s.stateDelta.encode(payload, stateId);
              } catch {
                s.stateDelta.reset();
              } // Full packet keeps the existing size-limit/close path.
            }
            this.lastEncodeMs = performance.now() - encodingStarted;
            const chunks = s.stateChunks
              ? encodeStateChunks(payload, stateId, 61440)
              : [payload];
            trace?.record(
              RoomTraceEvent.encodeEnd,
              this.ticks,
              chunks?.length ?? 0,
            );
            // Oversized snapshots retain the existing 4009 fallback; a partial
            // send must not advance equipment/event delivery or acquire a credit.
            return chunks ?? [payload];
          },
          (part) => {
            trace?.record(RoomTraceEvent.sendStart, this.ticks, part.length);
            const sent = this.sendEncoded(ws, part) === true;
            trace?.record(RoomTraceEvent.sendEnd, this.ticks, sent ? 1 : 0);
            return sent;
          },
        );
        if (result === "sent" && attachedTrace?.history)
          trace?.sentHistory(
            attachedTrace.sequence,
            Date.now(),
            attachedTrace.droppedMs,
          );
        if (result === "sent") s.equipmentKey = state!.equipmentKey;
        if (result === "failed") s.stateDelta?.reset();
        this.rememberSocket(ws);
      } else this.send(ws, { type: "lobby", ...metadata });
    }
    if (w) retireEvents(w, this.eventFloor(w));
  }

  run() {
    if (this.timer) return;
    const generation = ++this.timerGeneration;
    const scheduledTick = async () => {
      if (generation !== this.timerGeneration) return;
      try {
        await this.tick();
      } finally {
        // stop/resume during an awaited persist must not spawn a second timer.
        if (generation === this.timerGeneration && this.timer)
          this.timer = setTimeout(
            scheduledTick,
            this.clock.nextDelay(Date.now()),
          );
      }
    };
    this.timer = setTimeout(scheduledTick, this.clock.start(Date.now()));
  }
  stop() {
    this.timerGeneration++;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = undefined;
    }
  }
  async tick() {
    if (this.persisting) return;
    const w = this.saved.world,
      now = Date.now();
    if (this.traceSockets.size) {
      this.traceAll(
        RoomTraceEvent.tick,
        this.previousTraceTickAt ? now - this.previousTraceTickAt : 0,
      );
      this.previousTraceTickAt = now;
    }
    if (!w || w.phase !== "battle") {
      this.stop();
      return;
    }
    const choosingTradeoff =
      this.saved.frontRun && frontTradeoffPending(this.saved.frontRun);
    for (const [ws, s] of this.sockets) {
      const member = this.saved.members.find((p) => p.id === s.id);
      if (choosingTradeoff && member) member.last = now;
      const player = w.players.find((p) => p.id === s.id);
      if (
        player &&
        player.hp > 0 &&
        now - (member?.last ?? s.at) > LIMITS.idleMs
      )
        this.error(ws, "放置時間の上限です");
    }
    for (const m of this.saved.members)
      if (m.gone && now - m.gone > LIMITS.reconnectMs) {
        const p = w.players.find((p) => p.id === m.id);
        if (p) {
          p.hp = 0;
          p.down = 0;
        }
      }
    if (now > this.roomExpiresAt()) {
      finish(w, false, "ルームの有効期限が切れました");
    }
    const stepStarted = performance.now();
    const active = Object.fromEntries(
      Object.entries(this.inputs).map(([id, v]) => [
        id,
        now - v.at < 250 ? v.i : neutral(),
      ]),
    );
    if (this.saved.frontRun) {
      const phase = this.saved.frontRun.phase;
      const pending = frontTradeoffPending(this.saved.frontRun);
      stepFrontRun(this.saved.frontRun, active, 0.05, now / 1000);
      const tradeoffChanged =
        pending !== frontTradeoffPending(this.saved.frontRun);
      if (phase !== this.saved.frontRun.phase || tradeoffChanged)
        this.inputs = {};
      if (
        w.phase === "battle" &&
        (tradeoffChanged ||
          (phase !== "treasure" && this.saved.frontRun.phase === "treasure"))
      ) {
        this.persisting = true;
        try {
          await this.persist();
        } finally {
          this.persisting = false;
        }
      }
      if (w.phase !== "battle" && this.saved.frontRun.phase !== w.phase)
        this.saved.frontRun.phase = w.phase as "victory" | "defeat";
    } else step(w, active);
    for (const v of Object.values(this.inputs)) {
      v.i.swap = false;
      v.i.dodge = false;
      v.i.jump = false;
      v.i.reload = false;
      v.i.buddySkill = false;
    }
    this.lastTickMs = performance.now() - stepStarted;
    this.ticks++;
    this.traceAll(RoomTraceEvent.step);
    if (w.phase !== "battle") {
      this.markFrontResult();
      this.invalidatePreparation();
      this.stop();
      this.persisting = true;
      try {
        await this.persist();
        await this.ctx.storage.setAlarm(
          Math.min(this.roomExpiresAt(), Date.now() + 120000),
        );
        this.broadcast();
      } catch {
        this.saved.interrupted = true;
        for (const ws of [...this.sockets.keys()])
          this.error(
            ws,
            "戦果をサーバーに保存できませんでした。装備画面へ戻ってください",
          );
      } finally {
        this.persisting = false;
      }
      return;
    }
    if (this.ticks % 2 === 0) this.broadcast();
  }
  disconnected(ws: WebSocket) {
    const s = this.sockets.get(ws);
    this.sockets.delete(ws);
    this.traceSockets.delete(ws);
    if (!s?.id) return;
    if ([...this.sockets.values()].some((a) => a.id === s.id)) return;
    const m = this.saved.members.find((p) => p.id === s.id);
    if (m) m.gone = Date.now();
    this.invalidatePreparation();
    delete this.inputs[s.id];
    const w = this.saved.world;
    const p = w?.players.find((p) => p.id === s.id);
    if (p) {
      p.connected = false;
      // 全員切断でtickが止まる場合も、復帰時に枠を残さない。
      resetBuddyBudget(w?.buddies, p.id);
    }
    if (![...this.sockets.values()].some((a) => a.id)) {
      this.stop();
      this.saved.paused = true;
      void this.ctx.storage.setAlarm(
        this.frontResultExpiresAt() ??
          Math.min(this.roomExpiresAt(), Date.now() + LIMITS.reconnectMs),
      );
    }
    void this.persist().catch(() => {});
    this.broadcast();
  }
  webSocketClose(ws: WebSocket, code: number, reason: string) {
    // 自動応答済みなら無操作。未応答のランタイムでもclose handshakeを完了する。
    try {
      ws.close(code, reason);
    } catch {
      // 異常切断の予約コードなどでcloseできなくても、部屋の切断処理は行う。
    }
    this.disconnected(ws);
  }
  webSocketError(ws: WebSocket) {
    this.disconnected(ws);
  }
  async alarm() {
    // Empty rooms receive only this single cleanup alarm; no simulation loop.
    const now = Date.now();
    const connected = [...this.sockets.entries()].filter(([, s]) => s.id);
    const resultExpiresAt = this.frontResultExpiresAt();
    if (resultExpiresAt !== undefined && now < resultExpiresAt) {
      await this.ctx.storage.setAlarm(resultExpiresAt);
      return;
    }
    if (
      now < this.roomExpiresAt() &&
      this.saved.world?.phase === "battle" &&
      connected.length
    ) {
      await this.ctx.storage.setAlarm(this.roomExpiresAt());
      return;
    }
    this.stop();
    for (const m of this.saved.members) m.gone = now;
    this.publishDirectory();
    for (const ws of this.ctx.getWebSockets())
      ws.close(4002, "ルームの有効期限が切れました");
    this.sockets.clear();
    await this.ctx.storage.deleteAll();
    this.saved = { created: 0, members: [], world: null, interrupted: false };
  }
}
