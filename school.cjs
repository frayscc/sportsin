const crypto=require('node:crypto');
const error=(status,message)=>Object.assign(Error(message),{status});
function setupSchool(db){
 db.exec(`CREATE TABLE IF NOT EXISTS school_classes(id TEXT PRIMARY KEY,code TEXT NOT NULL UNIQUE,name TEXT NOT NULL,cohort TEXT NOT NULL,teacher TEXT NOT NULL,user_id TEXT NOT NULL UNIQUE REFERENCES users(id));
 CREATE TABLE IF NOT EXISTS school_students(id TEXT PRIMARY KEY,class_id TEXT NOT NULL REFERENCES school_classes(id),student_number TEXT NOT NULL UNIQUE,name TEXT NOT NULL,gender TEXT NOT NULL CHECK(gender IN ('male','female')),archived INTEGER NOT NULL DEFAULT 0);
 CREATE INDEX IF NOT EXISTS school_students_class ON school_students(class_id,archived);`);
}
function parseClass(input){
 for(const key of ['code','name','cohort','teacher'])if(typeof input[key]!=='string'||!input[key].trim()||input[key].length>60)throw error(400,'班级编号、名称、入学年份和班主任均需填写，最多60个字符');
 if(!/^\d{4,8}$/.test(input.code))throw error(400,'班级账号需4至8位数字，例如2415；保留前导零');
 return Object.fromEntries(['code','name','cohort','teacher'].map(k=>[k,input[k].trim()]));
}
function parseRoster(input){
 if(!Array.isArray(input.students)||!input.students.length||input.students.length>1000)throw error(400,'每次导入1至1000名学生');
 const seen=new Set();return input.students.map(s=>{
  if(!s||typeof s.studentNumber!=='string'||!s.studentNumber.trim()||s.studentNumber.length>50||typeof s.name!=='string'||!s.name.trim()||s.name.length>30||!['male','female'].includes(s.gender))throw error(400,'学号、姓名、性别格式不正确');
  const number=s.studentNumber.trim();if(seen.has(number))throw error(400,'导入文件存在重复学号：'+number);seen.add(number);return {number,name:s.name.trim(),gender:s.gender};
 });
}
function transaction(db,fn){db.exec('BEGIN IMMEDIATE');try{const result=fn();db.exec('COMMIT');return result}catch(e){db.exec('ROLLBACK');throw e}}
async function schoolAPI({db,user,url,method,json,derive,disconnect,send}){
 if(!url.pathname.startsWith('/api/school/'))return false;
 if(user.role!=='admin')throw error(403,'仅管理员可管理班级和班主任账号');
 if(url.pathname==='/api/school/classes'&&method==='GET'){
  send(200,{classes:db.prepare(`SELECT c.*,u.must_change,(SELECT count(*) FROM school_students s WHERE s.class_id=c.id AND s.archived=0) student_count FROM school_classes c JOIN users u ON u.id=c.user_id ORDER BY c.cohort,c.code`).all()});return true;
 }
 if(url.pathname==='/api/school/classes'&&method==='POST'){
  const c=parseClass(await json());if(db.prepare('SELECT id FROM users WHERE username=?').get(c.code))throw error(409,'账号已存在，请检查班级编号');
  const salt=crypto.randomBytes(16).toString('hex'),password=(await derive(c.code,salt)).toString('hex'),id=crypto.randomUUID(),uid=crypto.randomUUID();
  transaction(db,()=>{db.prepare('INSERT INTO users(id,username,password,salt,role,must_change) VALUES(?,?,?,?,?,1)').run(uid,c.code,password,salt,'teacher');db.prepare('INSERT INTO school_classes VALUES(?,?,?,?,?,?)').run(id,c.code,c.name,c.cohort,c.teacher,uid);db.prepare('INSERT INTO audit(user_id,action) VALUES(?,?)').run(user.id,'create_class:'+id)});
  send(201,{id,username:c.code});return true;
 }
 const match=url.pathname.match(/^\/api\/school\/classes\/([a-zA-Z0-9-]+)(?:\/(students|reset-password))?$/);
 if(!match)throw error(404,'班级接口不存在');const c=db.prepare('SELECT * FROM school_classes WHERE id=?').get(match[1]);if(!c)throw error(404,'班级不存在');
 if(match[2]==='reset-password'&&method==='POST'){
  const salt=crypto.randomBytes(16).toString('hex'),password=(await derive(c.code,salt)).toString('hex');
  transaction(db,()=>{db.prepare('UPDATE users SET password=?,salt=?,must_change=1 WHERE id=?').run(password,salt,c.user_id);db.prepare('DELETE FROM sessions WHERE user_id=?').run(c.user_id);db.prepare('INSERT INTO audit(user_id,action) VALUES(?,?)').run(user.id,'reset_class_password:'+c.id)});disconnect(c.user_id);send(200,{username:c.code,mustChangePassword:true});return true;
 }
 if(match[2]==='students'&&method==='GET'){send(200,{students:db.prepare('SELECT id,student_number AS studentNumber,name,gender FROM school_students WHERE class_id=? AND archived=0 ORDER BY student_number').all(c.id)});return true}
 if(match[2]==='students'&&method==='POST'){
  const roster=parseRoster(await json());
  const result=transaction(db,()=>{let added=0,updated=0;for(const s of roster){const old=db.prepare('SELECT id,class_id FROM school_students WHERE student_number=?').get(s.number);if(old&&old.class_id!==c.id)throw error(409,'学号 '+s.number+' 已属于其他班级，请先处理转班');if(old){db.prepare('UPDATE school_students SET name=?,gender=?,archived=0 WHERE id=?').run(s.name,s.gender,old.id);updated++}else{db.prepare('INSERT INTO school_students VALUES(?,?,?,?,?,0)').run(crypto.randomUUID(),c.id,s.number,s.name,s.gender);added++}}db.prepare('INSERT INTO audit(user_id,action) VALUES(?,?)').run(user.id,'import_class_students:'+c.id);return {added,updated}});
  send(200,result);return true;
 }
 throw error(405,'不支持的班级操作');
}
module.exports={setupSchool,schoolAPI,parseClass,parseRoster};
