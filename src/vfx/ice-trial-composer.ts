import * as T from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";

interface ImpactPulse {
  position: T.Vector3;
  progress: number;
}

/** HDR settings for the isolated trial. Both comparison variants use this pipeline. */
export function createIceTrialComposer(
  renderer: T.WebGLRenderer,
  scene: T.Scene,
  camera: T.PerspectiveCamera,
  mobile: boolean,
) {
  const size = renderer.getSize(new T.Vector2());
  const target = new T.WebGLRenderTarget(1, 1, {
    type: T.HalfFloatType,
    samples: mobile ? 0 : Math.min(4, renderer.capabilities.maxSamples),
  });
  const composer = new EffectComposer(renderer, target);
  const main = new RenderPass(scene, camera);
  const bloom = new UnrealBloomPass(size, 0.34, 0.27, 1.06);
  const output = new OutputPass();
  // The kit's localized refraction, shortened to a single bounded pulse.
  const shockwave = new ShaderPass({
    uniforms: {
      tDiffuse: { value: null },
      center: { value: new T.Vector2() },
      aspect: { value: camera.aspect },
      progress: { value: 0 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D tDiffuse;
      uniform vec2 center;
      uniform float aspect, progress;
      varying vec2 vUv;
      void main() {
        vec2 stretch = vec2(aspect, 1.0);
        vec2 delta = (vUv - center) * stretch;
        float r = length(delta);
        float fringe = (r - mix(0.015, 0.14, progress)) / 0.022;
        float band = exp(-fringe * fringe) * (1.0 - progress);
        vec2 warp = delta / max(0.0001, r) / stretch * (0.008 * band);
        gl_FragColor = texture2D(tDiffuse, clamp(vUv + warp, 0.0, 1.0));
      }
    `,
  });
  for (const pass of [main, bloom, output, shockwave]) composer.addPass(pass);
  composer.setSize(size.x, size.y);
  const projected = new T.Vector3();
  return {
    bloom,
    render(dt: number, impact?: ImpactPulse) {
      shockwave.enabled = false;
      if (!mobile && impact && impact.progress >= 0) {
        projected.copy(impact.position).project(camera);
        shockwave.enabled = projected.z >= -1 && projected.z <= 1;
        shockwave.uniforms.center.value.set(
          projected.x * 0.5 + 0.5,
          projected.y * 0.5 + 0.5,
        );
        shockwave.uniforms.aspect.value = camera.aspect;
        shockwave.uniforms.progress.value = impact.progress;
      }
      composer.render(dt);
    },
    dispose() {
      for (const pass of [main, bloom, output, shockwave]) pass.dispose();
      composer.dispose();
    },
  };
}
