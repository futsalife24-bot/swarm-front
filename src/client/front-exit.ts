import { visitCampaignMenu } from "./menu-navigation";

export function createFrontExit(cleanup: () => void, home: () => void) {
  function leave() {
    cleanup();
    visitCampaignMenu("title");
  }

  function leaveToHome() {
    cleanup();
    home();
  }

  function leaveForMenu(proceed: () => void) {
    cleanup();
    proceed();
  }

  return { leave, leaveToHome, leaveForMenu };
}
