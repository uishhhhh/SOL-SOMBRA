import {calculate,inverse} from './compute.js';
self.onmessage=({data:{s,c,action}})=>{
  try{
    const result=action==='inverse'?inverse(s,c,(done,total)=>postMessage({done,total})):calculate(s,c,action==='year');
    postMessage({result});
  }catch(e){postMessage({error:e.message})}
};

