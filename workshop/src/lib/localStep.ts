// Offline ISO 10303 faceted solids in mm. Each edge must have exactly two
// opposite uses. Emit a separate closed shell for every connected component.
import {downloadBlob,safeFilename} from "./download";
import type {Project} from "../types/scene";

import {stepText} from "./stepGeometry";
export {stepText,shells} from "./stepGeometry";
export async function saveStep(project:Project){
  const {collectBodies}=await import("../desktop");
  const data=stepText(await collectBodies(project));
  downloadBlob(new Blob([data],{type:"application/step"}),safeFilename(project.name)+".step");
}
