import {env} from 'cloudflare:workers';
import {getDb} from '@/db';
import {stock,countSessions,countLocations} from '@/db/schema';
import {eq,and,desc} from 'drizzle-orm';
import {initialLines,normalizeLocation,locationChanges,isDamage,locationGroup,type CountScope,type CountLocation,type CountLine,type CountSession} from '@/lib/count-types';
import {proFromItem,type StockRecord} from '@/lib/stock-types';
import {validateStock} from '@/lib/stock-validation';
export const dynamic='force-dynamic';
const reply=(x:unknown,status=200)=>Response.json(x,{status,headers:{'Cache-Control':'no-store'}});
const str=(x:unknown,max=150)=>typeof x==='string'&&x.trim().length>0&&x.trim().length<=max?x.trim():null;
const note=(x:unknown)=>typeof x==='string'?x.trim().slice(0,1000):'';
const publicSession=(r:typeof countSessions.$inferSelect):CountSession=>({id:r.id,counter:r.counter,status:r.status as CountSession['status'],createdAt:r.createdAt,closedAt:r.closedAt,note:r.note});
async function detail(id:string){const db=getDb();const session=(await db.select().from(countSessions).where(eq(countSessions.id,id)))[0];if(!session)return null;const locations=await db.select().from(countLocations).where(eq(countLocations.sessionId,id)).orderBy(desc(countLocations.updatedAt));return {session:publicSession(session),locations:locations as CountLocation[]};}
async function canonicalLocation(value:string){const rows=await getDb().selectDistinct({location:stock.location}).from(stock);const exact=rows.find(r=>r.location.toLowerCase()===value.toLowerCase());if(exact)return exact.location;const candidates=rows.filter(r=>normalizeLocation(r.location)===normalizeLocation(value));if(candidates.length>1)throw Error('พบหลายโลเคชั่นที่รหัสตรงกัน กรุณาเลือกชื่อเต็ม');return candidates[0]?.location??value;}
async function baseline(location:string,scope:CountScope){const rows=await getDb().select().from(stock).where(eq(stock.location,location)).orderBy(stock.product,stock.batch) as StockRecord[];return rows.filter(r=>isDamage(r.inventoryStatus)===(scope==='damage'));}
export async function GET(req:Request){try{const id=new URL(req.url).searchParams.get('id');if(id){const d=await detail(id);return d?reply(d):reply({error:'ไม่พบรอบนับ'},404);}const db=env.DB;if(!db)throw Error('Missing DB');const sessions=await db.prepare(`SELECT s.id,s.counter,s.status,s.created_at AS createdAt,s.closed_at AS closedAt,s.note,COUNT(l.id) AS locations,SUM(CASE WHEN l.state='checked' THEN 1 ELSE 0 END) AS checked FROM count_sessions s LEFT JOIN count_locations l ON s.id=l.session_id GROUP BY s.id ORDER BY s.created_at DESC`).all();const recent=await db.prepare(`SELECT * FROM (SELECT l.id,l.session_id AS sessionId,l.location,l.scope,l.expected,l.actual,l.state,l.revision,l.note,l.updated_at AS updatedAt,l.checked_at AS checkedAt,s.counter,s.closed_at AS closedAt,ROW_NUMBER() OVER (PARTITION BY l.location,l.scope ORDER BY s.closed_at DESC,s.id DESC) AS rn FROM count_locations l JOIN count_sessions s ON l.session_id=s.id WHERE s.status='closed' AND l.state='checked') WHERE rn=1 ORDER BY closedAt DESC LIMIT 1000`).all<any>();const latest=recent.results.map(r=>({location:r.location,scope:r.scope,counter:r.counter,closedAt:r.closedAt,sessionId:r.sessionId,changed:locationChanges({...r,expected:JSON.parse(r.expected),actual:JSON.parse(r.actual)} as CountLocation)}));return reply({sessions:sessions.results,latest});}catch(e){console.error('count GET',e);return reply({error:'โหลดข้อมูลการนับไม่สำเร็จ'},500)}}
import {CLOSE_GUARD,CLOSE_DELETE,CLOSE_INSERT} from '@/lib/count-sql';
export async function POST(req:Request){try{
 const raw=await req.text();if(raw.length>4_000_000)return reply({error:'ข้อมูลรอบนับใหญ่เกินไป'},413);const b=JSON.parse(raw);const db=env.DB;if(!db)throw Error('Missing DB');const now=new Date().toISOString();const action=b.action;
 if(action==='start'){const counter=str(b.counter,100);if(!counter)return reply({error:'กรุณาระบุชื่อผู้นับ'},400);const id=crypto.randomUUID();await db.prepare('INSERT INTO count_sessions(id,counter,status,created_at,note) VALUES(?,?,?,?,?)').bind(id,counter,'open',now,note(b.note)).run();return reply(await detail(id),201);}
 const id=str(b.sessionId);if(!id)return reply({error:'ไม่พบรอบนับ'},400);const d=await detail(id);if(!d)return reply({error:'ไม่พบรอบนับ'},404);if(d.session.status!=='open')return reply({error:'รอบนับนี้ปิดแล้ว'},409);
 if(action==='open_location'||action==='refresh_location'){
  const name=str(b.location);if(!name)return reply({error:'กรุณาระบุโลเคชั่น'},400);let location:string;try{location=await canonicalLocation(name);}catch(e){return reply({error:e instanceof Error?e.message:'โลเคชั่นไม่ถูกต้อง'},400)};
  const scope:CountScope=b.scope==='damage'?'damage':'normal';if(!locationGroup(location,scope))return reply({error:'รองรับเฉพาะโซน A B C D, Pending และ Damage'},400);const old=d.locations.find(l=>l.location===location&&l.scope===scope);if(old&&action==='open_location')return reply(old);
  const expected=await baseline(location,scope),actual=initialLines(expected);if(expected.length>1500)return reply({error:'โลเคชั่นมีข้อมูลมากเกินไป กรุณาแยกนับ'},400);
  if(old){if(b.revision!==old.revision)return reply({error:'โลเคชั่นถูกแก้ไขจากอีกเครื่อง กรุณาเปิดใหม่'},409);const result=await db.prepare(`UPDATE count_locations SET expected=?,actual=?,state='draft',revision=revision+1,note='',updated_at=?,checked_at=NULL WHERE id=? AND revision=? AND EXISTS(SELECT 1 FROM count_sessions s WHERE s.id=count_locations.session_id AND s.status='open')`).bind(JSON.stringify(expected),JSON.stringify(actual),now,old.id,old.revision).run();if(!result.meta.changes)return reply({error:'โลเคชั่นถูกแก้ไขไปแล้ว'},409);}
  else{await db.prepare(`INSERT INTO count_locations(id,session_id,location,scope,expected,actual,state,revision,updated_at) SELECT ?,?,?,?,?,?, 'draft',0,? WHERE EXISTS(SELECT 1 FROM count_sessions WHERE id=? AND status='open') ON CONFLICT(session_id,location,scope) DO NOTHING`).bind(crypto.randomUUID(),id,location,scope,JSON.stringify(expected),JSON.stringify(actual),now,id).run();}
  const fresh=await detail(id);const loc=fresh?.locations.find(l=>l.location===location&&l.scope===scope);return loc?reply(loc):reply({error:'รอบปิดไปแล้ว'},409);
 }
 if(action==='save_location'){
  const loc=d.locations.find(l=>l.id===b.locationId);if(!loc||loc.revision!==b.revision)return reply({error:'ข้อมูลโลเคชั่นเปลี่ยนไป กรุณาโหลดรอบใหม่'},409);
  if(!Array.isArray(b.lines)||b.lines.length>2000)return reply({error:'รายการนับไม่ถูกต้อง'},400);
  const known=new Map(loc.expected.map(r=>[r.id,r])),seen=new Set<string>(),ids=new Set<string>();const lines:CountLine[]=[];
  for(const line of b.lines){const lineId=str(line?.id);if(!lineId||ids.has(lineId)||typeof line.checked!=='boolean')return reply({error:'รายการนับซ้ำหรือไม่ถูกต้อง'},400);ids.add(lineId);const expectedId=line.expectedId??null;if(expectedId!==null&&(!known.has(expectedId)||seen.has(expectedId)))return reply({error:'รายการต้นฉบับไม่ถูกต้อง'},400);if(expectedId)seen.add(expectedId);const original=expectedId?known.get(expectedId):undefined;
   const input=validateStock({...line.actual,location:loc.location});if(!input)return reply({error:'กรอกชื่อสินค้า Batch สถานะ และจำนวนให้ถูกต้อง'},400);if(!original||original.batch!==input.batch||original.product!==input.product)input.pro=proFromItem(input.batch,input.product);
   lines.push({id:lineId,expectedId,stockId:expectedId??`inv-count-${id}-${lineId}`,actual:input,checked:line.checked,note:note(line.note)});
  }
  if(seen.size!==known.size)return reply({error:'ต้องมีรายการต้นฉบับครบทุกตัว'},400);const checked=b.checked===true;if(checked&&lines.some(l=>!l.checked))return reply({error:'ยังมีรายการที่ไม่ได้ยืนยันผลนับ'},400);
  const result=await db.prepare(`UPDATE count_locations SET actual=?,state=?,revision=revision+1,note=?,updated_at=?,checked_at=? WHERE id=? AND revision=? AND EXISTS (SELECT 1 FROM count_sessions s WHERE s.id=count_locations.session_id AND s.status='open')`).bind(JSON.stringify(lines),checked?'checked':'draft',note(b.note),now,checked?now:null,loc.id,loc.revision).run();if(!result.meta.changes)return reply({error:'รอบนับหรือโลเคชั่นถูกแก้ไขแล้ว กรุณาโหลดใหม่'},409);const fresh=await detail(id);return reply(fresh?.locations.find(l=>l.id===loc.id));
 }
 if(action==='close'){
  const confirmed=b.locations;if(b.confirm!==true||!Array.isArray(confirmed)||confirmed.length===0||confirmed.length>1000||confirmed.some((l:any)=>!str(l?.id)||!Number.isSafeInteger(l.revision))||new Set(confirmed.map((l:any)=>l.id)).size!==confirmed.length)return reply({error:'กรุณายืนยันอย่างน้อย 1 โลเคชั่นที่นับเสร็จ'},400);
  const token=crypto.randomUUID(),list=JSON.stringify(confirmed.map((l:any)=>({id:l.id,revision:l.revision})));const result=await db.batch([db.prepare(CLOSE_GUARD).bind(now,token,id,list,list),db.prepare(CLOSE_DELETE).bind(id,token),db.prepare(CLOSE_INSERT).bind(id,token)]);if(!result[0].meta.changes)return reply({error:'ยอดสต็อกหรือผลนับบางโลเคชั่นเปลี่ยนไปหลังเริ่มรอบ กรุณาโหลดใหม่และเริ่มเช็กโลเคชั่นที่เปลี่ยนอีกครั้ง'},409);
  return reply(await detail(id));
 }
 return reply({error:'คำสั่งไม่ถูกต้อง'},400);
 }catch(e){console.error('count POST',e);return reply({error:'ไม่สามารถบันทึกผลนับได้ กรุณาลองใหม่'},500)}}
