// One extra video track: a clip that covers the whole picture over the main
// video for a stretch, with its own sound. The original is never touched.
const track=require("./track");
const clamp=(n,a,b)=>Math.min(b,Math.max(a,n));
const extensions=["mp4","mov","m4v","webm","mkv","avi"];
function spec(src,out,copy){
  const base=["-nostdin","-hide_banner","-loglevel","error","-n","-protocol_whitelist","file","-i",src,"-map","0:v:0","-map","0:a:0?"];
  return copy
    ?{program:"ffmpeg",timeout:900,args:[...base,"-c","copy","-movflags","+faststart",out]}
    :{program:"ffmpeg",timeout:3600,args:[...base,"-c:v","libx264","-preset","veryfast","-crf","18","-pix_fmt","yuv420p",
      "-c:a","aac","-b:a","192k","-movflags","+faststart",out]};
}
const probe=src=>({program:"ffprobe",timeout:60,args:["-v","error","-protocol_whitelist","file",
  "-show_entries","format=duration:stream=codec_type","-of","json",src]});
function parseProbe(text){
  const j=JSON.parse(text),dur=Math.floor(Number(j.format&&j.format.duration)*1000);
  const kinds=(j.streams||[]).map(s=>s.codec_type);
  if(!kinds.includes("video")||!Number.isSafeInteger(dur)||dur<200) throw Error("Ese archivo no tiene video utilizable.");
  return {dur,hasAudio:kinds.includes("audio")};
}
function restore(saved,sid,d){
  if(!saved||typeof saved.file!=="string"||!new RegExp("^\\.rune-review/"+sid+"/cover/cov-\\d+\\.mp4$").test(saved.file)) return null;
  if(!Number.isSafeInteger(saved.volume)||saved.volume<0||saved.volume>100||typeof saved.muted!=="boolean"||typeof saved.hasAudio!=="boolean") return null;
  const items=track.restore(saved,d);
  return items?{file:saved.file,items,volume:saved.volume,muted:saved.muted,hasAudio:saved.hasAudio}:null;
}
const serialize=x=>{const c=x.cover;return c?{file:c.file,items:track.items(c).map(i=>({off:i.off,dur:i.dur,skip:i.skip})),volume:c.volume,muted:c.muted,hasAudio:c.hasAudio}:undefined;};
const forExport=x=>x.cover?{file:x.dir+"/"+x.cover.file,items:track.items(x.cover),
  volume:x.cover.volume,audio:x.cover.hasAudio&&!x.cover.muted&&x.cover.volume>0}:null;
exports.spec=spec;exports.probe=probe;exports.parseProbe=parseProbe;exports.restore=restore;
exports.serialize=serialize;exports.forExport=forExport;exports.extensions=extensions;

