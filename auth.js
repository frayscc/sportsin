window.SportsinAuth=(()=>{
 let user=null,csrf='',revision=0,source=null,busy=false,connected=false,committed=null,callbacks={},refreshing=null,needsRefresh=false;
 const q=s=>document.querySelector(s);
 const api={};
 async function request(url,options={}){
  const response=await fetch(url,{...options,credentials:'same-origin',headers:{'Content-Type':'application/json','X-CSRF-Token':csrf,...options.headers}});
  let result;try{result=await response.json()}catch{throw Error('服务器响应异常，请检查连接')}
  if(!response.ok){const error=Object.assign(Error(result.error||'请求失败'),{status:response.status,code:result.code});if(response.status===401&&url!=='/api/login')showLogin('会话已过期，请重新登录');throw error}return result;
 }
 function status(text){q('#sync-status').textContent=text}
 function stop(){source?.close();source=null;connected=false}
 function apply(snapshot,external=false){const changed=snapshot.revision!==revision;revision=snapshot.revision;committed=structuredClone(snapshot.data);callbacks.onSnapshot?.(structuredClone(committed),external&&changed)}
 async function refresh(){
  if(busy){needsRefresh=true;return}if(refreshing)return refreshing;
  refreshing=(async()=>{try{const snapshot=await request('/api/state');if(busy){needsRefresh=true;return}if(snapshot.revision>=revision)apply(snapshot,true);connected=true;status('实时同步已连接')}catch(e){connected=false;status('连接中断 · 暂停编辑');if(e.status!==401)callbacks.onMessage?.(e.message)}finally{refreshing=null}})();return refreshing;
 }
 function watch(){stop();source=new EventSource('/api/events');source.onopen=()=>{connected=true;status('实时同步已连接');refresh()};source.addEventListener('revision',event=>{if(Number(event.data)>revision)refresh()});source.onerror=()=>{connected=false;status('正在重连 · 暂停编辑');request('/api/session').catch(()=>{})};}
 async function enter(){
  q('#auth-error').textContent='';try{const snapshot=await request('/api/state');apply(snapshot);q('body').classList.remove('auth-locked');q('#auth-screen').hidden=true;q('#account-name').textContent=user.username;watch()}catch(e){q('#auth-error').textContent=e.message}
 }
 function shell(title,description,form){q('body').classList.add('auth-locked');q('#auth-screen').hidden=false;q('#auth-screen').innerHTML=`<div class="auth-card"><a class="brand" href="#"><span class="logo">s</span>sportsin<span class="brand-dot">.</span></a><h1>${title}</h1><p class="form-note">${description}</p>${form}<p id="auth-error" role="alert"></p></div>`}
 function showLogin(message=''){
  stop();user=null;csrf='';committed=null;callbacks.onLock?.();
  shell('登录运动会工作台','登录后，学生、项目和报名数据将保存在服务器，多端共享。',`<form id="login-form"><label class="field">用户名<input name="username" autocomplete="username" required maxlength="50" placeholder="首次使用：admin"></label><label class="field">密码<input name="password" type="password" autocomplete="current-password" required maxlength="128" placeholder="初始密码：admin"></label><button class="button primary auth-submit" type="submit">登录</button></form><p class="form-note">初始账号 admin / admin，首次登录必须修改密码。</p>`);
  q('#auth-error').textContent=message;
  q('#login-form').onsubmit=async event=>{event.preventDefault();const form=new FormData(event.target),button=event.target.querySelector('button');button.disabled=true;q('#auth-error').textContent='';try{const result=await request('/api/login',{method:'POST',body:JSON.stringify(Object.fromEntries(form))});user=result.user;csrf=result.csrf;if(user.mustChangePassword)showPassword();else await enter()}catch(e){q('#auth-error').textContent=e.message}finally{button.disabled=false}};
 }
 function showPassword(){
  stop();shell(user.mustChangePassword?'首次登录，请修改密码':'修改登录密码','新密码至少8位。修改成功后所有设备需重新登录，报名数据不受影响。',`<form id="password-form"><label class="field">当前密码<input name="currentPassword" type="password" autocomplete="current-password" required maxlength="128"></label><label class="field">新密码<input name="newPassword" type="password" autocomplete="new-password" required minlength="8" maxlength="128"></label><label class="field">再次输入新密码<input name="confirmPassword" type="password" autocomplete="new-password" required minlength="8" maxlength="128"></label><button class="button primary auth-submit" type="submit">修改密码并重新登录</button>${user.mustChangePassword?'<button type="button" id="password-logout" class="button auth-submit">返回登录</button>':'<button type="button" id="password-back" class="button auth-submit">返回工作台</button>'}</form>`);
  if(q('#password-back'))q('#password-back').onclick=()=>enter();
  if(q('#password-logout'))q('#password-logout').onclick=async()=>{try{await request('/api/logout',{method:'POST',body:'{}'});showLogin()}catch(e){q('#auth-error').textContent=e.message}};
  q('#password-form').onsubmit=async event=>{event.preventDefault();const form=Object.fromEntries(new FormData(event.target));if(form.newPassword!==form.confirmPassword){q('#auth-error').textContent='两次输入的新密码不一致';return}const button=event.target.querySelector('button');button.disabled=true;try{await request('/api/password',{method:'POST',body:JSON.stringify(form)});showLogin('密码已修改，请使用新密码登录')}catch(e){q('#auth-error').textContent=e.message}finally{button.disabled=false}};
 }
 async function persist(next,{backup=false}={}){
  if(busy)throw Error('上一项操作正在保存，请稍候');if(!connected){if(committed)callbacks.onSnapshot?.(structuredClone(committed),false);throw Error('实时连接中断，暂时无法编辑，请等待重连')}
  busy=true;document.body.classList.add('is-saving');q('main').inert=true;status('正在保存到服务器…');
  try{const result=await request('/api/state',{method:'PUT',body:JSON.stringify({revision,data:next,backup})});apply(result);status('已保存到服务器');return result.data}
  catch(e){if(e.status===409){busy=false;await refresh()}else if(committed)callbacks.onSnapshot?.(structuredClone(committed),false);if(!e.status)status('保存失败 · 请检查网络');throw e}
  finally{busy=false;q('main').inert=false;document.body.classList.remove('is-saving');if(needsRefresh){needsRefresh=false;refresh()}}
 }
 async function init(handlers){callbacks=handlers;q('#logout').onclick=async()=>{try{await request('/api/logout',{method:'POST',body:'{}'});showLogin('已退出登录')}catch(e){callbacks.onMessage?.(e.message)}};
  try{const result=await request('/api/session');user=result.user;csrf=result.csrf;if(user.mustChangePassword)showPassword();else await enter()}catch(e){showLogin(e.status===401?'':e.message)}
  document.addEventListener('visibilitychange',()=>{if(!document.hidden&&user&&!user.mustChangePassword)refresh()});window.addEventListener('online',()=>{if(user&&!user.mustChangePassword)refresh()});
 }
 Object.assign(api,{init,persist,request,changePassword:showPassword,get user(){return user}});
 Object.defineProperty(api,'user',{get:()=>user});return api;
})();
