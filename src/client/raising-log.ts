// 段階0の記録を、この端末だけに直近100戦ぶん残す。外へは送らない。
// 進行の保存とは別のキーを使う（進行の保存が変わると中断した戦闘に戻れない）。
import type { World } from "../shared/game";
import {
  finishRaisingMeter,
  raisingGain,
  startRaisingMeter,
  type RaisingMeter,
} from "../shared/raising-meter";

const LOG_KEY = "swarm-raising-log-v1";
const ENABLED_KEY = "swarm-raising-log-enabled";
export const RAISING_LOG_LIMIT = 100;

export interface RaisingResult {
  mode: "campaign" | "survival";
  outcome: "victory" | "defeat" | "retire" | "return";
  stage?: number;
  difficulty?: string;
  test?: boolean;
}
export interface RaisingEntry extends RaisingMeter, RaisingResult {
  version: 1;
  at: number;
  time: number;
  gain: number;
}
type LogStorage = Pick<Storage, "getItem" | "setItem">;

// 記録の失敗で戦闘や結果画面を止めないため、保存領域の例外はここで止める。
export function raisingLogEnabled(storage?: LogStorage) {
  try {
    return (storage ?? localStorage).getItem(ENABLED_KEY) === "1";
  } catch {
    return false;
  }
}
export function setRaisingLogEnabled(on: boolean, storage?: LogStorage) {
  try {
    (storage ?? localStorage).setItem(ENABLED_KEY, on ? "1" : "0");
    return true;
  } catch {
    return false;
  }
}
export function readRaisingLog(storage?: LogStorage): RaisingEntry[] {
  try {
    const value: unknown = JSON.parse(
      (storage ?? localStorage).getItem(LOG_KEY) ?? "[]",
    );
    return Array.isArray(value) ? (value as RaisingEntry[]) : [];
  } catch {
    return [];
  }
}
export function beginRaisingLog(
  w: World,
  owner: string,
  resumed = false,
  storage?: LogStorage,
) {
  if (raisingLogEnabled(storage)) startRaisingMeter(w, owner, resumed);
}
export function recordRaisingResult(
  w: World,
  result: RaisingResult,
  storage?: LogStorage,
) {
  const meter = finishRaisingMeter(w);
  if (!meter) return;
  const entry: RaisingEntry = {
    version: 1,
    at: Date.now(),
    time: w.time,
    gain: raisingGain(
      meter,
      result.mode === "campaign" && result.outcome === "victory",
    ),
    ...meter,
    ...result,
  };
  try {
    (storage ?? localStorage).setItem(
      LOG_KEY,
      JSON.stringify(
        [...readRaisingLog(storage), entry].slice(-RAISING_LOG_LIMIT),
      ),
    );
  } catch {
    /* 容量不足などでは、この1戦の記録だけをあきらめる。 */
  }
}
export const raisingLogJson = (storage?: LogStorage) =>
  JSON.stringify(readRaisingLog(storage), null, 2);
