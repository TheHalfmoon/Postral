'use strict';
const assert = require('node:assert/strict');
const {spawn, execFileSync} = require('node:child_process');
const {randomBytes} = require('node:crypto');
const {createInterface} = require('node:readline');
const {once} = require('node:events');
const {createServer} = require('node:net');
const {readFileSync, readdirSync} = require('node:fs');
const {resolve} = require('node:path');
const {PrismaClient} = require('@prisma/client');
const win = process.platform === 'win32';
const env = Object.fromEntries(['PATH','SystemRoot','TEMP','TMP','HOME','LOCALAPPDATA','USERPROFILE','WINDIR','COMSPEC','PATHEXT']
  .filter(k=>process.env[k]).map(k=>[k,process.env[k]]));
const schema='libraries/nestjs-libraries/src/database/prisma/schema.prisma';
const base = resolve(__dirname,'../..');

async function freePort() {
  const probe=createServer().listen(0,'127.0.0.1');
  await once(probe,'listening');
  const {port}=probe.address();
  await new Promise(resolve=>probe.close(resolve));
  return port;
}

function schemaSql() {
  const read = file => readFileSync(file,'utf8').replaceAll('\r\n','\n');
  assert.equal(read(schema),read('node_modules/.prisma/client/schema.prisma'));
  const ddl = execFileSync(process.execPath,[resolve('node_modules/prisma/build/index.js'),'migrate','diff',
    '--from-empty','--to-schema-datamodel',resolve(schema),'--script'],{
      encoding:'utf8',windowsHide:true,timeout:120000,env:{...env,
        DATABASE_URL:'postgresql://localhost/unused',CHECKPOINT_DISABLE:'1',PRISMA_HIDE_UPDATE_MESSAGE:'true'},
    });
  const migrations = readdirSync('commercial/db').filter(f=>/^\d{3}\.sql$/.test(f)).sort();
  assert(migrations.includes('003.sql'));
  const seed = execFileSync(win?'python':'python3',['-B','commercial/db/seed.py'],{encoding:'utf8',windowsHide:true});
  return Buffer.from([ddl,...migrations.map(f=>read('commercial/db/'+f)),seed].join('\n')).toString('base64');
}

async function database() {
  assert.equal(process.cwd(),base);
  const sql=schemaSql();
  const pass=randomBytes(32).toString('hex');
  const port=await freePort();
  console.log('Starting disposable cluster on loopback port',port);
  const child=spawn(win?'wsl.exe':'bash',[
    ...(win?['-d','Ubuntu','--','bash']:[]),'commercial/browser/cluster.sh',String(port)],
    {stdio:['pipe','pipe','inherit'],windowsHide:true});
  const closed=once(child,'close');
  const reader=createInterface({input:child.stdout,crlfDelay:Infinity});
  const replies=reader[Symbol.asyncIterator]();
  child.stdin.on('error',()=>{});
  async function send(text,expected) {
    child.stdin.write(text+'\n');
    const {value}=await replies.next();
    if(value!==expected) throw Object.assign(Error('Unexpected PostgreSQL control reply'),{code:'NO_'+expected});
  }
  const url=`postgresql://browser_lab:${pass}@127.0.0.1:${port}/postgres?connection_limit=4&connect_timeout=4`;
  const db=new PrismaClient({datasourceUrl:url});
  async function connect(){
    for(let n=0;n<18;n++){
      try {
        await db.$connect();
        const [r]=await db.$queryRaw`SELECT current_setting('data_directory') AS dir,current_user AS actor`;
        assert.match(r.dir,/^\/dev\/shm\/postral-browser\.[a-zA-Z0-9]{8}\/db$/);
        assert.equal(r.actor,'browser_lab');
        return;
      } catch(err){
        if(!['P1001','P1002'].includes(err.errorCode) || n===17) throw err;
        await new Promise(resolve=>setTimeout(resolve,500));
      }
    }
  }
  const stop=async ()=>{
    try {await db.$disconnect();} finally {
      child.stdin.end('stop\n');
      const [code]=await closed;
      assert.equal(code,0,'Database cleanup failed');
    }
  };
  try {
    await send(pass,'ready');
    await send('schema\n'+sql+'\n'+pass,'seeded');
    await connect();
    assert.equal(await db.user.count(),0);
    const capture=async image=>{
      assert(['snapshot','receipt'].includes(image));
      await send(image+'\n'+pass,'captured');
    };
    const restored=async (image,verify)=>{
      assert(['snapshot','receipt'].includes(image));
      await send('restore-'+image+'\n'+pass,'restored');
      const other=new PrismaClient({datasourceUrl:url.replace('/postgres?','/'+image+'?')});
      try {
        const [before]=await db.$queryRaw`SELECT postral.instance_id() AS id`;
        const [after]=await other.$queryRaw`SELECT current_database() AS name,postral.instance_id() AS id`;
        assert.equal(after.name,image);
        assert.notEqual(before.id,after.id);
        await verify(other);
      } finally { await other.$disconnect(); }
    };
    const independent=async read=>{
      const reader=new PrismaClient({datasourceUrl:url});
      try { return await read(reader); }
      finally { await reader.$disconnect(); }
    };
    return {db,stop,capture,restored,independent,restart:async()=>{await db.$disconnect();await send('restart','ready');await connect();}};
  }catch(error){await stop().catch(e=>console.error('Lab exit',e.actual));throw error;}
}

module.exports={database,freePort};
if(require.main===module) (async()=>{
  const pg=await database();
  try{await pg.restart();assert.equal(await pg.db.user.count(),0); console.log('PASS empty application schema and PostgreSQL restart');}
  finally {await pg.stop();}
})().catch(err=>{console.error(err.name,err.errorCode||err.code,err.stack?.split('\n').filter(l=>l.includes('database.cjs:')).map(l=>l.split(':').slice(-2).join(':')));process.exitCode=1});
