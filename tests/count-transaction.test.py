"""Synthetic SQLite test of the exact production transfer close statements; no live inventory."""
import glob,json,re,sqlite3,uuid
from pathlib import Path
c=sqlite3.connect(':memory:');c.row_factory=sqlite3.Row
for migration in sorted(glob.glob('drizzle/[0-9]*.sql')): c.executescript(Path(migration).read_text())
sql=Path('lib/count-sql.ts').read_text();q={name:query for name,query in re.findall(r'export const (\w+)=`(.*?)`;',sql,re.S)}
q['MOVE_GUARD']=q['CLOSE_GUARD']+re.search(r'export const MOVE_GUARD=CLOSE_GUARD\+`(.*?)`;',sql,re.S).group(1)
def stock(id,loc,qty,pallets=1,status='Available',updated='original'):
 c.execute('INSERT INTO stock(id,location,product,batch,pro,type,bags,pallets,updated,uom,inventory_status,pallet_details) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',(id,loc,'TEST Flour','TEST',1,'jumbo',qty,pallets,updated,'JB-850 Kgs',status,'[]'))
def snapshot(loc,scope):
 rows=c.execute("SELECT * FROM stock WHERE location=? AND (lower(inventory_status)='damage')=(?='damage')",(loc,scope)).fetchall();return [dict(id=x['id'],location=x['location'],product=x['product'],batch=x['batch'],pro=x['pro'],type=x['type'],bags=x['bags'],pallets=x['pallets'],updated=x['updated'],uom=x['uom'],inventoryStatus=x['inventory_status'],receiptDate=x['receipt_date'],palletDetails=json.loads(x['pallet_details']),sourceLocation=x['source_location']) for x in rows]
def session(id): c.execute("INSERT INTO count_sessions(id,counter,status,created_at) VALUES(?,?,'open','start')",(id,'QA synthetic'))
def checked(s,id,loc,scope,state='checked'):
 exp=snapshot(loc,scope);actual=[dict(id=x['id'],expectedId=x['id'],stockId=x['id'],actual=x,checked=True,note='') for x in exp];c.execute('INSERT INTO count_locations(id,session_id,location,scope,expected,actual,state,revision,updated_at) VALUES(?,?,?,?,?,?,?,?,?)',(id,s,loc,scope,json.dumps(exp),json.dumps(actual),state,1,'time'));return dict(id=id,revision=1)
def plan(r,to,bags,pallets,moveid):
 source=dict(id=r['id'],location=r['location'],updated=r['updated'],originalBags=r['bags'],originalPallets=r['pallets'],bags=r['bags']-bags,pallets=r['pallets']-pallets,palletDetails=[])
 dest={**r,'id':moveid,'location':to,'bags':bags,'pallets':pallets};return [source],[dest]
def close(s,locs,plan):
 payload=json.dumps(locs);sources,inserts=map(json.dumps,plan);c.commit();c.execute('BEGIN');token=str(uuid.uuid4())
 changed=c.execute(q['MOVE_GUARD'],('closed-'+s,token,s,payload,payload,sources)).rowcount
 c.execute(q['MOVE_DELETE'],(s,token,sources));c.execute(q['MOVE_REMAIN'],(sources,s,token));c.execute(q['MOVE_INSERT'],(inserts,s,token));c.commit();return changed
def total(): return tuple(c.execute('SELECT SUM(bags),SUM(pallets) FROM stock').fetchone())
def get(id):return c.execute('SELECT location,bags,pallets FROM stock WHERE id=?',(id,)).fetchone()
stock('a','Location 1A-03',10,4);stock('dam','Location 1A-03',2,1,'Damage');stock('b','Location 1B-04',12,3);stock('untouched','Location 1C-05',20,5)
initial=total();a=snapshot('Location 1A-03','normal')[0];b=snapshot('Location 1B-04','normal')[0]
# Inbound only: counted destination, untouched counterparty scope, source is not counted.
session('one');one=checked('one','one-a','Location 1A-03','normal');checked('one','one-b','Location 1B-04','normal','draft');session('stale');stale=checked('stale','old-a','Location 1A-03','normal');session('external');external=checked('external','external-c','Location 1C-05','normal')
oldplan=plan(b,'Location 1C-05',1,1,'oldmove');p=plan(b,'Location 1A-03',4,2,'move-in');assert close('one',[one],p)==1;assert total()==initial
assert tuple(get('b'))==('Location 1B-04',8,1);assert tuple(get('move-in'))==('Location 1A-03',4,2);assert tuple(get('dam'))==('Location 1A-03',2,1)
# Stale counted location or uncounted source conflicts; no stock update.
assert close('stale',[stale],plan(a,'Location 1B-04',1,0,'stale-move'))==0
assert close('external',[external],oldplan)==0;assert total()==initial
# Whole-row outbound move; original source is deleted only when all bags/pallets moved.
session('out');out=checked('out','out-a','Location 1A-03','normal');p=plan(a,'Pending',10,4,'move-out');assert close('out',[out],p)==1;assert get('a') is None;assert tuple(get('move-out'))==('Pending',10,4);assert total()==initial
# Duplicate close cannot reapply it.
assert close('out',[out],p)==0;assert total()==initial
# Damage transfers stay Damage, normal inventory unaffected.
dam=snapshot('Location 1A-03','damage')[0];session('damage');ds=checked('damage','dam-a','Location 1A-03','damage');assert close('damage',[ds],plan(dam,'Location 1B-04',2,1,'damage-move'))==1;assert total()==initial;assert c.execute("SELECT inventory_status FROM stock WHERE id='damage-move'").fetchone()[0]=='Damage'
assert tuple(get('untouched'))==('Location 1C-05',20,5)
print('PASS: atomic inbound/outbound transfers, total bag/pallet conservation, uncounted counterpart, Damage isolation, no duplicate or stale-source close.')
