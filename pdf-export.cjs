const PDFDocument=require('pdfkit');
const path=require('node:path');
const FONT=path.join(__dirname,'assets','fonts','NotoSansCJKsc-Regular.otf');
const palette={ink:'#203E31',muted:'#748276',line:'#DFE7E0',green:'#277A54',male:'#EAF3FB',maleInk:'#426D93',female:'#FCEEF3',femaleInk:'#A65D77'};

// Fixed A4 geometry with explicit row-level pagination keeps long rosters legible.
async function createRosterPDF(data,{now=new Date(),revision=0,maxPages=120}={}){
 const compare=new Intl.Collator('zh-CN-u-co-pinyin',{sensitivity:'base',numeric:true});
 const groups=new Map(data.events.map(e=>[e.id,[]]));
 for(const s of data.students)for(const id of data.registrations[s.id]||[])groups.get(id)?.push(s);
 for(const list of groups.values())list.sort((a,b)=>compare.compare(a.name,b.name));
 const date=new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}).format(now);
 const doc=new PDFDocument({size:'A4',margins:{top:40,bottom:20,left:42,right:42},bufferPages:true,autoFirstPage:false,info:{Title:'运动会参赛名单',Author:'sportsin',Subject:'比赛信息、报名统计与参赛学生名单'}});
 const chunks=[];const finished=new Promise((resolve,reject)=>{doc.on('data',c=>chunks.push(c));doc.on('end',()=>resolve(Buffer.concat(chunks)));doc.on('error',reject)});
 doc.registerFont('CJK',FONT);
 const left=42,width=511,bottom=778;let y=0,pageCount=0;
 function text(value,x,top,size=10,color=palette.ink,options={}){doc.font('CJK').fontSize(size).fillColor(color).text(String(value),x,top,{lineBreak:false,...options})}
 function rule(top){doc.strokeColor(palette.line).lineWidth(.6).moveTo(left,top).lineTo(left+width,top).stroke()}
 function page(first=false){
  if(++pageCount>maxPages)throw Object.assign(Error('名单超过PDF单次导出页数上限，请减少比赛项目或报名数量后再导出'),{status:413});
  doc.addPage();doc.rect(left,37,24,3).fill(palette.green);
  doc.font('Helvetica-Bold').fontSize(18).fillColor(palette.ink).text('sportsin.',left,48,{lineBreak:false});
  doc.font('Helvetica').fontSize(7).fillColor(palette.muted).text('SPORTS DAY / REGISTRATION',left+width-172,55,{lineBreak:false});rule(79);
  if(first){
   text('运动会参赛名单',left,97,26);
   text(`导出时间 ${date}  ·  数据版本 ${revision}`,left,142,9,palette.muted);
   const joined=data.students.filter(s=>(data.registrations[s.id]||[]).length),boys=joined.filter(s=>s.gender==='male').length;
   const total=data.students.reduce((n,s)=>n+(data.registrations[s.id]||[]).length,0);
   const stats=[['比赛项目',data.events.length,'个人 '+data.events.filter(e=>e.type==='个人').length+' / 团体 '+data.events.filter(e=>e.type==='团体').length],['参赛学生',joined.length,`男生 ${boys} / 女生 ${joined.length-boys}`],['累计报名',total,'按学生参赛项目累计人次']];
   stats.forEach(([label,count,note],i)=>{const x=left+i*174;doc.roundedRect(x,172,163,77,7).fill('#F2F6F0');text(label,x+13,183,9,palette.muted);text(count,x+13,198,23,palette.green);text(note,x+13,231,7.5,palette.muted)});
   text('按比赛项目整理  /  男生在前，女生在后，各组按姓名拼音排序',left,265,8,palette.muted);y=289;
  }else{ text('运动会参赛名单',left,90,12);text('项目名单 · 续页',left+width-103,94,8,palette.muted);y=121; }
 }
 function header(event,list,continued=false){
  const title=event.name+(continued?'（续）':'');doc.font('CJK').fontSize(15);const h=Math.max(24,doc.heightOfString(title,{width:width-72}));
  text(title,left,y,15,palette.ink,{width:width-72,lineBreak:true,height:h});
  doc.roundedRect(left+width-51,y+3,51,20,4).fill(event.type==='团体'?'#F6EFE3':'#ECF3E8');text(event.type+'赛',left+width-44,y+7,8.5,event.type==='团体'?'#8D7043':palette.green);
  const m=list.filter(s=>s.gender==='male').length;
  text(`报名 ${list.length} 人    男生 ${m} 人    女生 ${list.length-m} 人${event.gender!=='all'?`    限${event.gender==='male'?'男':'女'}生`:''}`,left,y+h+5,9,palette.muted);y+=h+31;rule(y-5);
 }
 function rowHeight(row){doc.font('CJK').fontSize(10);return Math.max(27,...row.map(s=>doc.heightOfString(s.name,{width:84.5,lineGap:2})+12))}
 function projectHeight(event,list){
  doc.font('CJK').fontSize(15);let height=Math.max(24,doc.heightOfString(event.name,{width:width-72}))+31+22;
  for(const gender of ['male','female']){const people=list.filter(s=>s.gender===gender);if(!people.length)height+=32;else for(let i=0;i<people.length;i+=4)height+=rowHeight(people.slice(i,i+4))+5;height+=4;}
  return height;
 }
 try{
  page(true);
  if(!data.events.length)text('暂无比赛项目。添加项目并报名后，可在此导出完整名单。',left,y+20,11,palette.muted);
  for(const event of data.events){
   const list=groups.get(event.id);
   doc.font('CJK').fontSize(15);const minHeader=Math.max(24,doc.heightOfString(event.name,{width:width-72}))+31;
   const entireHeight=projectHeight(event,list);
   if(y+minHeader+70>bottom||(entireHeight<=bottom-121&&y+entireHeight>bottom))page();header(event,list);
   for(const gender of ['male','female']){
    const people=list.filter(s=>s.gender===gender),bg=gender==='male'?palette.male:palette.female,fg=gender==='male'?palette.maleInk:palette.femaleInk;
    const nameLeft=left+77,cellWidth=102.5,gap=8;let firstRow=true;
    const rows=people.length?Array.from({length:Math.ceil(people.length/4)},(_,i)=>people.slice(i*4,i*4+4)):[[]];
    for(const row of rows){
     const height=rowHeight(row);
     if(y+height>bottom){page();header(event,list,true);firstRow=true;}
     if(firstRow){text(gender==='male'?'男生':'女生',left,y+4,10,fg);text(`${people.length} 人`,left+29,y+6,8,palette.muted);firstRow=false;}
     if(!row.length)text('暂无报名',nameLeft,y+5,9,palette.muted);
     row.forEach((s,i)=>{const x=nameLeft+i*(cellWidth+gap);doc.roundedRect(x,y,cellWidth,height-3,4).fill(bg);text(s.name,x+9,y+5,10,fg,{width:cellWidth-18,lineGap:2,lineBreak:true,height:height-10})});
     y+=height+5;
    }
    y+=4;
   }
   y+=22;
  }
  // Footers are drawn only after the final page count is known.
  const range=doc.bufferedPageRange();
  for(let index=range.start;index<range.start+range.count;index++){
   doc.switchToPage(index);rule(796);text('sportsin  /  每一位同学，都是主角。',left,807,7.5,palette.muted);text(`${index+1} / ${range.count}`,left+width-53,807,8,palette.muted,{width:53,align:'right'});
  }
  doc.end();return await finished;
 }catch(error){doc.destroy(error);await finished.catch(()=>{});throw error;}
}
module.exports={createRosterPDF};
