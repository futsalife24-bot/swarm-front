// Rebuild: node scripts/bake-lobby-soldier-motion.mjs
// Builds animation tracks only. The mesh, rig and original GLB remain untouched.
import { readFileSync, writeFileSync } from "node:fs";
import * as T from "three";

const model = new URL("../public/assets/lobby/m1-standard.glb", import.meta.url);
const output = new URL("../src/client/lobby/soldier-motion.generated.json", import.meta.url);
const glb = readFileSync(model);
const jsonSize = glb.readUInt32LE(12);
const asset = JSON.parse(glb.toString("utf8", 20, 20 + jsonSize));
const bin = glb.subarray(28 + jsonSize);
const idle = asset.animations.find((a) => a.name === "Idle");
const keys = new Map(idle.channels.map(({target, sampler}) => {
  const a = asset.accessors[idle.samplers[sampler].output];
  const view = asset.bufferViews[a.bufferView];
  const start = (a.byteOffset ?? 0) + (view.byteOffset ?? 0);
  if (a.componentType !== 5126) throw new Error("Expected float animation key");
  return [target.node + ":" + target.path, Array.from({length: a.type === "VEC4" ? 4 : 3}, (_, i) => bin.readFloatLE(start + i * 4))];
}));
const objects = asset.nodes.map((n, i) => {
  const o = new T.Object3D();
  o.name = n.name;
  for (const [property, path, fallback] of [
    ["position", "translation", [0,0,0]], ["quaternion", "rotation", [0,0,0,1]], ["scale", "scale", [1,1,1]]
  ]) o[property].fromArray(keys.get(i + ":" + path) ?? n[path] ?? fallback);
  return o;
});
asset.nodes.forEach((n,i) => n.children?.forEach(j => objects[i].add(objects[j])));
const joints = asset.skins[0].joints.map(i => objects[i]);
const bind = new Map(joints.map(o => [o.name, o.quaternion.clone()]));
const names = new Map(joints.map(o => [o.name,o]));
const v = (x,y,z) => new T.Vector3(x,y,z);
const p = (name) => names.get(name).getWorldPosition(new T.Vector3());
const q = (o) => o.getWorldQuaternion(new T.Quaternion());
const deg = Math.PI / 180;
function turn(name,x=0,y=0,z=0) {
  names.get(name).quaternion.copy(bind.get(name)).multiply(new T.Quaternion().setFromEuler(new T.Euler(x*deg,y*deg,z*deg,"YXZ")));
}
function orient(o, world) {
  o.quaternion.copy(q(o.parent).invert().multiply(world));
}
function pointBone(o, childLocal, worldDir) {
  const w = q(o);
  const from = childLocal.clone().normalize().applyQuaternion(w);
  const swing = new T.Quaternion().setFromUnitVectors(from, worldDir.clone().normalize());
  orient(o, swing.multiply(w));
}
function arm(side, target, pole, handDir, strength) {
  if (strength < 1e-6) return;
  const upper = names.get("UpperArm_"+side), lower = names.get("LowerArm_"+side), hand = names.get("Hand_"+side);
  const shoulder = p(upper.name), elbow = p(lower.name), wrist = p(hand.name);
  target = wrist.clone().lerp(target, strength);
  pole = elbow.clone().lerp(pole, strength);
  const aim = target.sub(shoulder);
  const a = lower.position.length(), b = hand.position.length(), d = Math.min(a+b-0.0001, Math.max(Math.abs(a-b)+0.0001,aim.length()));
  aim.normalize();
  const off = pole.sub(shoulder);
  off.addScaledVector(aim,-off.dot(aim)).normalize();
  const along = (a*a + d*d - b*b)/(2*d);
  const towardElbow = aim.clone().multiplyScalar(along).addScaledVector(off,Math.sqrt(Math.max(0,a*a-along*along)));
  pointBone(upper,lower.position,towardElbow);
  pointBone(lower,hand.position,aim.multiplyScalar(d).sub(towardElbow));
  const natural = v(0,1,0).applyQuaternion(q(hand));
  pointBone(hand,v(0,1,0),natural.lerp(handDir,strength));
}
function beat(t, frames) {
  for(let i=1;i<frames.length;i++) {
    const [ta, a]=frames[i-1], [tb, b]=frames[i];
    if(t<=tb){ const u=Math.max(0,(t-ta)/(tb-ta)); return a+(b-a)*(u*u*(3-2*u)); }
  }
  return frames.at(-1)[1];
}
const specs = [
 ["Idle",5.0,["Spine","Chest","Neck","Head","Clavicle_L","Clavicle_R"], (t,d)=>{
   const b=(1-Math.cos(2*Math.PI*t/d))/2, drift=Math.sin(2*Math.PI*t/d);
   turn("Spine",0,0,0.7*drift); turn("Chest",1.8*b,0,-0.35*drift);
   turn("Clavicle_L",0,0,-1.4*b); turn("Clavicle_R",0,0,1.4*b);
   turn("Head",-8-1.4*b,3*drift,-0.65*drift);
 }],
 ["Lobby_GearCheck",3.7,["Chest","Neck","Head","UpperArm_L","LowerArm_L","Hand_L"], (t)=>{
   const glance=beat(t,[[0,0],[.32,1],[2.77,1],[3.6,0]]);
   const lift=beat(t,[[0,0],[.15,0],[.8,1],[2.85,1],[3.58,0]]);
   const nod=beat(t,[[0,0],[2.15,0],[2.38,1],[2.69,0]]);
   turn("Chest",-4*glance,-7*glance); turn("Head",-8-24*glance-9*nod,10*glance);
   arm("L",v(.055,1.25,-.37),v(-.46,1.14,-.23),v(.83,.04,-.55),lift);
 }],
 ["Lobby_Salute",1.85,["Spine","Chest","Head","UpperArm_R","LowerArm_R","Hand_R"], (t)=>{
   const lift=beat(t,[[0,0],[.12,0],[.49,1],[1.22,1],[1.67,0]]);
   const stand=beat(t,[[0,0],[.22,1],[1.49,1],[1.85,0]]);
   turn("Spine",2.4*stand); turn("Chest",1.8*stand); turn("Head",-8+8*stand,-4*stand);
   const head=p("Head");
   arm("R",head.add(v(.22,.135,-.18)),v(.60,1.56,-.10),v(-.91,-.15,-.38),lift);
 }],
 ["Lobby_Rest",5.6,["Spine","Chest","Neck","Head","Clavicle_L","Clavicle_R","UpperArm_L","LowerArm_L","Hand_L","UpperArm_R","LowerArm_R","Hand_R"], (t,d)=>{
   const b=(1-Math.cos(2*Math.PI*t/d))/2, drift=Math.sin(2*Math.PI*t/d);
   turn("Spine",-10.5-1.15*b,0,-5.8); turn("Chest",-2.5-1.4*b,-4,1.5);
   turn("Clavicle_L",0,0,5); turn("Clavicle_R",0,0,-7.5);
   turn("Neck",1,0,1.5); turn("Head",-21-1.7*b,-8+2*drift,3.5);
   arm("L",v(-.31,.956-.009*b,-.09),v(-.43,1.1,-.02),v(-.07,-.99,-.1),.73);
   arm("R",v(.33,.964-.009*b,-.075),v(.44,1.12,.02),v(.07,-.99,-.1),.73);
 }]
];
const round = (x) => +x.toFixed(6);
const data = specs.map(([name,duration,animated,pose]) => {
 const n = Math.ceil(duration*24);
 const times = Array.from({length:n+1},(_,i)=>round(i*duration/n));
 const samples = new Map(animated.map(j=>[j,[]]));
 for(const t of times){
  for(const o of joints)o.quaternion.copy(bind.get(o.name));
  turn("Head",-8);
  pose(t,duration);
  for(const [j,a] of samples){
   const quat=names.get(j).quaternion.clone().normalize();
   if(a.length && quat.dot(new T.Quaternion().fromArray(a,a.length-4))<0) quat.set(-quat.x,-quat.y,-quat.z,-quat.w);
   a.push(...quat.toArray().map(round));
  }
 }
 const tracks = [];
 for(const o of joints){
  tracks.push([o.name+".position",[0],o.position.toArray().map(round)]);
  tracks.push([o.name+".scale",[0],o.scale.toArray().map(round)]);
  const q0 = o.name==="Head" ? bind.get(o.name).clone().multiply(new T.Quaternion().setFromAxisAngle(v(1,0,0),-8*deg)) : bind.get(o.name);
  const values = samples.get(o.name);
  const varies = values?.slice(4).some((v,i)=>Math.abs(v-values[i%4])>0.0001);
  tracks.push([o.name+".quaternion",varies?times:[0],varies?values:values?.slice(0,4)??q0.toArray().map(round)]);
 }
 return {name,duration,tracks};
});
writeFileSync(output,JSON.stringify(data)+"\n");
