import * as T from "three";

// 画面上の同じ点は全個体・全パーツで同じ閾値にする。包囲時も多重に
// 濃くならず、時間乱数のちらつきや透明メッシュの並べ替えも発生しない。
export class EnemyOcclusion {
  readonly distance = { value: 0 };
  private readonly installed = new WeakSet<T.Material>();
  private readonly forward = new T.Vector3();

  // 壁でカメラが押された時も、描画中の自機までの奥行きを使う。
  update(
    camera: T.PerspectiveCamera,
    player: { x: number; y?: number; z: number },
  ) {
    const d = this.forward.set(0, 0, -1).applyQuaternion(camera.quaternion);
    const c = camera.position;
    this.distance.value = Math.max(
      0,
      (player.x - c.x) * d.x +
        ((player.y ?? 0) + 1.5 - c.y) * d.y +
        (player.z - c.z) * d.z,
    );
  }

  attach = (root: T.Object3D) => {
    root.traverse((node) => {
      if (!(node instanceof T.Mesh)) return;
      const materials = Array.isArray(node.material)
        ? node.material
        : [node.material];
      for (const material of materials) this.install(material);
    });
  };

  private install(material: T.Material) {
    if (this.installed.has(material)) return;
    this.installed.add(material);
    const compile = material.onBeforeCompile;
    const key = material.customProgramCacheKey();
    material.customProgramCacheKey = () => key + "-enemy-occlusion";
    material.onBeforeCompile = (shader, renderer) => {
      compile.call(material, shader, renderer);
      shader.uniforms.playerDepth = this.distance;
      shader.vertexShader =
        `varying vec3 enemyView;
` +
        shader.vertexShader.replace(
          "#include <project_vertex>",
          `#include <project_vertex>
        enemyView = mvPosition.xyz;`,
        );
      // 自機より奥は不変。手前の約1mと視線の周辺で連続的に戻す。
      shader.fragmentShader =
        `uniform float playerDepth;
varying vec3 enemyView;
` +
        shader.fragmentShader.replace(
          "#include <clipping_planes_fragment>",
          `#include <clipping_planes_fragment>
        float gap = playerDepth + enemyView.z;
        if (gap > 0.0) {
          float side = dot(enemyView.xy, enemyView.xy);
          float fade = smoothstep(0.0, 1.1, gap) * (1.0 - smoothstep(2.25, 9.0, side));
          float noise = fract(52.982 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
          if (noise < 0.94 * fade) discard;
        }`,
        );
    };
  }
}
