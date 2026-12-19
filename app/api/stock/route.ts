import { getDb } from '@/db';
import { stock } from '@/db/schema';
import { desc, eq } from 'drizzle-orm';
export const dynamic = 'force-dynamic';
const response=(data:unknown,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
function parse(x:any){
 const fields=['location','product','batch'] as const;
 if(!x||fields.some(k=>typeof x[k]!=='string'||!x[k].trim()||x[k].trim().length>150)|| ![1,2].includes(x.pro)||!['jumbo','paper'].includes(x.type)||!Number.isSafeInteger(x.bags)||x.bags<0||x.bags>100000000||!Number.isSafeInteger(x.pallets)||x.pallets<0||x.pallets>100000000) return null;
 return {location:x.location.trim(),product:x.product.trim(),batch:x.batch.trim(),pro:x.pro,type:x.type,bags:x.bags,pallets:x.pallets,updated:new Date().toISOString()};
}
export async function GET(){try{return response(await getDb().select().from(stock).orderBy(desc(stock.updated)))}catch(e){console.error(e);return response({error:'ไม่สามารถโหลดข้อมูลได้'},500)}}
export async function POST(req:Request){try{const x=await req.json();const data=parse(x);if(!data)return response({error:'กรอกข้อมูลให้ครบและถูกต้อง'},400);const row={id:crypto.randomUUID(),...data};await getDb().insert(stock).values(row);return response(row,201)}catch(e){console.error(e);return response({error:'บันทึกไม่สำเร็จ'},500)}}
export async function PUT(req:Request){try{const x:any=await req.json();const data=parse(x);if(!data||typeof x.id!=='string')return response({error:'ข้อมูลไม่ถูกต้อง'},400);const rows=await getDb().update(stock).set(data).where(eq(stock.id,x.id)).returning();return rows.length?response(rows[0]):response({error:'ไม่พบรายการ'},404)}catch(e){console.error(e);return response({error:'แก้ไขไม่สำเร็จ'},500)}}
export async function DELETE(req:Request){try{const id=new URL(req.url).searchParams.get('id');if(!id)return response({error:'ไม่พบรายการ'},400);const rows=await getDb().delete(stock).where(eq(stock.id,id)).returning();return rows.length?response({ok:true}):response({error:'ไม่พบรายการ'},404)}catch(e){console.error(e);return response({error:'ลบไม่สำเร็จ'},500)}}
