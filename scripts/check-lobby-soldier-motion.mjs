import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const clips = JSON.parse(readFileSync(new URL("../src/client/lobby/soldier-motion.generated.json",import.meta.url)));
assert.deepEqual(clips.map(c=>c.name),["Idle","Lobby_GearCheck","Lobby_Salute","Lobby_Rest"]);
const idle = new Map(clips[0].tracks.map(([key,times,values])=>[key,{times,values}]));
const fixed = /^(Root|Pelvis|UpperLeg|LowerLeg|Foot)/;
for (const c of clips) {
  for (const [name,times,values] of c.tracks) {
    const dim = name.endsWith(".quaternion") ? 4 : 3;
    assert.equal(values.length, times.length * dim, name);
    assert.equal(times[0],0,name);
    assert(times.every((n,i)=>Number.isFinite(n) && (!i || n>times[i-1])),name);
    assert(values.every(Number.isFinite),name);
    if(times.length>1)assert.equal(times.at(-1),c.duration,name);
    if(fixed.test(name))assert.deepEqual({times,values},idle.get(name),name);
    if(dim===4 && times.length>1){
      for(let i=0;i<values.length;i+=4) assert(Math.abs(Math.hypot(...values.slice(i,i+4))-1)<0.00001, name);
      const first=values.slice(0,4),last=values.slice(-4);
      assert(first.every((v,i)=>Math.abs(v-last[i])<0.00001),name+" boundary");
      assert(values.slice(4).some((v,i)=>Math.abs(v-first[i%4])>0.0001),name+" motion");
    }
  }
}
const tracks = (i,name) => clips[i].tracks.find(([key])=>key===name)[2];
assert.notDeepEqual(tracks(1,"UpperArm_L.quaternion"),tracks(0,"UpperArm_L.quaternion"));
assert.notDeepEqual(tracks(1,"UpperArm_R.quaternion"),tracks(2,"UpperArm_R.quaternion"));
assert.notDeepEqual(tracks(0,"Spine.quaternion"),tracks(3,"Spine.quaternion"));
console.log("4 clips: loop boundaries, unit quaternions, frozen feet/root, distinct upper-body tracks passed");
