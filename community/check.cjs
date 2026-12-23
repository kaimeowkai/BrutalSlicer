const {server}=require('./serve_handoff.cjs');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const [web,dir,input]=process.argv.slice(2);
const app=server(web,dir);
app.listen(0,'127.0.0.1',async()=>{
 try{
  const origin='http://127.0.0.1:'+app.address().port;
  const get=url=>fetch(origin+url);
  const html=await(await get('/')).text();assert(html.includes('id="root"'));
  for(const match of html.matchAll(/(?:src|href)="(\/[^"]+)"/g))assert.equal((await get(match[1])).status,200);
  assert.equal((await(await get('/ad5x-handoff/status')).json()).bridge,'AD5X Design local STL handoff');
  const post=(body,auth=origin)=>fetch(origin+'/ad5x-handoff/stl',{method:'POST',headers:{Origin:auth,'X-AD5X-Prepare':'1','Content-Type':'application/octet-stream'},body});
  const bin=fs.readFileSync(input);
  assert.equal((await post(bin,'https://external.invalid')).status,403);
  assert.equal((await post(bin.subarray(0,290))).status,400);
  const r=await(await post(bin)).json();
  assert(r.ok&&/^[a-f0-9]{32}\.stl$/.test(r.ticket)&&r.bytes===bin.length);
  assert(fs.readFileSync(path.join(dir,r.ticket)).equals(bin));
  assert.equal((await get('/Handoff_Spool/'+r.ticket)).status,404);
  console.log('Loopback bridge passed. Validated assets and binary spool receipt, length and origin controls.');
 }finally{app.close()}
});
