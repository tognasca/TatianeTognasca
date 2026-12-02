import { element as e, action, field, input, select, api, status, form, link, date, money } from './ui.js';

const image = id => '/api/media/' + id;
const paragraphs = value => (value || '').split(/\n+/).filter(Boolean).map(line => e('p',{},line));
function page(label, title, intro) {
  const content = e('section',{class:'page'},e('p',{class:'eyebrow'},label),e('h1',{class:'page-title'},title),intro ? e('p',{},intro) : null);
  document.querySelector('main').replaceChildren(content);
  return content;
}
export async function experience(path) {
  if (path === '/agenda') return agenda();
  if (path === '/aluna') return student();
  if (path === '/transformacoes') return gallery();
  if (path === '/concierge') return concierge();
  if (path === '/sobre') return profile();
}

async function gallery() {
  const pageBody = page('PORTFÓLIO','Transformações');
  const {stories} = await api('/api/editorial');
  if (!stories.length) return pageBody.append(e('p',{},'A galeria será atualizada conforme a publicação de trabalhos autorizados.'),
    link('Solicitar avaliação →','/studio#solicitar'));
  const filters = [['technique','Técnica'],['length','Comprimento'],['texture','Textura']].map(([key,label]) => {
    const options = [...new Set(stories.map(r => r[key]).filter(Boolean))];
    return {key,label,control:select(key,options.map(v => [v,v]),'Todos')};
  });
  const results = e('div',{class:'gallery'});
  function draw() {
    results.replaceChildren(...stories.filter(r => filters.every(({key,control}) => !control.value || r[key] === control.value)).map(r => {
      const range = e('input',{type:'range',min:0,max:100,value:50});
      const before = e('img',{src:image(r.before),alt:'Antes da aplicação: '+r.title,loading:'lazy'});
      const after = e('img',{src:image(r.after),alt:'Depois da aplicação: '+r.title,loading:'lazy'});
      after.className = 'after';
      function compare() { after.style.clipPath = 'inset(0 0 0 '+range.value+'%)'; }
      range.addEventListener('input',compare);
      compare();
      return e('article',{},e('h2',{},r.title),e('div',{class:'compare'},before,after),
        field('Comparar antes e depois',range),e('p',{},[r.technique,r.length,r.texture].filter(Boolean).join(' · ')),paragraphs(r.description),
        r.video ? e('video',{class:'story-video',src:image(r.video),controls:true,preload:'none',playsinline:true}) : null);
    }));
  }
  for (const filter of filters) filter.control.addEventListener('change',draw);
  draw();
  pageBody.append(e('div',{class:'actions'},filters.map(({label,control}) => field(label,control))),results);
}

async function profile() {
  const body = page('MEGA HAIR & FORMAÇÃO PROFISSIONAL','Tatiane Tognasca','Atendimento personalizado e formação profissional pelo Powerful Hair Method.');
  const {hero,links,social} = await api('/api/editorial');
  if (hero?.media) body.append(e('img',{src:image(hero.media),alt:'Tatiane Tognasca',class:'portrait'}));
  body.append(paragraphs(hero?.description),link('Conhecer a Academy →','/academy'),
    link('Instagram ↗',links.instagram || 'https://www.instagram.com/tati_especialista_em_mega_hair/'));
  if (social.length) body.append(e('h2',{},'No Instagram'),
    ...social.map(post => e('article',{},e('h3',{},post.title),paragraphs(post.description),link('Ver publicação ↗',post.url))));
}

async function concierge() {
  const body = page('ATENDIMENTO','Concierge','Escolha uma dúvida para encontrar a próxima etapa.');
  const {faq,links} = await api('/api/editorial');
  const topics = [
    {title:'Como solicitar uma avaliação?',description:'No Hair Studio, conte o que deseja mudar e envie seus dados. Se já souber quando pode vir, consulte a agenda.'},
    {title:'Como escolher um curso?',description:'A Academy reúne programas, formatos e o canal de interesse para cada formação.'},
    ...faq
  ];
  for (const topic of topics) body.append(e('details',{class:'faq'},e('summary',{},topic.title),paragraphs(topic.description)));
  body.append(e('div',{class:'actions'},link('Hair Studio →','/studio'),link('Agenda →','/agenda'),link('Academy →','/academy'),
    links.whatsapp ? link('Falar com a equipe ↗','https://wa.me/'+links.whatsapp) : null));
}

