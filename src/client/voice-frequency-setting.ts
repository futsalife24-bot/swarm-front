import {
  isVoiceFrequency,
  loadVoiceFrequency,
  saveVoiceFrequency,
  VOICE_FREQUENCY_LABELS,
  type VoiceCategory,
} from "./voice-frequency";

export const VOICE_PREVIEW_OMITTED =
  "この台詞は発言頻度の設定で省略されました。";

export function mountVoiceFrequency(
  after: Element,
  category: VoiceCategory,
  status: HTMLElement,
  onSaved?: () => void,
) {
  const label = document.createElement("label");
  label.className = "voice-frequency-setting";
  const name =
    category === "control" ? "管制AIの発言頻度" : "兵士の発言頻度";
  label.textContent = name;
  const select = document.createElement("select");
  select.setAttribute("aria-label", name);
  for (const [value, text] of Object.entries(VOICE_FREQUENCY_LABELS)) {
    select.add(new Option(text, value));
  }
  select.value = loadVoiceFrequency(category);
  select.onchange = () => {
    if (
      isVoiceFrequency(select.value) &&
      saveVoiceFrequency(category, select.value)
    ) {
      status.textContent = "設定を保存しました。";
      onSaved?.();
    } else {
      select.value = loadVoiceFrequency(category);
      status.textContent = "設定を保存できませんでした。";
    }
  };
  label.append(select);
  after.after(label);
}
