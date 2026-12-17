const {props:icon,control,back}=require("./buttons");
const voice=require("./voice");
const cover=require("./cover");
const subs=require("./subs");
const track=require("./track");
const max=200;
function check(clips,d){
  if(!Array.isArray(clips)||!clips.length||clips.length>max||
    clips.some(c=>!c||![c.a,c.b,c.volume].every(Number.isSafeInteger)||c.a<0||c.b>d||c.b-c.a<80||
      c.volume<0||c.volume>100||typeof c.muted!=="boolean"||
      (c.note!==undefined&&(typeof c.note!=="string"||c.note.length>200)))) throw Error("Usá entre 1 y "+max+" clips de al menos 80 ms, volumen 0–100 y notas de hasta 200 caracteres.");
  return clips;
}
function make(d,saved){
  let clips=check(saved||[{a:0,b:d,volume:100,muted:false}],d),i=0;
  const past=[],future=[];
  const snapshot=()=>({clips,i});
  function apply(action,index=i,value){
    if(action==="undo"||action==="redo"){
      const undo=action==="undo",src=undo?past:future;
      if(!src.length) throw Error("No hay más cambios.");
      (undo?future:past).push(snapshot());
      ({clips,i}=src.pop());return;
    }
    if(!Number.isInteger(index)||!clips[index]) throw Error("Elegí un clip válido.");
    const list=clips.slice(),c=clips[index];
    let next=index;
    switch(action){
      case "select":i=index;return;
      case "split":
        if(clips.length>=max) throw Error("Llegaste al máximo de "+max+" clips. Eliminá alguno antes de cortar.");
        list.splice(index,1,{...c,b:value},{...c,a:value});next++;break;
      case "delete":list.splice(index,1);next=Math.min(index,list.length-1);break;
      case "move":
        if(!Number.isInteger(value)||!list[value]) throw Error("Destino inválido.");
        list.splice(index,1);list.splice(value,0,c);next=value;break;
      case "mute":list[index]={...c,muted:!c.muted};break;
      case "volume":list[index]={...c,volume:value,muted:false};break;
      default:throw Error("Acción inválida.");
    }
    check(list,d);
    past.push(snapshot());if(past.length>80) past.shift();
    future.length=0;clips=list;i=next;
  }
  // Source-time gaps survive reordering, undo/redo and project reload.
  let previous,gaps;
  function removed(){
    if(previous===clips) return gaps;
    previous=clips;gaps=[];
    let pos=0;
    for(const c of clips.slice().sort((a,b)=>a.a-b.a)){
      if(c.a>pos) gaps.push({a:pos,b:c.a});
      pos=Math.max(pos,c.b);
    }
    if(pos<d) gaps.push({a:pos,b:d});
    return gaps;
  }
  // A note is text about the clip, not an edit: it changes in place, so undo never drops it.
  function note(index,text){
    const c=clips[index];
    if(!c) throw Error("Elegí un clip válido.");
    text=String(text||"").slice(0,200);
    if(text) c.note=text; else delete c.note;
  }
  return {apply,note,get removed(){return removed()},get clips(){return clips},get index(){return i},past,future};
}
// voice: sound laid over the source timeline. cover: a clip that replaces the
// picture for a stretch (info: width, height and frame rate of the source).
function render(src,out,clips,d,audio,voice,cover,info,script){
  check(clips,d);
  const vo=voice&&voice.volume>0?voice:null,cv=cover&&info?cover:null;
  const even=n=>Math.ceil(n/2)*2,W=cv?even(info.w):0,H=cv?even(info.h):0;
  const args=["-nostdin","-hide_banner","-loglevel","error","-n"];
  const graphs=[],pairs=[],extra=[];let inputs=0;
  const norm="aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo";
  const mix=!!vo||!!cv;
  const sound=audio||!!vo||!!(cv&&cv.audio);
  const segs=[],covers=cv?track.items(cv):[];
  for(const c of clips){
    let at=c.a,any=false;
    for(const it of covers){
      let lo=Math.max(at,it.off),hi=Math.min(c.b,it.off+it.dur);
      if(hi-lo<40) continue;
      if(lo-at<40) lo=at;
      if(c.b-hi<40) hi=c.b;
      if(lo>at) segs.push({...c,a:at,b:lo});
      segs.push({...c,a:lo,b:hi,cover:true,item:it});
      at=hi;any=true;
    }
    if(!any) segs.push(c);
    else if(at<c.b) segs.push({...c,a:at});
  }
  segs.forEach(({a,b,volume,muted,cover:top},i)=>{
    args.push("-protocol_whitelist","file","-f",/\.webm$/i.test(src)?"matroska":"mov",
      "-threads","2","-ss",(a/1000).toFixed(3),"-t",((b-a)/1000).toFixed(3),"-i",src);
  });
  segs.forEach(({a,b,volume,muted,cover:top,item},i)=>{
    const len=((b-a)/1000).toFixed(3),sources=[];
    let ck=-1;
    if(top){
      ck=segs.length+inputs++;
      extra.push("-protocol_whitelist","file","-ss",((a-item.off+item.skip)/1000).toFixed(3),"-t",len,"-i",cv.file);
      graphs.push(`[${ck}:v:0]setpts=PTS-STARTPTS,scale=${W}:${H}:force_original_aspect_ratio=decrease,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=${info.fps}[v${i}]`);
    } else graphs.push(`[${i}:v:0]setpts=PTS-STARTPTS,pad=ceil(iw/2)*2:ceil(ih/2)*2${cv?",setsar=1,fps="+info.fps:""}[v${i}]`);
    if(sound){
      const over=vo?track.items(vo).map(it=>({it,lo:Math.max(a,it.off),hi:Math.min(b,it.off+it.dur)})).filter(o=>o.hi-o.lo>=20):[];
      const names=[];
      if(audio) names.push("m");
      if(top&&cv.audio) names.push("c");
      over.forEach((_,j)=>names.push("o"+j));
      const fit=mix?`,apad=whole_dur=${len},atrim=end=${len},asetpts=PTS-STARTPTS`:"";
      const label=name=>names.length===1?`a${i}`:`${name}_${i}`;
      if(names.includes("m")) graphs.push(`[${i}:a:0]asetpts=PTS-STARTPTS,volume=${muted?0:volume/100}${mix?","+norm:""}${fit}[${label("m")}]`);
      if(names.includes("c")) graphs.push(`[${ck}:a:0]asetpts=PTS-STARTPTS,${norm},volume=${cv.volume/100}${fit}[${label("c")}]`);
      over.forEach(({it,lo,hi},j)=>{
        const k=segs.length+inputs++;
        extra.push("-protocol_whitelist","file","-ss",((lo-it.off+it.skip)/1000).toFixed(3),"-t",((hi-lo)/1000).toFixed(3),"-i",vo.file);
        graphs.push(`[${k}:a:0]asetpts=PTS-STARTPTS,${norm},volume=${vo.volume/100}${lo>a?",adelay="+(lo-a)+":all=1":""}${fit}[${label("o"+j)}]`);
      });
      if(!names.length) graphs.push(`anullsrc=r=48000:cl=stereo:d=${len},asetpts=PTS-STARTPTS[a${i}]`);
      else if(names.length>1)
        graphs.push(names.map(n=>`[${n}_${i}]`).join("")+`amix=inputs=${names.length}:duration=longest:normalize=0:dropout_transition=0[a${i}]`);
    }
    pairs.push(`[v${i}]`+(sound?`[a${i}]`:""));
  });
  graphs.push(pairs.join("")+`concat=n=${segs.length}:v=1:a=${sound?1:0}[v]`+(sound?"[a]":""));
  const graph=graphs.join(";");
  // A long graph goes through a file: Windows caps a command line near 32 000 characters.
  args.push(...extra,...(script?["-/filter_complex",script]:["-filter_complex",graph]),"-map","[v]");
  if(sound) args.push("-map","[a]","-c:a","aac","-b:a","192k");
  args.push("-c:v","libx264","-preset","veryfast","-crf","18","-pix_fmt","yuv420p","-movflags","+faststart",out);
  return {program:"ffmpeg",args,timeout:3600,graph};
}
exports.make=make;
exports.render=render;

