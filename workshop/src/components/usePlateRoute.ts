import {useEffect} from "react";

// A new command from the plate replaces the previous tool popup. Keep
// its input values and the scene intact when returning to the workspace.
export function usePlateRoute(setOpen:(value:boolean)=>void){
  useEffect(()=>{
    const dismiss=()=>setOpen(false);
    window.addEventListener("brutal-plate-route",dismiss);
    return ()=>window.removeEventListener("brutal-plate-route",dismiss);
  },[setOpen]);
}
