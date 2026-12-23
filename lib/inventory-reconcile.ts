import {type StockInput,unitWeight,proFromItem} from './stock-types';
export type Totals={bags:number;pallets:number;kg:number;rows:number};
export type Allocation={location:string;status:string;receiptDate:string|null;item:string;pro:number;qty:number};
export type InventoryChange={key:string;item:string;batch:string;type:'jumbo'|'paper'|'pallet';pro:number;before:number;after:number;out:number;incoming:number;beforeAlloc:Allocation[];afterAlloc:Allocation[];allocationChanged:boolean};
export type ImportSummary={before:Totals;after:Totals;exportBags:number;exportKg:number;exportPallets:number;receivedBags:number;receivedKg:number;receivedPallets:number;changed:number;relocated:number;exportGroups:number};
export type ArchivedRound={id:string;counter:string;pro:number;createdAt:string;locations:number;checked:number};
export type ImportReportMeta={id:string;createdAt:string;fileName:string;summary:ImportSummary;archivedRounds:ArchivedRound[]};
export type ImportReport=ImportReportMeta&{changes:InventoryChange[]};
export const inventoryTotals=(rows:StockInput[]):Totals=>rows.reduce((a,r)=>({bags:a.bags+r.bags,pallets:a.pallets+r.pallets,kg:a.kg+r.bags*unitWeight(r.type),rows:a.rows+1}),{bags:0,pallets:0,kg:0,rows:0});
const norm=(s:string|null|undefined)=>(s||'').trim().replace(/\s+/g,' ').toLowerCase();
const locNorm=(s:string)=>/pending|เพนดิ้ง/i.test(s)?'pending':norm(s).replace(/^location\s+/,'');
const allocKey=(a:Allocation)=>JSON.stringify([locNorm(a.location),norm(a.status),a.receiptDate,norm(a.item),a.pro]);
function collect(rows:StockInput[]){
 const groups=new Map<string,{item:string;batch:string;type:InventoryChange['type'];pro:number;alloc:Map<string,Allocation>;total:number}>();
 function add(r:StockInput,type:InventoryChange['type'],item:string,qty:number,status:string,receiptDate:string|null,pro:number){if(qty<=0)return;
  // Flour is matched across the warehouse by Item Number + Batch + bag type.
  // Pallet totals are matched by Batch independent of attached flour or pallet type;
  // type/status changes remain visible in allocations without inventing shipments.
  const key=JSON.stringify([type,type==='pallet'?'':norm(item),norm(r.batch)]);let g=groups.get(key);if(!g){g={item:type==='pallet'?'พาเลททั้งหมดของ Batch':item,batch:r.batch,type,pro:type==='pallet'?0:proFromItem(r.batch,item),alloc:new Map(),total:0};groups.set(key,g)}
  const a:Allocation={location:r.location,status,receiptDate,item,pro,qty},k=allocKey(a),prev=g.alloc.get(k);if(prev)prev.qty+=qty;else g.alloc.set(k,a);g.total+=qty;
 }
 for(const r of rows){if(r.type!=='pallet')add(r,r.type,r.product,r.bags,r.inventoryStatus,r.receiptDate,r.pro);let known=0;for(const d of r.palletDetails||[]){add(r,'pallet',d.item,d.qty,d.status,d.receiptDate,r.pro);known+=d.qty;}if(r.pallets>known)add(r,'pallet',r.type==='pallet'?r.product:'พาเลทไม่ระบุชนิด',r.pallets-known,r.inventoryStatus,r.receiptDate,r.pro);}
 return groups;
}
export function reconcileInventory(before:StockInput[],after:StockInput[]):{summary:ImportSummary;changes:InventoryChange[]}{
 const old=collect(before),next=collect(after),changes:InventoryChange[]=[];
 const summary:ImportSummary={before:inventoryTotals(before),after:inventoryTotals(after),exportBags:0,exportKg:0,exportPallets:0,receivedBags:0,receivedKg:0,receivedPallets:0,changed:0,relocated:0,exportGroups:0};
 for(const key of new Set([...old.keys(),...next.keys()])){const a=old.get(key),b=next.get(key),g=b||a!;const before=a?.total||0,after=b?.total||0,out=Math.max(0,before-after),incoming=Math.max(0,after-before);const allocations=(s:typeof a)=>[...(s?.alloc.values()||[])].sort((x,y)=>allocKey(x).localeCompare(allocKey(y)));const aa=allocations(a),bb=allocations(b);const signature=(x:Allocation[])=>JSON.stringify(x.map(a=>[allocKey(a),a.qty]));const allocationChanged=signature(aa)!==signature(bb);if(!allocationChanged&&before===after)continue;
  const c={key,item:g.item,batch:g.batch,type:g.type,pro:g.pro,before,after,out,incoming,beforeAlloc:aa,afterAlloc:bb,allocationChanged};changes.push(c);
  if(out)summary.exportGroups++;if(!out&&!incoming&&allocationChanged)summary.relocated++;if(g.type==='pallet'){summary.exportPallets+=out;summary.receivedPallets+=incoming}else{summary.exportBags+=out;summary.exportKg+=out*unitWeight(g.type);summary.receivedBags+=incoming;summary.receivedKg+=incoming*unitWeight(g.type)}
 }
 summary.changed=changes.length;changes.sort((a,b)=>Number(b.out>0)-Number(a.out>0)||Number(b.incoming>0)-Number(a.incoming>0)||a.item.localeCompare(b.item)||a.batch.localeCompare(b.batch));return {summary,changes};
}
export const changeStatus=(c:InventoryChange)=>c.out?'ส่งออก':c.incoming?'ยอดเพิ่ม':'เปลี่ยนโล/สถานะ/รายละเอียด';
