// The first local administrator is created only from the server's own terminal.
// No administrator creation route or shared default password is exposed on the web.
const {openStore}=require('./local.cjs');
const crypto=require('node:crypto');
const path=require('node:path');
const fs=require('node:fs');  
const readline=require('node:readline/promises'); 
const {Writable}=require('node:stream');
const net=require('node:net');
function createFirstAdmin(store,email,password) {
  if(store.data.users.some(u=>u.role==='admin'))throw Error('A local administrator already exists.');
  email=email.trim().toLowerCase();
  if(!/^\S+@\S+\.\S+$/.test(email)||email.length>120)throw Error('Enter a valid administrator email.');
  if(store.data.users.some(u=>u.email===email))throw Error('This email is already registered. Enter a separate administrator email.');
  if(password.length<10||password.length>128)throw Error('Use a password between 10 and 128 characters.');
  const salt=crypto.randomBytes(16).toString('hex');
  const hash=crypto.scryptSync(password,salt,64).toString('hex');
  store.data.users.push({id:crypto.randomUUID(),name:'Transport Admin',role:'admin',email,salt,hash,createdAt:new Date().toISOString()});
  store.save();
}
async function promptAdmin(){
  let muted=false;
    const output=new Writable({write(chunk,encoding,done){if(!muted)process.stdout.write(chunk);done();}});
    const rl=readline.createInterface({input:process.stdin,output,terminal:!!process.stdin.isTTY});
    rl.on('SIGINT',()=>process.exit(1));
    try{
      const email=await rl.question('Admin email: ');
      process.stdout.write('New password (10+ characters, hidden): ');
      muted=true;
      const pass=await rl.question('');
      process.stdout.write('\nConfirm password: ');
      const again=await rl.question('');
      process.stdout.write('\n');
      if(pass!==again)throw Object.assign(Error('Passwords do not match.'),{setupMessage:'Passwords do not match. Run ADMIN.bat to retry.'});
      return {email,password:pass};
    }finally{rl.close();}
}
async function setup(){
  if(fs.existsSync(path.join(__dirname,'server','.env')))throw Error('Use START.bat and your MongoDB administrator login.');
  const lock=net.createServer(socket=>socket.end());
  await new Promise((resolve,reject)=>lock.once('error',()=>reject(Error('Close the running SONAR terminal before setup.'))).listen(4000,'127.0.0.1',resolve));
  try{
    const store=openStore(path.join(__dirname,'data'));
    if(store.data.users.some(u=>u.role==='admin')){
      console.log('Sign in with the existing local administrator account.');return;
    }
    console.log('SONAR | Create the first local transport administrator');
    const {email,password}=await promptAdmin();
    createFirstAdmin(store,email,password);
    console.log('Admin created. Sign in using your new email and password.');
  }finally{lock.close();}
}
if(require.main===module)setup().catch(e=>{console.error(e.message);process.exitCode=1;});
module.exports={createFirstAdmin,promptAdmin};
