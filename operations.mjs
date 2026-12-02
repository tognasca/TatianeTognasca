import { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';

const hash = value => createHash('sha256').update(value).digest('hex');
const code = () => randomBytes(32).toString('base64url');
const text = (value, limit = 200) => typeof value === 'string' ? value.trim().slice(0, limit) : '';
const uuid = /^[a-f0-9-]{36}$/i;
const allowedMedia = new Set(['image/webp','image/jpeg','image/png','video/mp4','application/pdf']);
const editable = new Set(['hero','story','lesson','offer','settings','passport','faq','social','certificate','cohort','promotion']);

export function mediaType(bytes) {
  if (bytes.subarray(0,3).equals(Buffer.from([255,216,255]))) return 'image/jpeg';
  if (bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) return 'image/png';
  if (bytes.toString('ascii',0,4) === 'RIFF' && bytes.toString('ascii',8,12) === 'WEBP') return 'image/webp';
  if (bytes.toString('ascii',4,8) === 'ftyp') return 'video/mp4';
  if (bytes.toString('ascii',0,5) === '%PDF-') return 'application/pdf';
}

async function bytesFrom(req, limit) {
  const chunks = [];
  let count = 0;
  for await (const chunk of req) {
    count += chunk.length;
    if (count > limit) return null;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

function https(value) {
  try {
    const url = new URL(value);
    if (url.protocol === 'https:' && !url.username && !url.password) return url.href;
  } catch {}
  return '';
}

export function operations(db, courses, respond, json) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS editorial (id TEXT PRIMARY KEY, kind TEXT NOT NULL, published INTEGER NOT NULL, data TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS media (id TEXT PRIMARY KEY, mime TEXT NOT NULL, title TEXT NOT NULL, bytes BLOB NOT NULL);
    CREATE TABLE IF NOT EXISTS slots (id TEXT PRIMARY KEY, starts TEXT UNIQUE NOT NULL, closed INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS bookings (
      id TEXT PRIMARY KEY, slot TEXT NOT NULL REFERENCES slots(id), secret TEXT NOT NULL, name TEXT NOT NULL, phone TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'reservada' CHECK(status IN ('reservada','cancelada','concluida'))
    );
    CREATE UNIQUE INDEX IF NOT EXISTS booking_slot_active ON bookings(slot) WHERE status = 'reservada';
    CREATE TABLE IF NOT EXISTS learners (id TEXT PRIMARY KEY, name TEXT NOT NULL, secret TEXT UNIQUE NOT NULL);
    CREATE TABLE IF NOT EXISTS enrollments (learner TEXT NOT NULL, course TEXT NOT NULL, PRIMARY KEY(learner,course));
    CREATE TABLE IF NOT EXISTS progress (learner TEXT NOT NULL, lesson TEXT NOT NULL, PRIMARY KEY(learner,lesson));
    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY, learner TEXT NOT NULL, course TEXT NOT NULL, cents INTEGER NOT NULL,
      checkout TEXT, payment_id TEXT UNIQUE, status TEXT NOT NULL DEFAULT 'pendente', payment_updated TEXT
    );
    CREATE UNIQUE INDEX IF NOT EXISTS checkout_pending ON orders(learner,course) WHERE status = 'pendente';
  `);

  const get = (sql, ...params) => db.prepare(sql).get(...params);
  const all = (sql, ...params) => db.prepare(sql).all(...params);
  const run = (sql, ...params) => db.prepare(sql).run(...params);
  const unpack = r => ({id:r.id, kind:r.kind, published:!!r.published, ...JSON.parse(r.data)});
  const entries = (kind, published = 1) => all('SELECT * FROM editorial WHERE kind = ? AND published >= ? ORDER BY rowid',kind,published).map(unpack);
  const settings = () => entries('settings',0)[0] || {};
  const findCourse = id => courses.find(course => course.id === id);
  const learnerBySecret = secret => typeof secret === 'string' && secret.length === 43
    ? get('SELECT id,name FROM learners WHERE secret=?',hash(secret)) : null;
  const auth = req => learnerBySecret(req.headers.authorization?.replace(/^Bearer /,''));
  const bookingBySecret = (id, secret) => typeof secret === 'string' && secret.length === 43
    ? get('SELECT bookings.id, bookings.slot, bookings.status, slots.starts FROM bookings JOIN slots ON slots.id=bookings.slot WHERE bookings.id=? AND secret=?',id,hash(secret)) : null;
  const visibleSlots = () => all(`SELECT s.id,s.starts FROM slots s WHERE s.closed=0 AND s.starts>?
    AND NOT EXISTS(SELECT 1 FROM bookings b WHERE b.slot=s.id AND b.status='reservada') ORDER BY s.starts LIMIT 100`, new Date().toISOString());
  const secretConfigured = () => Boolean(process.env.MP_ACCESS_TOKEN && process.env.MP_WEBHOOK_SECRET && https(process.env.SITE_ORIGIN));
  const offerFor = course => entries('offer').find(item => item.course === course);
  const isEnrolled = (learner, course) => get("SELECT 1 FROM enrollments WHERE learner=? AND course=? UNION SELECT 1 FROM orders WHERE learner=? AND course=? AND status='pago'",learner,course,learner,course);

  const pendingPreferences = new Set();

  async function mp(path, options = {}) {
    const reply = await fetch('https://api.mercadopago.com' + path, {
      ...options, redirect:'error', signal:AbortSignal.timeout(8000),
      headers:{Authorization:'Bearer ' + process.env.MP_ACCESS_TOKEN,'Content-Type':'application/json',...options.headers}
    });
    if (!reply.ok) throw new Error('Pagamento temporariamente indisponível.');
    return reply.json();
  }

  function validateEditorial(kind, body) {
    const d = {title:text(body.title,150), description:text(body.description,5000)};
    const media = field => uuid.test(body[field] || '') ? body[field] : '';
    if (!d.title && kind !== 'settings') return null;
    if (kind === 'hero') {
      d.media = media('media');
      if (d.media && !get("SELECT 1 FROM media WHERE id=? AND mime LIKE 'image/%'",d.media)) return null;
    }
    if (kind === 'story') {
      d.before = media('before');
      d.after = media('after');
      d.technique = text(body.technique,80);
      d.length = text(body.length,80);
      d.texture = text(body.texture,80);
      d.video = media('video');
      if (d.video && !get("SELECT 1 FROM media WHERE id=? AND mime='video/mp4'",d.video)) return null;
      d.authorized = body.authorized === true;
      if (body.published && (!d.authorized || ![d.before,d.after].every(id => get("SELECT 1 FROM media WHERE id=? AND mime LIKE 'image/%'",id)))) return null;
    }
    if (kind === 'lesson' || kind === 'offer' || kind === 'cohort') {
      d.course = text(body.course,50);
      if (!findCourse(d.course)) return null;
    }
    if (kind === 'lesson') {
      d.media = media('media');
      if (d.media && !get("SELECT 1 FROM media WHERE id=? AND mime IN ('video/mp4','application/pdf')",d.media)) return null;
      d.module = text(body.module,120);
    }
    if (kind === 'cohort') {
      const starts = Date.parse(body.starts);
      if (!Number.isFinite(starts)) return null;
      d.starts = new Date(starts).toISOString();
    }
    if (kind === 'offer') {
      d.cents = body.cents;
      if (!Number.isSafeInteger(d.cents) || d.cents < 100 || d.cents > 9999999) return null;
    }
    if (kind === 'promotion') {
      d.media = media('media');
      const asset = d.media && get("SELECT mime FROM media WHERE id=? AND (mime LIKE 'image/%' OR mime='video/mp4')",d.media);
      if ((body.media && !asset) || (!d.description && !asset)) return null;
      d.mediaType = asset ? asset.mime : '';
    }
    if (kind === 'social') {
      d.url = https(body.url);
      if (!d.url || !/(^|\.)instagram\.com$/.test(new URL(d.url).hostname)) return null;
      d.media = media('media');
      if (body.media && (!d.media || !get("SELECT 1 FROM media WHERE id=? AND mime LIKE 'image/%'",d.media))) return null;
    }
    if (kind === 'passport' || kind === 'certificate') {
      d.learner = text(body.learner,36);
      if (!get('SELECT 1 FROM learners WHERE id=?',d.learner)) return null;
      if (kind === 'certificate') {
        d.media = media('media');
        if (!get("SELECT 1 FROM media WHERE id=? AND mime='application/pdf'",d.media)) return null;
      }
    }
    if (kind === 'settings') {
      d.simulator = https(body.simulator);
      d.instagram = https(body.instagram);
      d.whatsapp = /^55\d{10,11}$/.test(body.whatsapp || '') ? body.whatsapp : '';
    }
    return d;
  }

  function scopedMedia(id, learner) {
    const row = get('SELECT mime FROM media WHERE id=?',id);
    if (!row) return null;
    const publicMedia = entries('hero').some(r => r.media === id) || entries('story').some(r => r.before === id || r.after === id || r.video === id) ||
      entries('social').some(r => r.media === id) || entries('promotion').some(r => r.media === id);
    const privateMedia = learner && (entries('lesson').some(r => r.media === id && isEnrolled(learner.id,r.course)) ||
      entries('certificate').some(r => r.media === id && r.learner === learner.id));
    return publicMedia || privateMedia ? row : null;
  }

  return async function route(req, res, url, admin, limited) {
    const path = url.pathname;
    const method = req.method;
    const send = (status, body) => respond(res,status,body);
    const error = (status, message) => send(status,{error:message});
    const invalid = () => error(422,'Confira os campos informados.');
    const missing = () => error(404,'Registro indisponível.');
    const denied = () => error(401,'Acesso inválido.');
    const conflict = () => error(409,'Registro indisponível para esta alteração.');
    const read = async () => { try { return await json(req); } catch { return null; } };
    if ((method === 'POST' || method === 'PATCH') && !admin && path !== '/api/payments/webhook' && /^\/api\/(bookings|student|checkout)\b/.test(path) && limited(25)) return error(429,'Aguarde um minuto e tente novamente.');

    if (method === 'GET' && path === '/api/editorial') {
      const config = settings();
      return send(200,{hero:entries('hero').at(-1),stories:entries('story'),faq:entries('faq'),social:entries('social'),promotions:entries('promotion').slice(-6).reverse(),cohorts:entries('cohort').filter(r => Date.parse(r.starts) >= Date.now()),
        offers:secretConfigured() ? entries('offer') : [],links:{simulator:config.simulator || https(process.env.SIMULATOR_URL),instagram:config.instagram,whatsapp:config.whatsapp}});
    }
    if (method === 'GET' && path === '/api/slots') return send(200,visibleSlots());
    if (method === 'POST' && path === '/api/bookings') {
      const body = await read();
      const name = text(body?.name,120);
      const phone = text(body?.phone,35).replace(/\D/g,'');
      if (name.length < 2 || !/^(55)?\d{10,11}$/.test(phone) || body?.consent !== true || !uuid.test(body.slot || '')) return invalid();
      const id = randomUUID();
      const secret = code();
      const result = run(`INSERT INTO bookings(id,slot,secret,name,phone)
        SELECT ?,id,?,?,? FROM slots WHERE id=? AND closed=0 AND starts>?
        ON CONFLICT DO NOTHING`,id,hash(secret),name,phone,body.slot,new Date().toISOString());
      return result.changes ? send(201,{id,secret}) : conflict();
    }
    const bookingId = path.match(/^\/api\/bookings\/([a-f0-9-]{36})$/i)?.[1];
    if (bookingId && ['GET','PATCH'].includes(method)) {
      const secret = req.headers.authorization?.replace(/^Bearer /,'');
      if (limited(40)) return error(429,'Aguarde um minuto e tente novamente.');
      const booking = bookingBySecret(bookingId,secret);
      if (!booking) return missing();
      if (method === 'GET') return send(200,booking);
      const body = await read();
      if (booking.status !== 'reservada' || booking.starts <= new Date().toISOString()) return conflict();
      if (body?.action === 'cancelar') {
        const result = run("UPDATE bookings SET status='cancelada' WHERE id=? AND status='reservada'",bookingId);
        return result.changes ? send(200,{updated:true}) : conflict();
      }
      if (body?.action !== 'reagendar' || !uuid.test(body.slot || '')) return invalid();
      const result = run(`UPDATE OR IGNORE bookings SET slot=?
        WHERE id=? AND status='reservada' AND EXISTS(SELECT 1 FROM slots WHERE id=? AND closed=0 AND starts>?)`,
        body.slot,bookingId,body.slot,new Date().toISOString());
      return result.changes ? send(200,{updated:true}) : conflict();
    }

    if (method === 'GET' && path === '/api/student') {
      const learner = auth(req);
      if (!learner) return denied();
      const enrollments = all("SELECT course FROM enrollments WHERE learner=? UNION SELECT course FROM orders WHERE learner=? AND status='pago'",learner.id,learner.id).map(row => row.course);
      return send(200,{name:learner.name,enrollments,lessons:entries('lesson').filter(r => enrollments.includes(r.course)).map(r => ({...r,mediaType:get('SELECT mime FROM media WHERE id=?',r.media)?.mime})),
        progress:all('SELECT lesson FROM progress WHERE learner=?',learner.id).map(r => r.lesson),
        passport:entries('passport').filter(r => r.learner === learner.id).map(({id,title,description}) => ({id,title,description})),
        certificates:entries('certificate').filter(r => r.learner === learner.id).map(({title,media}) => ({title,media})),
        orders:all('SELECT id,course,cents,status FROM orders WHERE learner=? ORDER BY rowid DESC',learner.id)});
    }
    if (method === 'POST' && path === '/api/student/progress') {
      const learner = auth(req);
      if (!learner) return denied();
      const body = await read();
      const lesson = entries('lesson').find(item => item.id === body?.lesson);
      if (!lesson || !isEnrolled(learner.id,lesson.course)) return missing();
      run('INSERT OR IGNORE INTO progress VALUES(?,?)',learner.id,lesson.id);
      return send(200,{updated:true});
    }

    const mediaId = path.match(/^\/api\/media\/([a-f0-9-]{36})$/i)?.[1];
    const privateId = path.match(/^\/student-media\/([a-f0-9-]{36})$/i)?.[1];
    if (method === 'POST' && path === '/api/student/media-access') {
      const learner = auth(req);
      if (!learner) return denied();
      // The cookie keeps the access code out of media URLs and enables native video range requests.
      const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
      res.setHeader('Set-Cookie','student_media=' + req.headers.authorization.slice(7) + '; Path=/student-media/; HttpOnly; SameSite=Strict; Max-Age=7200' + secure);
      return send(200,{updated:true});
    }
    if (method === 'POST' && path === '/api/student/media-logout') {
      res.setHeader('Set-Cookie','student_media=; Path=/student-media/; HttpOnly; SameSite=Strict; Max-Age=0');
      return send(200,{updated:true});
    }
    if (method === 'GET' && (mediaId || privateId)) {
      const cookie = req.headers.cookie?.match(/(?:^|;\s*)student_media=([A-Za-z0-9_-]{43})(?:;|$)/)?.[1];
      const learner = privateId ? learnerBySecret(cookie) : null;
      const id = mediaId || privateId;
      if (!scopedMedia(id,learner)) return missing();
      const record = get('SELECT mime,bytes FROM media WHERE id=?',id);
      const total = record.bytes.length;
      const range = req.headers.range?.match(/^bytes=(\d+)-(\d*)$/);
      let start = 0;
      let end = total - 1;
      if (range) {
        start = Number(range[1]);
        end = range[2] ? Math.min(end,Number(range[2])) : end;
        if (start > end) { res.writeHead(416,{'Content-Range':'bytes */'+total}); return res.end(); }
        res.setHeader('Content-Range',`bytes ${start}-${end}/${total}`);
      }
      if (record.mime === 'application/pdf') res.setHeader('Content-Disposition','attachment; filename="material.pdf"');
      res.writeHead(range ? 206 : 200,{'Content-Type':record.mime,'Content-Length':end-start+1,'Accept-Ranges':'bytes','Cache-Control':'no-store'});
      return res.end(record.bytes.subarray(start,end+1));
    }

    if (method === 'POST' && path === '/api/checkout') {
      const learner = auth(req);
      if (!learner) return denied();
      const body = await read();
      const course = findCourse(body?.course);
      const offer = offerFor(body?.course);
      if (!course || !offer || !secretConfigured()) return missing();
      if (isEnrolled(learner.id,course.id)) return conflict();
      let order = get("SELECT * FROM orders WHERE learner=? AND course=? AND status='pendente'",learner.id,course.id);
      if (order?.checkout) return send(200,{url:order.checkout});
      if (!order) {
        order = {id:randomUUID(),cents:offer.cents};
        run('INSERT INTO orders(id,learner,course,cents) VALUES(?,?,?,?)',order.id,learner.id,course.id,order.cents);
      }
      if (pendingPreferences.has(order.id)) return error(409,'O checkout está sendo preparado. Tente novamente.');
      pendingPreferences.add(order.id);
      const site = new URL(process.env.SITE_ORIGIN).origin;
      try {
        const preference = await mp('/checkout/preferences',{method:'POST',headers:{'X-Idempotency-Key':order.id},body:JSON.stringify({
          items:[{id:course.id,title:course.title,quantity:1,currency_id:'BRL',unit_price:order.cents/100}],
          external_reference:order.id,notification_url:site+'/api/payments/webhook?source_news=webhooks',
          back_urls:{success:site+'/aluna',pending:site+'/aluna',failure:site+'/aluna'}
        })});
        const destination = https(process.env.MP_SANDBOX === '1' ? preference.sandbox_init_point : preference.init_point);
        if (!destination || !/(^|\.)mercadopago\.com(\.br)?$/.test(new URL(destination).hostname)) return error(502,'Checkout indisponível.');
        run('UPDATE orders SET checkout=COALESCE(checkout,?) WHERE id=?',destination,order.id);
        return send(200,{url:get('SELECT checkout FROM orders WHERE id=?',order.id).checkout});
      } catch { return error(502,'Checkout temporariamente indisponível.'); }
      finally { pendingPreferences.delete(order.id); }
    }
    if (method === 'POST' && path === '/api/payments/webhook') {
      if (!secretConfigured()) return missing();
      const paymentId = url.searchParams.get('data.id');
      const event = Object.fromEntries((req.headers['x-signature'] || '').split(',').map(pair => pair.trim().split('=')));
      const requestId = req.headers['x-request-id'];
      if (!/^\d{1,24}$/.test(paymentId || '') || !requestId || !/^\d{10,13}$/.test(event.ts || '') || !/^[a-f0-9]{64}$/i.test(event.v1 || '')) return denied();
      const expected = createHmac('sha256',process.env.MP_WEBHOOK_SECRET).update(`id:${paymentId};request-id:${requestId};ts:${event.ts};`).digest();
      if (!timingSafeEqual(expected,Buffer.from(event.v1,'hex'))) return denied();
      const notice = await read();
      if (notice?.type !== 'payment') return send(200,{received:true});
      let payment;
      try { payment = await mp('/v1/payments/'+paymentId); } catch { return error(502,'Consulta indisponível.'); }
      const order = get('SELECT * FROM orders WHERE id=?',String(payment.external_reference || ''));
      if (!order || String(payment.id) !== paymentId || payment.currency_id !== 'BRL' ||
          Math.round(Number(payment.transaction_amount)*100) !== order.cents ||
          (process.env.MP_SANDBOX !== '1' && payment.live_mode !== true)) return send(200,{received:true});
      const updated = Date.parse(payment.date_last_updated);
      if (!Number.isFinite(updated)) return error(502,'Pagamento sem data de atualização.');
      const timestamp = new Date(updated).toISOString();
      const status = {approved:'pago',refunded:'estornado',charged_back:'estornado'}[payment.status];
      if (!status || (order.payment_id && order.payment_id !== paymentId)) return send(200,{received:true});
      if (status === 'estornado' && !order.payment_id) return send(200,{received:true});
      if (status === 'pago' && order.status === 'estornado' && order.payment_updated >= timestamp) return send(200,{received:true});
      run('UPDATE orders SET payment_id=?,status=?,payment_updated=? WHERE id=? AND (payment_updated IS NULL OR payment_updated<=?)',
        paymentId,status,timestamp,order.id,timestamp);
      return send(200,{received:true});
    }

    if (!admin || !path.startsWith('/api/admin/')) return false;
    if (method === 'GET' && path === '/api/admin/operations') {
      return send(200,{
        editorial:all('SELECT * FROM editorial ORDER BY kind,rowid').map(unpack),
        media:all('SELECT id,mime,title FROM media ORDER BY rowid DESC'),
        learners:all('SELECT id,name FROM learners ORDER BY rowid DESC'),
        enrollments:all('SELECT * FROM enrollments'), slots:all('SELECT * FROM slots ORDER BY starts DESC LIMIT 200'),
        bookings:all('SELECT b.id,b.name,b.phone,b.status,s.starts FROM bookings b JOIN slots s ON s.id=b.slot ORDER BY s.starts DESC LIMIT 200'),
        orders:all('SELECT id,learner,course,cents,status,payment_id FROM orders ORDER BY rowid DESC LIMIT 200'),
        integrations:{
          mercadoPago:secretConfigured(),
          sandbox:process.env.MP_SANDBOX === '1',
          webhook:secretConfigured() ? new URL('/api/payments/webhook',process.env.SITE_ORIGIN).href : null,
          instagram:!!process.env.INSTAGRAM_ACCESS_TOKEN,
          megaHairPro:!!https(process.env.MEGAHAIRPRO_CATALOG_URL),
          simulator:settings().simulator || https(process.env.SIMULATOR_URL),
          whatsapp:settings().whatsapp || ''
        }
      });
    }
    if (method === 'POST' && path === '/api/admin/media') {
      const mime = req.headers['content-type']?.split(';')[0];
      if (!allowedMedia.has(mime)) return invalid();
      const bytes = await bytesFrom(req, 24 * 1024 * 1024);
      if (!bytes || mediaType(bytes) !== mime) return invalid();
      const id = randomUUID();
      run('INSERT INTO media VALUES(?,?,?,?)',id,mime,text(url.searchParams.get('title'),140) || 'Arquivo',bytes);
      return send(201,{id});
    }
    if (method === 'POST' && path === '/api/admin/editorial') {
      const body = await read();
      if (!body || !editable.has(body.kind)) return invalid();
      const data = validateEditorial(body.kind,body);
      if (!data) return invalid();
      const id = body.kind === 'settings' ? 'settings' : body.kind === 'hero' ? 'hero' : text(body.id,36) || randomUUID();
      if (id !== 'settings' && id !== 'hero' && !uuid.test(id)) return invalid();
      const old = get('SELECT kind FROM editorial WHERE id=?',id);
      if (old && old.kind !== body.kind) return conflict();
      if (body.published && body.kind === 'offer' && entries('offer').some(r => r.id !== id && r.course === data.course)) return conflict();
      run('INSERT INTO editorial VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET published=excluded.published,data=excluded.data',
        id,body.kind,body.published === true ? 1 : 0,JSON.stringify(data));
      return send(200,{id});
    }
    if (method === 'POST' && path === '/api/admin/slots') {
      const body = await read();
      if (uuid.test(body?.id || '') && typeof body.closed === 'boolean') {
        if (body.closed && get("SELECT 1 FROM bookings WHERE slot=? AND status='reservada'",body.id)) return conflict();
        const result = run('UPDATE slots SET closed=? WHERE id=?',+body.closed,body.id);
        return result.changes ? send(200,{updated:true}) : missing();
      }
      const starts = Date.parse(body?.starts);
      if (!Number.isFinite(starts) || starts <= Date.now()) return invalid();
      const id = randomUUID();
      const result = run('INSERT OR IGNORE INTO slots(id,starts) VALUES(?,?)',id,new Date(starts).toISOString());
      return result.changes ? send(201,{id}) : conflict();
    }
    if (method === 'POST' && path === '/api/admin/bookings') {
      const body = await read();
      if (!uuid.test(body?.id || '') || !['cancelada','concluida'].includes(body.status)) return invalid();
      const result = run("UPDATE bookings SET status=? WHERE id=? AND status='reservada'",body.status,body.id);
      return result.changes ? send(200,{updated:true}) : conflict();
    }
    if (method === 'POST' && path === '/api/admin/learners') {
      const body = await read();
      const name = text(body?.name,120);
      if (name.length < 2) return invalid();
      const id = body?.id || randomUUID();
      const secret = code();
      if (body?.id) {
        if (!run('UPDATE learners SET name=?,secret=? WHERE id=?',name,hash(secret),id).changes) return missing();
      } else run('INSERT INTO learners VALUES(?,?,?)',id,name,hash(secret));
      return send(201,{id,secret});
    }
    if (method === 'POST' && path === '/api/admin/enrollments') {
      const body = await read();
      if (!findCourse(body?.course) || !get('SELECT 1 FROM learners WHERE id=?',text(body?.learner,36))) return invalid();
      if (body.revoke) run('DELETE FROM enrollments WHERE learner=? AND course=?',body.learner,body.course);
      else run('INSERT OR IGNORE INTO enrollments VALUES(?,?)',body.learner,body.course);
      return send(200,{updated:true});
    }
    if (method === 'GET' && path === '/api/admin/instagram') {
      const token = process.env.INSTAGRAM_ACCESS_TOKEN;
      if (!token) return missing();
      try {
        const response = await fetch('https://graph.instagram.com/me/media?fields=id,caption,media_type,permalink,timestamp&limit=20', {
          headers:{Authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(5000)
        });
        if (!response.ok) throw new Error();
        const result = await response.json();
        return send(200,(result.data || []).map(post => ({caption:text(post.caption,300),type:text(post.media_type,40),url:https(post.permalink)})));
      } catch { return error(502,'Instagram indisponível ou autorização expirada.'); }
    }
    if (method === 'GET' && path === '/api/admin/megahairpro') {
      const endpoint = https(process.env.MEGAHAIRPRO_CATALOG_URL);
      if (!endpoint) return missing();
      const token = process.env.MEGAHAIRPRO_ACCESS_TOKEN;
      try {
        const response = await fetch(endpoint,{headers:token ? {Authorization:'Bearer '+token} : {},redirect:'error',signal:AbortSignal.timeout(5000)});
        if (!response.ok) throw new Error();
        const catalog = await response.json();
        const fields = ['origens','metodos','servicos','comprimentos'];
        const project = item => typeof item === 'string' ? text(item,100) : text(item?.nome || item?.name,100);
        return send(200,Object.fromEntries(fields.map(field => [field,Array.isArray(catalog[field]) ? catalog[field].slice(0,200).map(project).filter(Boolean) : []])));
      } catch { return error(502,'Catálogo temporariamente indisponível.'); }
    }
    return false;
  };
}
