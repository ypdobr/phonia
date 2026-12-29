// The photo studio: the fox photographs what your lips say. Round lips give the door (Tür), broad lips give the deer (Tier). Camera picture and voice stay on this device.
import {stage,Assets,Container,Sprite,Graphics,Texture,glowTexture,glow,Sparks,clamp,mix,rnd} from './stage.js'
import {Voice} from './voice.js'
import {Lips,roundness,shape} from './lippen.js'
import {add} from './licht.js'
import {mountVillageHUD,recordAttempt} from './auswertung.js'
mountVillageHUD('studio')
const Q=new URLSearchParams(location.search),demo=Q.has('demo');if(self!==top){document.body.classList.add('frame');addEventListener('keydown',e=>{const d={ArrowRight:1,PageDown:1,ArrowLeft:-1,PageUp:-1}[e.key];if(d)parent.postMessage({phonia:d},location.origin)})}
const $=s=>document.querySelector(s),sleep=ms=>new Promise(r=>setTimeout(r,ms)),{app,world,cam,W,H}=await stage(1344,756,'#2a1c12')
// Word pairs that differ only in the shape of the lips
const WORDS={Tür:{lips:'rund',other:'Tier',art:'Eine Tür. Sehr schön!',ask:'Eine Tür?',tip:'Für das ü die Lippen rund machen.',pic:'tuer'},Tier:{lips:'breit',other:'Tür',art:'Ein Tier. Wunderbar!',ask:'Ein Tier?',tip:'Für das i die Lippen breit lassen, wie bei einem Lächeln.',pic:'tier'},
 lösen:{lips:'rund',other:'lesen',art:'Den Knoten lösen. Fertig!',ask:'Den Knoten lösen?',tip:'Für das ö die Lippen rund machen.',pic:'loesen'},lesen:{lips:'breit',other:'lösen',art:'Ein Buch zum Lesen. Fertig!',ask:'Ein Buch lesen?',tip:'Für das e die Lippen breit lassen.',pic:'lesen'}}
