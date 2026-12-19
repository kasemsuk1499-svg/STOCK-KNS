import {type StockRecord,type StockInput,type PalletDetail} from './stock-types';
import {type CountLocation,type CountLine,type CountScope,inputFrom,isDamage,normalizeLocation,locationGroup} from './count-types';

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
export function buildMovePlan(moves:CountMove[]){
 const sources=new Map<string,MoveRemainder>(),ids=new Set<string>(),revs=new Map<string,StockRecord>();
 const inserts:(StockInput&{id:string})[]=[];
 for(const m of moves){
  const r=m.source;if(!r||!m.id||ids.has(m.id)||normalizeLocation(r.location)===normalizeLocation(m.to)||!int(m.bags)||!int(m.pallets)||(!m.bags&&!m.pallets)||!locationGroup(m.to,'normal'))throw Error('รายการย้ายไม่ถูกต้อง ต้องระบุต้นทาง ปลายทาง และจำนวน');
  ids.add(m.id);const original=revs.get(r.id);if(original&&(original.updated!==r.updated||!sameStock(original,r)))throw Error('ต้นทางมีข้อมูลคนละเวอร์ชัน กรุณาเช็กใหม่');revs.set(r.id,r);
  const detail=r.palletDetails||[];if(!Array.isArray(m.detailQty)||m.detailQty.length!==detail.length||!m.detailQty.every(int)||(detail.length&&m.detailQty.reduce((s,q)=>s+q,0)!==m.pallets)||(r.type==='pallet'&&m.bags!==0))throw Error('จำนวนหรือชนิดพาเลทที่ย้ายไม่ถูกต้อง');
  const rest=sources.get(r.id)||{id:r.id,location:r.location,updated:r.updated,bags:r.bags,pallets:r.pallets,palletDetails:detail.map(d=>({...d})),originalBags:r.bags,originalPallets:r.pallets};
  rest.bags-=m.bags;rest.pallets-=m.pallets;rest.palletDetails=rest.palletDetails.map((d,i)=>({...d,qty:d.qty-m.detailQty[i]}));
  if(rest.bags<0||rest.pallets<0||rest.palletDetails.some(d=>d.qty<0))throw Error(`ยอดต้นทาง ${r.location} ของ ${r.product} / ${r.batch} ไม่พอสำหรับย้าย`);
  sources.set(r.id,rest);inserts.push({...movedStock(m),id:'inv-move-'+m.id});
 }
 return {sources:[...sources.values()].map(r=>({...r,palletDetails:r.palletDetails.filter(d=>d.qty>0)})),inserts};
}
export const checkedMoves=(locations:CountLocation[],except?:string)=>locations.filter(l=>l.state==='checked'&&l.id!==except).flatMap(l=>l.moves||[]);
export function movesForLocation(moves:CountMove[],loc:Pick<CountLocation,'location'|'scope'>){return moves.filter(m=>moveScope(m.source)===loc.scope&&(m.source.location===loc.location||m.to===loc.location));}
export function projectedLines(loc:Pick<CountLocation,'location'|'scope'|'expected'>,moves:CountMove[],previous:CountLine[]=[]):CountLine[]{
 const plan=buildMovePlan(moves);const remainders=new Map(plan.sources.map(r=>[r.id,r]));const previousMap=new Map(previous.map(l=>[l.id,l]));const relevant=movesForLocation(moves,loc);
 const preserve=(line:CountLine)=>{const prev=previousMap.get(line.id);return prev?{...line,note:prev.note,checked:prev.checked&&sameStock(prev.actual,line.actual)}:line;};
 const lines=loc.expected.map(r=>{const rest=remainders.get(r.id);const actual=rest?{...inputFrom(r),bags:rest.bags,pallets:rest.pallets,palletDetails:rest.palletDetails}:inputFrom(r);return preserve({id:r.id,expectedId:r.id,stockId:r.id,actual,checked:false,note:''});});
 for(const m of relevant.filter(m=>m.to===loc.location)){const id='inv-move-'+m.id;lines.push(preserve({id,expectedId:null,stockId:id,actual:movedStock(m),checked:false,note:''}));}
 return lines;
}
export function matchesProjection(lines:CountLine[],target:CountLine[]){const map=new Map(lines.map(l=>[l.id,l]));return map.size===lines.length&&lines.length===target.length&&target.every(l=>{const p=map.get(l.id);return !!p&&p.expectedId===l.expectedId&&p.stockId===l.stockId&&sameStock(p.actual,l.actual);});}
export function canonicalMoveLocation(value:string,known:string[]){const name=value.trim();if(!name||name.length>150)throw Error('ระบุโลเคชั่นปลายทาง');const names=[...new Set(known)];const exact=names.find(l=>l.toLowerCase()===name.toLowerCase());if(exact)return exact;const near=names.filter(l=>normalizeLocation(l)===normalizeLocation(name));if(near.length>1)throw Error('ชื่อโลเคชั่นซ้ำ กรุณาเลือกชื่อเต็ม');if(near.length)return near[0];if(/^pending$/i.test(name))return 'Pending';if(!locationGroup(name,'normal'))throw Error('ปลายทางต้องเป็นโลเคชั่น A B C D หรือ Pending');return /^[0-9]*[ABCD]-[0-9]+$/i.test(name)&&names.some(l=>/^location /i.test(l))?'Location '+name.toUpperCase():name;}
export function availableForMove(source:StockRecord,moves:CountMove[]){const selected=moves.filter(m=>m.source.id===source.id);return {bags:source.bags-selected.reduce((n,m)=>n+m.bags,0),pallets:source.pallets-selected.reduce((n,m)=>n+m.pallets,0),details:(source.palletDetails||[]).map((p,i)=>p.qty-selected.reduce((n,m)=>n+(m.detailQty[i]||0),0))};}
