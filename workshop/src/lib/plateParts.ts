import {shellParts} from "./advancedModels";
import {identifyShell,dividerParts,lidParts,basicBox} from "./boxFitTools";
import {enclosurePosts,cableOpening,drillJigParts,connectorPanelParts,pogoPinGuideParts,
 pcbHolderParts,connectorCradleParts,wireCombParts,bananaPlugHolderParts,spacedBananaHoles,indexedClampParts} from "./workshopTools";
import type {Project,GroupNode,ShapeNode} from "../types/scene";

export function planFeature(kind:string,p:Record<string,number>):ShapeNode[][]{
 const {width,depth,height,wall,floor,columns,rows,diameter,pitchX,pitchY,clearance,baseThickness,railWidth,railHeight,backStopThickness,backStopHeight,margin}=p;
 const grid={width,depth,height,diameter,columns,rows,pitchX,pitchY,fence:!!p.fence,offsetX:p.offsetX,offsetY:p.offsetY};
 const rails={clearance,baseThickness,railWidth,railHeight,backStopThickness,backStopHeight,margin};
 switch(kind){
  case "tray":case "organizer":case "enclosure":case "lid":{
   const parts=shellParts(width,depth,height,wall,floor);
   const root:GroupNode={type:"group",id:"box",childIds:parts.map(n=>n.id),position:[0,0,0],rotation:[0,0,0],scale:[1,1,1]};
   const project:Project={id:"plate",version:1,name:"Box",rootOrder:["box"],nodes:{box:root,...Object.fromEntries(parts.map(n=>[n.id,n]))}};
   const info=identifyShell("box",project);
   if(kind==="tray")return [parts];
   if(kind==="organizer")return [parts,dividerParts(info,columns,rows,p.divider,p.topGap)];
   if(kind==="lid"){
    // The common plate placer chooses the final position, so request a
    // separate lid and recenter it at its own local origin.
    const lid=lidParts(info,{thickness:p.thickness,clearance,lipDepth:p.lipDepth,lipWall:p.lipWall,overhang:p.overhang,bedGap:4},[1200,1200]);
    const [x,y]=lid[0].position;
    for(const n of lid){n.position[0]-=x;n.position[1]-=y}
    return [lid];
   }
   const extra:ShapeNode[]=[];
   if(p.posts)extra.push(...enclosurePosts(project,"box",p.postDiameter,p.bore,p.postHeight));
   if(p.side){
    const side=(["front","back","left","right"] as const)[p.side-1];
    if(!side)throw Error("Choose a wall.");
    if(p.posts && Math.abs(p.offset)+p.openWidth/2 > (p.side<3?width:depth)/2-wall-p.postDiameter-1)
      throw Error("The cable opening needs more clearance from the mounting posts.");
    extra.push(...cableOpening(project,"box",side,p.openWidth,p.openHeight,p.offset,p.bottom));
   }
   return extra.length?[parts,extra]:[parts];
  }
  case "drill":return [drillJigParts(grid)];
  case "panel":return [connectorPanelParts(grid)];
  case "pogo":return [pogoPinGuideParts(grid)];
  case "pcb":return [pcbHolderParts({...rails,boardWidth:width,boardDepth:depth})];
  case "cradle":return [connectorCradleParts({...rails,bodyWidth:width,bodyDepth:depth})];
  case "plug":return [bananaPlugHolderParts({width,depth,height,diameter,points:spacedBananaHoles(p.count,p.pitch)})];
  case "comb":return [wireCombParts({count:p.count,pitch:p.pitch,slotWidth:p.slotWidth,slotDepth:p.slotDepth,plateDepth:depth,baseThickness,ridgeThickness:p.ridgeThickness,ridgeHeight:p.ridgeHeight,endMargin:margin})];
  case "clamp":return [indexedClampParts({workWidth:width,workDepth:depth,minOpening:p.minOpening,maxOpening:p.maxOpening,step:p.step,pegDiameter:p.pegDiameter,clearance})];
  case "guide":{
   if(width<=wall*2||height<=floor||Math.min(width,depth,height,floor,wall)<0.5)throw Error("Check the wall and floor thickness.");
   return [[basicBox(width,depth,height,0,0,height/2),basicBox(width-2*wall,depth+2,height+1,0,0,floor+(height+1)/2,"hole")]];
  }
  default:throw Error("Choose a Workshop tool.");
 }
}
