// The shop: the badger hands over what he understood. Voice flows to his ear as golden dust, loudness decides how far he has to lean in.
import {stage,Assets,Container,Sprite,Graphics,MeshPlane,glowTexture,glow,Sparks,clamp,mix,rnd} from './stage.js'
import {Voice,ask} from './voice.js'
import {add} from './licht.js'
import {pictures,ready} from './server.js'
import {mountVillageHUD,recordAttempt} from './auswertung.js'
mountVillageHUD('laden')
const Q=new URLSearchParams(location.search),demo=Q.has('demo');if(self!==top){document.body.classList.add('frame');addEventListener('keydown',e=>{const d={ArrowRight:1,PageDown:1,ArrowLeft:-1,PageUp:-1}[e.key];if(d)parent.postMessage({phonia:d},location.origin)})}
const $=s=>document.querySelector(s),sleep=ms=>new Promise(r=>setTimeout(r,ms)),{app,world,cam,W,H}=await stage()
const files=await pictures(),has=f=>files.includes(f),POSES=['bag','idle','listen','cup','till','puzzled','happy'],tex={},pic=n=>['webp','jpg','png'].map(e=>n+'.'+e).find(has)
await Promise.all(POSES.map(async p=>{const f=pic('shop_'+p);if(f)tex[p]=await Assets.load('img/'+f)}));if(!tex.bag)tex.bag=await Assets.load('img/konzept_laden.jpg')
const shut={};await Promise.all(POSES.map(async p=>{const f=pic('shop_'+p+'_blink');if(f)shut[p]=await Assets.load('img/'+f)}))
const cut={},room=has('shop_empty.jpg')?await Assets.load('img/shop_empty.jpg'):null;if(room)await Promise.all(POSES.map(async p=>{if(has('badger_'+p+'.webp'))cut[p]=await Assets.load('img/badger_'+p+'.webp')}))
const near={idle:['happy','listen','bag'],listen:['idle','bag'],cup:['bag'],till:['bag'],puzzled:['idle','listen','bag'],happy:['idle','bag']};for(const p of POSES)if(!tex[p])tex[p]=near[p].map(n=>tex[n]).find(Boolean)||tex.bag
const EAR=JSON.parse(await (await fetch('js/laden_orte.json')).text()),THINGS={Tasse:{pose:'cup',art:'Eine Tasse',item:'item_cup',card:'karte_tasse'},Tasche:{pose:'bag',art:'Eine Tasche',item:'item_bag',card:'karte_tasche'},Kasse:{pose:'till',art:'Die Kasse',item:'item_till',card:'karte_kasse'}}
const HINT={'Tasse<Tasche':'Für das ss die Lippen breit lassen, wie bei einem Lächeln.','Tasche<Tasse':'Für das sch die Lippen nach vorn, wie bei „schhh, leise“.','Kasse<Tasse':'Das K entsteht weit hinten, das T vorn an den Zähnen.','Tasse<Kasse':'Das T entsteht vorn an den Zähnen, das K weit hinten.','Kasse<Tasche':'Vorn ein K, in der Mitte ein ss mit breiten Lippen.','Tasche<Kasse':'Vorn ein T, in der Mitte ein sch mit runden Lippen.'}
const G=glowTexture(),back=new Container(),voice=new Voice();world.addChild(back)
const NX=29,NY=17,frame=t=>{const m=new MeshPlane({texture:t,verticesX:NX,verticesY:NY});m.scale.set(W/t.width);m.b=m.geometry.getBuffer('aPosition');m.r=Float32Array.from(m.b.data);m.k=t.width/W;m.open=t;return m}
let hold=false,now=frame(tex.idle),name='idle',T=0,lean=0,wantLean=0,lev=0,flow=0,turn=false;back.addChild(now);const old=[]
const motes=new Sparks(world,G,160),things=new Container(),dust=new Sparks(world,G,520);world.addChild(things)
const basket=new Container(),inside=new Container();if(has('basket.png')){const put=async f=>{const s=new Sprite(await Assets.load('img/'+f));s.anchor.set(.5,.95);s.width=236;s.scale.y=s.scale.x;return s},sh=new Sprite(glowTexture([[0,'rgba(38,18,4,.85)'],[.55,'rgba(38,18,4,.42)'],[1,'rgba(38,18,4,0)']]));sh.anchor.set(.5);sh.width=330;sh.height=62;sh.position.set(14,-6);basket.addChild(sh,await put('basket.png'),inside,await put('basket_front.png'));basket.position.set(1136,676);world.addChildAt(basket,1)}
// Two ways to change: a quick nod for a new gesture, ducking behind the counter when he fetches or puts away a thing
const HOLD=['cup','bag','till'],EDGE=577;let dip=0,going=Promise.resolve()
function swap(p,d,then){const n=frame(tex[p]);n.alpha=0;back.addChild(n);const o=now;now=n;old.push(o);return new Promise(r=>gsap.to(n,{alpha:1,duration:d,ease:'sine.inOut',onComplete(){back.removeChild(o);old.splice(old.indexOf(o),1);o.destroy();then?.();r()}}))}
function pose(p,{duck=HOLD.includes(p)!==HOLD.includes(name)}={}){if(p===name)return going;const from=name;name=p;return going=going.then(()=>duck&&room&&cut[from]&&cut[p]?fetchIt(from,p):nod(p))}
async function nod(p){const q={v:0};await gsap.to(q,{v:1,duration:.09,ease:'power2.in',onUpdate(){dip=q.v}});const s=swap(p,.11);gsap.to(q,{v:0,duration:.42,delay:.05,ease:'back.out(1.8)',onUpdate(){dip=q.v}});await s}
async function fetchIt(from,p){
 const box=new Container(),r=new Sprite(room),body=new Container(),m=new Graphics().rect(-40,-200,W+80,EDGE+200).fill(0xffffff),b=new Sprite(cut[from]),k=W/room.width,paws=new Sprite(tex[from]),pm=new Graphics().rect(0,EDGE,W,H-EDGE).fill(0xffffff)
 r.scale.set(k);paws.scale.set(W/tex[from].width);paws.mask=pm;b.scale.set(k);b.anchor.set(.5,1);b.position.set(425+b.width/2,EDGE);const wide=b.scale.x,tall=b.scale.y;body.addChild(b);body.mask=m;box.addChild(r,m,body,pm,paws);back.addChild(box);gsap.to(paws,{alpha:0,duration:.14})
 await gsap.to(b.scale,{y:tall*1.03,x:wide*.99,duration:.1,ease:'sine.out'});await gsap.to(b,{y:EDGE+540,duration:.27,ease:'power2.in'});b.texture=cut[p];await sleep(230);b.scale.set(wide*.97,tall*1.05)
 await gsap.to(b,{y:EDGE,duration:.34,ease:'power3.out'});await gsap.to(b.scale,{x:wide,y:tall,duration:.32,ease:'back.out(2.2)'});await swap(p,.12,()=>{back.removeChild(box);box.destroy({children:true})})}
