const reduce = matchMedia('(prefers-reduced-motion: reduce)');
const dust = document.querySelector('#dust'), ctx = dust.getContext('2d');
const dots = Array.from({length:96}, () => ({
  x:Math.random()*.62,y:Math.random(),speed:Math.random()*.019+.004,phase:Math.random()*6
}));
let active=true, raf=0, trail=[];
function sizeDust(){
  const dpr=Math.min(devicePixelRatio,1.5);
  dust.width=dust.clientWidth*dpr; dust.height=dust.clientHeight*dpr;
  ctx.scale(dpr,dpr);
}
sizeDust();
new ResizeObserver(sizeDust).observe(dust);
function speck(c,x,y,r,a){
  c.globalAlpha=a;
  c.fillStyle='#ffb63836';c.beginPath();c.arc(x,y,3*r,0,6.29);c.fill();
  c.fillStyle='#ffdc8b';c.beginPath();c.arc(x,y,r,0,6.29);c.fill();
}
function twinkle(t){
  raf=0;
  if (!active || reduce.matches) return;
  const w=dust.clientWidth,h=dust.clientHeight;
  ctx.clearRect(0,0,w,h);
  for(const d of dots){
    const u=d.phase+t*.0009;
    speck(ctx,d.x*w+Math.sin(u*.33)*15,(d.y+1-t*.001*d.speed%1)*h%h,.4+d.phase*.15,.3+.24*Math.cos(u));
  }
  trail=trail.filter(p=>t-p.t<780);
  for(const p of trail){
    const a=Math.max(0,(t-p.t)/780);
    speck(ctx,p.x+p.dx*a,p.y-28*a,1.6-a,.9*(1-a));
  }
  raf=requestAnimationFrame(twinkle);
}
function runDust(){
  if(reduce.matches)ctx.clearRect(0,0,dust.width,dust.height);
  if(!raf && active && !reduce.matches)raf=requestAnimationFrame(twinkle);
}
new IntersectionObserver(([e])=>{active=e.isIntersecting;runDust()}).observe(dust);
reduce.addEventListener('change',runDust);
document.querySelector('.cover').addEventListener('pointermove',e=>{
  if (reduce.matches || e.pointerType==='touch')return;
  const r=dust.getBoundingClientRect();
  trail.push({x:e.clientX-r.left,y:e.clientY-r.top,dx:Math.random()*30-15,t:performance.now()});
  if(trail.length>80)trail.shift();
});

const button=document.querySelector('#petal'), petal=button.querySelector('img');
const panel=button.querySelector('canvas'), g=panel.getContext('2d');
const hint=document.querySelector('#hint'), idle=hint.textContent;
const paper=document.createElement('canvas'), w=paper.width=424,h=paper.height=212;
const c=paper.getContext('2d'), ox=(panel.width-w)/2, oy=(panel.height-h)/2;
const field=new Float32Array(w*h);
let src,frame,busy=false;
function reset(){
  busy=false;hint.textContent=idle;
  c.putImageData(src,0,0);
  g.clearRect(0,0,panel.width,panel.height);
  g.drawImage(paper,ox,oy);
}
function ignite(x,y){
  if(busy||!src)return;
  busy=true;
  hint.textContent='燃尽后会自动复原';
  let far=0;
  for(let i=0;i<w*h;i++){
    if(!src.data[4*i+3])continue;
    const u=i%w,v=(i/w)|0;
    const grain=6*Math.sin(v*.13+Math.sin(u*.15))+3*Math.sin(u*.23+v*.26)+Math.random()*8;
    field[i]=Math.hypot(u-x,v-y)+grain;
    far=Math.max(far,field[i]);
  }
  const start=performance.now(), sparks=[], data=frame.data;
  function burn(now){
    const t=(now-start)/1000, radius=far*Math.pow(Math.min(1,t/1.65),1.35)+3;
    g.clearRect(0,0,panel.width,panel.height);
    if(t<1.7){
      data.set(src.data);
      for(let i=0;i<field.length;i++){
        const j=4*i, d=field[i]-radius;
        if(!data[j+3] || d>16)continue;
        if(d<0){data[j+3]=0;continue}
        if(d<4){
          data[j]=255;data[j+1]=155+d*22;data[j+2]=50+d*20;
          if(data[j+3]>160 && Math.random()<.022 && sparks.length<1300)
            sparks.push({x:ox+i%w,y:oy+((i/w)|0),dx:Math.random()*110-35,dy:Math.random()*135+25,b:t,r:Math.random()*1.9+.5});
        }else{
          const f=Math.min(1,Math.pow((d-4)/12,1.35)+.1);
          data[j]=data[j]*f+50;data[j+1]*=f;data[j+2]*=f;
        }
      }
      c.putImageData(frame,0,0);
      g.drawImage(paper,ox,oy);
    }
    if(!reduce.matches){
      g.save();g.globalCompositeOperation='lighter';
      for(const p of sparks){
        const a=t-p.b;
        if(a<1)speck(g,p.x+p.dx*a+10*Math.sin(a*6),p.y-p.dy*a,p.r*(1-a*.75),1-a);
      }
      g.restore();
    }
    if(t<2.7)requestAnimationFrame(burn);else reset();
  }
  requestAnimationFrame(burn);
}
function point(e){
  const r=panel.getBoundingClientRect(), s=Math.min(r.width/panel.width,r.height/panel.height);
  const x=Math.floor((e.clientX-r.left-r.width/2)/s+w/2);
  const y=Math.floor((e.clientY-r.top-r.height/2)/s+h/2);
  if(src&&x>=0&&x<w&&y>=0&&y<h&&src.data[(y*w+x)*4+3]>80)ignite(x,y);
}
petal.decode().then(()=>{
  c.drawImage(petal,0,0,w,h);
  src=c.getImageData(0,0,w,h);frame=c.createImageData(w,h);
  reset();button.classList.add('ready');
  button.addEventListener('pointermove',e=>{if(e.pointerType==='mouse')point(e)});
  button.addEventListener('click',e=>{point(e);if(!busy)ignite(w/2,h/2)});
}).catch(()=>{hint.textContent='单瓣静态预览 · 请在网页中体验点燃效果';button.disabled=true});
