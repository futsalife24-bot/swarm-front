import { aimCamera } from "../shared/game";
import type { Block } from "../shared/defs";
type P = { x: number; z: number; y?: number };
/** 確定後だけ、横上方から本人を撮る固定カット。遮蔽物に寄る既存カメラ衝突判定を再利用。 */
export function fieldDefeatShot(p: P & {yaw: number}, blocks: Block[]) {
  const target = {x:p.x, y:(p.y ?? 0)+0.80, z:p.z};
  let best = -1, eye = target;
  for (const turn of [1.15, -1.15, 2.75, 0]) {
    const {camera} = aimCamera(p, {yaw:p.yaw + turn, pitch:-0.66}, blocks);
    const d = Math.hypot(camera.x-p.x,camera.y-target.y,camera.z-p.z);
    if (d > best + 0.1) {best=d; eye=camera;}
    if (d > 6) break;
  }
  return {eye,target};
}
/** 視線に重なる足元の個体だけ除外。背後や遠方を含む戦場まで消さない。 */
export function occludesDefeatShot(s: ReturnType<typeof fieldDefeatShot>, p: P, radius: number) {
  const x=s.eye.x-s.target.x, z=s.eye.z-s.target.z;
  const t=Math.max(0,Math.min(1,((p.x-s.target.x)*x+(p.z-s.target.z)*z)/(x*x+z*z || 1)));
  const lineY=s.target.y+t*(s.eye.y-s.target.y);
  return Math.abs((p.y ?? 0)+0.75*radius-lineY)<radius+2
    && Math.hypot(p.x-s.target.x-t*x,p.z-s.target.z-t*z)<radius;
}
/** 分節個体の頭が遠くても、生きている胴体だけが視線を横切ることがある。 */
export function unitOccludesDefeatShot(s: ReturnType<typeof fieldDefeatShot>,
  unit: P & {segments?: readonly (P & {partHp?: number})[]}, radius: number) {
  return occludesDefeatShot(s,unit,radius) ||
    (unit.segments?.some(part => part.partHp !== 0 && occludesDefeatShot(s,part,radius)) ?? false);
}
/** 収集後に状態が変わっても、実描画直前の可視性を厳密に戻す。通常戦闘には呼ばない。 */
export function withoutFieldBlockers(nodes: Set<{visible:boolean}>, draw: ()=>void) {
  const changed = [...nodes].filter(n => n.visible);
  try { for (const n of changed) n.visible = false; draw(); }
  finally { for (const n of changed) n.visible = true; }
}
