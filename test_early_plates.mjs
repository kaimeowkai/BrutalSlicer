// Pass report.csv and the verification harness's Groups.ndjson as arguments.
// No networking or printer output. Example distances are deliberately synthetic.
import {decodeTransitions,planTransitions,includeInternal} from './early.mjs';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const csv=readFileSync(process.argv[2],'utf8').trim().split(/\r?\n/).slice(1);
const checks=readFileSync(process.argv[3],'utf8').trim().split(/\r?\n/).map(line=>JSON.parse(line));
assert.equal(csv.length,324);assert.equal(checks.length,csv.length);
const probes=[[.5,.2,.02],[5,5,.5],[10,15,.5],[20,30,1],[40,60,2]];
const total={cases:0,switches:0,zeroHidden:0,zeroInternal:0,extra:0,byMode:{}};
for(const [i,entry] of checks.entries()){
 const [id,nozzle,profile,n,layout,mode,status,mass,count]=csv[i].split(',');
 const {summary:s}=entry;
 assert.equal(entry.k,+id);
 assert.equal(status,'Pass');assert.equal(+entry.weight,+mass);assert.equal(s.changes,+count);
 assert.equal(s.loads.reduce((a,b)=>a+b,0),s.changes);
 assert(!s.timing.problem,id+' '+s.timing.problem);
 const events=decodeTransitions(s.timing.data);
 assert.equal(events.length,s.changes);
 assert.equal(new Set(events.flatMap(e=>[e.from,e.to])).size,+n);
 assert.equal(events.filter(e=>e.head/e.area>.0001).length,s.inside);
 const totals=total.byMode[mode]??={switches:0,cases:0,probes:probes.map(([lead,blend,pad])=>({lead,blend,pad,fit:0,previousOnly:0,dual:0}))};
 totals.cases++;totals.switches+=events.length;
 total.cases++;total.switches+=events.length;
 total.zeroHidden+=events.filter(e=>e.head+e.tail===0).length;
 const expanded=includeInternal(events,s.timing.dense);
 total.zeroInternal+=expanded.filter(e=>e.head+e.tail===0).length;
 total.extra+=expanded.filter((e,i)=>e.head+e.tail>events[i].head+events[i].tail+.00001).length;
 for(const experiment of totals.probes){
  const {lead,blend,pad}=experiment;
  const specs=new Map(events.map(e=>[e.from+'-'+e.to,[lead,blend]]));
  const schedule=planTransitions(events,specs,pad);
  const more=planTransitions(expanded,specs,pad);
  experiment.expanded=(experiment.expanded||0)+more.filter(e=>e.status==='fit').length;
  let stable=0;
  for(const row of schedule){
   if(row.status!=='fit'){stable=0;continue}
   assert(row.cut<=1e-6&&row.run+row.cut>=stable-1e-6);
   assert(row.tint-row.pad>=-row.tail-1e-6&&row.clean+row.pad<=row.head+1e-6);
   stable=Math.max(0,row.clean+row.pad);experiment.fit++;
   if(row.advance>0&&row.head===0)experiment.previousOnly++;
   if(row.advance>0&&row.clean+row.pad>0)experiment.dual++
  }
 }
}
console.log(JSON.stringify(total,null,2));
