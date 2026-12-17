const ui=require("@opencode/ui"), plugin=require("@opencode/plugin"), feature=require("./feature");
const {id,title,description,inputSchema}=feature;
const norm=s=>s.replace(/^[a-z]:/,x=>x.toUpperCase()).replace(/\\/g,"/").replace(/\/+$/,"");
function path(s,re) {
  if(typeof s!=="string" || s.length>500 || !re.test(s) || /[\\:%?#\x00-\x1f<>"|*]/.test(s) ||
    s.split("/").some(x=>!x || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(x) || x.trim()!==x || x.endsWith(".")))
    throw Error("Usá rutas relativas del proyecto con / y sin ..");
  return s;
}
function clock(t) {
  const m=Math.round(t*1000);
  return [Math.floor(m/3600000),Math.floor(m/60000)%60,Math.floor(m/1000)%60]
    .map(n=>String(n).padStart(2,"0")).join(":")+"."+String(m%1000).padStart(3,"0");
}
const text=(s,size=12,color="text-base")=>ui.text(s,{size,color,truncate:true});
module.exports=plugin.defineWindow(ctx=>{
  const get=n=>ctx.GetService(n), layout=get("Layout"), sessions=get("Sessions");
  const store=get("Store").SessionValue("review",null), signal=ctx.CreateSignal();
  const note=typeof ctx.CreateEditor==="function"?ctx.CreateEditor(""):null;
  const view=feature.create({ui,get,text,clock,refresh:()=>signal.Fire(),note});
  let active=null,last="";
  function clear(){ active=null; last=""; view.reset(); }
  const pending=get("Store").SessionValue("pendingReview",null);
  // Every video opened in a chat is remembered, so loading another one never makes
  // the project you were editing look lost: it stays one click away.
  const recent=get("Store").SessionValue("recent",[]);
  function remember(sid,rec){
    const file=rec&&rec.data&&rec.data.file;
    if(!file) return;
    const cur=Array.isArray(recent.Get(sid))?recent.Get(sid):[];
    if(cur[0]&&cur[0].file===file&&cur[0].dir===rec.dir) return;
    recent.Set(sid,[{dir:rec.dir,file},...cur.filter(r=>!(r.file===file&&r.dir===rec.dir))].slice(0,8));
  }
  const now=()=>get("System").Now();
  let generation=0, busyId=null;
  function owns(s,p){
    return !!(s && s.id && s.id===p.sessionId && s.directory && p.directory &&
      norm(s.directory)===norm(p.directory) && s.serverId==="local" && get("Servers").Current()==="local");
  }
  function matches(p){return owns(sessions.Routed(),p);}
  function publish(p,record){
    if(!matches(p)) return false;
    generation++;
    remember(p.sessionId,store.Get(p.sessionId));
    store.Set(p.sessionId,record);
    remember(p.sessionId,record);
    clear();
    layout.OpenPanel(id,{sessionId:p.sessionId});
    pending.Set(p.sessionId,null);
    signal.Fire();
    return true;
  }
  // Never open a different chat. Only consume a request once its owner is visible.
  async function deliver(){
    const s=sessions.Routed();
    if(!s || !/^ses_[a-zA-Z0-9_-]+$/.test(s.id)) return;
    const p={sessionId:s.id,directory:s.directory};
    if(!matches(p)) return;
    const dir=norm(p.directory), queued=pending.Get(s.id);
    if(queued && queued.dir===dir){
      publish(p,queued);
    }
    const ticket=++generation, version=store.Version();
    try {
      const result=await get("Workspace").ReadFileAsync(".rune-review/"+s.id+"/"+id+".json");
      if(ticket!==generation || !matches(p) || version!==store.Version() ||
         result.error || !result.text || result.text.length>200000) return;
      const args=JSON.parse(result.text.replace(/^\uFEFF/,""));
      const saved=store.Get(s.id), at=args.openAt;
      // Legacy and manual manifests must not take focus or replace newer media.
      if(!Number.isSafeInteger(at) || at<=0 || at>now() || (saved && at<=(saved.updated||0))) return;
      const data=feature.validate(args,path);
      publish(p,{dir,data,updated:at});
    } catch (_) {
      // Missing or incomplete manifests are normal. Manual import reports errors.
    }
  }
  function routed(){
    generation++;
    clear();
    const s=sessions.Routed();
    busyId=s && s.busy ? s.id : null;
    return deliver();
  }
  sessions.RoutedChanged.Connect(routed);
  sessions.Changed.Connect(s=>{
    if(!s || !matches({sessionId:s.id,directory:s.directory}) || s.serverId!=="local") return;
    if(s.busy) busyId=s.id;
    else if(busyId===s.id){ busyId=null; return deliver(); }
  });
  ctx.AddCommand({id,title:"Abrir "+title,slash:{name:id},run:()=>layout.OpenPanel(id)});
  if(!ctx.AddMcpTool({name:"edit_montage",
    description:"Edita el montaje visible de este chat. Primero inspect. Clips y destino desde 1. split: value en ms absolutos del original. move: value destino. volume: value 0–100. mute alterna. save guarda el proyecto sin exportar. add_audio: carga un audio ya existente del proyecto (source, ruta relativa) en la pista de audio extra desde start ms (por defecto 0); por defecto reemplaza el sonido original del video (replace_original:false para mezclarlo); replace:true cambia el audio que ya hubiera. add_video: igual para un video que va encima. remove_audio/remove_video los quitan. mute_track: silencia (muted:true, por defecto) o activa (muted:false) el sonido de track original (el del video), audio (la pista de audio extra) o video (el video que va encima), para comparar versiones. Las cargas tardan unos segundos: si falla por tiempo, revisá con inspect (busy, audio, videoOnTop). Reenviar file y revision actuales en cada cambio.",
    inputSchema:{type:"object",required:["action"],properties:{
      action:{type:"string",enum:["inspect","split","delete","move","select","volume","mute","undo","redo","save","add_audio","add_video","remove_audio","remove_video","mute_track"]},
      file:{type:"string"},revision:{type:"integer"},clip:{type:"integer"},value:{type:"integer"},
      source:{type:"string"},start:{type:"integer",minimum:0},replace:{type:"boolean"},replace_original:{type:"boolean"},track:{type:"string",enum:["original","audio","video"]},muted:{type:"boolean"}
    }},
    call(args,p){
      if(!p||!matches(p)) throw Error("Montaje no disponible en este chat.");
      if(args.action==="add_audio") args={...args,source:path(args.source,/\.(wav|mp3|m4a|aac|ogg|opus|flac|wma|webm|mp4|mov|mkv)$/i)};
      if(args.action==="add_video") args={...args,source:path(args.source,/\.(mp4|mov|m4v|webm|mkv|avi)$/i)};
      return view.command(args,{sessionId:p.sessionId,directory:norm(p.directory)});
    }})) throw Error("No se pudo registrar edit_montage");
  if(!ctx.AddMcpTool({name:"review_"+id,description,inputSchema,call(args,p){
    if(!p || !p.sessionId || !p.directory) throw Error("Falta la sesión o carpeta de la llamada.");
    const visible=matches(p);
    if(!visible && !owns(sessions.Get(p.sessionId,"local"),p))
      throw Error("No se pudo validar la sesión local de origen. Usá el manifiesto de revisión del chat principal.");
    const data=feature.validate(args,path);
    const record={dir:norm(p.directory),data,updated:now()};
    if(visible) publish(p,record);
    else pending.Set(p.sessionId,record);
    return {ok:true,panel:id,status:visible?"open_requested":"queued_until_visible",count:data.frames?data.frames.length:1};
  }})) throw Error("No se pudo registrar review_"+id);
  ctx.AddPanel({id,title,icon:"review-video",launcher:true,width:660,onClose:clear,render(_,p){
    if(!matches(p)) return text("Abrí una sesión local del proyecto.");
    const saved=store.Get(p.sessionId), version=store.Version();
    if(!active || active.sid!==p.sessionId || active.version!==version){
      clear(); active={sid:p.sessionId,version};
    }
    const owner=active;
    const valid=()=>owner===active && matches(p) && store.Version()===version &&
      layout.PanelState(id,p.sessionId)==="visible";
    const source=".rune-review/"+p.sessionId+"/"+id+".json";
    async function load(){
      if(!valid() || owner.busy || !/^ses_[a-zA-Z0-9_-]+$/.test(p.sessionId)) return;
      owner.busy=true;
      owner.error="";
      signal.Fire();
      try {
        const result=await get("Workspace").ReadFileAsync(source);
        if(!valid()) return;
        if(result.error || !result.text) throw Error("No se encontró "+source);
        if(result.text.length>200000) throw Error("Archivo demasiado grande");
        const data=feature.validate(JSON.parse(result.text.replace(/^\uFEFF/,"")),path);
        if(!valid()) return;
        generation++;
        pending.Set(p.sessionId,null);
        remember(p.sessionId,store.Get(p.sessionId));
        const loaded={dir:norm(p.directory),data,updated:now()};
        store.Set(p.sessionId,loaded);
        remember(p.sessionId,loaded);
        clear();
      } catch(e) {
        owner.error=String(e);
      } finally {
        owner.busy=false;
        signal.Fire();
      }
    }
    function insertTime(at){
      if(!valid()) return;
      const composer=get("Composer");
      composer.InsertText(at+" ");
      composer.Focus();
      last=at;
      signal.Fire();
    }
    if(saved) remember(p.sessionId,saved);
    const others=(Array.isArray(recent.Get(p.sessionId))?recent.Get(p.sessionId):[])
      .filter(r=>r&&r.dir===norm(p.directory)&&saved&&saved.data&&r.file!==saved.data.file).slice(0,3);
    function reopen(r){
      if(!valid()) return;
      remember(p.sessionId,saved);
      generation++;
      store.Set(p.sessionId,{dir:r.dir,data:{file:r.file},updated:now()});
      clear();
      signal.Fire();
    }
    const w=Math.max(100,p.width-32),h=Math.max(100,p.height-70);
    const content=saved && saved.dir===norm(p.directory)
      ? view.draw(saved.data,{w,h,sid:p.sessionId,insertTime,valid,last,dir:saved.dir}) : [text(feature.empty)];
    return ui.col({w:p.width,h:p.height,pad:12,gap:10,clip:true},[
      // One compact header: title, load button, the open file, recent videos, marks and save state.
      ui.row({w:p.width-24,gap:10,align:"center"},[
        text(title,15,"text-strong"),
        feature.control(ui,{key:"import",variant:"ghost",icon:"ed-import",w:32,h:32,label:"Cargar del proyecto",help:"Cargar del proyecto · "+source,disabled:!!owner.busy,onPress:load}),
        ...(saved&&saved.data&&saved.data.file?[ui.box({key:"open-file",w:Math.max(80,Math.min(260,p.width-420)),h:18,help:saved.data.file},[text(saved.data.file.split("/").pop(),12,"text-strong")])]:[]),
        ui.box({key:"head-gap",grow:1,h:1}),
        ...others.slice(0,2).map(r=>ui.box({key:"recent-"+r.file,w:120,h:24,radius:12,center:true,
          fill:"surface-1",border:"border-weak",borderWidth:1,hover:"surface-2",help:"Volver a "+r.file,onPress:()=>reopen(r)},
          [text(r.file.split("/").pop(),11,"text-base")])),
        text(owner.error||(last?"Última marca · "+last:""),11,"text-weak"),
        text(saved&&saved.dir===norm(p.directory)?view.status():"",11,"text-weak")
      ]),
      ui.col({key:id+"-list",scrollY:true,grow:1,gap:12},content)
    ]);
  }});
  routed();
});
