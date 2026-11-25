import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { BUDDY_ASSETS, type BuddyMotion } from "./buddy-assets";
import { gardenContactShadow, makeBuddyGarden } from "./buddy-care-garden";
import { buddyCareReaction, type BuddyCareReaction } from "./buddy-care";
import { disposeBuddyModel } from "./buddy-visuals";
import { getMenuReducedMotion } from "./menu-effects";

const FRAME_MS = 1000 / 30;
const VIEW_HALF_HEIGHT = 1.22;
const MIN_VIEW_HALF_WIDTH = 2;
const FACING = -0.98;
const TAU = Math.PI * 2;
const forward = new T.Vector3(Math.sin(FACING), 0, Math.cos(FACING));

const smooth = (t: number) => {
  const x = T.MathUtils.clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
};

export function mountOrihaPlaza(
  canvas: HTMLCanvasElement,
  dish: HTMLElement,
  onReady: () => void,
  onFallback: () => void,
) {
  const scene = new T.Scene();
  const body = new T.Group();
  const camera = new T.OrthographicCamera(
    -MIN_VIEW_HALF_WIDTH,
    MIN_VIEW_HALF_WIDTH,
    VIEW_HALF_HEIGHT,
    -VIEW_HALF_HEIGHT,
    0.1,
    30,
  );
  camera.position.set(0.55, 5.88, 5.6);
  camera.lookAt(0.21, 0.43, 0);
  camera.updateMatrixWorld();
  const light = new T.DirectionalLight(0xffdfb1, 2.15);
  light.position.set(-2.2, 4, 2.5);
  const shadow = new T.Mesh(
    new T.PlaneGeometry(0.86, 2.62),
    new T.MeshBasicMaterial({
      map: gardenContactShadow(),
      transparent: true,
      depthWrite: false,
    }),
  );
  shadow.rotation.x = -Math.PI / 2;
  scene.add(
    light,
    new T.HemisphereLight(0xeaf3df, 0x58604c, 1.65),
    makeBuddyGarden(),
    shadow,
    body,
  );
  body.scale.setScalar(2.32);
  const contact = new T.Box3();
  const dishPlace = forward.clone().multiplyScalar(1.53);
  dishPlace.y = 0.045;
  const projection = new T.Vector3();
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  let renderer: T.WebGLRenderer | undefined;
  let mixer: T.AnimationMixer | undefined;
  let asset: T.Group | undefined;
  const actions = new Map<string, T.AnimationAction>();
  let playing: T.AnimationAction | undefined;
  let active = false;
  let dead = false;
  let ready = false;
  let frame = 0;
  let lastDraw = 0;
  let width = 0;
  let height = 0;
  let stage = 0;
  let idle = 0;
  let wasCalm = false;
  let reaction:
    | {
        kind: BuddyCareReaction;
        elapsed: number;
        plan: ReturnType<typeof buddyCareReaction>;
      }
    | undefined;

  function drawPose(ms: number, calm: boolean) {
    const cue = reaction;
    const t = cue ? Math.min(cue.elapsed / cue.plan.duration, 1) : 0;
    const phase = (idle % 12_000) / 1000;
    const resting = stage >= 1 && phase > 8;
    let motion: BuddyMotion = calm
      ? "Idle"
      : (cue?.plan.motion ?? (resting ? "Coil" : "Idle"));
    let yaw = FACING;
    let pitch = 0;
    body.position.set(0, 0, 0);
    if (!calm) {
      switch (cue?.kind) {
        case "feed": {
          const approach = smooth(Math.min(t / 0.32, (1 - t) / 0.24));
          const dip = smooth(Math.min((t - 0.3) / 0.16, (0.77 - t) / 0.15));
          body.position.copy(forward).multiplyScalar(0.42 * approach);
          pitch = 0.23 * dip;
          if (dip > 0.1) motion = "Idle";
          break;
        }
        case "play":
          yaw += TAU * smooth(t);
          body.position.y =
            0.41 *
            Math.abs(Math.sin(Math.PI * cue.plan.hops * t)) *
            (1 - 0.35 * t);
          break;
        case "pet": {
          const near = smooth(Math.min(t / 0.3, (1 - t) / 0.3));
          body.position.set(
            near * (0.32 + 0.07 * Math.sin(TAU * 2 * t)),
            0,
            near * 0.34,
          );
          yaw += 0.23 * near;
          break;
        }
        case "tap":
          yaw += 0.6 * Math.sin(Math.PI * t);
          break;
        default:
          if (stage >= 1) yaw += 0.3 * Math.sin((TAU * phase) / 12);
      }
    }
    body.rotation.set(pitch, yaw, 0, "YXZ");
    const action = actions.get(motion)!;
    if (action !== playing) {
      const previous = playing;
      playing = action.reset().play();
      if (previous) {
        if (calm) previous.stop();
        else playing.crossFadeFrom(previous, 0.13, false);
      }
    }
    if (calm) mixer!.setTime(0);
    else mixer!.update(ms / 1000);
    // 通常の姿勢は胴の下端で接地させ、跳ねる演出の高さはそのまま使う。
    if (motion !== "Display") {
      body.updateMatrixWorld(true);
      body.position.y += 0.012 - contact.setFromObject(asset!, true).min.y;
    }
    shadow.position.copy(body.position);
    shadow.position.x -= 0.44 * Math.sin(yaw);
    shadow.position.z -= 0.44 * Math.cos(yaw);
    shadow.position.y = 0.008;
    shadow.rotation.z = yaw;
    shadow.material.opacity = 0.87 - 0.55 * Math.max(0, body.position.y);
  }

  function draw(now: number) {
    frame = 0;
    if (!active || dead || document.hidden || !renderer) return;
    const ms = lastDraw ? now - lastDraw : 0;
    if (lastDraw && ms < FRAME_MS - 3) {
      wake();
      return;
    }
    lastDraw = now;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;
    if (w !== width || h !== height) {
      width = w;
      height = h;
      renderer.setSize(w, h, false);
      camera.right = Math.max((VIEW_HALF_HEIGHT * w) / h, MIN_VIEW_HALF_WIDTH);
      camera.left = -camera.right;
      camera.top = (camera.right * h) / w;
      camera.bottom = -camera.top;
      camera.updateProjectionMatrix();
      projection.copy(dishPlace).project(camera);
      dish.style.left = `${(projection.x + 1) * 50}%`;
      dish.style.top = `${(1 - projection.y) * 50}%`;
    }
    const calm = reduced.matches || getMenuReducedMotion();
    const delta = Math.min(ms, 80);
    if (calm && !wasCalm) {
      mixer!.stopAllAction();
      playing = undefined;
      reaction = undefined;
    }
    wasCalm = calm;
    if (reaction) {
      reaction.elapsed += delta;
      if (reaction.elapsed >= reaction.plan.duration) reaction = undefined;
    } else idle += delta;
    drawPose(delta, calm);
    renderer.render(scene, camera);
    if (!ready) {
      ready = true;
      onReady();
    }
    if (!calm) wake();
  }

  function wake() {
    if (active && !dead && !document.hidden && renderer && !frame)
      frame = requestAnimationFrame(draw);
  }

  function stop() {
    cancelAnimationFrame(frame);
    frame = lastDraw = 0;
  }

  function visibility() {
    if (document.hidden) stop();
    else wake();
  }

  function dispose() {
    if (dead) return;
    dead = true;
    stop();
    observer.disconnect();
    canvas.removeEventListener("webglcontextlost", fail);
    document.removeEventListener("visibilitychange", visibility);
    document.removeEventListener("swarm-motion-preference", wake);
    reduced.removeEventListener("change", wake);
    if (asset) {
      mixer?.stopAllAction();
      mixer?.uncacheRoot(asset);
    }
    disposeBuddyModel(scene);
    renderer?.dispose();
    renderer?.forceContextLoss();
  }

  function fail() {
    if (dead) return;
    dispose();
    onFallback();
  }

  function start() {
    if (!active || dead || !mixer) return;
    try {
      if (!renderer) {
        renderer = new T.WebGLRenderer({
          canvas,
          alpha: true,
          antialias: true,
          powerPreference: "low-power",
        });
        renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5));
      }
      wake();
    } catch {
      fail();
    }
  }

  const observer = new ResizeObserver(wake);
  observer.observe(canvas);
  canvas.addEventListener("webglcontextlost", fail);
  document.addEventListener("visibilitychange", visibility);
  document.addEventListener("swarm-motion-preference", wake);
  reduced.addEventListener("change", wake);
  const url = `${import.meta.env.BASE_URL}assets/buddy/${BUDDY_ASSETS.oriha.file}`;
  void new GLTFLoader()
    .loadAsync(url)
    .then((gltf) => {
      if (dead) {
        disposeBuddyModel(gltf.scene);
        return;
      }
      asset = gltf.scene;
      asset.updateMatrixWorld(true);
      asset.position.y += 0.02 - contact.setFromObject(asset, true).min.y;
      body.add(asset);
      mixer = new T.AnimationMixer(asset);
      for (const clip of gltf.animations)
        actions.set(clip.name, mixer.clipAction(clip));
      if (
        ["Idle", "Follow", "Display", "Coil"].some((name) => !actions.has(name))
      ) {
        fail();
        return;
      }
      start();
    })
    .catch(fail);

  return {
    setActive(value: boolean) {
      active = value;
      if (value) start();
      else {
        stop();
        reaction = undefined;
      }
    },
    setStage(value: number) {
      stage = value;
    },
    react(kind: BuddyCareReaction) {
      if (reduced.matches || getMenuReducedMotion()) return;
      reaction = { kind, elapsed: 0, plan: buddyCareReaction(kind, stage) };
      wake();
    },
    dispose,
  };
}