const P={fox:[668,146],tall:600,lens:[290,521],head:[700,250],pegs:[[454,96],[609,117],[766,121],[1087,83]],bubble:[1010,232]},K=P.tall/1281,LX=P.fox[0]+P.lens[0]*P.tall/1536,LY=P.fox[1]+P.lens[1]*P.tall/1536
const names=['wait','snap','think','happy'],tex={},[back,blur]=await Promise.all(['studio_back.jpg','studio_blur.jpg'].map(f=>Assets.load('img/'+f)));await Promise.all(names.map(async n=>{tex[n]=await Assets.load(`img/fox_${n}.webp`)}));const pic={};await Promise.all(Object.entries(WORDS).map(async([w,o])=>{const i=new Image();i.src=`img/photo_${o.pic}.jpg`;await i.decode();pic[w]=i}));await document.fonts.load('600 50px Fraunces')
const G=glowTexture(),room=new Sprite(back);room.width=W;room.height=H;world.addChild(room);cam.min=700;const far=new Sprite(blur);far.anchor.set(.5);far.tint=0xcab9a4;app.stage.addChildAt(far,0)
const lamp=glow(G,430,.3,0xffc070);lamp.position.set(1172,196);world.addChild(lamp);const line=new Container();world.addChild(line);const motes=new Sparks(world,G,140)
const shadow=new Sprite(glowTexture([[0,'rgba(24,10,2,.8)'],[.55,'rgba(24,10,2,.36)'],[1,'rgba(24,10,2,0)']]));shadow.anchor.set(.5);shadow.position.set(P.fox[0]+206,P.fox[1]+588);shadow.width=460;shadow.height=56;world.addChild(shadow)
const fox=new Container(),body=new Sprite(tex.wait),next=new Sprite(tex.wait);for(const s of [body,next]){s.scale.set(K);s.anchor.set(0,1);fox.addChild(s)}next.alpha=0;fox.position.set(P.fox[0],P.fox[1]+P.tall);world.addChild(fox)
const eye=glow(G,90,0,0xffe2a4);eye.position.set(LX,LY);world.addChild(eye);const front=new Container();world.addChild(front);const sparks=new Sparks(world,G,420),flash=new Graphics().rect(-400,-400,W+800,H+800).fill(0xfffaf0);flash.alpha=0;world.addChild(flash)
let mood='wait',T=0,q=0,turn=false;const voice=new Voice(),lips=new Lips()
function pose(n){if(n===mood)return;mood=n;next.texture=tex[n];next.alpha=0;gsap.killTweensOf([body,next]);gsap.to(next,{alpha:1,duration:.12,onComplete(){body.texture=tex[n];body.alpha=1;next.alpha=0}});gsap.fromTo(fox.scale,{y:.975},{y:1,duration:.5,ease:'elastic.out(1,.55)'})}
app.ticker.add(k=>{
 const dt=Math.min(.05,k.deltaMS/1000),L=voice.live,up=app.screen.width<app.screen.height;T+=dt;const want=lips.w0&&lips.live.seen?clamp(Math.max(lips.live.r/.12,lips.live.p/.5)):0;q=mix(q,want,1-Math.exp(-dt*14))
 lamp.alpha=.24+.04*Math.sin(T*1.3)+.02*Math.sin(T*7.1);body.scale.y=next.scale.y=K*(1+Math.sin(T*1.8)*.0035);cam.x=Math.sin(T*.13)*6;cam.fx=up?800:W/2;eye.alpha=mix(eye.alpha,turn?.5+.35*q:0,1-Math.exp(-dt*8));eye.width=mix(150,104,q);eye.height=mix(56,104,q)
 if(Math.random()<dt*3)motes.add({x:rnd(W),y:rnd(600,120),vx:rnd(8,-8),vy:rnd(4,-6),life:rnd(8,4),size:rnd(8,3),tint:0xffe0a8,alpha:.5,tw:rnd(4,1)});motes.tick(dt);sparks.tick(dt)
 const c=$('#card');c.style.setProperty('--v',turn&&L.speaking?L.level.toFixed(2):0);c.style.setProperty('--q',q.toFixed(3));c.style.setProperty('--a',turn&&lips.live.seen?1:.0)
 const w=app.screen.width,h=app.screen.height;far.visible=h>H*world.scale.y;far.position.set(w/2,h/2);far.scale.set(1.5*Math.max(w/64,h/36));const s=world.scale.x,b=$('#bubble'),x0=world.position.x+(up?905:P.bubble[0])*s,x1=Math.max(12,Math.min(x0,innerWidth-b.offsetWidth-18));b.style.left=x1+'px';b.style.setProperty('--t',clamp(38+x0-x1,24,Math.max(24,b.offsetWidth-72))+'px');b.style.top=Math.max(14,world.position.y+(up?138:P.bubble[1])*s-b.offsetHeight)+'px'
})
function bubble(text,sub){const b=$('#bubble');b.classList.remove('on');if(!text)return;setTimeout(()=>{b.innerHTML='';const e=document.createElement('b');e.textContent=text;b.append(e);if(sub){const s=document.createElement('span');s.textContent=sub;b.append(s)}b.classList.add('on')},170)}
function say(t,small=''){const e=$('#say');e.innerHTML='';e.append(t);if(small){const s=document.createElement('small');s.textContent=small;e.append(s)}e.classList.toggle('off',!t)}
function buttons(list){const r=$('#row');r.innerHTML='';r.classList.remove('off');return new Promise(res=>{for(const [label,value,quiet] of list){const b=document.createElement('button');b.className='btn'+(quiet?' quiet':'');b.textContent=label;b.onclick=()=>{r.classList.add('off');r.innerHTML='';res(value)};r.append(b)}r.querySelector('button').focus({preventScroll:true})})}
function card(w,tip){window.phoniaSign?.(w,WORDS[w].lips==='rund'?`📷 Lippen rund ⭕: „${w}“`:`📷 Lippen breit ↔️: „${w}“`);const c=$('#card');c.innerHTML=`<div class="lens"><i class="goal ${WORDS[w].lips}"></i><i class="now"></i></div><div><b>${w}</b><small>${tip||(WORDS[w].lips==='rund'?'Sag es mit runden Lippen.':'Sag es mit breiten Lippen.')}</small></div>`;c.classList.remove('off')}
function photo(w){   // a print with a white border and the word written on it
 const c=document.createElement('canvas');c.width=440;c.height=520;const g=c.getContext('2d');g.fillStyle='#fffaf0';g.fillRect(0,0,440,520);g.drawImage(pic[w],24,24,392,392);g.fillStyle='#3a2a1c';g.font='600 54px Fraunces';g.textAlign='center';g.fillText(w,220,484);const box=new Container(),s=new Sprite(Texture.from(c)),d=new Graphics().rect(24-220,24-260,392,392).fill(0x2a160a);s.anchor.set(.5);const sh=new Graphics().rect(-214,-250,440,520).fill(0x1a0c04);sh.alpha=.28;box.addChild(sh,s,d);box.dark=d;return box}
