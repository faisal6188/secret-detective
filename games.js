// بطولة XO، حيوان نبات جماد، ألوان شعور
const crypto=require('crypto');
const shuffle=a=>{for(let i=a.length-1;i>0;i--){const j=crypto.randomInt(i+1);[a[i],a[j]]=[a[j],a[i]]}return a};
module.exports=({run,one,roster,save,fail})=>{
const ids=r=>roster(r.code).map(p=>p.id);
/* ---------- XO ---------- */
const LINES=['012','345','678','036','147','258','048','246'];
const match=(a,b,label)=>({p:[a,b],board:Array(9).fill(null),turn:0,start:0,win:null,label});
function xoAdvance(r,s){
 const here=ids(r);
 for(const m of s.matches)if(m.win===null){if(!here.includes(m.p[0]))m.win=m.p[1];else if(!here.includes(m.p[1]))m.win=m.p[0]}
 if(s.matches.some(m=>m.win===null))return save(r,s,'play');
 const lose=m=>m.p.find(x=>x!==m.win);
 if(s.round===1&&s.matches.length===2){const[a,b]=s.matches;s.round=2;s.matches=[match(a.win,b.win,'النهائي: الأول والثاني'),match(lose(a),lose(b),'الثالث والرابع')];return xoAdvance(r,s)}
 s.places=s.matches.flatMap(m=>[m.win,lose(m)]);save(r,s,'done')}
/* ---------- حيوان نبات جماد ---------- */
const CATS=['اسم','حيوان','نبات','جماد','بلاد'],LETTERS='أبتجحخدرزسشصطعغفقكلمنهوي';
const key=t=>String(t||'').trim().replace(/[\u064B-\u0652\s]/g,'').replace(/[أإآ]/g,'ا').replace(/ة$/,'ه').replace(/ى$/,'ي');
const forms=t=>{const k=key(t);return k.startsWith('ال')&&k.length>3?[k,k.slice(2)]:[k]};
// في القاموس نحذف «ال» فقط إذا كانت أداة تعريف (ليست همزة مثل ألمانيا)
const entries=w=>String(w).startsWith('ال')?forms(w):[key(w)];
const base=CATS.map(c=>new Set(require('./words.js')[c].flatMap(entries)));
// الصيغة المقبولة: تبدأ بالحرف وموجودة في القاعدة
const found=(t,l,c)=>forms(t).find(f=>f.length>1&&f[0]===key(l)&&(base[c].has(f)||!!one('SELECT 1 FROM words WHERE cat=? AND word=?',c,f)));
const newRound=s=>{const left=[...LETTERS].filter(l=>!s.used.includes(l));s.letter=left[crypto.randomInt(left.length)];s.used.push(s.letter);s.ans={};s.done=[];s.no=[];s.yes=[]};
const match_=(s,id,c)=>{const t=s.ans[id]?.[c],k=id+':'+c;if(!t||s.no.includes(k))return;return found(t,s.letter,c)||(s.yes.includes(k)?key(t):undefined)};
function points(r,s){const out={},people=ids(r);for(const id of people)out[id]=CATS.map((_,c)=>{const m=match_(s,id,c);if(!m)return 0;
  return people.some(o=>o!==id&&match_(s,o,c)===m)?5:10});return out}
const wordsCheck=(r,s)=>save(r,s,ids(r).every(i=>s.done.includes(i))?'review':'write');
/* ---------- ألوان شعور ---------- */
const COLORS=['r','g','b','y'];
const deck=()=>{const d=[];for(const c of COLORS){d.push({c,v:'0'});for(const v of ['1','2','3','4','5','6','7','8','9','⊘','⇄','+2'])d.push({c,v},{c,v})}for(let i=0;i<4;i++)d.push({c:'w',v:'★'},{c:'w',v:'+4'});return shuffle(d)};
const fits=(s,k)=>k.c==='w'||k.c===s.color||k.v===s.pile.at(-1).v;
function take(s,id,n){for(let i=0;i<n;i++){if(!s.deck.length){if(s.pile.length<2)return;const top=s.pile.pop();s.deck=shuffle(s.pile);s.pile=[top]}s.hands[id].push(s.deck.pop())}}
const nextId=(s,k=1)=>{const n=s.order.length;return s.order[((s.order.indexOf(s.turn)+s.dir*k)%n+n)%n]};
/* ---------- */
return{
 start(r){const p=ids(r);
  if(r.game==='xo'){if(p.length!==2&&p.length!==4)fail('بطولة XO تحتاج لاعبين أو 4 لاعبين');shuffle(p);
   const m=p.length===4?[match(p[0],p[1],'المباراة الأولى'),match(p[2],p[3],'المباراة الثانية')]:[match(p[0],p[1],'المباراة')];
   return save(r,{round:1,matches:m,names:Object.fromEntries(roster(r.code).map(x=>[x.id,x.name]))},'play',1)}
  if(p.length<2)fail('تحتاج لاعبين على الأقل');
  run('UPDATE players SET score=0 WHERE room=?',r.code);
  if(r.game==='words'){const s={used:[],total:5};newRound(s);return save(r,s,'write',1)}
  const s={deck:deck(),hands:{},order:shuffle(p),dir:1,drew:false,last:''};
  for(const id of s.order){s.hands[id]=[];s.pile=s.pile||[];take(s,id,7)}
  const i=s.deck.findIndex(k=>/^\d$/.test(k.v));s.pile=s.deck.splice(i,1);s.color=s.pile[0].c;s.turn=s.order[0];save(r,s,'play',1)},
 act(r,p,b,s){
  if(r.game==='xo'){if(b.type!=='move'||r.status!=='play')return;
   const m=s.matches.find(m=>m.win===null&&m.p.includes(p.id));if(!m||m.p[m.turn]!==p.id||!Number.isInteger(b.cell)||m.board[b.cell]!==null)fail('ليس دورك');
   m.board[b.cell]=m.turn;
   if(LINES.some(l=>[...l].every(i=>m.board[i]===m.turn)))m.win=p.id;
   else if(m.board.every(x=>x!==null)){m.board=Array(9).fill(null);m.start^=1;m.turn=m.start;m.draws=(m.draws||0)+1}
   else m.turn^=1;
   return xoAdvance(r,s)}
  if(r.game==='words'){
   if((b.type==='draft'||b.type==='submit')&&r.status==='write'&&b.n===r.idx&&!s.done.includes(p.id)){
    s.ans[p.id]=CATS.map((_,i)=>String(b.words?.[i]||'').slice(0,20));if(b.type==='submit')s.done.push(p.id);return b.type==='submit'?wordsCheck(r,s):save(r,s,'write')}
   if(!p.host||b.n!==r.idx)return;
   if(b.type==='stop'&&r.status==='write')return save(r,s,'review');
   if(b.type==='reject'&&r.status==='review'){const k=b.id+':'+b.cat,ok=!!match_(s,+b.id,b.cat);if(!s.ans[b.id]?.[b.cat])return;
    s.no=s.no.filter(x=>x!==k);s.yes=s.yes.filter(x=>x!==k);(ok?s.no:s.yes).push(k);return save(r,s,'review')}
   if(b.type==='next'&&r.status==='review'){for(const[id,x]of Object.entries(points(r,s)))run('UPDATE players SET score=score+? WHERE id=?',x.reduce((a,c)=>a+c,0),+id);
    if(r.idx>=s.total)return save(r,s,'done');newRound(s);return save(r,s,'write',r.idx+1)}
   return}
  if(r.status!=='play')return;
  if(s.turn!==p.id)fail('ليس دورك');
  const hand=s.hands[p.id];
  if(b.type==='draw'&&!s.drew){take(s,p.id,1);s.drew=true;s.last=`${p.name} سحب ورقة`;return save(r,s,'play')}
  if(b.type==='pass'&&s.drew){s.drew=false;s.turn=nextId(s);return save(r,s,'play')}
  if(b.type!=='card')return;
  const k=hand[b.i];if(!k||k.c!==b.c||k.v!==b.v||!fits(s,k))fail('الورقة ما تنلعب الحين');
  if(k.c==='w'&&!COLORS.includes(b.color))fail('اختر لوناً');
  hand.splice(b.i,1);s.pile.push(k);s.color=k.c==='w'?b.color:k.c;s.drew=false;s.last=`${p.name} لعب ورقة`;
  if(!hand.length){s.winner=p.name;return save(r,s,'done')}
  let step=1;
  if(k.v==='⇄'){s.dir*=-1;if(s.order.length===2)step=2}
  if(k.v==='⊘')step=2;
  if(k.v==='+2'||k.v==='+4'){take(s,nextId(s),+k.v[1]);step=2}
  s.turn=nextId(s,step);save(r,s,'play')},
 leave(r,p,s){
  if(r.status==='lobby'||r.status==='done')return;
  if(r.game==='xo')return xoAdvance(r,s);
  if(r.game==='words'){delete s.ans[p.id];return r.status==='write'&&ids(r).length?wordsCheck(r,s):save(r,s,r.status)}
  if(s.turn===p.id){s.turn=nextId(s);s.drew=false}
  s.order=s.order.filter(x=>x!==p.id);s.deck.unshift(...(s.hands[p.id]||[]));delete s.hands[p.id];
  if(s.order.length<2){s.winner=roster(r.code)[0]?.name;return save(r,s,'done')}save(r,s,'play')},
 view(r,p,s,players){
  const v={game:r.game,code:r.code,status:r.status,n:r.idx,host:!!p.host,me:p.id,players};
  if(r.status==='lobby')return v;
  if(r.game==='xo')return{...v,round:s.round,matches:s.matches,names:s.names,places:s.places};
  if(r.game==='words'){Object.assign(v,{letter:s.letter,total:s.total,cats:CATS,finished:s.done.length,sent:s.done.includes(p.id),mine:s.ans[p.id]||[]});
   if(r.status==='review'){const pts=points(r,s);v.table=players.map(x=>({id:x.id,name:x.name,words:CATS.map((_,i)=>s.ans[x.id]?.[i]||''),points:pts[x.id],ok:CATS.map((_,i)=>pts[x.id][i]>0),score:x.score+pts[x.id].reduce((a,c)=>a+c,0)})).sort((a,b)=>b.score-a.score)}return v}
  return{...v,hand:s.hands[p.id]||[],top:s.pile.at(-1),color:s.color,turn:s.turn,drew:s.drew,last:s.last,winner:s.winner,
   counts:Object.fromEntries(s.order.map(i=>[i,s.hands[i].length])),order:s.order}}
}};