async function agenda() {
  const body = page('HORÁRIO DE BRASÍLIA','Agenda','Consulte os horários de avaliação disponibilizados pela equipe.');
  const booking = e('section',{class:'two-col'});
  const access = e('section',{class:'booking-access'});
  body.append(booking,access);
  const current = new URLSearchParams(location.hash.slice(1));
  async function manage(id, secret) {
    const fresh = await api('/api/bookings/'+id,{token:secret});
    const feedback = status();
    const active = fresh.status === 'reservada' && Date.parse(fresh.starts) > Date.now();
    access.replaceChildren(e('h2',{},'Sua reserva'),e('p',{},date(fresh.starts)+' · '+fresh.status),feedback);
    if (!active) return;
    const slots = await api('/api/slots');
    if (slots.length) access.append(form([
      field('Novo horário',select('slot',slots.map(row => [row.id,date(row.starts)])))
    ],'Confirmar novo horário',async data => {
      await api('/api/bookings/'+id,{method:'PATCH',token:secret,body:{action:'reagendar',slot:data.slot}});
      await Promise.all([manage(id,secret),renderBooking()]);
    }));
    access.append(action('Cancelar reserva',async event => {
      if (!confirm('Confirma o cancelamento do horário?')) return;
      event.currentTarget.disabled = true;
      try {
        await api('/api/bookings/'+id,{method:'PATCH',token:secret,body:{action:'cancelar'}});
        await Promise.all([manage(id,secret),renderBooking()]);
      } catch (error) { feedback.textContent = error.message; }
      finally { access.querySelector('button')?.removeAttribute('disabled'); }
    }));
  }
  async function renderBooking() {
    const slots = await api('/api/slots');
    booking.replaceChildren(slots.length ? form([
      e('h2',{},'Escolha seu horário'),
      field('Data e hora',select('slot',slots.map(row => [row.id,date(row.starts)]))),
      field('Seu nome',input('name',{autocomplete:'name',maxlength:120})),
      field('Telefone com DDD',input('phone',{type:'tel',autocomplete:'tel',maxlength:24})),
      e('label',{class:'check'},input('consent',{type:'checkbox'}),'Autorizo o uso dos dados para administrar esta reserva.')
    ],'Reservar avaliação',async data => {
      const result = await api('/api/bookings',{method:'POST',body:{...data,consent:true}});
      const url = location.origin + '/agenda#' + new URLSearchParams(result);
      history.replaceState(null,'',url);
      await Promise.all([manage(result.id,result.secret),renderBooking()]);
      access.prepend(e('p',{},'Horário reservado. Guarde este link para consultar, reagendar ou cancelar.'),
        field('Link privado da reserva',input('private-link',{value:url,readonly:true})));
    }) : e('p',{},'A equipe ainda não liberou horários. ',link('Solicitar avaliação →','/studio#solicitar')));
  }
  await renderBooking();
  if (current.has('id') && current.has('secret')) {
    try { await manage(current.get('id'),current.get('secret')); }
    catch (error) { access.replaceChildren(e('p',{role:'status'},error.message)); }
  }
}

async function student() {
  const body = page('TATI MEGA HAIR ACADEMY','Área da aluna','Use o código individual fornecido pela equipe.');
  const portal = e('div',{class:'portal'});
  body.append(portal);
  let token = '';
  const [{offers},courses] = await Promise.all([api('/api/editorial'),api('/courses.json')]);
  const title = id => courses.find(c => c.id === id)?.title || id;
  function login() {
    portal.replaceChildren(form([field('Código de acesso',input('token',{type:'password',autocomplete:'current-password',maxlength:43}))],'Entrar',async data => {
      token = data.token.trim();
      try { await dashboard(); } catch (error) { token = ''; throw error; }
    }),link('Solicitar acesso à equipe →','/academy'));
  }
  async function dashboard() {
    const data = await api('/api/student',{token});
    await api('/api/student/media-access',{method:'POST',token});
    const feedback = status();
    portal.replaceChildren(e('h2',{},'Olá, '+data.name),action('Sair',async () => {
      try { await api('/api/student/media-logout',{method:'POST'}); }
      finally { token = ''; login(); }
    }),feedback,e('h2',{},'Meus cursos'));
    if (!data.enrollments.length) portal.append(e('p',{},'Seu acesso a cursos aparecerá aqui após a matrícula.'));
    for (const course of data.enrollments) {
      const lessons = data.lessons.filter(l => l.course === course);
      const completed = lessons.filter(l => data.progress.includes(l.id)).length;
      const group = e('section',{class:'lesson-group'},e('h3',{},title(course)),e('p',{},completed+' de '+lessons.length+' aulas concluídas'));
      for (const lesson of lessons) {
        const media = lesson.media ? '/student-media/'+lesson.media : '';
        const complete = action(data.progress.includes(lesson.id) ? 'Concluída' : 'Marcar como concluída',async () => {
          complete.disabled = true;
          try { await api('/api/student/progress',{method:'POST',token,body:{lesson:lesson.id}}); await dashboard(); }
          catch (error) { feedback.textContent = error.message; complete.disabled = false; }
        });
        complete.disabled = data.progress.includes(lesson.id);
        group.append(e('details',{class:'faq'},e('summary',{},[lesson.module,lesson.title].filter(Boolean).join(' · ')),
          paragraphs(lesson.description),media && lesson.mediaType === 'video/mp4' ? e('video',{src:media,controls:true,preload:'none',playsinline:true}) : null,
          media && lesson.mediaType === 'application/pdf' ? link('Baixar material',media) : null,complete));
      }
      portal.append(group);
    }
    if (offers.length) {
      portal.append(e('h2',{},'Matrículas disponíveis'));
      for (const item of offers.filter(offer => !data.enrollments.includes(offer.course))) portal.append(e('p',{},action(title(item.course)+' · '+money(item.cents/100),async event => {
        const button = event.currentTarget;
        button.disabled = true;
        try { location.assign((await api('/api/checkout',{method:'POST',token,body:{course:item.course}})).url); }
        catch (error) { feedback.textContent = error.message; button.disabled = false; }
      })));
    }
    if (data.orders.length) portal.append(e('h2',{},'Histórico de pagamentos'),
      ...data.orders.map(r => e('p',{},title(r.course)+' · '+money(r.cents/100)+' · '+r.status)));
    if (data.certificates.length) portal.append(e('h2',{},'Certificados'),...data.certificates.map(r => e('p',{},link(r.title,'/student-media/'+r.media))));
    if (data.passport.length) portal.append(e('h2',{},'Meu passaporte capilar'),
      ...data.passport.map(r => e('article',{},e('h3',{},r.title),paragraphs(r.description))));
  }
  login();
}
