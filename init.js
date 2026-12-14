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
  const view=feature.create({ui,get,text,clock});
  let active=null,last="";
  function clear(){ active=null; last=""; view.reset(); }
  sessions.RoutedChanged.Connect(clear);
  function matches(p){
    const s=sessions.Routed();
    return s && s.id && s.id===p.sessionId && s.directory && p.directory &&
      norm(s.directory)===norm(p.directory) && s.serverId==="local" && get("Servers").Current()===s.serverId;
  }
  ctx.AddCommand({id,title:"Abrir "+title,slash:{name:id},run:()=>layout.OpenPanel(id)});
  if(!ctx.AddMcpTool({name:"review_"+id,description,inputSchema,call(args,p){
    if(!p || !p.sessionId || !p.directory) throw Error("Falta la sesión o carpeta de la llamada.");
    if(!matches(p)) throw Error("Seleccioná el chat local de origen o usá Cargar del proyecto con .rune-review/"+p.sessionId+"/"+id+".json");
    const data=feature.validate(args,path);
    store.Set(p.sessionId,{dir:norm(p.directory),data});
    clear();
    layout.OpenPanel(id,{sessionId:p.sessionId});
    signal.Fire();
    return {ok:true,panel:id,count:data.frames?data.frames.length:1};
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
        store.Set(p.sessionId,{dir:norm(p.directory),data});
        clear();
      } catch(e) {
        owner.error=String(e);
      } finally {
        owner.busy=false;
        signal.Fire();
      }
    }
    function cite(label,body){
      if(!valid()) return;
      get("Composer").AttachQuote({source:title,label,text:body,focus:true});
      last=label;
      signal.Fire();
    }
    const w=Math.max(100,p.width-32),h=Math.max(100,p.height-110);
    const content=saved && saved.dir===norm(p.directory)
      ? view.draw(saved.data,{w,h,cite,valid,last,dir:saved.dir}) : [text(feature.empty)];
    return ui.col({w:p.width,h:p.height,pad:12,gap:10,clip:true},[
      ui.row({gap:10,align:"center"},[
        text(title,15,"text-strong"),
        ui.button({key:"import",text:"Cargar del proyecto",help:source,disabled:!!owner.busy,onPress:load})
      ]),
      text(owner.error || (last?"Última cita · "+last:feature.hint),11,"text-weak"),
      ui.col({key:id+"-list",scrollY:true,grow:1,gap:12},content)
    ]);
  }});
});