const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const GM=Object.fromEntries(GENRES.map(g=>[g.id,g]));
const uid8=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,7);
const LK='wn-v1';

/* ---------- state & storage ---------- */
let works={}, eps={}, ui={view:'guide',g:'romance',w:null,e:null,hg:'all',ht:'all',ho:null};
let mode='local', col=null, dl=null, sample=null;
function lsGet(k){try{return JSON.parse(localStorage.getItem(k))}catch(e){return null}}
function lsSet(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}}
function loadLocal(){const d=lsGet(LK);if(d){works=d.works||{};eps=d.eps||{}}const u=lsGet(LK+'-ui');if(u)Object.assign(ui,u)}
function saveLocal(){lsSet(LK,{works,eps})}
function saveUi(){lsSet(LK+'-ui',ui)}
const dirty=new Set(), chains={};let tmr=null;
function mark(key){dirty.add(key);setSave('저장 중…');clearTimeout(tmr);tmr=setTimeout(flush,700)}
function flush(){saveLocal();const keys=[...dirty];dirty.clear();
 if(mode!=='db'){setSave('이 브라우저에 저장됨');return}
 let pending=keys.map(k=>{const obj=k[0]==='w'?works[k.slice(2)]:eps[k.slice(2)];
  const run=()=>obj?col.doc(k).set(JSON.parse(JSON.stringify(obj))):col.doc(k).delete();
  chains[k]=(chains[k]||Promise.resolve()).then(run,run);return chains[k]});
 Promise.all(pending).then(()=>setSave('저장됨'),e=>{setSave(e&&e.code==='quota_exceeded'?'저장 공간이 가득 찼어요':'저장 실패 — 이 브라우저에만 저장됨')});
}
function setSave(t){$('#save').textContent=t}

async function initDb(){
 if(!window.claude||!claude.use)return;
 claude.use('sample').then(s=>{sample=s;if(s)$('#ai-card').classList.remove('hide')});
 claude.use('downloads').then(d=>{dl=d});
 const [db,user]=await Promise.all([claude.use('db'),claude.use('user')]);
 if(!db||!user)return;
 const id=await user.id();if(!id)return;
 col=db.collection('data/users/'+id);
 let snap;
 try{snap=await Promise.race([col.get(),new Promise((_,r)=>setTimeout(()=>r({code:'timeout'}),10000))])}catch(e){return}
 if(snap.empty&&snap.metadata.fromCache)return;
 mode='db';
 if(snap.empty){ // first time on this account: move this browser's drafts in
  const ks=[...Object.keys(works).map(k=>'w-'+k),...Object.keys(eps).map(k=>'e-'+k)];
  ks.forEach(k=>dirty.add(k));if(ks.length)flush();
 }else{
  const W={},E={};
  snap.docs.forEach(d=>{const v=d.data();if(!v)return;const o=JSON.parse(JSON.stringify(v));
   if(d.id.startsWith('w-'))W[d.id.slice(2)]=o;else if(d.id.startsWith('e-'))E[d.id.slice(2)]=o});
  works=W;eps=E;saveLocal();
  if(ui.w&&!works[ui.w])ui.w=null;
  render();
 }
 $('#store-note').textContent='계정에 저장돼요 — 다른 기기에서도 이어 쓸 수 있어요. 내 작품은 나만 볼 수 있어요.';
 setSave('저장됨');
}

/* ---------- helpers ---------- */
const curW=()=>ui.w&&works[ui.w];
const workEps=wid=>Object.values(eps).filter(e=>e.w===wid).sort((a,b)=>a.o-b.o);
function accent(){let g;
 if(ui.view==='guide')g=GM[ui.g];else if(ui.view==='hits')g=GM[ui.hg]||GM[(EXAMPLES.find(x=>x.id===ui.ho)||{}).g];else{const w=curW();g=w&&GM[w.genre]}
 document.documentElement.style.setProperty('--g',(g||GENRES[0]).c);
}
function newWork(genre){const id=uid8();
 works[id]={id,title:'제목 없는 작품',genre:genre||ui.g||'romance',tropes:[],log:'',want:'',lack:'',power:'',rival:'',world:'',arcs:[{ep:'1',ev:'',hook:''},{ep:'10',ev:'',hook:''}],ck:{},hooks:[],hookNote:'',days:[],pub:0,goal:3000,daily:{},seeds:[],t:Date.now()};
 ui.w=id;mark('w-'+id);const e=addEp(id);ui.e=e;go('plan');
}
function addEp(wid){const list=workEps(wid);const id=uid8();
 eps[id]={id,w:wid,o:list.length?list[list.length-1].o+1:1,title:'',body:'',ck:{},t:Date.now()};mark('e-'+id);return id}
function touch(){const w=curW();if(w){w.t=Date.now();mark('w-'+w.id)}}

/* ---------- navigation ---------- */
function go(v){ui.view=v;saveUi();
 document.querySelectorAll('#nav button').forEach(b=>b.classList.toggle('on',b.dataset.v===v));
 document.querySelectorAll('.view').forEach(s=>s.classList.toggle('on',s.id==='v-'+v));
 render();window.scrollTo(0,0)}
$('#nav').onclick=e=>{const b=e.target.closest('button');if(b)go(b.dataset.v)};
document.addEventListener('click',e=>{const a=e.target.closest('[data-act=new]');if(a)newWork()});

function render(){accent();const w=curW();
 $('#cur').textContent=w?(w.title+' · '+GM[w.genre].name):'';
 if(ui.view==='guide')renderGuide();else if(ui.view==='hits')renderHits();else if(ui.view==='serial')renderSerial();else if(ui.view==='plan')renderPlan();else if(ui.view==='write')renderWrite();else renderWorks();
}

