const test=require('node:test');
const assert=require('node:assert/strict');
const os=require('node:os'),path=require('node:path'),fs=require('node:fs');
const {connectDatabase,validateURI,safeMessage,sessionKey}=require('../server/src/mongoSetup');
const {addInitialRoutes,firstAdmin}=require('../server/src/firstRun');
function temp(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sonar-config-'));
  t.after(()=>fs.rmSync(dir,{force:true,recursive:true}));
  return dir;
}
const uri='mongodb+srv://cluster.example.invalid/sonar?retryWrites=true&w=majority';
function stub(command=async()=>({ok:1})){
  return {connect:async value=>assert.equal(value,uri),connection:{name:'sonar',db:{command}}};
}
test('Atlas setup saves the full URI after ping and persists its own private session key',async t=>{
  const dir=temp(t),file=path.join(dir,'.env'),env={SONAR_SETUP:'1'};
  let pinged=false;
  const mongo=stub(async query=>{assert.equal(fs.existsSync(file),false);assert.equal(query.ping,1);pinged=true;});
  assert.equal(await connectDatabase(mongo,{dir,env,ask:async()=>uri}),'sonar');
  assert(pinged);assert.equal(env.MONGODB_URI,uri);
  assert.equal(fs.readFileSync(file,'utf8'),'MONGODB_URI="'+uri+'"\n');
  assert.equal(env.JWT_SECRET.length,96);
  assert.equal(sessionKey(dir),env.JWT_SECRET);
  const repeat={MONGODB_URI:uri};
  await connectDatabase(stub(),{dir,env:repeat,ask:async()=>assert.fail('Do not prompt again.')});
  assert.equal(repeat.JWT_SECRET,env.JWT_SECRET);
});
test('Failed connection never overwrites settings or exposes the entered URL',async t=>{
  const dir=temp(t),file=path.join(dir,'.env'),env={SONAR_SETUP:'1'};
  const original='PORT=4015\nMONGODB_URI=previous\n';
  fs.writeFileSync(file,original);
  const mongo=stub(async()=>{throw Object.assign(Error(uri),{code:18});});
  await assert.rejects(connectDatabase(mongo,{dir,env,ask:async()=>uri}),e=>!safeMessage(e).includes(uri));
  assert.equal(fs.readFileSync(file,'utf8'),original);
  assert(!fs.existsSync(path.join(dir,'.jwt-secret')));
  assert.throws(()=>validateURI('wrong'));
  assert.throws(()=>validateURI('mongodb+srv://<password>/sonar'));
  assert.throws(()=>validateURI(uri+'\nOTHER=1'));
});
test('Changing only MongoDB URL preserves other settings and a configured JWT secret',async t=>{
  const dir=temp(t),file=path.join(dir,'.env'),env={SONAR_SETUP:'1',JWT_SECRET:'a'.repeat(48)};
  fs.writeFileSync(file,'PORT=4015\r\nMONGODB_URI=previous\r\nADMIN_NAME=Campus Office\r\n');
  await connectDatabase(stub(),{dir,env,ask:async()=>uri});
  assert.equal(fs.readFileSync(file,'utf8'),'PORT=4015\r\nMONGODB_URI="'+uri+'"\r\nADMIN_NAME=Campus Office\r\n');
  assert.equal(env.JWT_SECRET,'a'.repeat(48));
});
test('Existing accounts and routes are left intact. Only an empty installation receives the project routes',async()=>{
  let count=0;
  const empty={exists:async()=>false},existing={exists:async()=>true};
  const Route={...empty,bulkWrite:async changes=>{count++;assert.equal(changes.length,4);assert.equal(changes[0].updateOne.update.$setOnInsert.stops[0].name,'Ghaziabad');}};
  assert.equal(await addInitialRoutes({User:existing,Route,Bus:empty}),false);
  assert.equal(await addInitialRoutes({User:empty,Route,Bus:existing}),false);
  assert.equal(await addInitialRoutes({User:empty,Route:existing,Bus:empty}),false);
  assert.equal(await addInitialRoutes({User:empty,Route,Bus:empty}),true);
  assert.equal(count,1);
  assert.equal(await firstAdmin(existing,()=>assert.fail('Do not ask an existing admin to register.')),false);
  const ask=async()=>({email:'office@example.invalid',password:'test-only-input'});
  const mockUser={exists:async q=>!!q.email,create:async()=>assert.fail('No automatic role changes.')};
  await assert.rejects(firstAdmin(mockUser,ask),/already has an account/);
  let result;
  assert.equal(await firstAdmin({...empty,create:async user=>{result=user;}},ask,async()=> 'hash'),true);
  assert.equal(result.role,'admin');assert.equal(result.passwordHash,'hash');assert(!result.password);
});
