import type { Sound } from "./audio";
import { updateCooldowns } from "./hud";
import type { Controls } from "./input";
import { placeControls, updateScopeButtons, type Layout } from "./layout";
import type { Renderer } from "./render";
import { stats, WEAPONS, type Weapon } from "../shared/defs";
import { retireEvents } from "../shared/game";
import {
  createTrainingWorld,
  resetTargets,
  stepTraining,
} from "../shared/training";

export interface LayoutTrainingConfig {
  controls: Controls;
  view: Renderer;
  sound: Sound;
  weapons?: Weapon[];
}

let advance: ((dt: number) => void) | undefined;

export function renderLayoutTraining(dt: number) {
  if (!advance) return false;
  advance(dt);
  return true;
}

/** 編集中の配置で試し撃ちし、元の戦況や保存は使わない。 */
export function openLayoutTraining(
  root: HTMLElement,
  draft: Layout,
  savedLayout: Layout,
  { controls, view, sound, weapons }: LayoutTrainingConfig,
  onExit: () => void,
) {
  if (advance) return;
  const editor = root.querySelector<HTMLElement>(".layout-editor")!;
  const hud = document.getElementById("hud")!;
  const inputs = document.getElementById("controls")!;
  const pause = document.getElementById("pause")!;
  const scope = document.getElementById("scope-overlay")!;
  const revive = document.getElementById("revive")!;
  const formerVisibility = [hud, inputs, pause, scope, revive].map(
    (element) => ({ element, hidden: element.hidden }),
  );
  const hudContent = Array.from(hud.childNodes);
  const screen = document.body.dataset.screen ?? "layout";
  const pauseAction = pause.onclick;
  const voice = sound.soldierVoiceEnabled;
  const { yaw, pitch } = controls.input;
  const events = new AbortController();
  const options = { signal: events.signal };
  const world = createTrainingWorld(
    weapons?.length === 2 ? weapons : undefined,
  );
  world.run = crypto.randomUUID();
  const panel = document.createElement("div");
  panel.className = "layout-training";
  panel.innerHTML = `
    <section class="training-toolbar">
      <div><b>訓練射撃場</b><small>固定標的 · 報酬なし</small></div>
      <output id="training-stats">編集途中のボタン配置・濃さで試せます</output>
      <button id="training-reset" type="button">標的リセット</button>
      <button id="training-exit" type="button">配置設定に戻る</button>
    </section>
    <div id="training-start-panel">
      <button id="training-start" type="button" class="primary">タップして試し撃ち開始</button>
      <p>移動・照準・射撃・装填・切替・回避を試せます</p>
    </div>`;
  const startPanel = panel.querySelector<HTMLElement>("#training-start-panel")!;
  const start = panel.querySelector<HTMLButtonElement>("#training-start")!;
  const status = panel.querySelector<HTMLOutputElement>("#training-stats")!;
  let started = false;
  let paused = false;
  let accumulator = 0;

  editor.hidden = true;
  root.append(panel);
  document.body.dataset.screen = "battle";
  document.body.classList.add("training-mode");
  controls.reset();
  controls.input.yaw = controls.input.pitch = 0;
  sound.soldierVoiceEnabled = false;
  hud.innerHTML = '<div class="crosshair" aria-hidden="true">+</div>';
  hud.hidden =
    inputs.hidden =
    pause.hidden =
    scope.hidden =
    revive.hidden =
      true;
  placeControls(draft);

  const onPause = () => {
    if (!started || paused) return;
    paused = true;
    controls.reset();
    if (document.pointerLockElement) document.exitPointerLock();
    start.textContent = "試し撃ちを再開";
    startPanel.hidden = false;
    start.focus();
  };
  const close = () => {
    advance = undefined;
    events.abort();
    controls.enabled = false;
    controls.reset();
    controls.setScopeAvailable(false);
    controls.input.yaw = yaw;
    controls.input.pitch = pitch;
    if (document.pointerLockElement) document.exitPointerLock();
    sound.stop(true);
    sound.soldierVoiceEnabled = voice;
    hud.replaceChildren(...hudContent);
    for (const { element, hidden } of formerVisibility) element.hidden = hidden;
    pause.onclick = pauseAction;
    document.body.classList.remove("training-mode");
    if (document.body.dataset.screen === "battle" && editor.isConnected)
      document.body.dataset.screen = screen;
    panel.remove();
    if (!editor.isConnected) return;
    placeControls(savedLayout);
    editor.hidden = false;
    onExit();
  };
  start.onclick = () => {
    started = true;
    paused = false;
    startPanel.hidden = true;
    sound.unlock();
    hud.hidden = inputs.hidden = pause.hidden = false;
  };
  panel.querySelector<HTMLButtonElement>("#training-exit")!.onclick = close;
  panel.querySelector<HTMLButtonElement>("#training-reset")!.onclick = () =>
    resetTargets(world);
  pause.onclick = onPause;
  window.addEventListener(
    "keydown",
    (event) => {
      if (event.code === "Escape") onPause();
    },
    options,
  );
  window.addEventListener("resize", () => placeControls(draft), options);
  window.addEventListener("blur", onPause, options);
  document.addEventListener(
    "visibilitychange",
    () => {
      if (document.hidden) onPause();
    },
    options,
  );
  advance = (dt) => {
    if (!panel.isConnected) {
      close();
      return;
    }
    const active = started && !paused && !document.hidden;
    controls.enabled = active;
    controls.setScopeAvailable(active);
    updateScopeButtons(draft, {
      visible: started,
      available: active,
      scoped: controls.scoped,
    });
    scope.hidden = !controls.scoped;
    if (active) {
      accumulator += dt;
      while (accumulator >= 0.05) {
        stepTraining(world, controls.read());
        accumulator -= 0.05;
      }
    } else accumulator = 0;
    const player = world.players[0];
    if (started) {
      const weapon = player.weapons[player.slot];
      status.textContent = `${WEAPONS[weapon.kind].name}　${player.ammo[player.slot]} / ${stats(weapon).mag}　${player.reload > 0 ? "装填中" : "固定標的に射撃"}`;
      updateCooldowns(world, "training", true);
    }
    sound.update(world, "training", controls.input.yaw, active);
    view.render(
      world,
      "training",
      dt,
      controls.input.yaw,
      controls.input.pitch,
      undefined,
      active,
      controls.scoped,
      controls.aiming,
    );
    retireEvents(
      world,
      Math.min(view.consumed(world.run), sound.consumed(world.run)),
    );
  };
  start.focus();
}
