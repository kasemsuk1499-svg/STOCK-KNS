'use client';
import {ChevronDown} from 'lucide-react';
type Props={page:number;pageCount:number;pageSize:number;start:number;end:number;total:number;onPage:(n:number)=>void;onPageSize:(n:number)=>void;bottom?:boolean};
export default function StockPagination({page,pageCount,pageSize,start,end,total,onPage,onPageSize,bottom=false}:Props){
 return <nav className={'stock-pagination'+(bottom?' stock-pagination-bottom':'')} aria-label={bottom?'เปลี่ยนหน้ารายการด้านล่าง':'แบ่งหน้ารายการสต็อก'}>
  {!bottom&&<div className="stock-pagination-info"><span aria-live="polite">แสดง <b>{start}–{end}</b> จาก {total} รายการ</span><label className="page-size-label">ต่อหน้า <span className="page-select"><select aria-label="จำนวนรายการต่อหน้า" value={pageSize} onChange={e=>onPageSize(Number(e.target.value))}>{[5,10,20].map(n=><option key={n} value={n}>{n}</option>)}</select><ChevronDown size={14}/></span></label></div>}
  {pageCount>1&&<div className="stock-pagination-navigation"><button disabled={page===1} onClick={()=>onPage(page-1)}>ก่อนหน้า</button><label className="page-jump-label">หน้า <span className="page-select"><select aria-label={bottom?'เลือกหน้าที่ต้องการด้านล่าง':'เลือกหน้าที่ต้องการ'} value={page} onChange={e=>onPage(Number(e.target.value))}>{Array.from({length:pageCount},(_,i)=><option key={i+1} value={i+1}>{i+1}</option>)}</select><ChevronDown size={14}/></span> / {pageCount}</label><button disabled={page===pageCount} onClick={()=>onPage(page+1)}>ถัดไป</button></div>}
 </nav>;
}
