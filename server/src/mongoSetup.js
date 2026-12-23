'use strict';
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const readline=require('node:readline/promises');
const {Writable}=require('node:stream');
const serverDir=path.resolve(__dirname,'..');
const envFile=path.join(serverDir,'.env');
const problem=message=>Object.assign(new Error(message),{setupMessage:message});
function validateURI(value){
  const uri=String(value||'').trim();
  if(!/^mongodb(?:\+srv)?:\/\/[^/\s]+/i.test(uri)||/[\s<>"'\x00-\x1f#\\]/.test(uri))
    throw problem('Enter a complete MongoDB URI. Replace the password placeholder and URL-encode special characters in the password.');
  return uri;
}
async function askURI(){
  if(!process.stdin.isTTY)throw problem('Open CONNECT_MONGODB.bat in a terminal to enter the Atlas URL.');
  const output=new Writable({write(_chunk,_enc,done){done();}});
  const rl=readline.createInterface({input:process.stdin,output,terminal:true,historySize:0});
  rl.once('SIGINT',()=>process.exit(1));
  process.stdout.write('Paste the complete Atlas URL and press Enter (input hidden): ');
  try{return await rl.question('');}
  finally{rl.close();process.stdout.write('\n');}
}
function safeMessage(error){
  if(error?.setupMessage)return error.setupMessage;
  if(error?.code===18||error?.code===8000||error?.codeName==='AuthenticationFailed')
    return 'Atlas authentication failed. Check your database username and encoded password.';
  if(error?.code===13)return 'The Atlas user needs read and write access to your SONAR database.';
  if(error?.code===11000)return 'An account or record with this ID already exists. Check your administrator email.';
  if(error?.name==='MongoParseError')return 'Invalid MongoDB URL. Check the URI and encoded password.';
  if(error?.code==='EACCES'||error?.code==='EPERM')return 'Move SONAR to a writable folder and run setup again.';
  return 'Check the Atlas URL, database permissions, network connection and Atlas IP access list. No URL or credentials were printed.';
}
function saveURI(file,previous,uri){
  const line='MONGODB_URI="'+validateURI(uri)+'"';
  const pattern=/^[ \t]*(?:export[ \t]+)?MONGODB_URI[ \t]*=.*$/gm;
  const current=fs.existsSync(file)?fs.readFileSync(file,'utf8'):'';
  if(current!==previous)throw problem('server/.env changed during setup. Check it and run setup again.');
  const updated=previous.match(pattern)?previous.replace(pattern,()=>line):
    previous+(previous&&!previous.endsWith('\n')?'\n':'')+line+'\n';
  const tmp=file+'.'+crypto.randomUUID()+'.tmp';
  try{
    fs.writeFileSync(tmp,updated,{encoding:'utf8',mode:0o600,flag:'wx'});
    fs.renameSync(tmp,file);
  }finally{fs.rmSync(tmp,{force:true});}
}
function sessionKey(dir,configured){
  if(configured){
    if(configured.length<24)throw problem('JWT_SECRET is too short. Remove that line to generate a key automatically.');
    return configured;
  }
  const file=path.join(dir,'.jwt-secret');
  if(!fs.existsSync(file)){
    try{fs.writeFileSync(file,crypto.randomBytes(48).toString('hex'),{mode:0o600,flag:'wx'});}
    catch(err){if(err.code!=='EEXIST')throw err;}
  }
  const key=fs.readFileSync(file,'utf8').trim();
  if(key.length<24)throw problem('Check the server/.jwt-secret file. The saved key is incomplete.');
  return key;
}
async function connectDatabase(mongoose,{dir=serverDir,env=process.env,ask=askURI}={}){
  const file=path.join(dir,'.env');
  const setup=env.SONAR_SETUP==='1';
  const previous=setup&&fs.existsSync(file)?fs.readFileSync(file,'utf8'):'';
  if(!setup&&!env.MONGODB_URI)throw problem('Run CONNECT_MONGODB.bat or set MONGODB_URI in server/.env.');
  const uri=validateURI(setup?await ask():env.MONGODB_URI);
  console.log('Connecting to MongoDB...');
  await mongoose.connect(uri,{serverSelectionTimeoutMS:15000});
  await mongoose.connection.db.command({ping:1});
  env.JWT_SECRET=sessionKey(dir,env.JWT_SECRET);
  if(setup)saveURI(file,previous,uri);
  env.MONGODB_URI=uri;
  return mongoose.connection.name;
}
module.exports={envFile,connectDatabase,validateURI,sessionKey,safeMessage,problem};
