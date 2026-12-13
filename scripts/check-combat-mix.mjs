// Isolated browser. Sample only the game SE bus, before the shared compressor.
// No microphone or system capture. On-disk WAVs are local review material.
import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";
const origin = process.env.ORIGIN ?? "http://127.0.0.1:5186";
assert.equal(new URL(origin).hostname, "127.0.0.1");
const out = process.argv[2] ?? "dist-validation/combat-mix";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage({ serviceWorkers: "block" });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/src/client/front-app.ts*", (r) =>
    r.fulfill({ contentType: "text/javascript", body: "export {};" }),
  );
  await page.goto(origin + "/front", { waitUntil: "networkidle" });
  await page.evaluate(async () => {
    const { Sound } = await import("/src/client/audio.ts");
    const sound = new Sound();
    sound.setControlVoiceEnabled(false);
    sound.soldierVoiceEnabled = false;
    sound.setVolumes(0.55, 0, 1);
    const start = document.createElement("button");
    start.textContent = "試験開始";
    start.onclick = () => sound.unlock();
    document.body.replaceChildren(start);
    window.reviewSound = sound;
  });
  await page.getByRole("button", { name: "試験開始" }).click();
  const report = await page.evaluate(async () => {
    const { event, createWorld, addPlayer } =
      await import("/src/shared/game.ts");
    const sound = window.reviewSound,
      c = sound.context;
    await sound.load();
    if (c.state !== "running") throw Error("AudioContext " + c.state);
    const store = new Float32Array(c.sampleRate * 20);
    const source = `registerProcessor("capture-mix",class extends AudioWorkletProcessor{
      process(inputs){
        if(inputs[0]?.length) this.port.postMessage({start:currentFrame,samples:inputs[0][0]});
        return true;
      }
    })`;
    const url = URL.createObjectURL(
      new Blob([source], { type: "text/javascript" }),
    );
    await c.audioWorklet.addModule(url);
    URL.revokeObjectURL(url);
    const capture = new AudioWorkletNode(c, "capture-mix");
    const base = Math.round(c.currentTime * c.sampleRate);
    capture.port.onmessage = ({ data }) => {
      const offset = data.start - base;
      if (offset >= 0 && offset + data.samples.length < store.length)
        store.set(data.samples, offset);
    };
    sound.master.connect(capture);
    capture.connect(c.destination);
    const world = createWorld("listen", 11, 1);
    const p = addPlayer(world, "me");
    addPlayer(world, "other");
    world.phase = "battle";
    const pause = (ms) => new Promise((r) => setTimeout(r, ms));
    const update = () => sound.update(world, "me", 0, true);
    const send = (type, more = {}) =>
      event(world, { owner: "me", x: p.x, y: 1, z: p.z - 8, type, ...more });
    const shot = () => send("shot", { weapon: "rifle", z: p.z });
    const hit = () =>
      send("hit", { amount: 22, weapon: "rifle", enemyKind: "ant" });
    const kill = () => send("kill");
    const arc = () =>
      send("burst", { frontEffect: "chain-lightning", silent: true });
    update();
    await pause(480);
    const sections = [];
    async function hear(name, emit) {
      world.time += 3;
      emit();
      const at = Math.round(c.currentTime * c.sampleRate) - base;
      update();
      sections.push({
        name,
        at,
        accents: sound.accents.active.size,
        total: sound.voices.size + sound.accents.active.size,
      });
      update();
      await pause(820);
    }
    await hear("shot", shot);
    await hear("hit", hit);
    await hear("kill", kill);
    await hear("hit-shot", () => {
      shot();
      hit();
    });
    await hear("arc-three", () => {
      shot();
      hit();
      for (let i = 0; i < 3; i++) {
        kill();
        if (i) arc();
      }
    });
    await hear("arc-five", () => {
      shot();
      hit();
      for (let i = 0; i < 5; i++) {
        kill();
        if (i) arc();
      }
    });
    await hear("mixed", () => {
      shot();
      hit();
      arc();
      arc();
    });
    await hear("ally", () => send("kill", { owner: "other" }));
    await hear("silent", () => send("burst", { silent: true }));
    sound.setVolumes(0.55, 0, 0);
    await hear("muted", () => {
      shot();
      hit();
      kill();
      arc();
    });
    sound.setVolumes(0.55, 0, 1);
    await hear("resume", () => {});
    // Re-entering the same session can deliver the last snapshot twice.
    sound.update(null, "me", 0, false);
    await hear("rejoin", kill);
    shot();
    hit();
    update();
    const active = sound.accents.active.size;
    sound.update(world, "me", 0, false);
    const paused = sound.accents.active.size;
    // The last kill of the active step opens a reward. There is no replay,
    // and the next two kills still sound like numbers four and five.
    world.time += 3;
    kill();
    kill();
    update();
    world.time += 0.1;
    kill();
    send("kill", { owner: "other" });
    sound.update(world, "me", 0, false, true);
    const choosing = sound.accents.active.size;
    sound.update(world, "me", 0, false, true);
    update();
    const resumed = sound.accents.active.size;
    const nextRate = () => {
      world.time += 0.15;
      kill();
      update();
      return [...sound.accents.active].at(-1)?.playbackRate.value;
    };
    const reward = { choosing, resumed, fourth: nextRate(), fifth: nextRate() };
    const loaded = ["rifle", "kill", "impactShell"].filter((k) =>
      sound.buffers.has(k),
    );
    const rate = c.sampleRate;
    capture.disconnect();
    sound.stop();
    await c.close();
    for (const s of sections) {
      const sample = store.slice(s.at, s.at + Math.round(rate * 0.66));
      s.peak = sample.reduce((n, v) => Math.max(n, Math.abs(v)), 0);
      s.rms = Math.sqrt(sample.reduce((n, v) => n + v * v, 0) / sample.length);
      const pcm = Int16Array.from(sample, (v) =>
        Math.round(32767 * Math.max(-1, Math.min(1, v))),
      );
      let bytes = "";
      const buf = new Uint8Array(pcm.buffer);
      for (let i = 0; i < buf.length; i += 4096)
        bytes += String.fromCharCode(...buf.subarray(i, i + 4096));
      s.pcm = btoa(bytes);
    }
    return { sections, active, paused, loaded, rate, reward };
  });
  for (const s of report.sections) {
    const pcm = Buffer.from(s.pcm, "base64");
    delete s.pcm;
    const header = Buffer.alloc(44);
    header.write("RIFF");
    header.writeUInt32LE(36 + pcm.length, 4);
    header.write("WAVEfmt ", 8);
    header.writeUInt32LE(16, 16);
    header.writeUInt16LE(1, 20);
    header.writeUInt16LE(1, 22);
    header.writeUInt32LE(report.rate, 24);
    header.writeUInt32LE(report.rate * 2, 28);
    header.writeUInt16LE(2, 32);
    header.writeUInt16LE(16, 34);
    header.write("data", 36);
    header.writeUInt32LE(pcm.length, 40);
    writeFileSync(out + "/" + s.name + ".wav", Buffer.concat([header, pcm]));
    console.log(
      s.name,
      s.accents,
      s.total,
      s.peak.toFixed(4),
      s.rms.toFixed(4),
    );
  }
  writeFileSync(out + "/levels.json", JSON.stringify(report, null, 2));
  assert.deepEqual(errors, []);
  assert.equal(report.loaded.length, 3);
  assert.equal(report.active, 2);
  assert.equal(report.paused, 0);
  assert.equal(report.reward.choosing, 0);
  assert.equal(report.reward.resumed, 0);
  assert.equal(report.reward.fourth, 1);
  assert.ok(report.reward.fifth > 1);
  assert.deepEqual(
    report.sections.map((s) => s.accents),
    [1, 1, 1, 2, 3, 3, 3, 0, 0, 0, 0, 0],
  );
  for (const s of report.sections) {
    assert.ok(s.total <= 32 && s.peak < 1);
    if (["silent", "muted", "resume", "rejoin"].includes(s.name))
      assert.ok(s.peak < 0.0001);
    else assert.ok(s.rms > 0.0001);
  }
} finally {
  await browser.close();
}
