import type {ShapeNode} from "../types/scene";
import {newId} from "./id";
// Planners overwrite every dimension and position. No editor defaults or UI
// store are needed for the native plate's local coordinate system.
export function makeShape(kind:"box"|"cylinder"): ShapeNode {
  return {id:newId(),kind,params:{},position:[0,0,0],rotation:[0,0,0],
    scale:[1,1,1],role:"solid",color:"#e98745"};
}
