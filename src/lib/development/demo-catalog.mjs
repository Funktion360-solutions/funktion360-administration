// Synthetic pilot only. Never import an internal Governance catalog here.
import { createHash } from "node:crypto";

const products = [
  {id:"demo-service",name:"Demo · Serviceplatform",stage:"implemented",ci:"failure",repo:null,head:null,dependencies:[],task:{id:"DEMO-101",title:"Afklar den fejlede test",priority:"P0",impact:5,urgency:5,unlocks:4,effort:2,blocked:false,reason:"En simuleret CI-fejl blokerer næste releasekontrol.",accept:"Testen kan reproduceres, rettes og genkøres."}},
  {id:"demo-platform",name:"Demo · Fælles platform",stage:"planned",ci:"unknown",repo:null,head:null,dependencies:[],task:{id:"DEMO-102",title:"Bekræft kildegrundlag",priority:"P1",impact:5,urgency:4,unlocks:5,effort:2,blocked:false,reason:"Et verificeret katalog frigør de næste opgaver.",accept:"Kilde, ejer og acceptkriterier er registreret."}},
  {id:"demo-interface",name:"Demo · Brugerportal",stage:"tested",ci:"success",repo:null,head:null,dependencies:["demo-service"],task:{id:"DEMO-103",title:"Gennemfør stagingaccept",priority:"P1",impact:4,urgency:4,unlocks:2,effort:3,blocked:true,reason:"Afventer et forudgående testgrundlag.",accept:"Stagingaccept dokumenteres separat fra CI."}},
  {id:"demo-docs",name:"Demo · Dokumentation",stage:"tested",ci:"success",repo:null,head:null,dependencies:[],task:{id:"DEMO-104",title:"Opdater handover",priority:"P2",impact:3,urgency:3,unlocks:2,effort:1,blocked:false,reason:"Næste udviklingssession skal kunne fortsætte fra kilden.",accept:"Handover indeholder commit, tests og næste opgave."}},
  {id:"demo-release",name:"Demo · Releasekontrol",stage:"planned",ci:"unknown",repo:null,head:null,dependencies:["demo-interface"],task:{id:"DEMO-105",title:"Verificér releasegrundlag",priority:"P1",impact:4,urgency:3,unlocks:2,effort:3,blocked:true,reason:"Afventer stagingaccept.",accept:"Deployreferencer og smoke-test er dokumenteret."}}
];

export const DEMO_PRODUCT_IDS = Object.freeze(products.map(p=>p.id));
export const DEMO_MODULE_PERMISSION = "development.read";
export function demoResourcePermission(id) {
  if (!DEMO_PRODUCT_IDS.includes(id)) throw new Error("Unknown synthetic resource");
  return "development.read_" + id.replaceAll("-", "_");
}
const digest = createHash("sha1").update(JSON.stringify(products)).digest("hex");

export function createDemoSnapshot(now = Date.now()) {
  return {schemaVersion:1,sourceSha:digest,observedAt:new Date(now).toISOString(),products:structuredClone(products)};
}

// These callbacks must be supplied by the trusted server host, not by the browser.
export async function resolveDemoAccess({checkModule,checkResource}) {
  try {
    if (await checkModule() !== true) return null;
    const checks = await Promise.all(DEMO_PRODUCT_IDS.map(async id => ({
      id,allowed:await checkResource(demoResourcePermission(id))
    })));
    if (checks.some(c=>typeof c.allowed!=="boolean")) return null;
    return {authorized:true,revoked:false,allowedIds:checks.filter(c=>c.allowed).map(c=>c.id)};
  } catch {
    return null;
  }
}
