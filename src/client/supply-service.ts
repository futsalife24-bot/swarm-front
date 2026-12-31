import {
  validSupplyReceipt,
  validSupplyCredit,
  supplyRequestId,
  type SupplySnapshot,
} from "../shared/supply-contract";
import { SCREEN_HEADER, SCREEN_VERSION } from "../shared/screen-version";
import { supplyCode } from "./cloud-save";
import { newSaveKey } from "./progression-save";
import { ensureSaveEpoch } from "./save-epoch";
import { noteOutdatedScreen } from "./screen-outdated";

/** 旧方式: 端末生成の補給口座。新規作成は不可、残高はクラウド保存へ1回だけ移行する。 */
const LEGACY = "swarm-front-supply-link-v1";
/** クラウド保存に紐づく補給口座の未完了要求。口座自体は引き継ぎコードで決まる。 */
const KEY = "swarm-front-supply-cloud-v1";
type PendingRequest = {
  requestId: string;
  count: 1 | 10;
  phase: "draw" | "ack";
};
interface LegacyLink {
  id: string;
  token: string;
  request?: PendingRequest;
  /**
   * この口座を使っている、端末の保存の履歴の印。前版の接続には無く、更新後に最初に
   * 補給を開いた時の進行へ対応付ける。クラウド保存の接続と同じ、任意の項目。
   */
  epoch?: string;
}
interface CloudLink {
  vault: string;
  request?: PendingRequest;
}
type StorageIO = Pick<Storage, "getItem" | "setItem" | "removeItem">;
type Account = {
  path: string;
  token: string;
  link: LegacyLink | CloudLink;
  save: (link: LegacyLink | CloudLink) => void;
};
export type SupplyError = Error & {
  status?: number;
  /** サーバーが旧口座の新規作成拒否・移行済みを返した。 */
  retired?: boolean;
  /** 補給券はクラウド保存に紐づく。未作成なら作成を案内する。 */
  cloudRequired?: boolean;
};

const validRequest = (request?: PendingRequest) =>
  !request ||
  (supplyRequestId(request.requestId) &&
    [1, 10].includes(request.count) &&
    ["draw", "ack"].includes(request.phase));

