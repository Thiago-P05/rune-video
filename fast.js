// Fast preview: 1.5x / 2x play instantly in the host's web engine (real <video>, GPU decode,
// pitch kept). The native player stays the source of truth at 1x; the old ffmpeg copy is the fallback.
const server=require("./fast-server");
const Q="(()=>{const v=document.getElementById('v');return v?{t:v.currentTime,d:v.duration||0,r:v.playbackRate,p:!v.paused&&!v.ended,e:v.ended,rs:v.readyState,er:v.error?v.error.message:null}:null})()";
const V="document.getElementById('v')";
exports.create=({get,refresh})=>{
  const old=require("./speed").create({get,refresh}), raw=old.video;
  let E=null; try{E=get("Embeds");}catch(_){}
  let orig,rate=1,em=null,info=null,infoAt=0,hold={until:0},gotMsg=0,msg="",busy=false,fallback=false;
  let userMuted=false,userVol=1,skipJson="[]",audioJson="null",queue=[],flushing=false,pollGen=0,pollT=null;
  const listeners=[], now=()=>get("System").Now();
  const live=()=>!!(em&&em.ready&&rate!==1);
  const active=v=>v===orig&&live();
  // One deferred notice per burst: listeners may call back into Seek/Play, so never notify in line.
  let notifying=false;
  const fire=()=>{
    if(notifying)return;notifying=true;
    Promise.resolve().then(()=>{notifying=false;for(const f of listeners)f(orig);refresh();});
  };
  function send(js){
    queue.push(js);
    if(flushing)return;
    flushing=true;
    Promise.resolve().then(()=>{
      flushing=false;const code=queue.join(";");queue=[];
      if(em&&code)Promise.resolve(E.EvalAsync(em.id,code)).catch(()=>{});
    });
  }
  function accept(p){
    if(!p||typeof p!=="object")return;
    const n=now();
    if(hold.until>n){
      if(hold.t!==undefined&&Math.abs(p.t-hold.t)>0.7)p={...p,t:hold.t};
      if(hold.p!==undefined)p={...p,p:hold.p};
    }
    // Reports arrive a little late: never let the playhead step back a hair while playing.
    if(info&&info.p&&p.p&&!p.e&&hold.until<=n){const cur=time();if(p.t<cur&&cur-p.t<0.25)p={...p,t:cur};}
    info=p;infoAt=n;fire();
  }
  function time(){
    if(!info)return 0;
    const n=now(),playing=hold.until>n&&hold.p!==undefined?hold.p:info.p;
    return info.t+(playing?(n-infoAt)/1000*(info.r||rate):0);
  }
  function derived(s){
    const n=now(),playing=!!(hold.until>n&&hold.p!==undefined?hold.p:info&&info.p);
    const d=info&&info.d>0?info.d:s.duration;
    return {...s,status:info&&info.e?"ended":playing?"playing":"ready",playing,muted:userMuted,volume:userVol,
      time:info&&info.e?d:Math.max(0,Math.min(d,time())),duration:d};
  }
  const video={
    Open(src,opts){orig=raw.Open(src,opts);return orig;},
    State(v){const s=raw.State(v);return v===orig&&live()&&s?derived(s):s;},
    Seek(v,t){
      if(!active(v))return raw.Seek(v,t);
      info={...info,t,e:false};infoAt=now();hold={...hold,t,until:now()+300};
      send(V+".currentTime="+t);fire();
    },
    Play(v){
      if(!active(v))return raw.Play(v);
      const at=time();info={...info,t:at,p:true,e:false};infoAt=now();hold={t:at,p:true,until:now()+300};
      send("(v=>{if(v.ended)v.currentTime=0;v.play()})("+V+")");fire();
    },
    Pause(v){
      if(!active(v))return raw.Pause(v);
      const at=time();info={...info,t:at,p:false};infoAt=now();hold={t:at,p:false,until:now()+300};
      send(V+".pause()");fire();
    },
    SetMuted(v,b){
      if(v!==orig)return raw.SetMuted(v,b);
      userMuted=!!b;
      if(live())send(V+".muted="+userMuted);else raw.SetMuted(v,b);
    },
    SetVolume(v,x){
      if(v!==orig)return raw.SetVolume(v,x);
      userVol=x;
      if(live())send(V+".volume="+x);else raw.SetVolume(v,x);
    },
    SetLoop:(v,b)=>raw.SetLoop(v,b),
    Changed:{Connect:f=>listeners.push(f)},
    Release(v){teardown();raw.Release(v);orig=undefined;}
  };
  raw.Changed&&raw.Changed.Connect(h=>{if(!live())for(const f of listeners)f(h);});
  if(E&&E.Message)E.Message.Connect((id,p)=>{if(em&&id===em.id){gotMsg=now();accept(p);}});
  function poll(g){
    if(g!==pollGen||!live())return;
    const next=()=>{if(g===pollGen&&typeof task!=="undefined")pollT=task.delay(0.1,()=>poll(g));};
    if(now()-gotMsg<400){next();return;}
    Promise.resolve(E.EvalAsync(em.id,Q)).then(p=>{if(g===pollGen)accept(p);}).catch(()=>{}).then(next);
  }
  function startPoll(){
    const g=++pollGen;
    if(typeof task!=="undefined")pollT=task.delay(0.1,()=>poll(g));else poll(g);
  }
  function stopPoll(){pollGen++;try{pollT&&pollT.cancel&&pollT.cancel();}catch(_){}pollT=null;}
  function teardown(){
    stopPoll();
    const e=em;em=null;rate=1;info=null;hold={until:0};queue=[];
    if(!e)return;
    try{E.Close(e.id);}catch(_){}
    try{if(e.job&&e.job.Running())e.job.Kill();}catch(_){}
  }
  const wait=s=>new Promise(r=>{if(typeof task!=="undefined")task.delay(s,r);else setTimeout(r,s*1000);});
  async function launch({valid,sid,file,dir}){
    const ws=get("Workspace"),root=".rune-review/"+sid+"/timeline",rel=root+"/fast-player.cjs";
    const made=await ws.CreateDirAsync(root,{recursive:true});
    if(!made.ok&&!(await ws.StatAsync(root)).isDir)throw Error("carpeta");
    const w=await ws.WriteFileAsync(rel,server.source,{createDirs:true});
    if(!w||!w.ok)throw Error("escritura");
    for(let attempt=0;attempt<2;attempt++){
      const port=20000+Math.floor(Math.random()*30000),token=Math.random().toString(36).slice(2,12);
      const job=get("Process").Spawn({program:"node",args:[dir+"/"+rel,String(port),token,dir+"/"+file,dir+"/.rune-review/"+sid+"/audio"],timeout:7200});
      const mine={id:null,job,ready:false,dead:false};
      em=mine;
      job.WaitAsync().then(()=>{mine.dead=true;});
      await wait(0.6);
      if(!valid()||em!==mine)throw Error("cancelado");
      if(mine.dead)continue;
      mine.id=await E.CreateAsync({url:"http://127.0.0.1:"+port+"/?t="+token,width:640,height:360,backgroundColor:"#000000"});
      if(em!==mine){try{E.Close(mine.id);}catch(_){}throw Error("cancelado");}
      for(let i=0;i<70;i++){
        if(mine.dead||!valid()||em!==mine)break;
        let p=null;
        try{p=await E.EvalAsync(mine.id,Q);}catch(_){}
        if(p&&p.rs>=1&&p.d>0){mine.ready=true;info=p;infoAt=now();return;}
        await wait(0.15);
      }
      teardown();
    }
    throw Error("sin servidor");
  }
  function enter(next){
    const s=raw.State(orig),t=s.time,playing=!!s.playing,dur=s.duration;
    userMuted=!!s.muted;userVol=s.volume;
    raw.Pause(orig);raw.SetMuted(orig,true);
    rate=next;
    info={t,d:dur,r:next,p:playing,e:false,rs:4};infoAt=now();
    // A poll sent before the command lands would report the old page state: hold the expected one briefly.
    hold={t,p:playing,until:now()+400};
    send("(v=>{v.currentTime="+t+";v.playbackRate="+next+";v.preservesPitch=true;v.volume="+userVol+";v.muted="+userMuted+";"+(playing?"v.play()":"v.pause()")+"})("+V+")");
    send("window.__setSkip("+skipJson+")");
    send("window.__setAudio&&window.__setAudio("+audioJson+")");
    startPoll();fire();
  }
  function leave(){
    const t=time(),playing=!!(info&&info.p&&!info.e);
    send(V+".pause()");
    stopPoll();rate=1;
    raw.SetMuted(orig,userMuted);raw.SetVolume(orig,userVol);
    raw.Seek(orig,t);
    if(playing)raw.Play(orig);
    fire();
  }
  async function cycle(args){
    if(fallback||!E||old.rate()!==1||typeof E.Available!=="function"||!E.Available())return old.cycle(args);
    if(busy)return;
    // The local server ended (crash or its time limit) while the panel stayed open: hand the position
    // back to the native player and start a fresh one.
    if(em&&em.dead){if(live())leave();teardown();}
    const next=args.target||(rate===1?1.5:rate===1.5?2:1);
    if(next===rate)return;
    if(next===1){leave();return;}
    busy=true;
    try{
      if(!live()&&!(em&&em.ready)){msg="Preparando…";refresh();await launch(args);}
      msg="";
      if(!args.valid()){teardown();return;}
      if(rate===1)enter(next);
      else{rate=next;info={...info,r:next};send(V+".playbackRate="+next);fire();}
    }catch(err){
      teardown();msg="";
      if(!args.valid())return;
      fallback=true;
      return old.cycle(args);
    }finally{busy=false;msg="";refresh();}
  }
  // Server switch (the on/off button): "on" only while the local server is up and the page is loaded.
  const usable=()=>!fallback&&!!E&&typeof E.Available==="function"&&!!E.Available();
  const serverState=()=>em&&em.ready&&!em.dead?"on":"off";
  function stop(){
    if(busy)return;
    if(live())leave();
    teardown();refresh();
  }
  async function warm(args){
    if(busy||!usable()||old.rate()!==1)return;
    if(em&&em.dead)teardown();
    if(em&&em.ready)return;
    busy=true;
    try{
      msg="Preparando…";refresh();
      await launch(args);
      if(!args.valid())teardown();
    }catch(err){
      teardown();
      if(args.valid()){msg="No se pudo encender";wait(3).then(()=>{if(msg==="No se pudo encender"){msg="";refresh();}});}
    }finally{busy=false;if(msg==="Preparando…")msg="";refresh();}
  }
  function skips(list){
    const j=JSON.stringify(list||[]);
    if(j===skipJson)return;
    skipJson=j;
    if(live())send("window.__setSkip("+j+")");
  }
  // The extra audio track, played by the page itself beside the video (so it is heard at 1,5x / 2x too).
  // spec: null or {file, pieces:[[off,dur,skip] in seconds], volume 0..1, muted}.
  function audio(spec){
    const j=JSON.stringify(spec||null);
    if(j===audioJson)return;
    audioJson=j;
    if(live())send("window.__setAudio&&window.__setAudio("+j+")");
  }
  return {video,cycle,skips,audio,server:serverState,stop,warm,available:usable,raw:old.raw,
    rate:()=>live()?rate:old.rate(),
    handle:()=>old.handle(),
    embed:()=>live()?em.id:null,
    label:()=>live()?String(rate).replace(".",",")+"×":old.label(),
    message:()=>msg||old.message()};
};
