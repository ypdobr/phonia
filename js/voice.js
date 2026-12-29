// Microphone -> live pitch and loudness for the scenes, recording for the recogniser. Everything stays on this computer.
import {PitchDetector} from '../vendor/pitchy/pitchy.mjs'
export class Voice{
 constructor(){this.listeners=new Set();this.live={hz:null,db:-90,level:0,t:0,speaking:false};this.floor=-58;this.open=false;this.pre=[]}
 on(f){this.listeners.add(f);return()=>this.listeners.delete(f)}
 async start({mic=true}={}){
  if(this.open)return
  if(mic)this.stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:false,channelCount:1}})
  const c=this.context=new AudioContext({latencyHint:'interactive'});await c.resume();await c.audioWorklet.addModule('js/recorder.js')
  this.rate=c.sampleRate;const src=this.input=mic?c.createMediaStreamSource(this.stream):c.createGain(),node=this.node=new AudioWorkletNode(c,'recorder',{channelCount:1,channelCountMode:'explicit'});src.connect(node);node.connect(c.destination)
  if(!mic){const k=new ConstantSourceNode(c,{offset:1e-6});k.connect(src);k.start()}   // keeps silence flowing after a sample has ended
  const det=PitchDetector.forFloat32Array(2048),ring=new Float32Array(2048),win=new Float32Array(2048),last=[];let off=0,n=0,quiet=[]
  this.open=true
  node.port.onmessage=e=>{
   const s=e.data.samples;n+=s.length;ring.set(s,off);off=(off+512)%2048;win.set(ring.subarray(off));win.set(ring.subarray(0,off),2048-off)
   let q=0;for(const v of s)q+=v*v;const db=10*Math.log10(Math.max(1e-10,q/s.length))
   quiet.push(db);if(quiet.length>240)quiet.shift();if(quiet.length%24===0){const r=[...quiet].sort((a,b)=>a-b);this.floor=Math.max(-78,Math.min(-42,r[Math.floor(r.length*.15)]))}
   const [hz,cl]=det.findPitch(win,this.rate);if(n>2048&&cl>=.8&&hz>=70&&hz<=500&&db>this.floor+7){last.push(hz);if(last.length>3)last.shift()}else last.length=0
   const p=last.length===3?[...last].sort((a,b)=>a-b)[1]:null
   const speaking=p!==null||db>Math.max(this.floor+14,-52)
   Object.assign(this.live,{hz:p,db,level:Math.max(0,Math.min(1,(db+50)/38)),t:n/this.rate,speaking})
   if(this.rec)this.take(s,speaking);this.pre.push([s.slice(),speaking]);if(this.pre.length*512>this.rate*.7)this.pre.shift()   // the last .7 s stay, so a word spoken a little early is not cut
   for(const f of this.listeners)f(this.live)
  }
 }
 async play(url,loud=1){const b=await this.context.decodeAudioData(await (await fetch(url)).arrayBuffer()),n=this.context.createBufferSource(),g=this.context.createGain();g.gain.value=loud;n.buffer=b;n.connect(g);g.connect(this.input.gain?this.input:this.node);n.connect(this.context.destination);n.start();return new Promise(r=>n.onended=r)}   // sample voice goes the same way as the microphone
 take(s,speaking){
  const r=this.rec;r.chunks.push(s.slice());r.n+=s.length;const t=r.n/this.rate
  if(speaking){r.first??=t;r.last=t;r.active=(r.active||0)+s.length/this.rate}
  if(!r.first&&r.chunks.length*512>this.rate*.6&&t<r.wait){const drop=r.chunks.shift();r.n-=drop.length;r.waited=(r.waited||0)+drop.length/this.rate;if(r.waited>r.wait)this.done('still')}   // rolling half second before the voice starts
  if(r.first&&r.active>.12&&t-r.last>r.silence)this.done('ok')
  else if(r.first&&r.active<=.12&&t-r.last>1.2){r.first=null;r.active=0}
  else if(t>r.max)this.done('ok')
 }
 listen({max=5,silence=.75,wait=9}={}){this.cancel();return new Promise(res=>{this.rec={chunks:[],n:0,first:null,last:0,max,silence,wait,res};for(const [s,k] of this.pre.splice(0))if(this.rec)this.take(s,k)})}
 done(why){const r=this.rec;if(!r)return;this.rec=null;r.res({why,wav:why==='ok'?wav(r.chunks,this.rate):null,seconds:r.n/this.rate})}
 cancel(){if(this.rec){const r=this.rec;this.rec=null;r.res({why:'abbruch',wav:null})}}
 async stop(){this.cancel();if(!this.open)return;this.open=false;this.node.port.postMessage('stop');this.stream?.getTracks().forEach(t=>t.stop());await this.context.close();Object.assign(this.live,{hz:null,db:-90,level:0,speaking:false})}
}
export function wav(chunks,rate){
 const n=chunks.reduce((a,b)=>a+b.length*2,0),b=new ArrayBuffer(44+n),v=new DataView(b);let i=0
 const str=s=>{for(const c of s)v.setUint8(i++,c.charCodeAt(0))},int=x=>{v.setUint32(i,x,true);i+=4},sh=x=>{v.setInt16(i,x,true);i+=2}
 str('RIFF');int(n+36);str('WAVEfmt ');int(16);sh(1);sh(1);int(rate);int(rate*2);sh(2);sh(16);str('data');int(n)
 for(const c of chunks)for(const x of c)sh(Math.max(-32768,Math.min(32767,Math.round(x*32768))))
 return new Blob([b],{type:'audio/wav'})
}
export {ask} from './server.js'
