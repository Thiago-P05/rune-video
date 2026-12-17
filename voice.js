// One extra audio track: a voice-over placed on the source timeline.
// The original is never touched: the picked file is copied into the chat's
// .rune-review folder, with a small mono WAV beside it for preview.
const track=require("./track");
const RATE=16000,PER_SEC=32000,PER_ENV=640,MAX=31*1024*1024,MAX_SEP=240*1024*1024,CHUNK=30000;
const extensions=["wav","mp3","m4a","aac","ogg","opus","flac","wma","webm","mp4","mov","mkv"];
const clamp=(n,a,b)=>Math.min(b,Math.max(a,n));
function parse(bytes){
  if(!bytes||bytes.length<44) throw Error("Audio inválido.");
  const dv=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const tag=o=>String.fromCharCode(bytes[o],bytes[o+1],bytes[o+2],bytes[o+3]);
  if(tag(0)!=="RIFF"||tag(8)!=="WAVE") throw Error("Audio inválido.");
  let p=12,fmt=false;
  while(p+8<=bytes.length){
    const id=tag(p),size=dv.getUint32(p+4,true);
    if(id==="fmt "){
      if(dv.getUint16(p+8,true)!==1||dv.getUint16(p+10,true)!==1||dv.getUint32(p+12,true)!==RATE||dv.getUint16(p+22,true)!==16)
        throw Error("Formato de audio no esperado.");
      fmt=true;
    }
    if(id==="data"){
      if(!fmt) throw Error("Audio inválido.");
      const len=Math.min(size,bytes.length-p-8);
      return {at:p+8,len:len-len%2};
    }
    p+=8+size+(size&1);
  }
  throw Error("Audio inválido.");
}
// A playable WAV that starts at ms inside the voice, or null past its end.
// maxMs, when given, caps how much is cut out (a long track is played in chunks).
function slice(bytes,info,ms,maxMs){
  const start=Math.max(0,Math.floor(ms*RATE/1000))*2,n=Math.min(info.len-start,maxMs?Math.floor(maxMs*RATE/1000)*2:Infinity);
  if(n<=0) return null;
  const out=new Uint8Array(44+n),dv=new DataView(out.buffer);
  const put=(o,s)=>{for(let i=0;i<4;i++) out[o+i]=s.charCodeAt(i);};
  put(0,"RIFF");dv.setUint32(4,36+n,true);put(8,"WAVE");put(12,"fmt ");
  dv.setUint32(16,16,true);dv.setUint16(20,1,true);dv.setUint16(22,1,true);
  dv.setUint32(24,RATE,true);dv.setUint32(28,PER_SEC,true);dv.setUint16(32,2,true);dv.setUint16(34,16,true);
  put(36,"data");dv.setUint32(40,n,true);
  out.set(bytes.subarray(info.at+start,info.at+start+n),44);
  return out;
}
// Peak per 20 ms, 0-255, read sparsely so a long voice stays cheap.
function envelope(bytes,info){
  const dv=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const count=Math.ceil(info.len/PER_ENV),env=new Uint8Array(count);
  for(let i=0;i<count;i++){
    const a=info.at+i*PER_ENV,b=Math.min(info.at+info.len,a+PER_ENV);
    let peak=0;
    for(let o=a;o+1<b;o+=8){const v=Math.abs(dv.getInt16(o,true));if(v>peak)peak=v;}
    env[i]=Math.min(255,peak>>7);
  }
  return env;
}
function peak(env,fromMs,toMs){
  const a=clamp(Math.floor(fromMs/20),0,env.length-1),b=clamp(Math.floor(toMs/20),a,env.length-1);
  let m=0;
  for(let i=a;i<=b;i++) if(env[i]>m) m=env[i];
  return m/255;
}
function spec(src,m4a,wav){
  return {program:"ffmpeg",timeout:600,args:["-nostdin","-hide_banner","-loglevel","error","-n",
    "-protocol_whitelist","file","-i",src,
    "-map","0:a:0","-vn","-c:a","aac","-b:a","192k","-movflags","+faststart",m4a,
    "-map","0:a:0","-vn","-ac","1","-ar",String(RATE),"-c:a","pcm_s16le",wav]};
}
// The video's own sound, copied as it is when it is already AAC (seconds, not minutes).
function copySpec(src,m4a,wav){
  return {program:"ffmpeg",timeout:300,args:["-nostdin","-hide_banner","-loglevel","error","-n",
    "-protocol_whitelist","file","-i",src,
    "-map","0:a:0","-vn","-c:a","copy","-movflags","+faststart",m4a,
    "-map","0:a:0","-vn","-ac","1","-ar",String(RATE),"-c:a","pcm_s16le",wav]};
}
// A separated audio that was not touched (whole video, aligned, full volume) is the video's own sound:
// the video then plays it itself, at full quality, and the extra player stays off.
function same(x){
  const vo=x&&x.voice;
  if(!vo||!vo.separated||vo.muted||vo.volume!==100) return false;
  let pos=0;
  for(const it of track.items(vo).slice().sort((a,b)=>a.off-b.off)){
    if(it.off!==it.skip||it.off>pos+60) return false;
    pos=Math.max(pos,it.off+it.dur);
  }
  return pos>=x.d-150;
}
const wavOf=file=>file.replace(/\.m4a$/,".wav");
function restore(saved,sid,d){
  if(!saved||typeof saved.file!=="string"||!new RegExp("^\\.rune-review/"+sid+"/audio/voz-\\d+\\.m4a$").test(saved.file)) return null;
  if(!Number.isSafeInteger(saved.volume)||saved.volume<0||saved.volume>100||typeof saved.muted!=="boolean") return null;
  const items=track.restore(saved,d);
  return items?{file:saved.file,items,volume:saved.volume,muted:saved.muted,...(saved.separated===true?{separated:true}:{}),...(saved.swap===true?{swap:true}:{})}:null;
}
const serialize=x=>x.voice?{file:x.voice.file,items:track.items(x.voice).map(i=>({off:i.off,dur:i.dur,skip:i.skip})),volume:x.voice.volume,muted:x.voice.muted,...(x.voice.separated?{separated:true}:{}),...(x.voice.swap?{swap:true}:{})}:undefined;
// What the exporter needs, or null when there is nothing to mix.
const forExport=x=>x.voice&&!x.voice.muted?{file:x.dir+"/"+x.voice.file,items:track.items(x.voice),volume:x.voice.volume}:null;

