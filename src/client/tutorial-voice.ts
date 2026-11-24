import type { Sound } from "./audio";

// ゲームの本体に含め、音声パックや再生時の通信に頼らず流す。
const clips = import.meta.glob<string>("./assets/tutorial-voice/*.mp3", {
  eager: true,
  query: "?inline",
  import: "default",
});

const clipUrl = (id: string) => clips[`./assets/tutorial-voice/${id}.mp3`];

export class TutorialVoice {
  private pending: {
    id: string;
    url: string;
    from?: number;
    until?: number;
  }[] = [];
  private playing = false;

  constructor(private readonly sound: Sound) {}

  say(...ids: string[]) {
    for (const id of ids) {
      const url = clipUrl(id);
      if (url) this.pending.push({ id, url });
    }
    this.advance();
  }

  sayGuide = (id: string) => (clipUrl(id) ? this.say(id) : this.sound.say(id));

  replace(...ids: string[]) {
    this.stop();
    this.say(...ids);
  }

  stop() {
    this.pending = [];
    this.sound.stopTutorialVoice();
  }

  private advance() {
    if (this.playing) return;
    for (let clip = this.pending.shift(); clip; clip = this.pending.shift()) {
      this.playing = this.sound.playTutorialVoice(clip, () => {
        this.playing = false;
        this.advance();
      });
      if (this.playing) return;
    }
  }
}
