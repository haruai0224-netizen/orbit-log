
{
const $=s=>document.querySelector(s);
const KEY='orbitlog.items.v1';
const pad=n=>String(n).padStart(2,'0');
const ymd=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
const addDays=(n)=>{const d=new Date();d.setDate(d.getDate()+n);return ymd(d)};
const parseYmd=s=>{const [y,m,d]=s.split('-').map(Number);return new Date(y,m-1,d)};
const WD='日月火水木金土';
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,8);
let items=[];
let storageReady=true,storageSaved=true,unreadableRaw=null;
try{
 unreadableRaw=localStorage.getItem(KEY);
 const loaded=JSON.parse(unreadableRaw||'[]');
 if(!Array.isArray(loaded)||loaded.some(x=>!x||typeof x.id!=='string'||typeof x.text!=='string'))throw new Error('Invalid records');
 items=loaded;
}catch(e){items=[];storageReady=false;storageSaved=false}
let col=null,chains={};
let st={kind:'memo',u:false,i:false,due:'',tab:'todo',filter:'all',tag:'',q:'',open:'',editing:'',editingText:null,editNeedsFocus:false};
try{const t=localStorage.getItem('orbitlog.tab');if(['todo','map','memo'].includes(t))st.tab=t}catch(e){}

function storageStatus(){const s=$('#sync');s.classList.toggle('error',!storageSaved);s.textContent=storageSaved?'この端末に保存':storageReady?'保存できません・バックアップを':'保存データを読み込めません'}
function saveLocal(){try{if(!storageReady)throw new Error('Unreadable stored data');localStorage.setItem(KEY,JSON.stringify(items));storageSaved=true;storageStatus();return true}catch(e){storageSaved=false;storageStatus();return false}}
function plain(it){const {synced,...o}=it;return o}
function remote(it){if(!col)return;const id=it.id;chains[id]=(chains[id]||Promise.resolve()).then(()=>col.doc(id).set(plain(it))).then(()=>{it.synced=true;saveLocal()}).catch(()=>{})}
function remoteDel(id){if(!col)return;chains[id]=(chains[id]||Promise.resolve()).then(()=>col.doc(id).delete()).catch(()=>{})}
function upsert(it){it.updatedAt=Date.now();const k=items.findIndex(x=>x.id===it.id);if(k<0)items.push(it);else items[k]=it;const saved=saveLocal();remote(it);render();return saved}
const get=id=>items.find(x=>x.id===id);
function patch(id,o){const it=get(id);if(!it)return;upsert({...it,...o})}

