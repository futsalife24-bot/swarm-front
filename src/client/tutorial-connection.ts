import "./tutorial-connection.css";
import type { TutorialVoice } from "./tutorial-voice";

export function openTutorialConnection(
  logo: SVGElement | null,
  voice: TutorialVoice,
  reduced: boolean,
  choose: (train: boolean) => void,
) {
  const dialog = document.createElement("dialog");
  dialog.className = "tutorial-connection";
  dialog.dataset.reduced = String(reduced);
  dialog.setAttribute("aria-labelledby", "tutorial-connection-title");
  dialog.innerHTML = `
    <div class="tutorial-link-mark" aria-hidden="true"></div>
    <p class="tutorial-link-status" role="status">管制リンクに接続中<span aria-hidden="true"><i></i><i></i><i></i></span></p>
    <h1 id="tutorial-connection-title">基礎訓練</h1>
    <div class="tutorial-link-actions">
      <button id="pt-offer-later" type="button" disabled>訓練を受けずに進む</button>
      <button id="pt-offer-training" type="button" class="primary" disabled>基礎訓練を受ける</button>
    </div>`;
  if (logo) dialog.firstElementChild!.append(logo.cloneNode(true));
  const accept = dialog.querySelector<HTMLButtonElement>("#pt-offer-training")!;
  const decline = dialog.querySelector<HTMLButtonElement>("#pt-offer-later")!;
  const finish = (train: boolean) => {
    if (!dialog.open || accept.disabled) return;
    dialog.close();
    dialog.remove();
    choose(train);
  };
  accept.onclick = () => finish(true);
  decline.onclick = () => finish(false);
  dialog.addEventListener("cancel", (event) => event.preventDefault());
  document.body.append(dialog);
  dialog.showModal();
  const firstVoice = reduced ? "tut2-open-1-plain" : "tut2-open-1";
  voice.replace(firstVoice, "tut2-open-2", "tut-offer");
  setTimeout(
    () => {
      dialog.querySelector(".tutorial-link-status")!.textContent =
        "管制リンク確立";
      dialog.dataset.connected = "true";
      accept.disabled = decline.disabled = false;
      accept.focus({ preventScroll: true });
    },
    reduced ? 0 : 600,
  );
}
