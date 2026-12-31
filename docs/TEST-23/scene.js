const progress=document.getElementById('progress');
const film=document.querySelector('#film'),air=document.querySelector('#air');
const period=1237,tracks=window.petals,flight=[];
// Let the compositor move the small marker. Resync only at timeline changes.
const marker=progress.animate([{transform:'translateX(-100%)'},{transform:'translateX(0)'}],{
  duration:period*1000/60,iterations:Infinity
});
function syncProgress(){
  if(film.paused||film.seeking||film.readyState<3)marker.pause();
  else marker.play();
  marker.currentTime=film.currentTime*1000;
}
marker.pause();
for(const type of ['playing','pause','seeked','waiting'])film.addEventListener(type,syncProgress);
let pointer=null,lastPointer=0,prev=-1,last=0,cycle=0,shown=0,dirty=true,ready=false;
const gl=air.getContext('webgl2',{alpha:true,antialias:false,depth:false,stencil:false});
let renderer=gl?gpu(gl):canvas2d(air.getContext('2d'));
const all=[],heroImages=[],coverImages=[];
const lateScript=document.getElementById('latePetal');
const heroSource=new Promise(resolve=>{
  if(typeof atlases6!=='undefined')resolve(true);
  else{
    lateScript.addEventListener('load',()=>resolve(true),{once:true});
    lateScript.addEventListener('error',()=>resolve(false),{once:true});
    window.addEventListener('load',()=>resolve(typeof atlases6!=='undefined'),{once:true});
  }
});
function upload(s){
  all.push(s);
  if(!gl?.isContextLost())renderer.upload(s);
  return s;
}
async function decode(src){
  if(window.createImageBitmap){
    try{
      const blob=await (await fetch(src)).blob();
      return await createImageBitmap(blob,{premultiplyAlpha:'none'});
    }catch{}
  }
  const im=new Image();im.src=src;await im.decode();return im;
}
// Only the small flying cutouts need fringe correction; covers never need picking.
async function cutout(src){
  const im=await decode(src),w=im.width,h=im.height;
  const canvas=document.createElement('canvas');
  canvas.width=w;canvas.height=h;
  const c=canvas.getContext('2d',{willReadFrequently:true});
  c.drawImage(im,0,0);im.close?.();
  const pixels=c.getImageData(0,0,w,h),rgba=pixels.data,a=new Uint8Array(w*h);
  for(let i=0;i<a.length;i++){
    const k=i*4+3;
    rgba[k]*=Math.min(1,rgba[k]/(255*.85));
    a[i]=rgba[k];
  }
  c.putImageData(pixels,0,0);
  return upload({im:canvas,a});
}
// Also used by the worker. The main thread never reads a full late atlas on
// browsers supporting transferable bitmaps and OffscreenCanvas.
function getAlpha(im){
  const w=im.width,h=im.height;
  const c=typeof OffscreenCanvas!=='undefined'?new OffscreenCanvas(w,h):document.createElement('canvas');
  c.width=w;c.height=h;
  const ctx=c.getContext('2d',{willReadFrequently:true});
  ctx.drawImage(im,0,0);
  const bytes=ctx.getImageData(0,0,w,h).data,a=new Uint8Array(w*h);
  for(let i=0;i<a.length;i++)a[i]=bytes[4*i+3];
  c.width=c.height=1;
  return a;
}
async function decodeJob(e){
  try{
    const blob=await (await fetch(e.data)).blob();
    const im=await createImageBitmap(blob,{premultiplyAlpha:'none'});
    const a=getAlpha(im);
    self.postMessage({im,a},[im,a.buffer]);
  }catch{self.postMessage(null)}
}
let heroReady=false;
async function loadLater(){
  if(!await heroSource)throw Error('Missing petal6.js');
  let worker,url;
  try{
    if(window.OffscreenCanvas&&window.Worker&&window.createImageBitmap){
      try{
        url=URL.createObjectURL(new Blob([getAlpha.toString(),'\nself.onmessage=',decodeJob.toString()],{type:'text/javascript'}));
        worker=new Worker(url);
      }catch{}
    }
    for(const src of atlases6){
      let s;
      if(worker){
        s=await new Promise(resolve=>{
          worker.onmessage=e=>resolve(e.data);
          worker.onerror=e=>{e.preventDefault();resolve(null)};
          worker.postMessage(src);
        });
        if(!s){worker.terminate();worker=null}
      }
      if(!s){const im=await decode(src);s={im,a:getAlpha(im)}}
      heroImages.push(upload(s));
      dirty=true;
      if(shown<9)await new Promise(r=>setTimeout(r,100));
    }
  }finally{
    worker?.terminate();if(url)URL.revokeObjectURL(url);
  }
}
async function prepare(){
  await Promise.all([
    ...tracks.map(async(p,i)=>{if(i!==6)p.sheet=await cutout(p.src)}),
    ...covers.map(async(src,i)=>{coverImages[i]=upload({im:await decode(src)})})
  ]);
  // Run both shader paths before the first hover.
  renderer.begin();
  const warm={s:tracks[0].sheet,sx:0,sy:0,w:10,h:10,alpha:0,bright:1,fire:{x:0,y:0,front:3,scale:1}};
  rect(warm,0,0,1,1);renderer.draw(warm);renderer.dot(0,0,1,0);renderer.flush();
  if(location.hash==='#petal')film.currentTime=10;
  if(location.hash==='#hover')film.currentTime=4.2;
  ready=true;requestAnimationFrame(animate);film.play().catch(()=>{});
  loadLater().catch(err=>console.warn('Late petal unavailable',err)).finally(()=>{
    heroReady=typeof atlases6!=='undefined'&&heroImages.length===atlases6.length;
    dirty=true;
  });
}
function aim(e){
  const r=film.getBoundingClientRect(),now=performance.now();
  const next={x:(e.clientX-r.left)*1440/r.width,y:(e.clientY-r.top)*1080/r.height};
  const len=pointer?Math.hypot(pointer.x-next.x,pointer.y-next.y):0;
  // Use one pick at the frontmost surface, then sweep if input samples skipped an edge.
  function pick(pos){
    for(let j=flight.length-1;j>=0;j--)if(contact(flight[j],pos))return true;
    return false;
  }
  if(ready&&!pick(next)&&pointer&&now-lastPointer<80&&len<380){
    for(let j=4;j<len;j+=4)if(pick({x:lerp(next.x,pointer.x,j/len),y:lerp(next.y,pointer.y,j/len)}))break;
  }
  pointer=next;lastPointer=now;
}
function reset(){
  for(const o of tracks)o.actor=null;
  motes.length=0;flight.length=0;dirty=true;
}
let painted=false;
function animate(now){
  requestAnimationFrame(animate);
  if(gl?.isContextLost())return;
  const f=Math.max(0,Math.min(period-1,Math.round(shown*60)));
  if(f===prev&&!dirty&&now-last<16)return;
  if(f===prev&&!dirty&&!motes.length)return;
  const dt=Math.min(.055,(now-last)/1000);last=now;dirty=false;
  if(f<prev-1){
    if(prev>period-35&&f<35)cycle++;
    else reset();
  }
  if(f<prev-1)syncProgress();
  prev=f;flight.length=0;
  for(let i=0;i<tracks.length;i++){
    // A delayed optional atlas must never pause the background video.
    if(i===6&&(f<638||f>952||!heroImages.length||!heroImages[frames6[f-638][0]]))continue;
    pose(i,f);
  }
  if(pointer)for(let i=flight.length-1;i>=0;i--)if(contact(flight[i],pointer))break;
  const visible=flight.some(p=>!p.cover||p.fire)||motes.length>0;
  if(!visible&&!painted)return;
  renderer.begin();painted=visible;
  for(const p of flight)if(p.cover&&p.fire)renderer.draw(p.cover);
  for(const p of flight)if(!p.cover||p.fire)renderer.draw(p);
  if(motes.length)drawAsh(dt);
}
function leave(){pointer=null;dirty=true}
window.addEventListener('pointermove',aim);
window.addEventListener('pointerdown',e=>{aim(e);if(film.paused&&ready)film.play().catch(()=>{});});
window.addEventListener('pointerup',e=>{if(e.pointerType==='touch')leave()});
window.addEventListener('pointercancel',leave);
document.documentElement.addEventListener('pointerleave',leave);
window.addEventListener('blur',leave);
window.addEventListener('resize',leave);
air.addEventListener('webglcontextlost',e=>e.preventDefault());
air.addEventListener('webglcontextrestored',()=>{renderer=gpu(gl);all.forEach(s=>renderer.upload(s));dirty=true});
film.addEventListener('seeked',()=>{shown=film.currentTime;dirty=true});
if(film.requestVideoFrameCallback){
  function present(_,info){shown=info.mediaTime;film.requestVideoFrameCallback(present)}
  film.requestVideoFrameCallback(present);
}else{
  function present(){shown=film.currentTime;requestAnimationFrame(present)}
  requestAnimationFrame(present);
}
prepare();
