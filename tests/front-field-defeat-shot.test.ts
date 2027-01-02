import { describe, expect, it } from "vitest";
import { fieldDefeatShot, occludesDefeatShot, unitOccludesDefeatShot, withoutFieldBlockers } from "../src/client/field-defeat-shot";
describe("進撃の確定済み敗北専用ショット",()=>{
  const p={x:3,y:0,z:4,yaw:0}, s=fieldDefeatShot(p,[]);
  it("横上方の固定カメラは兵士を向き、入力や位置は変えない",()=>{
    expect(s.target).toEqual({x:3,y:.8,z:4}); expect(s.eye.y).toBeGreaterThan(4);
    expect(Math.abs(s.eye.x-p.x)).toBeGreaterThan(2);
    expect(fieldDefeatShot(p,[])).toEqual(s); expect(p).toEqual({x:3,y:0,z:4,yaw:0});
  });
  it("頭が遠く胴体だけが被る分節ボスと、千切れた腕や遠方の個体を区別する",()=>{
    const body={...p,partHp:5}, head={x:30,z:40};
    expect(unitOccludesDefeatShot(s,{...head,segments:[body]},3)).toBe(true);
    expect(unitOccludesDefeatShot(s,{...head,segments:[{...body,partHp:0}]},3)).toBe(false);
    expect(unitOccludesDefeatShot(s,{...head,segments:[{x:29,z:39}]},3)).toBe(false);
    expect(body).toEqual({...p,partHp:5});
  });
  it("描画直前に隠れた個体は復活させず、例外時にも本来の可視性に戻す",()=>{
    const shown={visible:true}, hidden={visible:true}, set=new Set([shown,hidden]); hidden.visible=false;
    expect(()=>withoutFieldBlockers(set,()=>{expect(shown.visible).toBe(false);expect(hidden.visible).toBe(false);throw new Error("draw");})).toThrow("draw");
    expect(shown.visible).toBe(true);expect(hidden.visible).toBe(false);
  });
  it("間に重なる敵・バディだけを描画から除く",()=>{
    expect(occludesDefeatShot(s,p,2)).toBe(true);
    expect(occludesDefeatShot(s,{x:(p.x+s.eye.x)/2,z:(p.z+s.eye.z)/2},3)).toBe(true);
    expect(occludesDefeatShot(s,{x:25,z:24},3)).toBe(false);
    expect(occludesDefeatShot(s,{...p,y:20},3)).toBe(false);
  });
});
