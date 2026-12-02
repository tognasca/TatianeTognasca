import { createServer } from 'node:http';
import { createHash, timingSafeEqual } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { createReadStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { stat, readFile, mkdir } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { operations, mediaType } from './operations.mjs';
import { parseArgs } from 'node:util';

const root = new URL('./public/', import.meta.url);
const database = resolve(process.env.DB_PATH || 'data/site.sqlite');
await mkdir(dirname(database), { recursive: true });
const db = new DatabaseSync(database);
db.exec(`
  PRAGMA journal_mode=WAL;
  PRAGMA foreign_keys=ON;
  PRAGMA busy_timeout=5000;
  CREATE TABLE IF NOT EXISTS requests (
    id TEXT PRIMARY KEY, kind TEXT NOT NULL, name TEXT NOT NULL, phone TEXT NOT NULL,
    details TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'nova',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
`);

db.exec(`CREATE TABLE IF NOT EXISTS assessment_photos (
  request_id TEXT PRIMARY KEY REFERENCES requests(id) ON DELETE CASCADE,
  mime TEXT NOT NULL, bytes BLOB NOT NULL
)`);

const assessmentPhotoLimit = 5 * 1024 * 1024;
const assessmentBodyLimit = Math.ceil(assessmentPhotoLimit / 3) * 4 + 8192;
const courses = JSON.parse(await readFile(new URL('courses.json', root), 'utf8'));
const staticFiles = new Map([
  ['/', ['index.html', 'text/html']], ['/studio', ['index.html', 'text/html']],
  ['/academy', ['index.html', 'text/html']], ['/admin', ['admin.html', 'text/html']],
  ['/privacidade', ['privacy.html', 'text/html']], ['/style.css', ['style.css', 'text/css']],
  ['/app.js', ['app.js', 'text/javascript']], ['/admin.js', ['admin.js', 'text/javascript']],
  ['/courses.json', ['courses.json', 'application/json']], ['/hero.webp', ['hero.webp', 'image/webp']]
]);
for (const course of courses) staticFiles.set('/academy/' + course.id, ['index.html', 'text/html']);

const digest = value => createHash('sha256').update(value).digest();
const adminToken = process.env.ADMIN_TOKEN || '';
const statuses = new Set(['nova', 'em_contato', 'encerrada']);
const windows = new Map();

function response(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {'Content-Type':'application/json; charset=utf-8','Content-Length':Buffer.byteLength(body),'Cache-Control':'no-store'});
  res.end(body);
}

async function json(req, limit = 8192) {
  if (req.headers['content-type']?.split(';')[0] !== 'application/json') throw new Error();
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new Error();
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks));
}


for (const path of ['/agenda','/aluna','/transformacoes','/concierge','/sobre']) staticFiles.set(path,['index.html','text/html']);
for (const file of ['experience.js','manage.js','ui.js']) staticFiles.set('/'+file,[file,'text/javascript']);
for (const file of ['hero-desktop.webp','hero-tablet.webp','hero-mobile.webp']) staticFiles.set('/'+file,[file,'image/webp']);
staticFiles.set('/academy-pratica.webp',['academy-pratica.webp','image/webp']);
staticFiles.set('/video-cabelos-poster.webp',['video-cabelos-poster.webp','image/webp']);
staticFiles.set('/Imagens/LogoTait2.png',['Imagens/LogoTait2.png','image/png']);
const videos = new Set(['/video-hero.mp4','/video-cabelos.mp4']);

async function streamVideo(req, res, path) {
  const file = new URL(path.slice(1), root);
  const { size } = await stat(file);
  const headers = {'Content-Type':'video/mp4','Accept-Ranges':'bytes','Cache-Control':'public, max-age=3600'};
  let start = 0;
  let end = size - 1;
  const range = req.headers.range;
  if (range) {
    const parts = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (parts && (parts[1] || parts[2])) {
      if (parts[1]) {
        start = Number(parts[1]);
        if (parts[2]) end = Math.min(end, Number(parts[2]));
      } else start = Math.max(0, size - Number(parts[2]));
    }
    if (!parts || (!parts[1] && !parts[2]) || !Number.isSafeInteger(start) || start > end) {
      res.writeHead(416, {...headers,'Content-Range':`bytes */${size}`});
      res.end();
      return;
    }
    headers['Content-Range'] = `bytes ${start}-${end}/${size}`;
  }
  headers['Content-Length'] = end - start + 1;
  res.writeHead(range ? 206 : 200, headers);
  if (req.method === 'HEAD') res.end();
  else await pipeline(createReadStream(file,{start,end}), res);
}

const publicPaths = ['/', '/sobre','/studio','/transformacoes','/academy','/agenda','/concierge',
  ...courses.map(course => '/academy/' + course.id)];
