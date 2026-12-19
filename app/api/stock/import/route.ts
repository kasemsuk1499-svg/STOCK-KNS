import {env} from 'cloudflare:workers';
import {validateStock} from '@/lib/stock-validation';
import {proFromItem} from '@/lib/stock-types';
export const dynamic='force-dynamic';
const response=(data:unknown,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
const INSERT=`INSERT INTO stock (id,location,product,batch,pro,type,bags,pallets,updated,uom,inventory_status,receipt_date,pallet_details,source_location)
 SELECT json_extract(value,'$.id'),json_extract(value,'$.location'),json_extract(value,'$.product'),json_extract(value,'$.batch'),json_extract(value,'$.pro'),json_extract(value,'$.type'),json_extract(value,'$.bags'),json_extract(value,'$.pallets'),json_extract(value,'$.updated'),json_extract(value,'$.uom'),json_extract(value,'$.inventoryStatus'),json_extract(value,'$.receiptDate'),json_extract(value,'$.palletDetails'),json_extract(value,'$.sourceLocation') FROM json_each(?)`;
export async function POST(req:Request){
 try{
  const contentLength=Number(req.headers.get('content-length')||0);if(contentLength>8_000_000)return response({error:'ไฟล์มีรายการมากเกินไป'},413);
  const raw=await req.text();if(raw.length>8_000_000)return response({error:'ไฟล์มีรายการมากเกินไป'},413);const body=JSON.parse(raw) as {rows?:unknown[];confirm?:boolean};
  if(body.confirm!==true||!Array.isArray(body.rows)||!body.rows.length||body.rows.length>5000)return response({error:'กรุณายืนยันรายการนำเข้า 1–5,000 รายการ'},400);
  const data=body.rows.map(validateStock);if(data.some(x=>x===null))return response({error:'พบข้อมูลนำเข้าไม่ถูกต้อง ยังไม่ได้บันทึก'},400);
  const updated=new Date().toISOString();const rows=data.map(d=>({id:'inv-'+crypto.randomUUID(),...d!,pro:proFromItem(d!.batch,d!.product),updated}));
  const db=env.DB;if(!db)throw Error('Missing DB binding');
  // One bound JSON array per statement, so the imported data never becomes SQL syntax.
  // D1 batch is transactional: replace only previously imported IDs, never manual records.
  const statements=[db.prepare("DELETE FROM stock WHERE id LIKE 'inv-%'")];
  for(let i=0;i<rows.length;i+=100){const chunk=JSON.stringify(rows.slice(i,i+100));if(new TextEncoder().encode(chunk).length>1_800_000)return response({error:'รายการนำเข้ามีรายละเอียดมากเกินไป'},413);statements.push(db.prepare(INSERT).bind(chunk));}
  await db.batch(statements);return response({ok:true,count:rows.length});
 }catch(e){console.error('Inventory import failed',e);return response({error:'นำเข้าไม่สำเร็จ ยังไม่ได้แทนที่ข้อมูล กรุณาลองใหม่'},500);}
}
