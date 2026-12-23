// Compile only the dimension planners. They construct boxes and cylinders,
// and the native plate engine evaluates their Boolean operations directly.
import {build} from "vite";
import {resolve} from "node:path";
await build({
 configFile:false,publicDir:false,
 plugins:[{
  name:"plate-geometry",enforce:"pre",
  resolveId(id,from){
   if(!from)return;
   if(id==="../state/store")return {id:"\0editor-store",moduleSideEffects:false};
   if(id==="./primitives")return resolve("src/lib/plateNodes.ts");
   if(id==="./rounding")return resolve("src/lib/rounding/picks.ts");
  },
  load(id){
   if(id==="\0editor-store")return "export const useScene = null;";
  }
 }],
 build:{
  outDir:"../generated",emptyOutDir:false, minify:false,
  lib:{entry:"src/lib/plateParts.ts",formats:["es"],fileName:()=>"plateParts.mjs"}
 }
});
