// One extra audio track: a voice-over placed on the source timeline.
// The original is never touched: the picked file is copied into the chat's
// .rune-review folder, with a small mono WAV beside it for preview.
const RATE=16000,PER_SEC=32000,PER_ENV=640,MAX=31*1024*1024;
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
function slice(bytes,info,ms){
  const start=Math.max(0,Math.floor(ms*RATE/1000))*2,n=info.len-start;
  if(n<=0) return null;
  const out=new Uint8Array(44+n),dv=new DataView(out.buffer);
  const put=(o,s)=>{for(let i=0;i<4;i++) out[o+i]=s.charCodeAt(i);};
  put(0,"RIFF");dv.setUint32(4,36+n,true);put(8,"WAVE");put(12,"fmt ");
  dv.setUint32(16,16,true);dv.setUint16(20,1,true);dv.setUint16(22,1,true);
  dv.setUint32(24,RATE,true);dv.setUint32(28,PER_SEC,true);dv.setUint16(32,2,true);dv.setUint16(34,16,true);
  put(36,"data");dv.setUint32(40,n,true);
  out.set(bytes.subarray(info.at+start,info.at+info.len),44);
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
const wavOf=file=>file.replace(/\.m4a$/,".wav");
function restore(saved,sid,d){
  if(!saved||typeof saved.file!=="string"||!new RegExp("^\\.rune-review/"+sid+"/audio/voz-\\d+\\.m4a$").test(saved.file)) return null;
  if(![saved.off,saved.dur,saved.volume].every(Number.isSafeInteger)||saved.dur<200||saved.off<0||saved.off>=d||
    saved.volume<0||saved.volume>100||typeof saved.muted!=="boolean") return null;
  return {file:saved.file,off:saved.off,dur:saved.dur,volume:saved.volume,muted:saved.muted};
}
const serialize=x=>x.voice?{file:x.voice.file,off:x.voice.off,dur:x.voice.dur,volume:x.voice.volume,muted:x.voice.muted}:undefined;
// What the exporter needs, or null when there is nothing to mix.
const forExport=x=>x.voice&&!x.voice.muted?{file:x.dir+"/"+x.voice.file,off:x.voice.off,dur:x.voice.dur,volume:x.voice.volume}:null;

exports.parse=parse;exports.slice=slice;exports.envelope=envelope;exports.peak=peak;exports.spec=spec;
exports.restore=restore;exports.serialize=serialize;exports.forExport=forExport;exports.extensions=extensions;

exports.create=({get,refresh,rate=()=>1})=>{
  const sys=get("System"),video=get("Video");
  const audio=()=>get("Audio");
  function halt(x){
    const p=x&&x.vp;
    if(p&&p.on){p.on=false;p.n++;try{audio().Stop();}catch(_){}}
  }
  function start(x,vo,t,now){
    const p=x.vp;
    try{audio().Stop();}catch(_){}
    const bytes=slice(vo.data,vo.info,t-vo.off);
    if(!bytes){p.on=false;return;}
    const tok=++p.n;
    p.on=true;p.t=t;p.at=now;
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
    if(!vo||!vo.data||vo.muted||x.busy||!x.valid()||rate()!==1) return halt(x);
    const s=video.State(x.v);
    if(!s||!s.playing) return halt(x);
    const t=Math.round(s.time*1000),now=sys.Now();
    if(t<vo.off||t>=vo.off+vo.dur-60) return halt(x);
    if(p.on&&Math.abs(t-(p.t+(now-p.at)))<350) return;
    start(x,vo,t,now);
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
  async function add(x,at){
    const ws=get("Workspace"),proc=get("Process");
    let picked;
    try{picked=await ws.PickFileAsync({title:"Elegí el audio",extensions});}
    catch(_){x.message="No se pudo abrir el selector de archivos.";refresh();return;}
    if(!x.valid()||!picked||typeof picked[0]!=="string"||!picked[0]||x.voice||x.busy) return;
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
      if(stat.size>MAX) throw Error("El audio dura más de 15 minutos.");
      const bytes=await ws.ReadBytesAsync(wav);
      if(!x.valid()) return;
      const info=parse(bytes),dur=Math.floor(info.len/PER_SEC*1000);
      if(dur<200) throw Error("El audio es demasiado corto.");
      x.voice={file:m4a,off:clamp(at,0,Math.max(0,x.d-80)),dur,volume:100,muted:false,data:bytes,info,env:envelope(bytes,info)};
      x.rev++;x.message="Audio agregado. Guardá el proyecto con G.";
    }catch(err){x.message=String(err.message||err);}
    finally{x.busy=false;if(x.valid()) refresh();}
  }
  function here(x,at){
    if(!x.voice) return;
    halt(x);x.voice.off=clamp(at,0,Math.max(0,x.d-80));x.rev++;x.message="";
  }
  function remove(x){halt(x);x.voice=null;x.rev++;x.message="Audio quitado. Guardá el proyecto con G.";}
  function mute(x){if(!x.voice) return;halt(x);x.voice.muted=!x.voice.muted;x.rev++;}
  function volume(x,v){if(!x.voice) return;halt(x);x.voice.volume=clamp(v,0,100);x.voice.muted=false;x.rev++;}
  return {sync,halt,open,add,here,remove,mute,volume};
};
