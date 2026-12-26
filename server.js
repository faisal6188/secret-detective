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
if(!one('SELECT 1 FROM cases'))for(const c of require('./cases.json'))run('INSERT INTO cases(data) VALUES(?)',JSON.stringify(c));
const rand=n=>Array.from({length:n},()=>'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[crypto.randomInt(32)]).join('');
const fail=(m,s=400)=>{throw Object.assign(new Error(m),{s})};
const hits=new Map();setInterval(()=>hits.clear(),600000);
const ip=r=>process.env.TRUST_PROXY?String(r.headers['x-forwarded-for']||'').split(',').pop().trim():r.socket.remoteAddress;
const guard=r=>{if(hits.get(ip(r))>20)fail('محاولات كثيرة، حاول بعد قليل',429)},miss=(r,m,s)=>{hits.set(ip(r),(hits.get(ip(r))||0)+1);fail(m,s)};
const streams=new Set();
function view(p){
 const r=one('SELECT * FROM rooms WHERE code=?',p.room),list=JSON.parse(r.cases),c=list[r.idx];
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
  if(![3,5,10,15,20].includes(b.count))fail('عدد غير صحيح');
  if(!String(b.name||'').trim())fail('اكتب اسمك');
  const key=String(b.key||'').trim().toUpperCase();
  if(key&&!one('SELECT 1 FROM codes WHERE code=? AND active=1 AND uses>0',key))miss(req,'رمز الشراء غير صالح');
  const pool=q('SELECT data FROM cases').map(x=>JSON.parse(x.data)).filter(c=>(key||c.free)&&(!b.level||c.level===b.level));
  if(pool.length<b.count)fail(`المتاح حالياً ${pool.length} قضية فقط بهذا الاختيار`);
  for(let i=pool.length-1;i>0;i--){const j=crypto.randomInt(i+1);[pool[i],pool[j]]=[pool[j],pool[i]]}
  const list=pool.slice(0,b.count);
  if(list.some(c=>!c.free))run('UPDATE codes SET uses=uses-1 WHERE code=?',key);
  let code;do code=rand(6);while(one('SELECT 1 FROM rooms WHERE code=?',code));
  run("INSERT INTO rooms VALUES(?,'lobby',0,?,?)",code,JSON.stringify(list),Date.now());return addPlayer(code,b.name)},
 join(b,req){guard(req);const r=one('SELECT * FROM rooms WHERE code=?',String(b.code||'').trim().toUpperCase());
  if(!r)miss(req,'لا توجد جلسة بهذا الرمز');if(r.status!=='lobby')fail('بدأت اللعبة بالفعل');
  if(one('SELECT COUNT(*) n FROM players WHERE room=?',r.code).n>=10)fail('الغرفة ممتلئة');return addPlayer(r.code,b.name)},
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
   if(r.status==='play'&&count()&&one('SELECT COUNT(*) n FROM answers WHERE room=? AND idx=?',r.code,r.idx).n>=count())reveal(r)}
  else{if(!p.host)fail('لصاحب الجلسة فقط',403);
   if(b.type==='start'&&r.status==='lobby'){if(count()<2)fail('تحتاج لاعبين على الأقل');run("UPDATE rooms SET status='play' WHERE code=?",r.code)}
   if(b.type==='reveal')reveal(r);
   if(b.type==='next'&&r.status==='reveal'){const end=r.idx+1>=list.length;run('UPDATE rooms SET status=?,idx=? WHERE code=?',end?'done':'play',end?r.idx:r.idx+1,r.code)}}
  push(r.code);return{}},
 admin(b,req){guard(req);const h=s=>crypto.createHash('sha256').update(String(s)).digest();
  if(!crypto.timingSafeEqual(h(b.password),h(ADMIN)))miss(req,'كلمة المرور خاطئة',401);
  if(b.op==='save'){const c=b.case||{};
   if(!c.title||!c.story||!['سهل','متوسط','صعب'].includes(c.level)||!Array.isArray(c.clues)||!(c.suspects?.length>1)||!c.suspects[c.answer]||!c.solution)fail('بيانات القضية ناقصة');
   b.id?run('UPDATE cases SET data=? WHERE id=?',JSON.stringify(c),b.id):run('INSERT INTO cases(data) VALUES(?)',JSON.stringify(c))}
  if(b.op==='delete')run('DELETE FROM cases WHERE id=?',b.id);
  if(b.op==='newcode')run('INSERT INTO codes(code,uses) VALUES(?,?)',rand(10),Math.max(1,b.uses|0));
  if(b.op==='revoke')run('UPDATE codes SET active=0 WHERE code=?',b.code);
  return{cases:q('SELECT * FROM cases').map(x=>({id:x.id,...JSON.parse(x.data)})),codes:q('SELECT * FROM codes'),sessions:one('SELECT COUNT(*) n FROM rooms').n,players:one('SELECT COUNT(*) n FROM players').n}}};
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
 const f={'/':'index.html','/admin':'admin.html','/style.css':'style.css'}[u.pathname];
 if(!f){res.writeHead(404);return res.end()}
 res.writeHead(200,{'content-type':(f.endsWith('css')?'text/css':'text/html')+';charset=utf-8'});res.end(fs.readFileSync(__dirname+'/'+f))
}).listen(process.env.PORT||3000,()=>console.log('http://localhost:'+(process.env.PORT||3000)));
