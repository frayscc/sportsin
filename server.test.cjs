const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createApp}=require('./server.cjs');

test('server authentication, forced password change, sessions, SSE, conflicts, backups and restart persistence',async t=>{
 const folder=fs.mkdtempSync(path.join(os.tmpdir(),'sportsin-test-')),dbPath=path.join(folder,'test.db');
 let app,base;const origin='http://sportsin.test';
 async function start(){app=await createApp({dbPath,origin});await new Promise(resolve=>app.server.listen(0,'127.0.0.1',resolve));base=`http://127.0.0.1:${app.server.address().port}`}
 t.after(async()=>{await app?.close();for(const name of ['test.db','test.db-wal','test.db-shm']){const file=path.join(folder,name);if(fs.existsSync(file))fs.unlinkSync(file)}fs.rmdirSync(folder)});
 await start();
 function client(){return {cookie:'',csrf:''}}
 async function call(c,url,method='GET',body,extra={}){
  const res=await fetch(base+url,{method,headers:{Origin:origin,'Content-Type':'application/json',Cookie:c.cookie,'X-CSRF-Token':c.csrf,...extra},body:body===undefined?undefined:JSON.stringify(body)});
  const set=res.headers.get('set-cookie');if(set)c.cookie=set.split(';')[0];const data=await res.json();if(data.csrf)c.csrf=data.csrf;return {status:res.status,data,headers:res.headers};
 }
 const a=client(),b=client(),editor=client(),anon=client();
 assert.equal((await call(anon,'/healthz')).status,200);
 assert.equal((await call(anon,'/api/state')).status,401);
 assert.equal((await call(anon,'/api/export.pdf')).status,401);
 assert.equal((await call(a,'/api/login','POST',{username:'admin',password:'admin'},{Origin:'http://evil.test'})).status,403);
 const first=await call(a,'/api/login','POST',{username:'admin',password:'admin'});
 assert.equal(first.status,200);assert.equal(first.data.user.mustChangePassword,true);assert.match(first.headers.get('set-cookie'),/HttpOnly/);assert.match(first.headers.get('set-cookie'),/SameSite=Strict/);
 assert.equal((await call(a,'/api/state')).data.code,'PASSWORD_CHANGE_REQUIRED');
 assert.equal((await call(a,'/api/events')).status,403);
 assert.equal((await call(a,'/api/export.pdf')).status,403);
 assert.equal((await call(a,'/api/state','PUT',{revision:0,data:{}})).status,403);
 assert.equal((await call(a,'/api/password','POST',{currentPassword:'admin',newPassword:'short'})).status,400);
 const newPassword='Test-only-password-92';
 assert.equal((await call(a,'/api/password','POST',{currentPassword:'admin',newPassword})).status,200);
 assert.equal((await call(a,'/api/session')).status,401);
 const login=await call(a,'/api/login','POST',{username:'admin',password:newPassword});assert.equal(login.data.user.mustChangePassword,false);
 await call(b,'/api/login','POST',{username:'admin',password:newPassword});
 const initial=(await call(a,'/api/state')).data;assert.deepEqual(initial,{revision:0,data:{students:[],events:[],registrations:{}}});
 const data={students:[{id:'s1',name:'王一',gender:'male'},{id:'s2',name:'李二',gender:'female'}],events:[{id:'e1',name:'100米',type:'个人',gender:'all'}],registrations:{s1:['e1'],s2:[]}};
 assert.equal((await call(a,'/api/state','PUT',{revision:0,data},{'X-CSRF-Token':'wrong'})).status,403);
 const controller=new AbortController();
 const stream=await fetch(base+'/api/events',{headers:{Cookie:b.cookie},signal:controller.signal});assert.equal(stream.status,200);const reader=stream.body.getReader();
 let streamed=new TextDecoder().decode((await reader.read()).value);assert.match(streamed,/data: 0/);
 assert.equal((await call(a,'/api/state','PUT',{revision:0,data})).status,200);
 const timeout=setTimeout(()=>controller.abort(),5000);
 try{while(!streamed.includes('data: 1'))streamed+=new TextDecoder().decode((await reader.read()).value);assert.match(streamed,/event: revision/)}finally{clearTimeout(timeout);controller.abort();await reader.cancel().catch(()=>{})}
 assert.deepEqual((await call(b,'/api/state')).data.data,data);
 const report=await fetch(base+'/api/export.pdf',{headers:{Cookie:a.cookie}});assert.equal(report.status,200);assert.equal(report.headers.get('content-type'),'application/pdf');assert.equal(report.headers.get('cache-control'),'no-store');assert.match(report.headers.get('content-disposition'),/attachment/);assert.equal(Buffer.from(await report.arrayBuffer()).subarray(0,5).toString(),'%PDF-');
 const stale=await call(b,'/api/state','PUT',{revision:0,data:{students:[],events:[],registrations:{}}});assert.equal(stale.status,409);assert.equal(stale.data.code,'CONFLICT');
 const invalid=structuredClone(data);invalid.registrations.s1=['missing'];assert.equal((await call(a,'/api/state','PUT',{revision:1,data:invalid})).status,400);assert.equal((await call(a,'/api/state')).data.revision,1);
 const next=structuredClone(data);next.registrations.s2=['e1'];assert.equal((await call(a,'/api/state','PUT',{revision:1,data:next,backup:true})).status,200);assert.deepEqual((await call(a,'/api/backup/previous')).data.data,data);
 assert.equal((await call(a,'/api/users','POST',{username:'teacher',password:'Temporary-92',role:'editor'})).status,201);
 await call(editor,'/api/login','POST',{username:'teacher',password:'Temporary-92'});assert.equal((await call(editor,'/api/users')).status,403);
 assert.equal((await call(editor,'/api/password','POST',{currentPassword:'Temporary-92',newPassword:'Teacher-new-93'})).status,200);
 await call(editor,'/api/login','POST',{username:'teacher',password:'Teacher-new-93'});
 assert.equal((await call(editor,'/api/users')).status,403);assert.equal((await call(editor,'/api/backup/previous')).status,403);assert.equal((await call(editor,'/api/state','PUT',{revision:2,data:next,backup:true})).status,403);
 assert.equal((await call(editor,'/api/state')).status,200);
 assert.equal((await call(editor,'/api/state','PUT',{revision:2,data:next})).status,200);
 assert.equal((await call(a,'/api/password','POST',{currentPassword:newPassword,newPassword:'Changed-again-94'})).status,200);assert.equal((await call(b,'/api/session')).status,401);
 await app.close();app=null;await start();
 assert.equal((await call(a,'/api/login','POST',{username:'admin',password:'admin'})).status,401);
 const after=await call(a,'/api/login','POST',{username:'admin',password:'Changed-again-94'});assert.equal(after.data.user.mustChangePassword,false);assert.deepEqual((await call(a,'/api/state')).data,{revision:3,data:next});assert.deepEqual((await call(a,'/api/backup/previous')).data.data,data);
 assert.equal((await call(a,'/api/logout','POST',{})).status,200);assert.equal((await call(a,'/api/state')).status,401);
});

test('HTTPS configuration issues secure session cookies',async t=>{
 const app=await createApp({dbPath:':memory:',secureCookies:true,origin:'https://sportsin.test'});await new Promise(resolve=>app.server.listen(0,'127.0.0.1',resolve));t.after(()=>app.close());
 const response=await fetch(`http://127.0.0.1:${app.server.address().port}/api/login`,{method:'POST',headers:{Origin:'https://sportsin.test','Content-Type':'application/json'},body:JSON.stringify({username:'admin',password:'admin'})});assert.match(response.headers.get('set-cookie'),/__Host-sportsin=/);assert.match(response.headers.get('set-cookie'),/; Secure/);
});
