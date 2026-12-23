import {type StockInput,type StockRecord,unitWeight,proFromItem} from './stock-types';
export type CountLine={id:string;expectedId:string|null;stockId:string;actual:StockInput;checked:boolean;note:string};
export type CountPro=0|1|2;
export const countProLabel=(p:number|null|undefined)=>p===1?'โปร 1':p===2?'โปร 2':'ทุกโปร';
export const matchesCountPro=(p:CountPro,stockPro:number)=>p===0||p===stockPro;
export type CountScope='normal'|'damage';
export type CountGroup='A'|'B'|'C'|'D'|'Pending'|'Damage';
export const COUNT_GROUPS:CountGroup[]=['A','B','C','D','Pending','Damage'];
export const isDamage=(status:string)=>status.trim().toLowerCase()==='damage';
export function locationGroup(location:string,scope:CountScope):CountGroup|null {if(scope==='damage')return 'Damage';if(/pending|เพนดิ้ง/i.test(location))return 'Pending';const m=location.match(/(?:^|\s)\d*([ABCD])(?:[-\s]|\d|$)/i);return m?m[1].toUpperCase() as CountGroup:null;}
import type { CountMove } from "./count-moves";
export type CountLocation={moves?:CountMove[];id:string;sessionId:string;location:string;scope:CountScope;expected:StockRecord[];actual:CountLine[];state:'draft'|'checked';revision:number;note:string;updatedAt:string;checkedAt:string|null};
export type CountSession={pro:CountPro;id:string;counter:string;status:'open'|'closed'|'superseded';createdAt:string;closedAt:string|null;note:string};
export type CountSummary=CountSession&{locations:number;checked:number};
export type LatestCount={pro:CountPro;location:string;scope:CountScope;counter:string;closedAt:string;sessionId:string;changed:number};
export type CountDetail={session:CountSession;locations:CountLocation[]};
export const inputFrom=(r:StockRecord):StockInput=>({location:r.location,product:r.product,batch:r.batch,pro:r.pro,type:r.type,bags:r.bags,pallets:r.pallets,uom:r.uom,inventoryStatus:r.inventoryStatus,receiptDate:r.receiptDate,palletDetails:r.palletDetails||[],sourceLocation:r.sourceLocation??null});
export function initialLines(expected:StockRecord[]):CountLine[]{return expected.map(r=>({id:r.id,expectedId:r.id,stockId:r.id,actual:inputFrom(r),checked:false,note:''}));}
export function newCountLine(location:string,id:string,scope:CountScope='normal'):CountLine{return {id,expectedId:null,stockId:'inv-count-'+id,checked:false,note:'',actual:{location,product:'',batch:'',pro:1,type:'jumbo',bags:0,pallets:0,uom:'JB-850 Kgs',inventoryStatus:scope==='damage'?'Damage':'Available',receiptDate:null,palletDetails:[],sourceLocation:location}};}
export function normalizeLocation(s:string){return s.trim().replace(/^location\s+/i,'').replace(/\s+/g,' ').toLowerCase();}
export const sumStock=(rows:StockInput[])=>rows.reduce((a,r)=>({bags:a.bags+r.bags,pallets:a.pallets+r.pallets,kg:a.kg+r.bags*unitWeight(r.type)}),{bags:0,pallets:0,kg:0});
const canonDetails=(r:StockInput)=>JSON.stringify((r.palletDetails||[]).filter(p=>p.qty>0).map(p=>[p.item,p.qty,p.status,p.receiptDate,p.sourceLocation]).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b))));
export function changeLabels(expected:StockRecord|undefined,actual:StockInput){if(!expected)return actual.bags||actual.pallets?['พบเพิ่ม']:[];const labels:string[]=[];if(expected.product!==actual.product)labels.push('ชื่อสินค้า');if(expected.batch!==actual.batch)labels.push('Batch');if(expected.type!==actual.type)labels.push('ชนิด');if(expected.pro!==actual.pro)labels.push('โปร');if(expected.uom!==actual.uom)labels.push('UOM');if(expected.bags!==actual.bags)labels.push(actual.bags<expected.bags?'ถุงขาด':'ถุงเกิน');if(expected.pallets!==actual.pallets)labels.push(actual.pallets<expected.pallets?'เลทขาด':'เลทเกิน');if((expected.inventoryStatus||'Available')!==actual.inventoryStatus)labels.push('สถานะ');if((expected.receiptDate||null)!==(actual.receiptDate||null))labels.push('วันรับเข้า');if(canonDetails(expected)!==canonDetails(actual))labels.push('รายละเอียดพาเลท');if(!actual.bags&&!actual.pallets&&(expected.bags||expected.pallets))labels.push('ไม่พบสินค้า');return labels;}
export function locationChanges(loc:CountLocation){const map=new Map(loc.expected.map(r=>[r.id,r]));return loc.actual.filter(l=>l.checked&&changeLabels(l.expectedId?map.get(l.expectedId):undefined,l.actual).length>0).length;}
export function correctedActual(actual:StockInput):StockInput{return {...actual,pro:proFromItem(actual.batch,actual.product),pallets:actual.palletDetails?.length?actual.palletDetails.reduce((s,d)=>s+d.qty,0):actual.pallets};}
