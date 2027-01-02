import { afterEach, describe, expect, it, vi } from "vitest";
import { fieldDefeatSequence } from "../src/client/field-defeat-sequence";
/** 実シーケンスを動かす。ゲーム本体・実データ・音声容量は触らない。 */
function setup(voice: () => number | "waiting" | "ended" = () => "ended") {
  vi.useFakeTimers({toFake:["setTimeout","clearTimeout","performance"]});
  let focused: EventTarget | null = null;
  class Element extends EventTarget {
    children:Element[]=[]; removed=false; className="";
    append(...nodes:Element[]){this.children.push(...nodes);}
    setAttribute(_name:string,_value:string) {}
    focus(){focused=this;} remove(){this.removed=true;}
  }
  const doc=Object.assign(new EventTarget(),{body:new Element(),hidden:false,createElement:()=>new Element()});
  Object.defineProperty(doc,"activeElement",{get:()=>focused});
  const win=new EventTarget();vi.stubGlobal("document",doc);vi.stubGlobal("window",win);
  const showCue=vi.fn(),onDown=vi.fn(),stopVoice=vi.fn(),cancelCue=vi.fn();
  const seq=fieldDefeatSequence({showCue,onDown,stopVoice,cancelCue,voice});
  const guard=doc.body.children[0],button=guard.children[0];
  const key=(type:string,k:string,target:EventTarget,repeat=false)=>{
    const ev=new Event(type,{cancelable:true});Object.defineProperties(ev,{key:{value:k},repeat:{value:repeat},target:{get:()=>target}});
    win.dispatchEvent(ev);return ev;
  };
  seq.start();return {doc,win,guard,button,seq,showCue,onDown,stopVoice,key,focused:()=>focused};
}
afterEach(()=>{vi.unstubAllGlobals();vi.useRealTimers();});
describe("進撃敗北の戦場表示・実時計の契約",()=>{
  it("2.4秒の倒れを先に表示、muteでは画像時間のあと一度だけ終了",()=>{
    const x=setup();vi.advanceTimersByTime(2399);expect(x.showCue).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);expect(x.showCue).toHaveBeenCalledOnce();vi.advanceTimersByTime(2859);expect(x.onDown).not.toHaveBeenCalled();
    vi.advanceTimersByTime(100);expect(x.onDown).toHaveBeenCalledOnce();x.seq.cancel();expect(x.stopVoice).toHaveBeenCalledOnce();
  });
  it("準備に3.2秒かかっても再生を待ち、再生が本当に終わってから進む",()=>{
    let state:number|"waiting"|"ended"="waiting";const x=setup(()=>state);vi.advanceTimersByTime(2400+3200);expect(x.onDown).not.toHaveBeenCalled();
    for(const v of [.12,.3,.55,.85,1.2,1.55]){state=v;vi.advanceTimersByTime(300);}expect(x.onDown).not.toHaveBeenCalled();state="ended";vi.advanceTimersByTime(100);expect(x.onDown).toHaveBeenCalledOnce();
  });
  it("進まない準備、再生途中停止、例外は安全に終わる",()=>{
    let state:number|"waiting"="waiting";const x=setup(()=>state);vi.advanceTimersByTime(2400+6400);expect(x.onDown).not.toHaveBeenCalled();vi.advanceTimersByTime(200);expect(x.onDown).toHaveBeenCalledOnce();
    const y=setup(()=>state);vi.advanceTimersByTime(2400);state=.3;vi.advanceTimersByTime(3000);expect(y.onDown).toHaveBeenCalledOnce();
    const z=setup(()=>{throw Error("media");});vi.advanceTimersByTime(2500);expect(z.onDown).toHaveBeenCalledOnce();
  });
  it("戦闘で押し始めたSpace/Enter・連打に反応せず、Tabで選んだボタンはキーを離した時に一度発動",()=>{
    const x=setup();expect(x.focused()).toBe(x.guard);for(const key of [" ","Enter"]){x.key("keydown",key,x.guard,true);x.key("keyup",key,x.guard);x.key("keydown",key,x.guard);x.key("keyup",key,x.guard);}
    expect(x.onDown).not.toHaveBeenCalled();expect(x.key("keydown","Tab",x.guard).defaultPrevented).toBe(true);expect(x.focused()).toBe(x.button);
    x.key("keydown","Enter",x.button);expect(x.onDown).not.toHaveBeenCalled();x.key("keyup","Enter",x.button);expect(x.onDown).toHaveBeenCalledOnce();expect(x.guard.removed).toBe(true);
  });
  it("明示のEsc・タップ・非表示・pagehide・他画面cancelを区別",()=>{
    for(const kind of ["esc","click","hidden","pagehide","cancel"]){
      const x=setup();vi.advanceTimersByTime(100);if(kind==="esc")x.key("keydown","Escape",x.guard);if(kind==="click")x.button.dispatchEvent(new Event("click"));if(kind==="hidden"){x.doc.hidden=true;x.doc.dispatchEvent(new Event("visibilitychange"));}if(kind==="pagehide")x.win.dispatchEvent(new Event("pagehide"));if(kind==="cancel")x.seq.cancel();
      vi.advanceTimersByTime(40000);expect(x.onDown).toHaveBeenCalledTimes(kind==="cancel"?0:1);expect(x.stopVoice).toHaveBeenCalledOnce();expect(x.showCue).not.toHaveBeenCalled();
    }
  });
});
