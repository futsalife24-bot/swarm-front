import "./client/boot-screen";
import { installExitConfirmation } from "./client/exit-confirmation";
installExitConfirmation();
import { installCleanCapture } from "./client/clean-capture";
import "./client/clean-capture.css";
installCleanCapture();
import { installPlayerProfile } from "./client/player-profile";
import "./client/app-install";
import { installInviteLaunch } from "./client/invite-launch";
import { startWithSaveWriter } from "./client/save-writer";
import { installScreenUpdateNotice } from "./client/screen-update";
import { track, trackReturn } from "./client/analytics";
import { loadNetworkSession } from "./client/network";
import {
  checkDeveloperSession,
  developerRequested,
} from "./client/developer-access";
import { mountFirstPlayCheckBanner } from "./client/first-play-check";

async function boot() {
  // 初回プレイ確認モード中は、どの入口でも常時表示バーを出す。
  mountFirstPlayCheckBanner();
  track("view");
  trackReturn();
  installInviteLaunch();
  installScreenUpdateNotice();
  installPlayerProfile();
  const url = new URL(location.href);
  // Old shared links retain their progress, but no longer select a separate edition.
  url.searchParams.delete("playtest");
  if (url.searchParams.get("training") === "1") {
    for (const key of ["training", "tutorial", "course"])
      url.searchParams.delete(key);
  }
  let allowed = false;
  if (developerRequested) {
    allowed = await checkDeveloperSession();
    if (!allowed) {
      url.searchParams.delete("developer");
    }
  }
  history.replaceState(null, "", url);
  const launch = async () => {
    if (
      !developerRequested &&
      url.searchParams.get("base") !== "1" &&
      (url.searchParams.get("coop") === "1" ||
        !!loadNetworkSession() ||
        /^[a-f0-9]{32}$/.test(url.hash.slice(1)))
    ) {
      await import("./main");
    } else {
      await import("./client/playtest-app");
    }
  };
  if (allowed) await launch();
  else startWithSaveWriter(launch);
}
void boot();
