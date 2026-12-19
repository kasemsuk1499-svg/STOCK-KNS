/** Paginate item cards, preserving the existing location order and group headers. */
export function paginateStock<T>(groups: [string,T[]][], requestedPage:number, pageSize:number){
 const total=groups.reduce((n,[,items])=>n+items.length,0);
 const size=Math.max(1,Math.floor(pageSize)||10);
 const pageCount=Math.max(1,Math.ceil(total/size));
 const page=Math.min(pageCount,Math.max(1,Math.floor(requestedPage)||1));
 const offset=(page-1)*size,end=Math.min(offset+size,total);
 let cursor=0;
 const pageGroups:{location:string;items:T[];allItems:T[]}[]=[];
 for(const [location,items] of groups){
  const start=cursor;cursor+=items.length;
  const from=Math.max(0,offset-start),to=Math.min(items.length,end-start);
  if(from<to)pageGroups.push({location,items:items.slice(from,to),allItems:items});
  if(cursor>=end)break;
 }
 return {page,pageCount,total,start:total?offset+1:0,end,pageGroups};
}
