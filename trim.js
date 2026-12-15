// Milliseconds are shared by the labels and the export, never rounded to keyframes.
function plan(dir,file,start,end,duration,stamp,remove=false){
  if(![start,end,duration,stamp].every(Number.isSafeInteger) ||
     start<0 || end<=start || end>duration || stamp<=0 ||
     (remove && start===0 && end===duration)) throw Error("Revisá los puntos A y B.");
  const output=file.replace(/\.[^.]+$/,(remove?"-corte-":"-clip-")+stamp+".mp4");
  const format=/\.webm$/i.test(file)?"matroska":"mov";
  const sec=ms=>(ms/1000).toFixed(3);
  const pad="pad=ceil(iw/2)*2:ceil(ih/2)*2";
  const args=["-nostdin","-hide_banner","-loglevel","error","-n",
    "-protocol_whitelist","file","-f",format];
  const map=["-map","0:v:0","-map","0:a:0?"];
  if(remove && start>0 && end<duration){
    // Independent filter graphs also allow inputs without an audio stream.
    const join=audio=>{
      const p=audio?"a":"", prefix=audio?"aud":"vid";
      return p+"split=2["+prefix+"1]["+prefix+"2];"+
        "["+prefix+"1]"+p+"trim=end="+sec(start)+","+p+"setpts=PTS-STARTPTS[before];"+
        "["+prefix+"2]"+p+"trim=start="+sec(end)+","+p+"setpts=PTS-STARTPTS[after];"+
        "[before][after]concat=n=2:"+(audio?"v=0:a=1":"v=1:a=0");
    };
    args.push("-i",dir+"/"+file,...map,"-vf",join(false)+","+pad,"-af",join(true));
  } else {
    const from=remove?(start===0?end:0):start;
    const to=remove?(start===0?duration:start):end;
    args.push("-ss",sec(from),"-i",dir+"/"+file,"-t",sec(to-from),...map,"-vf",pad);
  }
  args.push("-c:v","libx264","-preset","veryfast","-crf","18","-pix_fmt","yuv420p",
    "-c:a","aac","-b:a","192k","-movflags","+faststart",dir+"/"+output);
  return {output,spec:{program:"ffmpeg",timeout:3600,args}};
}
exports.plan=plan;
exports.create=({get,ui,text,clock,refresh})=>{
  const video=get("Video");
  let edit=null;
  function reset(){edit=null;}
  function stop(){
    if(!edit || !edit.preview) return;
    edit.preview=false;
    video.Pause(edit.v);
    refresh();
  }
  video.Changed.Connect(v=>{
    const e=edit;
    if(!e || v!==e.v || !e.preview) return;
    const s=video.State(v);
    const ms=Math.round(s.time*1000);
    if(!e.valid() || s.status==="failed" || s.status==="ended" || ms>=e.limit){stop();return;}
    if(e.remove && !e.jumped && ms>=e.start){
      e.jumped=true;
      if(e.end>=e.duration){stop();return;}
      video.Seek(v,e.end/1000);
    }
  });
  function draw({v,file,dir,state,valid,ready,w}){
    const duration=Math.round(state.duration*1000);
    const usable=ready(state) && Number.isSafeInteger(duration) && duration>0;
    const e=edit;
    const live=()=>valid() && e===edit;
    function button(key,label,fn,disabled=false,variant="neutral"){
      return ui.button({key,text:label,size:"small",variant,disabled,
        onPress:()=>{if(live() && !disabled && !(e && e.busy)) return fn();}});
    }
    if(!e) return [button("trim","Recortar",()=>{
      video.Pause(v);
      edit={v,valid,start:0,end:duration,duration,remove:true};
      refresh();
    },!usable)];
    const changed=e.start!==0 || e.end!==duration;
    const selected=changed && (!e.remove || (e.hasStart && e.hasEnd));
    function set(which){
      const s=video.State(v);
      if(!ready(s)) return;
      const ms=Math.min(duration,Math.round(s.time*1000));
      stop();
      video.Pause(v);
      if(which==="start"?ms>=e.end:ms<=e.start){
        e.message="El fin debe ser posterior al inicio.";
      } else {
        e[which]=ms;
        e[which==='start'?'hasStart':'hasEnd']=true;
        e.message="";
        e.output=null;
      }
      refresh();
    }
    function preview(){
      if(e.preview){stop();return;}
      video.Pause(v);
      e.jumped=e.start===0;
      e.limit=e.remove?Math.min(duration,e.end+2500):e.end;
      const from=e.remove?(e.start===0?e.end:Math.max(0,e.start-2500)):e.start;
      video.Seek(v,from/1000);
      e.preview=true;
      video.Play(v);
      refresh();
    }
    async function save(){
      if(e.busy || !selected || !usable) return;
      stop();
      video.Pause(v);
      e.busy=true;
      e.message="Exportando…";
      e.output=null;
      refresh();
      try{
        const {output,spec}=plan(dir,file,e.start,e.end,duration,get("System").Now(),e.remove);
        const workspace=get("Workspace");
        const src=await workspace.StatAsync(file);
        if(!live()) return;
        if(!src.exists || src.isDir || !src.size) throw Error("No se encontró el original.");
        const existing=await workspace.StatAsync(output);
        if(!live()) return;
        if(existing.exists) throw Error("La copia ya existe. Volvé a intentar.");
        const result=await get("Process").RunAsync(spec);
        if(!live()) return;
        if(!result.ok || (result.stderr||"").trim()) throw Error(result.timedOut?"Exportación agotada.":result.error?
          "No se pudo iniciar FFmpeg. Revisá el PATH.":"FFmpeg no pudo recortar el video.");
        const out=await workspace.StatAsync(output);
        if(!live()) return;
        if(!out.exists || !out.size) throw Error("No se pudo comprobar la copia.");
        e.output=output;
        e.message="Guardado · "+output.split("/").pop();
      } catch(err){e.message=String(err.message||err);}
      finally{e.busy=false;if(edit===e) refresh();}
    }
    const row=children=>ui.row({gap:6,align:"center",wrap:true,w},children);
    function toggle(remove){
      stop();
      e.remove=remove;
      e.output=null;
      e.message="";
      refresh();
    }
    const point=(key,label)=>ui.col({gap:4},[
      button("set-"+key,label,()=>set(key),e.busy || !usable),
      text(clock(e[key]/1000),11,"text-strong")
    ]);
    return [
      row([button("remove","Quitar A–B",()=>toggle(true),e.busy,e.remove?"contrast":"neutral"),
        button("keep","Conservar A–B",()=>toggle(false),e.busy,e.remove?"neutral":"contrast")]),
      row([point("start","Fijar A"),point("end","Fijar B"),
        text(e.remove && !selected?"Fijá A y B":"Resultado · "+clock((e.remove?duration-e.end+e.start:e.end-e.start)/1000),11,"text-weak")]),
      row([button("preview",e.preview?"Detener":"Vista previa",preview,e.busy || !usable || !selected),
        button("save","Guardar copia",save,e.busy || !usable || !selected,"primary"),
        button("cancel","Volver",()=>{stop();reset();refresh();},e.busy,"ghost"),
        ...(e.output?[button("reveal","Ver carpeta",()=>get("System").Reveal(dir+"/"+e.output))]:[])]),
      text(e.message || (e.remove?(!selected?"Marcá A y B o arrastrá los dos extremos.":"Se elimina la zona roja. El original se conserva."):"Solo se guarda la zona verde."),11,"text-weak")
    ];
  }
  function move(key,value){
    const e=edit;
    if(!e || e.busy || !Number.isFinite(value)) return;
    e[key]=key==="start"?Math.max(0,Math.min(e.end-1,value)):Math.min(e.duration,Math.max(e.start+1,value));
    e[key==="start"?"hasStart":"hasEnd"]=true;
    e.message="";e.output=null;refresh();
  }
  return {draw,reset,stop,move,selection:()=>edit,editing:()=>!!edit};
};