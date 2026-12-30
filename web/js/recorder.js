// Runs on the browser's audio thread, so a busy page (camera, drawing) cannot drop sound.
class Recorder extends AudioWorkletProcessor{
 constructor(){super();this.block=new Float32Array(512);this.n=0;this.on=true;this.port.onmessage=()=>{this.on=false}}
 process([input]){
  const x=input[0]
  if(x)for(const v of x){
   this.block[this.n++]=v
   if(this.n===512){this.port.postMessage({samples:this.block,t:currentTime});this.block=new Float32Array(512);this.n=0}
  }
  return this.on
 }
}
registerProcessor('recorder',Recorder)
