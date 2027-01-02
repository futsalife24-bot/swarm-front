import { describe, expect, it } from "vitest";
import { fieldDefeatShot, occludesDefeatShot } from "../src/client/field-defeat-shot";
describe("進撃の確定済み敗北専用ショット",()=>{
  const p={x:3,y:0,z:4,yaw:0}, s=fieldDefeatShot(p,[]);
  it("横上方の固定カメラは兵士を向き、入力や位置は変えない",()=>{
    expect(s.target).toEqual({x:3,y:.8,z:4}); expect(s.eye.y).toBeGreaterThan(4);
    expect(Math.abs(s.eye.x-p.x)).toBeGreaterThan(2);
    expect(fieldDefeatShot(p,[])).toEqual(s); expect(p).toEqual({x:3,y:0,z:4,yaw:0});
  });
  it("間に重なる敵・バディだけを描画から除く",()=>{
    expect(occludesDefeatShot(s,p,2)).toBe(true);
    expect(occludesDefeatShot(s,{x:(p.x+s.eye.x)/2,z:(p.z+s.eye.z)/2},3)).toBe(true);
    expect(occludesDefeatShot(s,{x:25,z:24},3)).toBe(false);
    expect(occludesDefeatShot(s,{...p,y:20},3)).toBe(false);
  });
});
