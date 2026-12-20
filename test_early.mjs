import {planTransitions,decodeTransitions} from './early.mjs';
import assert from 'node:assert/strict';
const item=(run,tail,head,from=0,to=1,area=1)=>({run,tail,head,area,from,to});
function single(e,lead,blend,pad=0){return planTransitions([e],new Map([['0-1',[lead,blend]]]),pad)[0]}
assert.equal(single(item(10,5,0),3,5).cut,-8);
assert.equal(single(item(10,0,5),3,5).cut,-3);
assert.equal(single(item(2,1,7),5,3).cut,-2);
assert.equal(single(item(10,4,3),2,6,1).status,'space');
assert.equal(single(item(10,4,3),2,5,1).tint,-3);
assert.equal(single(item(1,0,3),2,3).status,'feed');
assert.equal(single(item(4,3,3),1,1,2).status,'uncertain');
assert.equal(single(item(20,4,3,0,1,2),3,5).back,4);
const overlap=planTransitions([item(20,0,4),item(5,0,4,1,0)],new Map([['0-1',[2,4,true]],['1-0',[3,4,true]]]));
assert.equal(overlap[1].status,'overlap');
assert.equal(overlap[1].needed,2);
const adjust=planTransitions([item(20,3,4),item(5,0,4,1,0)],new Map([['0-1',[2,4]],['1-0',[3,4]]]));
assert.equal(adjust[0].tint,-2);
assert.equal(adjust[1].cut,-3);
assert.equal(planTransitions([item(12,4,2)],new Map())[0].status,'missing');
assert.throws(()=>decodeTransitions('Aw=='));
assert.throws(()=>single(item(1,2,0),1,2));
assert.throws(()=>single(item(5,3,2),0,1));
// Independent, exhaustive enumeration of every integer cut in every run.
// Integer data imply integer vertices for this difference-constraint system.
let seed=497867,feasible=0;
const rand=k=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed%k};
for(let trial=0;trial<20000;trial++){
 const pad=rand(3),events=[],pairs=new Map();
 const count=1+rand(5);
 for(let i=0;i<count;i++){
  const run=1+rand(15);
  events.push(item(run,rand(run+1),rand(10),i,i+1));
  pairs.set(i+'-'+(i+1),[pad+1+rand(6),1+rand(6)])
 }
 for(let i=0;i<count-1;i++)events[i].head=Math.min(events[i].head,events[i+1].run);
 function solve(i,stable){
  if(i===count)return true;
  const {run,tail,head}=events[i],[lead,blend]=pairs.get(i+'-'+(i+1));
  for(let cut=-run;cut<=0;cut++){
   const first=cut+lead-pad,last=cut+lead+pad+blend;
   if(run+cut>=stable&&first>=-tail&&last<=head&&solve(i+1,last))return true
  }
  return false
 }
 const results=planTransitions(events,pairs,pad);
 const ok=solve(0,0);if(ok)feasible++;
 assert.equal(results.every(r=>r.status==='fit'),ok);
 let stable=0;
 for(const r of results){
  if(r.status!=='fit'){stable=0;continue}
  assert(r.cut<=0&&r.run+r.cut>=stable&&r.cut+r.lead-pad>=-r.tail&&r.cut+r.lead+r.blend+pad<=r.head);
  stable=Math.max(0,r.clean+pad)
 }
}
console.log('20,000 schedules agreed with exhaustive cut search. Fully feasible:',feasible);
