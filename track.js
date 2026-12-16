// Pieces of one extra track (video on top, extra audio). Each piece plays the track's file from
// `skip` ms, placed at `off` ms on the source timeline for `dur` ms. Pieces stay sorted and never overlap.
const MIN=80,MAX=60;
const clamp=(n,a,b)=>Math.min(b,Math.max(a,n));
// A track saved before pieces existed has just off/dur: it is one piece.
const items=t=>!t?[]:Array.isArray(t.items)&&t.items.length?t.items:Number.isFinite(t.off)?[{off:t.off,dur:t.dur,skip:0}]:[];
const own=t=>{if(!Array.isArray(t.items)||!t.items.length) t.items=items(t);return t.items;};
function restore(saved,d){
  let list=Array.isArray(saved.items)?saved.items:[{off:saved.off,dur:saved.dur,skip:0}];
  if(!list.length||list.length>MAX) return null;
  list=list.map(i=>i&&{off:i.off,dur:i.dur,skip:i.skip===undefined?0:i.skip});
  if(list.some(i=>!i||![i.off,i.dur,i.skip].every(Number.isSafeInteger)||i.off<0||i.off>=d||i.dur<200&&list.length===1||i.dur<MIN||i.skip<0)) return null;
  list.sort((a,b)=>a.off-b.off);
  return list.every((i,k)=>k===0||list[k-1].off+list[k-1].dur<=i.off)?list:null;
}
const at=(list,t,tail=0)=>list.findIndex(i=>t>=i.off&&t<i.off+i.dur-tail);
function split(list,t){
  const k=at(list,t);
  if(k<0||list.length>=MAX) return null;
  const i=list[k],left=t-i.off,right=i.off+i.dur-t;
  if(left<MIN||right<MIN) return null;
  const out=list.slice();
  out.splice(k,1,{off:i.off,dur:left,skip:i.skip},{off:t,dur:right,skip:i.skip+left});
  return {list:out,index:k+1};
}
const drop=(list,k)=>{const out=list.slice();out.splice(k,1);return out;};
// Place piece k at `off`; null when it would overlap another piece.
function move(list,k,off,d){
  const i=list[k];
  if(!i) return null;
  off=clamp(Math.round(off),0,Math.max(0,d-MIN));
  const others=list.filter((_,j)=>j!==k);
  if(others.some(o=>off<o.off+o.dur&&off+i.dur>o.off)) return null;
  const moved={...i,off},out=others.concat(moved).sort((a,b)=>a.off-b.off);
  return {list:out,index:out.indexOf(moved)};
}
const span=list=>list.length?{off:Math.min(...list.map(i=>i.off)),end:Math.max(...list.map(i=>i.off+i.dur))}:{off:0,end:0};
const picked=(t,list)=>Number.isInteger(t.sel)&&list[t.sel]?t.sel:0;
Object.assign(exports,{MIN,MAX,items,own,restore,at,split,drop,move,span,picked});