// ---- quick syntax
function parse(raw,base=Date.now()){
 let t=raw.trim(),kind=null,u=false,i=false,due='';
 for(let n=0;n<6;n++){
  let m;
  if(m=t.match(/^(!!|！！|‼)\s*/)){u=i=true;t=t.slice(m[0].length);continue}
  if(m=t.match(/^[!！]\s*/)){u=true;t=t.slice(m[0].length);continue}
  if(m=t.match(/^[*＊★]\s*/)){i=true;t=t.slice(m[0].length);continue}
  if(m=t.match(/^(-\s+|-(?=\S)|□\s*|\[\s?\]\s*|todo[:：]\s*)/i)){kind='todo';t=t.slice(m[0].length);continue}
  break;
 }
 const dm=t.match(/[@＠](今日|明日|明後日|来週|(\d{1,2})[\/／月](\d{1,2})日?)/);
 if(dm){
  const relative=n=>{const d=new Date(base);d.setDate(d.getDate()+n);return ymd(d)};
  if(dm[1]==='今日')due=relative(0);else if(dm[1]==='明日')due=relative(1);else if(dm[1]==='明後日')due=relative(2);else if(dm[1]==='来週')due=relative(7);
  else{const now=new Date(base);let d=new Date(now.getFullYear(),+dm[2]-1,+dm[3]);if(d<new Date(now.getFullYear(),now.getMonth(),now.getDate()-30))d.setFullYear(d.getFullYear()+1);due=ymd(d)}
  t=(t.slice(0,dm.index)+t.slice(dm.index+dm[0].length)).replace(/[ 　]{2,}/g,' ').trim();
 }
 return {t,kind,u,i,due};
}
const tagsOf=s=>(s.match(/#[^\s#、。,.!?！？]+/g)||[]).map(x=>x.slice(1));
function rich(s){return s.split(/(#[^\s#、。,.!?！？]+)/).map((p,k)=>k%2?`<span class="tag" data-tag="${esc(p.slice(1))}">${esc(p)}</span>`:esc(p)).join('')}
function dueLabel(d){if(!d)return '';const t=ymd(new Date());if(d===t)return '今日';if(d===addDays(1))return '明日';const x=parseYmd(d);const l=(x.getMonth()+1)+'/'+x.getDate()+'('+WD[x.getDay()]+')';return d<t?'期限切れ '+l:l}
function pills(it){let h='';
 h+=it.kind==='todo'?'<span class="pill k-todo">ToDo</span>':'<span class="pill">メモ</span>';
 if(it.u)h+='<span class="pill urg">緊急</span>';if(it.i)h+='<span class="pill imp">重要</span>';
 if(it.due&&it.kind==='todo'){const late=!it.done&&it.due<ymd(new Date());h+=`<span class="pill ${late?'late':''}">${esc(dueLabel(it.due))}</span>`}
 return h}
const CHK='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12 5 5 9-10"/></svg>';
const chk=it=>`<button class="chk ${it.done?'on':''}" data-act="done" data-id="${esc(it.id)}" aria-label="${it.done?'未完了に戻す':'完了にする'}" aria-pressed="${!!it.done}">${CHK}</button>`;
const match=it=>{if(st.q&&!it.text.toLowerCase().includes(st.q.toLowerCase()))return false;return true};

// ---- feed
function renderFeed(){
 const f=$('#feed');
 const list=items.filter(match).sort((a,b)=>a.createdAt-b.createdAt).slice(-400);
 if(!items.length){f.innerHTML=`<div class="empty"><div class="empty-icon" aria-hidden="true"><svg viewBox="0 0 64 64" fill="none"><circle cx="32" cy="32" r="14" stroke="currentColor" stroke-width="1.5"/><ellipse cx="32" cy="32" rx="28" ry="9" stroke="currentColor" stroke-width="1.5" transform="rotate(-25 32 32)"/><circle cx="52" cy="17" r="3" fill="currentColor"/></svg></div><h3>ひとことから、はじめよう。</h3><p>メモも、やることも。<br>下の入力欄から残せます。</p><div class="example-chips" aria-label="入力の例"><button type="button" class="example-chip" data-fill="今日の気づき #日記">今日の気づき</button><button type="button" class="example-chip" data-fill="- 明日の準備をする @明日">明日のやること</button></div></div>`;return}
 if(!list.length){f.innerHTML='<div class="empty"><h3>見つかりませんでした</h3><p>検索語を変えてみてください。</p></div>';return}
 let h='',last='';
 for(const it of list){
  const d=new Date(it.createdAt),dk=ymd(d);
  if(dk!==last){last=dk;const td=ymd(new Date());h+=`<div class="day"><span>${dk===td?'今日':dk===addDays(-1)?'昨日':(d.getMonth()+1)+'月'+d.getDate()+'日('+WD[d.getDay()]+')'}</span></div>`}
  const cls=['bub',it.kind==='todo'?'todo':'',it.u?'u':'',it.i?'i':'',it.done?'done':'',st.open===it.id?'open':''].join(' ');
  const body=st.editing===it.id?`<textarea class="edit" data-edit="${esc(it.id)}">${esc(st.editingText??it.text)}</textarea>`:`<div class="txt">${rich(it.text)}</div>`;
  h+=`<div class="msg"><time>${pad(d.getHours())}:${pad(d.getMinutes())}</time><div class="${cls}" id="b-${esc(it.id)}" data-id="${esc(it.id)}">
   <div class="row">${it.kind==='todo'?chk(it):''}${body}<button type="button" class="msg-menu" data-act="open" data-id="${esc(it.id)}" aria-label="この記録の操作" aria-expanded="${st.open===it.id}" aria-controls="acts-${esc(it.id)}"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="19" cy="12" r="1.7"/></svg></button></div>
   <div class="meta">${pills(it)}</div>
   <div class="acts" id="acts-${esc(it.id)}">
    <button data-act="kind" data-id="${esc(it.id)}">${it.kind==='todo'?'メモにする':'ToDoにする'}</button>
    <button data-act="u" data-id="${esc(it.id)}" class="${it.u?'on-u':''}">${it.u?'緊急を外す':'緊急'}</button>
    <button data-act="i" data-id="${esc(it.id)}" class="${it.i?'on-i':''}">${it.i?'重要を外す':'重要'}</button>
    <button data-act="due" data-id="${esc(it.id)}">期日</button>
    <button data-act="edit" data-id="${esc(it.id)}">${st.editing===it.id?'保存':'編集'}</button>
    <button data-act="del" data-id="${esc(it.id)}">削除</button>
   </div></div></div>`;
 }
 f.innerHTML=h;
}
// ---- board
const TABS=[['stream','ログ','<path d="M4 6h16M4 12h10M4 18h13"/>'],['todo','ToDo','<path d="m4 12 4 4 8-9"/><path d="M14 17h6"/>'],['map','優先度','<path d="M5 19V5h14M5 12h14M12 5v14"/>'],['memo','メモ','<path d="M6 3h9l3 3v15H6z"/><path d="M9 10h6M9 14h6"/>']];
function renderTabs(){
 const n={todo:items.filter(x=>x.kind==='todo'&&!x.done).length,memo:items.filter(x=>x.kind==='memo').length,map:items.filter(x=>x.kind==='todo'&&!x.done&&x.u&&x.i).length};
 $('#tabs').innerHTML=TABS.slice(1).map(([k,l])=>`<button role="tab" data-tab="${k}" aria-selected="${st.tab===k}">${l}<span class="n">${n[k]}</span></button>`).join('');
 const v=document.body.dataset.view;
 $('#nav').innerHTML=TABS.map(([k,l,p])=>`<button role="tab" data-tab="${k}" aria-selected="${k==='stream'?v==='stream':v==='board'&&st.tab===k}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${p}</svg>${l}</button>`).join('');
}
const score=x=>(x.u&&x.i?0:x.i?1:x.u?2:3);
function row(it){return `<div class="item ${it.u?'u':''} ${it.i?'i':''} ${it.done?'done':''}">${chk(it)}<button type="button" class="body" data-act="goto" data-id="${esc(it.id)}"><span class="txt">${rich(it.text)}</span><span class="meta">${it.u?'<span class="pill urg">緊急</span>':''}${it.i?'<span class="pill imp">重要</span>':''}${it.due?`<span class="pill ${!it.done&&it.due<ymd(new Date())?'late':''}">${esc(dueLabel(it.due))}</span>`:''}</span></button><div class="ract"><button data-act="due" data-id="${esc(it.id)}" aria-label="期日を変更">期日</button></div></div>`}
function renderTodo(){
 const t=ymd(new Date()),tm=addDays(1);
 let todos=items.filter(x=>x.kind==='todo'&&match(x));
 if(st.filter==='u')todos=todos.filter(x=>x.u);if(st.filter==='i')todos=todos.filter(x=>x.i);
 const open=todos.filter(x=>!x.done).sort((a,b)=>score(a)-score(b)||(a.due||'9').localeCompare(b.due||'9')||a.createdAt-b.createdAt);
 const G=[['late','期限切れ',x=>x.due&&x.due<t],['today','今日',x=>x.due===t],['tm','明日',x=>x.due===tm],['later','明後日以降',x=>x.due>tm],['none','期日なし',x=>!x.due]];
 let h=`<div class="filters">${[['all','すべて'],['u','緊急だけ'],['i','重要だけ']].map(([k,l])=>`<button data-filter="${k}" aria-pressed="${st.filter===k}">${l}</button>`).join('')}</div>`;
 if(!open.length)h+=`<div class="board-empty"><h3>${st.q?'該当するToDoはありません':st.filter==='all'?'いまのToDoは、すっきり。':'この条件のToDoはありません'}</h3><p>${st.q?'検索語を変えてみてください。':'下の入力欄から、次のやることを追加できます。'}</p></div>`;
 for(const [k,l,fn] of G){const g=open.filter(fn);if(!g.length)continue;h+=`<div class="grp ${k}"><h3><b>${l}</b>${g.length}件</h3>${g.map(row).join('')}</div>`}
 const fin=todos.filter(x=>x.done).sort((a,b)=>(b.doneAt||0)-(a.doneAt||0));
 if(fin.length)h+=`<details class="fin"><summary>完了したToDo ${fin.length}件</summary>${fin.slice(0,50).map(row).join('')}</details>`;
 return h;
}
function renderMap(){
 const open=items.filter(x=>x.kind==='todo'&&!x.done&&match(x));
 const star=c=>`<svg viewBox="0 0 24 24" fill="${c}"><path d="M12 2l2.6 6.4 6.9.5-5.3 4.4 1.7 6.7L12 16.3 6.1 20l1.7-6.7L2.5 8.9l6.9-.5z"/></svg>`;
 const Q=[['q1','今すぐやる','緊急・重要',x=>x.u&&x.i,'var(--gold)'],['q2','計画してやる','重要・急がない',x=>!x.u&&x.i,'var(--teal)'],['q3','さっと片付ける','緊急・重要度は低め',x=>x.u&&!x.i,'var(--red)'],['q4','あとで考える','急がず、重要度も低め',x=>!x.u&&!x.i,'var(--dim)']];
 return `<div class="matrix">${Q.map(([c,l,s,fn,col])=>{const g=open.filter(fn).sort((a,b)=>(a.due||'9').localeCompare(b.due||'9'));return `<div class="quad ${c}"><h3>${star(col)}${l}<span class="n">${g.length}</span></h3><p>${s}</p>${g.length?g.map(it=>`<div class="qi">${chk(it)}<button type="button" class="goto" data-act="goto" data-id="${esc(it.id)}">${esc(it.text)}</button>${it.due?`<small>${esc(dueLabel(it.due))}</small>`:''}</div>`).join(''):'<div class="none">ToDoはありません</div>'}</div>`}).join('')}</div>`;
}
function renderMemo(){
 const all=items.filter(x=>x.kind==='memo');
 const cnt={};all.forEach(x=>tagsOf(x.text).forEach(t=>cnt[t]=(cnt[t]||0)+1));
 const tags=Object.entries(cnt).sort((a,b)=>b[1]-a[1]).slice(0,30);
 let list=all.filter(match);if(st.tag)list=list.filter(x=>tagsOf(x.text).includes(st.tag));
 list.sort((a,b)=>b.createdAt-a.createdAt);
 let h=tags.length?`<div class="tags">${tags.map(([t,n])=>`<button data-tagf="${esc(t)}" aria-pressed="${st.tag===t}">#${esc(t)} ${n}</button>`).join('')}</div>`:'<p style="color:var(--dim);font-size:13.5px;margin:14px 0">メモに #タグ をつけると、ここでタグ別に絞り込めます。</p>';
 if(!list.length)h+=`<div class="board-empty"><h3>${st.q||st.tag?'該当するメモはありません':'覚えておきたいことを、ここに。'}</h3><p>${st.q||st.tag?'検索語やタグを変えてみてください。':'下の入力欄から、気軽に書き残せます。'}</p></div>`;
 h+=list.map(it=>{const d=new Date(it.createdAt);return `<div class="memo"><div class="when">${d.getMonth()+1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}${it.i?'<span class="pill imp">重要</span>':''}<div class="ract"><button data-act="kind" data-id="${esc(it.id)}">ToDoにする</button></div></div><button type="button" class="txt" data-act="goto" data-id="${esc(it.id)}">${rich(it.text)}</button></div>`}).join('');
 return h;
}
function renderOrbit(){
 const t=ymd(new Date());
 const tot=items.filter(x=>x.kind==='todo'&&((!x.done&&x.due&&x.due<=t)||(x.done&&x.doneAt&&ymd(new Date(x.doneAt))===t)));
 const dn=tot.filter(x=>x.done).length,p=tot.length?dn/tot.length:0;
 $('#arc').setAttribute('stroke-dasharray',(p*150.8).toFixed(1)+' 151');
 const a=p*2*Math.PI-Math.PI/2;$('#moon').setAttribute('cx',(30+24*Math.cos(a)).toFixed(1));$('#moon').setAttribute('cy',(30+24*Math.sin(a)).toFixed(1));
 $('#pct').textContent=dn+'/'+tot.length;
}
function render(){
 const previousEditor=document.querySelector('[data-edit]');
 const editorWasFocused=!!previousEditor&&document.activeElement===previousEditor;
 const selection=editorWasFocused?[previousEditor.selectionStart,previousEditor.selectionEnd]:null;
 if(previousEditor&&previousEditor.dataset.edit===st.editing)st.editingText=previousEditor.value;
 const keepBottom=(()=>{const f=$('#feed');return f.scrollHeight-f.scrollTop-f.clientHeight<80})();
 renderFeed();renderTabs();renderOrbit();
 $('#board').innerHTML=st.tab==='map'?renderMap():st.tab==='memo'?renderMemo():renderTodo();
 const captions={todo:['ToDo','ひとつずつ、進めよう。'],map:['優先度','いま、大切なことから。'],memo:['メモ','気づきも、アイデアも。']};
 if($('#viewTitle'))$('#viewTitle').textContent=captions[st.tab][0];
 if($('#viewSub'))$('#viewSub').textContent=captions[st.tab][1];
 if($('#todayLabel')){const d=new Date();$('#todayLabel').textContent=(d.getMonth()+1)+'月'+d.getDate()+'日 '+WD[d.getDay()]+'曜日'}
 if(keepBottom){const f=$('#feed');f.style.scrollBehavior='auto';f.scrollTop=f.scrollHeight;f.style.scrollBehavior=''}
 const ed=document.querySelector('[data-edit]');
 if(ed&&(st.editNeedsFocus||editorWasFocused)){ed.focus({preventScroll:true});ed.setSelectionRange(selection?.[0]??ed.value.length,selection?.[1]??ed.value.length)}
 if(ed)st.editNeedsFocus=false;
}
// ---- composer
const inp=$('#in');
function syncComposer(){
 document.querySelectorAll('[data-kind]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.kind===st.kind));
 $('#cu').setAttribute('aria-pressed',st.u);$('#ci').setAttribute('aria-pressed',st.i);
 $('#cd').setAttribute('aria-pressed',!!st.due);$('#cd').textContent=st.due?'期日 '+dueLabel(st.due):'期日なし';
 inp.placeholder=st.kind==='todo'?'次にやることを、ひとつ。':'思いついたことを、ここに。';
 $('#cmp .send').disabled=!inp.value.trim();
}
function send(){
 const raw=inp.value;if(!raw.trim())return;
 const p=parse(raw);if(!p.t)return;
 const kind=p.kind||(p.due||st.due?'todo':st.kind);
 const it={id:uid(),text:p.t,kind,u:st.u||p.u,i:st.i||p.i,due:p.due||st.due||'',done:false,doneAt:0,createdAt:Date.now()};
 const f=$('#feed');f.scrollTop=f.scrollHeight;
 if(!upsert(it)){items=items.filter(x=>x.id!==it.id);render();toast('保存できませんでした。入力は残っています。',null);return}
 inp.value='';autosize();st.u=false;st.i=false;st.due='';syncComposer();
 try{localStorage.removeItem('orbitlog.draft')}catch(e){}
 toast(kind==='todo'?'ToDoを追加しました':'メモを残しました',null);
}
function autosize(){inp.style.height='auto';inp.style.height=Math.min(inp.scrollHeight+2,180)+'px';inp.style.overflowY=inp.scrollHeight>180?'auto':'hidden'}
const mobileInput=()=>matchMedia('(pointer:coarse)').matches||innerWidth<900;
inp.addEventListener('input',()=>{autosize();syncComposer();try{localStorage.setItem('orbitlog.draft',inp.value)}catch(e){}});
inp.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&e.keyCode!==229&&(!mobileInput()||e.ctrlKey||e.metaKey)){e.preventDefault();send()}});
$('#cmp').addEventListener('submit',e=>{e.preventDefault();send();inp.focus()});
document.querySelectorAll('[data-kind]').forEach(b=>b.onclick=()=>{st.kind=b.dataset.kind;if(st.kind==='memo')st.due='';syncComposer();inp.focus()});
$('#cu').onclick=()=>{st.u=!st.u;syncComposer()};$('#ci').onclick=()=>{st.i=!st.i;syncComposer()};
$('#cd').onclick=e=>openPop(e.currentTarget,null);
try{inp.value=localStorage.getItem('orbitlog.draft')||''}catch(e){}
// ---- due popover
const pop=$('#pop');let popFor=null;
function openPop(btn,id){
 popFor=id;const cur=id?get(id)?.due:st.due;
 pop.innerHTML=[['今日',addDays(0)],['明日',addDays(1)],['明後日',addDays(2)],['1週間後',addDays(7)],['期日なし','']].map(([l,v])=>{const detail=v?dueLabel(v):'';return `<button data-due="${v}">${l}${detail&&detail!==l?' <span style="color:var(--dim);font-size:12.5px">'+esc(detail)+'</span>':''}</button>`}).join('')+`<input type="date" id="dd" value="${esc(cur||'')}" aria-label="日付を指定">`;
 pop.classList.add('show');
 const r=btn.getBoundingClientRect(),pw=pop.offsetWidth,ph=pop.offsetHeight;
 pop.style.left=Math.max(8,Math.min(r.left,innerWidth-pw-8))+'px';
 pop.style.top=(r.top-ph-8>8?r.top-ph-8:Math.min(r.bottom+8,innerHeight-ph-8))+'px';
 $('#dd').onchange=e=>setDue(e.target.value);
}
function setDue(v){if(popFor){const it=get(popFor);patch(popFor,{due:v,kind:v?'todo':it.kind})}else{st.due=v;if(v)st.kind='todo';syncComposer()}pop.classList.remove('show')}
pop.addEventListener('click',e=>{const b=e.target.closest('[data-due]');if(b)setDue(b.dataset.due)});
document.addEventListener('pointerdown',e=>{if(pop.classList.contains('show')&&!pop.contains(e.target)&&!e.target.closest('[data-act=due],#cd'))pop.classList.remove('show')});
window.addEventListener('resize',()=>pop.classList.remove('show'));
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('#rep').classList.contains('show')){pop.classList.remove('show');if(st.editing){st.editing='';st.editingText=null;st.editNeedsFocus=false;render()}}});
// ---- toast / undo
let undoFn=null,tmr;
function toast(msg,fn,force=false){$('#tmsg').textContent=force||storageSaved?msg:'端末に保存できません。入力やバックアップを残してください。';undoFn=fn;$('#undo').style.display=fn?'':'none';$('#toast').classList.add('show');clearTimeout(tmr);tmr=setTimeout(()=>$('#toast').classList.remove('show'),6000)}
$('#undo').onclick=()=>{if(undoFn)undoFn();undoFn=null;$('#toast').classList.remove('show')};
// ---- actions
function saveEdit(id){const ta=document.querySelector(`[data-edit="${CSS.escape(id)}"]`);const text=ta?ta.value:st.editing===id?st.editingText:null;st.editing='';st.editingText=null;st.editNeedsFocus=false;if(text?.trim())patch(id,{text:text.trim()});else render()}
function setView(tab){if(!['stream','todo','map','memo'].includes(tab))return;if(st.editing)saveEdit(st.editing);pop.classList.remove('show');if(tab==='stream'){document.body.dataset.view='stream'}else{st.tab=tab;st.kind=tab==='memo'?'memo':'todo';if(st.kind==='memo')st.due='';document.body.dataset.view='board';try{localStorage.setItem('orbitlog.tab',tab)}catch(e){}}syncComposer();render()}
document.addEventListener('click',e=>{
 const fill=e.target.closest('[data-fill]');if(fill){inp.value=fill.dataset.fill;st.kind=inp.value.startsWith('- ')?'todo':'memo';if(st.kind==='memo')st.due='';syncComposer();autosize();try{localStorage.setItem('orbitlog.draft',inp.value)}catch(err){}inp.focus();return}
 const tb=e.target.closest('[data-tab]');if(tb){setView(tb.dataset.tab);return}
 const fb=e.target.closest('[data-filter]');if(fb){st.filter=fb.dataset.filter;render();return}
 const tg=e.target.closest('[data-tag],[data-tagf]');if(tg){const t=tg.dataset.tag||tg.dataset.tagf;st.tag=st.tag===t?'':t;setView('memo');return}
 const a=e.target.closest('[data-act]');if(!a)return;
 const id=a.dataset.id,it=id&&get(id),act=a.dataset.act;
 if(act==='open'){if(st.editing)saveEdit(st.editing);st.open=st.open===id?'':id;render();document.querySelector(`.msg-menu[data-id="${CSS.escape(id)}"]`)?.focus({preventScroll:true});return}
 if(act==='sample'){sample();return}
 if(!it)return;
 e.stopPropagation();
 if(act==='done'){const d=!it.done;patch(id,{done:d,doneAt:d?Date.now():0});if(d)toast('完了しました',()=>patch(id,{done:false,doneAt:0}))}
 else if(act==='kind')patch(id,{kind:it.kind==='todo'?'memo':'todo',done:false})
 else if(act==='u')patch(id,{u:!it.u})
 else if(act==='i')patch(id,{i:!it.i})
 else if(act==='due')openPop(a,id)
 else if(act==='edit'){if(st.editing===id)saveEdit(id);else{if(st.editing)saveEdit(st.editing);st.editing=id;st.editingText=it.text;st.editNeedsFocus=true;render()}}
 else if(act==='del'){items=items.filter(x=>x.id!==id);saveLocal();remoteDel(id);render();toast('削除しました',()=>upsert({...it}))}
 else if(act==='goto'){if(innerWidth<900)document.body.dataset.view='stream';st.q='';$('#q').value='';st.open=id;render();const b=document.getElementById('b-'+id);if(b){b.scrollIntoView({block:'center'});b.classList.remove('flash');void b.offsetWidth;b.classList.add('flash')}}
});
document.addEventListener('keydown',e=>{const ta=e.target.closest&&e.target.closest('[data-edit]');if(ta&&e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&e.keyCode!==229&&(!mobileInput()||e.ctrlKey||e.metaKey)){e.preventDefault();saveEdit(ta.dataset.edit)}});
$('#q').addEventListener('input',e=>{st.q=e.target.value.trim();render()});
function sample(){
 const now=Date.now(),H=3600e3;
 const S=[['今日は里山の竹林整備。参加者さんから「来月も来たい」との声 #活動記録','memo',0,0,'',-5*H],['竹は乾かしてから炭にすると割れにくい、と地元の方に教わった #ナレッジ','memo',0,1,'',-4.6*H],['助成金の申請書、予算表を最終確認する','todo',1,1,addDays(1),-3*H],['次回イベントの告知文を下書きする','todo',0,1,addDays(3),-2*H],['備品の軍手を補充','todo',1,0,addDays(0),-1*H],['写真を共有フォルダに上げる','todo',0,0,'',-.5*H]];
 S.forEach(([text,kind,u,i,due,dt],k)=>upsert({id:uid()+k,text,kind,u:!!u,i:!!i,due,done:false,doneAt:0,createdAt:now+dt}));
 toast('例を入れました（削除は吹き出しから）',null);
}
// ---- LINE import (runs fully in the browser, no server, no AI cost)
function hash(s){let h=2166136261;for(let k=0;k<s.length;k++){h^=s.charCodeAt(k);h=Math.imul(h,16777619)}return (h>>>0).toString(36)+s.length.toString(36)}
function parseLine(txt){
 txt=txt.replace(/^﻿/,'').replace(/\r\n?/g,'\n');
 const lines=txt.split('\n');let chat='';
 const hm=(lines[0]||'').match(/^\[LINE\]\s*(.+?)(?:との|の)?トーク履歴/);if(hm)chat=hm[1].trim();
 const tabs=txt.includes('\t');
 const out=[];let date=null,cur=null;
 const fin=()=>{if(!cur)return;let t=cur.text;if(t.startsWith('"')&&t.endsWith('"')&&t.length>1)t=t.slice(1,-1).replace(/""/g,'"');cur.text=t.trim();if(cur.text)out.push(cur);cur=null};
 const quoted=()=>cur&&cur.text.startsWith('"')&&!(cur.text.length>1&&cur.text.endsWith('"')&&!cur.text.endsWith('""'));
 let prevBlank=true;
 for(const ln of lines){
  const q=quoted(),blank=!ln.trim(),pb=prevBlank;prevBlank=blank;
  if(q&&!(pb&&/^\d{4}[\/.\-]\d/.test(ln))&&!/^(午前|午後)?\d{1,2}:\d{2}(\s?(AM|PM))?\t[^\t]*\t/i.test(ln)){cur.text+='\n'+ln;continue}
  const dm=ln.match(/^(\d{4})[\/.\-](\d{1,2})[\/.\-](\d{1,2})(?:\s*(?:\(.\)|（.）|[月火水木金土日]曜日?|[A-Za-z]{3,9}))?\s*$/);
  if(dm){fin();date=new Date(+dm[1],+dm[2]-1,+dm[3]);continue}
  const tm=ln.match(/^(午前|午後)?(\d{1,2}):(\d{2})(?:\s?(AM|PM))?(\t|\s)(.*)$/i);
  if(tm&&date&&(!tabs||tm[5]==='\t')){
   fin();
   let h=+tm[2];const ap=(tm[1]||tm[4]||'').toUpperCase();if((ap==='午後'||ap==='PM')&&h<12)h+=12;if((ap==='午前'||ap==='AM')&&h===12)h=0;
   const rest=tm[6];let who='',text='';
   if(tabs){const k=rest.indexOf('\t');if(k<0)continue;who=rest.slice(0,k);text=rest.slice(k+1)}
   else{const k=rest.indexOf(' ');if(k<0)continue;who=rest.slice(0,k);text=rest.slice(k+1)}
   const at=new Date(date);at.setHours(h,+tm[3],0,0);
   cur={who,text,at:at.getTime()};continue;
  }
  if(cur&&ln.trim()&&!/^保存日時/.test(ln))cur.text+='\n'+ln;
 }
 fin();
 const SKIP=/^(\[(スタンプ|写真|動画|ファイル|ボイスメッセージ|アルバム|連絡先|位置情報|ノート|イベント|Sticker|Photo|Video|File|Voice message|GIF)\]|.*送信を?取り?消しました|☎.*|通話時間.*|不在着信.*|.*通話をキャンセルしました|.*が参加しました|.*が退出しました|.*を招待しました|.*がアルバム.*)$/;
 return {chat,msgs:out.filter(m=>!SKIP.test(m.text))};
}
const RE_TODO=/(しなきゃ|しないと|やらなきゃ|やらないと|やること|やるべき|やっておく|やっとく|しておく|しとく|忘れずに|忘れないで|までに|まで[にで]?(?:お願い|提出|送|連絡)|締切|締め切り|〆切|期限|提出|申請|申し込|送付|送って|送る|連絡する|連絡して|返信|確認する|確認して|確認お願い|要確認|準備|予約|手配|購入|買う|買って|支払|振込|振り込|お願いします|お願いでき|お願いしたい|対応する|対応して|対応お願い|TODO|to ?do|タスク|宿題|リマインド)/i;
const RE_URG=/(至急|大至急|急ぎ|急いで|今すぐ|すぐに|今日中|本日中|ASAP|明日まで|明日中|早めに|取り急ぎ|緊急)/i;
const RE_IMP=/(重要|大事|大切|必ず|絶対|忘れずに|忘れないで|要確認|契約|助成金|補助金|申請|予算|請求|支払|振込|振り込|入金|見積|締切|〆切|期限|!!|！！|‼)/;
function findDue(t,base){
 const b=new Date(base);b.setHours(0,0,0,0);const plus=n=>{const d=new Date(b);d.setDate(d.getDate()+n);return ymd(d)};
 let m;
 if(/明後日|あさって/.test(t))return plus(2);
 if(/明日|あした/.test(t))return plus(1);
 if(/今日中|本日中|今日まで|本日まで/.test(t))return plus(0);
 if(m=t.match(/(\d{1,2})\s*[\/／月]\s*(\d{1,2})\s*日?/)){let d=new Date(b.getFullYear(),+m[1]-1,+m[2]);if(d<new Date(b.getFullYear(),b.getMonth(),b.getDate()-60))d.setFullYear(d.getFullYear()+1);return ymd(d)}
 if(m=t.match(/(\d{1,2})日\s*(まで|に|締|〆|中|の)/)){let d=new Date(b.getFullYear(),b.getMonth(),+m[1]);if(d<b)d.setMonth(d.getMonth()+1);return ymd(d)}
 if(m=t.match(/(来週)?\s*([月火水木金土日])曜日?\s*(まで|に|中)/)){let w=WD.indexOf(m[2]),diff=(w-b.getDay()+7)%7||7;if(m[1]&&diff<7)diff+=7;return plus(diff)}
 if(/来週/.test(t))return plus(7);
 return '';
}
function classify(text,at){
 const p=parse(text,at);const t=p.t||text;
 let kind=p.kind||(RE_TODO.test(t)?'todo':'memo');
 let due=p.due||(kind==='todo'?findDue(t,at):'');
 if(kind==='memo'&&!p.kind){const d=findDue(t,at);if(d&&/(まで|締|〆|期限|提出)/.test(t)){kind='todo';due=d}}
 const u=p.u||RE_URG.test(t)||(kind==='todo'&&!!due&&due<=ymd(new Date(at+864e5)));
 const i=p.i||RE_IMP.test(t);
 return {text:t,kind,u,i,due};
}
let pv=null;
const dlg=$('#imp');
$('#openImp').onclick=()=>{try{dlg.showModal()}catch(e){dlg.setAttribute('open','')}};
$('#impX').onclick=()=>dlg.close?dlg.close():dlg.removeAttribute('open');
dlg.addEventListener('click',e=>{if(e.target===dlg)dlg.close()});
async function loadLineFile(f){
 if(!f)return;
 let txt=await f.text();
 if(txt.includes(String.fromCharCode(0xFFFD))){try{txt=new TextDecoder('shift_jis').decode(await f.arrayBuffer())}catch(e){}}
 const {chat,msgs}=parseLine(txt);
 if(!msgs.length){$('#pvWrap').hidden=false;$('#pvSum').innerHTML='<span class="pill late">LINEのトーク履歴として読み取れませんでした。「トーク履歴を送信」で保存した .txt か確認してください。</span>';$('#pvList').innerHTML='';$('#pvWho').innerHTML='';$('#pvGo').disabled=true;return}
 const whos=[...new Set(msgs.map(m=>m.who))];
 const ctag=chat?'#'+chat.replace(/[\s#、。,.]+/g,''):'';
 pv={chat,whos,off:new Set(),rows:msgs.map(m=>{const c=classify(m.text,m.at);return {...c,who:m.who,at:m.at,id:'ln-'+hash(m.at+'|'+m.who+'|'+m.text),ctag}})};
 $('#pvWho').innerHTML=whos.length>1?'発言者 '+whos.map((w,k)=>`<label><input type="checkbox" data-who="${k}" checked> ${esc(w||'（名前なし）')}</label>`).join(''):'';
 renderPv();
}
function pvSel(){
 const r=+$('#pvRange').value,min=r?Date.now()-r*864e5:0;
 return pv.rows.filter(x=>x.at>=min&&!pv.off.has(pv.whos.indexOf(x.who)));
}
function renderPv(){
 const sel=pvSel(),have=new Set(items.map(x=>x.id));
 const fresh=sel.filter(x=>!have.has(x.id));
 const c=k=>fresh.filter(k).length;
 $('#pvWrap').hidden=false;
 $('#pvSum').innerHTML=`<span class="pill">${esc(pv.chat||'トーク')}　全${pv.rows.length}件</span><span class="pill">対象 ${fresh.length}件${sel.length>fresh.length?`（取り込み済み${sel.length-fresh.length}件を除く）`:''}</span><span class="pill k-todo">ToDo ${c(x=>x.kind==='todo')}</span><span class="pill">メモ ${c(x=>x.kind==='memo')}</span><span class="pill urg">緊急 ${c(x=>x.u&&x.kind==='todo')}</span><span class="pill imp">重要 ${c(x=>x.i)}</span>`;
 const show=fresh.slice().sort((a,b)=>b.at-a.at).slice(0,200);
 $('#pvList').innerHTML=show.length?show.map(x=>{const d=new Date(x.at);return `<div class="pr"><div class="pt"><small>${d.getMonth()+1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}　${esc(x.who)}${x.u&&x.kind==='todo'?'　緊急':''}${x.i?'　重要':''}${x.due&&x.kind==='todo'?'　期日 '+esc(dueLabel(x.due)):''}</small>${esc(x.text)}</div><button type="button" class="k ${x.kind==='todo'?'t':''}" data-pvk="${esc(x.id)}">${x.kind==='todo'?'ToDo':'メモ'}</button></div>`}).join('')+(fresh.length>200?`<div class="more">ほか ${fresh.length-200}件（古いもの）も取り込みます</div>`:''):'<div class="more">この条件で新しく取り込むものはありません。</div>';
 $('#pvGo').disabled=!fresh.length;$('#pvGo').textContent=fresh.length?fresh.length+'件を取り込む':'取り込む';
}
$('#lineFile').addEventListener('change',e=>{loadLineFile(e.target.files[0]);e.target.value=''});
const drop=$('#drop');
['dragenter','dragover'].forEach(ev=>drop.addEventListener(ev,e=>{e.preventDefault();drop.classList.add('over')}));
['dragleave','drop'].forEach(ev=>drop.addEventListener(ev,e=>{e.preventDefault();drop.classList.remove('over')}));
drop.addEventListener('drop',e=>loadLineFile(e.dataTransfer.files[0]));
$('#pvRange').onchange=()=>pv&&renderPv();
$('#pvWho').addEventListener('change',e=>{const k=+e.target.dataset.who;if(e.target.checked)pv.off.delete(k);else pv.off.add(k);renderPv()});
$('#pvList').addEventListener('click',e=>{const b=e.target.closest('[data-pvk]');if(!b)return;const r=pv.rows.find(x=>x.id===b.dataset.pvk);r.kind=r.kind==='todo'?'memo':'todo';if(r.kind==='todo'&&!r.due)r.due=findDue(r.text,r.at);renderPv()});
$('#pvGo').onclick=()=>{
 const have=new Set(items.map(x=>x.id)),old=Date.now()-30*864e5,closeOld=$('#pvOld').checked;
 const multi=pv.whos.length>1,now=Date.now();
 const add=pvSel().filter(x=>!have.has(x.id)).map(x=>{
  const tags=' #LINE'+(x.ctag&&x.ctag!=='#'?' '+x.ctag:'');
  const done=x.kind==='todo'&&closeOld&&x.at<old;
  return {id:x.id,text:(multi&&x.who?x.who+'：':'')+x.text+tags,kind:x.kind,u:x.kind==='todo'&&x.u,i:x.i,due:x.kind==='todo'?x.due:'',done,doneAt:done?x.at:0,createdAt:x.at,updatedAt:now,src:'line'};
 });
 if(!bulkAdd(add)){toast('取り込めませんでした。端末の保存領域を確認してください。',null,true);return}dlg.close();
 toast(add.length+'件を取り込みました',()=>{const ids=new Set(add.map(x=>x.id));items=items.filter(x=>!ids.has(x.id));saveLocal();ids.forEach(remoteDel);render()});
 st.tab=add.some(x=>x.kind==='todo'&&!x.done)?'todo':'memo';render();
};
function bulkAdd(list){const previous=items,m=new Map(items.map(x=>[x.id,x])),changed=[];for(const it of list){const o=m.get(it.id);if(!o||(it.updatedAt||0)>(o.updatedAt||0)){m.set(it.id,it);changed.push(it)}}items=[...m.values()];if(!saveLocal()){items=previous;render();return false}changed.forEach(remote);render();return true}
// ---- backup
$('#bkOut').onclick=()=>{
 const blob=new Blob([JSON.stringify({app:'orbit-log',v:1,exportedAt:new Date().toISOString(),items:items.map(plain)},null,1)],{type:'application/json'});
 const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='orbit-log-'+ymd(new Date())+'.json';document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},1000);
};
$('#bkIn').addEventListener('change',async e=>{
 const f=e.target.files[0];e.target.value='';if(!f)return;
 const wasReady=storageReady;
 try{
  const j=JSON.parse(await f.text()),records=Array.isArray(j)?j:j&&Array.isArray(j.items)?j.items:null;
  if(!records||records.some(x=>!x||typeof x.id!=='string'||typeof x.text!=='string'))throw new Error('Invalid backup');
  const arr=records.map(x=>({id:x.id,text:x.text,kind:x.kind==='todo'?'todo':'memo',u:!!x.u,i:!!x.i,due:typeof x.due==='string'?x.due:'',done:!!x.done,doneAt:+x.doneAt||0,createdAt:+x.createdAt||Date.now(),updatedAt:+x.updatedAt||0,src:x.src||''}));
  // Preserve the unreadable original before a known-valid backup may replace it.
  if(!storageReady){
   const current=localStorage.getItem(KEY),raws=[...new Set([unreadableRaw,current].filter(x=>x!==null))];
   for(const raw of raws){let recoveryKey=KEY+'.recovery.'+uid();while(localStorage.getItem(recoveryKey)!==null)recoveryKey+='x';localStorage.setItem(recoveryKey,raw);if(localStorage.getItem(recoveryKey)!==raw)throw new Error('Recovery copy failed')}
   storageReady=true;
  }
  if(!bulkAdd(arr))throw new Error('Backup persistence failed');
  unreadableRaw=null;dlg.close();toast(arr.length+'件を復元しました',null);
 }catch(err){storageReady=wasReady;storageStatus();toast('バックアップを復元できませんでした。ファイルと端末の保存領域を確認してください。',null,true)}
});
// ---- PDF report (browser print → Save as PDF; free, keeps Japanese fonts)
function rpRange(){
 const v=$('#rpPer').value,n=new Date(),day=new Date(n.getFullYear(),n.getMonth(),n.getDate());
 let a,b=new Date(day);b.setDate(b.getDate()+1);let label;
 if(v==='today'){a=day;label='今日'}
 else if(v==='week'){a=new Date(day);a.setDate(a.getDate()-((a.getDay()+6)%7));label='今週'}
 else if(v==='7'){a=new Date(day);a.setDate(a.getDate()-6);label='直近7日'}
 else if(v==='month'){a=new Date(n.getFullYear(),n.getMonth(),1);label='今月'}
 else if(v==='last'){a=new Date(n.getFullYear(),n.getMonth()-1,1);b=new Date(n.getFullYear(),n.getMonth(),1);label='先月'}
 else if(v==='custom'){const f=$('#rpFrom').value,t=$('#rpTo').value;a=f?parseYmd(f):new Date(0);if(t){b=parseYmd(t);b.setDate(b.getDate()+1)}label='指定期間'}
 else{a=new Date(0);label='すべての期間'}
 const fmt=d=>d.getFullYear()+'年'+(d.getMonth()+1)+'月'+d.getDate()+'日('+WD[d.getDay()]+')';
 const last=new Date(b);last.setDate(last.getDate()-1);
 const first=v==='all'||(v==='custom'&&!$('#rpFrom').value)?(items.length?new Date(Math.min(...items.map(x=>x.createdAt))):day):a;
 return {a:a.getTime(),b:b.getTime(),label,text:ymd(first)===ymd(last)?fmt(first):fmt(first)+' 〜 '+fmt(last)};
}
function richP(s){return s.split(/(#[^\s#、。,.!?！？]+)/).map((p,k)=>k%2?`<span class="ptag">${esc(p)}</span>`:esc(p)).join('')}
const md=t=>{const d=new Date(t);return (d.getMonth()+1)+'/'+d.getDate()+' '+pad(d.getHours())+':'+pad(d.getMinutes())};
const flags=x=>(x.u?'<span class="fl u">緊急</span>':'')+(x.i?'<span class="fl i">重要</span>':'');
function renderReport(){
 const r=rpRange(),inR=t=>t>=r.a&&t<r.b,today=ymd(new Date());
 const memos=items.filter(x=>x.kind==='memo'&&inR(x.createdAt)).sort((a,b)=>a.createdAt-b.createdAt);
 const added=items.filter(x=>x.kind==='todo'&&inR(x.createdAt));
 const done=items.filter(x=>x.kind==='todo'&&x.done&&inR(x.doneAt||0)).sort((a,b)=>a.doneAt-b.doneAt);
 const open=items.filter(x=>x.kind==='todo'&&!x.done);
 const late=open.filter(x=>x.due&&x.due<today).length;
 const rate=done.length+open.length?Math.round(done.length/(done.length+open.length)*100):0;
 const cnt={};memos.concat(added).forEach(x=>tagsOf(x.text).forEach(t=>cnt[t]=(cnt[t]||0)+1));
 const tags=Object.entries(cnt).sort((a,b)=>b[1]-a[1]).slice(0,20);
 const Q=[['今すぐやる（緊急×重要）',x=>x.u&&x.i],['計画してやる（重要）',x=>!x.u&&x.i],['さっと片付ける（緊急）',x=>x.u&&!x.i],['あとで',x=>!x.u&&!x.i]];
 const byDue=(a,b)=>(a.due||'9').localeCompare(b.due||'9');
 let mh='',lastDay='';
 for(const m of memos){const d=new Date(m.createdAt),k=ymd(d);if(k!==lastDay){if(lastDay)mh+='</ul>';lastDay=k;mh+=`<h4>${d.getMonth()+1}月${d.getDate()}日(${WD[d.getDay()]})</h4><ul>`}mh+=`<li><span class="d">${pad(d.getHours())}:${pad(d.getMinutes())}</span><span class="t">${richP(m.text)}${m.i?'<span class="fl i">重要</span>':''}</span></li>`}
 if(lastDay)mh+='</ul>';
 $('#paper').innerHTML=`
 <header class="mast"><svg viewBox="0 0 40 40" aria-hidden="true"><defs><radialGradient id="pl2" cx="35%" cy="30%"><stop offset="0" stop-color="#7fe6df"/><stop offset=".6" stop-color="#1f7f7a"/><stop offset="1" stop-color="#0b3a3e"/></radialGradient></defs><circle cx="20" cy="20" r="11" fill="url(#pl2)"/><ellipse cx="20" cy="20" rx="18" ry="5.5" fill="none" stroke="#E7B65A" stroke-width="1.6" transform="rotate(-18 20 20)"/></svg><div><h1>Orbit <i>Log</i><span class="report-name">航行レポート</span></h1><p>${esc(r.label)}：${esc(r.text)}</p></div></header>
 <div class="pbody">
  <div class="kpis"><div><b>${memos.length}</b><span>記録したメモ</span></div><div><b>${added.length}</b><span>追加したToDo</span></div><div><b>${done.length}</b><span>完了したToDo</span></div><div><b>${open.length}</b><span>現在の未完了${late?`（うち期限切れ ${late}）`:''}</span></div></div>
  <div class="rate">完了率 <i><em style="width:${rate}%"></em></i> <b>${rate}%</b></div>
  <h3>完了したToDo（${done.length}件）</h3>
  ${done.length?`<ul>${done.map(x=>`<li><span class="mk">✓</span><span class="t">${richP(x.text)}${flags(x)}</span><span class="d">${md(x.doneAt)} 完了</span></li>`).join('')}</ul>`:'<p class="pnone">この期間に完了したToDoはありません。</p>'}
  <h3>やり残し：現在の未完了ToDo（${open.length}件）</h3>
  ${open.length?Q.map(([l,fn])=>{const g=open.filter(fn).sort(byDue);return g.length?`<h4>${l}　${g.length}件</h4><ul>${g.map(x=>`<li><span class="mk"></span><span class="t">${richP(x.text)}</span><span class="d">${x.due?esc(dueLabel(x.due)):'期日なし'}</span></li>`).join('')}</ul>`:''}).join(''):'<p class="pnone">未完了のToDoはありません。</p>'}
  <h3>ナレッジ：記録したメモ（${memos.length}件）</h3>
  ${mh||'<p class="pnone">この期間のメモはありません。</p>'}
  ${tags.length?`<h3>よく使ったタグ</h3><div class="tagc">${tags.map(([t,n])=>`<span>#${esc(t)} ${n}</span>`).join('')}</div>`:''}
  <p class="pfoot">${esc(new Date().toLocaleString('ja-JP'))} 作成</p>
 </div>`;
}
function closeReport(){if(!$('#rep').classList.contains('show'))return;$('#rep').classList.remove('show');$('.shell').inert=false;$('#openRep').focus({preventScroll:true})}
$('#openRep').onclick=()=>{renderReport();pop.classList.remove('show');$('#rep').classList.add('show');$('#rep').scrollTop=0;$('.shell').inert=true;$('#rpX').focus({preventScroll:true})};
$('#rpX').onclick=closeReport;
$('#rpPer').onchange=()=>{$('#rpCus').hidden=$('#rpPer').value!=='custom';renderReport()};
$('#rpFrom').onchange=renderReport;$('#rpTo').onchange=renderReport;
$('#rpPrint').onclick=()=>{const t=document.title;document.title='OrbitLog_レポート_'+ymd(new Date());try{window.print()}catch(e){}setTimeout(()=>document.title=t,1000)};
document.addEventListener('keydown',e=>{
 const report=$('#rep');if(!report.classList.contains('show'))return;
 if(e.key==='Escape'){e.preventDefault();closeReport();return}
 if(e.key!=='Tab')return;
 const controls=[...report.querySelectorAll('button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])')].filter(el=>el.getClientRects().length);
 if(!controls.length){e.preventDefault();$('#rpX').focus();return}
 const first=controls[0],last=controls[controls.length-1],active=document.activeElement;
 if(!report.contains(active)||(e.shiftKey&&active===first)||(!e.shiftKey&&active===last)){e.preventDefault();(e.shiftKey?last:first).focus()}
});
// ---- offline app (GitHub Pages etc.)
if('serviceWorker' in navigator&&location.protocol==='https:'&&!/claude\.(ai|site)|claudeusercontent/.test(location.hostname)){navigator.serviceWorker.register('sw.js').catch(()=>{})}
// Keep the composer within the visible viewport when a phone keyboard opens.
function updateViewport(){
 const vv=window.visualViewport;
 if(vv&&vv.scale!==1)return;
 const height=vv?Math.min(innerHeight,vv.height+vv.offsetTop):innerHeight;
 const inset=Math.max(0,innerHeight-height);
 document.documentElement.style.setProperty('--app-height',Math.round(height)+'px');
 document.documentElement.style.setProperty('--keyboard-inset',Math.round(inset)+'px');
 const editing=document.activeElement?.matches('input,textarea,[contenteditable="true"]');
 document.body.classList.toggle('keyboard-open',!!editing&&inset>120);
}
window.addEventListener('resize',updateViewport);
window.visualViewport?.addEventListener('resize',updateViewport);
window.visualViewport?.addEventListener('scroll',updateViewport);
document.addEventListener('focusin',updateViewport);
document.addEventListener('focusout',updateViewport);
updateViewport();
// ---- stars
(()=>{const s=$('#stars');let h='';let seed=7;const r=()=>(seed=(seed*16807)%2147483647)/2147483647;
 for(let k=0;k<140;k++){const x=(r()*100).toFixed(2),y=(r()*100).toFixed(2),rad=(r()*1.1+.3).toFixed(2),o=(r()*.6+.2).toFixed(2);h+=`<circle cx="${x}%" cy="${y}%" r="${rad}" fill="#F5F3EA" opacity="${o}"/>`}
 h+='<circle cx="88%" cy="18%" r="1.8" fill="#E7B65A"/><circle cx="12%" cy="70%" r="1.6" fill="#32C6BE"/>';s.innerHTML=h})();
// ---- cloud sync (per-person, private)
(async()=>{try{
 if(!window.claude||!claude.use)return;
 const db=await claude.use('db');if(!db)return;
 const user=await claude.use('user');if(!user)return;
 const me=await user.id();if(!me)return;
 col=db.collection('data/users/'+me);
 $('#sync').textContent='同期中…';
 const t=setTimeout(()=>{$('#sync').textContent='この端末に保存'},10000);
 col.onSnapshot(snap=>{
  clearTimeout(t);
  const rem=new Map(snap.docs.map(d=>[d.id,d.data()]));
  if(snap.metadata&&snap.metadata.fromCache){items=items.map(x=>{const r=rem.get(x.id);return r&&(r.updatedAt||0)>(x.updatedAt||0)?{...r,synced:true}:x});saveLocal();render();return}
  const merged=[];
  for(const [id,r] of rem){const l=items.find(x=>x.id===id);merged.push(l&&!l.synced&&(l.updatedAt||0)>(r.updatedAt||0)?l:{...r,id,synced:true})}
  for(const l of items)if(!rem.has(l.id)&&!l.synced){merged.push(l);remote(l)}
  items=merged;saveLocal();render();
  $('#sync').textContent='クラウド同期済み';$('#sync').classList.add('on');
 },()=>{clearTimeout(t);$('#sync').textContent='この端末に保存'});
}catch(e){}})();
storageStatus();syncComposer();autosize();render();
{const f=$('#feed');f.style.scrollBehavior='auto';f.scrollTop=f.scrollHeight;f.style.scrollBehavior=''}
setInterval(renderOrbit,60000);
}