exports.create=({get,refresh,rate=()=>1})=>{
  const sys=get("System"),video=get("Video"),raw=()=>get("RawVideo");
  const piece=(c,t)=>{const l=track.own(c),k=track.at(l,t,40);return k<0?null:l[k];};
  function pause(c){
    if(c&&c.handle!=null){try{raw().Pause(c.handle);}catch(_){}}
  }
  function open(x){
    const c=x.cover;
    if(!c||c.handle!==undefined) return;
    try{c.handle=raw().Open(x.dir+"/"+c.file,{playing:false,loop:false,muted:true})??null;}
    catch(_){c.handle=null;}
    if(c.handle==null) x.message="No se pudo abrir el video de arriba.";
  }
  // The handle to show over the main video at this time, or null.
  function visible(x,ms){
    const c=x.cover;
    return c&&c.handle!=null&&rate()===1&&!x.busy&&piece(c,ms)?c.handle:null;
  }
  // Follow the main clock: seek while paused, play along while playing.
  function sync(x){
    const c=x.cover;
    if(!c||c.handle==null||!x.valid()) return;
    const s=video.State(x.v);
    if(!s) return;
    const t=Math.round(s.time*1000);
    if(!visible(x,t)){pause(c);return;}
    const h=c.handle,r=raw(),it=piece(c,t),want=(t-it.off+it.skip)/1000,st=r.State(h);
    if(!st||st.status==="failed") return;
    r.SetMuted(h,c.muted||!c.hasAudio);r.SetVolume(h,c.volume/100);
    const drift=Math.abs((st.time||0)-want)*1000;
    if(s.playing){
      if(drift>350) r.Seek(h,want);
      if(!st.playing) r.Play(h);
    }else{
      if(st.playing) r.Pause(h);
      if(drift>80) r.Seek(h,want);
    }
  }
  // opt (from the agent): {src: file inside the project}; errors are thrown.
  async function add(x,at,opt){
    const ws=get("Workspace"),proc=get("Process"),strict=!!opt;
    let picked;
    if(strict){
      if(!x.valid()) throw Error("Abrí Montaje en el chat de origen.");
      if(x.busy) throw Error("Hay una tarea en curso; revisá con inspect.");
      if(x.cover) throw Error("Ya hay un video encima. Usá replace:true para cambiarlo.");
      if(!(await ws.StatAsync(x.dir+"/"+opt.src).catch(()=>null)||{}).exists) throw Error("Ese archivo no existe en el proyecto.");
      picked=[x.dir+"/"+opt.src];
    }else{
      try{picked=await ws.PickFileAsync({title:"Elegí el video que va encima",extensions});}
      catch(_){x.message="No se pudo abrir el selector de archivos.";refresh();return;}
      if(!x.valid()||!picked||typeof picked[0]!=="string"||!picked[0]||x.cover||x.busy) return;
    }
    x.busy=true;x.message="Preparando video…";refresh();
    try{
      const root=".rune-review/"+x.sid+"/cover";
      const made=await ws.CreateDirAsync(root,{recursive:true});
      if(!x.valid()) return;
      if(!made.ok&&!(await ws.StatAsync(root)).isDir) throw Error("No se pudo crear la carpeta del video.");
      const src=picked[0].replace(/\\/g,"/"),stamp=sys.Now();
      let rel=root+"/cov-"+stamp+".mp4",r=await proc.RunAsync(spec(src,x.dir+"/"+rel,true));
      if(!x.valid()) return;
      if(!r.ok||r.stderr){ // codecs MP4 can't hold as they are: re-encode a copy
        x.message="Convirtiendo el video…";refresh();
        rel=root+"/cov-"+(stamp+1)+".mp4";
        r=await proc.RunAsync(spec(src,x.dir+"/"+rel,false));
        if(!x.valid()) return;
        if(!r.ok||r.stderr) throw Error("No se pudo leer ese archivo de video.");
      }
      const stat=await ws.StatAsync(rel);
      if(!x.valid()) return;
      if(!stat.exists||!stat.size) throw Error("El archivo no tiene video.");
      const p=await proc.RunAsync(probe(x.dir+"/"+rel));
      if(!x.valid()) return;
      if(!p.ok||p.stderr) throw Error("No se pudo leer la duración del video.");
      const info=parseProbe(p.stdout);
      x.cover={file:rel,items:[{off:clamp(at,0,Math.max(0,x.d-80)),dur:info.dur,skip:0}],sel:0,volume:100,muted:false,hasAudio:info.hasAudio};
      if(x.targets) x.targets.v2=true;
      x.rev++;x.message="Video agregado.";
    }catch(err){x.message=String(err.message||err);if(strict) throw err;}
    finally{x.busy=false;if(x.valid()) refresh();}
  }
  // Pieces: the selected one moves to the playhead, a cut splits the piece under it, a piece can be dropped.
  function put(x,k,off){
    const c=x.cover;
    if(!c) return false;
    const r=track.move(track.own(c),k,off,x.d);
    if(!r) return false;
    pause(c);c.items=r.list;c.sel=r.index;x.rev++;x.message="";
    return true;
  }
  function here(x,at){const c=x.cover;if(c) put(x,track.picked(c,track.own(c)),at);}
  function split(x,at){
    const c=x.cover,r=c&&track.split(track.own(c),at);
    if(!r) return false;
    pause(c);c.items=r.list;c.sel=r.index;x.rev++;x.message="";
    return true;
  }
  function select(x,k){const c=x.cover;if(c&&track.own(c)[k]) c.sel=k;}
  function removePiece(x,k){
    const c=x.cover;
    if(!c) return;
    const list=track.own(c);
    k=k===undefined?track.picked(c,list):k;
    if(!list[k]) return;
    if(list.length===1) return remove(x);
    pause(c);c.items=track.drop(list,k);c.sel=Math.min(k,c.items.length-1);x.rev++;x.message="";sync(x);
  }
  function release(x){
    const c=x&&x.cover;
    if(c&&c.handle!=null){pause(c);try{raw().Release(c.handle);}catch(_){}c.handle=undefined;}
  }
  function remove(x){release(x);x.cover=null;x.rev++;x.message="Video quitado.";}
  function mute(x){if(x.cover){x.cover.muted=!x.cover.muted;x.rev++;sync(x);}}
  function volume(x,v){if(x.cover){x.cover.volume=clamp(v,0,100);x.cover.muted=false;x.rev++;sync(x);}}
  return {sync,open,visible,add,here,put,split,select,removePiece,remove,mute,volume,release};
};
