import {type StockRecord,type StockInput,type PalletDetail} from './stock-types';
import {type CountLocation,type CountLine,type CountScope,type CountPro,matchesCountPro,inputFrom,isDamage,normalizeLocation,locationGroup} from './count-types';

// An immutable source snapshot is stored with the transfer, never a new free-form stock item.
export type CountMove={id:string;source:StockRecord;to:string;bags:number;pallets:number;detailQty:number[]};
export type MoveRemainder={id:string;location:string;updated:string;bags:number;pallets:number;palletDetails:PalletDetail[];originalBags:number;originalPallets:number};
const int=(n:unknown):n is number=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=0;
export const moveScope=(r:StockRecord):CountScope=>isDamage(r.inventoryStatus)?'damage':'normal';
export function movedStock(move:CountMove):StockInput {
 return {...inputFrom(move.source),location:move.to,bags:move.bags,pallets:move.pallets,palletDetails:(move.source.palletDetails||[]).map((d,i)=>({...d,qty:move.detailQty[i]||0})).filter(d=>d.qty>0)};
}
export function sameStock(a:StockInput,b:StockInput){
 const key=(r:StockInput)=>JSON.stringify([r.location,r.product,r.batch,r.pro,r.type,r.bags,r.pallets,r.uom??null,r.inventoryStatus,r.receiptDate??null,r.sourceLocation??null,(r.palletDetails||[]).filter(d=>d.qty>0).map(d=>[d.item,d.qty,d.status,d.receiptDate??null,d.sourceLocation]).sort((x,y)=>JSON.stringify(x).localeCompare(JSON.stringify(y)))]);
 return key(a)===key(b);
}
// A transfer creates an addressable projected row, which can itself be moved again.
export const moveStockId=(id:string)=>'inv-move-'+id;
export function transferSource(move:CountMove):StockRecord{return {...movedStock(move),id:moveStockId(move.id),updated:'pending:'+move.id};}
export function orderedMoves(moves:CountMove[]):CountMove[]{
 const byId=new Map<string,CountMove>();for(const m of moves){if(!m?.source||!m.id||byId.has(moveStockId(m.id)))throw Error('รหัสรายการย้ายซ้ำหรือไม่ถูกต้อง');byId.set(moveStockId(m.id),m);}
 const done=new Set<string>(),visiting=new Set<string>(),out:CountMove[]=[];
 function visit(m:CountMove){if(done.has(m.id))return;if(visiting.has(m.id))throw Error('รายการย้ายอ้างอิงวนซ้ำ');visiting.add(m.id);const parent=byId.get(m.source.id);if(parent)visit(parent);visiting.delete(m.id);done.add(m.id);out.push(m);}
 for(const m of moves)visit(m);return out;
}
export function buildMovePlan(moves:CountMove[]){
 const sorted=orderedMoves(moves),sources=new Map<string,MoveRemainder>(),revs=new Map<string,StockRecord>(),virtual=new Map<string,StockRecord>();
 for(const m of sorted){
  const r=m.source;if(normalizeLocation(r.location)===normalizeLocation(m.to)||!int(m.bags)||!int(m.pallets)||(!m.bags&&!m.pallets)||!locationGroup(m.to,'normal'))throw Error('รายการย้ายไม่ถูกต้อง ต้องระบุต้นทาง ปลายทาง และจำนวน');
  const parent=virtual.get(r.id);if(parent&&(parent.updated!==r.updated||!sameStock(parent,r)))throw Error('ยอดรายการย้ายต้นทางเปลี่ยน กรุณาตรวจรายการใหม่');
  const original=revs.get(r.id);if(original&&(original.updated!==r.updated||!sameStock(original,r)))throw Error('ต้นทางมีข้อมูลคนละเวอร์ชัน กรุณาเช็กใหม่');revs.set(r.id,r);
  const detail=r.palletDetails||[];if(!Array.isArray(m.detailQty)||m.detailQty.length!==detail.length||!m.detailQty.every(int)||(detail.length&&m.detailQty.reduce((s,q)=>s+q,0)!==m.pallets)||(r.type==='pallet'&&m.bags!==0))throw Error('จำนวนหรือชนิดพาเลทที่ย้ายไม่ถูกต้อง');
  const rest=sources.get(r.id)||{id:r.id,location:r.location,updated:r.updated,bags:r.bags,pallets:r.pallets,palletDetails:detail.map(d=>({...d})),originalBags:r.bags,originalPallets:r.pallets};
  rest.bags-=m.bags;rest.pallets-=m.pallets;rest.palletDetails=rest.palletDetails.map((d,i)=>({...d,qty:d.qty-m.detailQty[i]}));
  if(rest.bags<0||rest.pallets<0||rest.palletDetails.some(d=>d.qty<0))throw Error(`ยอดต้นทาง ${r.location} ของ ${r.product} / ${r.batch} ไม่พอสำหรับย้าย`);
  sources.set(r.id,rest);const next=transferSource(m);virtual.set(next.id,next);
 }
 const remainder=(r:MoveRemainder)=>({...r,palletDetails:r.palletDetails.filter(d=>d.qty>0)});
 const projected=[...virtual.values()].map(r=>{const rest=sources.get(r.id);return rest?{...r,bags:rest.bags,pallets:rest.pallets,palletDetails:remainder(rest).palletDetails}:r});
 return {sources:[...sources.values()].filter(r=>!virtual.has(r.id)).map(remainder),inserts:projected.filter(r=>r.bags||r.pallets).map(r=>({...inputFrom(r),id:r.id})),projected};
}
export const checkedMoves=(locations:CountLocation[],except?:string)=>locations.filter(l=>l.state==='checked'&&l.id!==except).flatMap(l=>l.moves||[]);
export const savedMoves=(locations:CountLocation[],except?:string)=>locations.filter(l=>l.id!==except).flatMap(l=>l.moves||[]);
export function moveSources(rows:StockRecord[],moves:CountMove[]){return [...rows,...orderedMoves(moves).map(transferSource)];}
export function movesForLocation(moves:CountMove[],loc:Pick<CountLocation,'location'|'scope'>){return moves.filter(m=>moveScope(m.source)===loc.scope&&(m.source.location===loc.location||m.to===loc.location));}
export function projectedLines(loc:Pick<CountLocation,'location'|'scope'|'expected'>,moves:CountMove[],previous:CountLine[]=[]):CountLine[]{
 const plan=buildMovePlan(moves);const remainders=new Map(plan.sources.map(r=>[r.id,r]));const previousMap=new Map(previous.map(l=>[l.id,l]));
 const preserve=(line:CountLine)=>{const prev=previousMap.get(line.id);return prev?{...line,note:prev.note,checked:prev.checked&&sameStock(prev.actual,line.actual)}:line;};
 const lines=loc.expected.map(r=>{const rest=remainders.get(r.id);const actual=rest?{...inputFrom(r),bags:rest.bags,pallets:rest.pallets,palletDetails:rest.palletDetails}:inputFrom(r);return preserve({id:r.id,expectedId:r.id,stockId:r.id,actual,checked:false,note:''});});
 for(const r of plan.projected.filter(r=>r.location===loc.location&&moveScope(r)===loc.scope)){const id=r.id;lines.push(preserve({id,expectedId:null,stockId:id,actual:inputFrom(r),checked:false,note:''}));}
 return lines;
}
export function matchesProjection(lines:CountLine[],target:CountLine[]){const map=new Map(lines.map(l=>[l.id,l]));return map.size===lines.length&&lines.length===target.length&&target.every(l=>{const p=map.get(l.id);return !!p&&p.expectedId===l.expectedId&&p.stockId===l.stockId&&sameStock(p.actual,l.actual);});}
export function canonicalMoveLocation(value:string,known:string[]){const name=value.trim();if(!name||name.length>150)throw Error('ระบุโลเคชั่นปลายทาง');const names=[...new Set(known)];const exact=names.find(l=>l.toLowerCase()===name.toLowerCase());if(exact)return exact;const near=names.filter(l=>normalizeLocation(l)===normalizeLocation(name));if(near.length>1)throw Error('ชื่อโลเคชั่นซ้ำ กรุณาเลือกชื่อเต็ม');if(near.length)return near[0];if(/^pending$/i.test(name))return 'Pending';if(!locationGroup(name,'normal'))throw Error('ปลายทางต้องเป็นโลเคชั่น A B C D หรือ Pending');return /^[0-9]*[ABCD]-[0-9]+$/i.test(name)&&names.some(l=>/^location /i.test(l))?'Location '+name.toUpperCase():name;}
export function availableForMove(source:StockRecord,moves:CountMove[]){const selected=moves.filter(m=>m.source.id===source.id);return {bags:source.bags-selected.reduce((n,m)=>n+m.bags,0),pallets:source.pallets-selected.reduce((n,m)=>n+m.pallets,0),details:(source.palletDetails||[]).map((p,i)=>p.qty-selected.reduce((n,m)=>n+(m.detailQty[i]||0),0))};}
// Reconstruct every virtual source from its parent transfer; only warehouse roots
// may use a real stock snapshot. Validation is independent of location save order.
export function authoritativeMoves(anchors:{anchor:CountLocation;raw:unknown}[],rows:StockRecord[],locations:CountLocation[],pro:CountPro):CountMove[]{
 const owners=new Map<string,CountLocation>(),rawMoves:CountMove[]=[];for(const {anchor,raw} of anchors){if(!Array.isArray(raw)||raw.length>1000)throw Error('รายการย้ายไม่ถูกต้อง');for(const m of raw){if(!m||typeof m.id!=='string'||!/^[a-zA-Z0-9-]{1,100}$/.test(m.id)||!m.source||typeof m.source.id!=='string'||owners.has(m.id))throw Error('รหัสรายการย้ายไม่ถูกต้อง');owners.set(m.id,anchor);rawMoves.push(m);}}
 const map=new Map(rows.map(r=>[r.id,r]));for(const m of rawMoves)if(map.has(moveStockId(m.id)))throw Error('รหัสรายการย้ายซ้ำกับสต็อกเดิม');const result:CountMove[]=[];
 for(const m of orderedMoves(rawMoves)){const source=map.get(m.source.id),anchor=owners.get(m.id)!;if(!source||source.updated!==m.source.updated||!sameStock(source,m.source))throw Error('สต็อกต้นทางหรือรายการย้ายก่อนหน้าเปลี่ยนแล้ว กรุณาเลือกต้นทางใหม่');if(!matchesCountPro(pro,source.pro))throw Error('สินค้าต้นทางไม่อยู่ในโปรที่เลือกรอบนับ');if(typeof m.to!=='string'||!m.to.trim()||m.to.trim().length>150)throw Error('ระบุโลเคชั่นปลายทาง');const to=canonicalMoveLocation(m.to,[...Array.from(map.values(),r=>r.location),...locations.map(l=>l.location)]);if(moveScope(source)!==anchor.scope||!(source.location===anchor.location||to===anchor.location))throw Error('การย้ายต้องเกี่ยวข้องกับโลเคชั่นและกลุ่มที่กำลังนับ');const move={id:m.id,source,to,bags:m.bags,pallets:m.pallets,detailQty:m.detailQty};result.push(move);if(!Array.isArray(move.detailQty))throw Error('ชนิดพาเลทไม่ถูกต้อง');map.set(moveStockId(m.id),transferSource(move));}
 buildMovePlan(result);return result;
}

// Searchable stock reflects all saved transfers, including virtual destinations.
export function latestMoveStock(rows:StockRecord[],moves:CountMove[]):StockRecord[]{const plan=buildMovePlan(moves),rest=new Map(plan.sources.map(r=>[r.id,r]));return [...rows.map(r=>{const v=rest.get(r.id);return v?{...r,bags:v.bags,pallets:v.pallets,palletDetails:v.palletDetails}:r}),...plan.projected].filter(r=>r.bags>0||r.pallets>0);}
