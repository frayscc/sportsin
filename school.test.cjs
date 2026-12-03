const {test}=require('node:test'),assert=require('node:assert/strict');
const {createApp}=require('./server.cjs');
test('school accounts isolate legacy data; roster imports are atomic; resets revoke sessions and force password changes',async t=>{
 const app=await createApp({dbPath:':memory:'});await new Promise(r=>app.server.listen(0,'127.0.0.1',r));t.after(()=>app.close());const base=`http://127.0.0.1:${app.server.address().port}`;
 const admin={},teacher={};
 async function call(client,route,method='GET',input){const res=await fetch(base+route,{method,headers:{Origin:base,'Content-Type':'application/json',Cookie:client.cookie||'','X-CSRF-Token':client.csrf||''},body:input?JSON.stringify(input):undefined});const cookie=res.headers.get('set-cookie');if(cookie)client.cookie=cookie.split(';')[0];const data=await res.json();if(data.csrf)client.csrf=data.csrf;return {status:res.status,data}}
 await call(admin,'/api/login','POST',{username:'admin',password:'admin'});await call(admin,'/api/password','POST',{currentPassword:'admin',newPassword:'Admin-school-test-92'});await call(admin,'/api/login','POST',{username:'admin',password:'Admin-school-test-92'});
 const a=await call(admin,'/api/school/classes','POST',{code:'2415',name:'2024级15班',cohort:'2024',teacher:'林老师'});assert.equal(a.status,201);const b=await call(admin,'/api/school/classes','POST',{code:'2416',name:'2024级16班',cohort:'2024',teacher:'李老师'});assert.equal(b.status,201);
 const route=`/api/school/classes/${a.data.id}/students`;
 assert.equal((await call(admin,route,'POST',{students:[{studentNumber:'001',name:'张三',gender:'male'}]})).status,200);
 const conflict=await call(admin,`/api/school/classes/${b.data.id}/students`,'POST',{students:[{studentNumber:'002',name:'李四',gender:'female'},{studentNumber:'001',name:'错误',gender:'male'}]});assert.equal(conflict.status,409);assert.equal((await call(admin,`/api/school/classes/${b.data.id}/students`)).data.students.length,0);
 const login=await call(teacher,'/api/login','POST',{username:'2415',password:'2415'});assert.equal(login.data.user.mustChangePassword,true);assert.equal((await call(teacher,'/api/state')).status,403);
 await call(teacher,'/api/password','POST',{currentPassword:'2415',newPassword:'Teacher-school-92'});await call(teacher,'/api/login','POST',{username:'2415',password:'Teacher-school-92'});
 for(const endpoint of ['/api/state','/api/export.pdf','/api/events','/api/users','/api/school/classes',route])assert.equal((await call(teacher,endpoint)).status,403);
 assert.equal((await call(admin,`/api/school/classes/${a.data.id}/reset-password`,'POST',{})).status,200);assert.equal((await call(teacher,'/api/session')).status,401);
 const reset=await call(teacher,'/api/login','POST',{username:'2415',password:'2415'});assert.equal(reset.data.user.mustChangePassword,true);
 const students=(await call(admin,route)).data.students;assert.equal(students[0].studentNumber,'001');assert.equal(students[0].name,'张三');assert.equal((await call(admin,'/api/state')).data.data.students.length,0);
});
