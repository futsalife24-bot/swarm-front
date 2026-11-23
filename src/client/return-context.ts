/**
 * 戻り文脈：設定の音声設定から別画面（ショップ）へ移るとき、入口の状態を持ち運び、
 * 「戻る」で同じ画面・選択・スクロール・フォーカスへ復元するための共通の型。
 * 画面ごとの分岐は増やさず、入口側が文脈を作り、出口側は渡された文脈をそのまま返す。
 */
export type VoiceRole = "control" | "soldier";

/** 案内先の商品（役割と商品ID）。 */
export interface VoiceTarget {
  readonly role: VoiceRole;
  readonly voice: string;
}

/** サウンドテストから音声設定へ入った場合の、試聴中の曲。 */
export interface SoundTestEntry {
  readonly track: string;
}

/** 音声設定へ戻るときに復元する状態。 */
export interface VoiceSettingsReturn {
  /** サウンドテスト経由で入ったなら、閉じたときの戻り先。 */
  readonly via?: SoundTestEntry;
  /** 案内ボタンを押した時点の本文スクロール位置。 */
  readonly scrollTop?: number;
  /** 案内ボタンを押した行（戻ったときにフォーカスを返す）。 */
  readonly focus?: VoiceTarget;
}

/** 音声設定から商品を案内する入口。行き先は対象の商品と戻り文脈を受け取る。 */
export type OpenVoiceShop = (
  target?: VoiceTarget,
  back?: VoiceSettingsReturn,
) => void;