exports.parse=parse;exports.slice=slice;exports.envelope=envelope;exports.peak=peak;exports.spec=spec;
exports.same=same;exports.restore=restore;exports.serialize=serialize;exports.forExport=forExport;exports.extensions=extensions;

exports.create=({get,refresh,rate=()=>1})=>{
  const sys=get("System"),video=get("Video");
  const audio=()=>get("Audio");
  function halt(x){
    const p=x&&x.vp;
    if(p&&p.on){p.on=false;p.n++;try{audio().Stop();}catch(_){}}
  }
  function start(x,vo,it,t,now){
    const p=x.vp;
    try{audio().Stop();}catch(_){}
    const left=it.off+it.dur-t,chunk=left>CHUNK+1000?CHUNK:0;
    const bytes=slice(vo.data,vo.info,t-it.off+it.skip,chunk);
    if(!bytes){p.on=false;return;}
    const tok=++p.n;
    p.on=true;p.t=t;p.at=now;p.item=it;p.len=chunk||Infinity;
    const fail=()=>{if(p.n===tok&&p.on){p.on=false;x.message="No se pudo reproducir el audio.";refresh();}};
    try{
      const r=audio().PlayBytesAsync(bytes,"audio/wav",{volume:vo.volume/100});
      if(r&&r.catch) r.catch(fail);
    }catch(_){fail();}
  }
  // Follow the video clock: start when it enters the voice, stop when it
  // leaves, pauses or jumps, and re-align if the two drift apart.
  function sync(x){
    const p=x.vp||(x.vp={on:false,n:0}),vo=x.voice;
    if(!vo||!vo.data||vo.muted||x.busy||!x.valid()||rate()!==1||same(x)) return halt(x);
    const s=video.State(x.v);
    if(!s||!s.playing) return halt(x);
    const t=Math.round(s.time*1000),now=sys.Now();
    const list=track.own(vo),k=track.at(list,t,60);
    if(k<0) return halt(x);
    if(p.on&&p.item===list[k]&&Math.abs(t-(p.t+(now-p.at)))<350&&now-p.at<p.len-1500) return;
    start(x,vo,list[k],t,now);
  }
  async function open(x){
    const vo=x.voice,ws=get("Workspace");
    if(!vo||vo.data||vo.loading||vo.failed) return;
    vo.loading=true;
    try{
      const bytes=await ws.ReadBytesAsync(wavOf(vo.file));
      if(!x.valid()||x.voice!==vo) return;
      if(!bytes) throw Error("Falta el archivo.");
      const info=parse(bytes);
      vo.data=bytes;vo.info=info;vo.env=envelope(bytes,info);
    }catch(_){
      if(x.voice===vo){vo.failed=true;x.message="No se pudo leer el audio guardado.";}
    }finally{vo.loading=false;if(x.valid()) refresh();}
  }
  // opt (from the agent): {src: file inside the project, swap: it replaces the video's own sound}; errors are thrown.
  async function add(x,at,opt){
    const ws=get("Workspace"),proc=get("Process"),strict=!!opt,swap=!!(opt&&opt.swap);
    let picked;
    if(strict){
      if(!x.valid()) throw Error("Abrí Montaje en el chat de origen.");
      if(x.busy) throw Error("Hay una tarea en curso; revisá con inspect.");
      if(x.voice) throw Error("Ya hay audio extra. Usá replace:true para cambiarlo.");
      if(!(await ws.StatAsync(x.dir+"/"+opt.src).catch(()=>null)||{}).exists) throw Error("Ese archivo no existe en el proyecto.");
      picked=[x.dir+"/"+opt.src];
    }else{
      try{picked=await ws.PickFileAsync({title:"Elegí el audio",extensions});}
      catch(_){x.message="No se pudo abrir el selector de archivos.";refresh();return;}
      if(!x.valid()||!picked||typeof picked[0]!=="string"||!picked[0]||x.voice||x.busy) return;
    }
    x.busy=true;x.message="Preparando audio…";refresh();
    try{
      const root=".rune-review/"+x.sid+"/audio";
      const made=await ws.CreateDirAsync(root,{recursive:true});
      if(!x.valid()) return;
      if(!made.ok&&!(await ws.StatAsync(root)).isDir) throw Error("No se pudo crear la carpeta del audio.");
      const stamp=sys.Now(),m4a=root+"/voz-"+stamp+".m4a",wav=root+"/voz-"+stamp+".wav";
      const r=await proc.RunAsync(spec(picked[0].replace(/\\/g,"/"),x.dir+"/"+m4a,x.dir+"/"+wav));
      if(!x.valid()) return;
      if(!r.ok||r.stderr) throw Error("No se pudo leer ese archivo de audio.");
      const stat=await ws.StatAsync(wav);
      if(!x.valid()) return;
      if(!stat.exists||stat.size<=44) throw Error("El archivo no tiene audio.");
      if(stat.size>(swap?MAX_SEP:MAX)) throw Error(swap?"El audio dura más de 2 horas.":"El audio dura más de 15 minutos.");
      const bytes=await ws.ReadBytesAsync(wav);
      if(!x.valid()) return;
      const info=parse(bytes),from=clamp(at,0,Math.max(0,x.d-80)),dur=Math.min(Math.floor(info.len/PER_SEC*1000),x.d-from);
      if(dur<200) throw Error("El audio es demasiado corto.");
      x.voice={file:m4a,items:[{off:from,dur,skip:0}],sel:0,volume:100,muted:false,...(swap?{swap:true}:{}),data:bytes,info,env:envelope(bytes,info)};
      if(x.targets) x.targets.a2=true;
      x.rev++;x.message=swap?"Audio mejorado agregado: reemplaza el sonido original.":"Audio agregado.";
    }catch(err){x.message=String(err.message||err);if(strict) throw err;}
    finally{x.busy=false;if(x.valid()) refresh();}
  }
  // Pulls the sound out of the video itself onto the extra audio track, from 0:00.
  async function separate(x){
    if(x.busy||x.voice||!x.valid()) return;
    const ws=get("Workspace"),proc=get("Process"),src=x.dir+"/"+x.file;
    x.busy=true;x.message="Separando audio…";refresh();
    try{
      const root=".rune-review/"+x.sid+"/audio";
      const made=await ws.CreateDirAsync(root,{recursive:true});
      if(!x.valid()) return;
      if(!made.ok&&!(await ws.StatAsync(root)).isDir) throw Error("No se pudo crear la carpeta del audio.");
      const stamp=sys.Now(),m4a=root+"/voz-"+stamp+".m4a",wav=root+"/voz-"+stamp+".wav";
      let r=await proc.RunAsync(copySpec(src,x.dir+"/"+m4a,x.dir+"/"+wav));
      if(!x.valid()) return;
      if(!r.ok||r.stderr||!(await ws.StatAsync(m4a)).size){
        // not AAC (or not copyable): encode it instead, slower
        const full=spec(src,x.dir+"/"+m4a,x.dir+"/"+wav);
        r=await proc.RunAsync({...full,args:full.args.map(a=>a==="-n"?"-y":a)});   // overwrite what the first try left
        if(!x.valid()) return;
        if(!r.ok||r.stderr) throw Error("Este video no tiene audio para separar.");
      }
      const stat=await ws.StatAsync(wav);
      if(!x.valid()) return;
      if(!stat.exists||stat.size<=44) throw Error("Este video no tiene audio para separar.");
      if(stat.size>MAX_SEP) throw Error("El audio dura más de 2 horas.");
      const bytes=await ws.ReadBytesAsync(wav);
      if(!x.valid()) return;
      const info=parse(bytes),dur=Math.min(x.d,Math.floor(info.len/PER_SEC*1000));
      if(dur<200) throw Error("El audio es demasiado corto.");
      x.voice={file:m4a,items:[{off:0,dur,skip:0}],sel:0,volume:100,muted:false,separated:true,data:bytes,info,env:envelope(bytes,info)};
      if(x.targets) x.targets.a2=true;
      x.rev++;x.message="Audio separado: ahora es la pista de audio extra.";
    }catch(err){x.message=String(err.message||err);}
    finally{x.busy=false;if(x.valid()) refresh();}
  }
  // Pieces: the selected one moves to the playhead, a cut splits the piece under it, a piece can be dropped.
  function put(x,k,off){
    const vo=x.voice;
    if(!vo) return false;
    const r=track.move(track.own(vo),k,off,x.d);
    if(!r) return false;
    halt(x);vo.items=r.list;vo.sel=r.index;x.rev++;x.message="";sync(x);
    return true;
  }
  function here(x,at){const vo=x.voice;if(vo) put(x,track.picked(vo,track.own(vo)),at);}
  function split(x,at){
    const vo=x.voice,r=vo&&track.split(track.own(vo),at);
    if(!r) return false;
    halt(x);vo.items=r.list;vo.sel=r.index;x.rev++;x.message="";sync(x);
    return true;
  }
  function select(x,k){const vo=x.voice;if(vo&&track.own(vo)[k]) vo.sel=k;}
  function removePiece(x,k){
    const vo=x.voice;
    if(!vo) return;
    const list=track.own(vo);
    k=k===undefined?track.picked(vo,list):k;
    if(!list[k]) return;
    if(list.length===1) return remove(x);
    halt(x);vo.items=track.drop(list,k);vo.sel=Math.min(k,vo.items.length-1);x.rev++;x.message="";sync(x);
  }
  function remove(x){halt(x);x.voice=null;x.rev++;x.message="Audio quitado.";}
  function mute(x){if(!x.voice) return;halt(x);x.voice.muted=!x.voice.muted;x.rev++;sync(x);}
  function volume(x,v){if(!x.voice) return;halt(x);x.voice.volume=clamp(v,0,100);x.voice.muted=false;x.rev++;sync(x);}
  return {sync,halt,open,add,separate,here,put,split,select,removePiece,remove,mute,volume};
};
