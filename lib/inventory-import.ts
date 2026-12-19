import {isPending, proFromItem, type PalletDetail, type StockInput, type StockType} from './stock-types';
export const HEADERS = ['Item Number','Location','Qty','UOM','Inventory Status','Batch','Receipt Date'] as const;
const norm = (v: unknown) => String(v ?? '').trim();
const lower = (v: unknown) => norm(v).toLowerCase();
const key = (...values: unknown[]) => JSON.stringify(values.map(lower));
export function receiptDate(value: unknown): string | null {
 if(value===null||value===undefined||value==='') return null;
 if(value instanceof Date && !isNaN(value.valueOf())) return value.toISOString().slice(0,10);
 if(typeof value==='number' && Number.isFinite(value) && value>=1 && value<100000) return new Date(Date.UTC(1899,11,30)+Math.floor(value)*86400000).toISOString().slice(0,10);
 const s=norm(value), match=s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[ T].*)?$/) || s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
 if(match){const [y,m,d]=match[1].length===4?[+match[1],+match[2],+match[3]]:[+match[3],+match[2],+match[1]];const date=new Date(Date.UTC(y,m-1,d));if(date.getUTCFullYear()===y&&date.getUTCMonth()===m-1&&date.getUTCDate()===d)return date.toISOString().slice(0,10);}
 throw Error('Receipt Date ไม่ถูกต้อง');
}
function identify(uom:string): StockType | null {const s=lower(uom); if(/^(pallets?|พาเลท|เลท)$/.test(s))return 'pallet';if(/850\s*(kgs?|กก\.?)/.test(s))return 'jumbo';if(/25\s*(kgs?|กก\.?)/.test(s))return 'paper';return null;}
export type ImportResult = {rows: StockInput[]; sourceRows: number; productRows: number; palletRows: number; productQty: number; palletQty: number; pendingQty: number; pendingRows: number; reassignedQty: number; ambiguousQty: number; errors: string[]};
export function parseInventory(sheet: unknown[][]): ImportResult {
 const headerIndex=sheet.findIndex(r=>HEADERS.every(h=>r.some(v=>lower(v)===h.toLowerCase())));if(headerIndex<0)throw Error('ไม่พบหัวคอลัมน์ทั้ง 7 ช่องของ InventoryItem');
 const indexes=HEADERS.map(h=>sheet[headerIndex].findIndex(v=>lower(v)===h.toLowerCase()));
 const result:ImportResult={rows:[],sourceRows:0,productRows:0,palletRows:0,productQty:0,palletQty:0,pendingQty:0,pendingRows:0,reassignedQty:0,ambiguousQty:0,errors:[]};
 const products=new Map<string,StockInput>();const pallets:{row:StockInput;qty:number}[]=[];
 for(let i=headerIndex+1;i<sheet.length;i++){
  const v=indexes.map(j=>sheet[i]?.[j]);if(v.every(x=>norm(x)===''))continue;
  result.sourceRows++;
  const [item,loc,rawQty,uom,status,batch,rawDate]=v;
  const product=norm(item),sourceLocation=norm(loc),batchText=norm(batch),unit=norm(uom),inventoryStatus=norm(status),type=identify(unit);
  const qty=typeof rawQty==='number'?rawQty: norm(rawQty)===''?NaN:Number(norm(rawQty).replace(/,/g,''));
  try{if(!product||!sourceLocation||!batchText||!unit||!inventoryStatus||[product,sourceLocation,batchText,unit,inventoryStatus].some(x=>x.length>150)||!type||!Number.isSafeInteger(qty)||qty<0||qty>100000000)throw Error('ข้อมูล Item/Location/Batch/Qty/UOM/Status ไม่ถูกต้องหรือไม่รองรับ');
   const row:StockInput={location:isPending(sourceLocation)?'Pending':sourceLocation,sourceLocation,product,batch:batchText,pro:proFromItem(batchText,product),type,bags:type==='pallet'?0:qty,pallets:0,uom:unit,inventoryStatus,receiptDate:receiptDate(rawDate),palletDetails:[]};
   if(type==='pallet'){result.palletRows++;result.palletQty+=qty;pallets.push({row,qty});}else{result.productRows++;result.productQty+=qty;const k=key(row.location,row.product,row.batch,row.uom,row.inventoryStatus,row.receiptDate);const prev=products.get(k);if(prev)prev.bags+=qty;else products.set(k,row);}
  }catch(e){result.errors.push(`แถว ${i+1}: ${e instanceof Error?e.message:'ข้อมูลไม่ถูกต้อง'}`);}
 }
 const byBatch=new Map<string,StockInput[]>();for(const row of products.values()){if(isPending(row.location))continue;const k=lower(row.batch);byBatch.set(k,[...(byBatch.get(k)||[]),row]);}
 const pending=new Map<string,StockInput>();
 function attach(target: StockInput,p: StockInput,qty:number){const detail:PalletDetail={item:p.product,qty,status:p.inventoryStatus,receiptDate:p.receiptDate,sourceLocation:p.sourceLocation||p.location}; const prior=target.palletDetails.find(x=>key(x.item,x.status,x.receiptDate,x.sourceLocation)===key(detail.item,detail.status,detail.receiptDate,detail.sourceLocation));if(prior)prior.qty+=qty;else target.palletDetails.push(detail);target.pallets+=qty;}
 for(const {row:p,qty} of pallets){
  let candidates=byBatch.get(lower(p.batch))||[];let ambiguous=false;
  if(isPending(p.location)) candidates=[];
  else {const sameLoc=candidates.filter(r=>lower(r.location)===lower(p.location));if(sameLoc.length)candidates=sameLoc;
    // Do not guess if one batch has several possible products or destinations.
    const targets=new Set(candidates.map(r=>key(r.location,r.product,r.uom)));if(targets.size>1){ambiguous=true;candidates=[];}}
  if(candidates.length){const score=(r:StockInput)=>(r.receiptDate===p.receiptDate?2:0)+(lower(r.inventoryStatus)===lower(p.inventoryStatus)?1:0);const target=[...candidates].sort((a,b)=>score(b)-score(a)||String(a.receiptDate).localeCompare(String(b.receiptDate))||a.inventoryStatus.localeCompare(b.inventoryStatus))[0];attach(target,p,qty);if(lower(target.location)!==lower(p.location))result.reassignedQty+=qty;}
  else {const k=key(p.product,p.batch,p.inventoryStatus,p.receiptDate,p.sourceLocation);let target=pending.get(k);if(!target){target={...p,location:'Pending',palletDetails:[],pallets:0};pending.set(k,target);}attach(target,p,qty);result.pendingQty+=qty;if(ambiguous)result.ambiguousQty+=qty;}
 }
 result.rows=[...products.values(),...pending.values()];result.pendingRows=pending.size;
 return result;
}
