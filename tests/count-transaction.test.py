"""Synthetic in-memory test; no connection to live or preview inventory."""
import glob,json,re,sqlite3
from pathlib import Path
c=sqlite3.connect(':memory:');c.row_factory=sqlite3.Row
for migration in sorted(glob.glob('drizzle/[0-9]*.sql')): c.executescript(Path(migration).read_text())
sql=Path('lib/count-sql.ts').read_text();queries={name:query for name,query in re.findall(r'export const (\w+)=`(.*?)`;',sql,re.S)}
def stock(id,loc,qty,status='Available',updated='original'):
 c.execute('INSERT INTO stock(id,location,product,batch,pro,type,bags,pallets,updated,uom,inventory_status,pallet_details) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',(id,loc,'TEST Flour','TEST',1,'jumbo',qty,1,updated,'JB-850 Kgs',status,'[]'))
def snapshot(loc,scope):
 rows=c.execute("SELECT * FROM stock WHERE location=? AND (lower(inventory_status)='damage')=(?='damage')",(loc,scope)).fetchall();return [dict(id=x['id'],location=x['location'],product=x['product'],batch=x['batch'],pro=x['pro'],type=x['type'],bags=x['bags'],pallets=x['pallets'],updated=x['updated'],uom=x['uom'],inventoryStatus=x['inventory_status'],receiptDate=x['receipt_date'],palletDetails=json.loads(x['pallet_details']),sourceLocation=x['source_location']) for x in rows]
def session(id): c.execute("INSERT INTO count_sessions(id,counter,status,created_at) VALUES(?,?,'open','start')",(id,'QA synthetic'))
def checked(s,id,loc,scope,qty,state='checked'):
 exp=snapshot(loc,scope);actual=[dict(id=x['id'],expectedId=x['id'],stockId=x['id'],actual={**x,'bags':qty},checked=True,note='') for x in exp];c.execute('INSERT INTO count_locations(id,session_id,location,scope,expected,actual,state,revision,updated_at) VALUES(?,?,?,?,?,?,?,?,?)',(id,s,loc,scope,json.dumps(exp),json.dumps(actual),state,1,'time'));return dict(id=id,revision=1)
def close(s,locs):
 payload=json.dumps(locs);c.execute('BEGIN') if not c.in_transaction else None
 changed=c.execute(queries['CLOSE_GUARD'],('closed-'+s,'tok-'+s,s,payload,payload)).rowcount
 c.execute(queries['CLOSE_DELETE'],(s,'tok-'+s));c.execute(queries['CLOSE_INSERT'],(s,'tok-'+s));c.commit();return changed
stock('a','Location 1A-03',10);stock('dam','Location 1A-03',2,'Damage');stock('b','Location 1B-04',12)
session('one');one=checked('one','one-a','Location 1A-03','normal',8);checked('one','one-b','Location 1B-04','normal',9,'draft')
session('stale');stale=checked('stale','old-a','Location 1A-03','normal',7)
session('damage');damage=checked('damage','dam-a','Location 1A-03','damage',1)
c.commit();assert close('one',[one])==1
assert list(map(tuple,c.execute('SELECT id,bags FROM stock ORDER BY id')))==[('a',8),('b',12),('dam',2)]
assert close('stale',[stale])==0;assert c.execute("SELECT status FROM count_sessions WHERE id='stale'").fetchone()[0]=='open';assert c.execute("SELECT bags FROM stock WHERE id='a'").fetchone()[0]==8
assert close('damage',[damage])==1;assert c.execute("SELECT bags FROM stock WHERE id='dam'").fetchone()[0]==1;assert c.execute("SELECT bags FROM stock WHERE id='a'").fetchone()[0]==8
# report snapshots retain the original and actual values; the other location was not counted.
row=c.execute("SELECT expected,actual,state FROM count_locations WHERE id='one-a'").fetchone();assert json.loads(row['expected'])[0]['bags']==10;assert json.loads(row['actual'])[0]['actual']['bags']==8
session('new');new=checked('new','new-a','Location 1A-03','normal',3);stock('new-stock','Location 1A-03',6);c.commit();assert close('new',[new])==0
# Two scopes of the same physical location can be checked in one session independently.
session('both');n=checked('both','both-n','Location 1A-03','normal',4);d=checked('both','both-d','Location 1A-03','damage',5);c.commit();assert close('both',[n,d])==1
# Duplicate close must not re-apply.
assert close('both',[n,d])==0
print('PASS: partial close, Damage isolation, unchanged warehouse, stale close rejection, report snapshots, multi-scope close, duplicate close.')
