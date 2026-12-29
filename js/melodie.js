// Question or statement, worked out in the browser: used when no server answers, for example on plain web space. Same rule as deuten.melody, pitch from Pitchy instead of Praat.
import {PitchDetector} from '../vendor/pitchy/pitchy.mjs'
const med=a=>{const s=[...a].sort((x,y)=>x-y),n=s.length;return n%2?s[n>>1]:(s[n/2-1]+s[n/2])/2}
export async function melody(blob){
 const v=new DataView(await blob.arrayBuffer()),rate=v.getUint32(24,true),n=(v.byteLength-44)>>1,x=new Float32Array(n);let top=0,q=0,clip=0
 for(let i=0;i<n;i++){const s=x[i]=v.getInt16(44+2*i,true)/32768,a=Math.abs(s);top=Math.max(top,a);q+=s*s;clip+=a>.985}
 if(n<.25*rate||top<.012||Math.sqrt(q/n)<1.5e-4)return {status:'still'};if(clip/n>.002)return {status:'zu_laut'}
 const w=2*Math.round(rate*.02),h=rate*.005,det=PitchDetector.forFloat32Array(w),hz=[],pw=[];det.minVolumeDecibels=-90
 for(let k=0;k*h+w<=n;k++){const b=x.subarray(Math.round(k*h),Math.round(k*h)+w);let e=0;for(const s of b)e+=s*s;const [f,c]=det.findPitch(b,rate);pw.push(e/w);hz.push(c>=.72&&f>=75&&f<=500?f:0)}
 const loud=Math.max(...pw)*10**-3.2;hz.forEach((_,i)=>{if(pw[i]<loud)hz[i]=0})                                       // 32 dB under the loudest moment counts as silence
 const m=med(hz.filter(Boolean).length?hz.filter(Boolean):[0]),f=hz.map((a,i)=>a?med([-2,-1,0,1,2].map(d=>hz[i+d]||a)):0).map(a=>a>1.75*m?a/2:a&&a<.56*m?a*2:a)   // octave slips back to the voice's own range
 const out=[];for(let i=0;i<f.length;){if(!f[i]){i++;continue}let j=i;while(j<f.length&&f[j])j++;if(j-i>=12)out.push(...f.slice(i+3,j-3));i=j}
 if(out.length<16)return {status:'kurz'}
 const mid=med(out),st=out.map(a=>12*Math.log2(a/mid)),N=st.length,move=med(st.slice(-Math.max(4,Math.floor(N/6))))-med(st.slice(Math.floor(N*.45),Math.floor(N*.7)))
 return {status:'ok',move:Math.round(move*10)/10,kind:move>=2?'frage':move<=-1.5?'aussage':'offen',median_hz:Math.round(mid*10)/10,voiced:Math.round(N*.005*100)/100,where:'browser'}
}