async function shoot(w){pose('snap');sparks.burst(LX,LY,46,{tint:0xfff0c8});flash.alpha=.92;gsap.to(flash,{alpha:0,duration:.65,ease:'power2.out'});const f=photo(w),up=app.screen.width<app.screen.height,x=up?640:440,y=up?330:372;front.addChild(f);f.position.set(LX,LY);f.scale.set(.08);f.rotation=-.4;gsap.to(f,{x,y,rotation:-.05,duration:.7,ease:'back.out(1.2)'});await gsap.to(f.scale,{x:.72,y:.72,duration:.7,ease:'back.out(1.2)'});await gsap.to(f.dark,{alpha:0,duration:.95,ease:'sine.inOut'});return f}
async function hang(f,n){const [x,y]=P.pegs[n],k=.27;sparks.burst(f.x,f.y,24,{tint:0xffe3a6});gsap.to(f.scale,{x:k,y:k,duration:.8,ease:'power2.inOut'});await gsap.to(f,{x,y:y+58,rotation:[-.05,.04,-.03,.05][n],duration:.8,ease:'power2.inOut'});line.addChild(f);gsap.fromTo(f,{rotation:f.rotation+.12},{rotation:f.rotation,duration:1.6,ease:'elastic.out(1,.3)'})}
async function drop(f){await gsap.to(f,{y:f.y+130,rotation:.35,alpha:0,duration:.6,ease:'power2.in'});f.destroy({children:true})}
function pretend(kind){const t0=performance.now(),id=setInterval(()=>{const u=(performance.now()-t0)/1100;if(u>1){clearInterval(id);lips.take(1,.02,0);return}const a=Math.sin(Math.PI*Math.min(1,u*1.2));lips.take(kind==='rund'?1-.15*a:1+.05*a,.05+.04*a,kind==='rund'?.55*a:0)},33)}   // sample run without a camera
async function watch(){   // one attempt: lips while the voice is heard, a little before it too, because lips move first
 turn=true;$('#card').classList.add('turn');const t0=performance.now(),rows=[];let on=0,quiet=0,h1=false,h2=false,why='ok'
 while(true){await sleep(40);const t=(performance.now()-t0)/1000,sp=voice.live.speaking;if(sp){on||=performance.now();quiet=0}else if(on){quiet+=.04;if(performance.now()-on<220&&quiet>.4){on=0;quiet=0}else if(quiet>.45)break}
  if(!lips.live.seen&&t>1.5&&!h1){h1=true;bubble('Ich sehe dich nicht.','Etwas näher, bitte.')}else if(h1&&lips.live.seen){h1=false;bubble()}
  if(!on&&t>7&&!h2&&!h1){h2=true;bubble('Ich höre dich noch nicht.','Etwas lauter, bitte.')}if(!on&&t>16){why='still';break}if(on&&performance.now()-on>4000)break}
 turn=false;$('#card').classList.remove('turn');if(why!=='ok')return {kind:'still'};const a=lips.last.filter(x=>x.t>=on-260&&x.t<=performance.now()-330),s=roundness(a);return {kind:shape(s),q:s===null?null:+s.toFixed(2),n:a.length}
}
async function order(w,ask,n){
 const o=WORDS[w];pose('wait');bubble(ask);await sleep(900);card(w);let tries=0;
 while(true){
  await sleep(450);pose('wait');if(demo)setTimeout(()=>{const miss=n===0&&!tries&&!Q.has('richtig'),k=miss?o.other:w;bubble();voice.play(`samples/studio_${WORDS[k].pic}.wav`);pretend(WORDS[k].lips)},1000)
  const r=await watch();window.PHONIA={last:r,wish:w};if(r.kind==='still'){bubble('Noch einmal, in Ruhe.');await sleep(1400);if(++tries>3)return;continue}
  {const ls=r.kind===o.lips?Math.min(98,Math.round(84+Math.abs((r.q??.5)-.4)*28)):r.kind==='fast'?66:36;recordAttempt({scene:'studio',title:'Fotostudio: '+w,score:ls,axes:{mundbild:ls},chips:[['Zielform',o.lips],['Erkannt',r.kind],['Rundung q',r.q!==null?r.q:'–']],hint:r.kind===o.lips?'Lippenform klar erkannt.':o.tip,formula:'MediaPipe Face Landmarker: Mundbreite/Augenabstand + Lippenrundung q',audioUrl:demo?`samples/studio_${o.pic}.wav`:null})}
  if(r.kind==='fast'&&tries<3){pose('think');bubble('Fast!',o.lips==='rund'?'Die Lippen noch etwas runder.':'Die Lippen noch etwas breiter.');await sleep(1900);tries++;continue}
  bubble();await sleep(120);const ok=r.kind===o.lips||r.kind==='fast',f=await shoot(ok?w:o.other)
  if(ok){pose('happy');bubble(o.art);await sleep(1350);add();if(n===3)bubble();await hang(f,n);bubble();$('#card').classList.add('off');await sleep(450);return true}
  pose('think');bubble(WORDS[o.other].ask);await sleep(1500);card(w,o.tip);await sleep(1300);await drop(f);if(++tries>3){bubble('Das üben wir morgen weiter.');await sleep(1500);return}bubble('Noch ein Bild?')
 }
}
async function game(){
 const d=demo?'?demo':'';say('Das Fotostudio','Deine Lippen wählen das Bild. Was die Kamera sieht, bleibt auf diesem Gerät.');setTimeout(()=>$('.veil').classList.add('gone'),200)
 if(!Q.has('auto')){const x=await buttons(demo?[['Beispiel starten',1]]:[['Kamera einschalten',1],['Beispiel ansehen',2,true]]);if(x===2)return location.search='?demo&auto'}
 say('Einen Moment','Der Fuchs stellt die Kamera ein.');try{await voice.start({mic:!demo});if(demo)lips.take(1,.02,0);else await lips.start()}catch(e){window.PHONIA={error:String(e)};lips.stop();say('Keine Kamera',/NotAllowed/.test(e?.name)?'Bitte Kamera und Mikrofon erlauben und noch einmal starten.':'Vielleicht benutzt sie gerade ein anderes Programm, zum Beispiel ein Videoanruf.');const x=await buttons([['Noch einmal',1],['Beispiel ansehen',2],['Ins Dorf',3,true]]);if(x===2)return location.search='?demo&auto';if(x===3)return location.href='index.html';return location.reload()}
 say('');bubble('Schau kurz zu mir.','Mund zu, ganz entspannt.');if(demo){lips.w0=1;await sleep(1300)}else{let t=performance.now()+900,seen=0;await sleep(900);while(!lips.rest(t)||performance.now()-t<1300){await sleep(100);if(!lips.live.seen&&performance.now()-t>4000&&!seen){seen=1;bubble('Ich sehe dich noch nicht.','Etwas näher, mit Licht von vorn.')}if(!lips.live.seen)t=Math.max(t,performance.now()-(seen?0:4500))}}
 await order('Tür','Was soll aufs erste Bild?',0);await order('Tier','Und jetzt?',1);await order('lösen','Noch eins!',2);await order('lesen','Das letzte Bild.',3);pose('happy');bubble('Alle Bilder hängen!');lips.stop();await voice.stop();sparks.burst(P.fox[0]+240,240,70,{tint:0xffdf9a});await sleep(2100);bubble()
 const x=await buttons([['Ins Dorf','index.html'],['Noch einmal','',true],['Zum Laden','laden.html',true]]);if(x)location.href=x+d;else location.reload()
}
addEventListener('pagehide',()=>lips.stop());window.G={app,voice,lips,pose,shoot,hang,P};game()