exports.create=({ui,get,text,clock,refresh,rate=()=>1,note:noteEditor=null})=>{
  const video=get("Video"),store=get("Store").SessionValue("montages",[]);
  const V=voice.create({get,refresh,rate});
  const C=cover.create({get,refresh,rate});
  const S=subs.create({get,refresh});
  // The video's own sound stays off only while a separated audio really replaces it.
  const sepMute=x=>!!(x&&x.voice&&x.voice.separated&&!voice.same(x));
  // The picture's own sound is off when the A1 speaker is off or a separated audio really replaces it.
  const origMute=x=>!!(x&&(x.aMute||sepMute(x)));
  // Keeps the picture's own sound in step with that: off while the separated audio plays, back on when it is untouched.
  function syncSep(x){
    if(!x||!x.valid()||!x.m) return;
    // An improved audio that replaced the original is gone: the original sound comes back.
    if(x.voice&&x.voice.swap) x.hadSwap=true;
    else if(x.hadSwap&&!x.voice){x.hadSwap=false;if(x.aMute){x.aMute=false;x.rev++;}}
    const st=video.State(x.v),want=origMute(x),cl=x.m.clips[x.m.index];
    if(want&&!st.muted){video.SetMuted(x.v,true);x.sepMuted=true;}
    else if(!want&&x.sepMuted&&st.muted){video.SetMuted(x.v,!!(cl&&cl.muted));x.sepMuted=false;}
    else if(!want&&x.sepMuted) x.sepMuted=false;
  }
  let e=null;
  const live=x=>!!x&&e===x&&x.valid();
  function stop(){
    if(e) V.halt(e);
    if(!e||!e.play) return;
    const x=e;x.play=false;
    video.Pause(x.v);video.SetVolume(x.v,x.volume);video.SetMuted(x.v,x.muted||origMute(x));
    refresh();
  }
  function reset(){
    if(e){
      if(e.timer)e.timer.cancel();if(e.vt)e.vt.cancel();if(e.saveTimer)e.saveTimer.cancel();
      flush(e);C.release(e);
    }
    stop();e=null;
  }
  // Every change saves itself a moment later, and again when the panel closes.
  function flush(x){
    if(x.rev===x.savedRev||x.noAuto) return;
    try{save(x,true);}
    catch(err){x.savedRev=x.rev;x.message=String(err.message||err);}
  }
  function autosave(x){
    if(x.rev===x.savedRev||x.noAuto||x.saveTimer||typeof task==="undefined") return;
    x.saveTimer=task.delay(1,()=>{
      x.saveTimer=null;
      if(!live(x)) return;
      flush(x);refresh();
    });
  }
  // The voice-over follows the video clock on its own, even when no clip is being skipped.
  function follow(x){
    if(x.vt||typeof task==="undefined") return;
    x.vt=task.delay(0.1,()=>{
      x.vt=null;
      if(!live(x)) return;
      V.sync(x);C.sync(x);
      if(video.State(x.v).playing) follow(x);
    });
  }
  // A Changed event may arrive after a short cut. Check the source clock
  // independently while playing, and suspend checks during native callbacks.
  function watch(x){
    if(x.timer||typeof task==="undefined")return;
    x.timer=task.delay(1/60,()=>{
      x.timer=null;
      if(live(x)) tick(x);
    });
  }
  function playAt(x,n){
    const c=x.m.clips[n];
    x.seeking=true;
    try{
      x.play=true;x.n=n;x.entered=false;x.origin=video.State(x.v).time;
      video.Pause(x.v);
      video.SetVolume(x.v,c.volume/100);video.SetMuted(x.v,c.muted||origMute(x));
      video.Seek(x.v,c.a/1000);
      const pos=Math.round(video.State(x.v).time*1000);
      x.entered=pos>=c.a-40&&pos<c.b;
      video.Play(x.v);
    }finally{x.seeking=false;}
    watch(x);refresh();
  }
  function tick(x){
    if(x.seeking||!live(x))return;
    const s=video.State(x.v);
    if(!s||s.status==="failed"){stop();return;}
    const t=Math.round(s.time*1000);
    if(x.play){
      const c=x.m.clips[x.n];
      if(t>=c.a-40&&t<c.b)x.entered=true;
      // Don't confuse a stale sample from before a backward seek with its end.
      if(!x.entered&&s.time===x.origin&&s.status!=="ended"){if(s.playing)watch(x);return;}
      if(t>=c.b||s.status==="ended"){
        if(x.n+1<x.m.clips.length)playAt(x,x.n+1);
        else {stop();video.Seek(x.v,Math.max(c.a,c.b-40)/1000);}
        return;
      }
      if(s.playing)watch(x);
      return;
    }
    if(!s.playing||s.status==="ended"||!x.m.removed.length)return;
    watch(x);
    const gap=x.m.removed.find(g=>t>=g.a&&t<g.b);
    if(!gap)return;
    x.seeking=true;
    try{
      video.Pause(x.v);
      if(gap.b===x.d){
        video.Seek(x.v,Math.max(0,gap.a-40)/1000);
      }else{
        video.Seek(x.v,gap.b/1000);
        video.Play(x.v);
      }
    }finally{x.seeking=false;}
  }
  function resume(){
    const x=e;
    if(!live(x))return;
    const ms=Math.round(video.State(x.v).time*1000);
    const gap=x.m.removed.find(g=>ms>=g.a&&ms<g.b);
    if(gap||ms>=x.d){
      const first=Math.min(...x.m.clips.map(c=>c.a));
      video.Seek(x.v,(gap&&gap.b<x.d?gap.b:first)/1000);
    }
    video.Play(x.v);watch(x);
  }
  // Typing in the note field writes straight into the selected clip.
  if(noteEditor) noteEditor.Changed.Connect(t=>{
    const x=e;
    if(!x||!x.noting||!x.noteClip||!x.m.clips.includes(x.noteClip)) return;
    const at=x.m.clips.indexOf(x.noteClip);
    if(String(t||"").slice(0,200)===(x.noteClip.note||"")) return;
    x.m.note(at,t);x.rev++;x.output=null;refresh();
  });
  video.Changed.Connect(v=>{
    if(e&&e.v===v){
      syncSep(e);
      tick(e);V.sync(e);C.sync(e);if(video.State(v).playing)follow(e);}
  });
  function save(x,quiet){
    const saved=store.Get(x.sid).find(p=>p.dir===x.dir&&p.file===x.file);
    if((saved&&saved.version)!==x.savedVersion) throw Error("El proyecto cambió en otra ventana. Volvé a abrirlo.");
    const others=store.Get(x.sid).filter(p=>p.dir!==x.dir||p.file!==x.file);
    if(others.length>=32) throw Error("Límite de proyectos de este chat.");
    const version=(x.savedVersion||0)+1;
    const vs=voice.serialize(x),cs=cover.serialize(x),ss=subs.serialize(x);
    store.Set(x.sid,[...others,{dir:x.dir,file:x.file,d:x.d,clips:x.m.clips,version,...(x.aMute?{aMute:true}:{}),...(vs?{voice:vs}:{}),...(cs?{cover:cs}:{}),...(ss?{subs:ss}:{})}]);
    x.savedVersion=version;x.savedRev=x.rev;
    if(!quiet) x.message="Proyecto guardado en este chat.";
  }
  // The speaker of each audio track (A1 the video's own sound, A2 the extra audio, V2 the sound of the video on top).
  function muteMarks(){
    const x=e;
    if(!x||!x.m) return null;
    return {a1:origMute(x),a2:!!(x.voice&&x.voice.muted),v2:!!(x.cover&&x.cover.muted),hasA2:!!x.voice,hasV2:!!(x.cover&&x.cover.hasAudio)};
  }
  function toggleMute(k){
    const x=e;
    if(!live(x)||x.busy) return;
    if(k==="a1"){
      if(sepMute(x)){x.message="Está silenciado porque el audio separado lo reemplaza. Usá «Juntar audio» para oírlo.";refresh();return;}
      stop();x.aMute=!x.aMute;x.rev++;x.message="";syncSep(x);
      video.SetMuted(x.v,!!(x.aMute||x.m.clips[x.m.index].muted));
    }else if(k==="a2"&&x.voice){stop();V.mute(x);x.message="";}
    else if(k==="v2"&&x.cover&&x.cover.hasAudio){stop();C.mute(x);x.message="";}
    else return;
    refresh();
  }
  const summary=t=>t?{file:t.file,pieces:track.items(t).map(i=>({start:i.off,duration:i.dur,from:i.skip})),volume:t.volume,muted:t.muted,...(t.swap?{replacesOriginal:true}:{})}:null;
  async function load(a,x){
    const swap=a.action==="add_audio",V2=swap?V:C,cur=swap?x.voice:x.cover;
    if(cur&&a.replace===true){
      if(x.busy) throw Error("Hay una tarea en curso; revisá con inspect.");
      V2.remove(x);
    }
    const at=Number.isSafeInteger(a.start)?a.start:0;
    await V2.add(x,at,{src:a.source,swap:swap&&a.replace_original!==false});
    if(swap&&x.voice){V.open(x).catch(()=>{});if(x.voice.swap&&!x.aMute){x.aMute=true;x.rev++;}}
    syncSep(x);
    refresh();
  }
  function command(a,p){
    const x=e;
    if(!live(x)||x.sid!==p.sessionId||x.dir!==p.directory) throw Error("Abrí Montaje en el chat de origen.");
    const m=x.m;
    if(a.action==="add_audio"||a.action==="add_video"||a.action==="remove_audio"||a.action==="remove_video"||a.action==="mute_track"){
      if(x.busy||a.file!==x.file||a.revision!==x.rev) throw Error("Revisá el montaje actual con inspect.");
      stop();x.confirm=false;
      const done=()=>({file:x.file,revision:x.rev,selected:m.index+1,clips:m.clips,audio:summary(x.voice),videoOnTop:summary(x.cover),originalMuted:origMute(x),message:x.message});
      if(a.action==="mute_track"){
        const k={original:"a1",audio:"a2",video:"v2"}[a.track],mk=muteMarks();
        if(!k) throw Error("track: original, audio o video.");
        if(k==="a2"&&!x.voice) throw Error("No hay audio extra.");
        if(k==="v2"&&!(x.cover&&x.cover.hasAudio)) throw Error("No hay video encima con sonido.");
        if(k==="a1"&&sepMute(x)) throw Error("El original está silenciado por el audio separado; usá remove_audio.");
        if(mk[k]!==(a.muted!==false)) toggleMute(k);
        return done();
      }
      if(a.action==="remove_audio"){if(!x.voice) throw Error("No hay audio extra.");V.remove(x);syncSep(x);refresh();return done();}
      if(a.action==="remove_video"){if(!x.cover) throw Error("No hay video encima.");C.remove(x);refresh();return done();}
      if(typeof a.source!=="string") throw Error("Falta source: ruta del archivo dentro del proyecto.");
      return load(a,x).then(done);
    }
    if(a.action!=="inspect"){
      if(x.busy||a.file!==x.file||a.revision!==x.rev) throw Error("Revisá el montaje actual con inspect.");
      stop();x.confirm=false;
      if(a.action==="save") save(x);
      else {
        const idx=a.clip===undefined?m.index:a.clip-1;
        m.apply(a.action,idx,a.action==="move"?a.value-1:a.value);
        x.rev++;
        if(a.action!=="select"){x.message="";x.output=null;}
        video.Pause(x.v);
        video.Seek(x.v,m.clips[m.index].a/1000);
      }
      refresh();
    }
    return {file:x.file,revision:x.rev,selected:m.index+1,clips:m.clips,busy:!!x.busy,audio:summary(x.voice),videoOnTop:summary(x.cover),originalMuted:origMute(x),message:x.message||""};
  }
  async function exportCopy(x){
    const ws=get("Workspace"),proc=get("Process");
    const src=x.dir+"/"+x.file,out=x.file.replace(/\.[^.]+$/,"-montaje-"+get("System").Now()+".mp4");
    stop();video.Pause(x.v);
    x.busy=true;x.message="Exportando montaje…";x.output=null;refresh();
    try{
      const input=await ws.StatAsync(x.file);
      if(!live(x)) return;
      if(!input.exists||input.isDir||!input.size) throw Error("No se encontró el video.");
      const probe=await proc.RunAsync({program:"ffprobe",timeout:30,args:["-v","error","-protocol_whitelist","file","-f",/\.webm$/i.test(src)?"matroska":"mov","-select_streams","a:0","-show_entries","stream=index","-of","csv=p=0",src]});
      if(!live(x)) return;
      if(!probe.ok||probe.stderr) throw Error("No se pudo leer el audio con FFprobe.");
      const existing=await ws.StatAsync(out);
      if(!live(x)) return;
      if(existing.exists) throw Error("La copia ya existe.");
      const vs=voice.forExport(x),cs=cover.forExport(x);
      let vinfo=null;
      if(cs){
        if(!(await ws.StatAsync(x.cover.file)).size) throw Error("No se encontró el video agregado.");
        const pr=await proc.RunAsync({program:"ffprobe",timeout:30,args:["-v","error","-protocol_whitelist","file","-f",/\.webm$/i.test(src)?"matroska":"mov","-select_streams","v:0","-show_entries","stream=width,height,r_frame_rate","-of","json",src]});
        if(!live(x)) return;
        const st=pr.ok&&!pr.stderr&&JSON.parse(pr.stdout).streams[0];
        if(!st||!st.width||!st.height||!/^\d+\/\d+$/.test(st.r_frame_rate)||st.r_frame_rate.endsWith("/0")) throw Error("No se pudo leer el tamaño del video.");
        vinfo={w:st.width,h:st.height,fps:st.r_frame_rate};
      }
      if(vs&&!(await ws.StatAsync(x.voice.file)).size) throw Error("No se encontró el audio agregado.");
      if(!live(x)) return;
      const has=!!probe.stdout.trim();
      const clips=x.aMute||(x.voice&&x.voice.separated)?x.m.clips.map(c=>({...c,muted:true})):x.m.clips;
      let job=render(src,x.dir+"/"+out,clips,x.d,has,vs,cs,vinfo),script=null;
      if(x.m.clips.length>12){
        script=".rune-review/"+x.sid+"/export-"+get("System").Now()+".filtergraph";
        const made=await ws.CreateDirAsync(".rune-review/"+x.sid,{recursive:true});
        if(!live(x)) return;
        const wrote=await ws.WriteFileAsync(script,job.graph);
        if(!live(x)) return;
        if(!wrote||wrote.ok===false) throw Error("No se pudo preparar la exportación.");
        job=render(src,x.dir+"/"+out,clips,x.d,has,vs,cs,vinfo,x.dir+"/"+script);
      }
      const r=await proc.RunAsync(job);
      if(script) ws.DeleteFileAsync(script).catch(()=>{});
      if(!live(x)) return;
      if(!r.ok||r.stderr||!(await ws.StatAsync(out)).size) throw Error("Falló la exportación. Revisá FFmpeg y el espacio libre.");
      x.output=out;x.message="Guardado · "+out.split("/").pop();
    }catch(err){x.message=String(err.message||err);}
    finally{x.busy=false;if(live(x)) refresh();}
  }
  function draw(ctx){
    const {w,v,state,sid,file,dir,valid}=ctx,d=Math.round(state.duration*1000);
    if(!Number.isSafeInteger(d)||d<80) return [];
    if(!e){
      const saved=store.Get(sid).find(p=>p.dir===dir&&p.file===file);
      if(saved&&saved.d!==d){
        e={v,sid,file,dir,valid,d,rev:get("System").Now(),noAuto:true,m:make(d),message:"El original cambió. Usá otro nombre para guardar sin reemplazar el proyecto."};
      } else e={v,sid,file,dir,valid,d,rev:get("System").Now(),savedVersion:saved&&saved.version,m:make(d,saved&&saved.clips),voice:saved?voice.restore(saved.voice,sid,d):null,cover:saved?cover.restore(saved.cover,sid,d):null,subs:saved?subs.restore(saved.subs,sid):null,aMute:!!(saved&&saved.aMute===true),message:saved?"Proyecto recuperado.":""};
    }
    if(e.savedRev===undefined) e.savedRev=e.rev;
    // Which tracks the next cut touches (the icon beside each track switches it): the original at first.
    if(!e.targets) e.targets={v1:true,a1:true,v2:false,a2:false};
    const x=e,m=x.m,i=m.index,c=m.clips[i],n=m.clips.length;
    autosave(x);syncSep(x);
    if(state.playing&&m.removed.length)watch(x);
    if(state.playing&&(x.voice||x.cover))follow(x);
    V.open(x);C.open(x);S.open(x);
    if(x.noting&&noteEditor&&x.noteClip!==c){x.noteClip=c;noteEditor.SetText(c.note||"");}
    const run=fn=>{if(!live(x)||x.busy) return;try{fn();}catch(err){x.message=err.message;refresh();}};
    const act=(action,value,index=i)=>command({action,clip:index+1,value,file,revision:x.rev},{sessionId:sid,directory:dir});
    const btn=(key,label,fn,disabled=false,opts={})=>control(ui,{key,dia:26,...opts,...icon(key==="mute"&&c.muted?"unmute":key==="voice-mute"&&x.voice&&x.voice.muted?"voice-unmute":key==="cover-mute"&&x.cover&&x.cover.muted?"cover-unmute":key==="play-edit"&&x.play?"stop":key==="more-tools"&&x.more?"collapse":key),size:"small",disabled:x.busy||disabled,onPress:()=>{if(!disabled)run(fn);}});
    const pieces=tr=>{const l=track.items(tr);return l.length+(l.length===1?" fragmento":" fragmentos")+" · empieza "+clock(track.span(l).off/1000);};
    const row=children=>ui.row({w,gap:5,wrap:true,align:"center"},children);
    const big={dia:26},arrow={inline:true},PITCH=104,sep=origMute(x);
    const count=Math.max(1,Math.floor((w-130)/PITCH)),first=Math.min(Math.max(0,i-Math.floor(count/2)),Math.max(0,n-count));
    const tiles=m.clips.slice(first,first+count).map((clip,k)=>{
      const j=first+k;
      return ui.box({key:"clip-"+j,w:PITCH-6,h:24,radius:12,center:true,fill:ui.hex("#00000000"),borderWidth:j===i?1:0,border:j===i?ui.hex("#ffdb54"):ui.hex("#00000000"),hover:"surface-2",
        onPress:()=>run(()=>act("select",null,j)),
        onDrag:ev=>run(()=>{
          if(ev.phase==="down") x.drag={j,dx:0};
          const a=x.drag;
          if(!a||a.j!==j) return;
          if(ev.phase==="move"&&Number.isFinite(ev.dx)) a.dx=ev.dx;
          if(ev.phase==="up"){
            x.drag=null;
            const dest=Math.min(n-1,Math.max(0,j+Math.round(a.dx/PITCH)));
            if(dest!==j) act("move",dest+1,j);
          }
        })},[text("Clip "+(j+1)+" · "+((clip.b-clip.a)/1000).toFixed(2)+" s"+(clip.muted||sep?" · M":"")+(clip.note?" · N":""),11,j===i?"text-strong":"text-base")]);
    });
    // The cut touches only the tracks whose ring is on: the original (V1 and A1 share one clip),
    // the video on top (V2) and the extra audio (A2), each wherever the playhead sits in a piece.
    function cut(){
      const ms=Math.round(video.State(v).time*1000),T=x.targets;
      if(!T.v1&&!T.a1&&!T.v2&&!T.a2) throw Error("Seleccioná al menos una pista (tocá su ícono).");
      let done=0,why="";
      if(T.v1||T.a1){
        const at=m.clips.findIndex(t=>ms>=t.a&&ms<t.b);
        if(at<0) why="Mové el cabezal a un fragmento que siga en el video.";
        else{
          const t=m.clips[at];
          if(ms-t.a<80||t.b-ms<80) why="Alejá el cabezal al menos 80 ms del borde.";
          else{act("split",ms,at);done++;}
        }
      }
      if(T.v2&&x.cover&&C.split(x,ms)) done++;
      if(T.a2&&x.voice&&V.split(x,ms)) done++;
      if(!done) throw Error(why||"No hay nada para cortar en ese punto de las pistas marcadas.");
    }
    // A piece of the video on top or of the extra audio can be selected, moved and dropped on its own.
    const sel=()=>{
      const s=x.sel,tr=s&&(s.t==="cover"?x.cover:x.voice);
      return tr&&track.items(tr)[s.k]?s:null;
    };
    function dropSel(){
      const s=sel();
      if(!s) return false;
      (s.t==="cover"?C:V).removePiece(x,s.k);
      x.sel=null;
      return true;
    }
    function toggleNote(){
      if(!noteEditor) return;
      x.noting=!x.noting;x.noteClip=null;
      if(x.noting){x.noteClip=c;noteEditor.SetText(c.note||"");noteEditor.Focus();}
      else{noteEditor.Blur();back();}
      refresh();
    }
    x.shortcut=k=>run(()=>{
      switch(k){
        case "c":case "r":cut();break;
        case "delete":case "d":if(!dropSel()&&n>1)act("delete");break;
        case "z":if(m.past.length)act("undo");break;
        case "y":if(m.future.length)act("redo");break;
        case "s":act("mute");break;
        case "g":act("save");break;
        case "n":toggleNote();break;
        case "a":if(!x.voice) V.add(x,Math.round(video.State(v).time*1000));break;
        case "o":if(!x.cover) C.add(x,Math.round(video.State(v).time*1000));break;
        case "t":if(!x.subs) S.add(x);break;
        case "e":return exportCopy(x);
        case "p":{
          if(x.play) return stop();
          const s=video.State(v);x.volume=s.volume;x.muted=s.muted;playAt(x,0);break;
        }
      }
    });
    // The note lives beside the transport controls, in a fixed slot: showing,
    // editing or clearing it never changes the height of anything else.
    x.noteUi=wd=>x.noting&&noteEditor
      ?ui.field({key:"note",editor:noteEditor,placeholder:"Nota del clip "+(i+1),size:"small",w:wd,
        onSubmit:()=>{x.noting=false;noteEditor.Blur();back();refresh();}})
      :c.note?ui.box({key:"note-text",w:wd,h:20,help:c.note},[text("Clip "+(i+1)+" · "+c.note,11,"text-weak")]):null;
    return [
      ...(n>1?[ui.row({w,gap:5,align:"center"},[ui.box({key:"strip-l",grow:1,h:1}),
        btn('first','Primer clip',()=>act('select',null,0),i<=0,arrow),btn('prev','Clip anterior',()=>act('select',null,i-1),i<=0,arrow),
        ...tiles,
        btn('next','Clip siguiente',()=>act('select',null,i+1),i>=n-1,arrow),btn('last','Último clip',()=>act('select',null,n-1),i>=n-1,arrow),
        ui.box({key:"strip-r",grow:1,h:1})])]:[]),
      // The dock: cut and delete | undo, note, audio, video on top ... export (inverted) and more.
      ui.box({key:"dock",w,h:40,radius:20,fill:"surface-1",border:"border-weak",borderWidth:1,center:true},[
        ui.row({w:Math.max(100,w-16),gap:6,align:"center"},[
          btn("split","Recortar",cut,n>=max,big),
          ...(n>1||sel()?[btn("delete","Eliminar",()=>{if(!dropSel()) act("delete");},false,big)]:[]),
          ui.box({key:"dock-sep",w:1,h:14,fill:"border-weak"}),
          btn("undo","Deshacer",()=>act("undo"),!m.past.length,big),
          btn("redo","Rehacer",()=>act("redo"),!m.future.length,big),
          ...(noteEditor?[btn("note","Nota",toggleNote,false,big)]:[]),
          ...(x.voice?[]:[btn("voice-add","Audio",()=>V.add(x,Math.round(video.State(v).time*1000)),false,big)]),
          ...(x.cover?[]:[btn("cover-add","Video encima",()=>C.add(x,Math.round(video.State(v).time*1000)),false,big)]),
          ...(!x.voice?[btn("audio-split","Separar audio",()=>V.separate(x),false,big)]:(x.voice.separated||x.voice.swap)?[btn("audio-join",x.voice.swap?"Volver al audio original":"Juntar audio",()=>{V.remove(x);x.aMute=false;video.SetMuted(x.v,false);syncSep(x);},false,big)]:[]),
          ui.box({key:"dock-gap",grow:1,h:1}),
          ...(x.output?[btn("folder","Ver carpeta",()=>get("System").Reveal(dir+"/"+x.output),false,big)]:[]),
          btn("export","Exportar",()=>exportCopy(x),false,{dia:26,solid:true}),
          btn("more-tools",x.more?"Menos":"Más",()=>{x.more=!x.more;refresh();},false,big)])]),
      ...(x.more?[
        text("Clic en la pista · Espacio · Pausa     C · Cortar     D · Eliminar     V · Velocidad",11,"text-weak"),
        text("Z/Y · Deshacer/rehacer     M · Marcar     S · Silencio     P · Montaje",11,"text-weak"),
        text("G · Guardar     E · Exportar     A · Audio     O · Video encima     T · Subtítulos     1 / 5 / 2 · Velocidad",11,"text-weak"),
        ...(x.cover?[row([
          btn("cover-here","Video aquí",()=>C.here(x,Math.round(video.State(v).time*1000))),
          ...(x.cover.hasAudio?[btn("cover-mute","Silenciar video de arriba",()=>C.mute(x)),
            btn("cover-less","−",()=>C.volume(x,x.cover.volume-10),!x.cover.volume),
            text("Sonido "+x.cover.volume+"%",12),
            btn("cover-more","+",()=>C.volume(x,x.cover.volume+10),x.cover.volume===100)]:[text("Sin sonido",11,"text-weak")]),
          btn("cover-remove","Quitar video de arriba",()=>C.remove(x)),
          text(pieces(x.cover),11)])]:[]),
        ...(x.subs?[]:[row([btn("subs-add","Subtítulos",()=>S.add(x)),text("Cargar la transcripción (.json, .srt o .vtt)",11)])]),
        ...(x.subs?[row([
          btn(x.subs.visible?"subs-hide":"subs-show",x.subs.visible?"Ocultar subtítulos":"Mostrar subtítulos",()=>S.toggle(x)),
          btn("subs-remove","Quitar subtítulos",()=>S.remove(x)),
          text(x.subs.cues?(x.subs.name+" · "+x.subs.cues.length+" frases"):"Leyendo subtítulos…",11)])]:[]),
        ...(x.voice?[row([
          btn("voice-here","Audio aquí",()=>V.here(x,Math.round(video.State(v).time*1000))),
          btn("voice-mute","Silenciar audio",()=>V.mute(x)),
          btn("voice-less","−",()=>V.volume(x,x.voice.volume-10),!x.voice.volume),
          text("Audio "+x.voice.volume+"%",12),
          btn("voice-more","+",()=>V.volume(x,x.voice.volume+10),x.voice.volume===100),
          btn("voice-remove","Quitar audio",()=>V.remove(x)),
          text(pieces(x.voice),11)])]:[]),
        row([btn("left","←",()=>act("move",i),!i),btn("right","→",()=>act("move",i+2),i===n-1),
          btn("mute",c.muted?"Activar audio":"Silenciar",()=>act("mute")),
          btn("less","−",()=>act("volume",Math.max(0,c.volume-10)),!c.volume),
          text(c.volume+"%",12),btn("more","+",()=>act("volume",Math.min(100,c.volume+10)),c.volume===100)]),
        row([btn("play-edit",x.play?"Detener":"Ver montaje",()=>{
          if(x.play) return stop();
          const s=video.State(v);x.volume=s.volume;x.muted=s.muted;playAt(x,0);
        }),btn("save-edit","Guardar proyecto",()=>act("save")),
          text("Total · "+clock(m.clips.reduce((s,t)=>s+t.b-t.a,0)/1000),11)])
      ]:[]),
      ...(x.message?[text(x.message,11,"text-weak")]:[])
    ];
  }
  function pick(ms){
    if(!live(e)||e.busy) return;
    const j=e.m.clips.findIndex(c=>ms>=c.a&&ms<c.b);
    if(j>=0&&j!==e.m.index){e.m.apply("select",j);e.rev++;refresh();}
  }
  // Rings, selection and dragging of pieces, driven from the timeline.
  const keys=["v1","a1","v2","a2"];
  function toggleTarget(k){if(live(e)&&keys.includes(k)&&e.targets){e.targets[k]=!e.targets[k];refresh();}}
  function pickPiece(t,k){
    if(!live(e)||e.busy) return;
    const tr=t==="cover"?e.cover:e.voice;
    if(!tr||!track.items(tr)[k]) return;
    (t==="cover"?C:V).select(e,k);e.sel={t,k};refresh();
  }
  function clearPiece(){if(e&&e.sel){e.sel=null;refresh();}}
  function movePiece(t,k,off){
    if(!live(e)||e.busy) return false;
    const tr=t==="cover"?e.cover:e.voice;
    if(!tr||!(t==="cover"?C:V).put(e,k,off)) return false;
    e.sel={t,k:tr.sel};refresh();
    return true;
  }
  return {draw,reset,command,stop,resume,pick,toggleTarget,muteMarks,toggleMute,pickPiece,clearPiece,movePiece,
    targets:()=>e&&e.targets||null,
    sel:()=>{const s=e&&e.sel,tr=s&&(s.t==="cover"?e.cover:e.voice);return tr&&track.items(tr)[s.k]?s:null;},shortcut:k=>{if(e&&e.shortcut)e.shortcut(k);},model:()=>e&&e.m,voice:()=>e&&e.voice&&e.voice.env?e.voice:null,
    cover:()=>e&&e.cover||null,
    covering:ms=>e?C.visible(e,ms):null,
    // What the fast page needs to play the extra audio itself: file name, pieces in seconds, volume.
    audioSpec:()=>{
      const vo=e&&e.voice;
      if(!vo||!/\/voz-\d+\.m4a$/.test(vo.file)||voice.same(e)) return null;
      return {file:vo.file.split("/").pop(),pieces:track.items(vo).map(i=>[i.off/1000,i.dur/1000,i.skip/1000]),volume:vo.volume/100,muted:!!vo.muted};
    },
    addSubs:()=>{if(live(e)&&!e.subs&&!e.busy) S.add(e);},
    subs:()=>e&&e.subs&&e.subs.cues?e.subs:null,
    caption:ms=>e?S.caption(e,ms):null,
    note:wd=>e&&e.noteUi?e.noteUi(wd):null,
    status:()=>!e||!e.m?"":e.noAuto?"Sin autoguardado":e.rev===e.savedRev?"Guardado":"Guardando…",
    noteRows:()=>e&&e.m&&(e.noting||e.m.clips[e.m.index].note)?1:0};
};