"use strict";
// Subtitles: a transcript (Whisper words .json, .srt or .vtt) turned into timed phrases.
const MAX_CUES=5000,MAX_CHARS=42,MAX_MS=4200,GAP_MS=650;
const clean=s=>String(s).replace(/<[^>]*>/g,"").replace(/\s+/g," ").trim();
const stamp=s=>{
  const m=/^(?:(\d+):)?(\d{1,2}):(\d{2})[.,](\d{1,3})$/.exec(s.trim());
  return m?((+m[1]||0)*3600+ +m[2]*60+ +m[3])*1000+Math.round(+("0."+m[4])*1000):NaN;
};
// Words with times -> phrases: a pause, a sentence end or a full line closes the phrase.
function fromWords(words){
  const cues=[];let cur=null;
  const close=()=>{if(cur&&cur.text) cues.push(cur);cur=null;};
  for(const w of words){
    if(!w||typeof w.text!=="string") continue;
    const s=Math.round(w.start*1000),e=Math.round(w.end*1000),t=w.text.trim();
    if(!t||!Number.isFinite(s)||!Number.isFinite(e)||e<s) continue;
    if(cur&&(s-cur.e>GAP_MS||(cur.text+" "+t).length>MAX_CHARS||e-cur.s>MAX_MS)) close();
    if(!cur) cur={s,e,text:t}; else{cur.e=Math.max(cur.e,e);cur.text+=" "+t;}
    if(/[.!?…]$/.test(t)) close();
  }
  close();
  return cues;
}
function fromBlocks(text){
  const cues=[];
  for(const block of text.replace(/\r/g,"").replace(/^\uFEFF/,"").split(/\n{2,}/)){
    const lines=block.split("\n"),k=lines.findIndex(l=>l.includes("-->"));
    if(k<0) continue;
    const [a,b]=lines[k].split("-->"),s=stamp(a),e=stamp((b||"").trim().split(/\s+/)[0]||"");
    const t=clean(lines.slice(k+1).join(" "));
    if(t&&Number.isFinite(s)&&Number.isFinite(e)&&e>s) cues.push({s,e,text:t});
  }
  return cues;
}
// kind: "json" | "srt" | "vtt" (from the file's extension). Returns cues or null.
function parse(text,kind){
  let cues=null;
  try{
    if(kind==="json"){
      const j=JSON.parse(text.replace(/^\uFEFF/,""));
      const words=Array.isArray(j)?j:j&&Array.isArray(j.words)?j.words:null;
      if(words) cues=fromWords(words);
      else if(j&&Array.isArray(j.segments)) cues=j.segments.map(s=>({s:Math.round(s.start*1000),e:Math.round(s.end*1000),text:clean(s.text||"")})).filter(c=>c.text&&c.e>c.s);
    }else cues=fromBlocks(text);
  }catch(_){return null;}
  if(!cues||!cues.length) return null;
  cues.sort((a,b)=>a.s-b.s);
  return cues.slice(0,MAX_CUES);
}
const kind=name=>{const m=/\.(json|srt|vtt)$/i.exec(name||"");return m?m[1].toLowerCase():null;};
// The phrase on screen at ms, or null.
function at(cues,ms){
  if(!cues) return null;
  let lo=0,hi=cues.length-1,hit=null;
  while(lo<=hi){const mid=(lo+hi)>>1;if(cues[mid].s<=ms){hit=mid;lo=mid+1;}else hi=mid-1;}
  return hit!==null&&ms<cues[hit].e?cues[hit]:null;
}
function restore(saved,sid){
  if(!saved||typeof saved.file!=="string"||!new RegExp("^\\.rune-review/"+sid+"/subs/subs-\\d+\\.(json|srt|vtt)$").test(saved.file)||typeof saved.visible!=="boolean") return null;
  return {file:saved.file,visible:saved.visible,name:typeof saved.name==="string"?saved.name.slice(0,80):"Subtítulos"};
}
const serialize=x=>x.subs?{file:x.subs.file,visible:x.subs.visible,name:x.subs.name}:undefined;
exports.parse=parse;exports.kind=kind;exports.at=at;exports.restore=restore;exports.serialize=serialize;exports.MAX_CUES=MAX_CUES;

// The controller: picks a file, copies it into the project and loads its phrases.
exports.create=({get,refresh})=>{
  const sys=get("System");
  async function open(x){
    const sb=x.subs;
    if(!sb||sb.cues||sb.loading||sb.failed) return;
    sb.loading=true;
    try{
      const text=await get("Workspace").ReadFileAsync(sb.file),cues=typeof text==="string"?parse(text,kind(sb.file)):null;
      if(!x.valid()||x.subs!==sb) return;
      if(!cues) throw Error("vacío");
      sb.cues=cues;
    }catch(_){
      if(x.subs===sb){sb.failed=true;x.message="No se pudieron leer los subtítulos guardados.";}
    }finally{sb.loading=false;if(x.valid()) refresh();}
  }
  async function add(x){
    if(x.busy||x.subs) return;
    const ws=get("Workspace"),proc=get("Process");
    let picked;
    try{picked=await ws.PickFileAsync({title:"Elegí la transcripción o los subtítulos",extensions:["json","srt","vtt"]});}
    catch(_){x.message="No se pudo abrir el selector de archivos.";refresh();return;}
    if(!x.valid()||!picked||typeof picked[0]!=="string"||!picked[0]||x.subs||x.busy) return;
    const from=picked[0].replace(/\\/g,"/"),ext=kind(from);
    if(!ext){x.message="Elegí un archivo .json, .srt o .vtt.";refresh();return;}
    x.busy=true;x.message="Leyendo subtítulos…";refresh();
    try{
      const root=".rune-review/"+x.sid+"/subs";
      const made=await ws.CreateDirAsync(root,{recursive:true});
      if(!x.valid()) return;
      if(!made.ok&&!(await ws.StatAsync(root)).isDir) throw Error("No se pudo crear la carpeta de subtítulos.");
      const rel=root+"/subs-"+sys.Now()+"."+ext;
      const r=await proc.RunAsync({program:"node",args:["-e","require('fs').copyFileSync(process.argv[1],process.argv[2])",from,x.dir+"/"+rel],timeout:30});
      if(!x.valid()) return;
      if(!r.ok||r.stderr) throw Error("No se pudo copiar ese archivo.");
      const stat=await ws.StatAsync(rel);
      if(!stat.exists||stat.size<2||stat.size>8*1024*1024) throw Error("El archivo está vacío o es demasiado grande.");
      const text=await ws.ReadFileAsync(rel);
      if(!x.valid()) return;
      const cues=typeof text==="string"?parse(text,ext):null;
      if(!cues) throw Error("No encontré subtítulos en ese archivo.");
      x.subs={file:rel,visible:true,name:from.split("/").pop().replace(/\.[^.]+$/,"").slice(0,80),cues};
      x.rev++;x.message=cues.length+" frases cargadas.";
    }catch(err){x.message=String(err.message||err);}
    finally{x.busy=false;if(x.valid()) refresh();}
  }
  const remove=x=>{x.subs=null;x.rev++;x.message="Subtítulos quitados.";};
  const toggle=x=>{if(x.subs){x.subs.visible=!x.subs.visible;x.rev++;}};
  const caption=(x,ms)=>x&&x.subs&&x.subs.visible&&x.subs.cues?at(x.subs.cues,ms):null;
  return {open,add,remove,toggle,caption};
};
