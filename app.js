const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const newId=()=>typeof crypto.randomUUID==='function'?crypto.randomUUID():Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
let data={students:[],events:[],registrations:{}};
let filter='all',type='all',view='all',query='',studentSort='name',submitHandler;
const regs=s=>data.registrations[s.id]||[];
const nameOrder=new Intl.Collator('zh-CN-u-co-pinyin',{sensitivity:'base',numeric:true});
const sortStudents=(a,b)=>(a.gender===b.gender?0:a.gender==='male'?-1:1)||nameOrder.compare(a.name,b.name);
const members=e=>data.students.filter(s=>regs(s).includes(e.id)).sort(sortStudents);
async function save(){await SportsinAuth.persist(structuredClone(data));render()}
function toast(message){$('#toast').textContent=message;$('#toast').classList.add('show');clearTimeout(toast.timer);toast.timer=setTimeout(()=>$('#toast').classList.remove('show'),2600)}
function render(){const boys=data.students.filter(s=>s.gender==='male').length,girls=data.students.length-boys,registered=data.students.filter(s=>regs(s).length).length,total=data.students.reduce((n,s)=>n+regs(s).length,0),pending=data.students.length-registered;
$('#stats').innerHTML=[['学生总人数',data.students.length,'人',`男生 ${boys} <span> / </span> 女生 ${girls}`,'♙'],['已报名学生',registered,'人',`<b>${data.students.length?Math.round(registered/data.students.length*100):0}%</b> 的同学已找到自己的赛场`,'✓'],['比赛项目',data.events.length,'项',`个人赛 ${data.events.filter(e=>e.type==='个人').length} <span> / </span> 团体赛 ${data.events.filter(e=>e.type==='团体').length}`,'⚑'],['累计报名',total,'人次',`还有 <b>${pending}</b> 位同学等待加入`,'↗']].map(([label,n,unit,detail,icon])=>`<article class="stat"><span class="stat-label">${label}</span><span class="stat-icon" aria-hidden="true">${icon}</span><div class="stat-number">${n}<small>${unit}</small></div><div class="stat-detail">${detail}</div></article>`).join('');
$('#pending').textContent=pending;
const students=data.students.filter(s=>(filter==='all'||filter===s.gender||(filter==='pending'&&!regs(s).length))&&(!query||s.name.toLowerCase().includes(query)||data.events.some(e=>regs(s).includes(e.id)&&e.name.toLowerCase().includes(query)))).sort(view==='students'&&studentSort!=='name'?((a,b)=>(studentSort==='count-desc'?regs(b).length-regs(a).length:regs(a).length-regs(b).length)||nameOrder.compare(a.name,b.name)):sortStudents);
$('#student-count').textContent=students.length+'人';$('#students').innerHTML=view==='students'?(students.map(s=>`<button class="student-detail-row" data-student="${esc(s.id)}" aria-label="编辑${esc(s.name)}的报名"><span class="student-name ${s.gender}">${esc(s.name)}</span><span class="student-colon">：</span><span class="student-info">${data.events.filter(e=>regs(s).includes(e.id)).map(e=>`<span class="event-chip">${esc(e.name)}</span>`).join('')||'<span class="pending-label">暂未报名</span>'}</span><span class="detail-count">${regs(s).length} 项</span></button>`).join('')||'<div class="empty">没有找到学生。</div>'):students.length?['male','female'].map(g=>{const group=students.filter(s=>s.gender===g);return group.length?`<div class="pool-group"><div class="group-label">${g==='male'?'男生':'女生'} <span>${group.length} 人</span></div><div class="pool-tags">${group.map(s=>`<button class="student-row ${s.gender}" data-student="${esc(s.id)}" data-drag-student="${esc(s.id)}" aria-label="编辑${esc(s.name)}的报名" title="拖入项目报名；点击调整已报项目"><span class="grip" aria-hidden="true">⠿</span><span>${esc(s.name)}</span><span class="signup-count">${regs(s).length}</span></button>`).join('')}</div></div>`:''}).join(''):'<div class="empty">没有找到学生，试试其他筛选或导入新名单。</div>';
const events=data.events.filter(e=>(type==='all'||type===e.type)&&(!query||e.name.toLowerCase().includes(query)||members(e).some(s=>s.name.toLowerCase().includes(query))));$('#event-count').textContent=events.length+'项';
$('#events').innerHTML=events.map(e=>{const people=members(e);return `<article class="event-card" data-drop-event="${esc(e.id)}"><div class="event-summary"><div class="event-title">${esc(e.name)}<span class="type-tag ${e.type==='团体'?'team':''}">${e.type}赛</span></div><div class="event-total"><b>${people.length}</b> 人报名${e.gender!=='all'?` · 限${e.gender==='male'?'男':'女'}生`:''}</div><button class="text-button batch-enroll" data-batch-event="${esc(e.id)}">＋ 批量报名</button><div class="event-controls"><button class="event-edit" data-edit-event="${esc(e.id)}" aria-label="修改${esc(e.name)}">修改</button><button class="event-delete" data-delete-event="${esc(e.id)}" aria-label="删除${esc(e.name)}">删除</button></div><span class="drop-hint">也可拖入学生报名</span></div><div class="event-roster">${['male','female'].map(g=>{const group=people.filter(s=>s.gender===g);return `<div class="roster-group"><div class="group-label">${g==='male'?'男生':'女生'} <span>${group.length} 人</span></div><div class="event-members">${group.map(s=>`<span class="member-tag ${s.gender}"><button class="member-name" data-student="${esc(s.id)}" title="编辑${esc(s.name)}的报名">${esc(s.name)}</button><button class="remove-member" data-remove-student="${esc(s.id)}" data-remove-event="${esc(e.id)}" aria-label="将${esc(s.name)}从${esc(e.name)}移除" title="从此项目移除">×</button></span>`).join('')||`<span class="pending-label">${e.gender!=='all'&&e.gender!==g?'此项目不开放报名':'暂无报名'}</span>`}</div></div>`}).join('')}</div></article>`}).join('')||'<div class="empty">没有找到比赛项目。</div>';
$('#student-sort-label').hidden=view!=='students';$('#students').classList.toggle('student-details',view==='students');$('.students-panel .panel-heading p').textContent=view==='students'?'每行一位学生，姓名后展示参与项目；点击可调整报名':'拖动学生标签到下方项目，或点击标签调整报名';$('.students-panel .panel-foot').hidden=view==='students';$('.students-panel').hidden=view==='events';$('.events-panel').hidden=view==='students';$('.content').classList.toggle('wide',view!=='all');document.querySelectorAll('[data-student]').forEach(el=>el.onclick=()=>editStudent(el.dataset.student));}
function openModal(title,body,handler){$('#modal').classList.remove('batch-modal');$('#modal-title').textContent=title;$('#modal-body').innerHTML=body;$('#form-error').textContent='';submitHandler=handler;$('#modal').showModal()}
function closeModal(){$('#modal').close()}
async function commitData(next){await SportsinAuth.persist(next,{backup:true});render()}
function downloadJSON(snapshot=data){
 const url=URL.createObjectURL(new Blob([JSON.stringify({app:'sportsin',version:1,exportedAt:new Date().toISOString(),data:snapshot},null,2)],{type:'application/json'}));
 const a=document.createElement('a');a.href=url;a.download=`sportsin-backup-${new Date().toISOString().replace(/[:.]/g,'-')}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
$('#data-tools').onclick=()=>{
 let candidate=null;
 openModal('数据导入与导出',`<p class="form-note">JSON 完整保存学生、比赛项目及报名关系，可用于迁移和恢复。CSV 按比赛分列，PDF 提供排版清晰的可打印名单。</p><div class="backup-actions"><button type="button" id="backup-json" class="button primary">导出完整数据 JSON</button><button type="button" id="backup-csv" class="button">导出报名表 CSV</button><button type="button" id="backup-pdf" class="button">导出名单 PDF</button></div><label class="field">导入完整数据（JSON，最大5MB）<input id="backup-file" type="file" accept=".json,application/json"></label><div id="backup-preview" class="form-note">选择文件后先预览，不会立即覆盖。</div><label class="check-option"><input type="checkbox" name="replace" required><span>确认使用文件中的完整数据替换当前数据</span></label><p class="form-note">仅管理员可覆盖恢复；替换前会在服务器保留一份当前数据。</p><button type="button" id="load-legacy" class="text-button">预览并迁移本机旧数据</button><button type="button" id="legacy-backup" class="text-button">下载此浏览器旧版数据</button><button type="button" id="previous-backup" class="text-button">下载上次替换前的数据</button>`,async()=>{
  if(!candidate){$('#form-error').textContent='请先选择并校验有效的 JSON 备份。';return}
  try{await commitData(candidate);closeModal();toast('完整数据已导入，学生、项目与报名关系已恢复')}catch(error){$('#form-error').textContent=error.message}
 });
 $('#backup-json').onclick=()=>downloadJSON();$('#backup-csv').onclick=()=>$('#export').click();$('#backup-pdf').onclick=()=>$('#export-pdf').click();
 $('#previous-backup').onclick=async()=>{try{const old=await SportsinAuth.request('/api/backup/previous');if(!old.data){$('#form-error').textContent='暂无替换前备份。';return}downloadJSON(SportsinData.validateData(old.data))}catch(e){$('#form-error').textContent=e.message}};$('#legacy-backup').onclick=()=>{try{const old=localStorage.getItem('sportsin-v1');if(!old){$('#form-error').textContent='此浏览器原地址下没有旧数据，请从原地址导出 JSON 后迁移。';return}downloadJSON(SportsinData.validateData(JSON.parse(old)))}catch(e){$('#form-error').textContent='旧数据无法读取：'+e.message}};
 $('#load-legacy').onclick=()=>{try{const raw=localStorage.getItem('sportsin-v1');if(!raw)throw Error('本机当前地址没有旧数据，请在原浏览器导出 JSON 后导入');candidate=SportsinData.validateData(JSON.parse(raw));$('#backup-preview').textContent=`本机旧数据：${candidate.students.length} 名学生、${candidate.events.length} 个项目。勾选确认后迁移至服务器，原本机数据继续保留。`;$('#form-error').textContent=''}catch(error){candidate=null;$('#form-error').textContent=error.message}};
 $('#backup-file').onchange=async event=>{
  candidate=null;$('#form-error').textContent='';$('#modal-form input[name="replace"]').checked=false;const file=event.target.files[0];
  if(!file){$('#backup-preview').textContent='请选择 JSON 文件。';return}
  try{if(file.size>5*1024*1024)throw Error('文件超过5MB，请缩小后再导入');const next=SportsinData.validateData(JSON.parse(await file.text()));candidate=next;$('#backup-preview').textContent=`校验通过：${next.students.length} 名学生、${next.events.length} 个项目、${Object.values(next.registrations).reduce((n,ids)=>n+ids.length,0)} 人次报名。确认后替换当前全部数据。`}
  catch(error){$('#backup-preview').textContent='校验未通过，当前数据保持不变。';$('#form-error').textContent=error instanceof SyntaxError?'JSON 格式错误，请选择 sportsin 导出的完整备份。':error.message}
 };
};
function editEvent(id){
 const event=data.events.find(e=>e.id===id);if(!event)return;
 openModal('修改比赛项目',`<label class="field">比赛名称<input name="name" required maxlength="40" value="${esc(event.name)}"></label><label class="field">比赛类型<select name="type">${['个人','团体'].map(t=>`<option ${event.type===t?'selected':''}>${t}</option>`).join('')}</select></label><label class="field">参赛性别<select name="gender">${[['all','不限男女'],['male','仅男生'],['female','仅女生']].map(([value,label])=>`<option value="${value}" ${event.gender===value?'selected':''}>${label}</option>`).join('')}</select></label><p class="form-note">修改名称和类型将保留现有报名。如果性别限制与已报名学生冲突，请先移除相关报名。</p>`,async form=>{
  const name=form.get('name').trim(),gender=form.get('gender');
  if(!name){$('#form-error').textContent='请输入比赛名称。';return}
  if(data.events.some(e=>e.id!==id&&e.name===name)){$('#form-error').textContent='已存在同名比赛项目。';return}
  if(gender!=='all'&&members(event).some(s=>s.gender!==gender)){$('#form-error').textContent='现有报名学生与新的性别限制冲突，请先移除相关报名再修改。';return}
  Object.assign(event,{name,type:form.get('type'),gender});await save();closeModal();toast('比赛项目已更新，报名记录已保留');
 });
}
function confirmDeleteEvent(id){
 const event=data.events.find(e=>e.id===id);if(!event)return;
 openModal('删除比赛项目',`<p>删除「${esc(event.name)}」将同时移除该项目的 ${members(event).length} 人次报名，学生和其他项目将保留。</p><p class="form-note">建议先在“数据备份”中导出完整数据。</p><label class="check-option"><input type="checkbox" required><span>确认删除这个比赛项目及其报名关系</span></label>`,async()=>{data=SportsinData.deleteEvent(data,id);await save();closeModal();toast('比赛项目及相关报名已删除')});
}
document.addEventListener('click',e=>{const edit=e.target.closest('[data-edit-event]'),remove=e.target.closest('[data-delete-event]');if(edit)editEvent(edit.dataset.editEvent);else if(remove)confirmDeleteEvent(remove.dataset.deleteEvent)});
function batchEnroll(eventId){
 const event=data.events.find(e=>e.id===eventId);if(!event)return;
 const eligible=data.students.filter(s=>event.gender==='all'||event.gender===s.gender).sort(sortStudents);
 openModal(event.name+' · 批量报名',`<p class="form-note">勾选多位学生后确认报名。已报名学生保持不变；可在项目名单中点击 × 移除。</p><label class="field">搜索学生<input id="batch-search" placeholder="输入姓名筛选"></label><div class="batch-tools"><button type="button" class="text-button" data-select-batch="all">全选当前名单</button><button type="button" class="text-button" data-select-batch="none">取消当前选择</button><span id="batch-count" role="status">已选 0 人</span></div><div class="batch-students">${['male','female'].map(g=>{const group=eligible.filter(s=>s.gender===g);return group.length?`<section class="batch-group"><h3>${g==='male'?'男生':'女生'} <span>${group.length} 人</span></h3><div class="batch-grid">${group.map(s=>{const joined=regs(s).includes(event.id);return `<label class="batch-option ${s.gender} ${joined?'already-enrolled':''}" data-batch-name="${esc(s.name)}"><input type="checkbox" name="students" value="${esc(s.id)}" ${joined?'checked disabled':''}><span>${esc(s.name)}</span>${joined?'<small>已报名</small>':''}</label>`}).join('')}</div></section>`:''}).join('')||'<div class="empty">暂无符合参赛条件的学生，请先导入名单。</div>'}</div>`,async form=>{
  const selected=new Set(form.getAll('students'));let count=0;
  eligible.forEach(s=>{if(selected.has(s.id)&&!regs(s).includes(event.id)){data.registrations[s.id]=[...regs(s),event.id];count++}});
  if(!count){$('#form-error').textContent='请勾选至少一位尚未报名的学生。';return}
  await save();closeModal();toast(`已为 ${count} 位学生报名${event.name}`);
 });
 $('#modal').classList.add('batch-modal');
 const updateCount=()=>{$('#batch-count').textContent=`已选 ${document.querySelectorAll('.batch-option input:checked:not(:disabled)').length} 人`};
 $('#batch-search').oninput=e=>{const q=e.target.value.trim().toLowerCase();document.querySelectorAll('[data-batch-name]').forEach(el=>el.hidden=!el.dataset.batchName.toLowerCase().includes(q))};
 document.querySelectorAll('[data-select-batch]').forEach(button=>button.onclick=()=>{document.querySelectorAll('.batch-option:not([hidden]) input:not(:disabled)').forEach(input=>input.checked=button.dataset.selectBatch==='all');updateCount()});
 document.querySelectorAll('.batch-option input').forEach(input=>input.onchange=updateCount);
}
document.addEventListener('click',async e=>{
 try{
 const batch=e.target.closest('[data-batch-event]');if(batch){batchEnroll(batch.dataset.batchEvent);return}
 const remove=e.target.closest('[data-remove-student]');if(!remove)return;
 const student=data.students.find(s=>s.id===remove.dataset.removeStudent),event=data.events.find(e=>e.id===remove.dataset.removeEvent);
 if(!student||!event)return;
 data.registrations[student.id]=regs(student).filter(id=>id!==event.id);await save();toast(`已将${student.name}从${event.name}移除`);
 }catch(error){toast(error.message)}
});
// Keep the existing storage key and schema: layout updates never rewrite imported data.
async function enroll(studentId,eventId){
 const s=data.students.find(s=>s.id===studentId),e=data.events.find(e=>e.id===eventId);
 if(!s||!e)return;
 if(e.gender!=='all'&&e.gender!==s.gender){toast(`“${e.name}”仅限${e.gender==='male'?'男':'女'}生报名`);return}
 if(regs(s).includes(e.id)){toast(`${s.name}已报名${e.name}，无需重复添加`);return}
 data.registrations[s.id]=[...regs(s),e.id];await save();toast(`${s.name}已报名${e.name}`);
}
let drag=null,ignoreClick=false;
function clearDrag(){
 if(drag?.frame)cancelAnimationFrame(drag.frame);
 drag?.ghost?.remove();document.querySelectorAll('.drop-active,.drag-source').forEach(el=>el.classList.remove('drop-active','drag-source'));document.body.classList.remove('is-dragging');drag=null;
}
function updateDrop(){
 if(!drag?.active)return;
 drag.ghost.style.left=drag.x+14+'px';drag.ghost.style.top=drag.y+10+'px';
 const target=document.elementFromPoint(drag.x,drag.y)?.closest('[data-drop-event]');
 document.querySelectorAll('.drop-active').forEach(el=>el.classList.remove('drop-active'));
 target?.classList.add('drop-active');drag.eventId=target?.dataset.dropEvent;
}
document.addEventListener('pointerdown',e=>{
 const el=e.target.closest('[data-drag-student]');if(!el||e.button!==0)return;
 drag={id:el.dataset.dragStudent,pointer:e.pointerId,startX:e.clientX,startY:e.clientY,x:e.clientX,y:e.clientY,source:el,active:false};
 el.setPointerCapture(e.pointerId);
});
document.addEventListener('pointermove',e=>{
 if(!drag||e.pointerId!==drag.pointer)return;drag.x=e.clientX;drag.y=e.clientY;
 if(!drag.active&&Math.hypot(drag.x-drag.startX,drag.y-drag.startY)<7)return;
 if(!drag.active){
  drag.active=true;drag.source.classList.add('drag-source');document.body.classList.add('is-dragging');
  const ghost=document.createElement('div');ghost.className='drag-ghost '+data.students.find(s=>s.id===drag.id).gender;ghost.textContent=drag.source.innerText.replace(/\n/g,' ');document.body.append(ghost);drag.ghost=ghost;
  const scroll=()=>{if(!drag?.active)return;const edge=80;let delta=0;if(drag.y>window.innerHeight-edge)delta=12;else if(drag.y<edge)delta=-12;if(delta){window.scrollBy(0,delta);updateDrop()}drag.frame=requestAnimationFrame(scroll)};drag.frame=requestAnimationFrame(scroll);
 }
 e.preventDefault();updateDrop();
},{passive:false});
document.addEventListener('pointerup',e=>{
 if(!drag||drag.pointer!==e.pointerId)return;
 const {id,eventId,active}=drag;clearDrag();
 if(active){ignoreClick=true;setTimeout(()=>ignoreClick=false,0);if(eventId)enroll(id,eventId).catch(error=>toast(error.message));else toast('请将学生拖到下方的比赛项目中')}
});
document.addEventListener('pointercancel',clearDrag);
document.addEventListener('click',e=>{if(ignoreClick){e.preventDefault();e.stopImmediatePropagation()}},true);
$('#close-modal').onclick=$('#cancel').onclick=closeModal;
$('#modal-form').onsubmit=async e=>{e.preventDefault();const button=e.target.querySelector('[type=submit]');button.disabled=true;try{await submitHandler(new FormData(e.target))}catch(error){if($('#modal').open)$('#form-error').textContent=error.message;else toast(error.message)}finally{button.disabled=false}};
function editStudent(id){const s=data.students.find(s=>s.id===id);openModal(s.name+' · 选择参赛项目',`<p class="form-note">勾选即可报名，取消勾选可撤销报名。${s.gender==='male'?'男生':'女生'}可选项目如下：</p>${data.events.filter(e=>e.gender==='all'||e.gender===s.gender).map(e=>`<label class="check-option"><input type="checkbox" name="events" value="${e.id}" ${regs(s).includes(e.id)?'checked':''}><span>${esc(e.name)}</span><span>${e.type}赛 · ${members(e).length} 人</span></label>`).join('')||'<p>暂无符合条件的项目，请先新建项目。</p>'}`,async form=>{data.registrations[id]=form.getAll('events');await save();closeModal();toast(s.name+'的报名已更新')})}
$('#import').onclick=()=>openModal('导入学生名单',`<p class="form-note">男生、女生分别填写；支持换行、逗号、顿号或空格分隔。同一性别下的重复姓名自动跳过。</p><label class="field">男生名单<textarea name="male" placeholder="例如：陈宇航、林子轩、张浩然" style="background:var(--male)"></textarea></label><label class="field">女生名单<textarea name="female" placeholder="例如：林予安、陈思雨、李沐晴" style="background:var(--female)"></textarea></label><label class="field">或导入 TXT / CSV 名单文件（姓名,性别）<input id="file-import" type="file" accept=".txt,.csv"></label><p class="form-note">文件示例：张三,男（每行一位；可含“姓名,性别”表头）</p>`,async form=>{const entries=['male','female'].flatMap(gender=>String(form.get(gender)||'').split(/[\s,，、;；]+/).filter(Boolean).map(name=>({name,gender})));if(!entries.length){$('#form-error').textContent='请至少填写一位学生姓名。';return}if(entries.some(s=>s.name.length>30)){$('#form-error').textContent='姓名请控制在30个字符以内。';return}let count=0;entries.forEach(s=>{if(!data.students.some(x=>x.name===s.name&&x.gender===s.gender)){data.students.push({...s,id:newId()});count++}});await save();closeModal();toast(`已导入 ${count} 位学生，跳过 ${entries.length-count} 个重复姓名`)});
document.addEventListener('change',async e=>{if(e.target.id!=='file-import')return;const file=e.target.files[0];if(!file)return;const lines=(await file.text()).replace(/^\uFEFF/,'').split(/\r?\n/).filter(x=>x.trim());const grouped={male:[],female:[]};let invalid=0;lines.forEach((line,i)=>{if(i===0&&/姓名/.test(line)&&/性别/.test(line))return;const [name,gender]=line.split(/[,，\t]/).map(s=>s.trim().replace(/^"|"$/g,''));if(name&&['男','男生','male','女','女生','female'].includes(gender)){grouped[['男','男生','male'].includes(gender)?'male':'female'].push(name)}else invalid++});for(const gender of ['male','female']){const el=$(`textarea[name="${gender}"]`);el.value=[el.value,...grouped[gender]].filter(Boolean).join('\n')}$('#form-error').textContent=invalid?`${invalid} 行格式无法识别，已跳过；请核对名单后保存。`:''});
$('#new-event').onclick=()=>openModal('新建比赛项目',`<label class="field">比赛名称<input name="name" required maxlength="40" placeholder="例如：100米、男子4×300m、趣味投篮"></label><label class="field">比赛类型<select name="type"><option>个人</option><option>团体</option></select></label><label class="field">参赛性别<select name="gender"><option value="all">不限男女</option><option value="male">仅男生</option><option value="female">仅女生</option></select></label><p class="form-note">团体项目按学生统计参赛人数，可供多人报名。</p>`,async form=>{const name=form.get('name').trim();if(!name){$('#form-error').textContent='请输入比赛名称。';return}if(data.events.some(e=>e.name===name)){$('#form-error').textContent='已存在同名项目。';return}data.events.push({id:newId(),name,type:form.get('type'),gender:form.get('gender')});await save();closeModal();toast('新比赛项目已创建')});
document.querySelectorAll('[data-filter]').forEach(el=>el.onclick=()=>{filter=el.dataset.filter;document.querySelectorAll('[data-filter]').forEach(x=>x.classList.toggle('selected',x===el));render()});
document.querySelectorAll('[data-type]').forEach(el=>el.onclick=()=>{type=el.dataset.type;document.querySelectorAll('[data-type]').forEach(x=>x.classList.toggle('selected',x===el));render()});
document.querySelectorAll('[data-view]').forEach(el=>el.onclick=()=>{view=el.dataset.view;document.querySelectorAll('[data-view]').forEach(x=>x.classList.toggle('active',x===el));$('.breadcrumb').innerHTML='工作空间 <span>/</span> '+({all:'报名工作台',students:'学生名单',events:'比赛项目'}[view]);render()});
$('#student-sort').onchange=e=>{studentSort=e.target.value;render()};
$('#search').oninput=e=>{query=e.target.value.trim().toLowerCase();render()};
$('#export').onclick=()=>{const url=URL.createObjectURL(new Blob([SportsinData.eventExportCSV(data)],{type:'text/csv;charset=utf-8;'}));const a=document.createElement('a');a.href=url;a.download='sportsin-运动会报名表.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);toast('报名表已导出，每个比赛单独一列')};render();


$('#account-name').onclick=()=>{const admin=SportsinAuth.user?.role==='admin';openModal('账号设置',`<p>当前账号：${esc(SportsinAuth.user?.username||'')}</p><div class="backup-actions"><button type="button" id="change-password" class="button">修改密码</button>${admin?'<button type="button" id="new-user" class="button">创建协作账号</button><button type="button" id="school-admin" class="button">班级管理（开发中）</button>':''}</div><p class="form-note">所有协作账号共享同一运动会数据。</p>`,()=>closeModal());$('#change-password').onclick=()=>{closeModal();SportsinAuth.changePassword()};if(admin)$('#school-admin').onclick=()=>showClasses().catch(error=>toast(error.message));if(admin)$('#new-user').onclick=()=>{openModal('创建协作账号',`<label class="field">用户名<input name="username" required pattern="[A-Za-z0-9_-]{3,40}" placeholder="3至40位字母、数字、下划线"></label><label class="field">临时密码<input name="password" type="password" minlength="8" maxlength="128" autocomplete="new-password" required></label><label class="field">权限<select name="role"><option value="editor">协作编辑</option><option value="admin">管理员</option></select></label><p class="form-note">新账号首次登录也必须修改密码。</p>`,async form=>{await SportsinAuth.request('/api/users',{method:'POST',body:JSON.stringify(Object.fromEntries(form))});closeModal();toast('协作账号已创建')})}};
SportsinAuth.init({onSnapshot(next,external){data=next;if(external&&$('#modal').open){closeModal();toast('其他设备已更新数据，请重新打开操作窗口')}render()},onMessage:toast,onLock(){closeModal();data={students:[],events:[],registrations:{}};render()}});

$('#export-pdf').onclick=async()=>{const button=$('#export-pdf');if(button.disabled)return;button.disabled=true;button.textContent='正在生成 PDF…';try{const response=await fetch('/api/export.pdf',{credentials:'same-origin'});if(!response.ok){const error=await response.json();throw Error(error.error||'PDF生成失败')}const url=URL.createObjectURL(await response.blob());const a=document.createElement('a');a.href=url;a.download='sportsin-运动会参赛名单.pdf';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);toast('PDF 已导出，包含服务器最新比赛名单')}catch(error){toast(error.message)}finally{button.disabled=false;button.textContent='↓ 导出 PDF'}};

async function showClasses(){
 const result=await SportsinAuth.request('/api/school/classes');
 openModal('班级与班主任账号',`<p class="form-note">第一阶段：预置班级、学生与账号。班主任报名入口将在后续阶段开放，当前班级账号不能访问原共享数据。</p><button type="button" id="create-class" class="button primary">＋ 创建班级</button><div class="school-list">${result.classes.map(c=>`<section class="school-class"><h3>${esc(c.name)} <small>账号 ${esc(c.code)}</small></h3><p>${esc(c.cohort)}级 · 班主任 ${esc(c.teacher)} · ${c.student_count} 名学生 · ${c.must_change?'待改密':'已改密'}</p><button type="button" class="text-button" data-school-import="${c.id}">导入／查看学生</button> <button type="button" class="text-button" data-school-reset="${c.id}">重置密码</button></section>`).join('')||'<p class="form-note">尚未创建班级。</p>'}</div>`,()=>closeModal());
 $('#modal').classList.add('batch-modal');
 $('#create-class').onclick=()=>openModal('创建班级',`<label class="field">入学年份<input name="cohort" required placeholder="2024"></label><label class="field">班级名称<input name="name" required placeholder="2024级15班"></label><label class="field">班级账号<input name="code" required pattern="[0-9]{4,8}" placeholder="2415"></label><label class="field">班主任<input name="teacher" required></label><p class="form-note">自动生成班主任账号，初始密码与账号相同，首次登录必须修改。</p>`,async form=>{await SportsinAuth.request('/api/school/classes',{method:'POST',body:JSON.stringify(Object.fromEntries(form))});await showClasses();toast('班级与班主任账号已创建')});
 document.querySelectorAll('[data-school-import]').forEach(button=>button.onclick=async()=>{
  try{const c=result.classes.find(c=>c.id===button.dataset.schoolImport),roster=await SportsinAuth.request(`/api/school/classes/${c.id}/students`);
  openModal(c.name+' · 学生名单',`<p class="form-note">每行：学号,姓名,性别。支持从表格复制三列（制表符分隔）。相同学号更新姓名与性别，未列出的学生保留；跨班级学号冲突会整批拒绝。</p><label class="field">学生名单<textarea name="roster" style="min-height:240px" placeholder="20241501,张三,男">${roster.students.map(s=>esc([s.studentNumber,s.name,s.gender==='male'?'男':'女'].join('\t'))).join('\n')}</textarea></label>`,async form=>{
   const rows=form.get('roster').split(/\r?\n/).filter(line=>line.trim());const students=rows.map(line=>{const parts=line.split(/[,，\t]/).map(v=>v.trim());if(parts.length!==3)throw Error('每行需要学号、姓名、性别三列');const [studentNumber,name,g]=parts;const gender=['男','男生','male'].includes(g)?'male':['女','女生','female'].includes(g)?'female':null;if(!gender)throw Error('性别请填写男或女');return {studentNumber,name,gender}});
   const response=await SportsinAuth.request(`/api/school/classes/${c.id}/students`,{method:'POST',body:JSON.stringify({students})});await showClasses();toast(`新增 ${response.added} 人，更新 ${response.updated} 人`);
  });}catch(error){toast(error.message)}
 });
 document.querySelectorAll('[data-school-reset]').forEach(button=>button.onclick=()=>{const c=result.classes.find(c=>c.id===button.dataset.schoolReset);openModal('重置班主任密码',`<p>将 ${esc(c.name)} 的账号 ${esc(c.code)} 密码重置为 ${esc(c.code)}。该账号所有旧会话将失效，再次登录必须修改密码。</p><label class="check-option"><input type="checkbox" required><span>确认重置该班主任账号</span></label>`,async()=>{await SportsinAuth.request(`/api/school/classes/${c.id}/reset-password`,{method:'POST',body:'{}'});await showClasses();toast('密码已重置，旧会话已注销')})});
}
