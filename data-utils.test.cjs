const {test}=require('node:test');
const assert=require('node:assert/strict');
const {validateData,deleteEvent}=require('./data-utils.js');
const fixture=()=>({students:[{id:'s1',name:'张三',gender:'male'},{id:'s2',name:'李四',gender:'female'}],events:[{id:'e1',name:'100米',type:'个人',gender:'all'},{id:'e2',name:'投篮',type:'团体',gender:'all'}],registrations:{s1:['e1','e2'],s2:['e1']}});
test('complete backup round-trip preserves names, IDs, projects and registrations',()=>{const source=fixture();assert.deepEqual(validateData(JSON.parse(JSON.stringify({app:'sportsin',version:1,data:source}))),source);assert.deepEqual(validateData(source),source)});
test('invalid imports reject dangling references, duplicate IDs, duplicate registrations and gender conflicts',()=>{for(const mutate of [d=>d.students.push({...d.students[0]}),d=>d.events.push({...d.events[0]}),d=>d.registrations.s1.push('missing'),d=>d.registrations.missing=[],d=>d.registrations.s1.push('e1'),d=>d.events[0].gender='male',d=>d.students[0].name=' ',d=>d.students[0].gender='other']){const d=fixture();mutate(d);assert.throws(()=>validateData(d))}assert.throws(()=>validateData({app:'sportsin',version:2,data:fixture()}));assert.throws(()=>validateData({students:[]}))});
test('delete project removes only its enrollment links without mutating original data',()=>{const d=fixture(),next=deleteEvent(d,'e1');assert.equal(next.students.length,2);assert.deepEqual(next.events.map(e=>e.id),['e2']);assert.deepEqual(next.registrations,{s1:['e2'],s2:[]});assert.equal(d.events.length,2);assert.deepEqual(d.registrations.s2,['e1']);assert.deepEqual(validateData(next),next)});
test('unusual legal IDs cannot change registrations prototype',()=>{const d=fixture();d.students[0].id='__proto__';d.registrations=JSON.parse('{"__proto__":["e1"],"s2":[]}');const next=validateData(d);assert.equal(Object.getPrototypeOf(next.registrations),Object.prototype);assert.deepEqual(next.registrations.__proto__,['e1'])});

test('event CSV matches the reference layout, sorts genders and names, and pads unequal rosters',()=>{
 const {eventExportRows}=require('./data-utils.js');
 const d={students:[{id:'f2',name:'王可欣',gender:'female'},{id:'m2',name:'张三',gender:'male'},{id:'f1',name:'陈思雨',gender:'female'},{id:'m1',name:'陈宇航',gender:'male'}],events:[{id:'e1',name:'40米折返跑',type:'团体',gender:'all'},{id:'e2',name:'趣味投篮',type:'团体',gender:'all'},{id:'e3',name:'100米',type:'个人',gender:'all'}],registrations:{f2:['e1'],m2:['e1','e2'],f1:['e1'],m1:['e1']}};
 const before=JSON.stringify(d);
 assert.deepEqual(eventExportRows(d),[
  ['比赛名称','40米折返跑','趣味投篮','100米'],['比赛类型','团体','团体','个人'],['报名人数',4,1,0],['男生人数',2,1,0],['女生人数',2,0,0],
  ['参赛名单','陈宇航','张三',''],['','张三','',''],['','陈思雨','',''],['','王可欣','','']
 ]);assert.equal(JSON.stringify(d),before);
 assert.deepEqual(eventExportRows({students:[],events:[],registrations:{}}),[['比赛名称'],['比赛类型'],['报名人数'],['男生人数'],['女生人数'],['参赛名单']]);
});
test('CSV keeps UTF-8 BOM, CRLF, quoted commas/newlines, and spreadsheet formula protection',()=>{
 const {eventExportCSV}=require('./data-utils.js');const d=fixture();d.events[0].name='项目,"一"\n换行';d.events[1].name=' =1+1';d.students[0].name='@formula';
 const csv=eventExportCSV(d);assert.ok(csv.startsWith('\uFEFF'));assert.ok(csv.includes('"项目,""一""\n换行"'));assert.ok(csv.includes('"\' =1+1"'));assert.ok(csv.includes('"\'@formula"'));assert.ok(csv.includes('\r\n"比赛类型"'));
});