let blinkAt=2.5;function blink(){const c=shut[name],m=now;if(c&&m&&tex[name]===m.texture){m.texture=c;setTimeout(()=>{if(!m.destroyed)m.texture=m.open},135)}blinkAt=T+rnd(5.2,2.6)}
function warp(m){const D=m.b.data,R=m.r,k=m.k,br=Math.sin(T*1.55),sw=Math.sin(T*.62);for(let i=0;i<D.length;i+=2){const x=R[i]/k,y=R[i+1]/k,g=Math.exp(-(((x-612)/215)**2+((y-330)/210)**2)),h=Math.exp(-(((x-605)/150)**2+((y-215)/120)**2)),cut=clamp((575-y)/60);let X=x,Y=y
  X+=((x-612)*.13*lean*g+sw*2.4*h+(x-612)*.008*br*g)*cut;Y+=((y-560)*.13*lean*g-br*1.9*g+(x-605)*.012*sw*h+dip*13*g)*cut;D[i]=X*k;D[i+1]=Y*k}m.b.update()}
app.ticker.add(t=>{const dt=Math.min(.05,t.deltaMS/1000),L=voice.live;T+=dt;lev=mix(lev,L.speaking?L.level:0,1-Math.exp(-dt*(L.speaking?16:5)));if(turn&&L.speaking&&!hold)wantLean=clamp((.36-L.level)/.3)*.8;lean=mix(lean,wantLean,1-Math.exp(-dt*(turn?7:5)));warp(now);old.forEach(warp);if(T>blinkAt)blink()
 cam.x=Math.sin(T*.17)*7;cam.y=Math.sin(T*.13)*3-lean*6;cam.z=1.015+lean*.05+Math.sin(T*.1)*.004;cam.fx=W/2;cam.fy=H/2
 if(Math.random()<dt*7)motes.add({x:rnd(560,60),y:rnd(560,90),vx:rnd(9,-3),vy:rnd(5,-7),life:rnd(8,4),size:rnd(7,3),tint:0xffe3b0,alpha:.55,tw:rnd(4,1)})
 if(turn&&L.speaking&&lev>.04){flow+=dt*(30+lev*190);const e=EAR[name]||EAR.idle,st=L.hz?clamp(12*Math.log2(L.hz/170),-9,14):0;while(flow>1){flow--;const x0=672+rnd(90,-90),y0=690+rnd(12,-12),mx=mix(x0,e[0],.45)+rnd(130,-130),my=430-st*9+rnd(60,-60),ex=e[0]+rnd(14,-14),ey=e[1]+rnd(14,-14);dust.add({path:u=>[(1-u)*(1-u)*x0+2*u*(1-u)*mx+u*u*ex,(1-u)*(1-u)*y0+2*u*(1-u)*my+u*u*ey],life:rnd(1.05,.7),size:rnd(17,6)*(.7+lev*.9),tint:st>4?0xfff0c0:0xffcf80,tw:12})}}
 $('#card').style.setProperty('--v',lev.toFixed(3));motes.tick(dt);dust.tick(dt)
 const s=world.scale.x,b=$('#bubble'),p=EAR.bubble[name]||EAR.bubble.alle;b.style.left=Math.min(world.position.x+p[0]*s,innerWidth-b.offsetWidth-18)+'px';b.style.top=Math.max(14,world.position.y+p[1]*s-b.offsetHeight-(innerWidth<innerHeight?58:0))+'px'
})
const picture=w=>{const t=THINGS[w],f=pic(t.item)||pic(t.card);return f?'img/'+f:null}
function bubble(o){const b=$('#bubble');b.classList.remove('on');if(!o)return;setTimeout(()=>{b.innerHTML='';if(o.dots)b.innerHTML='<div class="dots"><i></i><i></i><i></i></div>';if(o.pic&&picture(o.pic)){const i=new Image();i.src=picture(o.pic);i.alt='';b.append(i)}if(o.text){const e=document.createElement('b');e.textContent=o.text;b.append(e)}if(o.sub){const e=document.createElement('span');e.textContent=o.sub;b.append(e)}b.classList.add('on')},170)}
function card(w,tip){window.phoniaSign?.(w,tip||undefined);const c=$('#card');c.innerHTML='';const f=pic(THINGS[w].item)||pic(THINGS[w].card);if(f){const i=new Image();i.src='img/'+f;i.alt='';c.append(i)}const d=document.createElement('div'),b=document.createElement('b'),s=document.createElement('small');b.textContent=w;s.textContent=tip||'Sag dem Dachs, was du möchtest.';d.append(b,s);c.append(d);c.classList.remove('off')}
function say(t,small=''){const e=$('#say');e.innerHTML='';e.append(t);if(small){const s=document.createElement('small');s.textContent=small;e.append(s)}e.classList.toggle('off',!t)}
function buttons(list){const r=$('#row');r.innerHTML='';r.classList.remove('off');return new Promise(res=>{for(const [label,value,quiet] of list){const b=document.createElement('button');b.className='btn'+(quiet?' quiet':'');b.textContent=label;b.onclick=()=>{r.classList.add('off');r.innerHTML='';res(value)};r.append(b)}r.querySelector('button').focus({preventScroll:true})})}
const SPOT={Tasse:[-44,-142,72],Tasche:[34,-138,98]}
async function hand(w){const a=EAR.hand[w];dust.burst(a[0],a[1],46,{tint:0xffd98f});if(!SPOT[w]||!has(THINGS[w].item+'.png')){await sleep(500);await pose('happy');await sleep(600);return}
 const s=new Sprite(await Assets.load('img/'+THINGS[w].item+'.png')),[ox,oy,hh]=SPOT[w],p={u:0},big=w==='Tasse'?118:176;s.anchor.set(.5);s.height=big;s.scale.x=s.scale.y;const k=s.scale.x;s.position.set(...a);s.alpha=0;things.addChild(s);gsap.to(s,{alpha:1,duration:.18});pose('happy',{duck:false})
 const x1=basket.position.x+ox,y1=basket.position.y+oy;await gsap.to(p,{u:1,duration:1.05,ease:'power1.inOut',onUpdate(){const u=p.u;s.position.set(mix(a[0],x1,u),mix(a[1],y1-60,u)-Math.sin(u*Math.PI)*105);s.rotation=Math.sin(u*Math.PI)*.2;s.scale.set(k*mix(1,hh/big,u))}})
 things.removeChild(s);s.position.set(ox,oy-60);s.rotation=0;inside.addChild(s);await gsap.to(s,{y:oy+16,duration:.34,ease:'power2.in'});gsap.fromTo(basket.scale,{x:1.05,y:.94},{x:1,y:1,duration:.7,ease:'elastic.out(1,.45)'});dust.burst(x1,y1-20,26,{tint:0xffe3a6});await sleep(420)}
