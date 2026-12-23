import {env} from 'cloudflare:workers';
import {getDb} from '@/db';
import {stock} from '@/db/schema';
import {validateStock} from '@/lib/stock-validation';
import {proFromItem,type StockRecord} from '@/lib/stock-types';
import {reconcileInventory,type ArchivedRound,type ImportReportMeta,type ImportSummary} from '@/lib/inventory-reconcile';
import {CLAIM_IMPORT,SAVE_SNAPSHOT,ARCHIVE_COUNTS,CLEAR_STOCK,INSERT_STOCK} from '@/lib/inventory-refresh-sql';
export const dynamic='force-dynamic';
const response=(data:unknown,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
const bytes=(s:string)=>new TextEncoder().encode(s);
async function fingerprint(value:unknown){const hash=await crypto.subtle.digest('SHA-256',bytes(JSON.stringify(value)));return Array.from(new Uint8Array(hash),x=>x.toString(16).padStart(2,'0')).join('');}
const meta=(r:any):ImportReportMeta=>({id:r.id,createdAt:r.created_at,fileName:r.file_name,summary:JSON.parse(r.summary) as ImportSummary,archivedRounds:JSON.parse(r.archived_rounds) as ArchivedRound[]});
async function snapshots(id:string,side:'before'|'after'){
 const db=env.DB;if(!db)throw Error('Missing DB binding');const chunks=await db.prepare('SELECT payload FROM inventory_import_snapshots WHERE import_id=? AND side=? ORDER BY seq').bind(id,side).all<{payload:string}>();return chunks.results.flatMap(r=>JSON.parse(r.payload) as StockRecord[]);
}
export async function GET(req:Request){try{const db=env.DB;if(!db)throw Error('Missing DB binding');const url=new URL(req.url),id=url.searchParams.get('id');if(id){const row=await db.prepare('SELECT * FROM inventory_imports WHERE id=?').bind(id).first();if(!row)return response({error:'ไม่พบรายงาน'},404);const side=url.searchParams.get('side');if(side==='before'||side==='after')return response({report:meta(row),rows:await snapshots(id,side)});const [before,after]=await Promise.all([snapshots(id,'before'),snapshots(id,'after')]);return response({...meta(row),changes:reconcileInventory(before,after).changes});}const offset=Math.max(0,Math.min(100000,Number(url.searchParams.get('offset'))||0));const r=await db.prepare('SELECT * FROM inventory_imports ORDER BY created_at DESC,id DESC LIMIT 31 OFFSET ?').bind(Math.floor(offset)).all();return response({reports:r.results.slice(0,30).map(meta),more:r.results.length>30});}catch(e){console.error('Inventory reports',e);return response({error:'โหลดรายงานไม่สำเร็จ'},500);}}
// Keep bound values and snapshot rows well below the database size limit.
function chunks(rows:StockRecord[]):string[]{const result:string[]=[];let chunk:string[]=[],size=2;for(const row of rows){const json=JSON.stringify(row),len=bytes(json).length+1;if(len>450_000)throw Error('รายละเอียดรายการใหญ่เกินไป');if(size+len>450_000||chunk.length>=1000){result.push('['+chunk.join(',')+']');chunk=[];size=2;}chunk.push(json);size+=len;}if(chunk.length)result.push('['+chunk.join(',')+']');return result;}
export async function POST(req:Request){
 try{
  const contentLength=Number(req.headers.get('content-length')||0);if(contentLength>8_000_000)return response({error:'ไฟล์มีรายการมากเกินไป'},413);
  const raw=await req.text();if(raw.length>8_000_000)return response({error:'ไฟล์มีรายการมากเกินไป'},413);const body=JSON.parse(raw) as {rows?:unknown[];confirm?:boolean;preview?:boolean;token?:string;fileName?:string};
  if(!Array.isArray(body.rows)||!body.rows.length||body.rows.length>5000)return response({error:'กรุณาตรวจรายการนำเข้า 1–5,000 รายการ'},400);
  const data=body.rows.map(validateStock);if(data.some(x=>x===null))return response({error:'พบข้อมูลนำเข้าไม่ถูกต้อง ยังไม่ได้บันทึก'},400);
  const incoming=data.map(d=>({...d!,pro:proFromItem(d!.batch,d!.product)}));
  const fileName=typeof body.fileName==='string'&&body.fileName.trim()?body.fileName.trim().slice(0,250):'InventoryItem.xlsx';
  const db=env.DB;if(!db)throw Error('Missing DB binding');
  const [before,open,locations]=await Promise.all([getDb().select().from(stock).orderBy(stock.id) as Promise<StockRecord[]>,db.prepare(`SELECT s.id,s.counter,s.pro,s.created_at AS createdAt,COUNT(l.id) AS locations,COALESCE(SUM(CASE WHEN l.state='checked' THEN 1 ELSE 0 END),0) AS checked FROM count_sessions s LEFT JOIN count_locations l ON l.session_id=s.id WHERE s.status='open' GROUP BY s.id ORDER BY s.id`).all<ArchivedRound>(),db.prepare("SELECT l.id,l.revision FROM count_locations l JOIN count_sessions s ON s.id=l.session_id WHERE s.status='open' ORDER BY l.id").all<{id:string;revision:number}>()]);
  const archivedRounds=open.results,locs=locations.results;const {summary,changes}=reconcileInventory(before,incoming);const token=await fingerprint([before,incoming,fileName,archivedRounds,locs]);
  if(body.preview===true)return response({token,summary,changes,archivedRounds});
  // Require the reviewed, server-generated preview. A stale client must refresh before replacing all stock.
  if(body.confirm!==true||body.token!==token)return response({error:'สต็อกหรือรอบนับเปลี่ยนแล้ว กรุณาตรวจรายงานเปรียบเทียบใหม่ก่อนยืนยัน'},409);
  const now=new Date().toISOString(),id=crypto.randomUUID(),rows:StockRecord[]=incoming.map(d=>({id:'inv-'+crypto.randomUUID(),...d,updated:now}));
  const beforeChunks=chunks(before),afterChunks=chunks(rows),stockIds=JSON.stringify(before.map(r=>({id:r.id,updated:r.updated}))),openIds=JSON.stringify(archivedRounds.map(r=>r.id)),locVersions=JSON.stringify(locs);
  const statements=[db.prepare(CLAIM_IMPORT).bind(id,now,fileName,JSON.stringify(summary),JSON.stringify(archivedRounds),stockIds,stockIds,openIds,openIds,locVersions,locVersions)];
  for(const [side,parts] of [['before',beforeChunks],['after',afterChunks]] as const){for(const [seq,payload] of parts.entries())statements.push(db.prepare(SAVE_SNAPSHOT).bind(`${id}-${side}-${seq}`,id,side,seq,payload,id));}
  statements.push(db.prepare(ARCHIVE_COUNTS).bind(now,id),db.prepare(CLEAR_STOCK).bind(id));for(const chunk of afterChunks)statements.push(db.prepare(INSERT_STOCK).bind(chunk,id));
  const result=await db.batch(statements);if(!result[0].meta.changes)return response({error:'ข้อมูลเปลี่ยนระหว่างบันทึก กรุณาเปรียบเทียบใหม่ ยังไม่ได้แทนที่สต็อก'},409);
  return response({ok:true,count:rows.length,id,report:{id,createdAt:now,fileName,summary,archivedRounds,changes}});
 }catch(e){console.error('Inventory import failed',e);return response({error:'นำเข้าไม่สำเร็จ ยังไม่ได้แทนที่ข้อมูล กรุณาลองใหม่'},500);}
}