const safeHtml = value => value.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
let siteOrigin;
try {
  const candidate = new URL(process.env.SITE_ORIGIN);
  if (candidate.protocol === 'https:' && !candidate.username && !candidate.password) siteOrigin = candidate.origin;
} catch {}
const operational = operations(db,courses,response,json);

function limited(req, key, max) {
  const now = Date.now();
  for (const [id, value] of windows) if (value.end <= now) windows.delete(id);
  const id = key + ':' + req.socket.remoteAddress;
  const window = windows.get(id) || {count:0,end:now+60000};
  windows.set(id,window);
  return ++window.count > max;
}

const server = createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self'; style-src 'self'; script-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
  try {
    const url = new URL(req.url,'http://localhost');
    const path = url.pathname;
    const supplied = req.headers.authorization || '';
    const admin = !!adminToken && timingSafeEqual(digest(supplied),digest('Bearer ' + adminToken));
    if (path.startsWith('/api/admin/') && !admin) {
      if (limited(req,'admin',15)) return response(res,429,{error:'Aguarde um minuto e tente novamente.'});
      return response(res,401,{error:'Código de acesso inválido.'});
    }
    if (await operational(req,res,url,admin,max => limited(req,'operations',max)) !== false) return;
    if (req.method === 'GET' && path === '/api/config') {
      const raw = process.env.SIMULATOR_URL;
      let simulator = null;
      if (raw) {
        try {
          const parsed = new URL(raw);
          if (parsed.protocol === 'https:' && !parsed.username && !parsed.password) simulator = parsed.href;
        } catch {}
      }
      return response(res, 200, {simulator});
    }
    if (req.method === 'POST' && ['/api/requests','/api/requests/assessment'].includes(path)) {
      if (limited(req,'requests',12)) return response(res,429,{error:'Aguarde um minuto e tente novamente.'});
      const withPhoto = path === '/api/requests/assessment';
      let data;
      try { data = await json(req,withPhoto ? assessmentBodyLimit : undefined); }
      catch { return response(res, 400, {error:withPhoto ? 'Envie uma foto válida de até 5 MB.' : 'Dados inválidos.'}); }
      const name = typeof data?.name === 'string' ? data.name.trim() : '';
      const phone = typeof data?.phone === 'string' ? data.phone.replace(/\D/g, '') : '';
      const details = typeof data?.details === 'string' ? data.details.trim() : '';
      const kind = data?.kind;
      if (typeof data?.id !== 'string' || !/^[0-9a-f-]{36}$/i.test(data.id) || name.length < 2 || name.length > 120 ||
          !/^(55)?\d{10,11}$/.test(phone) || details.length > 600 || data.consent !== true ||
          (!['avaliacao','agendamento'].includes(kind) && !courses.some(course => kind === course.id))) {
        return response(res, 422, {error:'Confira seu nome, telefone e autorização de contato.'});
      }
      const insert = db.prepare('INSERT INTO requests(id,kind,name,phone,details) VALUES(?,?,?,?,?) ON CONFLICT(id) DO NOTHING');
      if (withPhoto) {
        const photo = typeof data.photo === 'string' && /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(data.photo);
        const bytes = photo ? Buffer.from(photo[2],'base64') : null;
        if (kind !== 'avaliacao' || !bytes?.length || bytes.length > assessmentPhotoLimit || mediaType(bytes) !== photo[1]) {
          return response(res, 422, {error:'Envie uma foto JPG, PNG ou WebP válida de até 5 MB.'});
        }
        db.exec('BEGIN');
        try {
          if (insert.run(data.id,kind,name,phone,details).changes) {
            db.prepare('INSERT INTO assessment_photos VALUES (?,?,?)').run(data.id,photo[1],bytes);
          }
          db.exec('COMMIT');
        } catch (error) {
          db.exec('ROLLBACK');
          throw error;
        }
      } else insert.run(data.id,kind,name,phone,details);
      return response(res, 202, {received:true});
    }
    if (path.startsWith('/api/admin/')) {
      if (req.method === 'GET' && path === '/api/admin/requests') {
        return response(res, 200, db.prepare('SELECT requests.*, EXISTS(SELECT 1 FROM assessment_photos WHERE request_id = requests.id) AS has_photo FROM requests ORDER BY created_at DESC, rowid DESC LIMIT 250').all());
      }
      const photoId = path.match(/^\/api\/admin\/requests\/([a-f0-9-]{36})\/photo$/i)?.[1];
      if (photoId && req.method === 'GET') {
        const photo = db.prepare('SELECT mime,bytes FROM assessment_photos WHERE request_id=?').get(photoId);
        if (!photo) return response(res,404,{error:'Foto não encontrada.'});
        const extension = {'image/jpeg':'jpg','image/png':'png','image/webp':'webp'}[photo.mime];
        res.writeHead(200,{'Content-Type':photo.mime,'Content-Disposition':'attachment; filename="avaliacao.'+extension+'"','Cache-Control':'no-store'});
        return res.end(photo.bytes);
      }
      const id = path.match(/^\/api\/admin\/requests\/([a-f0-9-]{36})$/i)?.[1];
      if (id && req.method === 'PATCH') {
        let data;
        try { data = await json(req); } catch { return response(res, 400, {error:'Dados inválidos.'}); }
        const appointmentConfirmed = data?.status === 'confirmada' &&
          db.prepare("SELECT 1 FROM requests WHERE id=? AND kind='agendamento'").get(id);
        if (!statuses.has(data?.status) && !appointmentConfirmed) return response(res, 422, {error:'Status inválido.'});
        const result = db.prepare('UPDATE requests SET status = ? WHERE id = ?').run(data.status,id);
        return response(res, result.changes ? 200 : 404, {updated:!!result.changes});
      }
    }
    if (req.method === 'GET' && path === '/healthz') {
      db.prepare('SELECT 1').get();
      return response(res,200,{status:'ok'});
    }
    if (req.method === 'GET' && path === '/robots.txt') {
      res.writeHead(200,{'Content-Type':'text/plain; charset=utf-8'});
      return res.end('User-agent: *\nDisallow: /admin\nDisallow: /api/\nDisallow: /student-media/\nDisallow: /aluna\n' +
        (siteOrigin ? 'Sitemap: '+siteOrigin+'/sitemap.xml\n' : ''));
    }
    if (req.method === 'GET' && path === '/sitemap.xml' && siteOrigin) {
      res.writeHead(200,{'Content-Type':'application/xml; charset=utf-8'});
      return res.end('<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
        publicPaths.map(item => '<url><loc>'+safeHtml(siteOrigin+item)+'</loc></url>').join('') + '</urlset>');
    }
    if (videos.has(path) && ['GET','HEAD'].includes(req.method)) return await streamVideo(req,res,path);
    if (req.method === 'GET' && staticFiles.has(path)) {
      const [file, type] = staticFiles.get(path);
      let content = await readFile(new URL(file, root));
      if (file === 'index.html') {
        const course = courses.find(item => path === '/academy/' + item.id);
        const titles = {'/agenda':'Agenda','/aluna':'Área da aluna','/studio':'Hair Studio','/transformacoes':'Transformações','/academy':'Academy','/concierge':'Concierge','/sobre':'Sobre Tatiane Tognasca'};
        const description = course?.description ?? 'Mega Hair personalizado e formação profissional com Tatiane Tognasca.';
        const title = path === '/' ? 'Tatiane Tognasca — Mega Hair & Academy' : (course?.title ?? titles[path]) + ' — Tatiane Tognasca';
        const social = siteOrigin && publicPaths.includes(path) ? '<link rel="canonical" href="'+safeHtml(siteOrigin+path)+'"><meta property="og:url" content="'+safeHtml(siteOrigin+path)+'"><meta property="og:image" content="'+safeHtml(siteOrigin+'/hero-desktop.webp')+'">' : '';
        content = content.toString().replace(/<title>.*?<\/title>/, () => '<title>'+safeHtml(title)+'</title>')
          .replace(/(<meta name="description" content=")[^"]*/, (_all,tag) => tag+safeHtml(description))
          .replace('</head>', () => social+'<meta property="og:title" content="'+safeHtml(title)+'"><meta property="og:description" content="'+safeHtml(description)+'">'+(path === '/aluna' ? '<meta name="robots" content="noindex">' : '')+'</head>');
      }
      if (file === 'index.html' && path !== '/') {
        content = content.replace(/(<main id="main">)[\s\S]*?(<\/main>)/,
          '$1<noscript><section class="page"><p>Ative o JavaScript para acessar esta página.</p></section></noscript>$2');
      }
      res.writeHead(200, {'Content-Type':type + (type.startsWith('text/') ? '; charset=utf-8' : ''),
        'Content-Length':Buffer.byteLength(content)});
      return res.end(content);
    }
    response(res,404,{error:'Página não encontrada.'});
  } catch (error) {
    if (res.headersSent || res.destroyed) return res.destroy();
    if (error.code === 'ENOENT') return response(res,404,{error:'Arquivo indisponível.'});
    response(res,500,{error:'Ocorreu um erro. Tente novamente.'});
  }
});
const { values } = parseArgs({ options: { host: { type: 'string' }, port: { type: 'string' }, strictPort: { type: 'boolean' } } });
server.listen(Number(values.port || process.env.PORT || 3000), values.host || process.env.HOST || '127.0.0.1');
