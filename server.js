const http = require('http');
const users = new Map();
let seq = Date.now();
const cut = (s, n) => String(s || '').slice(0, n);
const info = u => ({ user: u.user, name: u.name, about: u.about, city: u.city, hash: u.hash, online: Date.now() - u.seen < 15000 });

function handle(q) {
  const id = cut(q.user, 20).toLowerCase(), token = cut(q.token, 64);
  let me = users.get(id);
  if (q.action === 'profile') {
    if (!/^[a-z0-9_]{3,20}$/.test(id) || token.length < 20) return [400, 'Неверный @username'];
    if (me && me.token !== token) return [409, 'Этот @username уже занят'];
    if (!me) { if (users.size >= 2000) return [503, 'Сервер заполнен']; users.set(id, me = { token, queue: [] }); }
    Object.assign(me, { user: cut(q.user, 20), name: cut(q.name, 30) || id, about: cut(q.about, 120), city: cut(q.city, 40),
      photo: cut(q.photo, 40000), hash: cut(q.hash, 40), seen: Date.now() });
    return [200, {}];
  }
  if (!me || me.token !== token) return [401, 'Нужна регистрация'];
  me.seen = Date.now();
  if (q.action === 'sync') {
    me.queue = me.queue.filter(m => m.id > Number(q.ack || 0));
    const watch = Array.isArray(q.watch) ? q.watch.slice(0, 200) : [];
    return [200, { messages: me.queue, users: watch.map(w => users.get(String(w))).filter(Boolean).map(info) }];
  }
  if (q.action === 'search') {
    const s = cut(q.q, 20).toLowerCase();
    if (s.length < 3) return [200, { users: [] }];
    return [200, { users: [...users].filter(([k]) => k !== id && k.startsWith(s)).slice(0, 10).map(([, u]) => info(u)) }];
  }
  const to = users.get(cut(q.to, 20).toLowerCase());
  if (!to) return [404, 'Пользователь не найден'];
  if (q.action === 'photo') return [200, { photo: to.photo }];
  if (q.action === 'send') {
    if (to.queue.length >= 200) return [429, 'У получателя слишком много непрочитанных'];
    to.queue.push({ id: ++seq, from: info(me), text: cut(q.text, 2000) });
    return [200, {}];
  }
  return [400, 'Неизвестный запрос'];
}

http.createServer((req, res) => {
  if (req.method !== 'POST') return res.end('MESSENGER OK');
  const parts = []; let size = 0;
  req.on('data', d => { size += d.length; if (size > 100000) req.destroy(); else parts.push(d); });
  req.on('end', () => {
    let out;
    try { out = handle(JSON.parse(Buffer.concat(parts).toString('utf8'))); } catch (e) { out = [400, 'Ошибка запроса']; }
    res.writeHead(out[0], { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(out[0] === 200 ? out[1] : { error: out[1] }));
  });
}).listen(process.env.PORT || 3000);
