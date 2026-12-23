// Root npm commands use the same database selection as the Windows launchers.
const fs=require('node:fs');
const path=require('node:path');
const server=path.join(__dirname,'server');
const mongo=!!process.env.MONGODB_URI||fs.existsSync(path.join(server,'.env'))||process.argv.includes('--mongo');
if(process.argv.includes('--mongo'))process.env.SONAR_SETUP='1';
if(mongo){
  if(!fs.existsSync(path.join(server,'node_modules','mongoose','package.json'))){
    const result=require('node:child_process').spawnSync(process.platform==='win32'?'npm.cmd':'npm',
      ['ci','--no-audit','--no-fund'],{cwd:server,stdio:'inherit',shell:process.platform==='win32'});
    if(result.status!==0)process.exit(result.status||1);
  }
  const i=process.argv.indexOf('--port');
  if(i!==-1)process.env.PORT=process.argv[i+1];
  require('./server/src/server.js');
}else{
  const {openStore,makeServer}=require('./local.cjs');
  const i=process.argv.indexOf('--port');
  const port=i<0?4000:Number(process.argv[i+1]);
  makeServer(openStore(path.join(__dirname,'data'))).listen(port,'127.0.0.1',()=>console.log('SONAR local storage · http://127.0.0.1:'+port));
}
