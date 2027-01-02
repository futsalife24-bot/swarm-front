// Optional local-only extension for scripts/check-touch-selection.mjs --battle-surfaces.
// A DOM/CSS contract in two built HTML shells. Not proof about an iOS system menu.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { chromium } from "@playwright/test";
import { verifyBuildIdentity } from "./build-identity.mjs";

export async function checkBattleSurfaces() {
  const release = verifyBuildIdentity();
  const css = Object.keys(release.files).filter(s => s.endsWith(".css"));
  const br = await chromium.launch({channel:"chrome", headless:true, chromiumSandbox:true});
  const answers = [];
  try {
    for (const file of ["index.html", "front.html"]) {
      const page = await br.newPage({ viewport:{width:740,height:360}, hasTouch:true });
      // No app, CDN, accounts, or writes to the system clipboard. The actual-entry smoke is separate.
      await page.route("**/*", route => route.abort());
      const html = fs.readFileSync(path.join("dist",file),"utf8");
      const body = html.slice(html.indexOf("<body"),html.indexOf("</body>")+7).replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,"");
      await page.setContent("<!doctype html><html><head></head>"+body+"</html>");
      for (const k of css) await page.addStyleTag({content:fs.readFileSync(path.join("dist",k.slice(1)),"utf8")});
      const result = await page.evaluate((file)=>{
        const root=document.querySelector("#ui"),cue=document.createElement("aside");
        cue.className="operation-cue";cue.innerHTML="<strong role='status' aria-live='polite'>作戦失敗</strong>";document.body.append(cue);
        root.innerHTML="<p id='ordinary'>普通の文字</p><input type='text' value='部屋123'><textarea>編集できます</textarea><div contenteditable='true'>名前</div><div class='lobby-room-id'><code id='front-room-password'>ABC123</code></div>";
        const native=document.createElement("dialog");native.innerHTML="<p>説明</p><input value='テスト'>";document.body.append(native);
        const custom=document.createElement("div");custom.setAttribute("role","dialog");custom.textContent="入力の案内";document.body.append(custom);
        const all=[];
        for (const state of ["battle","stage-clear","title","gear","result","lobby"]) {
          document.body.dataset.screen=state;
          const mode = ["battle","stage-clear"].includes(state);
          const group=["#radar-hinge","#radar-hinge .radar-label","#scope-overlay","#scope-overlay span",".operation-cue",".operation-cue strong",...(file==="front.html"?["#rebuild-notice"]:[])];
          const sel=e=>getComputedStyle(e).getPropertyValue("user-select");
          const targeted=group.map(s=>[s,sel(document.querySelector(s))]);
          const fields=[...root.querySelectorAll("input,textarea,[contenteditable]"),native.querySelector("input")];
          const overrides=fields.map(sel);
          const edit=root.querySelector("input");edit.setSelectionRange(1,3);
          all.push({state,mode,targeted,overrides,native:sel(native.querySelector("p")),custom:sel(custom),normal:sel(root.querySelector("#ordinary")),code:sel(root.querySelector("code")),range:[edit.selectionStart,edit.selectionEnd],calloutSupported:CSS.supports("-webkit-touch-callout","none")});
        }
        return all;
      },file);
      for(const item of result){
        assert(item.targeted.every(([,v])=>item.mode?v==="none":v!=="none"),file+" "+item.state+" surfaces "+JSON.stringify(item.targeted));
        assert(item.overrides.every(v=>v!=="none")&&[item.native,item.custom,item.normal,item.code].every(v=>v!=="none"),file+" "+item.state+" menu/editability");
        assert.deepEqual(item.range,[1,3]);
      }
      answers.push({file,result});await page.close();
    }
    fs.mkdirSync("dist-validation",{recursive:true});
    fs.writeFileSync("dist-validation/battle-touch-surfaces.json",JSON.stringify({head:release.head,scope:"synthetic state/markup, actual built styles, Chrome only",answers},null,2));
    console.log("BATTLE SURFACES PASS",release.head,answers.length*6,"combinations");
  } finally {await br.close();}
}
