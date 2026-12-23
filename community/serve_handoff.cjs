// Drop-in Design runtime for the community MainFrame.cpp at 820d4226.
// Binds only to IPv4 loopback. No outbound connections or third-party packages.
'use strict';
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.json':'application/json','.wasm':'application/wasm','.stl':'model/stl','.png':'image/png','.jpg':'image/jpeg','.svg':'image/svg+xml','.dxf':'application/dxf'};
const max=35_000_000;
function validate(data){
 if(data.length<284||data.length>max||data.readUInt32LE(80)*50+84!==data.length)throw Error('Invalid STL size.');
 for(let p=84;p<data.length;p+=50)for(let i=0;i<48;i+=4){
  const v=data.readFloatLE(p+i);
  if(!Number.isFinite(v)||Math.abs(v)>5000)throw Error('Invalid coordinates.');
 }
}
function server(www,spool){
 const base=fs.realpathSync(www);
 fs.mkdirSync(spool,{recursive:true});
 const dir=fs.realpathSync(spool);
 if(dir===base||dir.startsWith(base+path.sep))throw Error('Private spool must be outside the editor files.');
 let uploading=false,last=Date.now();
 const app=http.createServer(async(req,res)=>{
  const origin='http://127.0.0.1:'+app.address().port;
  const reply=(status,obj)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(obj))};
  res.setHeader('Cache-Control','no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('X-Frame-Options','DENY');
  res.setHeader('Cross-Origin-Resource-Policy','same-origin');
  if(req.headers.host!==origin.slice(7)||req.headers.origin&&req.headers.origin!==origin)return reply(403,{ok:false});
  last=Date.now();
  if(req.method==='GET'&&req.url==='/ad5x-handoff/status')return reply(200,{ok:true,bridge:'AD5X Design local STL handoff'});
  if(req.method==='POST'&&req.url==='/ad5x-handoff/stl'){
   if(req.headers.origin!==origin||req.headers['x-ad5x-prepare']!=='1'||req.headers['content-type']!=='application/octet-stream')return reply(403,{ok:false});
   const size=Number(req.headers['content-length']);
   if(!Number.isInteger(size)||size<284||size>max)return reply(413,{ok:false});
   if(uploading)return reply(409,{ok:false,error:'Wait for the current transfer.'});
   uploading=true;
   try{
    let n=0;const chunks=[];
    for await(const chunk of req){if((n+=chunk.length)>size)throw Error();chunks.push(chunk)}
    if(n!==size)throw Error();
    const data=Buffer.concat(chunks);validate(data);
    const saved=fs.readdirSync(dir).filter(n=>/^[a-f0-9]{32}\.stl$/.test(n));
    if(saved.length>=200||saved.reduce((sum,n)=>sum+fs.statSync(path.join(dir,n)).size,0)+size>1024**3)
     return reply(507,{ok:false,error:'Archive old files from Handoff_Spool before sending more.'});
    const ticket=crypto.randomBytes(16).toString('hex')+'.stl';
    fs.writeFileSync(path.join(dir,ticket),data,{flag:'wx'});
    reply(200,{ok:true,ticket,bytes:size});
   }catch{reply(400,{ok:false,error:'Could not stage binary STL. Check the model and local folder.'})}
   finally{uploading=false}
   return;
  }
  if(req.method!=='GET')return reply(405,{ok:false});
  try{
   const key=decodeURIComponent(new URL(req.url,origin).pathname).slice(1)||'index.html';
   if(!/^[A-Za-z0-9._/ -]+$/.test(key))throw Error();
   const file=fs.realpathSync(path.resolve(base,key)),type=mime[path.extname(file)];
   if(!file.startsWith(base+path.sep)||!type||!fs.statSync(file).isFile())throw Error();
   res.writeHead(200,{'Content-Type':type});
   fs.createReadStream(file).on('error',()=>res.destroy()).pipe(res);
  }catch{reply(404,{ok:false})}
 });
 app.requestTimeout=30000;
 app.headersTimeout=10000;
 app.maxConnections=25;
 const stop=setInterval(()=>{if(!uploading&&Date.now()-last>12*3600000)app.close()},60000);
 stop.unref();app.once('close',()=>clearInterval(stop));
 return app;
}
module.exports={server,validate};
if(require.main===module){
 const [www,port,spool]=process.argv.slice(2);
 if(port!=='18195'||path.resolve(www)!==path.join(__dirname,'www')||path.resolve(spool)!==path.join(__dirname,'Handoff_Spool'))throw Error('Use the native AD5X Design launcher.');
 server(www,spool).listen(18195,'127.0.0.1');
}
