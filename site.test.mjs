import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHmac, randomUUID } from 'node:crypto';
import { createServer } from 'node:net';
import { once } from 'node:events';

test('routes, persistence, scheduling, publishing, enrollment and payment lifecycle', async () => {
  const reservation = createServer().listen(0, '127.0.0.1');
  await once(reservation, 'listening');
  const {port} = reservation.address();
  await new Promise(resolve => reservation.close(resolve));
  const directory = await mkdtemp(join(tmpdir(), 'tati-site-'));
  const token = randomUUID();
  const webhookSecret = randomUUID();
  const fixture = join(directory,'provider.mjs');
  const providerState = join(directory,'payment.json');
  await writeFile(fixture, `
    import { readFile, writeFile } from 'node:fs/promises';
    const fetchReal = globalThis.fetch;
    globalThis.fetch = async (url, options) => {
      if (url === 'https://api.mercadopago.com/checkout/preferences') {
        const {external_reference,items} = JSON.parse(options.body);
        const data = {external_reference,id:21,currency_id:'BRL',transaction_amount:items[0].unit_price,status:'approved',
          date_last_updated:'2030-01-01T12:00:00Z',live_mode:false};
        await writeFile(process.env.TEST_PAYMENT_FILE,JSON.stringify(data));
        return Response.json({sandbox_init_point:'https://sandbox.mercadopago.com/checkout/test'});
      }
      if (url === 'https://api.mercadopago.com/v1/payments/21') return Response.json(JSON.parse(await readFile(process.env.TEST_PAYMENT_FILE)));
      return fetchReal(url,options);
    };
  `);
  const base = 'http://127.0.0.1:' + port;
  let child;

  async function start() {
    child = spawn(process.execPath, ['--import',fixture,'server.mjs'], {env:{
      ...process.env, HOST:'127.0.0.1', PORT:String(port), DB_PATH:join(directory,'test.sqlite'), ADMIN_TOKEN:token,
      SIMULATOR_URL:'https://simulador.example.com/',SITE_ORIGIN:'https://tatiane.example.com',
      MP_ACCESS_TOKEN:'test-token',MP_WEBHOOK_SECRET:webhookSecret,MP_SANDBOX:'1',TEST_PAYMENT_FILE:providerState
    }, stdio:'ignore'});
    for (let attempt = 0; attempt < 50; attempt++) {
      if (await fetch(base).then(result => result.ok, () => false)) return;
      await new Promise(resolve => setTimeout(resolve, 30));
    }
    throw new Error('Servidor indisponível');
  }
  async function stop() {
    if (!child || child.exitCode !== null || child.signalCode !== null) return;
    child.kill();
    await once(child, 'exit');
  }
  const adminHeaders = {'Authorization':'Bearer ' + token};
  const payload = {id:randomUUID(),kind:'avaliacao',name:'Pessoa de Teste',phone:'11911112222',details:'Textura ondulada',consent:true};
  const post = data => fetch(base + '/api/requests',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});

  try {
    await start();
    for (const path of ['/','/academy','/academy/avancado-vip','/academy/iniciante','/academy/intermediario','/academy/fita-adesiva-vip','/studio','/privacidade','/hero.webp','/admin']) {
      assert.equal((await fetch(base + path)).status, 200, path);
    }
    const home = await fetch(base);
    const homepage = await home.text();
    assert.equal(home.headers.get('content-type'),'text/html; charset=utf-8');
    assert.equal(Number(home.headers.get('content-length')),Buffer.byteLength(homepage));
    assert.equal(home.headers.get('transfer-encoding'),null);
    assert.match(homepage, /<source media="\(max-width: 660px\)" srcset="\/hero-mobile\.webp"/);
    assert.match(homepage, /<source media="\(max-width: 1100px\)" srcset="\/hero-tablet\.webp"/);
    assert.match(homepage, /<img src="\/hero-desktop\.webp"/);
    assert.doesNotMatch(homepage, /hero3d/);
    assert.match(homepage, /id="hero-video" muted loop playsinline preload="none" data-src="\/video-hero\.mp4"/);
    assert.match(homepage, /<source src="\/video-cabelos\.mp4" type="video\/mp4">/);
    for (const path of ['/video-hero.mp4','/video-cabelos.mp4']) {
      const head = await fetch(base + path,{method:'HEAD'});
      assert.equal(head.status,200);
      assert.equal(head.headers.get('content-type'),'video/mp4');
      const size = Number(head.headers.get('content-length'));
      assert.ok(size > 1000);
      const range = await fetch(base + path,{headers:{Range:'bytes=0-31'}});
      assert.equal(range.status,206);
      assert.equal(range.headers.get('content-range'),`bytes 0-31/${size}`);
      assert.equal(Buffer.from(await range.arrayBuffer()).toString('ascii',4,8),'ftyp');
      const end = await fetch(base + path,{headers:{Range:'bytes=-16'}});
      assert.equal(end.status,206);
      assert.equal((await end.arrayBuffer()).byteLength,16);
      assert.equal((await fetch(base + path,{headers:{Range:`bytes=${size}-`}})).status,416);
    }
    assert.doesNotMatch(await fetch(base + '/academy').then(r => r.text()), /hero-(desktop|tablet|mobile)\.webp.*fetchpriority/);
    for (const file of ['hero-mobile.webp','hero-tablet.webp','hero-desktop.webp','academy-pratica.webp']) {
      const media = await fetch(base + '/' + file);
      assert.equal(media.status,200);
      assert.equal(media.headers.get('content-type'),'image/webp');
      const bytes = Buffer.from(await media.arrayBuffer());
      assert.equal(bytes.toString('ascii',8,12),'WEBP');
    }
    const health = await fetch(base + '/healthz');
    assert.equal(health.headers.get('content-type'),'application/json; charset=utf-8');
    assert.equal(Number(health.headers.get('content-length')),Buffer.byteLength(JSON.stringify({status:'ok'})));
    assert.equal(health.headers.get('transfer-encoding'),null);
    assert.deepEqual(await health.json(), {status:'ok'});
    assert.equal((await fetch(base + '/academy/curso-inexistente')).status,404);
    assert.equal((await fetch(base + '/api/admin/requests')).status,401);
    assert.deepEqual(await (await fetch(base + '/api/config')).json(),{simulator:'https://simulador.example.com/'});
    assert.equal((await post({...payload,consent:false})).status,422);
    assert.equal((await post(payload)).status,202);
    assert.equal((await post(payload)).status,202);
    assert.equal((await post({...payload,id:randomUUID(),kind:'avancado-vip'})).status,202);
    const list = async () => (await fetch(base + '/api/admin/requests',{headers:adminHeaders})).json();
    assert.equal((await list()).length,2);
    const changed = await fetch(base + '/api/admin/requests/' + payload.id,{
      method:'PATCH',headers:{...adminHeaders,'Content-Type':'application/json'},
      body:JSON.stringify({status:'em_contato'})
    });
    assert.equal(changed.status,200);
    const req = (path, method = 'GET', body, auth = {}) => fetch(base+path,{method,
      headers:{...(body ? {'Content-Type':'application/json'} : {}),...auth},
      body:body ? JSON.stringify(body) : undefined});
    const admin = (path, body) => req('/api/admin/'+path,'POST',body,adminHeaders);
    const appointment = {...payload,id:randomUUID(),kind:'agendamento',details:'Preferência: 1 jan. 2035 às 09:00'};
    assert.equal((await post(appointment)).status,202);
    assert.equal((await list()).find(row => row.id === appointment.id).status,'nova');
    assert.equal((await req('/api/admin/requests/'+appointment.id,'PATCH',{status:'confirmada'},adminHeaders)).status,200);
    assert.equal((await list()).find(row => row.id === appointment.id).status,'confirmada');
    assert.equal((await req('/api/admin/requests/'+payload.id,'PATCH',{status:'confirmada'},adminHeaders)).status,422);
    const assessmentBytes = await readFile(new URL('./public/hero.webp',import.meta.url));
    const assessment = {...payload,id:randomUUID(),kind:'avaliacao',photo:'data:image/webp;base64,'+assessmentBytes.toString('base64')};
    assert.equal((await req('/api/requests/assessment','POST',{...assessment,photo:'data:image/png;base64,AAAA'})).status,422);
    assert.equal((await req('/api/requests/assessment','POST',assessment)).status,202);
    assert.equal((await req('/api/requests/assessment','POST',assessment)).status,202);
    const photoPath = '/api/admin/requests/'+assessment.id+'/photo';
    assert.equal((await req(photoPath)).status,401);
    const assessmentRows = (await list()).filter(row => row.id === assessment.id);
    assert.equal(assessmentRows.length,1);
    assert.equal(assessmentRows[0].has_photo,1);
    assert.equal(assessmentRows[0].photo,undefined);
    const assessmentPhoto = await req(photoPath,'GET',null,adminHeaders);
    assert.equal(assessmentPhoto.headers.get('content-type'),'image/webp');
    assert.deepEqual(Buffer.from(await assessmentPhoto.arrayBuffer()),assessmentBytes);
    const makeSlot = starts => admin('slots',{starts}).then(r => r.json());
    const a = await makeSlot('2035-01-01T12:00:00Z');
    const b = await makeSlot('2035-01-01T13:00:00Z');
    const reserve = slot => req('/api/bookings','POST',{slot,name:'Reserva Teste',phone:payload.phone,consent:true});
    const attempts = await Promise.all([reserve(a.id),reserve(a.id)]);
    assert.deepEqual(attempts.map(r => r.status).sort(),[201,409]);
    const booking = await attempts.find(r => r.ok).json();
    const bookPath = '/api/bookings/'+booking.id;
    const bookAuth = {Authorization:'Bearer '+booking.secret};
    assert.equal((await req(bookPath)).status,404);
    assert.equal((await admin('slots',{id:a.id,closed:true})).status,409);
    assert.equal((await req(bookPath,'PATCH',{action:'reagendar',slot:b.id},bookAuth)).status,200);
    assert.equal((await req(bookPath,'PATCH',{action:'cancelar'},bookAuth)).status,200);
    assert.equal((await req('/api/slots').then(r=>r.json())).length,2);

    const photoBytes = await readFile(new URL('./public/hero.webp',import.meta.url));
    const upload = (mime, body) => fetch(base+'/api/admin/media?title=Teste',{method:'POST',headers:{...adminHeaders,'Content-Type':mime},body});
    assert.equal((await upload('image/png',photoBytes)).status,422);
    const photo = await (await upload('image/webp',photoBytes)).json();
    const pdf = await (await upload('application/pdf',Buffer.from('%PDF-1.7\nTest fixture'))).json();
    assert.equal((await req('/api/media/'+photo.id)).status,404);
    const story = {kind:'story',title:'Teste',before:photo.id,after:photo.id,published:true};
    assert.equal((await admin('editorial',story)).status,422);
    const {id:storyId} = await (await admin('editorial',{...story,authorized:true})).json();
    assert.equal((await req('/api/media/'+photo.id)).status,200);
    assert.equal((await admin('editorial',{...story,id:storyId,published:false})).status,200);
    assert.equal((await req('/api/media/'+photo.id)).status,404);

    assert.match(homepage, /<section class="section results-film" aria-labelledby="results-film-title">/);
    assert.match(homepage, /<div class="results-film-frame" hidden>/);
    assert.match(homepage, /id="results-film-track"/);
    assert.match(homepage, /id="instagram-posts"/);
    assert.match(homepage, /href="\/academy#formacoes">Comparar formações/);
    const social = {kind:'social',title:'Post de teste',url:'https://www.instagram.com/p/example/',media:photo.id};
    assert.equal((await admin('editorial',{...social,media:pdf.id,published:true})).status,422);
    const {id:socialId} = await (await admin('editorial',social)).json();
    assert.equal((await req('/api/media/'+photo.id)).status,404);
    assert.equal((await admin('editorial',{...social,id:socialId,published:true})).status,200);
    const instagram = await req('/api/editorial').then(r => r.json());
    assert.equal(instagram.social.find(post => post.id === socialId).media,photo.id);
    assert.equal((await req('/api/media/'+photo.id)).status,200);
    assert.equal((await admin('editorial',{...social,id:socialId,published:false})).status,200);
    assert.equal((await req('/api/media/'+photo.id)).status,404);

    const promotion = {kind:'promotion',title:'Oferta de teste',description:'Oferta para novas clientes.'};
    const editorial = () => req('/api/editorial').then(r => r.json());
    const {id:promotionId} = await (await admin('editorial',promotion)).json();
    assert.equal((await editorial()).promotions.length,0);
    assert.equal((await admin('editorial',{...promotion,id:promotionId,media:pdf.id,published:true})).status,422);
    assert.equal((await admin('editorial',{...promotion,id:promotionId,published:true})).status,200);
    assert.equal((await editorial()).promotions[0].description,promotion.description);
    assert.equal((await admin('editorial',{...promotion,id:promotionId,media:photo.id,published:true})).status,200);
    assert.equal((await editorial()).promotions[0].mediaType,'image/webp');
    assert.equal((await req('/api/media/'+photo.id)).status,200);
    const videoBytes = await readFile(new URL('./public/video-cabelos.mp4',import.meta.url));
    const promotionVideo = await (await upload('video/mp4',videoBytes)).json();
    assert.equal((await admin('editorial',{...promotion,id:promotionId,description:'',media:promotionVideo.id,published:true})).status,200);
    assert.equal((await editorial()).promotions[0].mediaType,'video/mp4');
    assert.equal((await req('/api/media/'+promotionVideo.id,'GET',null,{Range:'bytes=0-15'})).status,206);
    assert.equal((await admin('editorial',{...promotion,id:promotionId,media:promotionVideo.id,published:false})).status,200);
    assert.equal((await editorial()).promotions.length,0);
    assert.equal((await req('/api/media/'+promotionVideo.id)).status,404);

    const portrait = {kind:'hero',title:'Tatiane',description:'Apresentação',published:true};
    assert.equal((await admin('editorial',{...portrait,media:photo.id})).status,200);
    assert.equal((await editorial()).hero.media,photo.id);
    assert.equal((await req('/api/media/'+photo.id)).status,200);
    assert.equal((await admin('editorial',{...portrait,media:''})).status,200);
    assert.equal((await editorial()).hero.media,'');
    assert.equal((await editorial()).hero.description,portrait.description);
    assert.equal((await req('/api/media/'+photo.id)).status,404);

    const student = await (await admin('learners',{name:'Aluna de Teste'})).json();
    const other = await (await admin('learners',{name:'Outra Aluna'})).json();
    const studentAuth = {Authorization:'Bearer '+student.secret};
    const otherAuth = {Authorization:'Bearer '+other.secret};
    const course = 'avancado-vip';
    const {id:lesson} = await (await admin('editorial',{kind:'lesson',course,title:'Fundamentos',media:pdf.id,published:true})).json();
    assert.equal((await req('/api/student','GET',null,studentAuth).then(r=>r.json())).lessons.length,0);
    assert.equal((await admin('enrollments',{learner:student.id,course})).status,200);
    assert.equal((await req('/api/student/progress','POST',{lesson},studentAuth)).status,200);
    assert.equal((await req('/api/student/progress','POST',{lesson},otherAuth)).status,404);
    assert.equal((await req('/api/media/'+pdf.id)).status,404);
    const mediaAuth = await req('/api/student/media-access','POST',null,studentAuth);
    const cookie = mediaAuth.headers.get('set-cookie').split(';')[0];
    const partial = await req('/student-media/'+pdf.id,'GET',null,{Cookie:cookie,Range:'bytes=0-3'});
    assert.equal(partial.status,206);
    assert.equal(await partial.text(),'%PDF');
    assert.equal((await req('/student-media/'+pdf.id)).status,404);

    assert.equal((await admin('editorial',{kind:'offer',course,title:'Teste',cents:360000,published:true})).status,200);
    const checkout = await req('/api/checkout','POST',{course},otherAuth);
    assert.equal(checkout.status,200);
    assert.match((await checkout.json()).url,/mercadopago/);
    const payPath = '/api/payments/webhook?data.id=21';
    const ts = '1893499200';
    const requestId = 'payment-test';
    const signature = createHmac('sha256',webhookSecret).update(`id:21;request-id:${requestId};ts:${ts};`).digest('hex');
    const notify = v => req(payPath,'POST',{type:'payment'},{'x-signature':`ts=${ts},v1=${v}`,'x-request-id':requestId});
    assert.equal((await notify('0'.repeat(64))).status,401);
    assert.equal((await notify(signature)).status,200);
    assert.equal((await notify(signature)).status,200);
    const paid = await req('/api/student','GET',null,otherAuth).then(r=>r.json());
    assert.deepEqual(paid.enrollments,[course]);
    assert.equal(paid.orders.length,1);
    const payment = JSON.parse(await readFile(providerState));
    await writeFile(providerState,JSON.stringify({...payment,status:'refunded',date_last_updated:'2030-01-02T12:00:00Z'}));
    assert.equal((await notify(signature)).status,200);
    assert.equal((await req('/api/student','GET',null,otherAuth).then(r=>r.json())).enrollments.length,0);
    assert.match(await req('/sitemap.xml').then(r=>r.text()),/tatiane.example.com\/academy/);

    await stop();
    await start();
    assert.equal((await list()).find(row => row.id === payload.id).status,'em_contato');
  } finally {
    await stop();
    await rm(directory,{recursive:true,force:true});
  }
});
