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
    // レポートなど同じ文書内のダイアログには閉じた後の画面が必要。
    leaveToHome();
    proceed();
  }

  return { leave, leaveToHome, leaveForMenu };
}