/* ---------- guide ---------- */
function list(a){return '<ul class="pts">'+a.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul>'}
function renderGuide(){
 $('#gtabs').innerHTML=GENRES.map(g=>`<button class="gtab${g.id===ui.g?' on':''}" data-g="${g.id}"><b style="background:${g.c}"></b>${esc(g.name)}</button>`).join('');
 const g=GM[ui.g];
 $('#gbody').innerHTML=`<div class="band"><h2>${esc(g.name)}</h2><div>${esc(g.def)}</div></div>
 <div class="grid">
  <div class="card"><div class="k">독자가 기대하는 것</div>${list(g.expect)}</div>
  <div class="card"><div class="k">1화 체크리스트</div>${list(g.ep1)}</div>
  <div class="card"><div class="k">인기 키워드</div><div class="chips">${g.tropes.map(t=>`<span class="chip">${esc(t)}</span>`).join('')}</div></div>
  <div class="card"><div class="k">연재 리듬</div>${list(g.rhythm)}</div>
  <div class="card"><div class="k">주인공·인물 설계 팁</div>${list(g.hero)}</div>
  <div class="card"><div class="k">피해야 할 실수</div>${list(g.avoid)}</div>
  <div class="card"><div class="k">기획할 때 정해 둘 것</div>${list(g.plan)}</div>
  ${(()=>{const xs=EXAMPLES.filter(x=>x.g===g.id);return xs.length?`<div class="card"><div class="k">이 장르 성공작 후킹 포인트</div>${xs.map(x=>`<div class="hk"><b>${esc(x.t)}</b> — ${esc(x.h.map(h=>HOOKS[h].n).join(', '))}<br><span class="muted">${esc(x.pts[0][0])}: ${esc(x.pts[0][1])}</span><br><button class="btn sm" data-hit="${x.id}" style="margin-top:6px">자세히 보기</button></div>`).join('')}</div>`:''})()}
  <div class="card"><div class="k">로그라인 예시</div><div class="lg">${esc(g.logline)}</div>
   <button class="btn p" id="g-start" style="margin-top:12px">이 장르로 새 작품 시작</button></div>
 </div>`;
 $('#common').innerHTML=COMMON.map(c=>`<div class="card"><div class="k">${esc(c.t)}</div><div style="font-size:14px">${esc(c.d)}</div></div>`).join('');
}
$('#gtabs').onclick=e=>{const b=e.target.closest('[data-g]');if(!b)return;ui.g=b.dataset.g;saveUi();renderGuide();accent()};
$('#gbody').addEventListener('click',e=>{if(e.target.id==='g-start')newWork(ui.g);const h=e.target.dataset.hit;if(h){ui.ho=h;ui.hg=ui.g;ui.ht='all';go('hits');const el=document.getElementById('hit-'+h);el&&el.scrollIntoView({block:'start'})}});

/* ---------- hits (success analysis) ---------- */
function renderHits(){
 const gs=[['all','전체'],...GENRES.filter(g=>EXAMPLES.some(x=>x.g===g.id)).map(g=>[g.id,g.name])];
 $('#h-genre').innerHTML=gs.map(([id,n])=>`<button class="chip${ui.hg===id?' on':''}" data-hg="${id}">${esc(n)}</button>`).join('');
 $('#h-type').innerHTML=[['all','전체'],...Object.entries(HOOKS).map(([k,v])=>[k,v.n])].map(([id,n])=>`<button class="chip${ui.ht===id?' on':''}" data-ht="${id}">${esc(n)}</button>`).join('');
 const xs=EXAMPLES.filter(x=>(ui.hg==='all'||x.g===ui.hg)&&(ui.ht==='all'||x.h.includes(ui.ht)));
 $('#h-list').innerHTML=xs.length?xs.map(x=>{const g=GM[x.g],open=ui.ho===x.id;
  return `<div class="hit" id="hit-${x.id}" style="--hc:${g.c}"><button data-ho="${x.id}" aria-expanded="${open}"><span class="k" style="color:${g.c}">${esc(g.name)}</span><div class="ti">${esc(x.t)}<span class="by">${esc(x.a)}</span></div>
  <div class="muted" style="margin-top:4px">${esc(x.set)}</div><div>${x.h.map(h=>`<span class="tag">${esc(HOOKS[h].n)}</span>`).join('')}</div>
  <div class="muted" style="margin-top:6px">${open?'접기 ▲':'후킹 포인트 보기 ▼'}</div></button>
  ${open?`<div class="det"><div class="k">1화가 독자에게 던지는 질문</div><div class="hq">${esc(x.q)}</div>
   <div class="k">독자를 붙잡은 후킹 포인트</div>${x.pts.map((p,i)=>`<div class="hp"><b class="n">${i+1}</b><div class="ht">${esc(p[0])}</div><div class="hd">${esc(p[1])}</div></div>`).join('')}
   <div class="k" style="margin-top:12px">내 작품에 적용하기</div><ul class="pts">${x.learn.map(l=>`<li>${esc(l)}</li>`).join('')}</ul>
   ${RUN[x.id]?`<div class="k" style="margin-top:12px">긴 연재를 이어 간 장치</div><div class="hk" style="border:0">${esc(RUN[x.id])}</div>`:''}
   <div class="k" style="margin-top:12px">쓰인 후킹 유형</div>${x.h.map(h=>`<div class="hk"><b>${esc(HOOKS[h].n)}</b> — ${esc(HOOKS[h].d)}<br><span class="muted">스스로 묻기: ${esc(HOOKS[h].q)}</span></div>`).join('')}
   <div style="margin-top:10px;display:flex;gap:6px;flex-wrap:wrap">${curW()?`<button class="btn sm p" data-apply="${x.id}">이 후킹 유형을 「${esc(curW().title)}」에 추가</button>`:''}<button class="btn sm" data-guide="${x.g}">${esc(g.name)} 장르 가이드</button></div>
  </div>`:''}</div>`}).join(''):'<div class="card empty">조건에 맞는 작품이 없어요.</div>';
 const w=curW();
 $('#h-dict').innerHTML=Object.entries(HOOKS).map(([k,v])=>{const on=w&&(w.hooks||[]).includes(k);const n=EXAMPLES.filter(x=>x.h.includes(k)).map(x=>x.t);
  return `<div class="card"><div class="k">${esc(v.n)}</div><div style="font-size:14px">${esc(v.d)}</div><div class="muted" style="margin-top:6px">예: ${esc(n.join(', '))}</div>
  ${w?`<button class="btn sm${on?' p':''}" data-hk="${k}" style="margin-top:8px">${on?'내 작품에 추가됨':'내 작품에 추가'}</button>`:''}</div>`}).join('');
}
$('#v-hits').addEventListener('click',e=>{const t=e.target.closest('button');if(!t)return;const d=t.dataset;
 if(d.hg){ui.hg=d.hg;accent()}else if(d.ht)ui.ht=d.ht;
 else if(d.ho){ui.ho=ui.ho===d.ho?null:d.ho;accent()}
 else if(d.guide){ui.g=d.guide;go('guide');return}
 else if(d.apply){const w=curW(),x=EXAMPLES.find(x=>x.id===d.apply);w.hooks=[...new Set([...(w.hooks||[]),...x.h])];if(!w.hookNote)w.hookNote='';touch();t.textContent='추가됨 — 작품 기획에서 확인하세요';return}
 else if(d.hk){const w=curW();w.hooks=w.hooks||[];w.hooks=w.hooks.includes(d.hk)?w.hooks.filter(h=>h!==d.hk):[...w.hooks,d.hk];touch()}
 else return;
 saveUi();renderHits()});

/* ---------- plan ---------- */
const PF={title:'#p-title',log:'#p-log',want:'#p-want',lack:'#p-lack',power:'#p-power',rival:'#p-rival',world:'#p-world'};
function renderPlan(){const w=curW();
 $('#plan-empty').classList.toggle('hide',!!w);$('#plan-form').classList.toggle('hide',!w);if(!w)return;
 const g=GM[w.genre];
 $('#p-genre').innerHTML=GENRES.map(x=>`<option value="${x.id}"${x.id===w.genre?' selected':''}>${esc(x.name)}</option>`).join('');
 for(const k in PF){const el=$(PF[k]);if(document.activeElement!==el)el.value=w[k]||''}
 $('#p-log').placeholder='예) '+g.logline;
 $('#p-logex').textContent='팁: 「누가 + 어떤 상황에서 + 무엇을 하려 하는가 + 무엇이 걸려 있나」가 들어가면 좋아요.';
 const extra=w.tropes.filter(t=>!g.tropes.includes(t));
 $('#p-tropes').innerHTML=[...g.tropes,...extra].map(t=>`<button class="chip${w.tropes.includes(t)?' on':''}" data-t="${esc(t)}">${esc(t)}</button>`).join('')+'<button class="chip" data-t="+">+ 직접 입력</button>';
 $('#p-herotip').textContent=g.name+' 인물 팁 — '+g.hero.join(' / ');
 renderHookPlan();renderArcs();renderCk('#p-ck','#p-ckn',g.plan,w.ck,()=>touch());
}
function renderHookPlan(){const w=curW();w.hooks=w.hooks||[];
 $('#p-hooks').innerHTML=Object.entries(HOOKS).map(([k,v])=>`<button class="chip${w.hooks.includes(k)?' on':''}" data-hk="${k}">${esc(v.n)}</button>`).join('');
 $('#p-hookq').innerHTML=w.hooks.map(k=>`<div class="hk"><b>${esc(HOOKS[k].n)}</b> — ${esc(HOOKS[k].q)}<br><span class="muted">참고 작품: ${esc(EXAMPLES.filter(x=>x.h.includes(k)).map(x=>x.t).join(', '))}</span></div>`).join('')||'<div class="muted" style="margin-top:8px">아직 고른 후킹 유형이 없어요. 성공작 분석 탭에서 예시를 보고 골라도 좋아요.</div>';
 if(document.activeElement!==$('#p-hooknote'))$('#p-hooknote').value=w.hookNote||'';
}
$('#p-hooks').onclick=e=>{const b=e.target.closest('[data-hk]');if(!b)return;const w=curW();const k=b.dataset.hk;w.hooks=w.hooks.includes(k)?w.hooks.filter(h=>h!==k):[...w.hooks,k];touch();renderHookPlan()};
$('#p-hooknote').addEventListener('input',e=>{const w=curW();if(!w)return;w.hookNote=e.target.value;touch()});
function renderArcs(){const w=curW();
 $('#p-arc').innerHTML=w.arcs.map((a,i)=>`<tr data-i="${i}"><td><input type="text" data-k="ep" value="${esc(a.ep)}" aria-label="회차"></td><td><input type="text" data-k="ev" value="${esc(a.ev)}" aria-label="사건"></td><td><input type="text" data-k="hook" value="${esc(a.hook)}" aria-label="엔딩 훅"></td><td><button class="btn sm" data-del="${i}" aria-label="삭제">×</button></td></tr>`).join('');
}
function renderCk(box,cnt,items,store,onchg){
 $(box).innerHTML=items.map((t,i)=>`<label class="chk"><input type="checkbox" data-i="${i}"${store[t]?' checked':''}><span>${esc(t)}</span></label>`).join('');
 const n=items.filter(t=>store[t]).length;if(cnt)$(cnt).textContent=n+' / '+items.length;
 $(box).onchange=e=>{const t=items[+e.target.dataset.i];if(e.target.checked)store[t]=true;else delete store[t];onchg();
  if(cnt)$(cnt).textContent=items.filter(t=>store[t]).length+' / '+items.length};
}
for(const k in PF)$(PF[k]).addEventListener('input',e=>{const w=curW();if(!w)return;w[k]=e.target.value;touch();if(k==='title')$('#cur').textContent=w.title+' · '+GM[w.genre].name});
$('#p-genre').onchange=e=>{const w=curW();w.genre=e.target.value;touch();render()};
$('#p-tropes').onclick=e=>{const b=e.target.closest('[data-t]');if(!b)return;const w=curW();let t=b.dataset.t;
 if(t==='+'){const box=document.createElement('input');box.type='text';box.placeholder='키워드 입력 후 Enter';box.style.width='160px';b.replaceWith(box);box.focus();
  box.onkeydown=ev=>{if(ev.key==='Enter'){const v=box.value.trim().slice(0,20);if(v&&!w.tropes.includes(v)){w.tropes.push(v);touch()}renderPlan()}else if(ev.key==='Escape')renderPlan()};return}
 w.tropes=w.tropes.includes(t)?w.tropes.filter(x=>x!==t):[...w.tropes,t];touch();b.classList.toggle('on')};
$('#p-arc').addEventListener('input',e=>{const tr=e.target.closest('tr');const w=curW();w.arcs[+tr.dataset.i][e.target.dataset.k]=e.target.value;touch()});
$('#p-arc').addEventListener('click',e=>{const d=e.target.dataset.del;if(d==null)return;const w=curW();w.arcs.splice(+d,1);touch();renderArcs()});
$('#arc-add').onclick=()=>{const w=curW();w.arcs.push({ep:'',ev:'',hook:''});touch();renderArcs();const ins=document.querySelectorAll('#p-arc tr:last-child input');ins[0]&&ins[0].focus()};

/* ---------- serial (연재 비법) ---------- */
const DAYN=['일','월','화','수','목','금','토'];
const today=(d=new Date())=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
function addDaily(n){const w=curW();if(!w||n<=0)return;w.daily=w.daily||{};const k=today();w.daily[k]=(w.daily[k]||0)+n;
 const ks=Object.keys(w.daily).sort();while(ks.length>90)delete w.daily[ks.shift()];touch()}
function sDefaults(w){w.days=w.days||[];w.pub=w.pub||0;w.goal=w.goal||3000;w.daily=w.daily||{};w.seeds=w.seeds||[]}
function renderSerial(){const w=curW();
 $('#s-habit').innerHTML=SERIAL.habit.map(([t,d,tip])=>`<div class="card"><div class="k">${esc(t)}</div><div style="font-size:14px">${esc(d)}</div>${tip?`<div class="muted" style="margin-top:6px">${esc(tip)}</div>`:''}</div>`).join('');
 $('#s-struct').innerHTML=SERIAL.structure.map(([t,d],i)=>`<div class="card"><div class="k">${i+1}. ${esc(t)}</div><div style="font-size:14px">${esc(d)}</div></div>`).join('');
 $('#s-slump').innerHTML=SERIAL.slump.map(([t,d])=>`<div class="card"><div class="k">${esc(t)}</div><div style="font-size:14px">${esc(d)}</div></div>`).join('');
 const mg=w?w.genre:null;
 $('#s-engine').innerHTML=GENRES.map(g=>`<div class="hk"${g.id===mg?` style="background:var(--soft);border-radius:8px;padding:8px 10px"`:''}><b style="color:${g.c}">${esc(g.name)}</b>${g.id===mg?' <span class="tag">내 작품</span>':''} — ${esc(SERIAL.engine[g.id])}</div>`).join('');
 const rg=ui.rg||mg||'all';
 $('#s-rg').innerHTML=[['all','전체'],...GENRES.map(g=>[g.id,g.name])].map(([id,n])=>`<button class="chip${rg===id?' on':''}" data-rg="${id}">${esc(n)}</button>`).join('');
 $('#s-run').innerHTML=EXAMPLES.filter(x=>rg==='all'||x.g===rg).map(x=>`<div class="hk"><b>${esc(x.t)}</b> <span class="muted">${esc(GM[x.g].name)}</span><br>${esc(RUN[x.id]||'')}</div>`).join('')||'<div class="muted">이 장르 예시가 아직 없어요.</div>';
 renderManage();
}
$('#s-rg').onclick=e=>{const b=e.target.closest('[data-rg]');if(!b)return;ui.rg=b.dataset.rg;saveUi();renderSerial()};
function renderManage(){const w=curW();const box=$('#s-manage');
 if(!w){box.innerHTML='<h3>연재 관리</h3><div class="muted">작품을 만들면 비축분, 하루 작성량, 떡밥을 관리할 수 있어요.</div><button class="btn p" data-act="new" style="margin-top:8px">새 작품 만들기</button>';return}
 sDefaults(w);
 const list=workEps(w.id);const done=list.filter(e=>e.body.replace(/\n/g,'').length>=3000).length;
 const stock=Math.max(0,done-w.pub);const per=w.days.length;
 const weeks=per?stock/per:0;
 const days=[];for(let i=13;i>=0;i--){const d=new Date();d.setDate(d.getDate()-i);days.push([today(d),d])}
 const mx=Math.max(w.goal,...days.map(([k])=>w.daily[k]||0));
 let streak=0;for(let i=0;;i++){const d=new Date();d.setDate(d.getDate()-i);const v=w.daily[today(d)]||0;if(v>0)streak++;else if(i>0)break;if(i>365)break}
 const tn=w.daily[today()]||0;
 const late=w.seeds.filter(s=>!s.done&&+s.pay&&+s.pay<=w.pub);
 box.innerHTML=`<h3>연재 관리 · ${esc(w.title)}</h3>
 <label class="f">연재 요일</label><div class="chips" id="s-days">${[1,2,3,4,5,6,0].map(d=>`<button class="chip${w.days.includes(d)?' on':''}" data-day="${d}">${DAYN[d]}</button>`).join('')}</div>
 <div class="row"><div><label class="f" for="s-pub">지금까지 공개한 회차 수</label><input type="number" id="s-pub" min="0" value="${w.pub}"></div>
 <div><label class="f" for="s-goal">하루 목표 글자 수(공백 제외)</label><input type="number" id="s-goal" min="100" step="100" value="${w.goal}"></div></div>
 <div class="sbig">
  <div class="st"><span>써 둔 회차(3,000자 이상)</span><b>${done}화</b></div>
  <div class="st"><span>비축분</span><b style="color:${stock<5?'var(--warn)':'var(--ok)'}">${stock}화</b></div>
  <div class="st"><span>비축분으로 버틸 기간</span><b>${per?(weeks>=1?weeks.toFixed(1)+'주':Math.floor(weeks*7)+'일'):'요일을 정하세요'}</b></div>
  <div class="st"><span>오늘 쓴 글자</span><b>${tn.toLocaleString()}자</b><div class="bar"><i style="width:${Math.min(100,Math.round(tn/w.goal*100))}%"></i></div></div>
  <div class="st"><span>연속 작성</span><b>${streak}일</b></div>
 </div>
 <div class="${stock<5?'warn':'muted'}">${stock<5?`비축분이 ${stock}화예요. 연재 전 10화 이상, 연재 중에도 5화 이상을 유지하면 안정적이에요.`:`좋아요. 주 ${per}회 연재라면 비축분으로 약 ${weeks.toFixed(1)}주를 버틸 수 있어요.`}${per?` 비축분을 유지하려면 일주일에 ${per}화 이상 써야 해요.`:''}</div>
 <label class="f">최근 14일 작성량</label>
 <div class="days">${days.map(([k,d])=>{const v=w.daily[k]||0;return `<div title="${k}: ${v}자"><i class="${v<w.goal?'lo':''}" style="height:${Math.round(v/mx*70)}px"></i>${d.getDate()}</div>`}).join('')}</div>
 <div class="muted" style="margin-top:4px">회차 쓰기 화면에서 쓴 글자 수가 자동으로 기록돼요. 진한 막대는 하루 목표를 채운 날.</div>
 <h3 style="margin-top:18px">떡밥 관리</h3><div class="muted">심은 떡밥과 회수할 회차를 기록하세요. 공개한 회차를 지났는데 회수하지 않은 떡밥은 경고해 드려요.</div>
 ${late.length?`<div class="warn" style="margin-top:6px">회수 예정이 지난 떡밥 ${late.length}개: ${esc(late.map(s=>s.t||'(내용 없음)').join(', '))}</div>`:''}
 <table class="arc" style="margin-top:6px"><thead><tr><th>떡밥 내용</th><th style="width:70px">심은 화</th><th style="width:70px">회수 화</th><th style="width:44px">회수</th><th style="width:36px"></th></tr></thead>
 <tbody id="s-seeds">${w.seeds.map((s,i)=>`<tr data-i="${i}"><td><input type="text" data-k="t" value="${esc(s.t)}" aria-label="떡밥 내용"></td><td><input type="text" data-k="at" value="${esc(s.at)}" aria-label="심은 화"></td><td><input type="text" data-k="pay" value="${esc(s.pay)}" aria-label="회수 화"></td><td style="text-align:center"><input type="checkbox" data-k="done"${s.done?' checked':''} aria-label="회수 완료"></td><td><button class="btn sm" data-sdel="${i}" aria-label="삭제">×</button></td></tr>`).join('')}</tbody></table>
 <button class="btn sm" id="s-add" style="margin-top:8px">+ 떡밥 추가</button>`;
}
$('#s-manage').addEventListener('click',e=>{const w=curW();if(!w)return;const b=e.target.closest('button');if(!b)return;
 if(b.dataset.day!=null){const d=+b.dataset.day;w.days=w.days.includes(d)?w.days.filter(x=>x!==d):[...w.days,d];touch();renderManage()}
 else if(b.id==='s-add'){w.seeds.push({t:'',at:'',pay:'',done:false});touch();renderManage();const r=document.querySelectorAll('#s-seeds tr');r.length&&r[r.length-1].querySelector('input').focus()}
 else if(b.dataset.sdel!=null){w.seeds.splice(+b.dataset.sdel,1);touch();renderManage()}});
$('#s-manage').addEventListener('change',e=>{const w=curW();if(!w)return;const t=e.target;
 if(t.id==='s-pub'){w.pub=Math.max(0,parseInt(t.value)||0);touch();renderManage()}
 else if(t.id==='s-goal'){w.goal=Math.max(100,parseInt(t.value)||3000);touch();renderManage()}
 else if(t.dataset.k==='done'){w.seeds[+t.closest('tr').dataset.i].done=t.checked;touch();renderManage()}});
$('#s-manage').addEventListener('input',e=>{const w=curW();const t=e.target;if(!w||!t.closest('#s-seeds')||t.type==='checkbox')return;w.seeds[+t.closest('tr').dataset.i][t.dataset.k]=t.value;touch()});

/* ---------- write ---------- */
function analyze(t){
 const lines=t.split('\n').map(s=>s.trim()).filter(Boolean);
 const withSp=t.replace(/\n/g,'').length, noSp=t.replace(/\s/g,'').length;
 const total=lines.reduce((a,l)=>a+l.length,0)||1;
 const dlg=lines.filter(l=>/^["“”'‘’「『]/.test(l)).reduce((a,l)=>a+l.length,0);
 const long=lines.filter(l=>l.length>200).length;
 return {lines,withSp,noSp,paras:lines.length,avg:lines.length?Math.round(total/lines.length):0,dlg:Math.round(dlg/total*100),long,first:lines[0]||'',last:lines[lines.length-1]||''};
}
const TARGET=5000;
function renderStats(){const e=eps[ui.e];if(!e)return;const a=analyze(e.body);
 const pct=Math.min(100,Math.round(a.withSp/TARGET*100));
 $('#stats').innerHTML=`<div class="st" style="grid-column:1/-1"><span>공백 포함</span><b>${a.withSp.toLocaleString()}자</b><div class="bar"><i style="width:${pct}%"></i></div><span>목표 약 ${TARGET.toLocaleString()}자 기준 ${pct}%</span></div>
 <div class="st"><span>공백 제외</span><b>${a.noSp.toLocaleString()}</b></div><div class="st"><span>문단 수</span><b>${a.paras}</b></div>
 <div class="st"><span>평균 문단 길이</span><b>${a.avg}자</b></div><div class="st"><span>대사 비율</span><b>${a.dlg}%</b></div>`;
 const tips=[];
 if(!a.paras){$('#tips').innerHTML='<div class="tip">원고를 쓰기 시작하면 분량·문단·절단을 점검해 드려요.</div>';return}
 tips.push(a.long?['w',`200자가 넘는 긴 문단이 ${a.long}개 있어요. 모바일에선 1~3문장으로 끊어 주세요.`]:['ok','긴 문단 없이 모바일에서 읽기 좋아요.']);
 tips.push(a.avg>120?['w','평균 문단이 길어요(120자 이상). 줄바꿈을 늘려 보세요.']:['ok',`평균 문단 ${a.avg}자 — 적당해요.`]);
 tips.push(a.first.length>80?['w','첫 문장이 길어요. 첫 줄은 짧고 강하게 시작하면 이탈이 줄어요.']:['ok','첫 문장이 짧고 읽기 쉬워요.']);
 const hook=/[?？!！…~—―]["”’」』]?$|\.\.\.["”’」』]?$/.test(a.last)||a.last.length<=30;
 tips.push(hook?['ok','마지막 문단이 짧거나 여운·질문으로 끝나요. 절단이 살아 있어요.']:['w','마지막 문단이 평범하게 끝나요. 질문·위기·반전 직전에서 끊어 보세요.']);
 if(a.withSp<TARGET*0.7)tips.push(['w',`분량이 약 ${(TARGET-a.withSp).toLocaleString()}자 더 필요해요(5,000자 기준, 플랫폼마다 다름).`]);
 else if(a.withSp>TARGET*1.4)tips.push(['w','분량이 꽤 많아요. 두 회차로 나누면 절단을 하나 더 만들 수 있어요.']);
 $('#tips').innerHTML=tips.map(([c,t])=>`<div class="tip ${c}">${esc(t)}</div>`).join('');
}
function renderWrite(){const w=curW();
 $('#write-empty').classList.toggle('hide',!!w);$('#write-ed').classList.toggle('hide',!w);if(!w)return;
 let list=workEps(w.id);if(!list.length){ui.e=addEp(w.id);list=workEps(w.id)}
 if(!eps[ui.e]||eps[ui.e].w!==w.id)ui.e=list[0].id;
 $('#eps').innerHTML=list.map((e,i)=>`<button class="ep${e.id===ui.e?' on':''}" data-e="${e.id}">${i+1}화 ${esc(e.title||'')}<small>${e.body.replace(/\n/g,'').length.toLocaleString()}자</small></button>`).join('');
 const e=eps[ui.e];
 if(document.activeElement!==$('#body'))$('#body').value=e.body;
 if(document.activeElement!==$('#ep-title'))$('#ep-title').value=e.title;
 const n=list.indexOf(e)+1, g=GM[w.genre];
 const items=n===1?[...g.ep1,...g.epcheck]:[...g.epcheck,'첫 문장에서 바로 장면 속으로 들어간다','마지막 문단을 다음 화가 궁금한 지점에서 끊었다'];
 $('#ck-h').textContent=(n===1?'1화':n+'화')+' 체크리스트 · '+g.name;
 renderCk('#ep-ck',null,items,e.ck,()=>mark('e-'+e.id));
 $('#ai-out').classList.add('hide');
 renderStats();saveUi();
}
function epLabelRefresh(){const b=document.querySelector(`.ep[data-e="${ui.e}"]`);const e=eps[ui.e];if(!b||!e)return;
 const i=workEps(e.w).indexOf(e)+1;b.innerHTML=`${i}화 ${esc(e.title||'')}<small>${e.body.replace(/\n/g,'').length.toLocaleString()}자</small>`}
let stT=null;
$('#body').addEventListener('input',()=>{const e=eps[ui.e];if(!e)return;addDaily($('#body').value.replace(/\s/g,'').length-e.body.replace(/\s/g,'').length);e.body=$('#body').value;e.t=Date.now();mark('e-'+e.id);clearTimeout(stT);stT=setTimeout(()=>{renderStats();epLabelRefresh()},250)});
$('#ep-title').addEventListener('input',()=>{const e=eps[ui.e];e.title=$('#ep-title').value;mark('e-'+e.id);epLabelRefresh()});
$('#eps').onclick=ev=>{const b=ev.target.closest('[data-e]');if(!b)return;ui.e=b.dataset.e;renderWrite()};
$('#ep-add').onclick=()=>{ui.e=addEp(ui.w);touch();renderWrite();$('#body').focus()};
$('#ep-del').onclick=()=>{const e=eps[ui.e];if(!e)return;
 confirmBox('이 회차를 삭제할까요?',`${e.title||'제목 없음'} — ${e.body.replace(/\n/g,'').length.toLocaleString()}자. 되돌릴 수 없어요.`,()=>{delete eps[e.id];mark('e-'+e.id);ui.e=null;renderWrite()})};
$('#ep-prev').onclick=()=>{const e=eps[ui.e];const a=analyze(e.body);
 openModal('모바일 미리보기',`<div class="phone">${e.title?`<p><b>${esc(e.title)}</b></p>`:''}${a.lines.map(l=>'<p>'+esc(l)+'</p>').join('')||'<p class="muted">내용이 없어요</p>'}</div>`)};
$('#ep-exp').onclick=()=>{const w=curW(),e=eps[ui.e];const n=workEps(w.id).indexOf(e)+1;
 exportText(`${w.title}_${n}화.txt`,`${w.title}\n${n}화 ${e.title||''}\n\n${e.body}\n`)};

/* AI feedback */
let aiAbort=null;
$('#ai-go').onclick=async()=>{if(!sample)return;const w=curW(),e=eps[ui.e],g=GM[w.genre];
 if(aiAbort){aiAbort.abort();return}
 const txt=e.body.trim();const out=$('#ai-out');out.classList.remove('hide');
 if(txt.length<200){out.textContent='원고가 200자 이상일 때 피드백을 받을 수 있어요.';return}
 const n=workEps(w.id).indexOf(e)+1;
 const prompt=`당신은 한국 웹소설 편집자입니다. 아래는 ${g.name} 장르 작품의 ${n}화 원고입니다.
작품 제목: ${w.title}
키워드: ${w.tropes.join(', ')||'없음'}
로그라인: ${w.log||'없음'}
작가가 노리는 후킹 유형: ${(w.hooks||[]).map(h=>HOOKS[h].n).join(', ')||'없음'}
1화가 던지는 질문: ${w.hookNote||'없음'}

이 장르에서 독자가 기대하는 것: ${g.expect.join(' / ')}
${n===1?'1화 체크리스트: '+g.ep1.join(' / '):'회차 체크리스트: '+g.epcheck.join(' / ')}
피해야 할 실수: ${g.avoid.join(' / ')}

다음 형식으로 한국어로 짧고 구체적으로 피드백하세요. 마크다운 기호 없이 일반 텍스트로 쓰세요.
[잘한 점] 2개
[장르 포인트 점검] 위 기대·체크리스트 기준으로 충족/부족을 항목별로
[후킹] 작가가 노린 후킹 유형이 원고에서 실제로 작동하는지
[절단(엔딩 훅)] 마지막 장면 평가와 더 강한 엔딩 제안 1개
[고칠 문장] 원고에서 2~3곳을 인용해 수정 예시
원고를 대신 써 주지는 말고 작가가 고칠 수 있게 방향을 주세요.

원고:
"""
${txt.slice(0,9000)}
"""`;
 aiAbort=new AbortController();const btn=$('#ai-go');btn.textContent='중지';out.textContent='읽는 중…';let acc='';
 try{const r=await sample(prompt,{signal:aiAbort.signal,onText:t=>{acc=(t.startsWith(acc)?t:acc+t);out.textContent=acc}});
  out.textContent=(r&&r.text)||acc||'응답이 비어 있어요.'}
 catch(err){const c=err&&err.code;out.textContent=c==='not_granted'?'Claude 사용이 허용되지 않았어요.':c==='rate_limited'?'잠시 후 다시 시도해 주세요(요청이 많아요).':(err&&err.name==='AbortError'?acc+'\n\n(중지됨)':'피드백을 받지 못했어요. 다시 시도해 주세요.')}
 finally{aiAbort=null;btn.textContent='피드백 받기'}
};

/* ---------- works ---------- */
function renderWorks(){const ws=Object.values(works).sort((a,b)=>b.t-a.t);
 if(mode!=='db')$('#store-note').textContent='이 브라우저에 저장돼요. 백업이 필요하면 작품 전체 내보내기를 이용하세요.';
 $('#works').innerHTML=ws.length?ws.map(w=>{const l=workEps(w.id);const ch=l.reduce((a,e)=>a+e.body.replace(/\n/g,'').length,0);const g=GM[w.genre]||GENRES[0];
  return `<div class="work${w.id===ui.w?' on':''}" style="--wc:${g.c}" data-w="${w.id}" tabindex="0"><div class="k" style="color:${g.c}">${esc(g.name)}</div><b>${esc(w.title)}</b>
  <div class="muted">${l.length}화 · ${ch.toLocaleString()}자</div><div class="muted" style="margin-top:4px">${esc(w.log||'로그라인 없음').slice(0,80)}</div>
  <div class="row" style="margin-top:10px"><button class="btn sm" data-go="plan">기획</button><button class="btn sm p" data-go="write">쓰기</button></div></div>`}).join('')
  :'<div class="card empty" style="grid-column:1/-1">아직 작품이 없어요. 장르 가이드에서 장르를 고르고 시작해 보세요.</div>';
 $('#work-tools').classList.toggle('hide',!curW());
}
$('#works').addEventListener('click',e=>{const c=e.target.closest('[data-w]');if(!c)return;ui.w=c.dataset.w;ui.e=null;saveUi();
 const g=e.target.closest('[data-go]');if(g)go(g.dataset.go);else render()});
$('#works').addEventListener('keydown',e=>{if(e.key==='Enter'){const c=e.target.closest('[data-w]');if(c){ui.w=c.dataset.w;ui.e=null;go('plan')}}});
$('#w-del').onclick=()=>{const w=curW();if(!w)return;const l=workEps(w.id);
 confirmBox('작품을 삭제할까요?',`「${w.title}」과 회차 ${l.length}개가 모두 삭제돼요. 되돌릴 수 없어요.`,()=>{l.forEach(e=>{delete eps[e.id];mark('e-'+e.id)});delete works[w.id];mark('w-'+w.id);ui.w=null;render()})};
$('#w-exp').onclick=()=>{const w=curW();if(!w)return;const g=GM[w.genre];
 const head=`${w.title}\n장르: ${g.name}\n키워드: ${w.tropes.join(', ')}\n로그라인: ${w.log}\n후킹 유형: ${(w.hooks||[]).map(h=>HOOKS[h].n).join(', ')}\n1화의 질문: ${w.hookNote||''}\n\n[인물]\n목표: ${w.want}\n결핍: ${w.lack}\n무기: ${w.power}\n상대역·라이벌: ${w.rival}\n\n[세계관]\n${w.world}\n\n[회차 설계]\n${w.arcs.map(a=>`${a.ep}화 | ${a.ev} | 훅: ${a.hook}`).join('\n')}\n`;
 const body=workEps(w.id).map((e,i)=>`\n\n==== ${i+1}화 ${e.title||''} ====\n\n${e.body}`).join('');
 exportText(`${w.title}_전체.txt`,head+body)};

/* ---------- modal / export ---------- */
function openModal(h,html){$('#m-h').textContent=h;$('#m-b').innerHTML=html;$('#modal').classList.remove('hide')}
function closeModal(){$('#modal').classList.add('hide');$('#m-b').innerHTML=''}
$('#m-x').onclick=closeModal;$('#modal').onclick=e=>{if(e.target.id==='modal')closeModal()};
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('#modal').classList.contains('hide'))closeModal()});
function confirmBox(h,msg,ok){openModal(h,`<p>${esc(msg)}</p><div class="row" style="justify-content:flex-end"><div style="flex:0 0 auto;min-width:0;display:flex;gap:6px"><button class="btn" id="c-no">취소</button><button class="btn p" id="c-ok">삭제</button></div></div>`);
 $('#c-no').onclick=closeModal;$('#c-ok').onclick=()=>{closeModal();ok()}}
