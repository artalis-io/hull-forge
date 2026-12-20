# SPDX-License-Identifier: AGPL-3.0-or-later
import sqlite3,subprocess,tempfile,concurrent.futures,os,json,hashlib
exe=os.path.abspath('tester')
with tempfile.TemporaryDirectory() as tmp:
 os.chdir(tmp)
 def run(mode,path='main.db',rc=0):
  p=subprocess.run([exe,'--hull-d',path,mode],capture_output=True,timeout=12)
  assert p.returncode==rc,(mode,path,p.returncode,p.stderr)
 run('check')
 db=sqlite3.connect('main.db')
 def count(table):return db.execute('select count(*) from '+table).fetchone()[0]
 assert count('outputs')==count('forge_disclosures_v1')==0
 with concurrent.futures.ThreadPoolExecutor(4) as t:list(t.map(run,['send']*8))
 assert count('outputs')==count('forge_disclosures_v1')==count('forge_disclosure_attempts_v1')==count('forge_disclosure_responses_v1')==8
 assert db.execute('select count(distinct authorization) from forge_disclosure_attempts_v1').fetchone()==(8,)
 h=hashlib.sha256(db.execute('select data from outputs').fetchone()[0].encode()).hexdigest()
 assert all(json.loads(r)['bodyDigest']==h for r, in db.execute('select receipt from forge_disclosures_v1'))
 run('replay');run('revoke');run('send',rc=9)
 assert count('outputs')==count('forge_disclosures_v1')==8
 print('PASS invalid input, single-use, changed bytes, expiry, concurrent independent sends, restart replay and revocation')
 for table,expected in [('forge_disclosures_v1',[0,0,0,0]),('forge_disclosure_attempts_v1',[1,0,0,0]),('forge_disclosure_responses_v1',[1,1,0,2])]:
  path=table+'.db';run('check',path);db=sqlite3.connect(path)
  db.execute(f"create trigger reject before insert on {table} begin select raise(abort,'write failed'); end")
  db.commit();run('send',path,9)
  assert [count(n) for n in ('forge_disclosures_v1','forge_disclosure_attempts_v1','forge_disclosure_responses_v1','outputs')]==expected
  if expected[-1]:assert db.execute('select data from outputs order by rowid desc limit 1').fetchone()==('closed',)
  print('PASS interrupted write',table)
 path="interval.db";run("check",path);db=sqlite3.connect(path)
 db.execute("create trigger cut after insert on forge_disclosures_v1 begin insert into forge_disclosure_revocations_v1 values ('unit.invalid','t',1); end")
 db.commit();run("send",path,9)
 assert count("forge_disclosures_v1")==1 and count("forge_disclosure_attempts_v1")==count("outputs")==0
 run("send",path,9)
 assert count("forge_disclosures_v1")==1 and count("outputs")==0
 print("PASS revocation after reservation before attempt, including restart")
