import {isPro2,type StockInput,type PalletDetail} from './stock-types';
const short=(v:unknown):v is string=>typeof v==='string'&&!!v.trim()&&v.trim().length<=150;
const count=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0&&v<=100000000;
const validDate=(v:unknown):v is string|null=>v===null||(typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&!isNaN(Date.parse(v))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v);
export function validateStock(x:any): StockInput|null {
 if(!x||!short(x.location)||!short(x.product)||!short(x.batch)||![0,1,2].includes(x.pro)||!['jumbo','paper','pallet'].includes(x.type)||!count(x.bags)||!count(x.pallets)||(x.type==='pallet'&&x.bags!==0))return null;
 const inventoryStatus=x.inventoryStatus??'Available',uom=x.uom??null,receiptDate=x.receiptDate??null,sourceLocation=x.sourceLocation??null;
 if(!short(inventoryStatus)||(uom!==null&&!short(uom))||!validDate(receiptDate)||(sourceLocation!==null&&!short(sourceLocation)))return null;
 const details=x.palletDetails??[];if(!Array.isArray(details)||details.length>1000)return null;
 const palletDetails:PalletDetail[]=[];
 for(const d of details){if(!d||!short(d.item)||!count(d.qty)||!short(d.status)||!short(d.sourceLocation)||!validDate(d.receiptDate??null))return null;palletDetails.push({item:d.item.trim(),qty:d.qty,status:d.status.trim(),receiptDate:d.receiptDate??null,sourceLocation:d.sourceLocation.trim()});}
 if(palletDetails.length&&palletDetails.reduce((s,d)=>s+d.qty,0)!==x.pallets)return null;
 return {location:x.location.trim(),product:x.product.trim(),batch:x.batch.trim(),pro:isPro2(x.batch,x.product)?2:x.pro,type:x.type,bags:x.bags,pallets:x.pallets,uom,inventoryStatus:inventoryStatus.trim(),receiptDate,palletDetails,sourceLocation};
}
