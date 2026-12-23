const appearance=(()=>{
const presets=[["graphite", "Graphite", "#ffa464", "#8cddff", "#101216", "plain"], ["navy", "Midnight", "#ffa464", "#88ceff", "#111f2d", "plain"], ["plum", "Plum", "#ffa464", "#cfa2ff", "#1a151f", "plain"], ["studio", "Brutal", "#f59cff", "#60e6ff", "#180828", "studio"], ["midnight", "Midnight Cyan", "#59E1E8", "#7C4DFF", "#0B101A", "waves"], ["amethyst", "Amethyst", "#C4A1FF", "#FF8AD8", "#160E28", "facets"], ["rose", "Rose Gold", "#FFBCAB", "#F6CF80", "#24131B", "rings"], ["emerald", "Emerald", "#72E9B0", "#C8F49A", "#071E19", "leaves"], ["solar", "Solar Energy", "#FFBE66", "#72BEFF", "#161B35", "energy"], ["shinobi", "Shinobi Dusk", "#FFAD72", "#FF858C", "#271821", "village"], ["meadow", "Pocket Meadow", "#FFDE73", "#8FE7B7", "#102829", "meadow"], ["voyage", "Grand Voyage", "#7AE8F0", "#FFD086", "#0B243B", "voyage"], ["gridiron", "Gridiron Blue", "#B7D4FF", "#BCC4D0", "#07192F", "football"], ["courtside", "Courtside Gold", "#FFD368", "#C59DFF", "#241239", "basketball"], ["pinstripe", "Pinstripe Navy", "#E5ECFF", "#8BABE0", "#0B172B", "baseball"], ["matchday", "Match Night", "#B6F583", "#70D8EE", "#0D211E", "soccer"], ["aurora", "Northern Lights", "#7AF1D5", "#BAA0FF", "#0C1830", "aurora"], ["orbit", "Deep Orbit", "#ADC4FF", "#E9A7FF", "#111329", "space"], ["sunset", "Island Sunset", "#FFC89B", "#FD9BC1", "#301831", "sunset"], ["arcade", "Retro Arcade", "#7BF1FB", "#FA8FE7", "#1D102F", "arcade"]],
fonts=["Segoe UI", "Arial", "Trebuchet MS", "Verdana", "Consolas", "Georgia", "Impact", "Courier New", "Segoe Print", "Times New Roman", "Nosifer", "Creepster", "Bangers", "Press Start", "Monoton", "Bungee Shade", "Rubik Glitch", "Metal Mania", "Rubik Wet Paint", "Audiowide"];

const shapes=['Classic','Rounded','Square','Pill','Diamond','Hexagon','Outline','Glass','Raised','Neon','Cut corners','Retro'];
const roles={back:'Background',tile:'Panels',button:'Buttons',hover:'Hover',accent:'Main accent',second:'Second accent',ink:'Text & icons',grey:'Labels',onAccent:'Primary text',line:'Borders',good:'Connected',danger:'Destructive actions'};
const clamp=(v,min,max,fallback)=>Number.isFinite(+v)?Math.min(max,Math.max(min,+v)):fallback;
const mix=(a,b,f)=>'#'+[1,3,5].map(i=>Math.round(parseInt(a.slice(i,i+2),16)*(1-f)+parseInt(b.slice(i,i+2),16)*f).toString(16).padStart(2,'0')).join('');
function palette(i){
 const [,name,accent,second,back]=presets[i],base={accent,second,back,tile:mix(back,accent,.1),button:mix(back,accent,.19),hover:mix(back,accent,.29),ink:'#f3f5fc',grey:'#b5bed2',onAccent:'#09101a',line:mix(back,accent,.32),good:'#7edcb1',danger:'#ffa298'};
 if(i<3)Object.assign(base,{tile:['#1b1e24','#172636','#242229'][i],button:'#252a31',hover:'#353b43',line:'#3b4048',ink:'#f4f5f7',grey:'#a5abb6'});
 return base
}
function normalize(p){
 const theme=presets[p.theme]?Number(p.theme):0,colors=palette(theme);
 for(const k of Object.keys(colors))if(/^#[0-9a-f]{6}$/i.test(p[k]))colors[k]=p[k];
 return {...colors,theme,font:fonts[p.font]?+p.font:0,shape:shapes[p.shape]?+p.shape:0,scale:clamp(p.scale,85,120,100),size:clamp(p.size,80,130,100),fade:clamp(p.fade,0,80,0),shade:clamp(p.shade,0,95,45),motion:!!p.motion,fit:p.fit==='contain'?'contain':'cover',art:p.art!==false,price:clamp(p.price,0,1e6,20),photo:/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(p.photo)?p.photo:'',media:p.media==='video'||p.media==='image'?p.media:''}
}
function pattern([id,,a,b,bg,m]){
 if(m==='plain')return 'none';
 if(m==='studio')return 'url("bgs.png")';
 const repeat=(n,f)=>Array.from({length:n},(_,i)=>f(i)).join('');
 const peaks=repeat(2,i=>`<path fill="${i?a:b}" opacity=".35" d="M0 800V${485+i*96}${repeat(14,j=>'L'+(j*100)+' '+(350+100*i+Math.sin(j*11+i)*108))}V800Z"/>`);
 const moon='<circle cx="900" cy="320" r="165" fill="'+b+'" opacity=".55"/>';
 const art={
 waves:repeat(15,i=>`<path d="M-30 ${400+i*26}Q320 ${i*30} 650 470T1360 ${420-i*24}"/>`),
 facets:repeat(12,i=>`<path d="M${100*i} 0L${100*i+260} 480L${100*i-80} 800Z" fill="${i%2?a:b}" opacity=".18"/>`),
 rings:repeat(13,i=>`<circle cx="960" cy="420" r="${60+i*55}"/>`),
 leaves:repeat(16,i=>`<ellipse cx="780" cy="170" rx="92" ry="240" transform="rotate(${22.5*i} 780 410)"/>`),
 energy:moon+repeat(38,i=>`<path d="M900 530L880 820L920 570Z" transform="rotate(${360*i/38} 900 320)"/>`),
 village:moon+peaks+repeat(5,i=>`<path fill="${bg}" d="M140 ${270+i*60}l140 -65 140 65Z"/>`),
 meadow:peaks+repeat(20,i=>`<circle cx="${i*67}" cy="${500+i%5*40}" r="9" fill="${b}"/>`),
 voyage:moon+'<path d="M570 550h310l-70 64H620Z M690 270v260h-110ZM707 267v260h160Z" fill="'+a+'"/>'+repeat(7,i=>`<path d="M0 ${620+i*27}q80 -40 160 0t160 0 160 0 160 0 160 0 160 0 160 0 160 0"/>`),
 football:repeat(13,i=>`<path d="M${100*i} 0v800" stroke-dasharray="100 8"/>`)+'<ellipse cx="640" cy="400" rx="180" ry="92" transform="rotate(-30 640 400)"/>',
 basketball:'<circle cx="850" cy="400" r="320"/><path d="M530 400h640M850 80v640M660 144q290 256 0 512M1040 144q-290 256 0 512"/>',
 baseball:repeat(32,i=>`<path d="M${i*40} 0v800"/>`)+'<path stroke-dasharray="10 12" stroke-width="18" d="M0 660 Q400 280 0 0 M1280 660Q880 280 1280 0"/>',
 soccer:'<rect x="40" y="40" width="1200" height="720"/><path d="M640 40v720M40 200h180v400H40M1240 200h-180v400h180"/><circle cx="640" cy="400" r="135"/>',
 aurora:repeat(35,i=>`<path stroke="${i<18?a:b}" opacity=".35" stroke-width="12" d="M-20 ${240+i*16}Q420 ${i*9} 720 330T1350 ${30+i*15}"/>`),
 space:'<circle cx="900" cy="320" r="185" fill="'+bg+'"/><ellipse cx="900" cy="320" rx="380" ry="40" transform="rotate(-25 900 320)"/>'+repeat(110,i=>`<circle cx="${i*379%1280}" cy="${i*i*7%800}" r="1"/>`),
 sunset:moon+peaks+repeat(12,i=>`<path d="M${540+i*26} ${505+i*22}h${720-i*53}"/>`),
 arcade:moon+repeat(19,i=>`<path d="M640 400L${i*155-750} 820M0 ${400+i*i*1.25}h1280"/>`)
 };
 return 'url("data:image/svg+xml,'+encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 800" width="1280" height="800"><defs><radialGradient id="h"><stop stop-color="${b}" stop-opacity=".46"/><stop offset="1" stop-color="${bg}"/></radialGradient></defs><rect width="1280" height="800" fill="url(#h)"/><g stroke="${a}" stroke-width="4" opacity=".55" fill="none">${art[m]}</g></svg>`)+'")'
}
const patterns=presets.map(pattern);
let draft,mediaURL='',loaded=false,mediaDB,workingURL='',pendingFile,serial=0;
async function storage(file){
 mediaDB??=new Promise((ok,no)=>{const r=indexedDB.open('brutal-appearance',1);r.onupgradeneeded=()=>r.result.createObjectStore('wall');r.onerror=()=>no(r.error);r.onsuccess=()=>ok(r.result)});
 const db=await mediaDB;
 return new Promise((ok,no)=>{const t=db.transaction('wall',file===undefined?'readonly':'readwrite'),s=t.objectStore('wall'),r=file===undefined?s.get('current'):file?s.put(file,'current'):s.delete('current');t.oncomplete=()=>ok(r.result);t.onabort=()=>no(t.error)})
}
// Use the exact same paths for the window and the in-app badge.
let markColor='',markTask=0;
async function drawBrandIcon(color,sizes){
 const src=await Promise.all(['mark-small.svg','mark.svg'].map(async name=>{
  const data=await (await fetch(name)).text();
  const img=new Image();img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(data.replaceAll('currentColor',color).replace('<svg ','<svg width="512" height="512" '));await img.decode();return img
 }));
 return sizes.map(size=>{
  const canvas=document.createElement('canvas');canvas.width=canvas.height=size;
  const c=canvas.getContext('2d');c.imageSmoothingQuality='high';c.drawImage(src[size<40?0:1],0,0,size,size);
  return canvas.toDataURL('image/png').split(',')[1]
 })
}
function paint(p){
 if(markColor!==p.accent){
  markColor=p.accent;clearTimeout(markTask);
  markTask=setTimeout(async()=>{
   const chosen=markColor;
   try{
    const icons=await drawBrandIcon(chosen,[16,24,32,48,64,128,256]);
    if(chosen===markColor)chrome.webview.postMessage({action:'brandIcon',icons,color:chosen});
   }catch{markColor=''}
  },75)
 }
 const root=document.body,v=root.style;
 for(const k in roles)v.setProperty('--'+(k==='accent'?'a':k),p[k]);
 v.setProperty('--display','"'+fonts[p.font]+'", "Segoe UI", sans-serif');
 v.setProperty('--font',p.font<10?'var(--display)':'"Segoe UI"');
 v.setProperty('--uiScale',p.scale/100);v.setProperty('--size',p.size/100);
 v.setProperty('--fill',(100-p.fade)+'%');
 v.setProperty('--shade',(100-p.shade)/100);
 root.dataset.shape=p.shape;root.dataset.decorative=p.font>=10?'yes':'no';
 root.classList.toggle('spectrum',p.motion);
 const wall=$('wallpaper'),url=p.media&&(workingURL||mediaURL)||p.photo;
 root.classList.toggle('wall',!!(url||p.art&&p.theme>2));
 for(const box of [wall,$('wallSample')].filter(Boolean)){
  const video=url&&p.media==='video';
  if(video&&box.firstChild?.src!==url){
   const clip=document.createElement('video');clip.muted=clip.loop=clip.autoplay=clip.playsInline=true;clip.src=url;box.replaceChildren(clip)
  }else if(!video&&box.firstChild)box.replaceChildren();
  box.style.backgroundImage=video?'none':url?'url("'+url+'")':p.art?patterns[p.theme]:'none';
  box.style.backgroundSize=p.fit;if(video)box.firstChild.style.objectFit=p.fit
 }
}
function apply(value){
 const p=normalize(value);if(!draft)paint(p);
 if(p.media&&!loaded){
  loaded=true;storage().then(file=>{if(file&&style.media&&!mediaURL){mediaURL=URL.createObjectURL(file);paint(draft||normalize(style))}}).catch(()=>toast('Background unavailable. Choose it again in Themes.'))
 }
}


const range=(id,label,min,max)=>`<label>${label} <output id="${id}Val"></output><input type="range" id="${id}" min="${min}" max="${max}"></label>`;
function open(current){
 draft=normalize(current);pendingFile=undefined;
 dialog('Themes & preferences',`<div class="apTabs">${['Themes','Colors','Fonts & buttons','Background','Costs'].map((n,i)=>`<button data-tab="${i}">${n}</button>`).join('')}</div>
 <div class="apLayout"><div class="apPages">
 <div class="apPage" id="looks">${['Studio','Colors','Anime inspired','Sports','Scenic & fun'].map((name,i)=>`<h3>${name}</h3><div class="apGrid">${presets.slice(i*4,i*4+4).map(([id,n,a,b,bg],j)=>`<button data-preset="${i*4+j}" aria-pressed="false"><i></i>${n}</button>`).join('')}</div>`).join('')}</div>
 <div class="apPage"><div class="apColors">${Object.entries(roles).map(([k,n])=>`<label><input type="color" id="${k}">${n}</label>`).join('')}</div><button id="paletteReset">Restore theme colors</button></div>
 <div class="apPage"><h3>Lettering</h3><div class="apChoices" id="fontList">${fonts.map((n,i)=>`<button data-font="${i}" style="font-family:'${n}';font-size:${i===13?10:15}px">${n}</button>`).join('')}</div>
 ${range('scale','Text size',85,120)}<h3>Button style</h3><div class="apChoices">${shapes.map((n,i)=>`<button data-shape-id="${i}">${n}</button>`).join('')}</div>${range('size','Button size',80,130)}${range('fade','Button transparency',0,80)}</div>
 <div class="apPage"><h3>Wallpaper</h3><label class="filePick">Choose photo or video<input type="file" id="photo" accept="image/png,image/jpeg,image/webp,image/gif,video/mp4,video/webm"></label><p id="mediaInfo"></p>
 <button id="clearWall">Use theme background</button><label>Image sizing<select id="fitWall"><option value="cover">Fill</option><option value="contain">Fit</option></select></label>
 ${range('shade','Dim background',0,95)}<label><input type="checkbox" id="art">Show theme artwork</label><label><input type="checkbox" id="motion">Animate glow</label><p>Videos loop silently. Your background stays on this computer.</p></div>
 <div class="apPage"><label>PLA cost per kg in USD<input type="number" min="0" max="1000000" step=".01" id="price"></label><p>Cost estimates use the sliced weight.</p></div>
 </div><div class="apAside"><div id="sample"><div id="wallSample"></div><div id="mockPanel"><div class="eyebrow">DESIGN & SLICE</div><h2>Brutal Slicer</h2><p>60 mm · 2 mm pitch</p><button class="primary" tabindex="-1">Slice plate</button><button tabindex="-1">Open design</button></div></div><div id="sampleName"></div><div id="contrast"></div></div></div>
 <div class="apFooter"><button id="preferencesUpdates">App updates</button><button id="defaultLook">Reset appearance</button><button data-do="close">Cancel</button>${btn('save','Save preferences','primary')}</div>`);
 $('modal').classList.add('appearance');
 const all=s=>Array.from($('body').querySelectorAll(s));
 const tabs=all('[data-tab]'),pages=all('.apPage');
 tabs.forEach((b,i)=>b.onclick=()=>{tabs.forEach(t=>t.setAttribute('aria-pressed',t===b));pages.forEach((p,j)=>p.hidden=i!==j);q('.apPages').scrollTop=0});
 tabs[0].click();
 function refresh(){
  paint(draft);
  $('sampleName').textContent=presets[draft.theme][1]+' · '+fonts[draft.font]+' · '+shapes[draft.shape];
  const luminance=c=>[.2126,.7152,.0722].reduce((s,w,i)=>{const n=parseInt(c.substr(1+i*2,2),16)/255;return s+w*(n<=.04045?n/12.92:((n+.055)/1.055)**2.4)},.05);
  const low=(a,b)=>Math.max(luminance(a),luminance(b))/Math.min(luminance(a),luminance(b))<3;
  $('contrast').textContent=low(draft.ink,draft.tile)||low(draft.onAccent,draft.accent)||low(draft.ink,draft.button)?'Low text contrast. Adjust colors for easier reading.':'';
  $('mediaInfo').textContent=draft.media||draft.photo?'Custom '+(draft.media||'photo')+' selected':'Using theme background';
  for(const k of ['scale','size','fade','shade'])$(k+'Val').textContent=draft[k]+'%';
  for(const [attr,k] of [['preset','theme'],['font','font'],['shape-id','shape']])all('[data-'+attr+']').forEach(b=>b.setAttribute('aria-pressed',+b.getAttribute('data-'+attr)===draft[k]))
 }
 function sync(){
  for(const k in roles)$(k).value=draft[k];
  for(const k of ['scale','size','fade','shade','price'])$(k).value=draft[k];
  $('motion').checked=draft.motion;$('art').checked=draft.art;$('fitWall').value=draft.fit;refresh()
 }
 function discardMedia(){serial++;if(workingURL)URL.revokeObjectURL(workingURL);workingURL='';pendingFile=null;draft.photo=draft.media='';$('photo').value='';q('[data-do=save]').disabled=false}
 all('[data-preset]').forEach((b,i)=>{
  const sw=b.firstChild;sw.style.backgroundColor=presets[i][4];sw.style.backgroundImage=patterns[i]==='none'?`linear-gradient(120deg,${presets[i][4]} 52%,${presets[i][2]} 52% 65%,${presets[i][3]} 65%)`:patterns[i];
  b.onclick=()=>{Object.assign(draft,palette(i),{theme:i,art:true});sync()}
 });
 all('[data-font]').forEach((b,i)=>b.onclick=()=>{draft.font=i;refresh()});
 all('[data-shape-id]').forEach((b,i)=>b.onclick=()=>{draft.shape=i;refresh()});
 for(const k in roles)$(k).oninput=e=>{draft[k]=e.target.value;refresh()};
 for(const k of ['scale','size','fade','shade'])$(k).oninput=e=>{draft[k]=+e.target.value;refresh()};
 $('price').oninput=e=>draft.price=+e.target.value;
 for(const k of ['motion','art'])$(k).onchange=e=>{draft[k]=e.target.checked;refresh()};
 $('fitWall').onchange=e=>{draft.fit=e.target.value;refresh()};
 $('paletteReset').onclick=()=>{Object.assign(draft,palette(draft.theme));sync()};
 $('preferencesUpdates').onclick=()=>$('updatesOpen').click();
 $('defaultLook').onclick=()=>{discardMedia();draft=normalize({price:draft.price});sync()};
 $('clearWall').onclick=()=>{discardMedia();draft.art=true;sync()};
 $('photo').onchange=async e=>{
  const file=e.target.files[0];if(!file)return;
  const ticket=++serial,video=file.type.startsWith('video/'),url=URL.createObjectURL(file);
  q('[data-do=save]').disabled=true;$('issue').textContent='';
  try{
   if(!/^(image\/(jpeg|png|webp|gif)|video\/(mp4|webm))$/.test(file.type)||file.size>200*1024*1024)throw Error();
   if(video){
    const v=document.createElement('video');v.muted=true;
    await new Promise((ok,no)=>{v.onloadeddata=ok;v.onerror=no;v.src=url});v.removeAttribute('src');v.load()
   }else{const im=new Image();im.src=url;await im.decode()}
   if(ticket!==serial)return;
   if(workingURL)URL.revokeObjectURL(workingURL);workingURL=url;pendingFile=file;draft.photo='';draft.media=video?'video':'image';refresh()
  }catch{if(ticket===serial)problem('Choose a supported photo, GIF, MP4 or WebM up to 200 MB.')}
  finally{if(workingURL!==url)URL.revokeObjectURL(url);if(ticket===serial)q('[data-do=save]').disabled=false}
 };
 sync()
}
async function read(){
 if(!draft)return;
 if(!$('price').checkValidity()||!$('price').value){q('[data-tab="4"]').click();$('price').focus();problem('Enter a valid cost.');return}
 if(pendingFile!==undefined){
  const modal=$('modal');
  modal.inert=true;
  try{await storage(pendingFile)}finally{modal.inert=false}
  if(mediaURL)URL.revokeObjectURL(mediaURL);
  mediaURL=workingURL;workingURL='';loaded=true
 }
 return normalize(draft)
}
function close(saved){
 if(!draft)return;
 serial++;if(workingURL)URL.revokeObjectURL(workingURL);
 workingURL='';draft=null;pendingFile=undefined;
 $('modal').classList.remove('appearance');paint(normalize(saved))
}
return {apply,open,read,close}
})();

