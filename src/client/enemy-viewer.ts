import * as T from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { enemyGeometry } from "./enemy-model";
import type { Enemy } from "../shared/game";
import { omegaPads } from "../shared/catena-omega";
import { WORM_UNIT_COUNT } from "../shared/worm";
import type { ReportEnemyKind } from "../shared/enemy-identity";
import { harrowSpinRotation } from "../shared/harrow-motion";
import { HARROW } from "../shared/harrow";
import {
  HARROW_LANDING_RECOVERY,
  HARROW_LAND_PEAK,
} from "./harrow-motion-polish";
import {
  loadEnemyMotion,
  HoundMotionBatch,
  type HoundClip,
} from "./hound-motion";
import { STRUCTURE_ASSETS } from "./structure-motion";
import type { StructureVisualKind } from "./structure-motion";
import { applyGroundedRecoil, hasImpactPose } from "./combat-reaction";
import { PleatProcedural } from "./pleat-procedural";
import { FoundryWormView, FOUNDRY_WORM_ASSET } from "./foundry-worm";
import {
  ReportEffects,
  reportImpact,
  reportPose,
  reportWorm,
  type ReportMotion,
} from "./enemy-report-motion";
import {
  HARROW_REPORT_DIRECTION,
  HARROW_POSE_FRAMES,
  harrowMotionFrame,
} from "./harrow-report-camera";
import { BastionSpecimen, BASTION_REPORT_BOUNDS } from "./bastion-report";
import { advanceReportViewerTime } from "./report-playback-state";

