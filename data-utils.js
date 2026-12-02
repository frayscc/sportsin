(function(root){
 const idOK=id=>typeof id==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(id);
 function validateData(raw){
  if(!raw||typeof raw!=='object')throw Error('不是有效的数据对象');
  if(raw.app!==undefined&&(raw.app!=='sportsin'||raw.version!==1))throw Error('不支持的备份格式或版本');
  const d=raw.app==='sportsin'?raw.data:raw;
  if(!d||!Array.isArray(d.students)||!Array.isArray(d.events)||!d.registrations||typeof d.registrations!=='object'||Array.isArray(d.registrations))throw Error('数据需包含学生、项目和报名记录');
  if(d.students.length>10000||d.events.length>1000)throw Error('超过单次导入上限（10000名学生、1000个项目）');
  const studentIds=new Set(),eventIds=new Set();
  const students=d.students.map(s=>{if(!s||!idOK(s.id)||studentIds.has(s.id)||!['male','female'].includes(s.gender)||typeof s.name!=='string'||!s.name.trim()||s.name.length>30)throw Error('学生数据无效或ID重复');studentIds.add(s.id);return {id:s.id,name:s.name.trim(),gender:s.gender}});
  const events=d.events.map(e=>{if(!e||!idOK(e.id)||eventIds.has(e.id)||!['个人','团体'].includes(e.type)||!['all','male','female'].includes(e.gender)||typeof e.name!=='string'||!e.name.trim()||e.name.length>40)throw Error('项目数据无效或ID重复');eventIds.add(e.id);return {id:e.id,name:e.name.trim(),type:e.type,gender:e.gender}});
  const sm=new Map(students.map(s=>[s.id,s])),em=new Map(events.map(e=>[e.id,e]));const registrations={};
  for(const s of students)Object.defineProperty(registrations,s.id,{value:[],enumerable:true,writable:true,configurable:true});
  for(const [sid,ids] of Object.entries(d.registrations)){
   if(!studentIds.has(sid)||!Array.isArray(ids)||ids.length>1000||ids.some(id=>!eventIds.has(id))||new Set(ids).size!==ids.length)throw Error('报名记录包含不存在的学生、项目或重复记录');
   if(ids.some(id=>em.get(id).gender!=='all'&&em.get(id).gender!==sm.get(sid).gender))throw Error('报名记录与项目性别限制不符');
   Object.defineProperty(registrations,sid,{value:[...ids],enumerable:true,writable:true,configurable:true});
  }
  return {students,events,registrations};
 }
 function deleteEvent(d,id){return {...d,events:d.events.filter(e=>e.id!==id),registrations:Object.fromEntries(Object.entries(d.registrations).map(([sid,ids])=>[sid,ids.filter(x=>x!==id)]))}}
 function eventExportRows(d){
  const collator=new Intl.Collator('zh-CN-u-co-pinyin',{sensitivity:'base',numeric:true});
  const groups=new Map(d.events.map(e=>[e.id,[]]));
  for(const student of d.students)for(const id of d.registrations[student.id]||[])groups.get(id)?.push(student);
  const rosters=d.events.map(e=>groups.get(e.id).sort((a,b)=>(a.gender===b.gender?0:a.gender==='male'?-1:1)||collator.compare(a.name,b.name)));
  const boys=rosters.map(list=>list.filter(s=>s.gender==='male').length);
  const rows=[['比赛名称',...d.events.map(e=>e.name)],['比赛类型',...d.events.map(e=>e.type)],['报名人数',...rosters.map(list=>list.length)],['男生人数',...boys],['女生人数',...rosters.map((list,i)=>list.length-boys[i])]];
  const count=Math.max(1,...rosters.map(list=>list.length));
  for(let i=0;i<count;i++)rows.push([i===0?'参赛名单':'',...rosters.map(list=>list[i]?.name||'')]);
  return rows;
 }
 function eventExportCSV(d){
  const cell=value=>{let text=String(value);if(/^[\s\uFEFF]*[=+@-]|^[\t\r\n]/.test(text))text="'"+text;return '"'+text.replace(/"/g,'""')+'"'};
  return '\uFEFF'+eventExportRows(d).map(row=>row.map(cell).join(',')).join('\r\n');
 }
 const api={validateData,deleteEvent,eventExportRows,eventExportCSV};if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.SportsinData=api;
})(typeof globalThis!=='undefined'?globalThis:this);
