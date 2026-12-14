import type { Sound } from "./audio";

// ゲームの本体に含め、音声パックや再生時の通信に頼らず流す。
const clips = import.meta.glob<string>("./assets/tutorial-voice/*.mp3", {
  eager: true,
  query: "?inline",
  import: "default",
});

const clipUrl = (id: string) => clips[`./assets/tutorial-voice/${id}.mp3`];

export class TutorialVoice {
  private pending: { id: string; url: string }[] = [];
  private playing?: string;

  constructor(private readonly sound: Sound) {}

  say(...ids: string[]) {
    for (const id of ids) {
      const url = clipUrl(id);
      if (url) this.pending.push({ id, url });
    }
    this.resume();
  }

  sayGuide = (id: string) => (clipUrl(id) ? this.say(id) : this.sound.say(id));

  /** 済んだ手順の未再生分だけを取り下げる。発話中の台詞には触れない。 */
  discardPending(...ids: string[]) {
    this.pending = this.pending.filter((clip) => !ids.includes(clip.id));
  }

  isPlaying(id: string) {
    return this.playing === id;
  }

  /** 発話中の一文は最後まで。まだ再生していない古い案内だけを入れ替える。 */
  afterCurrent(...ids: string[]) {
    this.pending = [];
    this.say(...ids);
  }

  replace(...ids: string[]) {
    this.stop();
    this.say(...ids);
  }

  stop() {
    this.pending = [];
    this.sound.stopTutorialVoice();
  }

  resume() {
    if (this.playing || !this.sound.context) return;
    for (let clip = this.pending.shift(); clip; clip = this.pending.shift()) {
      const started = this.sound.playTutorialVoice(clip, () => {
        this.playing = undefined;
        this.resume();
      });
      if (started) {
        this.playing = clip.id;
        return;
      }
    }
  }
}
