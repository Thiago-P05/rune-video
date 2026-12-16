const {props:icon,control,setBack,back}=require("./buttons");
exports.id="video";
exports.title="Video";
exports.hint="Clic en la pista · Espacio: pausa · C: cortar · D: eliminar · V: velocidad · F: ampliar";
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
  let handle,big=false,seeking=false,barHit=null;
  function reset(){
    big=false;seeking=false;
    if(barHit!=null){try{get("Images").Release(barHit);}catch(_){}barHit=null;}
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
    const vh=102; // three always-visible tracks: video on top, audio, subtitles
    const over=ready(state)?editor.covering(state.time*1000):null;
    const dur=Math.floor(state.duration||0),stamp=s=>{const k=clock(s);return s>=3600?k.slice(0,8):k.slice(3,8);};
    // Removed stretches are skipped inside the fast page itself, so the jump has no round trip.
    if(playback.audio&&editor.audioSpec) playback.audio(editor.audioSpec());
    if(playback.skips){const m=editor.model();playback.skips(m&&m.removed?m.removed.filter(g=>g.b<(state.duration||0)*1000).map(g=>[g.a/1000,g.b/1000]):[]);}
    // The picture, at any size: the fast page or the native player, and the video on top when it covers.
    const said=ready(state)&&editor.caption?editor.caption(Math.round(state.time*1000)):null;
    const picture=(pw,ph)=>[
      playback.embed&&playback.embed()?ui.embed({key:"player-fast",embed:playback.embed(),w:pw,h:ph,label:"Reproductor"}):ui.video({key:"player",video:playback.handle(),w:pw,h:ph,controls:false,fit:"contain"}),
      ...(over!=null?[ui.video({key:"cover-player",video:over,w:pw,h:ph,controls:false,fit:"contain"})]:[]),
      ...(said?[ui.box({key:"caption",pin:{left:12,bottom:14},w:Math.max(40,pw-24),h:30,radius:8,center:true,fill:ui.hex("#000000b8"),clip:true},[text(said.text,Math.max(12,Math.min(18,Math.round(pw/26))),ui.hex("#ffffff"))])]:[])
    ];
    function expand(on){
      if(!valid()||handle!==v)return;
      big=on===undefined?!big:!!on;
      refresh();
    }
    // A round button inside the picture, top right: it enlarges the video over the whole editor and back.
    const corner=()=>ui.box({key:big?"shrink":"expand",role:"button",focusable:false,label:big?"Reducir video":"Ampliar video",
      help:big?"Volver al editor · F / Esc":"Ver el video en grande · F",pin:{right:10,top:10},w:28,h:28,radius:14,center:true,
      fill:ui.hex("#000000a6"),hover:ui.hex("#000000d9"),press:ui.hex("#000000"),hoverTransition:"default",
      onPress:()=>{expand();back();}},[ui.icon(big?"ed-shrink":"ed-expand",{size:15,color:ui.hex("#ffffff")})]);
    const vw=Math.max(150,h-318-vh);
    const page=[
      ui.box({w,h:vw,radius:16,clip:true,fill:ui.hex("#000000")},big?[]:[...picture(w,vw),corner()]),
      ui.row({w,gap:10,align:"center"},[
        control(ui,{key:"play",...icon(state.playing?"pause":"play"),dia:28,solid:true,disabled:!ready(state),onPress:()=>timeline.toggle()}),
        control(ui,{key:"mark",...icon("mark"),dia:26,disabled:!ready(state),onPress:mark}),
        ...(ready(state)&&state.duration>0?[control(ui,{key:"speed",...icon(playback.label()==="Cancelar"?"cancel":"speed"),dia:26,onPress:()=>speed()}),text(playback.label()==="Cancelar"?"":playback.label(),12,"text-weak"),...(playback.available&&playback.available()?[serverButton()]:[])]:[]),
        ...(()=>{const nt=editor.note&&editor.note(Math.max(80,w-330));return nt?[nt]:[];})(),
        ui.box({key:"transport-gap",grow:1,h:1}),
        ...(playback.message()?[text(playback.message(),12,"text-weak")]:[
          ready(state)?ui.row({gap:4,align:"center"},[text(stamp(state.time),14,"text-strong"),text("/ "+stamp(dur),12,"text-weak")]):text("Cargando…",12,"text-weak")])
      ]),
      ...(ready(state)?timeline.draw({w,state,v,valid,sid,file,dir,mark,speed,expand},editor):[]),
      ...controls];
    // The time bar of the enlarged picture: elapsed, a rail you press or drag to move through the video, total.
    function scrubBar(){
      const bw=Math.max(120,w-24),rail=Math.max(40,bw-120),rl=60,time=Math.max(0,Math.min(state.time||0,dur||0)),fillW=dur>0?Math.round(rail*time/dur):0;
      const at=ev=>{
        if(!valid()||handle!==v||!Number.isFinite(ev.nx)||!(dur>0))return;
        const t=Math.max(0,Math.min(1,ev.nx))*dur;
        editor.stop();video.Pause(v);editor.pick(Math.round(t*1000));video.Seek(v,t);
      };
      if(barHit==null)barHit=get("Images").FromRgba(new Uint8Array([0,0,0,0]),1,1);
      return ui.box({key:"big-bar",pin:{left:12,bottom:14},w:bw,h:36,radius:18,fill:ui.hex("#000000b3"),clip:true},[
        ui.box({pin:{left:12,top:10},w:44,h:16},[text(stamp(time),12,ui.hex("#ffffff"))]),
        ui.box({pin:{left:rl,top:16},w:rail,h:4,radius:2,fill:ui.hex("#ffffff40")}),
        ui.box({key:"big-fill",pin:{left:rl,top:16},w:Math.max(0,fillW),h:4,radius:2,fill:ui.hex("#1F7BFF")}),
        ui.box({key:"big-thumb",pin:{left:rl+Math.max(0,fillW)-6,top:12},w:12,h:12,radius:6,fill:ui.hex("#ffffff")}),
        ui.box({pin:{left:rl+rail+8,top:10},w:44,h:16},[text(stamp(dur),12,ui.hex("#ffffffb3"))]),
        ui.surface({key:"big-seek",image:barHit,pin:{left:rl-6,top:0},w:rail+12,h:36,fit:"fill",label:"Mover el video",
          onPointerDown:ev=>{seeking=true;at({...ev,nx:Number.isFinite(ev.nx)?(ev.nx*(rail+12)-6)/rail:NaN});},
          onPointerMove:ev=>{if(seeking)at({...ev,nx:Number.isFinite(ev.nx)?(ev.nx*(rail+12)-6)/rail:NaN});},
          onPointerUp:()=>{seeking=false;back();}})]);
    }
    // Enlarged: the editor stays underneath (so the keyboard keeps working) and the picture covers it.
    return big?[ui.box({w,h,clip:true},[ui.col({w,gap:12},page),
      ui.box({key:"big-video",pin:{left:0,top:0},w,h,radius:16,clip:true,fill:ui.hex("#000000")},[...picture(w,h),corner(),...(ready(state)&&dur>0?[scrubBar()]:[])])])]:page;
  }};
};
exports.control=control;
