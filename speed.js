// The editor always uses source seconds. Only playback changes speed.
exports.spec=(src,out,rate)=>{
  if(rate!==1.5&&rate!==2) throw Error("Velocidad inválida.");
  return {program:"ffmpeg",timeout:3600,args:["-nostdin","-hide_banner","-loglevel","error","-n",
    "-protocol_whitelist","file","-f",/\.webm$/i.test(src)?"matroska":"mov","-i",src,
    "-map","0:v:0","-map","0:a:0?","-vf",`setpts=(PTS-STARTPTS)/${rate},fps=30,scale=640:640:force_original_aspect_ratio=decrease:force_divisible_by=2`,
    "-af","atempo="+rate,"-c:v","libx264","-preset","ultrafast","-crf","26","-pix_fmt","yuv420p",
    "-c:a","aac","-b:a","96k",out]};
};
exports.create=({get,refresh})=>{
  const raw=get("Video");
  let original,active,rate=1,pending=null,message="",cache={};
  const listeners=[];
  const video={
    Open(src,opts){original=active=raw.Open(src,opts);return original;},
    State(v){
      if(v!==original)return raw.State(v);
      const s=raw.State(active);
      if(!s||rate===1)return s;
      const duration=raw.State(original).duration;
      return {...s,duration,time:s.status==="ended"?duration:Math.min(duration,s.time*rate)};
    },
    Seek(v,t){raw.Seek(active,t/rate);},
    Changed:{Connect:f=>listeners.push(f)},
    Release(){
      const p=pending;pending=null;
      if(p&&p.job&&p.job.Running())p.job.Kill();
      if(p&&p.handle!=null)raw.Release(p.handle);
      const prev=active,src=original;
      active=original=undefined;rate=1;message="";cache={};
      if(prev!==src)raw.Release(prev);
      raw.Release(src);
    }
  };
  for(const op of ["Pause","Play","SetVolume","SetMuted"]) video[op]=(_, ...args)=>raw[op](active,...args);
  function swap(handle,next){
    const prev=active,s={...video.State(original)};
    raw.Pause(prev);active=handle;rate=next;message="";
    raw.SetMuted(handle,s.muted);raw.SetVolume(handle,s.volume);
    raw.Seek(handle,s.time/rate);
    if(s.playing)raw.Play(handle);
    if(prev!==original&&prev!==handle)raw.Release(prev);
    refresh();
  }
  function ready(p){
    if(p!==pending||p.handle==null)return;
    const s=raw.State(p.handle);
    if(!s||s.status==="loading")return;
    pending=null;
    if(!p.valid()||s.status==="failed"||Math.abs(s.duration*p.next-raw.State(original).duration)>0.4){
      raw.Release(p.handle);message="Vista rápida no disponible.";refresh();return;
    }
    swap(p.handle,p.next);
  }
  raw.Changed.Connect(h=>{
    if(pending&&h===pending.handle)ready(pending);
    if(h===active)for(const f of listeners)f(original);
  });
  async function cycle({valid,sid,file,dir,target}){
    if(!valid()||!/^ses_[\w-]+$/.test(sid))return;
    if(pending){
      const p=pending;pending=null;
      if(p.job&&p.job.Running())p.job.Kill();
      if(p.handle!=null)raw.Release(p.handle);
      message="";refresh();return;
    }
    const next=target||(rate===1?1.5:rate===1.5?2:1);
    if(next===rate)return;
    if(next===1)return swap(original,1);
    const p=pending={next,valid};
    const check=()=>{if(p!==pending||!valid())throw Error("Vista cancelada.");};
    message="Preparando "+next+"×…";refresh();
    try{
      if(!cache[next]){
        const ws=get("Workspace"),root=".rune-review/"+sid+"/timeline";
        const stat=await ws.StatAsync(file);check();
        if(!stat.exists||stat.isDir||!stat.size)throw Error("Original no disponible.");
        const created=await ws.CreateDirAsync(root,{recursive:true});check();
        if(!created.ok&&!(await ws.StatAsync(root)).isDir)throw Error("No se pudo crear la carpeta.");
        check();
        const rel=root+"/preview-"+get("System").Now()+"-"+next+".mp4";
        const out=dir+"/"+rel;
        if((await ws.StatAsync(rel)).exists)throw Error("Volvé a intentar.");
        check();
        p.job=get("Process").Spawn(exports.spec(dir+"/"+file,out,next));
        const result=await p.job.WaitAsync();p.job=null;check();
        if(result.code!==0||result.error||result.killed||result.timedOut||!(await ws.StatAsync(rel)).size)
          throw Error("No se pudo generar la vista rápida.");
        check();cache[next]=out;
      }
      p.handle=raw.Open(cache[next],{playing:false,loop:false,muted:true});
      if(p.handle==null)throw Error("No se pudo abrir la vista rápida.");
      ready(p);
    }catch(err){if(pending===p){pending=null;message=String(err.message||err);refresh();}}
  }
  return {video,cycle,rate:()=>rate,raw,handle:()=>active,label:()=>pending?"Cancelar":String(rate).replace(".",",")+"×",message:()=>message};
};