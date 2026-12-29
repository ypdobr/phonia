// The lips through the camera: how wide the mouth is compared with the distance of the eyes, measured on this device. No picture is kept, sent or shown.
const mid=a=>{const b=[...a].sort((x,y)=>x-y);return b[b.length>>1]},pct=(a,q)=>{const b=[...a].sort((x,y)=>x-y);return b[Math.min(b.length-1,Math.floor(q*b.length))]}
// rows = [{r,p}] while speaking. r = how much narrower than at rest, p = how pursed. 1 is clearly round, 0 is broad
export function roundness(rows){if(rows.length<4)return null;const r=pct(rows.map(x=>x.r),.8),p=pct(rows.map(x=>x.p),.8);return Math.max(r/.1,p/.35)}
export const shape=q=>q===null?'still':q>=.5?'rund':q<=.3?'breit':'fast'
export class Lips{
 constructor(){this.live={seen:false,w:0,o:0,p:0,r:0,n:0};this.w0=null;this.last=[]}
 take(w,o,p){const L=this.live;Object.assign(L,{seen:true,w,o,p,r:this.w0?(this.w0-w)/this.w0:0,n:L.n+1});this.last.push({t:performance.now(),w,o,r:L.r,p});if(this.last.length>300)this.last.shift()}
 async start(){
  this.stream=await navigator.mediaDevices.getUserMedia({video:{width:{ideal:640},height:{ideal:480},facingMode:'user'}});const v=this.video=document.createElement('video');v.muted=true;v.playsInline=true;v.srcObject=this.stream;await v.play()
  const {FaceLandmarker,FilesetResolver}=await import('../vendor/tasks-vision/vision_bundle.mjs'),files=await FilesetResolver.forVisionTasks('vendor/tasks-vision/wasm')
  this.model=await FaceLandmarker.createFromOptions(files,{baseOptions:{modelAssetPath:'vendor/face_landmarker.task'},runningMode:'VIDEO',numFaces:1,outputFaceBlendshapes:true});let last=-1
  const look=()=>{if(!this.model)return;this.frame=requestAnimationFrame(look);if(v.currentTime===last)return;last=v.currentTime;const f=this.model.detectForVideo(v,performance.now()),q=f.faceLandmarks[0];if(!q){this.live.seen=false;return}
   const k=v.videoHeight/v.videoWidth,d=(a,b)=>Math.hypot(q[a].x-q[b].x,(q[a].y-q[b].y)*k),e=d(33,263),b=f.faceBlendshapes[0]?.categories.find(c=>c.categoryName==='mouthPucker');this.take(d(61,291)/e,d(13,14)/e,b?.score||0)};look()
 }
 since(t){return this.last.filter(x=>x.t>=t)}
 rest(t){const a=this.since(t),c=a.filter(x=>x.o<.03),b=c.length>=6?c:a;if(b.length<6)return false;this.w0=mid(b.map(x=>x.w));return true}
 stop(){cancelAnimationFrame(this.frame);this.stream?.getTracks().forEach(t=>t.stop());this.model?.close();this.model=null}
}
