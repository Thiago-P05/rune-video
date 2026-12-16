const {props:icon,control,setBack}=require("./buttons");
exports.id="video";
exports.title="Video";
exports.hint="Clic en la pista · Espacio: pausa · C: cortar · D: eliminar · V: velocidad";
exports.empty="Pedile al agente que abra el render con review_video.";
exports.description="Abre un video local del proyecto para revisión en el panel Video del chat. Usar ruta relativa con /, sin URL.";
exports.inputSchema={type:"object",required:["file"],properties:{file:{type:"string"}}};
exports.validate=({file},path)=>({file:path(file,/\.(mp4|mov|m4v|webm)$/i)});
exports.create=({ui,get,text,clock,refresh,note})=>{
  const playback=require("./speed").create({get,refresh});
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
  return {reset,command:editor.command,draw({file},{w,h,dir,sid,valid,insertTime}){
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
    const controls=ready(state)?editor.draw({v,file,dir,state,valid,sid,w}):[];
    const vh=(editor.voice()?34:0)+(editor.cover()?34:0);
    const over=ready(state)?editor.covering(state.time*1000):null;
    const status=editor.status&&editor.status();
    const dur=Math.floor(state.duration||0),stamp=s=>{const k=clock(s);return s>=3600?k.slice(0,8):k.slice(3,8);};
    return [ui.row({w,align:"center",gap:8},[text(file,12,"text-strong"),ui.box({key:"head-gap",grow:1,h:1}),text(status,11,"text-weak")]),
      ui.box({w,h:Math.max(150,h-366-vh),radius:16,clip:true,fill:ui.hex("#000000")},[
        ui.video({key:"player",video:playback.handle(),w,h:Math.max(150,h-366-vh),controls:true,fit:"contain"}),
        ...(over!=null?[ui.video({key:"cover-player",video:over,w,h:Math.max(150,h-366-vh),controls:false,fit:"contain"})]:[])
      ]),
      ui.row({w,gap:10,align:"center"},[
        control(ui,{key:"play",...icon(state.playing?"pause":"play"),dia:28,solid:true,disabled:!ready(state),onPress:()=>timeline.toggle()}),
        control(ui,{key:"mark",...icon("mark"),dia:26,disabled:!ready(state),onPress:mark}),
        ...(ready(state)&&state.duration>0?[control(ui,{key:"speed",...icon(playback.label()==="Cancelar"?"cancel":"speed"),dia:26,onPress:()=>speed()}),text(playback.label()==="Cancelar"?"":playback.label(),12,"text-weak")]:[]),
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
