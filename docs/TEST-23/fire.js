// The same local noise field drives the shader, falling ash and the CPU fallback.
const clamp=x=>Math.max(0,Math.min(1,x)), lerp=(a,b,t)=>a+(b-a)*t, rand=Math.random;
const field=new Uint8Array(256*256), seed=Float32Array.from(field,()=>rand());
function octave(x,y){
  const i=x|0,j=y|0;
  const z=(a,b)=>seed[(a&255)+(b&255)*256];
  return lerp(lerp(z(i,j),z(i+1,j),x-i),lerp(z(i,j+1),z(i+1,j+1),x-i),y-j);
}
for(let k=0;k<field.length;k++){
  let x=k%256,y=k>>8;
  x+=12*octave(x/19,y/20);y+=14*octave(x/14,y/18);
  field[k]=255*(.39*octave(x/32,y/38)+.27*octave(x/13,y/14)+.19*octave(x/5,y/7)+.1*octave(x/2,y/3)+.05*rand());
}
function delay(p,u,v){
  const b=p.fire,x=u*p.w,y=v*p.h,d=Math.hypot(x-b.x,(y-b.y)*1.08);
  return d+clamp(d/48)*b.scale*(field[(x&255)+(y&255)*256]/255-.5);
}
const motes=[];
function spark(x,y,k=1){
  const r=rand();
  motes.push({x,y,vx:26+(rand()-.5)*123*k,vy:-(32+rand()*160)*k,
    life:.41+rand()*.87,t:0,r:r>.92?3+rand()*2:1.05+rand()*1.8});
}
function burst(pt,n){for(let i=0;i<n;i++)spark(pt.x,pt.y,1.23)}
function ignite(p,pt){
  if(p.fire||p.spent)return;
  const x=pt.u*p.w,y=pt.v*p.h,scale=.77*Math.max(p.w,p.h);
  const b=p.fire={x,y,scale,start:p.age,front:0,rate:0,ash:[],next:0};
  let far=0;
  const count=Math.max(600,Math.floor(.034*p.w*p.h));
  for(let j=0;j<count;j++){
    const u=rand(),v=rand();
    if(alpha(p,u,v)<70)continue;
    const t=delay(p,u,v);
    if(t>far)far=t;
    b.ash.push({u,v,t});
  }
  b.rate=(far+25)/(1.17+Math.min(.58,far/500));
  b.ash.sort((a,b)=>a.t-b.t);
  b.end=(far+scale*.18+38)/b.rate;
  burst(pt,24);
}
function burn(p){
  const b=p.fire,t=p.age-b.start;
  b.front=Math.max(0,t)*b.rate;
  if(t>b.end){p.spent=true;return}
  while(b.next<b.ash.length&&b.ash[b.next].t<=b.front){
    const s=b.ash[b.next++];
    if(b.front-s.t<16&&motes.length<1050){
      const pt=project(p,s.u,s.v);spark(pt.x,pt.y);
    }
  }
}
function drawAsh(dt,now){
  let n=0;
  for(let i=0;i<motes.length;i++){
    const m=motes[i];m.t+=dt;
    if(m.t>=m.life||m.y<0)continue;
    motes[n++]=m;
    m.x+=dt*(m.vx+45*Math.cos(m.y/17+m.t*5));m.y+=dt*m.vy;m.vy-=dt*116;
    const u=m.t/m.life;
    renderer.dot(m.x,m.y,m.r*(1-.36*u),(.87+.13*Math.cos(m.t*32))*(1-u*u));
  }
  motes.length=n;
  while(trace.length&&now-trace[0].time>250)trace.shift();
  for(let i=0;i<trace.length;i++){
    const b=trace[i],a=trace[i-1]||b;
    const f=clamp(1-(now-b.time)/250);
    const steps=Math.ceil(Math.hypot(a.x-b.x,a.y-b.y)/3);
    if(steps<44)for(let j=0;j<steps;j++)renderer.dot(lerp(a.x,b.x,j/steps),lerp(a.y,b.y,j/steps),1.6,.27*f*f);
    if(i===trace.length-1)renderer.dot(b.x,b.y,5,.83*f);
  }
  renderer.flush();
}