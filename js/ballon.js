// Balloon: pitch lifts it, loudness feeds the flame, the melody of a sentence decides where it lands.
import {stage,Assets,Container,Sprite,MeshPlane,painted,glowTexture,glow,Sparks,clamp,mix,rnd} from './stage.js'
import {Voice,ask} from './voice.js'
import {add} from './licht.js'
import {pictures,ready} from './server.js'
import {mountVillageHUD,recordAttempt} from './auswertung.js'
mountVillageHUD('ballon')
const Q=new URLSearchParams(location.search),demo=Q.has('demo');if(self!==top){document.body.classList.add('frame');addEventListener('keydown',e=>{const d={ArrowRight:1,PageDown:1,ArrowLeft:-1,PageUp:-1}[e.key];if(d)parent.postMessage({phonia:d},location.origin)})}
const $=s=>document.querySelector(s),sleep=ms=>new Promise(r=>setTimeout(r,ms)),{app,world,cam,W,H}=await stage()
const [back,map,btex]=await Promise.all(['img/flight_back.jpg','img/flight_map.png','img/balloon.png'].map(f=>Assets.load(f)))
const night=(await pictures()).includes('flight_night.jpg')?await Assets.load('img/flight_night.jpg'):null,land=painted(back,map,W,H,night);world.addChild(land);const G=glowTexture(),far=new Container(),lights=new Container(),air=new Sparks(world,G);world.addChildAt(far,1);world.addChild(lights)
// balloon as a soft mesh: the envelope breathes, the basket swings
const bal=new Container(),mesh=new MeshPlane({texture:btex,verticesX:9,verticesY:17});mesh.scale.set(320/btex.width);bal.pivot.set(158,190)
const inner=glow(G,250,0,0xffb060),flame=glow(G,70,0,0xffd890),halo=glow(G,620,0,0xffb65c);inner.position.set(159,262);flame.position.set(159,349);halo.position.set(159,230);bal.addChild(halo,mesh,inner,flame);world.addChild(bal)
const stars=new Container();far.addChild(stars);for(let i=0;i<90;i++){const q=glow(G,rnd(9,3),0);q.position.set(rnd(W),rnd(330)*rnd(1,.3));q.k=rnd(6.3);stars.addChild(q)}
const front=new Sparks(world,G),pos=mesh.geometry.getBuffer('aPosition'),rest=Float32Array.from(pos.data)
const B={x:250,y:470,vx:0,vy:0,s:.62,sway:0,puff:0,lev:0,ty:470,mode:'park',base:null,first:[]},voice=new Voice();let T=0,trail=0,collect=[],moodText=null
const goals={frage:{x:1172,y:392,s:.37,name:'Frage'},aussage:{x:925,y:689,s:.5,name:'Aussage'}},ring={}
for(const [k,g] of Object.entries(goals)){const r=new Container(),a=glow(G,k==='frage'?300:260,.55,0xffc873);a.scale.y*=.34;r.addChild(a);r.position.set(g.x-(k==='frage'?60:0),g.y);r.alpha=0;far.addChild(r);ring[k]=r}
const windows=[[728,556],[772,563],[812,549],[849,557],[873,542],[918,558],[965,572],[815,577],[868,576],[782,563],[908,558]].map(([x,y])=>{const w=glow(G,30,0,0xffc05a);w.position.set(x,y);far.addChild(w);return w}),lamp=glow(G,150,.35,0xffc05a);lamp.position.set(982,648);far.addChild(lamp)
const bottom=()=>B.y+(446-190)*B.s   // where the basket touches the ground
function say(t,small=''){const e=$('#say');e.classList.add('off');setTimeout(()=>{e.innerHTML='';e.append(t);if(small){const s=document.createElement('small');s.textContent=small;e.append(s)}e.classList.toggle('off',!t)},260)}
function buttons(list=[]){const r=$('#row');r.innerHTML='';r.classList.toggle('off',!list.length);return new Promise(res=>{for(const [label,value,quiet] of list){const b=document.createElement('button');b.className='btn'+(quiet?' quiet':'');b.textContent=label;b.onclick=()=>{r.classList.add('off');res(value)};r.append(b)}r.querySelector('button')?.focus({preventScroll:true})})}
app.ticker.add(k=>{
 const dt=Math.min(.05,k.deltaMS/1000),L=voice.live;T+=dt;B.lev=mix(B.lev,L.speaking?L.level:0,1-Math.exp(-dt*(L.speaking?14:4)))
 if(B.mode==='fly'){
  if(L.hz){if(!B.base){B.first.push(L.hz);if(B.first.length>14){const r=[...B.first].sort((a,b)=>a-b);B.base=r[7]}}else B.ty=clamp(B.home-12*Math.log2(L.hz/B.base)*(B.gain||25),118,455);B.vx=mix(B.vx,B.speed,1-Math.exp(-dt*5))}
  else{B.vx*=Math.exp(-dt*2.2);if(!L.speaking)B.ty=mix(B.ty,B.home,1-Math.exp(-dt*.5))}
  B.vy+=((B.ty+Math.sin(T*1.1)*5-B.y)*17-B.vy*6.4)*dt;B.y+=B.vy*dt;B.x=Math.min(B.x+B.vx*dt,B.max||1010);cam.x=mix(cam.x,(B.x-600)*.05,dt)
 }else if(B.mode==='park'){B.vy=B.vx=0}
 cam.fx=app.screen.width<app.screen.height?mix(cam.fx,B.x+(B.mode==='fly'?75:25),1-Math.exp(-dt*3)):W/2   // upright phone: the view follows the balloon
 B.sway=mix(B.sway,clamp(-B.vx*.0011-B.vy*.0009,-.16,.16)+Math.sin(T*.9)*.018,1-Math.exp(-dt*3));B.puff=mix(B.puff,B.lev,1-Math.exp(-dt*6))
 bal.position.set(B.x,B.y+(B.mode==='park'?0:Math.sin(T*1.3)*2.5));bal.scale.set(B.s);bal.rotation=B.sway*.7
 const D=pos.data,cw=btex.width,ch=btex.height,cx=cw*158/320;for(let i=0;i<D.length;i+=2){const x=rest[i],y=rest[i+1],v=y/ch;if(v<.78){const e=Math.sin(Math.PI*clamp(v/.78));D[i]=cx+(x-cx)*(1+e*(B.puff*.085+Math.sin(T*1.4)*.006))+Math.sin(T*2.1+v*6)*4*e;D[i+1]=y-(1-v/.78)*B.puff*34}else{D[i]=x-B.sway*(v-.78)*ch*1.1;D[i+1]=y}}pos.update()
 const N=land.u.uNight||0;if(N>.02){for(const q of stars.children)q.alpha=N*(.55+.45*Math.sin(T*1.3+q.k));const c=mix(255,118,N),b=mix(255,190,N);mesh.tint=(Math.round(c)<<16)|(Math.round(mix(255,128,N))<<8)|Math.round(b)}
 const fl=.55+.45*Math.sin(T*23)*Math.sin(T*17.3);flame.alpha=.55+B.lev*.45;flame.width=(46+B.lev*96)*(.92+.08*fl);flame.height=(62+B.lev*170)*(.9+.1*fl);inner.alpha=.12+B.lev*.62+N*(.5+.06*Math.sin(T*3));halo.alpha=.05+B.lev*.34+N*.22
 land.u.uTime=T;land.u.uCam[0]=cam.x/W*.9+Math.sin(T*.11)*.006;land.u.uCam[1]=cam.y/H+Math.sin(T*.09)*.003;lamp.alpha=.32+.05*Math.sin(T*7.3)+(land.u.uNight||0)*.5
 if((trail+=dt*(B.mode==='fly'?4+B.lev*60:2))>1){const n=Math.floor(trail);trail-=n;for(let i=0;i<n;i++)air.add({x:B.x+rnd(16,-16)*B.s,y:bottom()-14+rnd(16,-16),vx:-B.vx*.12+rnd(12,-12),vy:rnd(14,-6),ay:4,life:rnd(4.2,1.6),size:rnd(15,5)*(.7+B.lev*.6),tint:0xffd58a,tw:rnd(9,3)})}
 if(Math.random()<dt*1.6)air.add({x:rnd(W),y:rnd(620,420),vx:rnd(8,-8),vy:rnd(-3,-10),life:rnd(7,4),size:rnd(9,4),tint:0xffe0a0,tw:rnd(5,2),alpha:.7})
 for(const l of collect){l.t+=dt;l.box.y=l.y+Math.sin(l.t*1.5+l.i)*4;l.halo.alpha=.5+.16*Math.sin(l.t*2.4+l.i);if(!l.on&&Math.hypot(B.x-l.x,(B.y-l.y)*.9)<62)take(l)}
 air.tick(dt);front.tick(dt)
})
function light(x,y,i){const box=new Container(),halo=glow(G,108,.5,0xffc069),core=glow(G,44,1);box.addChild(halo,core);box.position.set(x,y);box.scale.set(0);lights.addChild(box);gsap.to(box.scale,{x:1,y:1,duration:.7,delay:i*.09,ease:'back.out(2)'});return {x,y,i,box,halo,core,t:0,on:false}}
function take(l){l.on=true;front.burst(l.x,l.y,34,{tint:0xffdf9a});const s={u:0},x0=l.box.x,y0=l.box.y;gsap.to(s,{u:1,duration:.75,ease:'power2.in',onUpdate(){l.box.x=mix(x0,B.x,s.u);l.box.y=mix(y0,bottom()-18,s.u)-Math.sin(s.u*Math.PI)*46;l.box.scale.set(1-.72*s.u)},onComplete(){l.box.visible=false}});document.querySelectorAll('.lights i')[collect.filter(c=>c.on).length-1]?.classList.add('on')}
const until=(f,ms=1e9)=>new Promise(r=>{const t0=performance.now(),i=setInterval(()=>{if(f()||performance.now()-t0>ms){clearInterval(i);r(f())}},60)})
const SAMPLE={ton:'samples/ton.wav',frage:'samples/morgen_frage.wav',aussage:'samples/morgen_aussage.wav'}
async function tone(){
 const st=[0,1.5,3.5,4,2,-1,-2.5];$('.lights').innerHTML=st.map(()=>'<i></i>').join('');$('.lights').classList.remove('off');B.home=318;collect=st.map((s,i)=>light(400+i*74,B.home-s*25,i))
 await gsap.to(B,{x:300,y:B.home,s:.56,duration:2.2,ease:'power2.inOut'});B.ty=B.home;B.speed=92;B.max=905;B.mode='fly';window.phoniaSign?.('ton','🎙️ Ruhig summen: „Mmmmmm“ ↕️');say('Mmmmmm','Lang und ruhig. Eine höhere Stimme hebt den Ballon, eine tiefere senkt ihn.')
 if(demo)voice.play(SAMPLE.ton)
 let quiet=performance.now();const w=voice.on(l=>{if(l.speaking)quiet=performance.now();else if(performance.now()-quiet>7000){quiet=performance.now();say('Mmmmmm','Ich höre dich noch nicht. Bitte etwas lauter oder näher ans Mikrofon.')}})
 await until(()=>B.x>870||collect.every(l=>l.on),90000);w();await sleep(500);for(const l of collect)if(!l.on)gsap.to(l.box,{alpha:.25,duration:.6});return collect.filter(l=>l.on).length
}
async function fly(kind){const g=goals[kind],x0=B.x,y0=B.y,s0=B.s,p={u:0},yT=g.y-(446-190)*g.s,up=kind==='frage'?-90:-20;B.mode='glide';await gsap.to(p,{u:1,duration:3,ease:'power1.inOut',onUpdate(){const u=p.u,x=(1-u)*(1-u)*x0+2*u*(1-u)*mix(x0,g.x,.6)+u*u*g.x,y=(1-u)*(1-u)*y0+2*u*(1-u)*(Math.min(y0,yT)+up)+u*u*yT;B.vx=(x-B.x)*30;B.vy=(y-B.y)*30;B.x=x;B.y=y;B.s=mix(s0,g.s,u*u);cam.x=mix(cam.x,(x-672)*.06,.04)}});B.vx=B.vy=0;front.burst(g.x,g.y-6,46,{tint:0xffd98f});gsap.to(ring[kind],{alpha:1,duration:.4,yoyo:true,repeat:1})}
async function sentence(goal){
 const text={frage:'Du kommst morgen?',aussage:'Du kommst morgen.'}[goal],tip={frage:'Als Frage. Am Ende geht die Stimme nach oben, zum Hügel.',aussage:'Als Aussage. Am Ende sinkt die Stimme, hinunter zum Steg.'}[goal];let tries=0
 while(true){
  B.mode='glide';B.home=330;await gsap.to(B,{x:705,y:B.home,s:.5,duration:1.9,ease:'power2.inOut'});B.ty=B.home;B.speed=26;B.max=790;B.base=null;B.first=[];B.gain=17;B.mode='fly';gsap.to(ring[goal],{alpha:.9,duration:.8});window.phoniaSign?.(goal,goal==='frage'?'🎙️ Als Frage sprechen ↗️':'🎙️ Als Aussage sprechen ↘️');say(text,tip)
  const rec=voice.listen({max:5,silence:.8,wait:12});if(demo)setTimeout(()=>voice.play(SAMPLE[Q.get('falsch')===goal&&!tries?(goal==='frage'?'aussage':'frage'):goal]),1500)
  const r=await rec;if(r.why==='abbruch')return;if(r.why!=='ok'){say(text,'Ich habe noch nichts gehört. Bitte noch einmal.');await sleep(1600);continue}
  const a=await ask('api/melodie',r.wav);window.PHONIA={last:a,goal};if(a.status!=='ok'){say(text,a.status==='zu_laut'?'Das war sehr laut. Bitte mit etwas Abstand.':'Das war sehr kurz. Bitte den ganzen Satz.');await sleep(1900);continue}
  {const ms=a.kind===goal?Math.min(99,Math.round(80+Math.min(19,Math.abs(a.move||3)*3))):a.kind==='offen'?58:34;recordAttempt({scene:'ballon',title:'Ballon: '+text,score:ms,axes:{melodie:ms,lautstaerke:88},chips:[['Endbewegung',(a.move>0?'+':'')+a.move+' st'],['Median F0',(a.median_hz||'–')+' Hz'],['Satzart',a.kind]],hint:a.kind===goal?'Satzmelodie klar getroffen.':tip,formula:'F0-Endbewegung letztes Sechstel minus Satzmitte in Halbtönen (st)',blob:r.wav})}
  if(a.kind==='offen'){say(text,goal==='frage'?'Fast. Das Ende noch deutlicher nach oben.':'Fast. Das Ende noch deutlicher nach unten.');await sleep(2300);continue}
  say('');await fly(a.kind);gsap.to(ring[goal],{alpha:0,duration:.8})
  if(a.kind===goal){add();say(goal==='frage'?'Gelandet. Das war eine Frage.':'Gelandet. Das war eine Aussage.');await sleep(2600);return}
  say(a.kind==='frage'?'Das klang wie eine Frage.':'Das klang wie eine Aussage.',goal==='frage'?'Für die Frage am Ende höher werden.':'Für die Aussage am Ende tiefer werden.');await sleep(2900);if(++tries>=3)return
 }
}
async function evening(){say('');gsap.to(land.u,{uNight:night?1:.86,duration:5,ease:'power1.inOut'});windows.forEach((w,i)=>gsap.to(w,{alpha:night?.45:.95,duration:.9,delay:1.6+i*.28}));await sleep(3600)}
Assets.load('img/balloon.png').then(()=>setTimeout(()=>$('.veil').classList.add('gone'),200))
async function game(){
 Object.assign(B,{x:250,y:0,s:.62,mode:'park',base:null,first:[],gain:25});B.y=612-(446-190)*B.s;say('Ballonfahrt','Deine Stimme steuert den Ballon.'+(await ready()?'':' Sie bleibt auf diesem Gerät.'))
 if(!Q.has('auto'))await buttons([[demo?'Beispielstimme starten':'Losfliegen',1]]);try{await voice.start({mic:!demo})}catch(e){say('Kein Mikrofon','Bitte den Zugriff auf das Mikrofon erlauben und noch einmal starten.');await buttons([['Noch einmal',1]]);return game()}
 const n=await tone();recordAttempt({scene:'ballon',title:'Ballon: Stimmführung',score:Math.round((n/7)*100),axes:{melodie:Math.round((n/7)*100),lautstaerke:88},chips:[['Lichter',n+' / 7'],['Übung','Tonhöhe steuern']],hint:n>=5?'Stabile Stimmführung im Zielkorridor.':'Halte den Summton ruhig, um die Lichter zu sammeln.',formula:'Erreichte Tonhöhen-Lichter (n / 7 · 100)',audioUrl:demo?SAMPLE.ton:null});say(n>4?'Schön geflogen.':'Gut geflogen.');await sleep(1700);await sentence('frage');await sentence('aussage');await voice.stop();await evening();say('Bis morgen.');const w=await buttons([['Ins Dorf','dorf'],['Noch einmal fliegen','nochmal',true],['Zur Mühle','muehle',true]]);if(w==='dorf')location.href='index.html'+(demo?'?demo':'');else if(w==='muehle')location.href='muehle.html'+(demo?'?demo':'');else location.reload()
}
window.G={B,voice,collect:()=>collect,sentence,tone,evening,app};game()
