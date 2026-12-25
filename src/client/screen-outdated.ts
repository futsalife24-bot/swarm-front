import { RELOAD_STATUS } from "../shared/screen-version";

export const SCREEN_OUTDATED_EVENT = "swarm-screen-outdated";
/** 保存や補給の応答が「画面が古い」なら、再読み込みの案内を出す。 */
export function noteOutdatedScreen(status: number) {
  if (status === RELOAD_STATUS && typeof window !== "undefined")
    window.dispatchEvent(new Event(SCREEN_OUTDATED_EVENT));
}
