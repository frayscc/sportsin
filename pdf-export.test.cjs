const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createRosterPDF}=require('./pdf-export.cjs');
const empty=()=>({students:[],events:[],registrations:{}});
const pages=pdf=>(pdf.toString('latin1').match(/\/Type \/Page\b/g)||[]).length;
test('PDF embeds fonts and produces a valid one-page empty-state report',async()=>{
 const pdf=await createRosterPDF(empty(),{now:new Date('2026-12-02T00:00:00Z')});assert.ok(pdf.subarray(0,5).equals(Buffer.from('%PDF-')));assert.equal(pages(pdf),1);assert.match(pdf.toString('latin1'),/\/ToUnicode/);assert.match(pdf.toString('latin1'),/%%EOF/);
});
test('long multilingual names and large rosters paginate without changing source data',async()=>{
 const d=empty();d.events=[{id:'e1',name:'长项目名称'.repeat(8),type:'团体',gender:'all'}];
 for(let i=0;i<160;i++){const id='s'+i;d.students.push({id,name:i===0?'陈'.repeat(30):`参赛同学${i}`,gender:i%2?'male':'female'});d.registrations[id]=['e1'];}
 const source=JSON.stringify(d),pdf=await createRosterPDF(d);assert.ok(pages(pdf)>1);assert.ok(pages(pdf)<15);assert.equal(JSON.stringify(d),source);
 await assert.rejects(createRosterPDF(d,{maxPages:1}),/页数上限/);
});
