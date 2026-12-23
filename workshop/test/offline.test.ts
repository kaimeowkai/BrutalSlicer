vi.mock("../src/lib/csgAsync",()=>({peekEvaluated:()=>undefined}));
import {it,expect,vi} from "vitest";
// @ts-expect-error Node is only available to tests.
import {writeFileSync} from "node:fs";
import {BoxGeometry, Mesh} from "three";
import {STLExporter} from "three/addons/exporters/STLExporter.js";
import {stepText,shells} from "../src/lib/localStep";
import {indexedScrewClampParts} from "../src/lib/indexedScrewClamp";
import {serializeSceneModel} from "../src/lib/exportStl";
import {manifoldReady} from "../src/lib/manifold";
import type {GroupNode,Project} from "../src/types/scene";

vi.mock("../vendor/manifold/manifold.wasm?url",async()=>{
  // @ts-expect-error Test-only Node import.
  const {resolve}=await import("node:path");
  return {default:resolve("vendor/manifold/manifold.wasm")};
});
vi.mock("../src/state/store",()=>({useScene:{getState:vi.fn(),setState:vi.fn()}}));
it("exports a closed, dimensioned STEP without an external service",()=>{
  const buffer=(new STLExporter().parse(new Mesh(new BoxGeometry(40,20,8)),{binary:true}) as DataView).buffer as ArrayBuffer;
  const step=stepText([{buffer}]);
  expect(step).toContain("FACETED_BREP(");
  expect(step).toContain(".MILLI.,.METRE.");
  writeFileSync("coverage/fixtures/block.step",step);
  const open=buffer.slice(0,buffer.byteLength-50);new DataView(open).setUint32(80,11,true);
  expect(()=>stepText([{buffer:open}])).toThrow(/Open edges/);
});
it("evaluates a three-piece clamp with local Manifold and checks shell closure",async()=>{
  expect(await manifoldReady).toBe(true);
  const parts=indexedScrewClampParts({workWidth:100,workDepth:50,minOpening:12,maxOpening:72,step:10,pegDiameter:5,clearance:.3});
  const group:GroupNode={id:"clamp",type:"group",label:"M4",childIds:parts.map(n=>n.id),position:[0,0,0],rotation:[0,0,0],scale:[1,1,1]};
  const p:Project={name:"Clamp",version:1,id:"project",rootOrder:["clamp"],nodes:{clamp:group,...Object.fromEntries(parts.map(n=>[n.id,n]))}};
  const buffer=await serializeSceneModel(p,{strict:true}).blob!.arrayBuffer();
  expect(shells(buffer).groups.length).toBe(3);
  writeFileSync("coverage/fixtures/clamp.step",stepText([{buffer}]));
});
