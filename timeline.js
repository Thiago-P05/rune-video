const {props:icon,control,back}=require("./buttons");
const track=require("./track");
const G=50; // left gutter: the icon of each track and, beside it, the speaker of the audio tracks
const {peak}=require("./voice");
// One bounded page per zoom level; no full-resolution decode of a long recording.
const levels=[6000,30000,120000];
const clamp=(n,min,max)=>Math.min(max,Math.max(min,n));
function page(time,duration,zoom){
  const span=Math.min(levels[zoom],duration);
  const from=Math.floor(clamp(time,0,duration-1)/span)*span;
  return {from,span:Math.min(span,duration-from)};
}
exports.page=page;
function spec(file,from,span,out,audio){
  const input=["-nostdin","-hide_banner","-loglevel","error","-n","-protocol_whitelist","file",
    "-f",/\.webm$/i.test(file)?"matroska":"mov","-threads","3","-ss",(from/1000).toFixed(3),
    "-t",(span/1000).toFixed(3),"-i",file];
  const filter=audio?["-filter_complex",
    "[0:a:0]aformat=channel_layouts=mono,aresample=12000,showwavespic=s=1500x90:colors=0xff83c5:scale=sqrt:filter=peak,format=rgba[wave]",
    "-map","[wave]"]:["-map","0:v:0","-vf",
    "fps=10000/"+span+":start_time=0:round=up,scale=150:96:force_original_aspect_ratio=increase,crop=150:96,setsar=1,tile=10x1:padding=1:color=black"];
  return {program:"ffmpeg",timeout:90,args:[...input,...filter,"-frames:v","1","-threads","1","-update","1",out]};
}
exports.spec=spec;
function intact(bytes,audio){
  if(!bytes||bytes.length<16)return false;
  const start=audio?[137,80,78,71,13,10,26,10]:[255,216];
  const end=audio?[73,69,78,68,174,66,96,130]:[255,217];
  return start.every((v,i)=>bytes[i]===v)&&end.every((v,i)=>bytes[bytes.length-end.length+i]===v);
}
exports.create=({get,ui,text,refresh,clock})=>{
  const video=get("Video"),images=get("Images");
  // vf is the left edge of the view in ms. It moves freely; pages of images are
  // cached by position, so panning shows whatever is ready and fills the rest in.
  let gridImg=null,gridW=0;
  // Empty track: near-black with a faint grid of dim grey dots, one image shared by every track.
  function dots(width){
    if(gridImg!=null&&gridW===width) return gridImg;
    if(gridImg!=null) images.Release(gridImg);
    const h=30,px=new Uint8Array(width*h*4);
    for(let i=0;i<width*h;i++){px[i*4]=10;px[i*4+1]=10;px[i*4+2]=11;px[i*4+3]=255;}
    for(let y=4;y<h;y+=8) for(let x=4;x<width;x+=8){const o=(y*width+x)*4;px[o]=56;px[o+1]=57;px[o+2]=63;}
    gridImg=images.FromRgba(px,width,h);gridW=width;
    return gridImg;
  }
  let block=null,hit=null,zoom=1,drag=null,pan=null,sb=null,wheelAt=0,vf=0,panAt=-1e9,timer=false;
  const pages=new Map();
  const grid=[[1000,2000],[5000,10000],[10000,30000]]; // tick and label step per zoom
  function abort(p){
    p.tok++;p.loading=false;
    for(const l of p.lanes){
      if(l.job && l.job.Running()) l.job.Kill();
      l.job=null;
    }
  }
  function drop(p){
    abort(p);
    for(const l of p.lanes) if(l.image!=null) images.Release(l.image);
    pages.delete(p.key);
  }
  function reset(){
    for(const p of [...pages.values()]) drop(p);
    if(hit!=null) images.Release(hit);
    if(gridImg!=null) images.Release(gridImg);
    gridImg=null;gridW=0;
    hit=null;zoom=1;drag=null;block=null;pan=null;sb=null;vf=0;
  }
  function pageAt(from,span){
    const key=from+"-"+span;
    let p=pages.get(key);
    if(!p){p={key,from,span,lanes:[{},{}],loading:false,tok:0};pages.set(key,p);}
    return p;
  }
  async function load(ctx,p){
    const tok=p.tok;
    const live=()=>pages.get(p.key)===p && p.tok===tok && ctx.valid();
    const ws=get("Workspace");
    const root=".rune-review/"+ctx.sid+"/timeline";
    try {
      const stat=await ws.StatAsync(ctx.file);
      if(!live()) return;
      if(!stat.exists || stat.isDir || !stat.size) throw Error("Archivo no disponible");
      const created=await ws.CreateDirAsync(root,{recursive:true});
      if(!live()) return;
      if(!created.ok && !(await ws.StatAsync(root)).isDir) throw Error("No se pudo crear la caché");
      if(!live()) return;
      let hash=0;
      for(let i=0;i<ctx.file.length;i++) hash=(hash*31+ctx.file.charCodeAt(i))>>>0;
      const name=root+"/v1-"+[hash,stat.size,stat.modified,p.from,p.span].join("-");
      async function laneLoad(lane,audio){
        try{
          const rel=name+(audio?"-audio.png":"-video.jpg");
          const cached=await ws.StatAsync(rel);
          if(!live()) return;
          let data=cached.exists?await ws.ReadBytesAsync(rel):null;
          if(!live()) return;
          if(!intact(data,audio)){
            const tmp=rel+"-"+get("System").Now()+"-"+Math.floor(Math.random()*1e8)+(audio?".png":".jpg");
            lane.job=get("Process").Spawn(spec(ctx.dir+"/"+ctx.file,p.from,p.span,ctx.dir+"/"+tmp,audio));
            const result=await lane.job.WaitAsync();
            lane.job=null;
            if(!live()) return;
            if(result.code!==0 || result.error || result.timedOut || result.killed) throw Error("FFmpeg");
            data=await ws.ReadBytesAsync(tmp);
            if(!live())return;
            if(!intact(data,audio))throw Error("Imagen incompleta");
            await ws.RenameFileAsync(tmp,rel,{overwrite:true});
          }
          if(!live()) return;
          lane.image=data && images.FromEncoded(data);
          if(lane.image==null) throw Error("Sin imagen");
        }catch(_){if(live()) lane.error=audio?"Audio no disponible":"Miniaturas no disponibles";}
        finally{if(live()){lane.done=true;refresh();}}
      }
      await Promise.all([laneLoad(p.lanes[0],false),laneLoad(p.lanes[1],true)]);
    }catch(err){
      if(live()) for(const lane of p.lanes){lane.error=String(err.message||err);lane.done=true;}
    }finally{
      if(live()){p.loading=false;refresh();}
    }
  }
  let toggleFn=null;
  function draw(ctx,trim){
    const {w,state,v,valid,sid}=ctx;
    const total=Math.round(state.duration*1000);
    if(!Number.isSafeInteger(total) || total<=0 || !/^ses_[\w-]+$/.test(sid||"")) return [];
    const time=clamp(Math.round(state.time*1000)||0,0,total);
    const vs=Math.min(levels[zoom],total),maxFrom=Math.max(0,total-vs);
    if(pan!=null) vf=clamp(Math.round(pan),0,maxFrom);
    else if(!drag && (time<vf || time>=vf+vs)) vf=Math.min(Math.floor(clamp(time,0,total-1)/vs)*vs,maxFrom);
    else vf=clamp(vf,0,maxFrom);
    const from=vf,span=vs;
    const first=Math.floor(from/vs),last=Math.max(first,Math.ceil((from+vs)/vs)-1),wanted=[];
    for(let k=first;k<=last;k++){
      const f=k*vs;
      if(f>=total) break;
      wanted.push(pageAt(f,Math.min(vs,total-f)));
    }
    const now=get("System").Now();
    for(const p of pages.values()) if(!wanted.includes(p) && p.loading) abort(p);
    if(valid()){
      let active=0;
      for(const p of pages.values()) if(p.loading) active++;
      for(const p of wanted){
        if(p.loading || active>=2 || p.lanes.every(l=>l.done)) continue;
        if(now-panAt<150){ // still moving: wait for the view to settle
          if(!timer && typeof task!=="undefined"){timer=true;task.delay(0.17,()=>{timer=false;refresh();});}
          continue;
        }
        p.loading=true;active++;load(ctx,p);
      }
      if(pages.size>10) for(const p of [...pages.values()]){
        if(pages.size<=8) break;
        if(!wanted.includes(p)) drop(p);
      }
    }
    const width=Math.max(32,Math.floor(w)-G-18),x=t=>Math.round(width*clamp((t-from)/span,0,1));
    const live=()=>valid();

    // The surface covers the whole box (so the host's focus ring falls outside the clip);
    // this turns its normalized x into a fraction of the lane, which can be <0 or >1 in the margins.
    const fx=ev=>Number.isFinite(ev.nx)?(ev.nx*w-G)/width:NaN;
    function seek(ms){
      if(!live()) return;
      pan=null;
      trim.stop();
      video.Pause(v);
      ms=clamp(ms,0,total);
      trim.pick(ms);
      video.Seek(v,ms/1000);
    }
    function press(ev){
      const f=fx(ev);
      if(!live() || !Number.isFinite(f)) return;
      drag={from,span};
      seek(from+Math.round(span*clamp(f,0,1)));
    }
    function release(ev){
      if(!drag || !live()) return;
      press(ev);drag=null;refresh();
    }
    // A piece of the video on top or of the extra audio: click selects it, dragging moves it in time.
    const laneAt=y=>y>=T_COV&&y<T_COV+30?"cover":y>=vt&&y<vt+30?"voice":null;
    function down(ev){
      const f=fx(ev);
      if(!live()||!Number.isFinite(f)||f<0||f>1) return;
      const who=Number.isFinite(ev.y)?laneAt(ev.y):null,tr=who==="cover"?cv:who==="voice"?vo:null;
      if(tr){
        const list=track.items(tr),ms=from+Math.round(span*f),k=track.at(list,ms);
        if(k>=0){block={t:who,k,grab:ms-list[k].off};if(trim.pickPiece) trim.pickPiece(who,k);return;}
      }
      if(trim.clearPiece) trim.clearPiece();
      press(ev);
    }
    function moved(ev){
      if(block){
        if(!(ev.buttons&1)){block=null;refresh();return;}
        const ms=from+Math.round(span*clamp(fx(ev),0,1)),cur=trim.sel&&trim.sel();
        if(trim.movePiece) trim.movePiece(block.t,cur&&cur.t===block.t?cur.k:block.k,ms-block.grab);
        return;
      }
      if(!drag) return;
      if(ev.buttons&1) press(ev);else{drag=null;refresh();}
    }
    function lifted(ev){
      if(block){block=null;refresh();return;}
      release(ev);
    }
    function zoomTo(next,frac){
      next=clamp(next,0,levels.length-1);
      if(next===zoom) return false;
      const nvs=Math.min(levels[next],total);
      pan=clamp(Math.round(from+frac*span-frac*nvs),0,Math.max(0,total-nvs));
      zoom=next;
      return true;
    }
    function lane(i,top,h){
      const kids=wanted.map(p=>{
        const l=p.lanes[i];
        const left=Math.round(width*(p.from-from)/span),right=Math.round(width*(p.from+p.span-from)/span);
        const pw=Math.max(1,right-left);
        const ok=l.image!=null && images.State(l.image).status!=="failed";
        // A node that starts left of the lane is pinned by its right edge, never a negative offset.
        const pin=left>=0?{left,top:0}:{right:Math.max(0,width-right),top:0};
        return ui.box({key:"lane-"+i+"-"+p.key,pin,w:pw,h,center:true},[
          ok?ui.image({image:l.image,w:pw,h,fit:"fill"})
            :text(l.error || (i?"Analizando audio…":"Generando miniaturas…"),11,ui.hex("#eeeeee"))
        ]);
      });
      return ui.box({pin:{left:G,top},w:width,h,radius:10,clip:true,
        fill:ui.hex(i?"#562042":"#22242b")},kids);
    }
    function tool(key,label,action,disabled=false){
      return control(ui,{key,...icon(key),inline:true,disabled,
        onPress:()=>{if(live() && !disabled){drag=null;action();refresh();}}});
    }
    const vo=trim.voice&&trim.voice(),cv=trim.cover&&trim.cover(),vh=102;
    // Top to bottom: subtitles, video on top, the source picture, the source sound, extra audio.
    const T_SUBS=17,T_COV=51,T_VID=85,T_AUD=136,vt=171;
    // The extra video, extra audio and subtitle tracks are always there, empty or not.
    const grid2=(key,top)=>ui.box({key,pin:{left:G,top},w:width,h:30,radius:10,clip:true},
      [ui.image({image:dots(width),w:width,h:30,fit:"fill"})]);
    const dim=ui.hex("#5a5b61"),white=ui.hex("#f2f2f4"),sub=trim.subs&&trim.subs();
    // Each track's icon is its switch: white = selected (the next cut touches it), grey = not.
    const marks=trim.targets&&trim.targets();
    const toggle=(key,icon,top,h,label)=>{
      const on=!marks||marks[key];
      return ui.box({key:"track-"+key,role:"button",focusable:false,label,
        help:label+(on?" · seleccionada: el corte la afecta":" · sin seleccionar: el corte no la toca"),
        pin:{left:3,top:top+Math.round((h-22)/2)},w:22,h:22,radius:7,center:true,hover:"surface-2",press:"surface-3",hoverTransition:"default",
        onPress:()=>{if(live()){trim.toggleTarget&&trim.toggleTarget(key);back();}}},
        [ui.icon(icon,{size:16,color:on?white:dim})]);
    };
    // The speaker of each audio track: white = it is playing, grey with a cross = muted. A muted track is also dimmed.
    const mm=trim.muteMarks&&trim.muteMarks();
    const speaker=(key,top,h,label,has)=>{
      if(!mm||!has) return null;
      const off=mm[key];
      return ui.box({key:"speaker-"+key,role:"button",focusable:false,label:label+(off?" · silenciada":" · suena"),
        help:label+(off?" · silenciada: tocá para que suene":" · suena: tocá para silenciarla"),
        pin:{left:27,top:top+Math.round((h-22)/2)},w:20,h:22,radius:7,center:true,hover:"surface-2",press:"surface-3",hoverTransition:"default",
        onPress:()=>{if(live()){trim.toggleMute&&trim.toggleMute(key);back();}}},
        [ui.icon(off?"ed-voice-mute":"ed-voice-unmute",{size:15,color:off?dim:white})]);
    };
    const layers=[lane(0,T_VID,48),lane(1,T_AUD,31),
      ...(mm&&mm.a1?[ui.box({key:"a1-muted",pin:{left:G,top:T_AUD},w:width,h:31,radius:10,fill:ui.hex("#14141ab8")})]:[]),grid2("subs-track",T_SUBS),grid2("cover-track",T_COV),grid2("voice-track",vt),
      ui.box({key:"badge-text",pin:{left:3,top:T_SUBS+4},w:22,h:22,radius:7,center:true,role:"button",focusable:false,label:"Subtítulos",
        help:sub?"Subtítulos · "+sub.name:"Subtítulos · tocá para cargar la transcripción",hover:"surface-2",press:"surface-3",hoverTransition:"default",
        onPress:()=>{if(live()&&!sub){trim.addSubs&&trim.addSubs();back();}}},[ui.icon("ed-track-text",{size:16,color:sub?(sub.visible?white:dim):dim})])];
    // The phrases of the transcript, one block each (text only when the block is wide enough to read).
    if(sub) for(let k=0;k<sub.cues.length;k++){
      const cue=sub.cues[k];
      if(cue.e<=from||cue.s>=from+span) continue;
      const lo=Math.max(0,x(cue.s)),hi=Math.max(lo,x(Math.min(cue.e,from+span)));
      if(hi-lo<2) continue;
      layers.push(ui.box({key:"sub-"+k,pin:{left:G+lo,top:T_SUBS+3},w:hi-lo-1,h:24,radius:Math.min(8,(hi-lo)/2),clip:true,center:true,
        fill:ui.hex(sub.visible?"#3b3a52":"#2a2a30")},hi-lo>46?[ui.box({w:hi-lo-10,h:14,center:true},[text(cue.text,9,ui.hex(sub.visible?"#d9d8ee":"#77777d"))])]:[]));
    }
    const picked=trim.sel&&trim.sel();
    const mark=(who,k)=>picked&&picked.t===who&&picked.k===k;
    if(cv){
      // The video on top: one block per piece, with the file's name.
      track.items(cv).forEach((it,k)=>{
        const lo=Math.max(0,x(it.off)),hi=Math.max(lo,x(Math.min(it.off+it.dur,from+span)));
        if(hi>lo&&it.off<from+span&&it.off+it.dur>from)
          layers.push(ui.box({key:"cover-body-"+k,pin:{left:G+lo,top:T_COV},w:hi-lo,h:30,radius:Math.min(10,(hi-lo)/2),clip:true,center:true,
            borderWidth:mark("cover",k)?2:0,border:ui.hex("#ffdb54"),
            fill:ui.hex(cv.muted||!cv.hasAudio?"#2a3552":"#35508f")},[text(cv.file.split("/").pop().replace(/^cov-/,"Video "),10,ui.hex("#dbe4ff"))]));
      });
    }
    if(vo){
      // The extra audio: a bar per 3 px per piece, drawn from the stored envelope.
      track.items(vo).forEach((it,k)=>{
        const lo=Math.max(0,x(it.off)),hi=Math.max(lo,x(Math.min(it.off+it.dur,from+span)));
        if(!(hi>lo&&it.off<from+span&&it.off+it.dur>from)) return;
        layers.push(ui.box({key:"voice-body-"+k,pin:{left:G+lo,top:vt},w:hi-lo,h:30,radius:Math.min(10,(hi-lo)/2),
          borderWidth:mark("voice",k)?2:0,border:ui.hex("#ffdb54"),
          fill:ui.hex(vo.muted?"#2b3a37":"#1f5247"),clip:true},[]));
        const color=ui.hex(vo.muted?"#6b7f7a":"#6ee7c8"),per=span*3/width;
        for(let px=lo;px+2<=hi;px+=3){
          const at=from+px*span/width-it.off+it.skip,level=Math.sqrt(peak(vo.env,at,at+per));
          const bh=Math.max(2,Math.round(level*26));
          layers.push(ui.box({pin:{left:G+px,top:vt+Math.round((30-bh)/2)},w:2,h:bh,radius:1,fill:color}));
        }
      });
    }
    const [tickStep,labelStep]=grid[zoom];
    for(let t=Math.ceil(from/tickStep)*tickStep;t<=from+span;t+=tickStep){
      const px=Math.round(width*(t-from)/span);
      layers.push(ui.box({pin:{left:G+px,top:12},w:1,h:4,fill:"text-weak"}));
      if(t%labelStep===0 && px>=14 && px<=width-14) layers.push(ui.box({pin:{left:Math.max(0,G+px-17),top:0}},
        [text(clock(t/1000).slice(total>=3600000?0:3,8),10,"text-weak")]));
    }
    const model=trim.model&&trim.model();
    if(model){
      for(const {a,b} of model.removed){
        const left=x(a),right=x(b);
        if(right<=left) continue;
        layers.push(ui.box({key:"removed-"+a,pin:{left:G+left,top:T_VID},
          w:right-left,h:82,radius:Math.min(10,(right-left)/2),fill:ui.hex("#55565af5")}));
      }
    }
    if(model&&(model.clips.length>1||model.removed.length)){
      model.clips.forEach((c,j)=>{
        const left=x(c.a),right=x(c.b);
        if(right<=left) return;
        const selected=j===model.index;
        layers.push(ui.box({pin:{left:G+left,top:T_VID},w:right-left,h:82,
          radius:Math.min(11,(right-left)/2),borderWidth:selected?2:1,
          border:ui.hex(selected?"#ffdb54":"#a4a5ac99")}));
      });
    }
    const violet=ui.hex("#1f7bff"),grey=ui.hex("#8a8a8a");
    // The playhead only shows while the clock is inside the part being viewed.
    if(time>=from && time<=from+span){
      layers.push(ui.box({key:"playhead-line",pin:{left:G-1+x(time),top:10},w:2,h:94+vh,radius:1,fill:violet}));
      layers.push(ui.box({key:"playhead",pin:{left:G-7+x(time),top:0},w:14,h:14},
        [ui.icon("ed-playhead",{size:14,color:violet})]));
    }
    toggleFn=()=>{if(!live()) return;if(video.State(v).playing){trim.stop();video.Pause(v);}else{pan=null;trim.resume();}};
    // Keep one focus target across zoom changes, even before any image loads.
    if(hit==null) hit=images.FromRgba(new Uint8Array([0,0,0,0]),1,1);
    function key(ev,down){
      if(!live()||ev.ctrl||ev.meta||ev.alt||ev.mod) return;
      const k=String(ev.key).toLowerCase();
      if(k==="arrowleft"||k==="arrowright"){
        if(down) seek(Math.round(video.State(v).time*1000)+(k==="arrowleft"?-1:1)*(ev.shift?5000:100));
        return;
      }
      if(down) return; // one action per physical key, never repeat Delete
      if(k==="enter"||k==="return") return; // Enter never acts: only Space plays and pauses
      if(k===" "||k==="space"){
        if(video.State(v).playing){trim.stop();video.Pause(v);} else {pan=null;trim.resume();}
      } else if(k==="m") ctx.mark();
      else if(k==="f"||k==="escape") ctx.expand&&ctx.expand(k==="f"?undefined:false);
      else if(k==="v") ctx.speed();
      else if(["1","2","5"].includes(k)) ctx.speed(k==="5"?1.5:Number(k));
      else if(k==="+"||k==="-"){if(zoomTo(zoom+(k==="+"?-1:1),0.5)) refresh();}
      else trim.shortcut(k);
    }
    // Shift+wheel pans, Ctrl+wheel zooms around the pointer, as in OpenScreen.
    function wheel(ev){
      if(!live()||ev.alt||ev.meta) return;
      drag=null;
      const d=Math.abs(ev.dx)>Math.abs(ev.dy)?ev.dx:ev.dy;
      if(!Number.isFinite(d)||d===0) return;
      if(ev.ctrl){
        const at=get("System").Now();
        if(at-wheelAt<180) return;
        if(zoomTo(zoom+(d<0?-1:1),Number.isFinite(ev.nx)?clamp(fx(ev),0,1):0.5)){wheelAt=at;panAt=at;refresh();}
      } else if(ev.shift){
        pan=clamp(Math.round(from+d*span/width*1.5),0,maxFrom);
        panAt=get("System").Now();
        refresh();
      }
    }
    layers.push(ui.surface({key:"scrub",image:hit,pin:{left:0,top:0},w,h:104+vh,fit:"fill",
      label:"Línea de tiempo",focusable:true,onScroll:wheel,onKeyDown:ev=>key(ev,true),onKeyUp:ev=>key(ev,false),
      onPointerDown:down,onPointerMove:moved,onPointerUp:lifted}));
    // The track icons sit above the surface so they take their own presses.
    layers.push(toggle("v2","ed-track-video",T_COV,30,"V2 · Video encima"),toggle("v1","ed-track-video",T_VID,48,"V1 · Video original"),
      toggle("a1","ed-track-audio",T_AUD,31,"A1 · Audio original"),toggle("a2","ed-track-audio",vt,30,"A2 · Audio extra"));
    for(const s of [speaker("v2",T_COV,30,"V2 · Sonido del video encima",mm&&mm.hasV2),speaker("a1",T_AUD,31,"A1 · Audio original",!!mm),speaker("a2",vt,30,"A2 · Audio extra",mm&&mm.hasA2)]) if(s) layers.push(s);
    const room=Math.max(1,maxFrom);
    const thumbLen=Math.min(width,Math.max(28,Math.round(width*span/total)));
    const scrollable=total>span && width>thumbLen;
    const thumbAt=f=>Math.round((width-thumbLen)*clamp(f/room,0,1));
    const thumbLeft=thumbAt(sb?sb.from:from);
    function slide(ev){
      if(!sb||!Number.isFinite(ev.nx)) return;
      const left=clamp(ev.nx*width-sb.grab,0,width-thumbLen);
      sb.from=Math.round(left/(width-thumbLen)*room);
      pan=sb.from;panAt=get("System").Now();refresh();
    }
    function slideDown(ev){
      if(!live()||!scrollable||!Number.isFinite(ev.nx)) return;
      drag=null;
      const px=ev.nx*width,inside=px>=thumbLeft&&px<=thumbLeft+thumbLen;
      sb={grab:inside?px-thumbLeft:thumbLen/2,from};
      slide(ev);
    }
    function slideMove(ev){
      if(!sb) return;
      if(!(ev.buttons&1)){sb=null;refresh();return;} // button released outside the bar
      slide(ev);
    }
    function slideUp(ev){
      if(!sb) return;
      slide(ev);sb=null;refresh();
    }
    const scrollbar=ui.box({key:"pan",w,h:18},[
      ui.box({pin:{left:G,top:7},w:width,h:4,radius:2,fill:ui.hex("#333333")}),
      ui.box({key:"pan-thumb",pin:{left:G+thumbLeft,top:7},w:thumbLen,h:4,radius:2,
        fill:scrollable?grey:ui.hex("#8a8a8a66")}),
      ui.surface({key:"pan-hit",image:hit,pin:{left:G,top:0},w:width,h:18,fit:"fill",
        label:"Desplazar la línea de tiempo",onPointerDown:slideDown,onPointerMove:slideMove,onPointerUp:slideUp})
    ]);
    return [ui.col({gap:3,w},[
      ui.row({w,gap:2,align:"center",wrap:true},[
        tool("earlier","‹",()=>seek(from-levels[zoom]),from===0),
        text(clock(time/1000),12,"text-strong"),
        tool("later","›",()=>seek(from+span+1),from+span>=total),
        tool("out","−",()=>zoomTo(zoom+1,0.5),zoom===levels.length-1 || span===total),
        text((span/1000).toFixed(span%1000?1:0)+" s",12,"text-weak"),
        tool("in","+",()=>zoomTo(zoom-1,0.5),zoom===0)
      ]),
      ui.box({key:"timeline",w,h:104+vh,clip:true},layers),
      scrollbar
    ])];
  }
  return {draw,reset,toggle:()=>{if(toggleFn) toggleFn();}};
};
