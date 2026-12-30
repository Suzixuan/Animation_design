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
const all=[];
function texture(src){
  const s={im:new Image()};s.im.src=src;all.push(s);return s;
}
const coverImages=covers.map(texture),heroImages=atlases6.map(texture);
for(const p of tracks)p.sheet=texture(p.src);
async function prepare(){
  const canvas=document.createElement('canvas'),c=canvas.getContext('2d',{willReadFrequently:true});
  await Promise.all(all.map(s=>s.im.decode()));
  for(const s of all){
    const {width:w,height:h}=s.im;
    canvas.width=w;canvas.height=h;
    c.drawImage(s.im,0,0);
    const pixels=c.getImageData(0,0,w,h),rgba=pixels.data;
    // Fade only the translucent fringe of the cutouts. Leave solid detail,
    // original footage, and the hole-filling patches untouched.
    if(tracks.some(p=>p.sheet===s)){
      for(let k=3;k<rgba.length;k+=4){
        const a=rgba[k]/255;
        if(a<.85)rgba[k]*=Math.min(1,a/.85);
      }
      const clean=document.createElement('canvas');
      clean.width=w;clean.height=h;
      clean.getContext('2d').putImageData(pixels,0,0);
      s.im=clean;
    }
    s.a=new Uint8Array(w*h);
    for(let i=0;i<s.a.length;i++)s.a[i]=rgba[i*4+3];
    renderer.upload(s);
  }
  canvas.width=canvas.height=1;
  // Run both shader paths before the first hover.
  renderer.begin();
  const warm={s:tracks[0].sheet,sx:0,sy:0,w:10,h:10,alpha:0,bright:1,fire:{x:0,y:0,front:3,scale:1}};
  rect(warm,0,0,1,1);renderer.draw(warm);renderer.dot(0,0,1,0);renderer.flush();
  if(location.hash==='#petal')film.currentTime=10;
  if(location.hash==='#hover')film.currentTime=4.2;
  ready=true;requestAnimationFrame(animate);film.play().catch(()=>{});
}
function aim(e){

  const r=air.getBoundingClientRect(),now=performance.now();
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
  
  pointer=next;lastPointer=now;dirty=true;
}
function reset(){
  for(const o of tracks)o.actor=null;
  motes.length=0;flight.length=0;dirty=true;
}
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
  prev=f;flight.length=0;renderer.begin();
  for(let i=0;i<tracks.length;i++)pose(i,f);
  if(pointer)for(let i=flight.length-1;i>=0;i--)if(contact(flight[i],pointer))break;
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




