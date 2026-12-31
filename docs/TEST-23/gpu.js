function gpu(gl){
  // Keep vertex projection and input in the original 1440 x 1080 coordinates.
  gl.viewport(gl.canvas.width-1440,gl.canvas.height-1080,1440,1080);
  const V=gl.VERTEX_SHADER,F=gl.FRAGMENT_SHADER,AB=gl.ARRAY_BUFFER;
  function program(v,f){
    const p=gl.createProgram();
    for(const [kind,text] of [[V,v],[F,f]]){
      const s=gl.createShader(kind);
      gl.shaderSource(s,'#version 300 es\nprecision highp float;\n'+text);gl.compileShader(s);
      if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));
      gl.attachShader(p,s);
    }
    gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));
    return p;
  }
  const vert='layout(location=0) in vec4 pos; vec4 stage(){return vec4(pos.xy/vec2(720.,-540.)+vec2(-1.,1.),0.,1.);}';
  const petal=program(vert+'out vec2 uv; void main(){gl_Position=stage();uv=pos.zw;}',`
    uniform sampler2D image,grain;
    uniform vec4 box,burn;
    uniform vec2 size,light;
    in vec2 uv;out vec4 frag;
    void main(){
      vec4 c=texture(image,box.xy+uv*box.zw);
      if(c.a<.004)discard;
      vec3 cloth=c.rgb*light.y;
      if(burn.z>=0.){
        vec2 q=uv*size;
        float a=texture(grain,(floor(q)+.5)/256.).r;
        float d=length((q-burn.xy)*vec2(1.,1.08));
        float t=(d+min(1.,d/48.)*burn.w*(a-.5)-burn.z);
        if(t < -14.)discard;
        float heat=1.-smoothstep(0.,13.,abs(t));
        float white=pow(heat,3.)*(.66+.76*fract(a*153.1));
        vec3 charred=mix(vec3(.112,.046,.019),cloth,smoothstep(6.,36.,t));
        cloth=charred+vec3(1.48,.69,.15)*heat*heat+vec3(.95,.86,.54)*white;
        c.a*=smoothstep(-14.,1.,t);
      }
      frag=vec4(min(cloth,vec3(1.)),c.a*light.x);
    }`);
  const dust=program(vert+'out float opacity; void main(){gl_Position=stage();gl_PointSize=pos.z;opacity=pos.w;}',`
    in float opacity;out vec4 frag;
    void main(){
      vec2 v=(gl_PointCoord-.5)*2.;
      float r=length(v);
      float core=1.-smoothstep(.04,.18,length(v*vec2(1.17,.81)));
      vec3 color=vec3(1.,.94,.72)*core+vec3(1.,.48,.085)*(.66*exp(-5.8*r)+.12*exp(-2.3*r));
      // The page composites a premultiplied canvas. Zero alpha can erase
      // additive light over transparent pixels in a separate browser layer.
      vec3 light=color*opacity;
      frag=vec4(light,max(light.r,max(light.g,light.b)));
    }`);
  const uniforms={};
  for(const k of ['box','burn','size','light','image','grain'])uniforms[k]=gl.getUniformLocation(petal,k);
  const buf=gl.createBuffer();
  gl.bindBuffer(AB,buf);gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,4,gl.FLOAT,false,0,0);
  gl.useProgram(petal);
  gl.uniform1i(uniforms.image,0);gl.uniform1i(uniforms.grain,1);
  gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.R8,256,256,0,gl.RED,gl.UNSIGNED_BYTE,field);
  gl.activeTexture(gl.TEXTURE0);gl.enable(gl.BLEND);
  const data=new Float32Array(4*4096);
  gl.bufferData(AB,data.byteLength,gl.DYNAMIC_DRAW);
  let n=0;
  return {
    name:'WebGL2',
    upload(s){
      gl.bindTexture(gl.TEXTURE_2D,s.tex=gl.createTexture());
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,s.im);
    },
    begin(){
      gl.clear(gl.COLOR_BUFFER_BIT);gl.useProgram(petal);
      gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
    },
    draw(p){
      const {s,sx,sy,w,h,fire:b}=p;
      gl.bindTexture(gl.TEXTURE_2D,s.tex);
      gl.uniform4f(uniforms.box,sx/s.im.width,sy/s.im.height,w/s.im.width,h/s.im.height);
      gl.uniform2f(uniforms.size,b?.w??w,b?.h??h);
      gl.uniform2f(uniforms.light,p.alpha,p.bright);
      if(b)gl.uniform4f(uniforms.burn,b.x,b.y,b.front,b.scale);
      else gl.uniform4f(uniforms.burn,0,0,-1,0);
      gl.bufferSubData(AB,0,p.tri);gl.drawArrays(gl.TRIANGLES,0,p.tri.length/4);
    },
    dot(x,y,r,a){
      if(n>=data.length)return;
      data[n++]=x;data[n++]=y;data[n++]=r*9;data[n++]=a;
    },
    flush(){
      if(!n)return;
      gl.useProgram(dust);gl.blendFunc(gl.ONE,gl.ONE);
      gl.bufferSubData(AB,0,data,0,n);gl.drawArrays(gl.POINTS,0,n/4);n=0;
    }
  };
}
// WebGL-disabled browsers use the same timing and UV hits on a single tangent plane.
function canvas2d(ctx){
  const offset=1440-ctx.canvas.width;
  ctx.translate(-offset,0);
  const sprite=document.createElement('canvas');sprite.width=sprite.height=32;
  const pen=sprite.getContext('2d'),g=pen.createRadialGradient(16,16,0,16,16,16);
  g.addColorStop(0,'#fff9db');g.addColorStop(.15,'#ffda8e');g.addColorStop(.31,'#ffab4660');g.addColorStop(1,'#ff810000');
  pen.fillStyle=g;pen.fillRect(0,0,32,32);
  return {name:'Canvas2D',upload(){},begin(){ctx.clearRect(0,0,1440,1080)},
    draw(p){
      const {s,sx,sy,w,h,tri:m,fire:b}=p;
      ctx.save();ctx.globalAlpha=p.alpha;
      ctx.setTransform((m[4]-m[0])/w,(m[5]-m[1])/w,(m[20]-m[0])/h,(m[21]-m[1])/h,m[0]-offset,m[1]);
      if(!b)ctx.drawImage(s.im,sx,sy,w,h,0,0,w,h);
      else{
        if(!b.canvas||b.frame!==p.sy+p.sx*4096||b.sheet!==s){
          b.frame=p.sy+p.sx*4096;b.sheet=s;
          b.canvas=document.createElement('canvas');b.canvas.width=w;b.canvas.height=h;
          b.ctx=b.canvas.getContext('2d');b.ctx.drawImage(s.im,sx,sy,w,h,0,0,w,h);
          b.img=b.ctx.getImageData(0,0,w,h);
          b.times=Float32Array.from({length:w*h},(_,i)=>delay(p,(i%w)/w,(i/w|0)/h));
        }
        const data=b.img.data;
        for(let j=0;j<w*h;j++){
          const t=b.times[j]-b.front,k=j*4;
          if(!data[k+3]||t>17)continue;
          if(t<-6)data[k+3]=0;
          else if(t<9){data[k]=255;data[k+1]=198;data[k+2]=88}
          else{data[k]=67;data[k+1]=39;data[k+2]=19}
        }
        b.ctx.putImageData(b.img,0,0);ctx.drawImage(b.canvas,0,0);
      }
      ctx.restore();
    },
    dot(x,y,r,a){ctx.globalCompositeOperation='lighter';ctx.globalAlpha=a;ctx.drawImage(sprite,x-r*4,y-r*4,r*8,r*8)},
    flush(){ctx.globalCompositeOperation='source-over';ctx.globalAlpha=1}
  };
}