export function createSupplyService(
  storage: StorageIO = localStorage,
  request: typeof fetch = fetch,
  /** 保存とクラウド保存の対応が確かな時だけコードを返し、不確かなら例外にする。 */
  cloudCode: () => string | null = supplyCode,
  /** この補給を開いた画面が残っているか。離れた後は、受領確認の他を新しく送らない。 */
  alive: () => boolean = () => true,
) {
  const broken = () =>
    Error("補給券の接続情報を読めません。上書きを停止しました");
  /** JSON.parse の例外文に入る接続情報の断片を、画面へ出さない。 */
  const parse = <T>(raw: string): T => {
    try {
      return JSON.parse(raw) as T;
    } catch {
      throw broken();
    }
  };
  const readLegacy = (): LegacyLink | null => {
    const raw = storage.getItem(LEGACY);
    if (!raw) return null;
    const link = parse<LegacyLink>(raw);
    if (
      !/^[a-f0-9]{32}$/.test(link.id) ||
      !/^[a-f0-9]{64}$/.test(link.token) ||
      !validRequest(link.request) ||
      (link.epoch !== undefined &&
        (typeof link.epoch !== "string" || !link.epoch))
    )
      throw broken();
    return link;
  };
  /**
   * 今の端末の進行の印。保存がまだ無ければ空。確かめられなければ、確定した補給を
   * どの進行へ入れるか決められないため、通信の前に止める。
   */
  const progress = () => {
    const key = newSaveKey("normal");
    if (storage.getItem(key) === null) return "";
    const epoch = ensureSaveEpoch(storage, key);
    if (!epoch)
      throw Error(
        "端末の保存を確かめられないため、補給を停止しました。空き容量を確認してください",
      );
    return epoch;
  };
  /**
   * 旧口座は端末にだけ紐づき、進行を替えても付いてくる。前の進行で確定した補給を
   * 別の進行へ入れないよう、対応付けた進行でだけ使う。券と未受領はサーバーに残る。
   */
  const boundLegacy = (): LegacyLink | null => {
    const link = readLegacy();
    if (!link) return null;
    const epoch = progress();
    if (link.epoch === undefined) {
      if (epoch) {
        link.epoch = epoch;
        storage.setItem(LEGACY, JSON.stringify(link));
      }
    } else if (link.epoch !== epoch)
      throw Error(
        "この端末の補給券は、前の進行の口座のものです。今の進行では使えません。補給券と未受領の結果はサーバーに残っています",
      );
    return link;
  };
  const vault = () => {
    const code = cloudCode();
    if (!code) return null;
    const match = /^SF1-([a-f0-9]{32})-([a-f0-9]{64})$/.exec(code);
    if (!match) throw broken();
    return { code, id: match[1], token: match[2] };
  };
  const cloudRequired = (): SupplyError =>
    Object.assign(
      Error(
        "補給券はクラウド保存に紐づきます。クラウド保存を作成すると初回10枚を受け取れます。",
      ),
      { cloudRequired: true },
    );
  const switched = () =>
    Error("補給の接続先が切り替わりました。補給を開き直して確認してください");
  const legacyAccount = (link: LegacyLink): Account => ({
    path: `/api/supply/${link.id}`,
    token: link.token,
    link,
    save: (next) => storage.setItem(LEGACY, JSON.stringify(next)),
  });
  const cloudPath = (id: string) => `/api/supply/cloud/${id}`;
  const cloudAccount = (): Account => {
    const target = vault();
    if (!target) throw cloudRequired();
    const raw = storage.getItem(KEY);
    let link = raw ? parse<CloudLink>(raw) : null;
    if (link && (typeof link.vault !== "string" || !validRequest(link.request)))
      throw broken();
    // 別のクラウド保存へ切り替えたら、前の口座の未完了要求を持ち込まない。
    if (link?.vault !== target.id) {
      link = { vault: target.id };
      storage.setItem(KEY, JSON.stringify(link));
    }
    return {
      path: cloudPath(target.id),
      token: target.token,
      link,
      save: (next) => storage.setItem(KEY, JSON.stringify(next)),
    };
  };
  /** 未移行の旧口座があればそれを使い、なければクラウド保存の口座。 */
  const account = () => {
    const legacy = boundLegacy();
    if (!legacy) return cloudAccount();
    // 旧口座の補給も端末の保存へ入る。保存の対応が確かでない間は、こちらも使わない。
    vault();
    return legacyAccount(legacy);
  };
  const send = async (account: Account, action: string, body?: object) => {
    if (action !== "ack" && !alive())
      throw Error("補給を閉じたため、続きの通信を中止しました。");
    const response = await request(`${account.path}/${action}`, {
      method: body === undefined ? "GET" : "POST",
      cache: "no-store",
      credentials: "same-origin",
      signal: AbortSignal.timeout(12000),
      headers: {
        Authorization: "Bearer " + account.token,
        [SCREEN_HEADER]: String(SCREEN_VERSION),
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const data = (await response.json()) as SupplySnapshot & {
      error?: string;
      retired?: boolean;
    };
    noteOutdatedScreen(response.status);
    if (!response.ok)
      throw Object.assign(
        Error(data.error || "補給に接続できません。再試行してください"),
        { status: response.status, retired: data.retired === true },
      ) as SupplyError;
    return data;
  };
  const call = async (account: Account, action: string, body?: object) => {
    // 応答を待つ間に進行が替わっても見分けられるよう、送る前の進行を控える。
    const epoch = progress();
    const data = await send(account, action, body);
    if (
      !Number.isSafeInteger(data.tickets) ||
      data.tickets < 0 ||
      !/^\d{4}-\d{2}-\d{2}$/.test(data.day) ||
      (data.pending !== null && !validSupplyReceipt(data.pending))
    )
      throw Error("補給の確定結果を読めません。再試行してください");
    if (!validSupplyCredit(data.credited))
      throw Error("補給の付与内容を確認できません");
    if (data.pending)
      owners.set(data.pending.requestId, { path: account.path, epoch });
    return data as SupplySnapshot;
  };
  /** 確定結果がどの口座の、どの進行で確かめたものか。切り替え後の別のものへは使わない。 */
  const owners = new Map<string, { path: string; epoch: string }>();
  const waitingAck = (target: Account) =>
    target.link.request?.phase === "ack" ? target.link.request.requestId : null;
  /** 今の端末の保存が指す口座。送信時と口座が変わっていれば null。 */
  const sameAccountNow = (path: string) => {
    const legacy = readLegacy();
    if (legacy && legacyAccount(legacy).path === path)
      return legacyAccount(legacy);
    const cloud = vault();
    return cloud && cloudPath(cloud.id) === path ? cloudAccount() : null;
  };
  /**
   * 済んだ要求だけを片付ける。応答を待つ間に別の画面が次の補給を始めたり、口座を
   * 切り替えたりするため、必ず最新の保存を読み直し、口座・要求ID・段階の三つが
   * 送信時と同じ時だけ消す。
   */
  const forgetRequest = (
    path: string,
    requestId: string | null,
    phase: PendingRequest["phase"],
  ) => {
    if (!requestId) return;
    const latest = sameAccountNow(path);
    const waiting = latest?.link.request;
    if (!latest || waiting?.requestId !== requestId || waiting.phase !== phase)
      return;
    delete latest.link.request;
    latest.save(latest.link);
  };
  const forgetAck = (path: string, requestId: string | null) =>
    forgetRequest(path, requestId, "ack");
  /** 保存成功後のACK応答だけを失った場合の後片付けを兼ねて、口座の状態を聞く。 */
  const inquire = async (target: Account, action: "initialize" | "daily") => {
    const waiting = waitingAck(target);
    const state = await call(target, action, {});
    if (!state.pending) forgetAck(target.path, waiting);
    return state;
  };
  /**
   * 旧口座の残高をクラウド保存の口座へ移す。保留中の補給・要求が残る間は
   * 旧口座のまま続け、受領が終わってから移行する。移行済み・作成拒否なら
   * 旧接続情報を外す。戻り値が状態なら旧口座で続行する。
   */
  const settleLegacy = async (
    legacy: LegacyLink,
  ): Promise<SupplySnapshot | null> => {
    const target = legacyAccount(legacy);
    // 移行は取り消せない。照会を始めた時に選ばれていた保存だけを移行先にする。
    const chosen = vault();
    try {
      const state = await inquire(target, "initialize");
      const cloud = vault();
      // 待つ間に別の画面が移行を終えたか、次の補給を始めたか、進行が替わったかを読み直す。
      const latest = boundLegacy();
      if (latest?.id !== legacy.id) return null;
      if (!cloud || state.pending || latest.request)
        return await inquire(legacyAccount(latest), "daily");
      if (cloud.id !== chosen?.id) throw switched();
      await send(target, "migrate", { cloud: cloud.code });
    } catch (error) {
      if (!(error as SupplyError).retired) throw error;
    }
    // この口座はサーバー側で終了している。別の接続情報に替わっていれば触らない。
    if (readLegacy()?.id === legacy.id) storage.removeItem(LEGACY);
    return null;
  };
  /** この画面が残高を確かめた口座。抽選は、確かめた口座にだけ送る。 */
  let confirmed: string | null = null;
  const status = async () => {
    const legacy = boundLegacy();
    const chosen = vault();
    if (legacy) {
      const state = await settleLegacy(legacy);
      if (state) return { state, path: legacyAccount(legacy).path };
      // 旧口座の片付けを待つ間に選び直された保存へ、続きの照会を送らない。
      if (chosen && vault()?.id !== chosen.id) throw switched();
    }
    const target = cloudAccount();
    const waiting = waitingAck(target);
    await call(target, "initialize", {});
    if (!sameAccountNow(target.path)) throw switched();
    const state = await call(target, "daily", {});
    if (!state.pending) forgetAck(target.path, waiting);
    return { state, path: target.path };
  };
  return {
    async status() {
      const { state, path } = await status();
      confirmed = path;
      return state;
    },
    async draw(count: 1 | 10) {
      const target = account();
      if (confirmed !== null && target.path !== confirmed) throw switched();
      const link = target.link;
      if (
        link.request &&
        (link.request.count !== count || link.request.phase !== "draw")
      )
        throw Error("先に前回の補給を再確認してください");
      const resent = !!link.request;
      link.request ??= { requestId: crypto.randomUUID(), count, phase: "draw" };
      target.save(link);
      const { requestId } = link.request;
      try {
        return await call(target, "draw", { requestId, count });
      } catch (error) {
        // 初めて送った要求は、拒まれても残す。再送が拒まれた時だけ、別の端末で受領が
        // 済んだ（使用済みの抽選ID）等で、もう成立しない要求かを口座に確かめる。
        if (!resent || (error as SupplyError).status !== 409) throw error;
        const state = await call(target, "daily", {});
        if (!state.pending) forgetRequest(target.path, requestId, "draw");
        return state;
      }
    },
    /** 確定結果を端末の保存へ書く直前に、今の進行が使う口座の結果かを確かめる。 */
    assertOwner(requestId: string) {
      const owner = owners.get(requestId);
      if (owner?.path !== account().path || owner.epoch !== progress())
        throw switched();
    },
    async acknowledge(requestId: string) {
      const target = account();
      const owner = owners.get(requestId);
      if (owner !== undefined && owner.path !== target.path)
        throw Error("補給の接続先が切り替わりました");
      const current = target.link.request;
      // 古い画面の受領確認で、別の画面が始めた次の補給を上書きしない。
      if (!current || current.requestId === requestId) {
        // ACKの再送をdrawの再送と区別する。受領保存の後にだけ呼ぶ。
        target.link.request = {
          requestId,
          count: current?.count ?? 1,
          phase: "ack",
        };
        target.save(target.link);
      }
      const state = await call(target, "ack", { requestId });
      forgetAck(target.path, requestId);
      return state;
    },
    pendingRequest() {
      const legacy = readLegacy();
      // クラウド保存の作成前は要求を持たない（作成案内はstatusで出す）。
      if (!legacy && !vault()) return undefined;
      const target = account();
      // 確かめた後に切り替わった口座の要求を、この画面の続きとして見せない。
      return confirmed === null || target.path === confirmed
        ? target.link.request
        : undefined;
    },
  };
}
