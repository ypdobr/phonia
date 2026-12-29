// The mill: while you speak the wheel turns and flour runs, in every pause the miller changes the sack. All of it is worked out live in the browser, nothing is sent.
import {stage,Assets,Container,Sprite,Graphics,glowTexture,glow,Sparks,clamp,mix,rnd} from './stage.js'
import {Voice} from './voice.js'
import {add} from './licht.js'
import {mountVillageHUD,recordAttempt} from './auswertung.js'
mountVillageHUD('muehle')
const Q=new URLSearchParams(location.search),demo=Q.has('demo');if(self!==top){document.body.classList.add('frame');addEventListener('keydown',e=>{const d={ArrowRight:1,PageDown:1,ArrowLeft:-1,PageUp:-1}[e.key];if(d)parent.postMessage({phonia:d},location.origin)})}
const $=s=>document.querySelector(s),sleep=ms=>new Promise(r=>setTimeout(r,ms)),{app,world,cam,W,H}=await stage(1344,756,'#20203a'),P=await (await fetch('js/muehle_orte.json')).json()
// n = syllables
const ROUNDS=[{parts:['Entschuldigung,','ist dieser Platz frei?'],n:9,ask:'Guten Abend!',ok:'Zwei Säcke voll.',demo:'muehle_platz'},{parts:['Ich möchte','noch frische Brötchen','und ein Buch kaufen.'],n:13,ask:'Einer geht noch.',ok:'Drei Säcke voll.',demo:'muehle_brot'}]
const GAP=.38,BELOW=20,FAST=6.5,WHOLE=10   // a pause: at least .38 s (longer than the quiet sounds inside a word), 20 dB under the loud parts. Faster than 6.5 syllables a second counts as hurried
const names=['wait','carry','dusty','happy'],tex={},[back,wheelT,openT,fullT]=await Promise.all(['mill_back.jpg','mill_wheel.webp','sack_open.webp','sack_full.webp'].map(f=>Assets.load('img/'+f)));await Promise.all(names.map(async n=>{tex[n]=await Assets.load(`img/beaver_${n}.webp`)}))
const G=glowTexture(),DUST=glowTexture([[0,'rgba(255,255,255,1)'],[.35,'rgba(255,255,255,.55)'],[.7,'rgba(255,255,255,.14)'],[1,'rgba(255,255,255,0)']]),pic=new Sprite(back);pic.width=W;pic.height=H;world.addChild(pic);cam.min=P.min||760;const far=new Sprite(await Assets.load('img/mill_blur.jpg'));far.anchor.set(.5);far.tint=0xb9b4d0;app.stage.addChildAt(far,0)   // soft surroundings above and below on an upright phone
const lamp=glow(G,P.lamp[2],.3,0xffb860);lamp.position.set(P.lamp[0],P.lamp[1]);world.addChild(lamp)
const behind=new Sparks(world,G,300),wheel=new Sprite(wheelT);wheel.anchor.set(.5);wheel.position.set(...P.axle);wheel.width=wheel.height=P.r*2;wheel.tint=P.tint?Number(P.tint):0xffffff;const shade=new Sprite(wheelT);shade.anchor.set(.5);shade.position.set(P.axle[0]+14,P.axle[1]+12);shade.width=shade.height=P.r*2;shade.tint=0x000000;shade.alpha=.34;world.addChild(shade,wheel)
const front=new Sprite(await Assets.load('img/mill_front.webp'));front.position.set(0,640);front.width=600;front.height=116;world.addChild(front)   // the stream in front of the wheel
const stream=new Graphics();world.addChildAt(stream,world.getChildIndex(front));const water=new Sparks(world,DUST,420),pile=new Container(),spot=new Container(),pour=new Graphics();world.addChild(pile,pour,spot);const flour=new Sparks(world,DUST,420),soft=p=>{if(p)p.s.blendMode='normal'}
// way of the water: out of the channel, down on the rim, along the left side of the wheel into the stream
const [ax,ay]=P.axle,hit=-2.02,out=-3.62,way=(u,off)=>{const k=.2;if(u<k){const v=u/k,x1=ax+Math.cos(hit)*P.r,y1=ay+Math.sin(hit)*P.r;return [mix(P.channel[0],x1,v)+off*.8,mix(P.channel[1],y1,v*v)]}const a=mix(hit,out,(u-k)/(1-k)),q=P.r+off*.55;return [ax+Math.cos(a)*q,ay+Math.sin(a)*q]}
const drops=Array.from({length:170},()=>({u:rnd(1),o:rnd(16,-13),v:rnd(.7,.42),l:rnd(.15,.05),w:rnd(3.1,.8),a:rnd(.75,.2),c:rnd(1)<.55?0xffffff:0xb5daf6}))
const miller=new Container(),body=new Sprite(tex.wait),next=new Sprite(tex.wait);for(const s of [body,next]){s.anchor.set(.5,1);fitTo(s)}next.alpha=0;miller.position.set(...P.beaver);miller.addChild(body,next);world.addChild(miller)
function fitTo(s){const k=P.tall/s.texture.height;s.scale.set(k)}
let mood='wait',T=0,emit=0,emitF=0,sack=null;const S={on:false,want:0,segs:[],cur:null,quiet:0,loud:-60,w:0,fill:0},voice=new Voice(),stack=[]
function pose(n){if(n===mood)return;mood=n;next.texture=tex[n];fitTo(next);next.alpha=0;gsap.killTweensOf([body,next]);gsap.to(next,{alpha:1,duration:.1,onComplete(){body.texture=tex[n];fitTo(body);body.alpha=1;next.alpha=0}});gsap.fromTo(miller.scale,{x:1.04,y:.95},{x:1,y:1,duration:.5,ease:'elastic.out(1,.55)'})}
function fresh(){const s=new Sprite(openT);s.anchor.set(.5,1);s.position.set(...P.sack);s.k=P.big/openT.height;s.scale.set(0);spot.addChild(s);gsap.to(s.scale,{x:s.k*.9,y:s.k*.84,duration:.32,ease:'back.out(2)'});sack=s;S.fill=0}
function change(){   // the full sack hops onto the pile, an empty one stands there at once, so nobody has to wait for the picture
 const s=sack,[x,y]=P.pile[stack.length%P.pile.length],x0=s.x,y0=s.y,p={u:0},k=P.big*.94/fullT.height;gsap.killTweensOf(s.scale);s.texture=fullT;s.scale.set(k);pile.addChild(s);stack.push(s);pose('carry');for(let i=0;i<12;i++)soft(flour.add({x:x0+rnd(30,-30),y:y0-P.big*.8,vx:rnd(60,-60),vy:-rnd(70,10),ay:50,drag:1.4,life:rnd(1.3,.6),size:rnd(60,22),tint:0xfff4e0,alpha:.4,grow:.7}));gsap.to(p,{u:1,duration:.62,ease:'power1.inOut',onUpdate(){s.x=mix(x0,x,p.u);s.y=mix(y0,y,p.u)-Math.sin(p.u*Math.PI)*P.hop;s.rotation=Math.sin(p.u*Math.PI)*.16},onComplete(){s.rotation=0;gsap.fromTo(s.scale,{y:k*.88},{y:k,duration:.4,ease:'elastic.out(1,.5)'});if(mood==='carry')pose('wait')}});fresh()
}
function cloud(n=70){for(let i=0;i<n;i++)soft(flour.add({x:P.sack[0]+rnd(60,-60),y:P.sack[1]-P.big*rnd(1.1,.3),vx:rnd(190,-190),vy:rnd(-10,-190),ay:26,drag:1.2,life:rnd(3.2,1.3),size:rnd(150,40),tint:0xfff6e8,alpha:.27,grow:.9}))}
app.ticker.add(k=>{
 const dt=Math.min(.05,k.deltaMS/1000),L=voice.live,go=S.on&&L.speaking;T+=dt;const aim=go?.55+1.5*L.level:.05;S.w=mix(S.w,aim*(S.hurry||1),1-Math.exp(-dt*(go?3.2:1.1)));wheel.rotation-=S.w*dt;shade.rotation=wheel.rotation;const flow=clamp(S.w/1.1)
 lamp.alpha=.26+.05*Math.sin(T*1.7)+.03*Math.sin(T*8.3);body.scale.y=next.scale.y=P.tall/body.texture.height*(1+Math.sin(T*1.9)*.006);cam.x=Math.sin(T*.13)*5;cam.fx=app.screen.width<app.screen.height?P.see||W/2:W/2
 S.flow=mix(S.flow||0,go?1:.16,1-Math.exp(-dt*(go?6:1.6)));stream.clear();for(const [w,al] of [[30,.1],[20,.13],[10,.12]]){for(let i=0;i<=24;i++){const q=way(i/24,1);i?stream.lineTo(...q):stream.moveTo(...q)}stream.stroke({width:w*(.35+.65*S.flow),color:0xa7cdec,alpha:al*(.4+S.flow),cap:'round',join:'round'})}for(const d of drops){d.u=(d.u+dt*d.v*(.55+.45*S.flow))%1;const e=Math.sin(Math.PI*Math.min(1,d.u/.94)),al=d.a*(.3+.8*S.flow)*Math.min(1,e*2.4);if(al<.03||d.w>1+2.4*S.flow)continue;const n=6;for(let i=0;i<=n;i++){const q=way(Math.min(1,d.u+d.l*i/n),d.o);i?stream.lineTo(...q):stream.moveTo(...q)}stream.stroke({width:d.w,color:d.c,alpha:al,cap:'round'})}
 emit+=dt*(4+S.flow*95);while(emit>1){emit--;const left=rnd(1)<.7;soft(water.add({x:ax-P.r*(left?rnd(.98,.6):rnd(.5,-.4)),y:P.stream+rnd(8,-8),vx:rnd(70,-70)*S.flow,vy:-rnd(170,30)*S.flow,ay:340,drag:.4,life:rnd(.9,.4),size:rnd(26,7),tint:0xe6f3ff,alpha:.25+.5*S.flow}))}
 if(go&&sack){S.fill+=dt*.55;const f=clamp(S.fill,0,1.25);sack.scale.set(sack.k*(.9+.1*f),sack.k*(.84+.17*f));emitF+=dt*46;while(emitF>1){emitF--;soft(flour.add({x:P.sack[0]+rnd(20,-20),y:P.sack[1]-P.big*.86,vx:rnd(46,-46),vy:-rnd(50,10),ay:60,drag:1.6,life:rnd(1,.5),size:rnd(34,12),tint:0xfff4e0,alpha:.4,grow:.8}))}}
 S.pour=mix(S.pour||0,go&&sack?1:0,1-Math.exp(-dt*(go?15:10)));pour.clear();if(S.pour>.03){const [x0,y0]=P.chute,x1=P.sack[0],y1=P.sack[1]-P.big*.72,m=(y0+y1)/2;[[17,0xdcc39c,.55],[12,0xf5e4c8,.85],[6,0xfffaf0,1]].forEach(([w,c,al],i)=>{const k=w*S.pour*(.9+.1*Math.sin(T*37+i*2)),j=Math.sin(T*23+i)*1.4;pour.moveTo(x0-k,y0).bezierCurveTo(x0-k,m,x1-k*.8+j,m,x1-k*.75+j,y1).lineTo(x1+k*.75+j,y1).bezierCurveTo(x1+k*.8+j,m,x0+k,m,x0+k,y0).closePath().fill({color:c,alpha:al*Math.min(1,S.pour*1.6)})})}
 if(Math.random()<dt*1.3)behind.add({x:rnd(W),y:rnd(700,480),vx:rnd(8,-8),vy:rnd(-3,-10),life:rnd(6,3),size:rnd(9,4),tint:0xffe0a0,tw:rnd(5,2),alpha:.7})
 behind.tick(dt);water.tick(dt);flour.tick(dt)
 const w=app.screen.width,h=app.screen.height;far.visible=h>H*world.scale.y;far.position.set(w/2,h/2);far.scale.set(1.5*Math.max(w/64,h/36));const s=world.scale.x,b=$('#bubble'),x0=world.position.x+P.bubble[0]*s,x1=Math.max(12,Math.min(x0,innerWidth-b.offsetWidth-18));b.style.left=x1+'px';b.style.setProperty('--t',clamp(38+x0-x1,24,Math.max(24,b.offsetWidth-72))+'px');b.style.top=Math.max(14,world.position.y+P.bubble[1]*s-b.offsetHeight)+'px';$('#card').style.setProperty('--v',go?L.level.toFixed(2):0)
})
function bubble(text,sub){const b=$('#bubble');b.classList.remove('on');if(!text)return;setTimeout(()=>{b.innerHTML='';const e=document.createElement('b');e.textContent=text;b.append(e);if(sub){const s=document.createElement('span');s.textContent=sub;b.append(s)}b.classList.add('on')},170)}
function say(t,small=''){const e=$('#say');e.innerHTML='';e.append(t);if(small){const s=document.createElement('small');s.textContent=small;e.append(s)}e.classList.toggle('off',!t)}
function buttons(list){const r=$('#row');r.innerHTML='';r.classList.remove('off');return new Promise(res=>{for(const [label,value,quiet] of list){const b=document.createElement('button');b.className='btn'+(quiet?' quiet':'');b.textContent=label;b.onclick=()=>{r.classList.add('off');r.innerHTML='';res(value)};r.append(b)}r.querySelector('button').focus({preventScroll:true})})}
function card(r){window.phoniaSign?.('start','🎙️ Langsam sprechen · beim Sack ⏸️ Pause');const c=$('#card');c.innerHTML='<p>'+r.parts.map((t,i)=>(i?'<img src="img/sack_full.webp" alt="Pause">':'')+`<b>${t}</b>`).join('')+'</p><small>Bei jedem Sack kurz warten.</small>';c.classList.remove('off');mark()}
function mark(){const n=S.segs.length;document.querySelectorAll('#card b').forEach((e,i)=>{e.classList.toggle('ok',i<n);e.classList.toggle('now',i===n&&S.on)});document.querySelectorAll('#card img').forEach((e,i)=>e.classList.toggle('ok',i<n&&(i<n-1||S.cur!==null||S.quiet>=GAP)))}
voice.on(l=>{   // cuts what is said into parts
 if(!S.on)return;const dt=512/voice.rate;if(l.speaking)S.loud=Math.max(S.loud,l.db)
 if(l.speaking&&l.db>S.loud-BELOW){S.quiet=0;S.cur??={a:l.t,act:0};S.cur.act+=dt;S.cur.b=l.t}
 else{S.quiet+=dt;if(S.cur&&S.quiet>=GAP){const c=S.cur;S.cur=null;if(c.act>.15){S.segs.push(c);change();mark()}}}
})
function clear(n){for(const s of stack.splice(n))gsap.to(s,{alpha:0,duration:.4,onComplete(){s.destroy()}})}
async function speak(r){   // one attempt: until the sentence is over or nothing comes
 Object.assign(S,{segs:[],cur:null,quiet:0,loud:-60,on:true,hurry:1,want:r.parts.length});mark();$('#card').classList.add('turn');const t0=performance.now(),said=()=>S.segs.reduce((a,s)=>a+s.b-s.a,0),speed=()=>S.segs.length?r.n/said():0;let hint=false,more=false
 while(true){
  await sleep(50);const n=S.segs.length,t=(performance.now()-t0)/1000,half=speed()>WHOLE   // half: far too little speech for the whole sentence, somebody is still thinking or reading
  if(more&&S.cur){more=false;bubble()}
  if(n&&!S.cur){if(half){if(S.quiet>2.2&&!more){more=true;bubble('Und weiter?','Lass dir Zeit.')}if(S.quiet>8)break}else if(S.quiet>(n<S.want?1.9:speed()>FAST?1.6:.95))break}
  if(!n&&!S.cur&&S.quiet>7&&!hint){hint=true;bubble('Ich höre dich noch nicht.','Etwas lauter oder näher ans Mikrofon.')}
  if(t>30||!n&&!S.cur&&t>15)break
 }
 S.on=false;$('#card').classList.remove('turn');const n=S.segs.length,rate=speed(),pauses=S.segs.slice(1).map((s,i)=>+(s.a-S.segs[i].b).toFixed(2));return {n,rate:+rate.toFixed(1),pauses,kind:!n?'still':rate>WHOLE?'halb':n<S.want?'ohne_pause':n>S.want?'zu_oft':rate>FAST?'schnell':'gut'}
}
async function round(r,i){
 const base=stack.length;for(let tries=0;tries<4;tries++){
  clear(base);pose('wait');if(!sack)fresh();card(r);if(!tries)bubble(r.ask,'Sprich langsam mit dem Rad.');if(demo)setTimeout(()=>{bubble();voice.play(`samples/${i===1&&!tries&&Q.get('falsch')?'muehle_brot_'+Q.get('falsch'):r.demo}.wav`)},1500)
  const a=await speak(r);window.PHONIA={last:{...a,status:'ok'}};{const rs=a.kind==='gut'?Math.min(98,Math.round(95-Math.max(0,a.rate-4.8)*6)):(a.kind==='schnell'||a.kind==='ohne_pause')?54:32;recordAttempt({scene:'muehle',title:'Mühle: '+r.parts[0]+' …',score:rs,axes:{rhythmus:rs,lautstaerke:86},chips:[['Säcke',a.n+' / '+r.parts.length],['Tempo',a.rate+' Silb./s'],['Pausen',a.pauses.length?a.pauses.map(p=>p+'s').join(', '):'0']],hint:a.kind==='gut'?'Ruhiges Sprechtempo und klare Pausen.':'Bei jedem Sack-Zeichen kurz warten (>= 0.38 s).',formula:'Pausendauer >= 0.38 s (-20 dB) und Artikulationsrate <= 6.5 Silben/s',audioUrl:demo?`samples/${r.demo}.wav`:null})}if(a.kind==='gut'){add();pose('happy');bubble(r.ok,i?'Morgen gibt es frische Brötchen.':'Schön ruhig gesprochen.');flour.burst(P.beaver[0],P.beaver[1]-P.tall*.7,40,{tint:0xffdf9a});await sleep(3000);bubble();return}
  if(a.kind==='ohne_pause'){pose('dusty');cloud();bubble('Hoppla, der Sack!','Kurz warten, dann kann ich ihn wechseln.')}
  else if(a.kind==='schnell'){S.hurry=2.6;S.w=5;pose('dusty');cloud(30);bubble('Das Rad rast ja!','Etwas ruhiger, bitte.')}
  else if(a.kind==='halb')bubble('Da fehlt noch etwas.','Bitte den ganzen Satz.')
  else if(a.kind==='zu_oft')bubble('So viele Säcke habe ich nicht.','Jeden Teil in einem Zug.')
  else bubble('Ich habe noch nichts gehört.','Bitte noch einmal.')
  await sleep(3400);bubble()
 }
}
async function game(){
 fresh();say('Die Mühle','Deine Stimme dreht das Rad. Sie bleibt auf diesem Gerät.');setTimeout(()=>$('.veil').classList.add('gone'),200)
 if(!Q.has('auto'))await buttons([[demo?'Beispielstimme starten':'Mahlen',1]]);try{await voice.start({mic:!demo})}catch(e){say('Kein Mikrofon','Bitte den Zugriff auf das Mikrofon erlauben und noch einmal starten.');await buttons([['Noch einmal',1]]);return location.reload()}
 say('');for(const [i,r] of ROUNDS.entries())await round(r,i);$('#card').classList.add('off');await voice.stop();bubble('Danke. Bis morgen!')
 const x=await buttons([['Ins Dorf','index'],['Noch einmal mahlen','',true],['Zum Ballon','ballon',true]]);if(x)location.href={index:'index.html',ballon:'ballon.html'}[x]+(demo?'?demo':'');else location.reload()
}
window.G={app,S,P,pose,change,cloud,voice,wheel,cam};game()
