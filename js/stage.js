// Shared painter's stage: a 16:9 world that always fills the window, soft light sprites, particles.
import {Application,Assets,Container,Sprite,Texture,Mesh,MeshGeometry,MeshPlane,Shader,Graphics} from '../vendor/pixi.min.mjs'
export {Application,Assets,Container,Sprite,Texture,Mesh,MeshGeometry,MeshPlane,Shader,Graphics}
export const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x)),mix=(a,b,t)=>a+(b-a)*t,rnd=(a=1,b=0)=>b+(a-b)*Math.random()
export async function stage(W=1344,H=756,bg='#2b2621'){
 const app=new Application();await app.init({resizeTo:window,antialias:true,background:bg,preference:'webgl',resolution:Math.min(window.devicePixelRatio||1,2),autoDensity:true,preserveDrawingBuffer:true})
 document.body.prepend(app.canvas);const world=new Container();app.stage.addChild(world);const cam={x:0,y:0,z:1,fx:W/2,fy:H/2}
 const fit=()=>{const w=app.screen.width,h=app.screen.height;let s=Math.max(w/W,h/H)*1.03*cam.z;if(cam.min&&w/s<cam.min)s=w/cam.min;world.scale.set(s);let x=w/2-(cam.fx+cam.x)*s,y=h/2-(cam.fy+cam.y)*s;world.position.set(clamp(x,w-W*s,0),H*s<h?(h-H*s)*.45:clamp(y,h-H*s,0))}
 app.ticker.add(fit);fit();return {app,world,cam,W,H,fit}
}
export function glowTexture(stops=[[0,'rgba(255,255,255,1)'],[.12,'rgba(255,244,214,.95)'],[.35,'rgba(255,205,120,.38)'],[1,'rgba(255,170,70,0)']],n=256){
 const c=document.createElement('canvas');c.width=c.height=n;const g=c.getContext('2d'),r=g.createRadialGradient(n/2,n/2,0,n/2,n/2,n/2);for(const [o,k] of stops)r.addColorStop(o,k);g.fillStyle=r;g.fillRect(0,0,n,n);return Texture.from(c)
}
export function glow(tex,size,alpha=1,tint=0xffffff){const s=new Sprite(tex);s.anchor.set(.5);s.width=s.height=size;s.alpha=alpha;s.tint=tint;s.blendMode='add';return s}
export class Sparks{
 constructor(parent,tex,max=420){this.box=new Container();parent.addChild(this.box);this.tex=tex;this.max=max;this.live=[];this.pool=[]}
 add(o){if(this.live.length>=this.max)return;const s=this.pool.pop()||new Sprite(this.tex);s.anchor.set(.5);s.blendMode='add';this.box.addChild(s);const p={s,x:0,y:0,vx:0,vy:0,ax:0,ay:0,drag:.6,life:1,age:0,size:10,fade:.25,tint:0xffffff,tw:0,...o};s.tint=p.tint;this.live.push(p);return p}
 tick(dt){for(let i=this.live.length-1;i>=0;i--){const p=this.live[i];p.age+=dt;const u=p.age/p.life;if(u>=1){this.box.removeChild(p.s);this.pool.push(p.s);this.live.splice(i,1);p.end?.();continue}
  if(p.path){const q=p.path(u);p.x=q[0];p.y=q[1]}else{const k=Math.exp(-p.drag*dt);p.vx=(p.vx+p.ax*dt)*k;p.vy=(p.vy+p.ay*dt)*k;p.x+=p.vx*dt;p.y+=p.vy*dt}
  p.s.position.set(p.x,p.y);const a=Math.min(1,u/p.fade)*Math.min(1,(1-u)/p.fade)*(p.tw?.7+.3*Math.sin(p.age*p.tw):1);p.s.alpha=a*(p.alpha??1);p.s.width=p.s.height=p.size*(p.grow?1+p.grow*u:1)}}
 burst(x,y,n=40,o={}){for(let i=0;i<n;i++){const a=rnd(Math.PI*2),v=rnd(220,30);this.add({x,y,vx:Math.cos(a)*v,vy:Math.sin(a)*v-30,ay:26,drag:1.5,life:rnd(1.9,.8),size:rnd(20,6),tw:rnd(14,5),...o})}}
}
// Painted picture with depth: small camera moves shift near parts more than far parts, water shimmers, evening can fall.
const V=`in vec2 aPosition;in vec2 aUV;out vec2 vUV;uniform mat3 uProjectionMatrix;uniform mat3 uWorldTransformMatrix;uniform mat3 uTransformMatrix;void main(){mat3 m=uProjectionMatrix*uWorldTransformMatrix*uTransformMatrix;gl_Position=vec4((m*vec3(aPosition,1.)).xy,0.,1.);vUV=aUV;}`
const F=`in vec2 vUV;out vec4 finalColor;uniform sampler2D uTexture;uniform sampler2D uMap;uniform sampler2D uDark;uniform float uReal;uniform float uTime;uniform float uNight;uniform vec2 uCam;
void main(){vec3 m=texture(uMap,vUV).rgb;vec2 uv=vUV*.985+.0075-uCam*(m.r-.2);
uv+=m.g*vec2(sin(vUV.y*430.+uTime*1.7)*.0011+sin(vUV.y*170.-uTime*1.1+vUV.x*30.)*.0014,sin(vUV.x*95.+uTime*1.2)*.0012);
uv.x+=m.b*sin(uTime*.045+vUV.y*2.)*.006;
vec3 c=texture(uTexture,uv).rgb;float l=dot(c,vec3(.3,.55,.15));c+=m.g*pow(max(0.,sin(vUV.x*160.+vUV.y*520.+uTime*1.9)*sin(vUV.x*71.-vUV.y*260.-uTime*1.3)),6.)*.16*vec3(1.,.86,.6)*(1.-uNight*.5);
vec3 n=mix(vec3(l),c,.62)*vec3(.40,.47,.78)+vec3(.012,.016,.05);n+=m.g*vec3(.05,.045,.03);if(uReal>.5){n=texture(uDark,uv).rgb;n+=m.g*pow(max(0.,sin(vUV.x*160.+vUV.y*520.+uTime*1.9)*sin(vUV.x*71.-vUV.y*260.-uTime*1.3)),6.)*.12*vec3(1.,.8,.5);}c=mix(c,n,uNight);finalColor=vec4(c,1.);}`
export function painted(tex,map,W,H,dark){
 const geometry=new MeshGeometry({positions:new Float32Array([0,0,W,0,W,H,0,H]),uvs:new Float32Array([0,0,1,0,1,1,0,1]),indices:new Uint32Array([0,1,2,0,2,3])})
 const shader=Shader.from({gl:{vertex:V,fragment:F},resources:{uTexture:tex.source,uMap:map.source,uDark:(dark||tex).source,u:{uReal:{value:dark?1:0,type:'f32'},uTime:{value:0,type:'f32'},uNight:{value:0,type:'f32'},uCam:{value:new Float32Array([0,0]),type:'vec2<f32>'}}}})
 const mesh=new Mesh({geometry,shader});mesh.u=shader.resources.u.uniforms;return mesh
}
