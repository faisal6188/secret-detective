function bubbles(){for(let i=0;i<14;i++){const b=document.createElement('i'),s=20+Math.random()*110;b.className='bubble';
 b.style.cssText=`width:${s}px;height:${s}px;right:${Math.random()*100}vw;top:${Math.random()*100}vh;animation-duration:${7+Math.random()*9}s;animation-delay:-${Math.random()*12}s;--x:${Math.random()*60-30}px;--y:${-20-Math.random()*70}px`;document.body.append(b)}}
const COLOR={r:'أحمر',g:'أخضر',b:'أزرق',y:'ذهبي',w:''};
let drafts={},timer,wild=null,cur;
const send=(type,x)=>act(type,x).catch(()=>{});
const words=()=>cur.cats.map((_,i)=>$('w'+i)?.value||'');
const typing=()=>{clearTimeout(timer);const n=cur.n;timer=setTimeout(()=>send('draft',{n,words:words()}),400)};
const submit=()=>{clearTimeout(timer);send('submit',{n:cur.n,words:words()})};
const play=i=>{const k=cur.hand[i];if(k.c==='w'){wild=i;return extra(cur)}send('card',{i,c:k.c,v:k.v})};
const choose=color=>{const i=wild,k=cur.hand[i];wild=null;send('card',{i,c:k.c,v:k.v,color})};
function extra(s){cur=s;const[icon,title]=INFO[s.game],me=s.me,who=id=>e(s.names?.[id]??s.players.find(p=>p.id===id)?.name??'');
 const head=`<div class="orb big"><span>${icon}</span></div><h1>${title}</h1>`,again=(s.host?`<button onclick="send('again')">العب مرة ثانية</button>`:'')+`<button class=alt onclick="leave()">الصفحة الرئيسية</button>`;
 const ranks=()=>list(s,(p,i)=>`${['🥇','🥈','🥉'][i]||i+1} ${e(p.name)} — ${p.score} نقطة`);
 if(s.status==='lobby')return paint(head+`<p>كود الجلسة</p><div class=code>${s.code}</div><button class=alt onclick="share('${s.code}')">📤 شارك الدعوة</button>${list(s,p=>e(p.name))}`+(s.host?`<button onclick="act('start')" ${(s.game==='xo'?[2,4].includes(s.players.length):s.players.length>1)?'':'disabled'}>ابدأ اللعبة</button>`:'<p>بانتظار صاحب الجلسة</p>'),s);
 if(s.game==='xo'){
  if(s.status==='done')return paint(head+`<h2>البطل: ${who(s.places[0])}</h2><ul>${s.places.map((id,i)=>`<li>${['🥇 الأول','🥈 الثاني','🥉 الثالث','🎖️ الرابع'][i]}: ${who(id)}</li>`).join('')}</ul>${again}`,s);
  const mine=m=>m.p.includes(me);
  return paint(`<h1>بطولة XO</h1>`+[...s.matches].sort((a,b)=>mine(b)-mine(a)).map(m=>{const turn=m.p[m.turn],can=m.win===null&&turn===me;
   return`<h2>${m.label}</h2><p>✕ ${who(m.p[0])} ضد ○ ${who(m.p[1])}</p><div class="xo ${mine(m)?'':'small'}">${m.board.map((c,i)=>`<button class="cell ${c===null?'':'m'+c}" ${can&&c===null?`onclick="send('move',{cell:${i}})"`:'disabled'}>${c===null?'':c?'○':'✕'}</button>`).join('')}</div><p class=${can?'turn':''}>${m.win!==null?`فاز ${who(m.win)}`:can?'دورك!':`دور ${who(turn)}`}${m.draws&&m.win===null?' (تعادل، جولة جديدة)':''}</p>`}).join(''),s)}
 if(s.game==='words'){
  if(s.status==='done')return paint(head+`<h2>انتهت اللعبة</h2>${ranks()}${again}`,s);
  const top=`<p>الجولة ${s.n} من ${s.total}</p><div class="orb big"><span>${s.letter}</span></div>`;
  if(s.status==='write'){
   const k='write'+s.n;
   if(!s.sent&&last===k&&$('w0')){$('done').textContent=s.finished;return}
   paint(top+(s.sent?`<p>تم الإرسال ✓ بانتظار الباقين</p>`:s.cats.map((c,i)=>`<input id=w${i} maxlength=20 placeholder="${c}" value="${e(s.mine[i]||'')}" oninput="typing()">`).join('')+`<button onclick="submit()">خلصت ✋</button>`)+`<p>خلّص <b id=done>${s.finished}</b> من ${s.players.length}</p>`+(s.host?`<button class=alt onclick="confirm('توقف الجولة للجميع؟')&&send('stop',{n:${s.n}})">وقّف الجولة</button>`:''),s,k);return}
  const board='<h2>🏆 الترتيب</h2><ul>'+s.table.map((t,i)=>`<li>${['🥇','🥈','🥉'][i]||i+1} ${e(t.name)} <em>${t.score}</em></li>`).join('')+'</ul>';
  return paint(top+board+(s.host?`<p>اضغط على أي كلمة عشان تقبلها أو ترفضها</p>`:'')+s.cats.map((c,i)=>`<h2>${c}</h2><ul>${s.table.map(t=>`<li ${s.host?`onclick="send('reject',{n:${s.n},id:${t.id},cat:${i}})"`:''}>${t.ok[i]?'✅':'❌'} <b>${e(t.name)}:</b> ${e(t.words[i])||'—'} <em>${t.points[i]}</em></li>`).join('')}</ul>`).join('')+(s.host?`<button onclick="send('next',{n:${s.n}})">${s.n<s.total?'الجولة التالية':'النتيجة النهائية'}</button>`:''),s)}
 if(s.status==='done')return paint(head+`<h2>الفائز: ${e(s.winner)}</h2>${again}`,s);
 const my=s.turn===me,face=(k,cl='')=>`<span class="card ${k.c} ${cl}">${k.v}</span>`;
 if(!my)wild=null;
 paint(`<h1>ألوان شعور</h1><ul>${s.order.map(id=>`<li class=${id===s.turn?'turn':''}>${who(id)} — ${s.counts[id]} أوراق${s.counts[id]===1?' ⚠️':''}</li>`).join('')}</ul><p>${e(s.last)}</p>${face(s.top,'top')}<p>اللون المطلوب: <b class="dot ${s.color}">${COLOR[s.color]}</b></p><h2 class=${my?'turn':''}>${my?'دورك!':'دور '+who(s.turn)}</h2>`+
  (wild!==null?`<p>اختر اللون</p><div class=hand>${['r','g','b','y'].map(c=>`<button class="card ${c}" onclick="choose('${c}')">${COLOR[c]}</button>`).join('')}</div>`:
  `<div class=hand>${s.hand.map((k,i)=>{const ok=my&&(k.c==='w'||k.c===s.color||k.v===s.top.v);return`<button class="card ${k.c} ${ok?'ok':''}" ${ok?`onclick="play(${i})"`:'disabled'}>${k.v}</button>`}).join('')}</div>`+(my?(s.drew?`<button class=alt onclick="send('pass')">مرّر الدور</button>`:`<button class=alt onclick="send('draw')">اسحب ورقة</button>`):'')),s)}
