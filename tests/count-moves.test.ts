import assert from 'node:assert/strict';
import {buildMovePlan,projectedLines,matchesProjection,canonicalMoveLocation,availableForMove,type CountMove} from '../lib/count-moves';
import {type StockRecord} from '../lib/stock-types';
const base:StockRecord={id:'one',location:'Location 1A-03',product:'QA',batch:'QA-BATCH',pro:1,type:'jumbo',bags:20,pallets:10,uom:'JB-850 Kgs',inventoryStatus:'Available',receiptDate:'2026-01-01',sourceLocation:'Location 1A-03',updated:'v1',palletDetails:[{item:'Plastic',qty:6,status:'Available',receiptDate:'2026-01-01',sourceLocation:'Location 1A-03'},{item:'Wooden',qty:4,status:'Available',receiptDate:null,sourceLocation:'Location 1A-03'}]};
const a:CountMove={id:'a',source:base,to:'Location 1B-01',bags:7,pallets:4,detailQty:[3,1]},b:CountMove={id:'b',source:base,to:'Pending',bags:13,pallets:6,detailQty:[3,3]};
const plan=buildMovePlan([a,b]);assert.equal(plan.sources[0].bags,0);assert.equal(plan.sources[0].pallets,0);assert.equal(plan.inserts.reduce((sum,x)=>sum+x.bags,0),base.bags);assert.equal(plan.inserts.reduce((sum,x)=>sum+x.pallets,0),base.pallets);assert.equal(plan.inserts[0].palletDetails[0].qty+plan.inserts[1].palletDetails[0].qty,6);assert.equal(plan.inserts[0].batch,base.batch);assert.equal(plan.inserts[0].receiptDate,base.receiptDate);
assert.deepEqual(availableForMove(base,[a]),{bags:13,pallets:6,details:[3,3]});
assert.throws(()=>buildMovePlan([a,{...b,bags:14}]));assert.throws(()=>buildMovePlan([a,{...b,detailQty:[4,2]}]));assert.throws(()=>buildMovePlan([a,a]));assert.throws(()=>buildMovePlan([{...a,to:'1a-03'}]));assert.throws(()=>buildMovePlan([{...a,bags:-5}]));
const from={location:base.location,scope:'normal' as const,expected:[base]},to={location:a.to,scope:'normal' as const,expected:[]};
const incoming=projectedLines(to,[a]);const outgoing=projectedLines(from,[a]);assert.equal(incoming[0].actual.bags,7);assert.equal(outgoing[0].actual.bags,13);assert.equal(outgoing[0].actual.palletDetails[0].qty,3);assert.equal(incoming[0].expectedId,null);
assert(!matchesProjection(projectedLines(from,[]),outgoing));assert(!matchesProjection([{...outgoing[0],actual:{...outgoing[0].actual,bags:99}}],outgoing));assert(matchesProjection(outgoing,outgoing));
assert.equal(canonicalMoveLocation('1B-01',[base.location,a.to]),a.to);assert.equal(canonicalMoveLocation('1B-02',[base.location,a.to]),'Location 1B-02');
console.log('PASS: partial transfers, exact pallet-type conservation, overdraw and duplicate rejection, counted source/destination projections, unauthorized quantity edit rejection.');
// Follow a pallet/batch across new virtual stock rows, even when anchors were saved out of order.
import {transferSource,latestMoveStock,orderedMoves,authoritativeMoves} from '../lib/count-moves';
import type {CountLocation} from '../lib/count-types';
const v=transferSource(a),c:CountMove={id:'c',source:v,to:'Location 1C-01',bags:5,pallets:3,detailQty:[2,1]};
const d:CountMove={id:'d',source:transferSource(c),to:base.location,bags:5,pallets:3,detailQty:[2,1]};
const ordered=orderedMoves([d,c,a]);assert.deepEqual(ordered.map(m=>m.id),['a','c','d']);
const chain=buildMovePlan([d,c,a]);assert.equal(chain.sources.length,1);assert.equal(chain.sources[0].id,base.id);assert.deepEqual(chain.inserts.map(r=>[r.location,r.bags,r.pallets]),[[a.to,2,1],[base.location,5,3]]);assert.equal(chain.inserts.reduce((n,r)=>n+r.bags,chain.sources[0].bags),base.bags);assert.equal(chain.inserts.reduce((n,r)=>n+r.pallets,chain.sources[0].pallets),base.pallets);
const live=latestMoveStock([base],[d,c,a]);assert.deepEqual(live.map(r=>[r.location,r.bags,r.pallets]),[[base.location,13,6],[a.to,2,1],[base.location,5,3]]);assert.equal(projectedLines(to,[d,c,a])[0].actual.bags,2);assert.equal(projectedLines({location:c.to,scope:'normal',expected:[]},[d,c,a])[0].actual.bags,0);assert.equal(availableForMove(v,[a,c,d]).bags,2);
assert.throws(()=>buildMovePlan([a,{...c,bags:8}]));assert.throws(()=>buildMovePlan([a,{...c,detailQty:[4,0],pallets:4}]));
const anchor=(location:string, id:string):CountLocation=>({id,location,scope:'normal',sessionId:'s',expected:[],actual:[],revision:1,state:'checked',note:'',updatedAt:'',checkedAt:null});const x=anchor(base.location,'a'),y=anchor(a.to,'b'),z=anchor(c.to,'c');
const anchors=[{anchor:z,raw:[d]},{anchor:y,raw:[c]},{anchor:x,raw:[a]}];assert.deepEqual(authoritativeMoves(anchors,[base],[x,y,z],1).map(m=>m.id),['a','c','d']);assert.throws(()=>authoritativeMoves(anchors.slice(0,2),[base],[x,y,z],1));assert.throws(()=>authoritativeMoves(anchors,[base],[x,y,z],2));assert.throws(()=>authoritativeMoves([{anchor:y,raw:[{...c,source:{...v,bags:100}}]},{anchor:x,raw:[a]}],[base],[x,y,z],1));
// A previously committed inv-move-* row is a real root, not a missing virtual parent.
const old={...base,id:'inv-move-old'};assert.equal(authoritativeMoves([{anchor:x,raw:[{...a,source:old}]}],[old],[x,y,z],1).length,1);
console.log('PASS: chained and return transfers, partial remainder in projected search, original root conservation, authoritative virtual source reconstruction, orphan/forged/cross-pro rejection.');
