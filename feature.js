const {props:icon,control,setBack,back}=require("./buttons");
exports.id="video";
exports.title="Video";
exports.hint="Clic en la pista · Espacio: pausa · C: cortar · D: eliminar · V: velocidad";
exports.empty="Pedile al agente que abra el render con review_video.";
exports.description="Abre un video local del proyecto para revisión en el panel Video del chat. Usar ruta relativa con /, sin URL.";
exports.inputSchema={type:"object",required:["file"],properties:{file:{type:"string"}}};
exports.validate=({file},path)=>({file:path(file,/\.(mp4|mov|m4v|webm)$/i)});
exports.create=({ui,get,text,clock,refresh,note})=>{
  const playback=require("./fast").create({get,refresh});
  setBack(()=>{try{get("Layout").Focus("scrub");}catch(_){}});
  const video=playback.video;
  const service=k=>k==="Video"?video:k==="RawVideo"?playback.raw:get(k);
  const timeline=require('./timeline').create({get:service,ui,text,clock,refresh});
  const editor=require("./montage").create({get:service,ui,text,clock,refresh,rate:playback.rate,note});
  let handle;
  function reset(){
    editor.reset();timeline.reset();
    if(handle!=null) video.Release(handle);
    handle=undefined;
  }
  return {reset,command:editor.command,status:()=>editor.status?editor.status():"",draw({file},{w,h,dir,sid,valid,insertTime}){
    if(handle===undefined){
      try { handle=video.Open(dir+"/"+file,{playing:false,loop:false,muted:false}) ?? null; }
      catch (_) { handle=null; }
    }
    const v=handle, state=v!=null && video.State(v);
    if(!state || state.status==="failed") return [text(file),text("No se pudo abrir el video. Revisá la ruta y el formato.")];
    const ready=s=>["ready","playing","ended"].includes(s.status)&&Number.isFinite(s.time)&&s.time>=0;
    function mark(){
      if(!valid() || handle!==v) return;
      const current=video.State(v);
      if(!ready(current)) return;
      const at=clock(current.time);
      video.Pause(v);
      editor.stop();
      insertTime(at);
    }
    function speed(target){
      if(!valid()||handle!==v)return;
      editor.stop();
      return playback.cycle({valid,sid,file,dir,target});
    }
    function server(){
      if(!valid()||handle!==v)return;
      if(playback.server()==="on"){editor.stop();playback.stop();}
      else playback.warm({valid,sid,file,dir});
    }
    // Green: the local server for 1,5×/2× is running. Red: it is off (V starts it again).
    const serverOn=playback.server&&playback.server()==="on";
    const serverButton=()=>ui.box({key:"server",label:serverOn?"Servidor encendido":"Servidor apagado",
      help:serverOn?"Servidor de velocidad encendido · clic para apagarlo":"Servidor de velocidad apagado · clic para encenderlo",
      role:"button",focusable:false,onPress:()=>{server();back();},w:26,h:26,radius:13,center:true,fill:"surface-1",
      border:"border-weak",borderWidth:1,hover:"surface-2",press:"surface-3",hoverTransition:"default"},
      [ui.box({w:10,h:10,radius:5,fill:ui.hex(serverOn?"#2ecc71":"#e5484d")})]);
    const controls=ready(state)?editor.draw({v,file,dir,state,valid,sid,w}):[];
    const vh=(editor.voice()?34:0)+(editor.cover()?34:0);
    const over=ready(state)?editor.covering(state.time*1000):null;
    const dur=Math.floor(state.duration||0),stamp=s=>{const k=clock(s);return s>=3600?k.slice(0,8):k.slice(3,8);};
    // Removed stretches are skipped inside the fast page itself, so the jump has no round trip.
    if(playback.skips){const m=editor.model();playback.skips(m&&m.removed?m.removed.filter(g=>g.b<(state.duration||0)*1000).map(g=>[g.a/1000,g.b/1000]):[]);}
    return [
      ui.box({w,h:Math.max(150,h-338-vh),radius:16,clip:true,fill:ui.hex("#000000")},[
        playback.embed&&playback.embed()?ui.embed({key:"player-fast",embed:playback.embed(),w,h:Math.max(150,h-338-vh),label:"Reproductor"}):ui.video({key:"player",video:playback.handle(),w,h:Math.max(150,h-338-vh),controls:false,fit:"contain"}),
        ...(over!=null?[ui.video({key:"cover-player",video:over,w,h:Math.max(150,h-338-vh),controls:false,fit:"contain"})]:[])
      ]),
      ui.row({w,gap:10,align:"center"},[
        control(ui,{key:"play",...icon(state.playing?"pause":"play"),dia:28,solid:true,disabled:!ready(state),onPress:()=>timeline.toggle()}),
        control(ui,{key:"mark",...icon("mark"),dia:26,disabled:!ready(state),onPress:mark}),
        ...(ready(state)&&state.duration>0?[control(ui,{key:"speed",...icon(playback.label()==="Cancelar"?"cancel":"speed"),dia:26,onPress:()=>speed()}),text(playback.label()==="Cancelar"?"":playback.label(),12,"text-weak"),...(playback.available&&playback.available()?[serverButton()]:[])]:[]),
        ...(()=>{const nt=editor.note&&editor.note(Math.max(80,w-330));return nt?[nt]:[];})(),
        ui.box({key:"transport-gap",grow:1,h:1}),
        ...(playback.message()?[text(playback.message(),12,"text-weak")]:[
          ready(state)?ui.row({gap:4,align:"center"},[text(stamp(state.time),14,"text-strong"),text("/ "+stamp(dur),12,"text-weak")]):text("Cargando…",12,"text-weak")])
      ]),
      ...(ready(state)?timeline.draw({w,state,v,valid,sid,file,dir,mark,speed},editor):[]),
      ...controls];
  }};
};
exports.control=control;
