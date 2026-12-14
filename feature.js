exports.id="video";
exports.title="Video";
exports.hint="Buscá el instante y marcá para citarlo en el chat.";
exports.empty="Pedile al agente que abra el render con review_video.";
exports.description="Abre un video local del proyecto para revisión en el panel Video del chat. Usar ruta relativa con /, sin URL.";
exports.inputSchema={type:"object",required:["file"],properties:{file:{type:"string"}}};
exports.validate=({file},path)=>({file:path(file,/\.(mp4|mov|m4v|webm)$/i)});
exports.create=({ui,get,text,clock})=>{
  const video=get("Video");
  let handle;
  function reset(){
    if(handle!=null) video.Release(handle);
    handle=undefined;
  }
  return {reset,draw({file},{w,h,dir,valid,cite}){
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
      cite("Video · "+at,"Video: "+file+"\nInstante: "+at);
    }
    return [text(file,12,"text-strong"),
      ui.video({key:"player",video:v,w,h:Math.max(150,h-85),controls:true,fit:"contain"}),
      ui.row({gap:12,align:"center"},[
        ui.button({key:"mark",text:"Marcar en el chat",disabled:!ready(state),onPress:mark}),
        text(ready(state)?clock(state.time):"Cargando…",12,"text-weak")
      ])];
  }};
};