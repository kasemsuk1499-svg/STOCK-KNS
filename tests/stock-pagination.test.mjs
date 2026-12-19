import assert from 'node:assert/strict';
import {paginateStock} from '../lib/stock-pagination.ts';
const groups=[['A-01',Array.from({length:27},(_,i)=>i+1)],['A-02',[28,29]],['B-03',Array.from({length:12},(_,i)=>30+i)]];
for(const size of [5,10,20]){
 const pages=paginateStock(groups,1,size).pageCount;
 const seen=[];
 for(let page=1;page<=pages;page++){
  const p=paginateStock(groups,page,size);
  const items=p.pageGroups.flatMap(g=>g.items);seen.push(...items);
  assert(items.length<=size);assert.equal(p.start,(page-1)*size+1);assert.equal(p.end,Math.min(page*size,41));assert.equal(p.total,41);
  for(const g of p.pageGroups)assert.equal(g.allItems,groups.find(x=>x[0]===g.location)[1]);
 }
 assert.deepEqual(seen,Array.from({length:41},(_,i)=>i+1));
 assert.equal(paginateStock(groups,999,size).page,pages);
}
assert.equal(paginateStock([],99,10).total,0);
assert.equal(paginateStock([],99,10).page,1);
assert.deepEqual(paginateStock(groups.slice(1,2),5,10).pageGroups[0].items,[28,29]);
console.log('PASS: location groups split without losing or duplicating items, page size, last page clamp and empty/filtered results.');