export function createEnemyViewer(host: HTMLElement) {
  const renderer = new T.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.domElement.setAttribute(
    "aria-label",
    "敵の3Dモデル。ドラッグで回転、ピンチで拡大縮小",
  );
  host.append(renderer.domElement);
  const scene = new T.Scene();
  scene.add(new T.HemisphereLight(0xdcefff, 0x566577, 2.6));
  const light = new T.DirectionalLight(0xffffff, 3);
  light.position.set(4, 8, 6);
  scene.add(light);
  const camera = new T.PerspectiveCamera(38, 1, 0.01, 500);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enablePan = false;
  const material = new T.MeshStandardMaterial({
    vertexColors: true,
    metalness: 0.55,
    roughness: 0.5,
  });
  const model = new T.Group();
  scene.add(model);
  const render = () => renderer.render(scene, camera);
  controls.addEventListener("change", render);
  let radius = 1;
  let generation = 0,
    disposed = false,
    motion: HoundMotionBatch | undefined;
  let foundry: FoundryWormView | undefined;
  let foundryIdle: ReturnType<FoundryWormView["inspectionIdle"]> | undefined;
  let bastion: BastionSpecimen | undefined;
  let wormForm = false;
  let kind: ReportEnemyKind = "crawler";
  let mode: ReportMotion = "idle",
    time = 0,
    last = 0,
    still = false;
  let selectedHarrowAttack: HoundClip | undefined;
  let reacting = false;
  let pleat: PleatProcedural | undefined;
  const restingPleat = {
    body: { x: 0, y: 0.8, z: 0 },
    up: { x: 0, y: 1, z: 0 },
    forward: { x: 0, y: 0, z: -1 },
    scale: 1,
  };
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  const tint = new T.Color();
  const effects = new ReportEffects();
  scene.add(effects.root);
  const transform = new T.Matrix4();
  const restBounds = new T.Box3();
  let harrowDistance = 0;
  const cameraOffset = new T.Vector3();
  function harrowFraming(
    pose = reportPose(kind, mode, time, selectedHarrowAttack),
  ) {
    const frame = harrowMotionFrame(
      pose.clip,
      pose.sample,
      camera.fov,
      camera.aspect,
    );
    if (
      "diveLandingMix" in pose &&
      pose.diveLandingMix !== undefined &&
      pose.diveLandingMix < 1
    ) {
      const strike = harrowMotionFrame(
        "Dive",
        HARROW.diveDuration,
        camera.fov,
        camera.aspect,
      );
      frame.center.lerp(strike.center, 1 - pose.diveLandingMix);
      frame.distance = T.MathUtils.lerp(
        strike.distance,
        frame.distance,
        pose.diveLandingMix,
      );
    }
    frame.center.add(model.position);
    frame.center.y += pose.height;
    frame.center.z += "z" in pose ? (pose.z ?? 0) : 0;
    return frame;
  }
  function fitSpecimen() {
    // Keep the specimen and its effects in one coordinate system. Only the
    // report camera follows root movement; battle scale/trajectories are intact.
    const bounds =
      kind === "harrow" ? HARROW_POSE_FRAMES.idle.bounds : restBounds;
    model.position.copy(bounds.getCenter(new T.Vector3()).negate());
    radius = bounds.getBoundingSphere(new T.Sphere()).radius;
    bounds.getSize(halfSize).multiplyScalar(0.5);
  }
  function animatePose() {
    if (motion) {
      const pose = reportPose(kind, mode, time, selectedHarrowAttack);
      if ("diveLandingMix" in pose && pose.diveLandingMix !== undefined)
        motion.setPose(
          0,
          pose.clip,
          pose.sample,
          "Dive",
          HARROW.diveDuration,
          pose.diveLandingMix,
        );
      else if ("landingRecovery" in pose && pose.landingRecovery)
        motion.setPose(
          0,
          pose.clip,
          pose.sample,
          "Land",
          motion.asset.ranges.Land.duration * HARROW_LAND_PEAK,
          Math.min(1, pose.sample / HARROW_LANDING_RECOVERY),
        );
      else motion.setPose(0, pose.clip, pose.sample);
      // Combat uses heading - PI. The report's base heading is PI.
      transform.makeRotationY(
        kind === "harrow" && pose.clip === "Spin"
          ? harrowSpinRotation(pose.sample)
          : 0,
      );
      transform.setPosition(0, pose.height, "z" in pose ? (pose.z ?? 0) : 0);
      if (reacting) {
        const { hurt, pulse } = reportImpact(
          kind,
          time,
          reduced.matches ||
            document.documentElement.dataset.menuReducedMotion === "true",
        );
        tint.setHex(hurt ? 0xffe8b0 : 0xffffff);
        if (kind === "crawler") {
          pleat ??= new PleatProcedural(motion);
          pleat.beginFrame();
          pleat.update(0, restingPleat, 0, 0, 0, tint, 0, pulse);
        } else {
          applyGroundedRecoil(transform, pulse);
          motion.setTransform(0, transform, tint);
        }
      } else motion.setTransform(0, transform, tint.setHex(0xffffff));
      motion.finish(1);
      if (kind === "harrow" && harrowDistance > 0) {
        const { center, distance } = harrowFraming(pose);
        cameraOffset.copy(camera.position).sub(controls.target);
        // Keep the user's orbit direction and zoom ratio across every clip,
        // including the complete attack sequence. Far-away missiles do not
        // shrink the specimen; the camera travels with the body instead.
        cameraOffset.multiplyScalar(distance / harrowDistance);
        controls.target.copy(center);
        camera.position.copy(controls.target).add(cameraOffset);
        camera.lookAt(controls.target);
        harrowDistance = distance;
        controls.minDistance = distance * 0.55;
        controls.maxDistance = distance * 3;
      }
    }
    if (foundry) {
      if (mode === "idle") {
        if (!foundryIdle) {
          foundry.update(reportWorm("idle", 0), 0);
          foundryIdle = foundry.inspectionIdle();
        }
        foundryIdle.update(time);
      } else {
        foundryIdle?.restore();
        foundryIdle = undefined;
        const snapshot = reportWorm(mode, time);
        foundry.update(snapshot, time);
        foundry.root.position.z = mode === "move" ? -snapshot.z : 0;
      }
    }
    // BASTION は戦闘と同じ表示を台本の状態で動かす（弾・危険帯も標本側で描く）。
    if (bastion) bastion.update(mode, time);
    if (kind === "bastion") return;
    effects.root.position.copy(model.position);
    effects.update(kind, wormForm, mode, time, selectedHarrowAttack, motion);
  }
  renderer.setAnimationLoop((now) => {
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
    last = now;
    if (disposed || document.hidden) return;
    time += advanceReportViewerTime(still, dt);
    if (!still) {
      animatePose();
      render();
    }
  });
  const halfSize = new T.Vector3();
  function reset() {
    let distance =
      (radius /
        Math.sin(T.MathUtils.degToRad(19)) /
        Math.min(1, camera.aspect)) *
      1.12;
    if (kind === "harrow" && motion) {
      distance = harrowFraming().distance;
      harrowDistance = distance;
      camera.position.copy(HARROW_REPORT_DIRECTION).multiplyScalar(distance);
    } else if (wormForm) {
      // A mostly side-on view shows the travelling curve along the entire chain.
      const direction = new T.Vector3(1, 0.62, -0.18).normalize();
      const right = new T.Vector3(direction.z, 0, -direction.x).normalize();
      const up = direction.clone().cross(right);
      const vertical = Math.tan(T.MathUtils.degToRad(camera.fov / 2));
      distance = 0;
      for (const x of [-1, 1])
        for (const y of [-1, 1])
          for (const z of [-1, 1]) {
            const corner = new T.Vector3(
              x * halfSize.x,
              y * halfSize.y,
              z * halfSize.z,
            );
            const fit = Math.max(
              Math.abs(corner.dot(right)) / (vertical * camera.aspect),
              Math.abs(corner.dot(up)) / vertical,
            );
            distance = Math.max(distance, corner.dot(direction) + fit * 1.12);
          }
      camera.position.copy(direction).multiplyScalar(distance);
    } else
      camera.position.set(distance * 0.65, distance * 0.4, -distance * 0.65);
    controls.target.set(0, 0, 0);
    if (kind === "harrow" && motion) {
      controls.target.copy(harrowFraming().center);
      camera.position.add(controls.target);
    }
    controls.minDistance =
      kind === "harrow" && motion
        ? Math.min(radius * 1.2, distance * 0.55)
        : radius * 1.2;
    controls.maxDistance = distance * 3;
    camera.far = Math.max(500, distance * 5);
    camera.updateProjectionMatrix();
    controls.update();
    render();
  }
  const resize = new ResizeObserver(() => {
    const { width, height } = host.getBoundingClientRect();
    if (!width || !height) return;
    renderer.setSize(width, height);
    camera.aspect = width / height;
    reset();
  });
  resize.observe(host);
  function clear() {
    harrowDistance = 0;
    foundryIdle = undefined;
    foundry?.dispose();
    foundry = undefined;
    bastion?.dispose();
    bastion = undefined;
    motion?.dispose();
    motion = undefined;
    pleat = undefined;
    for (const child of [...model.children]) {
      if (child instanceof T.Mesh) child.geometry.dispose();
      model.remove(child);
    }
  }
  return {
    show(selectedKind: ReportEnemyKind, worm = false) {
      kind = selectedKind;
      reacting = false;
      mode = "idle";
      selectedHarrowAttack = undefined;
      time = 0;
      host.dataset.motion = mode;
      host.dataset.asset = "loading";
      effects.root.children.forEach((o) => (o.visible = false));
      const ticket = ++generation;
      wormForm = worm;
      clear();
      model.position.set(0, 0, 0);
      model.add(new T.Mesh(enemyGeometry(kind), material));
      if (worm)
        for (let i = 0; i < WORM_UNIT_COUNT - 1; i++) {
          const segment = new T.Mesh(enemyGeometry("boss", true), material);
          segment.position.z = (i + 1) * 3.4;
          segment.scale.set(0.92, 0.95, 0.92);
          model.add(segment);
        }
      const bounds = new T.Box3().setFromObject(model);
      model.position.copy(bounds.getCenter(new T.Vector3()).negate());
      radius = bounds.getBoundingSphere(new T.Sphere()).radius;
      bounds.getSize(halfSize).multiplyScalar(0.5);
      reset();
      if (worm)
        void FoundryWormView.load(FOUNDRY_WORM_ASSET)
          .then((view) => {
            if (disposed || ticket !== generation) {
              view.dispose();
              return;
            }
            clear();
            model.position.set(0, 0, 0);
            foundry = view;
            model.add(view.root);
            // BatchedMesh also retains packed geometry in unposed coordinates.
            // Fit only the visible source primitives after projecting all 14
            // report segments; the authored GLB rests with only seven positions.
            const bounds = new T.Box3();
            const primitiveBounds = new T.Box3();
            const includePose = (pose: Enemy, at: number) => {
              view.update(pose, at);
              view.root.updateWorldMatrix(true, true);
              view.root.traverseVisible((object) => {
                if (
                  !(object instanceof T.Mesh) ||
                  object instanceof T.BatchedMesh
                )
                  return;
                if (!object.geometry.boundingBox)
                  object.geometry.computeBoundingBox();
                primitiveBounds
                  .copy(object.geometry.boundingBox!)
                  .applyMatrix4(object.matrixWorld);
                bounds.union(primitiveBounds);
              });
            };
            includePose(reportWorm("idle", 0), 0);
            // The report camera stays fixed during the head-to-tail Omega jump.
            // Include its airborne body and the existing landing warning pads.
            for (const at of [9.7, 10, 10.3, 10.6, 10.9, 11.2])
              includePose(reportWorm("attack", at), at);
            const warning = reportWorm("attack", 9);
            for (const pad of omegaPads(warning, 9)) {
              bounds.expandByPoint(
                new T.Vector3(pad.x - pad.radius, 0, pad.z - pad.radius),
              );
              bounds.expandByPoint(
                new T.Vector3(pad.x + pad.radius, 0, pad.z + pad.radius),
              );
            }
            view.update(reportWorm("idle", 0), 0);
            model.position.copy(bounds.getCenter(new T.Vector3()).negate());
            radius = bounds.getBoundingSphere(new T.Sphere()).radius;
            bounds.getSize(halfSize).multiplyScalar(0.5);
            host.dataset.asset = "ready";
            animatePose();
            reset();
          })
          .catch(() => {
            if (ticket === generation) host.dataset.asset = "error";
          });
      if (kind === "bastion") {
        const specimen = new BastionSpecimen();
        void specimen
          .load()
          .then(() => {
            if (disposed || ticket !== generation) {
              specimen.dispose();
              return;
            }
            clear();
            model.position.set(0, 0, 0);
            bastion = specimen;
            model.add(specimen.root);
            restBounds.copy(BASTION_REPORT_BOUNDS);
            fitSpecimen();
            host.dataset.asset = "ready";
            animatePose();
            reset();
          })
          .catch(() => {
            specimen.dispose();
            if (ticket === generation) host.dataset.asset = "error";
          });
      }
      if (!worm && kind in STRUCTURE_ASSETS)
        void loadEnemyMotion(
          STRUCTURE_ASSETS[kind as StructureVisualKind],
          kind === "spider",
        )
          .then((asset) => {
            if (disposed || ticket !== generation) return;
            clear();
            model.position.set(0, 0, 0);
            motion = new HoundMotionBatch(asset, 1);
            motion.setPose(0, "Idle", 0);
            motion.setTransform(0, new T.Matrix4());
            motion.finish(1);
            model.add(motion.group);
            const bounds = new T.Box3().setFromObject(asset.model);
            restBounds.copy(bounds);
            fitSpecimen();
            host.dataset.asset = "ready";
            animatePose();
            reset();
          })
          .catch(() => {
            if (ticket === generation) host.dataset.asset = "error";
          });
    },
    play(next: ReportMotion | "impact", attack?: HoundClip) {
      if (still || (next === "impact" && !hasImpactPose(kind))) return;
      reacting = next === "impact";
      mode = next === "impact" ? "idle" : next;
      selectedHarrowAttack = next === "attack" ? attack : undefined;
      time = 0;
      last = 0;
      host.dataset.motion = next;
      if (foundry) foundry.root.position.z = 0;
      if (kind === "harrow" && motion) {
        fitSpecimen();
        reset();
      }
      animatePose();
      render();
    },
    setStill(next: boolean) {
      still = next;
      if (still) {
        time = 0;
        last = 0;
        animatePose();
        render();
      } else last = 0;
    },
    reset,
    rotate(direction: number) {
      camera.position
        .sub(controls.target)
        .applyAxisAngle(new T.Vector3(0, 1, 0), (direction * Math.PI) / 8)
        .add(controls.target);
      controls.update();
    },
    dispose() {
      disposed = true;
      ++generation;
      renderer.setAnimationLoop(null);
      resize.disconnect();
      controls.dispose();
      clear();
      effects.dispose();
      material.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    },
  };
}
