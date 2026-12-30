// Mesh and hit test use the very same evaluated triangles. All units are stage pixels.
function imageAt(p,s,sx=0,sy=0,w=s.im.width,h=s.im.height){
  Object.assign(p,{s,sx,sy,w,h});
}
function alpha(p,u,v){
  return p.s.a[(p.sy+Math.min(p.h-1,Math.max(0,v*p.h|0)))*p.s.im.width+p.sx+Math.min(p.w-1,Math.max(0,u*p.w|0))];
}
function surface(p,c,r,vertices){
  p.c=c;p.r=r;
  const stride=c+1;
  let t=0;
  if(p.tri?.length!==c*r*24)p.tri=new Float32Array(c*r*24);
  const tri=p.tri;
  p.left=p.top=Infinity;p.right=p.bottom=-Infinity;
  function put(i){
    const x=vertices[i*2],y=vertices[i*2+1];
    tri[t++]=x;tri[t++]=y;tri[t++]=(i%stride)/c;tri[t++]=Math.floor(i/stride)/r;
    if(x<p.left)p.left=x;if(x>p.right)p.right=x;
    if(y<p.top)p.top=y;if(y>p.bottom)p.bottom=y;
  }
  for(let j=0;j<r;j++)for(let i=0;i<c;i++){
    const a=j*stride+i,b=a+1,d=a+stride;
    put(a);put(b);put(d+1);put(a);put(d+1);put(d);
  }
}
function rect(p,x,y,w,h,angle=0){
  const a=Math.cos(angle),b=Math.sin(angle),tx=x+(w-w*a+h*b)/2,ty=y+(h-h*a-w*b)/2;
  surface(p,1,1,[tx,ty,tx+w*a,ty+w*b,tx-h*b,ty+h*a,tx+w*a-h*b,ty+w*b+h*a]);
}
function project(p,u,v){
  const i=Math.min(p.c-1,u*p.c|0),j=Math.min(p.r-1,v*p.r|0);
  const x=u*p.c-i,y=v*p.r-j,t=p.tri,k=(j*p.c+i)*24+(x<y?12:0);
  const a=x<y?x:x-y,b=x<y?y-x:y;
  return {x:t[k]*(1-a-b)+t[k+4]*a+t[k+8]*b,y:t[k+1]*(1-a-b)+t[k+5]*a+t[k+9]*b};
}
function hit(p,pt){
  if(!pt||pt.x<p.left||pt.y<p.top||pt.x>p.right||pt.y>p.bottom||p.alpha<.18||p.spent||p.fire)return null;
  const t=p.tri;
  for(let i=0;i<t.length;i+=12){
    const x=pt.x-t[i],y=pt.y-t[i+1],a=t[i+4]-t[i],b=t[i+5]-t[i+1],c=t[i+8]-t[i],d=t[i+9]-t[i+1];
    const det=a*d-b*c;
    if(Math.abs(det)<1e-6)continue;
    const s=(x*d-y*c)/det,q=(a*y-b*x)/det;
    if(s<-.0001||q<-.0001||s+q>1.0001)continue;
    const u=t[i+2]*(1-s-q)+t[i+6]*s+t[i+10]*q,v=t[i+3]*(1-s-q)+t[i+7]*s+t[i+11]*q;
    if(alpha(p,u,v)>(p.waiting?205:42))return {...pt,u,v};
  }
  return null;
}
const freeAt=[63,63,155,231,303,622,750,863,927,1031,1084];
function contact(p,pt){
  const pick=hit(p,pt);
  if(!pick)return false;
  if(p.lock)return true;
  if(p.waiting){
    const [,,,,,,,x,y,X,Y]=p.patch;
    p.lift={at:p.age,cx:(x+X)/2,cy:(y+Y)/2,w:X-x,h:Y-y};
    airborne(p);
    const here=hit(p,pt)||{...pt,u:clamp((pt.x-x)/(X-x)),v:clamp((pt.y-y)/(Y-y))};
    if(p.f>=freeAt[p.i])ignite(p,here);
    else{p.lock=true;burst(pt,17)}
  }else if(p.i===6&&p.n<752&&p.lift===null){
    p.lift={at:p.age};p.lock=true;burst(pt,17);
  }else if(p.i!==6||p.n>=752){
    if(p.i===6)p.anchor=[p.left,p.top];
    ignite(p,pick);
  }
  return true;
}
function patchFor(i,f){
  const entry=preFrames[i][f];
  if(!entry)return null;
  const [sheet,l,t,x,y,w,h]=entry;
  const patch={i,alpha:1,bright:1,patch:entry};
  imageAt(patch,coverImages[sheet],l,t,w,h);rect(patch,x,y,w*2,h*2);
  return patch;
}
function airborne(p){
  const i=p.i,m=meshes[i],o=tracks[i],lift=p.lift,t=Math.max(0,p.age-(lift?.at||0));
  p.waiting=false;imageAt(p,o.sheet);
  const z=Math.min(41.999,t*12),a=Math.floor(z),u=z-a,A=m.frames[a],B=m.frames[a+1];
  const pts=p.pts||(p.pts=new Float32Array(A.length));
  const dist=(1-Math.exp(-3*t)),decay=Math.exp(-3.8*t)*(1+3.8*t);
  const x=(lift?.cx??o.x)+(i===1?189:164)*t+16*Math.sin(t*(1.5+i*.1))+(lift?dist*36:0);
  const y=(lift?.cy??o.y)-(i===1?42:96)*t-14*Math.sin(t*2.34)-(lift?dist*29:0);
  const sx=lift?lerp(1,lift.w/p.w,decay):1,sy=lift?lerp(1,lift.h/p.h,decay):1;
  for(let k=0;k<A.length;k+=2){
    pts[k]=x+lerp(A[k],B[k],u)*sx;
    pts[k+1]=y+lerp(A[k+1],B[k+1],u)*sy;
  }
  if(gl)surface(p,m.cols,m.rows,pts);
  else{
    const b=m.cols*2,d=m.rows*(m.cols+1)*2;
    surface(p,1,1,[pts[0],pts[1],pts[b],pts[b+1],pts[d],pts[d+1],
      pts[b]+pts[d]-pts[0],pts[b+1]+pts[d+1]-pts[1]]);
  }
  p.alpha=clamp((3.38-t)*1.88);
  p.bright=.94+.06*Math.cos(t*3.2)+.06*Math.sin(t*2.8)+(lift ? .14*decay : 0);
  if(t>=3.38)p.spent=true;
}
function heroPose(p){
  if(p.fire){
    const t=p.age-p.fire.start;
    rect(p,p.anchor[0]+165*t,p.anchor[1]-95*t-12*Math.sin(2*t),p.w,p.h,t*.73);
    return;
  }
  const t=p.lift?p.age-p.lift.at:0;
  const lead=p.lift?Math.max(0,-60*p.lift.at)*.78*(1-Math.exp(-3.7*t)):0;
  const n=p.n=Math.round(p.f+2+lead);
  if(n>954){p.spent=true;return}
  const [idx,sx,sy,x,y,w,h]=frames6[n-640];
  imageAt(p,heroImages[idx],sx,sy,w,h);
  const kick=(1-Math.exp(-11*t))*Math.exp(-1.6*t);
  rect(p,x+23*kick,y-46*kick,w,h);
  p.alpha=clamp((954-n)/33);p.bright=1+kick*.15;
}
function pose(i,f){
  const o=tracks[i],pre=i===6?f>=638&&f<750:!!preFrames[i][f];
  const from=f-o.frame,wrap=from<0&&!pre;
  const frame=from+(wrap?period:0),serial=cycle-Number(wrap);
  if(!pre&&frame>223)return;
  let p=o.actor;
  if(!p||serial!==p.serial)p=o.actor={i,serial,alpha:1,bright:1,lift:null};
  p.age=frame/60;p.f=f;
  const patch=i!==6&&pre?patchFor(i,f):null;
  if(patch)pending.push([p,patch]);
  if(p.spent)return;
  if(i===6)heroPose(p);
  else if(patch&&!p.lift)Object.assign(p,patch,{waiting:true});
  else airborne(p);
  if(p.spent)return;
  if(p.lock&&!hit(p,pointer))p.lock=false;


  if(p.fire)burn(p);
  if(!p.spent)flight.push(p);
}