const OPT=Object.keys(THINGS),SAMPLE={Tasse:'samples/tasse.wav',Tasche:'samples/tasche.wav',Kasse:'samples/kasse.wav'}
async function wish(w,open,n){
 document.querySelectorAll('.list span').forEach((e,i)=>e.classList.toggle('now',i===n));pose('idle');bubble({text:open});await sleep(900);card(w);let tries=0,unsure=0,soft=0
 while(true){
  await sleep(500);await pose('listen');turn=true;$('#card').classList.add('turn');const lv=[],off=voice.on(l=>{if(l.speaking)lv.push(l.level)});const rec=voice.listen({max:3.5,silence:.55,wait:14})
  if(demo)setTimeout(()=>{bubble();voice.play(SAMPLE[Q.get('falsch')===w&&!tries?(w==='Tasse'?'Tasche':'Tasse'):w])},900)
  const r=await rec;off();turn=false;hold=false;$('#card').classList.remove('turn');wantLean=0;const mid=[...lv].sort((x,y)=>x-y)[lv.length>>1]||0;if(r.why==='abbruch')return
  if(r.why!=='ok'){pose('listen');bubble({text:'Ich höre noch nichts.',sub:'Bitte noch einmal.'});await sleep(1300);continue}
  bubble({dots:1});const t0=performance.now(),a=await ask('api/wort?options='+encodeURIComponent(OPT.join(',')),r.wav);window.PHONIA={last:a,wish:w};await sleep(Math.max(0,750-(performance.now()-t0)))
  if(a.status==='ok'){const pw=Math.round(a.p?.[w]??(a.heard===w?92:34));recordAttempt({scene:'laden',title:'Laden: '+w,score:pw,axes:{laute:pw,lautstaerke:Math.min(98,Math.round(45+mid*130))},chips:[['Verstanden',a.heard||'–'],['Zielnähe',pw+'%'],['Laute',a.heard_sounds||'–']],hint:a.heard===w?'Deutlich artikuliert und sicher erkannt.':(HINT[w+'<'+a.heard]||'Sprich den Ziellaut ruhig noch einmal.'),formula:'Zielwahrscheinlichkeit p('+w+') gegenüber Nachbarlauten',blob:r.wav})}
  if(mid<.17&&soft<3&&a.status!=='zu_laut'&&!(a.status==='ok'&&a.heard===w&&a.sure)){soft++;hold=true;wantLean=1;pose('listen');window.phoniaSign?.('lauter');bubble({text:'Etwas lauter, bitte.'});await sleep(1500);continue}
  if(a.status!=='ok'){pose('puzzled');bubble(a.status==='zu_laut'?{text:'Oh, das war laut.',sub:'Etwas mehr Abstand hilft.'}:a.status==='kurz'||a.status==='still'?{text:'Das war sehr kurz.',sub:'Noch einmal, ganz in Ruhe.'}:{text:'Das kenne ich nicht.',sub:'Noch einmal, bitte.'});await sleep(2100);if(++tries>=4)return;continue}
  if(a.heard!==w&&(!a.sure||(a.p?.[a.heard]??100)<85)){const hTip=HINT[w+'<'+a.heard]||'Sprich die Laute ruhig und deutlich.';pose('puzzled');card(w,hTip);window.phoniaSign?.('nochmal',hTip);bubble({text:w+' oder '+a.heard+'?',sub:hTip});await sleep(2400);if(++tries>=4)return;continue}
  const t=THINGS[a.heard];bubble();await sleep(180);await pose(t.pose);dust.burst(...EAR.hand[a.heard],22,{tint:0xffd98f})
  if(a.heard===w&&(a.sure||unsure)){bubble({text:w==='Kasse'?'Gern. Hier ist die Kasse.':t.art+'. Bitte sehr!'});await sleep(1500);await hand(w);document.querySelectorAll('.list span')[n]?.classList.add('ok');add();bubble();$('#card').classList.add('off');await sleep(500);return true}
  if(a.heard===w){unsure++;bubble({text:t.art+'?',sub:'Sag es bitte noch einmal.'});await sleep(1900);continue}
  bubble({text:t.art+'?'});$('#card').classList.add('nope');await sleep(1500);card(w,HINT[w+'<'+a.heard]);$('#card').classList.remove('nope');await sleep(1500);if(++tries>=4){bubble({text:'Das üben wir morgen weiter.'});await sleep(1600);return}
 }
}
async function game(){
 const d=demo?'?demo':'';if(!await ready()){$('.veil').classList.add('gone');say('Der Laden hat noch zu','Hier hört ein großes Sprachmodell zu, das braucht einen eigenen Rechner.');return location.href=(await buttons([['Zum Ballon','ballon.html'],['Ins Dorf','index.html',true]]))+d}
 $('.list').innerHTML=OPT.map(w=>`<span>${w}</span>`).join('');say('Der Laden','Du bekommst, was du sagst.');setTimeout(()=>$('.veil').classList.add('gone'),200)
 if(!Q.has('auto'))await buttons([[demo?'Beispielstimme starten':'Eintreten',1]]);try{await voice.start({mic:!demo})}catch(e){say('Kein Mikrofon','Bitte den Zugriff auf das Mikrofon erlauben und noch einmal starten.');await buttons([['Noch einmal',1]]);return game()}
 say('');$('.list').classList.remove('off');await wish('Tasse','Guten Tag! Was darf es sein?',0);await wish('Tasche','Noch etwas?',1);await wish('Kasse','Möchtest du zahlen?',2);pose('happy');bubble({text:'Danke. Bis bald!'});await voice.stop();dust.burst(612,330,70,{tint:0xffdf9a});await sleep(1700)
 const x=await buttons([['Ins Dorf','dorf'],['Noch einmal einkaufen','nochmal',true],['Zum Ballon','ballon',true]]);if(x==='dorf')location.href='index.html'+(demo?'?demo':'');else if(x==='ballon')location.href='ballon.html'+(demo?'?demo':'');else location.reload()
}
window.G={app,voice,pose,poses:()=>Object.keys(tex),wish,B:{get mode(){return name},x:0,y:0}};game()
