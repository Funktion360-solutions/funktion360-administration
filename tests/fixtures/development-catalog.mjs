export const fixture={schemaVersion:1,sourceSha:"1".repeat(40),observedAt:"2026-01-01T10:00:00Z",products:[
{id:"demo-a",name:"Demo A",stage:"planned",ci:"unknown",repo:"example/demo-a",head:"a".repeat(40),dependencies:[],task:{id:"DEMO-A",title:"Confirm source",priority:"P1",impact:5,urgency:4,unlocks:5,effort:2,blocked:false,accept:"Source confirmed",reason:"Unblocks pilot"}},
{id:"demo-b",name:"Demo B",stage:"tested",ci:"success",repo:"example/demo-b",head:"b".repeat(40),dependencies:["demo-a"],task:{id:"DEMO-B",title:"Run release check",priority:"P0",impact:5,urgency:5,unlocks:2,effort:3,blocked:true,accept:"Evidence recorded",reason:"Waiting for source"}}
]};
