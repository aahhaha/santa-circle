import http from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { mkdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { drawPairs } from './draw.js';
import { migrate, normalizeWishItems, validateAvatar, collectReminders } from './features.js';
import { notifications } from './notifications.js';

const root = dirname(fileURLToPath(import.meta.url));
mkdirSync(join(root, 'data'), { recursive: true });
const db = new DatabaseSync(process.env.DB_PATH || join(root, 'data', 'santa.sqlite'));
db.exec(`
  PRAGMA foreign_keys = ON;
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, email TEXT UNIQUE, name TEXT, password TEXT);
  CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, user_id TEXT REFERENCES users(id) ON DELETE CASCADE, expires INTEGER);
  CREATE TABLE IF NOT EXISTS groups (id TEXT PRIMARY KEY, code TEXT UNIQUE, name TEXT, budget INTEGER, draw_date TEXT, gift_date TEXT, owner TEXT REFERENCES users(id), drawn INTEGER DEFAULT 0);
  CREATE TABLE IF NOT EXISTS members (group_id TEXT REFERENCES groups(id) ON DELETE CASCADE, user_id TEXT REFERENCES users(id) ON DELETE CASCADE, wishes TEXT DEFAULT '', avoid TEXT DEFAULT '', size TEXT DEFAULT '', link TEXT DEFAULT '', PRIMARY KEY(group_id,user_id));
  CREATE TABLE IF NOT EXISTS exclusions (group_id TEXT REFERENCES groups(id) ON DELETE CASCADE, a TEXT, b TEXT, UNIQUE(group_id,a,b));
  CREATE TABLE IF NOT EXISTS pairs (group_id TEXT REFERENCES groups(id) ON DELETE CASCADE, giver TEXT REFERENCES users(id), receiver TEXT REFERENCES users(id), bought INTEGER DEFAULT 0, received INTEGER DEFAULT 0, PRIMARY KEY(group_id,giver), UNIQUE(group_id,receiver));
  CREATE TABLE IF NOT EXISTS messages (id INTEGER PRIMARY KEY, group_id TEXT REFERENCES groups(id) ON DELETE CASCADE, giver TEXT, author TEXT, body TEXT, created TEXT);
`);
migrate(db);
if (!db.prepare("SELECT 1 FROM settings WHERE key='wishlist-items-migrated'").get()) {
  db.exec(`INSERT INTO wish_items SELECT lower(hex(randomblob(16))),group_id,user_id,substr(wishes,1,100),substr(wishes,101),link,0 FROM members WHERE wishes<>'';
    INSERT INTO settings VALUES ('wishlist-items-migrated','1');`);
}
const sql = (query, ...args) => db.prepare(query).all(...args);
const one = (query, ...args) => db.prepare(query).get(...args);
const run = (query, ...args) => db.prepare(query).run(...args);
const id = () => randomBytes(16).toString('hex');
const fail = (message, status = 400) => { throw Object.assign(new Error(message), { status }); };
const clean = (value, max = 500) => typeof value === 'string' ? value.trim().slice(0, max) : '';
const publicUser = u => ({ id: u.id, name: u.name, email: u.email, avatar: u.avatar || '' });
const notices = notifications(db, fail);
const itemsFor = (groupId, userId) => sql('SELECT title,comment,link FROM wish_items WHERE group_id=? AND user_id=? ORDER BY position', groupId, userId);
function passwordHash(password, salt = randomBytes(16).toString('hex')) {
  return `${salt}:${scryptSync(password, salt, 64).toString('hex')}`;
}
function transaction(fn) {
  db.exec('BEGIN IMMEDIATE');
  try { const result = fn(); db.exec('COMMIT'); return result; }
  catch (error) { db.exec('ROLLBACK'); throw error; }
}
function member(groupId, userId) {
  const g = one('SELECT g.* FROM groups g JOIN members m ON m.group_id=g.id WHERE g.id=? AND m.user_id=?', groupId, userId);
  if (!g) fail('Группа не найдена или у вас нет доступа.', 404);
  return g;
}
function groupView(g, userId) {
  const members = sql('SELECT u.id,u.name,u.avatar FROM members m JOIN users u ON u.id=m.user_id WHERE m.group_id=? ORDER BY u.name', g.id);
  const wishlist = one('SELECT wishes,avoid,size,link FROM members WHERE group_id=? AND user_id=?', g.id, userId);
  const pair = one('SELECT p.receiver,p.bought,u.name,m.wishes,m.avoid,m.size,m.link FROM pairs p JOIN users u ON u.id=p.receiver JOIN members m ON m.group_id=p.group_id AND m.user_id=p.receiver WHERE p.group_id=? AND p.giver=?', g.id, userId);
  wishlist.items = itemsFor(g.id, userId);
  if (pair) pair.items = itemsFor(g.id, pair.receiver);
  const incoming = one('SELECT received FROM pairs WHERE group_id=? AND receiver=?', g.id, userId);
  const progress = one('SELECT COUNT(*) AS total,COALESCE(SUM(bought),0) AS bought,COALESCE(SUM(received),0) AS received FROM pairs WHERE group_id=?', g.id);
  return { id:g.id, name:g.name, code:g.code, budget:g.budget, drawDate:g.draw_date, giftDate:g.gift_date, drawn:!!g.drawn, isOwner:g.owner===userId, members, wishlist, recipient:pair || null, received:!!incoming?.received, progress,
    exclusions:g.owner===userId ? sql('SELECT a,b FROM exclusions WHERE group_id=?', g.id) : [] };
}
const attempts = new Map();
function limitLogin(req) {
  const key = req.socket.remoteAddress;
  const now = Date.now();
  if (attempts.size > 1000) for (const [k,v] of attempts) if (v.until < now) attempts.delete(k);
  let value = attempts.get(key);
  if (!value || value.until < now) { value={count:0,until:now+60000}; attempts.set(key,value); }
  if (++value.count > 40) fail('Слишком много попыток. Подождите минуту.',429);
}
async function body(req) {
  let result = '';
  for await (const chunk of req) {
    result += chunk;
    if (Buffer.byteLength(result) > 400000) fail('Слишком большой запрос.',413);
  }
  let value;
  try { value = result ? JSON.parse(result) : {}; } catch { fail('Некорректный JSON.'); }
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail('Ожидается JSON-объект');
  return value;
}
const server = http.createServer(async (req,res) => {
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Referrer-Policy','same-origin');
  res.setHeader('Content-Security-Policy', "default-src 'self'; style-src 'self'; script-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'");
  const url = new URL(req.url,'http://localhost');
  function send(data, status=200) { res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}); res.end(JSON.stringify(data)); }
  try {
    if (url.pathname==='/health' && req.method==='GET') {
      one('SELECT 1');
      return send({ok:true});
    }
    if (!url.pathname.startsWith('/api/')) {
      const assets = {'/':'index.html','/app.js':'app.js','/style.css':'style.css','/holiday.css':'holiday.css','/winter-garland.svg':'winter-garland.svg','/sw.js':'sw.js','/extras.js':'extras.js','/fonts/manrope.ttf':'fonts/manrope.ttf','/manifest.webmanifest':'manifest.webmanifest','/icon.svg':'icon.svg','/icon-192.png':'icon-192.png','/icon-512.png':'icon-512.png'};
      const file=assets[url.pathname];
      if (!file) return send({error:'Страница не найдена.'},404);
      const types={'.ttf':'font/ttf','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.webmanifest':'application/manifest+json','.svg':'image/svg+xml','.png':'image/png'};
      res.writeHead(200,{'Cache-Control':'no-cache','Content-Type':types[file.slice(file.lastIndexOf('.'))]||'text/html; charset=utf-8'});
      return res.end(readFileSync(join(root,'public',file)));
    }
    if (!['GET','POST','DELETE'].includes(req.method)) fail('Метод не поддерживается.',405);
    if (req.method !== 'GET' && req.headers.origin && req.headers.origin !== `${req.headers['x-forwarded-proto']==='https'?'https':'http'}://${req.headers.host}`) fail('Недопустимый источник запроса.',403);
    const data = req.method==='POST' ? await body(req) : {};
    if (['/api/register','/api/login'].includes(url.pathname) && req.method==='POST') {
      limitLogin(req);
      const email=clean(data.email,200).toLowerCase();
      const password=typeof data.password==='string'?data.password:'';
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length<8 || password.length>128) fail('Укажите почту и пароль от 8 до 128 символов.');
      let user=one('SELECT * FROM users WHERE email=?',email);
      if (url.pathname==='/api/register') {
        const name=clean(data.name,60);
        if (!name) fail('Как вас зовут?');
        if (user) fail('Эта почта уже зарегистрирована.');
        user={id:id(),email,name,password:passwordHash(password)};
        run('INSERT INTO users (id,email,name,password) VALUES (?,?,?,?)',user.id,email,name,user.password);
      } else {
        const stored=user?.password || passwordHash('dummy-password','00000000000000000000000000000000');
        const actual=passwordHash(password,stored.split(':')[0]);
        if (!user || !timingSafeEqual(Buffer.from(stored),Buffer.from(actual))) fail('Неверная почта или пароль.',401);
      }
      const token=id()+id();
      run('DELETE FROM sessions WHERE expires<?',Date.now());
      run('INSERT INTO sessions VALUES (?,?,?)',token,user.id,Date.now()+7*86400000);
      res.setHeader('Set-Cookie',`session=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=604800${process.env.SECURE_COOKIE==='1'?'; Secure':''}`);
      return send(publicUser(user));
    }
    const token=(req.headers.cookie||'').split(';').map(s=>s.trim()).find(s=>s.startsWith('session='))?.slice(8);
    const user=one('SELECT u.* FROM users u JOIN sessions s ON s.user_id=u.id WHERE s.token=? AND s.expires>?',token||'',Date.now());
    if (!user) fail('Войдите в аккаунт.',401);
    if (url.pathname==='/api/me' && req.method==='GET') return send(publicUser(user));
    if (url.pathname==='/api/profile' && req.method==='POST') {
      const name = clean(data.name,60);
      if (!name) fail('Укажите имя');
      const avatar = data.avatar === undefined ? user.avatar : validateAvatar(data.avatar,fail);
      run('UPDATE users SET name=?,avatar=? WHERE id=?',name,avatar,user.id);
      return send(publicUser(one('SELECT * FROM users WHERE id=?',user.id)));
    }
    if (url.pathname==='/api/notifications' && req.method==='GET') {
      collectReminders(db);
      return send(sql('SELECT id,group_id AS groupId,kind,body,created,seen FROM notifications WHERE user_id=? ORDER BY id DESC LIMIT 100',user.id));
    }
    if (url.pathname==='/api/notifications/read' && req.method==='POST') {
      run('UPDATE notifications SET seen=1 WHERE user_id=?',user.id);
      return send({ok:true});
    }
    if (url.pathname==='/api/push' && req.method==='GET') return send({publicKey:notices.publicKey,enabled:!!one('SELECT 1 FROM push_subscriptions WHERE user_id=?',user.id)});
    if (url.pathname==='/api/push' && req.method==='POST') {
      notices.subscribe(user.id,data.subscription);
      return send({ok:true});
    }
    if (url.pathname==='/api/push' && req.method==='DELETE') {
      run('DELETE FROM push_subscriptions WHERE user_id=?',user.id);
      return send({ok:true});
    }
    if (url.pathname==='/api/push/test' && req.method==='POST') {
      if (!one('SELECT 1 FROM push_subscriptions WHERE user_id=?',user.id)) fail('Сначала включите push-уведомления');
      notices.add(user.id,null,'test','Уведомления включены');
      notices.flush().catch(error=>console.error(error.message));
      return send({ok:true});
    }
    if (url.pathname==='/api/logout' && req.method==='POST') {
      run('DELETE FROM sessions WHERE token=?',token);
      run('DELETE FROM push_subscriptions WHERE user_id=?',user.id);
      res.setHeader('Set-Cookie','session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0'); return send({ok:true});
    }
    if (url.pathname==='/api/account' && req.method==='DELETE') {
      transaction(()=>{
        for (const g of sql('SELECT g.* FROM groups g JOIN members m ON m.group_id=g.id WHERE m.user_id=?',user.id)) {
          const remaining=sql('SELECT user_id FROM members WHERE group_id=? AND user_id<>? ORDER BY rowid',g.id,user.id);
          run('DELETE FROM pairs WHERE group_id=?',g.id);
          run('DELETE FROM messages WHERE group_id=?',g.id);
          if (!remaining.length) run('DELETE FROM groups WHERE id=?',g.id);
          else {
            run('UPDATE groups SET drawn=0,owner=? WHERE id=?',g.owner===user.id?remaining[0].user_id:g.owner,g.id);
            if (g.drawn) for (const m of remaining) notices.add(m.user_id,g.id,'membership','Состав группы изменился. Потребуется новая жеребьёвка');
          }
        }
        run('DELETE FROM exclusions WHERE a=? OR b=?',user.id,user.id);
        run('DELETE FROM users WHERE id=?',user.id);
      });
      res.setHeader('Set-Cookie','session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0');
      return send({ok:true});
    }
    if (url.pathname==='/api/groups' && req.method==='GET') return send(sql('SELECT g.* FROM groups g JOIN members m ON m.group_id=g.id WHERE m.user_id=? ORDER BY g.rowid DESC',user.id).map(g=>groupView(g,user.id)));
    if (url.pathname==='/api/groups' && req.method==='POST') {
      const name=clean(data.name,80), budget=Number(data.budget), drawDate=clean(data.drawDate,10), giftDate=clean(data.giftDate,10);
      const validDate=s=>/^\d{4}-\d{2}-\d{2}$/.test(s)&&!isNaN(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
      if (!name || !Number.isInteger(budget) || budget<1 || budget>10000000 || !validDate(drawDate) || !validDate(giftDate) || giftDate<drawDate) fail('Проверьте название, бюджет и даты. Вручение должно быть не раньше жеребьёвки.');
      const gid=id(), code=randomBytes(6).toString('hex').toUpperCase();
      transaction(()=>{ run('INSERT INTO groups (id,code,name,budget,draw_date,gift_date,owner) VALUES (?,?,?,?,?,?,?)',gid,code,name,budget,drawDate,giftDate,user.id); run('INSERT INTO members (group_id,user_id) VALUES (?,?)',gid,user.id); });
      return send({id:gid});
    }
    if (url.pathname==='/api/join' && req.method==='POST') {
      const g=one('SELECT * FROM groups WHERE code=?',clean(data.code,30).toUpperCase());
      if (!g) fail('Группа с таким кодом не найдена.');
      if (g.drawn) fail('Жеребьёвка уже прошла, новые участники не принимаются.');
      if (one('SELECT COUNT(*) AS n FROM members WHERE group_id=?',g.id).n>=100) fail('В группе уже 100 участников.');
      run('INSERT OR IGNORE INTO members (group_id,user_id) VALUES (?,?)',g.id,user.id); return send({id:g.id});
    }
    const route=url.pathname.match(/^\/api\/groups\/([a-f0-9]+)(?:\/(wishlist|exclusions|draw|status|chat))?$/);
    if (!route) fail('Маршрут не найден.',404);
    const [,gid,action]=route, g=member(gid,user.id);
    if (!action && req.method==='GET') return send(groupView(g,user.id));
    if (!action && req.method==='DELETE') {
      if (g.owner!==user.id) fail('Удалить группу может только организатор.',403);
      run('DELETE FROM groups WHERE id=?',gid); return send({ok:true});
    }
    if (action==='wishlist' && req.method==='POST') {
      const link=clean(data.link,500);
      if (link && !/^https?:\/\//i.test(link)) fail('Ссылка должна начинаться с https:// или http://.');
      const wishes=clean(data.wishes,1500);
      const items=normalizeWishItems(data.items===undefined ? (wishes?[{title:wishes.slice(0,100),comment:wishes.slice(100),link}]:[]) : data.items,fail);
      transaction(()=>{
        run('DELETE FROM wish_items WHERE group_id=? AND user_id=?',gid,user.id);
        items.forEach((item,index)=>run('INSERT INTO wish_items VALUES (?,?,?,?,?,?,?)',id(),gid,user.id,item.title,item.comment,item.link,index));
        run('UPDATE members SET wishes=?,avoid=?,size=?,link=? WHERE group_id=? AND user_id=?',items.map(item=>item.title+(item.comment?'\n'+item.comment:'')).join('\n\n'),clean(data.avoid),clean(data.size,100),items[0]?.link||'',gid,user.id);
      });
      return send({ok:true});
    }
    if (action==='exclusions' && req.method==='POST') {
      if (g.owner!==user.id) fail('Только организатор может задавать исключения.',403);
      if (g.drawn) fail('После жеребьёвки менять исключения нельзя.');
      const list=data.exclusions;
      const ids=new Set(sql('SELECT user_id FROM members WHERE group_id=?',gid).map(m=>m.user_id));
      if (!Array.isArray(list) || list.length>200 || list.some(p=>!Array.isArray(p)||p.length!==2||p[0]===p[1]||!ids.has(p[0])||!ids.has(p[1]))) fail('Проверьте участников исключений.');
      transaction(()=>{ run('DELETE FROM exclusions WHERE group_id=?',gid); for (const [a,b] of list) run('INSERT OR IGNORE INTO exclusions VALUES (?,?,?)',gid,...[a,b].sort()); }); return send({ok:true});
    }
    if (action==='draw' && req.method==='POST') {
      if (g.owner!==user.id) fail('Жеребьёвку запускает организатор.',403);
      if (g.drawn) fail('Жеребьёвка уже проведена. Повторный запуск закрыл бы участникам прежние результаты.');
      const ids=sql('SELECT user_id FROM members WHERE group_id=?',gid).map(m=>m.user_id);
      const exclusions=sql('SELECT a,b FROM exclusions WHERE group_id=?',gid).map(p=>[p.a,p.b]);
      const pairs=drawPairs(ids,exclusions);
      transaction(()=>{
        for (const p of pairs) {
          run('INSERT INTO pairs (group_id,giver,receiver) VALUES (?,?,?)',gid,p.giver,p.receiver);
          notices.add(p.giver,gid,'draw','Жеребьёвка проведена. Откройте группу, чтобы узнать получателя');
        }
        run('UPDATE groups SET drawn=1 WHERE id=?',gid);
      });
      notices.flush().catch(error=>console.error(error.message));
      return send({ok:true});
    }
    if (action==='status' && req.method==='POST') {
      if (!g.drawn) fail('Сначала проведите жеребьёвку.');
      if (data.kind==='bought') run('UPDATE pairs SET bought=? WHERE group_id=? AND giver=?',data.value?1:0,gid,user.id);
      else if (data.kind==='received') run('UPDATE pairs SET received=? WHERE group_id=? AND receiver=?',data.value?1:0,gid,user.id);
      else fail('Неизвестный статус.');
      return send({ok:true});
    }
    if (action==='chat') {
      if (!g.drawn) fail('Чат откроется после жеребьёвки.');
      const side=req.method==='GET'?url.searchParams.get('side'):data.side;
      if (!['giver','receiver'].includes(side)) fail('Выберите чат.');
      const pair=one(`SELECT giver,receiver FROM pairs WHERE group_id=? AND ${side==='giver'?'giver':'receiver'}=?`,gid,user.id);
      if (!pair) fail('Обмен не найден.',404);
      if (req.method==='POST') {
        const message=clean(data.message,1000); if (!message) fail('Введите сообщение.');
        transaction(()=>{
          run('INSERT INTO messages (group_id,giver,author,body,created) VALUES (?,?,?,?,?)',gid,pair.giver,user.id,message,new Date().toISOString());
          notices.add(side==='giver'?pair.receiver:pair.giver,gid,'message','Новое сообщение в анонимном чате');
        });
        notices.flush().catch(error=>console.error(error.message));
        return send({ok:true});
      }
      if (req.method==='GET') return send(sql('SELECT id,author,body,created FROM messages WHERE group_id=? AND giver=? ORDER BY id DESC LIMIT 100',gid,pair.giver).reverse().map(m=>({id:m.id,mine:m.author===user.id,body:m.body,created:m.created})));
    }
    fail('Метод не поддерживается.',405);
  } catch (error) {
    const drawError = error.message.startsWith('Для жеребьёвки') || error.message.startsWith('С этими исключениями');
    const status = error.status || (drawError ? 400 : 500);
    if (status === 500) console.error(error);
    send({ error: status === 500 ? 'Ошибка сервера. Попробуйте ещё раз.' : error.message }, status);
  }
});
notices.start();
server.listen(process.env.PORT===undefined?3000:Number(process.env.PORT),process.env.HOST||'127.0.0.1',()=>console.log(`Santa Circle: http://${process.env.HOST||'127.0.0.1'}:${server.address().port}`));
