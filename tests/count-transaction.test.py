"""Synthetic SQLite test of the exact production transfer close statements; no live inventory."""
import glob,json,re,sqlite3,uuid
from pathlib import Path
c=sqlite3.connect(':memory:');c.row_factory=sqlite3.Row
for migration in sorted(glob.glob('drizzle/[0-9]*.sql')): c.executescript(Path(migration).read_text())
sql=Path('lib/count-sql.ts').read_text();q={name:query for name,query in re.findall(r'export const (\w+)=`(.*?)`;',sql,re.S)}
q['MOVE_GUARD']=q['CLOSE_GUARD']+re.search(r'export const MOVE_GUARD=CLOSE_GUARD\+`(.*?)`;',sql,re.S).group(1)
def stock(id,loc,qty,pallets=1,status='Available',updated='original',pro=1):
 c.execute('INSERT INTO stock(id,location,product,batch,pro,type,bags,pallets,updated,uom,inventory_status,pallet_details) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',(id,loc,'TEST Flour','TEST',pro,'jumbo',qty,pallets,updated,'JB-850 Kgs',status,'[]'))
def snapshot(loc,scope,pro=0):
 rows=c.execute("SELECT * FROM stock WHERE location=? AND (lower(inventory_status)='damage')=(?='damage') AND (?=0 OR pro=?)",(loc,scope,pro,pro)).fetchall();return [dict(id=x['id'],location=x['location'],product=x['product'],batch=x['batch'],pro=x['pro'],type=x['type'],bags=x['bags'],pallets=x['pallets'],updated=x['updated'],uom=x['uom'],inventoryStatus=x['inventory_status'],receiptDate=x['receipt_date'],palletDetails=json.loads(x['pallet_details']),sourceLocation=x['source_location']) for x in rows]
def session(id,pro=0): c.execute("INSERT INTO count_sessions(id,counter,status,created_at,pro) VALUES(?,?,'open','start',?)",(id,'QA synthetic',pro))
def checked(s,id,loc,scope,state='checked'):
 pro=c.execute('SELECT pro FROM count_sessions WHERE id=?',(s,)).fetchone()[0];exp=snapshot(loc,scope,pro);actual=[dict(id=x['id'],expectedId=x['id'],stockId=x['id'],actual=x,checked=True,note='') for x in exp];c.execute('INSERT INTO count_locations(id,session_id,location,scope,expected,actual,state,revision,updated_at) VALUES(?,?,?,?,?,?,?,?,?)',(id,s,loc,scope,json.dumps(exp),json.dumps(actual),state,1,'time'));return dict(id=id,revision=1)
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

# Independent PRO 1/PRO 2 scopes at the same physical location.
stock('pro1','Location 1D-05',10,4,pro=1);stock('pro2','Location 1D-05',20,8,pro=2);stock('unassigned','Location 1D-05',3,1,pro=0);initial=total()
loc='Location 1D-05';p1=snapshot(loc,'normal',1)[0];p2=snapshot(loc,'normal',2)[0]
session('p1',1);one=checked('p1','p1-loc',loc,'normal');session('p2',2);two=checked('p2','p2-loc',loc,'normal');session('all-pro',0);whole=checked('all-pro','whole-loc',loc,'normal')
assert close('p1',[one],plan(p1,'Location 1C-05',4,2,'p1-move'))==1;assert tuple(get('pro2'))==(loc,20,8);assert tuple(get('unassigned'))==(loc,3,1);assert total()==initial
# PRO 2 can close after PRO 1 changed: its own snapshot remains valid.
assert close('p2',[two],plan(p2,'Location 1B-04',5,3,'p2-move'))==1;assert tuple(get('pro1'))==(loc,6,2);assert total()==initial
# The all-pro snapshot now conflicts.
assert close('all-pro',[whole],([],[]))==0
# A malicious pro1 close cannot take a pro2 source, even outside its counted location.
session('bad-pro',1);bad=checked('bad-pro','bad-pro-loc','Location 1C-05','normal');p2new=next(r for r in snapshot(loc,'normal',2) if r['id']=='pro2');assert close('bad-pro',[bad],plan(p2new,'Location 1C-05',1,1,'wrong-pro'))==0;assert get('wrong-pro') is None;assert total()==initial
print('PASS: independent PRO 1 and PRO 2 closures at same location, unassigned stock unchanged, all-PRO stale detection and cross-PRO move rejection.')
# A saved but unconfirmed transfer must not be silently discarded at close.
session('draft-transfer',1);ready=checked('draft-transfer','draft-ready','Location 1C-05','normal');draft=checked('draft-transfer','draft-with-move','Location 1D-05','normal','draft');c.execute("UPDATE count_locations SET moves=? WHERE id=?",(json.dumps([{'id':'pending-move'}]),'draft-with-move'));assert close('draft-transfer',[ready],([],[]))==0
# Persist a consolidated chain: only the actual root is decremented, not intermediate rows.
stock('chain-root','Location 1A-09',12,6);initial=total();root=snapshot('Location 1A-09','normal')[0];session('chain',1);chain=checked('chain','chain-a','Location 1A-09','normal');srcs,ins=plan(root,'Location 1B-09',8,4,'inv-move-first');ins[0]['bags']=2;ins[0]['pallets']=1;ins.append({**root,'id':'inv-move-final','location':'Location 1A-09','bags':6,'pallets':3});assert close('chain',[chain],(srcs,ins))==1;assert total()==initial;assert tuple(get('chain-root'))==('Location 1A-09',4,2);assert tuple(get('inv-move-first'))==('Location 1B-09',2,1);assert tuple(get('inv-move-final'))==('Location 1A-09',6,3);assert get('inv-move-intermediate') is None
print('PASS: draft movement close guard, consolidated multi-hop and return moves preserve inventory exactly.')
