'use strict';
const {isMainThread,parentPort,Worker}=require('node:worker_threads');
if(!isMainThread){
 const {choose,profileFor}=require('./casual-ai');const {readIndex}=require('../../engine/ocgcore/catalog');const index=readIndex();
 parentPort.on('message',({id,view,difficulty})=>{try{parentPort.postMessage({id,response:choose(view,index,profileFor(difficulty))});}catch{parentPort.postMessage({id,error:'AI_DECISION_FAILED'});}});
}else{
 // At most one isolated inference worker shared by all active AI games.
 // The worker never receives a native handle or a live Game object.
 let worker=null,serial=0;const pending=new Map();
 function fail(w){if(worker!==w)return;worker=null;for(const [id,p] of pending){clearTimeout(p.timer);p.reject(Error('AI_WORKER_UNAVAILABLE'));pending.delete(id);}void w.terminate();}
 function getWorker(){if(worker)return worker;const w=new Worker(__filename,{resourceLimits:{maxOldGenerationSizeMb:128,maxYoungGenerationSizeMb:32}});worker=w;w.unref();w.on('message',m=>{if(worker!==w)return;const p=pending.get(m.id);if(!p)return;pending.delete(m.id);clearTimeout(p.timer);if(m.error)p.reject(Error(m.error));else p.resolve(m.response);if(!pending.size)w.unref();});w.on('error',()=>fail(w));w.on('exit',()=>fail(w));return w;}
 function decide(view,difficulty){return new Promise((resolve,reject)=>{const w=getWorker(),id=++serial;w.ref();const timer=setTimeout(()=>fail(w),2500);pending.set(id,{resolve,reject,timer});try{w.postMessage({id,view,difficulty});}catch{fail(w);}});}
 module.exports={decide};
}
