const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {promisify}=require('node:util');
const {DatabaseSync}=require('node:sqlite');
const {validateData}=require('./data-utils.js');
const {createRosterPDF}=require('./pdf-export.cjs');
const {setupSchool,schoolAPI}=require('./school.cjs');
const scrypt=promisify(crypto.scrypt),hash=s=>crypto.createHash('sha256').update(s).digest('hex');
const fail=(status,message,code)=>Object.assign(new Error(message),{status,code});
const publicUser=u=>({id:u.id,username:u.username,role:u.role,mustChangePassword:!!u.must_change});
async function createApp(options={}){
 const dbPath=options.dbPath||process.env.DB_PATH||path.join(__dirname,'data','sportsin.db');
 if(dbPath!==':memory:')fs.mkdirSync(path.dirname(dbPath),{recursive:true});
 const db=new DatabaseSync(dbPath);
 db.exec(`PRAGMA journal_mode=WAL;PRAGMA foreign_keys=ON;PRAGMA busy_timeout=5000;
 CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY,username TEXT NOT NULL UNIQUE,password TEXT NOT NULL,salt TEXT NOT NULL,role TEXT NOT NULL,must_change INTEGER NOT NULL DEFAULT 1);
 CREATE TABLE IF NOT EXISTS sessions(token_hash TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,csrf TEXT NOT NULL,expires INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS state(id INTEGER PRIMARY KEY CHECK(id=1),revision INTEGER NOT NULL,data TEXT NOT NULL,previous TEXT);
 CREATE TABLE IF NOT EXISTS audit(id INTEGER PRIMARY KEY,user_id TEXT,action TEXT NOT NULL,revision INTEGER,created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);`);
 setupSchool(db);
 if(!db.prepare('SELECT id FROM users LIMIT 1').get()){
  const salt=crypto.randomBytes(16).toString('hex'),password=(await scrypt('admin',salt,64)).toString('hex');
  db.prepare('INSERT INTO users VALUES(?,?,?,?,?,1)').run(crypto.randomUUID(),'admin',password,salt,'admin');
 }
 db.prepare('INSERT OR IGNORE INTO state(id,revision,data) VALUES(1,0,?)').run(JSON.stringify({students:[],events:[],registrations:{}}));
 const clients=new Map(),attempts=new Map();let passwordJobs=0,pdfBusy=false;
 const secure=options.secureCookies??process.env.COOKIE_SECURE==='true',expectedOrigin=options.origin||process.env.APP_ORIGIN;
 const cookieName=secure?'__Host-sportsin':'sportsin_session';
 const cookie=value=>`${cookieName}=${value}; Path=/; HttpOnly; SameSite=Strict${secure?'; Secure':''}; Max-Age=${value?43200:0}`;
 const state=()=>{const r=db.prepare('SELECT * FROM state WHERE id=1').get();return {revision:r.revision,data:JSON.parse(r.data)}};
 function session(req){const token=(req.headers.cookie||'').split(';').map(c=>c.trim()).find(c=>c.startsWith(cookieName+'='))?.slice(cookieName.length+1);return token?db.prepare('SELECT users.*,sessions.csrf,sessions.token_hash,sessions.expires FROM sessions JOIN users ON users.id=sessions.user_id WHERE token_hash=? AND expires>?').get(hash(token),Date.now()):null}
 function disconnect(id){for(const [res,u]of clients)if(u.id===id){res.end();clients.delete(res)}}
 async function derive(password,salt){if(passwordJobs>=2)throw fail(429,'请求较多，请稍后重试');passwordJobs++;try{return await scrypt(password,salt,64)}finally{passwordJobs--}}
 async function verify(password,user){const key=await derive(password,user?.salt||'sportsin-invalid-user-salt');return !!user&&crypto.timingSafeEqual(key,Buffer.from(user.password,'hex'))}
 const server=http.createServer(async(req,res)=>{
  const send=(status,body,headers={})=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store',...headers});res.end(JSON.stringify(body))};
  try{
   const url=new URL(req.url,'http://localhost');
   res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','same-origin');
   res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'self'; form-action 'self'");
   if(url.pathname==='/healthz'){db.prepare('SELECT 1').get();return send(200,{ok:true})}
   if(!url.pathname.startsWith('/api/')){
    if(!['GET','HEAD'].includes(req.method))throw fail(405,'不支持的请求方法');
    const file={'/':'index.html','/index.html':'index.html','/style.css':'style.css','/app.js':'app.js','/data-utils.js':'data-utils.js','/auth.js':'auth.js'}[url.pathname];if(!file)throw fail(404,'页面不存在');
    const body=await fs.promises.readFile(path.join(__dirname,file));res.writeHead(200,{'Content-Type':{html:'text/html; charset=utf-8',css:'text/css; charset=utf-8',js:'text/javascript; charset=utf-8'}[file.split('.').pop()],'Cache-Control':'no-cache'});return res.end(req.method==='HEAD'?undefined:body);
   }
   const mutating=!['GET','HEAD'].includes(req.method);
   if(mutating){if(req.headers.origin!==(expectedOrigin||`${secure?'https':'http'}://${req.headers.host}`))throw fail(403,'请求来源不匹配，请使用配置的网站地址');if(!(req.headers['content-type']||'').startsWith('application/json'))throw fail(415,'需要JSON请求')}
   let body;const json=async()=>{if(body!==undefined)return body;let size=0,chunks=[];for await(const chunk of req){size+=chunk.length;if(size>5*1024*1024)throw fail(413,'请求超过5MB');chunks.push(chunk)}try{body=JSON.parse(Buffer.concat(chunks).toString('utf8')||'{}')}catch{throw fail(400,'JSON格式错误')}if(!body||typeof body!=='object'||Array.isArray(body))throw fail(400,'需要JSON对象');return body};
   if(url.pathname==='/api/login'&&req.method==='POST'){
    const ip=req.socket.remoteAddress,now=Date.now();let rate=attempts.get(ip);if(!rate||now-rate.start>900000){rate={start:now,count:0};attempts.set(ip,rate)}if(++rate.count>15)throw fail(429,'尝试次数过多，请15分钟后重试');
    const input=await json();if(typeof input.username!=='string'||typeof input.password!=='string'||input.username.length>50||input.password.length>128)throw fail(400,'用户名或密码格式错误');
    const user=db.prepare('SELECT * FROM users WHERE username=?').get(input.username);if(!await verify(input.password,user))throw fail(401,'用户名或密码错误');
    if(db.prepare('SELECT password FROM users WHERE id=?').get(user.id)?.password!==user.password)throw fail(401,'密码已更新，请重新登录');
    const token=crypto.randomBytes(32).toString('hex'),csrf=crypto.randomBytes(24).toString('hex');db.prepare('INSERT INTO sessions VALUES(?,?,?,?)').run(hash(token),user.id,csrf,now+43200000);
    return send(200,{user:publicUser(user),csrf},{'Set-Cookie':cookie(token)});
   }
   const user=session(req);if(!user)throw fail(401,'请先登录','UNAUTHENTICATED');
   if(mutating&&req.headers['x-csrf-token']!==user.csrf)throw fail(403,'会话校验失败，请重新登录');
   if(url.pathname==='/api/session'&&req.method==='GET')return send(200,{user:publicUser(user),csrf:user.csrf});
   if(url.pathname==='/api/logout'&&req.method==='POST'){db.prepare('DELETE FROM sessions WHERE token_hash=?').run(user.token_hash);disconnect(user.id);return send(200,{ok:true},{'Set-Cookie':cookie('')})}
   if(url.pathname==='/api/password'&&req.method==='POST'){
    const input=await json();if(typeof input.currentPassword!=='string'||typeof input.newPassword!=='string'||input.currentPassword.length>128||input.newPassword.length<8||input.newPassword.length>128||input.newPassword==='admin')throw fail(400,'新密码需8至128位，不能使用默认密码');
    if(!await verify(input.currentPassword,user))throw fail(400,'当前密码错误');if(input.currentPassword===input.newPassword)throw fail(400,'新密码不能与当前密码相同');
    const salt=crypto.randomBytes(16).toString('hex'),password=(await derive(input.newPassword,salt)).toString('hex');
    if(db.prepare('SELECT password FROM users WHERE id=?').get(user.id).password!==user.password)throw fail(409,'密码已在其他设备修改，请重新登录');
    db.exec('BEGIN IMMEDIATE');try{db.prepare('UPDATE users SET password=?,salt=?,must_change=0 WHERE id=?').run(password,salt,user.id);db.prepare('DELETE FROM sessions WHERE user_id=?').run(user.id);db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}disconnect(user.id);return send(200,{ok:true,relogin:true},{'Set-Cookie':cookie('')});
   }
   if(user.must_change)throw fail(403,'首次登录必须修改密码','PASSWORD_CHANGE_REQUIRED');
   if(await schoolAPI({db,user,url,method:req.method,json,derive,disconnect,send}))return;
   // School accounts must never fall through into the legacy shared workspace.
   if(user.role==='teacher')throw fail(403,'班级账号已开通；班级报名工作台将在下一阶段开放','CLASS_WORKSPACE_PENDING');
   if(url.pathname==='/api/export.pdf'&&req.method==='GET'){
    if(pdfBusy)throw fail(429,'正在生成另一份PDF，请稍后重试');
    pdfBusy=true;try{const snapshot=state(),pdf=await createRosterPDF(snapshot.data,{revision:snapshot.revision});res.writeHead(200,{'Content-Type':'application/pdf','Content-Disposition':`attachment; filename="sportsin-roster.pdf"; filename*=UTF-8''${encodeURIComponent('sportsin-运动会参赛名单.pdf')}`,'Cache-Control':'no-store','Content-Length':pdf.length});return res.end(pdf)}finally{pdfBusy=false}
   }
   if(url.pathname==='/api/state'&&req.method==='GET')return send(200,state());
   if(url.pathname==='/api/backup/previous'&&req.method==='GET'){if(user.role!=='admin')throw fail(403,'仅管理员可恢复备份');const row=db.prepare('SELECT previous FROM state WHERE id=1').get();return send(200,{data:row.previous?JSON.parse(row.previous):null})}
   if(url.pathname==='/api/state'&&req.method==='PUT'){
    const input=await json();if(!Number.isSafeInteger(input.revision)||input.revision<0)throw fail(400,'缺少有效的数据版本');if(input.backup&&user.role!=='admin')throw fail(403,'仅管理员可覆盖恢复数据');
    let next;try{next=validateData(input.data)}catch(e){throw fail(400,e.message)}
    db.exec('BEGIN IMMEDIATE');let revision;
    try{const old=db.prepare('SELECT * FROM state WHERE id=1').get();if(old.revision!==input.revision)throw fail(409,'其他设备已更新数据，已刷新，请重新操作','CONFLICT');revision=old.revision+1;db.prepare('UPDATE state SET revision=?,data=?,previous=? WHERE id=1').run(revision,JSON.stringify(next),input.backup?old.data:old.previous);db.prepare('INSERT INTO audit(user_id,action,revision) VALUES(?,?,?)').run(user.id,input.backup?'restore':'update',revision);db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}
    for(const [client]of clients)client.write(`event: revision\ndata: ${revision}\n\n`);return send(200,{revision,data:next});
   }
   if(url.pathname==='/api/events'&&req.method==='GET'){
    if(clients.size>=100)throw fail(503,'实时连接数已达上限');res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache, no-transform','Connection':'keep-alive','X-Accel-Buffering':'no'});res.write(`retry: 3000\nevent: revision\ndata: ${state().revision}\n\n`);clients.set(res,user);res.on('close',()=>clients.delete(res));return;
   }
   if(url.pathname==='/api/users'){
    if(user.role!=='admin')throw fail(403,'仅管理员可管理账号');
    if(req.method==='GET')return send(200,{users:db.prepare('SELECT id,username,role,must_change FROM users ORDER BY username').all().map(publicUser)});
    if(req.method==='POST'){
     const input=await json();if(typeof input.username!=='string'||!/^[A-Za-z0-9_-]{3,40}$/.test(input.username)||typeof input.password!=='string'||input.password.length<8||input.password.length>128||!['admin','editor'].includes(input.role))throw fail(400,'用户名需3至40位字母/数字/下划线，临时密码至少8位');
     const salt=crypto.randomBytes(16).toString('hex'),password=(await derive(input.password,salt)).toString('hex');
     try{db.prepare('INSERT INTO users VALUES(?,?,?,?,?,1)').run(crypto.randomUUID(),input.username,password,salt,input.role)}catch(e){if(e.code?.startsWith('ERR_SQLITE'))throw fail(409,'用户名已存在');throw e}return send(201,{ok:true});
    }
   }
   throw fail(404,'接口不存在');
  }catch(error){if(res.headersSent){res.end();return}if(!error.status)console.error('Request failed:',error.message);send(error.status||500,{error:error.status?error.message:'服务器暂时无法处理请求',code:error.status?error.code:undefined})}
 });
 const timer=setInterval(()=>{const now=Date.now();db.prepare('DELETE FROM sessions WHERE expires<=?').run(now);for(const [res,u]of clients){if(!db.prepare('SELECT token_hash FROM sessions WHERE token_hash=? AND expires>?').get(u.token_hash,now)){res.end();clients.delete(res)}else res.write(': heartbeat\n\n')}for(const [ip,rate]of attempts)if(now-rate.start>900000)attempts.delete(ip)},15000);timer.unref();
 const close=async()=>{clearInterval(timer);for(const [res]of clients)res.end();clients.clear();await new Promise(resolve=>{server.close(resolve);server.closeIdleConnections()});db.close()};
 return {server,db,close};
}
if(require.main===module)createApp().then(app=>{const port=Number(process.env.PORT||5188),host=process.env.HOST||'127.0.0.1';app.server.listen(port,host,()=>console.log(`sportsin ready at http://${host}:${port}`));for(const signal of ['SIGTERM','SIGINT'])process.once(signal,()=>app.close().then(()=>process.exit(0)))}).catch(e=>{console.error(e.message);process.exit(1)});
module.exports={createApp};

