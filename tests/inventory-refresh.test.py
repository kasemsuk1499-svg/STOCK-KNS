"""Exercise exact production statements against a disposable SQLite database."""
import glob,json,re,sqlite3
from pathlib import Path
c=sqlite3.connect(':memory:'); c.row_factory=sqlite3.Row
for migration in sorted(glob.glob('drizzle/[0-9]*.sql')): c.executescript(Path(migration).read_text())
q=dict(re.findall(r'export const (\w+)=`(.*?)`;',Path('lib/inventory-refresh-sql.ts').read_text(),re.S))
def stock(id,bags):
 return dict(id=id,location='Location 1A-01',product='QA Flour',batch='QA',pro=1,type='jumbo',bags=bags,pallets=1,updated='t',uom='JB-850 Kgs',inventoryStatus='Available',receiptDate=None,palletDetails=[],sourceLocation=None)
def transact(id,before,after,open_ids,locs,fail=False):
 def j(x):return json.dumps(x)
 guards=j([dict(id=r['id'],updated=r['updated']) for r in before]); rounds=j(open_ids); revisions=j(locs)
 c.commit();c.execute('BEGIN')
 try:
  ok=c.execute(q['CLAIM_IMPORT'],(id,'2026-12-23','QA.xlsx','{}','[]',guards,guards,rounds,rounds,revisions,revisions)).rowcount
  for side,rows in [('before',before),('after',after)]:c.execute(q['SAVE_SNAPSHOT'],(id+side,id,side,0,j(rows),id))
  c.execute(q['ARCHIVE_COUNTS'],('2026-12-23',id));c.execute(q['CLEAR_STOCK'],(id,))
  if fail:raise RuntimeError('test simulated failure')
  c.execute(q['INSERT_STOCK'],(j(after),id));c.commit();return ok
 except: c.rollback();return -1
old=[stock('manual',10),stock('inv-old',20)];c.execute("INSERT INTO inventory_imports VALUES('seed','a','old','{}','[]')");c.execute(q['INSERT_STOCK'],(json.dumps(old),'seed'))
c.execute("INSERT INTO count_sessions(id,counter,status,created_at) VALUES('open','QA','open','t'),('closed','QA','closed','t')")
c.execute("INSERT INTO count_locations(id,session_id,location,scope,state,revision,updated_at) VALUES('loc','open','Location 1A-01','normal','checked',2,'t')")
new=[stock('inv-new',25)];rev=[{'id':'loc','revision':2}]
# stale data or count changes must leave all tables untouched
assert transact('wrong-stock',old[:1],new,['open'],rev)==0
assert transact('wrong-round',old,new,[],rev)==0
assert transact('wrong-revision',old,new,['open'],[{'id':'loc','revision':1}])==0
assert transact('failed',old,new,['open'],rev,True)==-1
assert c.execute('SELECT COUNT(*) FROM stock').fetchone()[0]==2
assert c.execute("SELECT status FROM count_sessions WHERE id='open'").fetchone()[0]=='open'
assert c.execute('SELECT COUNT(*) FROM inventory_import_snapshots').fetchone()[0]==0
assert transact('refresh',old,new,['open'],rev)==1
assert [tuple(x) for x in c.execute('SELECT id,bags FROM stock')]==[('inv-new',25)]
assert c.execute("SELECT status FROM count_sessions WHERE id='open'").fetchone()[0]=='superseded'
assert c.execute("SELECT status FROM count_sessions WHERE id='closed'").fetchone()[0]=='closed'
assert c.execute("SELECT revision FROM count_locations WHERE id='loc'").fetchone()[0]==2
assert json.loads(c.execute("SELECT payload FROM inventory_import_snapshots WHERE id='refreshbefore'").fetchone()[0])==old
assert json.loads(c.execute("SELECT payload FROM inventory_import_snapshots WHERE id='refreshafter'").fetchone()[0])==new
assert transact('retry-stale',old,new,['open'],rev)==0
assert c.execute('SELECT COUNT(*) FROM inventory_import_snapshots').fetchone()[0]==2
print('PASS: full stock replacement including manual rows, before/after snapshots, archived open count, closed history preserved, stale confirmations and transaction rollback leave inventory intact.')
