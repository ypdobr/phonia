// A little life over the painted village: smoke from the chimneys, fireflies in the grass, a breathing flame. All places in the 1344 x 756 picture.
const R=(a,b=0)=>b+Math.random()*(a-b)
// where the 1344 x 756 picture lies in the window; an upright phone looks at the houses and the mill
export const view=()=>{const w=innerWidth,h=innerHeight,s=Math.max(w/1344,h/756),mid=w<h?775:672;return {s,x0:Math.min(0,Math.max(w-1344*s,w/2-mid*s)),y0:(h-756*s)/2}}
export function life(host,mill,rad){
 if(matchMedia('(prefers-reduced-motion: reduce)').matches)return
 const c=document.createElement('canvas'),g=c.getContext('2d');Object.assign(c.style,{position:'absolute',inset:0,width:'100%',height:'100%',pointerEvents:'none'});host.append(c);let s,x0,y0
 const fit=()=>{const d=Math.min(2,devicePixelRatio||1);c.width=innerWidth*d;c.height=innerHeight*d;const v=view();s=v.s*d;x0=v.x0*d;y0=v.y0*d};fit();addEventListener('resize',fit)
 const spot=(x,y,r,rgb,a)=>{if(a<=.003)return;const X=x0+x*s,Y=y0+y*s,q=r*s,f=g.createRadialGradient(X,Y,0,X,Y,q);f.addColorStop(0,`rgba(${rgb},${a})`);f.addColorStop(.35,`rgba(${rgb},${a*.45})`);f.addColorStop(1,`rgba(${rgb},0)`);g.fillStyle=f;g.fillRect(X-q,Y-q,2*q,2*q)}
 const chim=[[87,62,1],[463,343,.62],[630,414,.42],mill||[786,462,.34]],smoke=[],field=[[850,1330,575,735],[430,830,600,740],[20,420,640,745]],fly=Array.from({length:22},(_,i)=>{const f=field[i%5<3?0:i%5===3?1:2];return {x:R(f[0],f[1]),y:R(f[2],f[3]),a:R(6.3),v:R(9,4),k:R(6.3),p:R(1.5,.6),f}})
 let t0=performance.now(),next=chim.map(()=>R(1.5));const tick=now=>{const dt=Math.min(.05,(now-t0)/1000),t=now/1000;t0=now;g.clearRect(0,0,c.width,c.height)
  chim.forEach(([x,y,k],i)=>{if((next[i]-=dt)<0){next[i]=R(.75,.45);smoke.push({x:x+R(3,-3)*k,y,k,t:0,l:R(7,5),d:R(9,5)})}})
  for(let i=smoke.length-1;i>=0;i--){const p=smoke[i],u=(p.t+=dt)/p.l;if(u>=1){smoke.splice(i,1);continue}spot(p.x+(p.d*p.t+Math.sin(p.t*.9+p.l)*5)*p.k,p.y-p.t*15*p.k,(9+30*u)*p.k,'214,208,226',.17*Math.min(1,u*6)*(1-u))}
  g.globalCompositeOperation='lighter'
  for(const f of fly){f.a+=R(1.6,-1.6)*dt;f.x+=Math.cos(f.a)*f.v*dt;f.y+=Math.sin(f.a)*f.v*.6*dt;if(f.x<f.f[0]||f.x>f.f[1]||f.y<f.f[2]||f.y>f.f[3])f.a+=Math.PI*dt*2.5,f.x=Math.min(f.f[1],Math.max(f.f[0],f.x)),f.y=Math.min(f.f[3],Math.max(f.f[2],f.y));const a=Math.max(0,Math.sin(t*f.p+f.k))**2;spot(f.x,f.y,11,'255,214,120',.62*a);spot(f.x,f.y,2.6,'255,246,205',a)}
  if(rad)for(let i=0;i<7;i++){const u=(t*(.55+.09*i)+i*.37)%1,a=Math.sin(Math.PI*u)*(.5+.5*Math.sin(t*3.1+i*2.3))**2;spot(rad[0]-rad[2]*.75+rad[2]*1.5*i/6+4*u,rad[1]+rad[2]*.8+2.2*u,3.4,'222,238,255',.6*a)}   // where the wheel meets the water
  const fl=.5+.28*Math.sin(t*2.1)+.12*Math.sin(t*9.7)+.1*Math.sin(t*15.3);spot(1072,440,74,'255,168,70',.16+.15*fl);spot(1072,449,17,'255,226,150',.28*fl);spot(212,455,120,'255,178,82',.05+.045*Math.sin(t*1.3)+.02*Math.sin(t*7.1));g.globalCompositeOperation='source-over';requestAnimationFrame(tick)}
 requestAnimationFrame(tick)
}
