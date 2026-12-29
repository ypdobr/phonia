// Progress without points: every understood word or sentence lights one window in the village. Stays in this browser only.
const K='phonia.lichter',S='phonia.gezeigt',n=k=>{try{return +localStorage.getItem(k)||0}catch{return 0}},w=(k,v)=>{try{localStorage.setItem(k,v)}catch{}}
export const lights=()=>n(K),shown=()=>Math.min(n(S),n(K)),add=()=>w(K,n(K)+1),seen=()=>w(S,n(K)),off=()=>{w(K,0);w(S,0)}
