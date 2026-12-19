import { expect, it, vi } from "vitest";
import { createFrontExit } from "../src/client/front-exit";
import { visitCampaignMenu } from "../src/client/menu-navigation";
import { navigateMenu } from "../src/client/menu-route";

vi.mock("../src/client/menu-route", () => ({ navigateMenu: vi.fn() }));

it("退出時は後処理後にタイトルへ移動し、結果のメニュー選択時は選択先にだけ移動する", () => {
  const cleanup = vi.fn();
  const home = vi.fn();
  const { leave, leaveForMenu } = createFrontExit(cleanup, home);
  const base = import.meta.env.BASE_URL;

  leave();
  expect(cleanup).toHaveBeenCalledBefore(vi.mocked(navigateMenu));
  expect(home).not.toHaveBeenCalled();
  expect(navigateMenu).toHaveBeenCalledExactlyOnceWith(
    base + "?base=1&menu=title",
    undefined,
  );

  vi.clearAllMocks();
  leaveForMenu(() => visitCampaignMenu("base"));
  expect(cleanup).toHaveBeenCalledBefore(vi.mocked(navigateMenu));
  expect(navigateMenu).toHaveBeenCalledExactlyOnceWith(
    base + "?base=1&menu=base",
    undefined,
  );
});