async function exportText(name,text){name=name.replace(/[\\/:*?"<>|]/g,'_');
 if(dl){try{await dl.save({filename:name,data:text});setSave('내보냈어요');return}catch(e){}}
 if(!window.claude){try{const u=URL.createObjectURL(new Blob([text],{type:name.endsWith('.json')?'application/json':'text/plain;charset=utf-8'}));const a=document.createElement('a');a.href=u;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),3000);setSave('파일로 저장했어요');return}catch(e){}}
 openModal('텍스트 복사',`<div class="muted">아래 내용을 복사해 메모장 등에 붙여 넣으세요.</div><textarea id="exp-t" rows="14" style="margin-top:8px"></textarea><button class="btn p" id="exp-c" style="margin-top:8px">전체 복사</button>`);
 $('#exp-t').value=text;$('#exp-c').onclick=async()=>{const t=$('#exp-t');t.select();try{await navigator.clipboard.writeText(t.value);$('#exp-c').textContent='복사됨'}catch(e){document.execCommand&&document.execCommand('copy');$('#exp-c').textContent='선택됨 — 복사하세요'}}}

/* ---------- theme ---------- */
function setTheme(t){document.documentElement.dataset.theme=t;$('#theme').textContent=t==='dark'?'라이트':'다크';lsSet(LK+'-th',t)}
setTheme(lsGet(LK+'-th')||(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'));
$('#theme').onclick=()=>setTheme(document.documentElement.dataset.theme==='dark'?'light':'dark');

loadLocal();go(ui.view||'guide');setSave(Object.keys(works).length?'이 브라우저에 저장됨':'');
initDb();
/* ---------- backup (installed app) ---------- */
if(!window.claude){$('#backup').classList.remove('hide');
 $('#bk-save').onclick=()=>exportText('웹소설작업실_백업_'+today()+'.json',JSON.stringify({app:'webnovel-studio',v:1,works,eps}));
 $('#bk-load').onclick=()=>$('#bk-file').click();
 $('#bk-file').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;
  try{const d=JSON.parse(await f.text());if(d.app!=='webnovel-studio'||typeof d.works!=='object'||typeof d.eps!=='object')throw 0;
   let n=0;for(const[k,w]of Object.entries(d.works)){if(w&&typeof w==='object'&&w.genre&&GM[w.genre]){works[k]=Object.assign({},w,{id:k});mark('w-'+k);n++}}
   for(const[k,ep]of Object.entries(d.eps)){if(ep&&typeof ep==='object'&&typeof ep.body==='string'&&d.works[ep.w]){eps[k]=Object.assign({ck:{}},ep,{id:k});mark('e-'+k)}}
   $('#bk-msg').textContent=`작품 ${n}개를 불러왔어요.`;render()}
  catch(err){$('#bk-msg').textContent='이 파일은 웹소설 작업실 백업 파일이 아니에요.'}};
}
</script>
<!--PWA-SW-->
</body>
</html>
