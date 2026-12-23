// Brutal Slicer local integration, 2026-12-20. No system paths or printer commands.
import { useScene } from "./state/store";
import { restored, flushLocal } from "./state/cloudSync";
import { manifoldReady } from "./lib/manifold";
import { serializeSceneModel } from "./lib/exportStl";
import { needsCadScrewClampMesh } from "./lib/prepareHandoff";
import { isGroup, nodeRole, type Project } from "./types/scene";
import { validateProject } from "./lib/projectFile";
import { isWorkshopJigKind, openWorkshopRoute } from "./lib/workshopRouting";
import { shells } from "./lib/localStep";

const host = "https://studio.invalid";
export const integrated = typeof window !== "undefined" && window.location.origin === "https://workshop.invalid" && window.parent !== window;
const post = (type:string, data:object={}, buffers:ArrayBuffer[]=[]) =>
  window.parent.postMessage({type,...data},host,buffers);
const fail = (err:unknown) => post("failure",{message:err instanceof Error ? err.message : "Could not transfer the model."});

export async function collectBodies(project:Project, selection?:string[]) {
  if (selection && !selection.length) throw Error("Select one or more parts first.");
  const ids=project.rootOrder.filter(id=>!project.nodes[id]?.hidden && (!selection || selection.includes(id)));
  if (!ids.length) throw Error("Choose visible top-level parts or groups.");
  if(!await manifoldReady)throw Error("Geometry engine is unavailable.");
  if (ids.length>200) throw Error("Select up to 200 parts per plate.");
  const parts:{name:string,buffer:ArrayBuffer,source:Project}[]=[];
  let bytes=0;
  for(const id of ids) {
    const node=project.nodes[id];
    if (!node || nodeRole(node,project.nodes)==="hole")
      throw Error("Group loose holes with a solid to cut it, or send only the solids you want.");
    const strict=needsCadScrewClampMesh(project,[id]);
    const {blob}=serializeSceneModel(project,{onlyIds:[id],strict});
    if(!blob)throw Error("Check the solid for "+(node.label||"this part")+".");
    bytes+=blob.size;
    if(bytes>35000000)throw Error("Send a smaller selection (up to 35 MB of STL geometry).");
    const buffer=await blob.arrayBuffer();
    if(strict && shells(buffer).groups.length!==3) throw Error("Expected three closed clamp bodies. Check base, jaw and pad.");
    // Store only this root's editable tree, never unrelated or hidden roots.
    const nodes:Project["nodes"]=Object.create(null);
    function add(key:string){
      const n=project.nodes[key];
      if(!n || nodes[key])return;
      nodes[key]=n;
      if(isGroup(n))n.childIds.forEach(add);
    }
    add(id);
    const source={...project,rootOrder:[id],nodes};
    bytes+=JSON.stringify(source).length;
    if(bytes>65000000)throw Error("Choose fewer parts or simplify the model.");
    parts.push({name:node.label||"Part "+(parts.length+1),buffer,source});
  }
  return parts;
}
let busy=false;
export async function toSlicer(selected=false){
  if(busy)return;
  busy=true;
  try {
    const {project,selection}=useScene.getState();
    const parts=await collectBodies(project,selected?selection:undefined);
    await flushLocal();
    post("plate",{parts,name:project.name},parts.map(p=>p.buffer));
  } catch(e){ fail(e); }
  finally{busy=false;}
}
function report(){
  const {project,selection}=useScene.getState();
  post("state",{count:project.rootOrder.length, selected:selection.length});
}
export async function connectWorkshop(){
  try{
    await restored;
    if(!await manifoldReady)throw Error("Workshop geometry engine did not load. Reopen the app.");
    window.addEventListener("message",async event=>{
      if(event.origin!==host || event.source!==window.parent)return;
      const m=event.data;
      try{
        if(m?.type==="theme"){
          const root=document.querySelector<HTMLElement>(".prepare-match-theme");
          if(root){
            for(const [key,val] of Object.entries(m.colors)){
              if(/^--pm-[a-z-]+$/.test(key))root.style.setProperty(key,String(val));
            }
            root.style.fontFamily=m.font;
            root.style.setProperty("--workshop-radius",m.radius);
          }
        }
        if(m?.type==="tool"){
          window.dispatchEvent(new Event("brutal-plate-route"));
          const tool=String(m.tool);
          if(tool==="Tray"||tool==="Organizer"||tool==="Enclosure"||tool==="Jigs"){
            openWorkshopRoute({tab:tool});
          }else if(tool==="opening"||tool==="posts"){
            openWorkshopRoute({tab:"Enclosure",enclosureTask:tool});
          }else if(tool==="sockets"){
            openWorkshopRoute({tab:"Jigs",jigKind:"banana",connectorChooser:true});
          }else if(isWorkshopJigKind(tool)){
            openWorkshopRoute({tab:"Jigs",jigKind:tool});
          }else if(["Lids","Dividers","Clips","Labels","Fit"].includes(tool)){
            window.dispatchEvent(new CustomEvent("ad5x-open-boxfit",{detail:{page:tool}}));
          }else if(["extrude","scribble","revolve"].includes(tool)){
            useScene.getState().setSketchMode(tool as "extrude"|"scribble"|"revolve");
          }else{
            const actions:Record<string,string>={components:"ad5x-open-component-library",hinge:"ad5x-open-hinge",commands:"ad5x-open-commands",preflight:"ad5x-toggle-preflight"};
            window.dispatchEvent(new CustomEvent(actions[tool]||"brutal-open-advanced",{detail:tool}));
          }
        }
        if(m?.type==="edit" && location.search==="?part=1"){
          const source=validateProject(m.source);
          if(source.rootOrder.length!==1)throw Error("Choose a single solid or group.");
          useScene.getState().loadProject(source);
          useScene.getState().setSelection(source.rootOrder);
          post("copied");
        }
        if(m?.type==="flush")await flushLocal();
        if(m?.type==="send")await toSlicer(m.selected===true);
        if(m?.type==="copy" && m.buffer instanceof ArrayBuffer && m.buffer.byteLength<=35000000){
          if(busy)throw Error("A transfer is in progress.");
          busy=true;
          try{
            const file=new File([m.buffer],m.name+".stl");
            const {importMesh}=await import("./lib/importClient");
            const imported=await importMesh(file,()=>false).result;
            useScene.getState().addImportedMesh(imported.params,imported.name);
            await flushLocal();
            post("copied");
          }finally{busy=false;}
        }
      }catch(err){fail(err);}
    });
    useScene.subscribe((state,prev)=>{
      if(state.selection!==prev.selection||state.project.rootOrder!==prev.project.rootOrder)report();
    });
    post("ready");
    report();
  }catch(e){fail(e);}
}
