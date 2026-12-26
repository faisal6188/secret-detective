const http=require('http'),fs=require('fs'),crypto=require('crypto'),{DatabaseSync}=require('node:sqlite');
const ADMIN=process.env.ADMIN_PASSWORD;
if(!ADMIN||ADMIN.length<10){console.error('عيّن ADMIN_PASSWORD (10 أحرف على الأقل)');process.exit(1)}
const db=new DatabaseSync(process.env.DB_PATH||'game.db');
db.exec(`CREATE TABLE IF NOT EXISTS cases(id INTEGER PRIMARY KEY,data TEXT);
CREATE TABLE IF NOT EXISTS rooms(code TEXT PRIMARY KEY,status TEXT,idx INTEGER,cases TEXT,created INTEGER);
CREATE TABLE IF NOT EXISTS players(id INTEGER PRIMARY KEY,room TEXT,name TEXT,token TEXT UNIQUE,host INTEGER,score INTEGER DEFAULT 0,UNIQUE(room,name));
CREATE TABLE IF NOT EXISTS answers(room TEXT,idx INTEGER,player INTEGER,choice INTEGER,PRIMARY KEY(room,idx,player));
CREATE TABLE IF NOT EXISTS codes(code TEXT PRIMARY KEY,uses INTEGER,active INTEGER DEFAULT 1);`);
const q=(s,...a)=>db.prepare(s).all(...a),one=(s,...a)=>db.prepare(s).get(...a),run=(s,...a)=>db.prepare(s).run(...a);
for(const t of ['rooms','codes'])if(!q(`PRAGMA table_info(${t})`).some(c=>c.name==='game'))db.exec(`ALTER TABLE ${t} ADD COLUMN game TEXT DEFAULT 'detective'`);
if(!q('PRAGMA table_info(codes)').some(c=>c.name==='device'))db.exec('ALTER TABLE codes ADD COLUMN device TEXT');
db.exec('CREATE TABLE IF NOT EXISTS words(cat INTEGER,word TEXT,PRIMARY KEY(cat,word))');
const GAMES={detective:10,mafia:10,xo:4,words:10,cards:8};
if(!one('SELECT 1 FROM cases'))for(const c of require('./cases.json'))run('INSERT INTO cases(data) VALUES(?)',JSON.stringify(c));
const rand=n=>Array.from({length:n},()=>'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[crypto.randomInt(32)]).join('');
const fail=(m,s=400)=>{throw Object.assign(new Error(m),{s})};
const hits=new Map();setInterval(()=>hits.clear(),600000);
const ip=r=>process.env.TRUST_PROXY?String(r.headers['x-forwarded-for']||'').split(',').pop().trim():r.socket.remoteAddress;
const guard=r=>{if(hits.get(ip(r))>20)fail('محاولات كثيرة، حاول بعد قليل',429)},miss=(r,m,s)=>{hits.set(ip(r),(hits.get(ip(r))||0)+1);fail(m,s)};
const streams=new Set();
const save=(r,s,status,idx=r.idx)=>run('UPDATE rooms SET cases=?,status=?,idx=? WHERE code=?',JSON.stringify(s),status,idx,r.code);
const roster=room=>q('SELECT id,name,host FROM players WHERE room=? ORDER BY id',room);
const living=(r,s)=>roster(r.code).filter(p=>s.roles[p.id]&&!s.dead.includes(p.id));
const top=a=>{const n={};a.forEach(x=>n[x]=(n[x]||0)+1);const m=Math.max(0,...Object.values(n));return Object.keys(n).filter(k=>n[k]===m).map(Number)};
function judge(r,s,next,idx){const a=living(r,s),m=a.filter(p=>s.roles[p.id]==='مافيا').length;
 s.picks={};if(!m)s.winner='المواطنون';else if(m>=a.length-m)s.winner='المافيا';save(r,s,s.winner?'done':next,idx)}
function step(r,s){const a=living(r,s),name=id=>a.find(p=>p.id===id)?.name;
 if(r.status==='night'){const by=role=>a.filter(p=>s.roles[p.id]===role).map(p=>s.picks[p.id]).filter(x=>name(x));
  const t=top(by('مافيا')),v=t.length?t[crypto.randomInt(t.length)]:0,dies=v&&v!==by('الطبيب')[0];
  s.news=dies?`قُتل ${name(v)} في الليل`:'مرّت الليلة بسلام';if(dies)s.dead.push(v);judge(r,s,'day',r.idx)}
 else{const t=top(a.map(p=>s.picks[p.id]).filter(x=>name(x)));
  if(t.length===1){s.news=`خرج ${name(t[0])} بالتصويت`;s.dead.push(t[0])}else s.news='تعادلت الأصوات ولم يخرج أحد';
  s.note={};judge(r,s,'night',r.idx+1)}}
const complete=r=>{const s=JSON.parse(r.cases);if((r.status==='night'||r.status==='vote')&&living(r,s).every(p=>s.picks[p.id]))step(r,s)};
function mafiaView(r,p){const s=r.status==='lobby'?{roles:{},dead:[],picks:{},note:{}}:JSON.parse(r.cases),me=s.roles[p.id];
 return{game:'mafia',code:r.code,status:r.status,n:r.idx,host:!!p.host,me:p.id,role:me,alive:!s.dead.includes(p.id),news:s.news,winner:s.winner,mafias:s.mafias,note:s.note?.[p.id],picked:s.picks[p.id],
 players:roster(r.code).map(x=>({id:x.id,name:x.name,dead:s.dead.includes(x.id),done:!!s.picks[x.id],role:r.status==='done'||(me==='مافيا'&&s.roles[x.id]==='مافيا')?s.roles[x.id]:undefined}))}}
function mafiaAct(r,p,b){const all=roster(r.code);
 if(b.type==='pick'){const s=JSON.parse(r.cases),a=living(r,s);
  if(!['night','vote'].includes(r.status)||b.n!==r.idx||b.phase!==r.status||s.picks[p.id]||!a.some(x=>x.id===p.id)||!a.some(x=>x.id===b.target))fail('لا يمكن الاختيار الآن');
  s.picks[p.id]=b.target;if(r.status==='night'&&s.roles[p.id]==='المحقق')s.note[p.id]=`${a.find(x=>x.id===b.target).name} ${s.roles[b.target]==='مافيا'?'من المافيا':'ليس من المافيا'}`;
  save(r,s,r.status);return complete(one('SELECT * FROM rooms WHERE code=?',r.code))}
 if(!p.host)fail('لصاحب الجلسة فقط',403);
 if(b.type==='start'&&r.status==='lobby'){if(all.length<5)fail('المافيا تحتاج 5 لاعبين على الأقل');
  const mafias=all.length>=7?2:1,roles=[...Array(mafias).fill('مافيا'),'الطبيب','المحقق'];while(roles.length<all.length)roles.push('مواطن');
  for(let i=roles.length-1;i>0;i--){const j=crypto.randomInt(i+1);[roles[i],roles[j]]=[roles[j],roles[i]]}
  save(r,{mafias,roles:Object.fromEntries(all.map((x,i)=>[x.id,roles[i]])),dead:[],picks:{},note:{}},'role',1)}
 else if(b.type==='next'&&b.phase===r.status){const s=JSON.parse(r.cases||'{}');
  if(r.status==='role')save(r,s,'night');else if(r.status==='day')save(r,s,'vote');else if(r.status==='night'||r.status==='vote')step(r,s)}}
const extra=require('./games.js')({run,one,roster,save,fail});
function view(p){
 const r=one('SELECT * FROM rooms WHERE code=?',p.room);if(r.game==='mafia')return mafiaView(r,p);
 if(r.game!=='detective')return extra.view(r,p,JSON.parse(r.cases),q('SELECT id,name,score FROM players WHERE room=? ORDER BY score DESC,id',r.code));
 const list=JSON.parse(r.cases),c=list[r.idx];
 const ans=q('SELECT player,choice FROM answers WHERE room=? AND idx=?',r.code,r.idx),show=r.status==='reveal';
 const v={code:r.code,status:r.status,n:r.idx+1,total:list.length,host:!!p.host,
  players:q('SELECT id,name,score FROM players WHERE room=? ORDER BY score DESC,id',r.code).map(x=>({name:x.name,score:x.score,done:ans.some(a=>a.player===x.id),right:show?ans.some(a=>a.player===x.id&&a.choice===c.answer):undefined}))};
 if(c&&(r.status==='play'||show)){const{answer,solution,free,...pub}=c;v.case=pub;v.mine=ans.find(a=>a.player===p.id)?.choice;if(show)Object.assign(v,{answer,solution})}
 return v}
const push=room=>{for(const s of streams)if(s.p.room===room)s.res.write(`data: ${JSON.stringify(view(one('SELECT * FROM players WHERE id=?',s.p.id)))}\n\n`)};
function reveal(r){
 const c=JSON.parse(r.cases)[r.idx];
 if(!run("UPDATE rooms SET status='reveal' WHERE code=? AND status='play'",r.code).changes)return;
 run('UPDATE players SET score=score+10 WHERE id IN(SELECT player FROM answers WHERE room=? AND idx=? AND choice=?)',r.code,r.idx,c.answer)}
function addPlayer(room,name){
 name=String(name||'').trim().slice(0,20);if(!name)fail('اكتب اسمك');
 if(one('SELECT 1 FROM players WHERE room=? AND name=?',room,name))fail('الاسم مستخدم في الغرفة');
 const token=crypto.randomUUID();run('INSERT INTO players(room,name,token,host) VALUES(?,?,?,?)',room,name,token,one('SELECT 1 FROM players WHERE room=?',room)?0:1);return{token}}
const api={
 create(b,req){guard(req);
  if(!String(b.name||'').trim())fail('اكتب اسمك');
  const game=Object.hasOwn(GAMES,b.game)?b.game:'detective',device=String(b.device||'').slice(0,64),key=String(b.key||'').trim().toUpperCase();
  const owned=key&&one('SELECT * FROM codes WHERE code=? AND active=1 AND game=?',key,game);
  if(key&&!owned)miss(req,'كود المنتج غير صالح لهذه اللعبة');
  if(key&&!device)fail('حدّث الصفحة وحاول مرة ثانية');
  if(owned&&owned.device&&owned.device!==device)miss(req,'هذا الكود مربوط بجهاز ثاني، تواصل مع المتجر');
  const open=(list)=>{let code;do code=rand(6);while(one('SELECT 1 FROM rooms WHERE code=?',code));
   run("INSERT INTO rooms(code,status,idx,cases,created,game) VALUES(?,'lobby',0,?,?,?)",code,JSON.stringify(list),Date.now(),game);const out=addPlayer(code,b.name);if(key)run('UPDATE codes SET device=? WHERE code=?',device,key);return out};
  if(game!=='detective'){if(!key)fail('أدخل كود المنتج');return open({})}
  if(![3,5,10,15,20].includes(b.count))fail('عدد غير صحيح');
  const pool=q('SELECT data FROM cases').map(x=>JSON.parse(x.data)).filter(c=>(key||c.free)&&(!b.level||c.level===b.level));
  if(pool.length<b.count)fail(`المتاح حالياً ${pool.length} قضية فقط بهذا الاختيار`);
  for(let i=pool.length-1;i>0;i--){const j=crypto.randomInt(i+1);[pool[i],pool[j]]=[pool[j],pool[i]]}
  const list=pool.slice(0,b.count);
  return open(list)},
 join(b,req){guard(req);const r=one('SELECT * FROM rooms WHERE code=?',String(b.code||'').trim().toUpperCase());
  if(!r)miss(req,'لا توجد جلسة بهذا الرمز');if(r.status!=='lobby')fail('بدأت اللعبة بالفعل');
  if(one('SELECT COUNT(*) n FROM players WHERE room=?',r.code).n>=GAMES[r.game])fail('الغرفة ممتلئة');return addPlayer(r.code,b.name)},
 act(b){const p=one('SELECT * FROM players WHERE token=?',String(b.token));if(!p)fail('انتهت الجلسة',401);
  const r=one('SELECT * FROM rooms WHERE code=?',p.room),list=JSON.parse(r.cases),count=()=>one('SELECT COUNT(*) n FROM players WHERE room=?',r.code).n;
  if(b.type==='answer'){
   if(r.status!=='play'||b.n!==r.idx+1||!Number.isInteger(b.choice)||!list[r.idx].suspects[b.choice])fail('لا يمكن الإجابة الآن');
   run('INSERT OR IGNORE INTO answers VALUES(?,?,?,?)',r.code,r.idx,p.id,b.choice);
   if(one('SELECT COUNT(*) n FROM answers WHERE room=? AND idx=?',r.code,r.idx).n>=count())reveal(r)}
  else if(b.type==='leave'){
   for(const s of streams)if(s.p.id===p.id){streams.delete(s);s.res.end()}
   run('DELETE FROM answers WHERE room=? AND player=?',r.code,p.id);run('DELETE FROM players WHERE id=?',p.id);
   if(p.host)run('UPDATE players SET host=1 WHERE id=(SELECT MIN(id) FROM players WHERE room=?)',r.code);
   if(!['detective','mafia'].includes(r.game))extra.leave(r,p,list);
   if(r.game==='mafia'&&!['lobby','done'].includes(r.status)){const m=JSON.parse(r.cases);delete m.roles[p.id];const left=living(r,m),k=left.filter(x=>m.roles[x.id]==='مافيا').length;if(!k||k>=left.length-k){m.winner=k?'المافيا':'المواطنون';save(r,m,'done')}else{save(r,m,r.status);complete(one('SELECT * FROM rooms WHERE code=?',r.code))}}
   if(r.game==='detective'&&r.status==='play'&&count()&&one('SELECT COUNT(*) n FROM answers WHERE room=? AND idx=?',r.code,r.idx).n>=count())reveal(r)}
  else if(r.game==='mafia')mafiaAct(r,p,b);
  else if(r.game!=='detective'){
   if(b.type==='start'||b.type==='again'){if(!p.host)fail('لصاحب الجلسة فقط',403);
    if(b.type==='start'&&r.status==='lobby')extra.start(r);if(b.type==='again'&&r.status==='done')save(r,{},'lobby',0)}
   else{extra.act(r,p,b,list);if(b.type==='draft')return{}}}
  else{if(!p.host)fail('لصاحب الجلسة فقط',403);
   if(b.type==='start'&&r.status==='lobby'){if(count()<2)fail('تحتاج لاعبين على الأقل');run("UPDATE rooms SET status='play' WHERE code=?",r.code)}
   if(b.type==='reveal')reveal(r);
   if(b.type==='next'&&r.status==='reveal'){const end=r.idx+1>=list.length;run('UPDATE rooms SET status=?,idx=? WHERE code=?',end?'done':'play',end?r.idx:r.idx+1,r.code)}}
  push(r.code);return{}},
 check(b){return{ok:!!one('SELECT 1 FROM players WHERE token=?',String(b.token))}},
 admin(b,req){guard(req);const h=s=>crypto.createHash('sha256').update(String(s)).digest();
  if(!crypto.timingSafeEqual(h(b.password),h(ADMIN)))miss(req,'كلمة المرور خاطئة',401);
  if(b.op==='save'){const c=b.case||{};
   if(!c.title||!c.story||!['سهل','متوسط','صعب'].includes(c.level)||!Array.isArray(c.clues)||!(c.suspects?.length>1)||!c.suspects[c.answer]||!c.solution)fail('بيانات القضية ناقصة');
   b.id?run('UPDATE cases SET data=? WHERE id=?',JSON.stringify(c),b.id):run('INSERT INTO cases(data) VALUES(?)',JSON.stringify(c))}
  if(b.op==='delete')run('DELETE FROM cases WHERE id=?',b.id);
  if(b.op==='newcode')run('INSERT INTO codes(code,uses,game) VALUES(?,0,?)',rand(10),Object.hasOwn(GAMES,b.game)?b.game:'detective');
  if(b.op==='words'){if(![0,1,2,3,4].includes(b.cat))fail('فئة غير صحيحة');
   for(const w of String(b.text||'').split(/[\n،,]+/)){const k=w.trim().replace(/[\u064B-\u0652\s]/g,'').replace(/[أإآ]/g,'ا').replace(/ة$/,'ه').replace(/ى$/,'ي');if(k.length>1&&k.length<=20)run('INSERT OR IGNORE INTO words VALUES(?,?)',b.cat,k)}}
  if(b.op==='unbind')run('UPDATE codes SET device=NULL WHERE code=?',b.code);
  if(b.op==='revoke')run('UPDATE codes SET active=0 WHERE code=?',b.code);
  return{cases:q('SELECT * FROM cases').map(x=>({id:x.id,...JSON.parse(x.data)})),codes:q('SELECT * FROM codes'),sessions:one('SELECT COUNT(*) n FROM rooms').n,players:one('SELECT COUNT(*) n FROM players').n,words:one('SELECT COUNT(*) n FROM words').n}}};
http.createServer((req,res)=>{
 const u=new URL(req.url,'http://x');
 if(u.pathname==='/events'){const p=one('SELECT * FROM players WHERE token=?',u.searchParams.get('token')||'');
  if(!p){res.writeHead(401);return res.end()}
  res.writeHead(200,{'content-type':'text/event-stream','cache-control':'no-cache','x-accel-buffering':'no'});
  const s={p,res};streams.add(s);const t=setInterval(()=>res.write(':\n\n'),20000);
  req.on('close',()=>{clearInterval(t);streams.delete(s)});return push(p.room)}
 const fn=u.pathname.slice(5);
 if(req.method==='POST'&&u.pathname.startsWith('/api/')&&Object.hasOwn(api,fn)){let d='';
  req.on('data',x=>{d+=x;if(d.length>50000)req.destroy()});
  return req.on('end',()=>{let s=200,o;try{o=api[fn](JSON.parse(d),req)}catch(e){s=e.s||400;o={error:e.s?e.message:'طلب غير صالح'}}res.writeHead(s,{'content-type':'application/json'});res.end(JSON.stringify(o))})}
 const f={'/':'index.html','/admin':'admin.html','/style.css':'style.css','/play.js':'play.js'}[u.pathname];
 if(!f){res.writeHead(404);return res.end()}
 res.writeHead(200,{'content-type':({css:'text/css',js:'text/javascript'}[f.split('.').pop()]||'text/html')+';charset=utf-8'});res.end(fs.readFileSync(__dirname+'/'+f))
}).listen(process.env.PORT||3000,()=>console.log('http://localhost:'+(process.env.PORT||3000)));
