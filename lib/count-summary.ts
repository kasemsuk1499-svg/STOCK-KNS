import {type StockInput,type StockRecord,unitWeight} from './stock-types';
import {type CountScope,type CountPro,isDamage,matchesCountPro,sumStock} from './count-types';
import {type CountMove,buildMovePlan} from './count-moves';
export type StockTotals=ReturnType<typeof sumStock>;
export type BatchSummary=StockTotals&{batch:string};
export type ProductSummary=StockTotals&{product:string;batches:BatchSummary[]};
const zero=()=>({bags:0,pallets:0,kg:0});
const add=(t:StockTotals,r:StockInput)=>{t.bags+=r.bags;t.pallets+=r.pallets;t.kg+=r.bags*unitWeight(r.type)};
// Exact Item Number and Batch keys preserve the imported inventory identities.
export function countProductSummary(rows:StockInput[]):ProductSummary[]{
 const groups=new Map<string,{totals:StockTotals;batches:Map<string,StockTotals>}>();
 for(const r of rows){let g=groups.get(r.product);if(!g){g={totals:zero(),batches:new Map()};groups.set(r.product,g)}add(g.totals,r);let b=g.batches.get(r.batch);if(!b){b=zero();g.batches.set(r.batch,b)}add(b,r);}
 return Array.from(groups,([product,g])=>({product,...g.totals,batches:Array.from(g.batches,([batch,totals])=>({batch,...totals})).sort((a,b)=>a.batch.localeCompare(b.batch,undefined,{numeric:true}))})).sort((a,b)=>a.product.localeCompare(b.product,undefined,{numeric:true}));
}
// Non-counted promotions and the other Damage scope retain their reported stock.
// Include linked moves in those other scopes without treating them as counted.
export function wholeLocationRows(location:string,scope:CountScope,pro:CountPro,projected:StockInput[],warehouse:StockRecord[],moves:CountMove[]):StockInput[]{
 const selected=(r:StockInput)=>matchesCountPro(pro,r.pro)&&isDamage(r.inventoryStatus)===(scope==='damage');
 const plan=buildMovePlan(moves),rest=new Map(plan.sources.map(r=>[r.id,r]));
 const outside=warehouse.filter(r=>r.location===location&&!selected(r)).map(r=>{const v=rest.get(r.id);return v?{...r,bags:v.bags,pallets:v.pallets,palletDetails:v.palletDetails}:r});
 const incoming=plan.inserts.filter(r=>r.location===location&&!selected(r));return [...projected,...outside,...incoming];
}
