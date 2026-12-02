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
  const pageBody = page('PORTFÓLIO TATI MEGA HAIR','Transformações','Veja, lado a lado, o antes e o depois de cada trabalho publicado pela Tatiane.');
  pageBody.classList.add('portfolio-page');
  const {stories} = await api('/api/editorial');
  if (!stories.length) return pageBody.append(e('div',{class:'portfolio-empty'},
    e('p',{},'As próximas transformações serão publicadas aqui.'),
    link('Solicitar avaliação ↗','/studio#solicitar')));

  const filters = [['technique','Técnica'],['length','Comprimento'],['texture','Textura']].flatMap(([key,label]) => {
    const options = [...new Set(stories.map(r => r[key]).filter(Boolean))].sort((a,b) => a.localeCompare(b,'pt-BR'));
    return options.length ? [{key,label,control:select(key,options.map(v => [v,v]),'Todos')}] : [];
  });
  const count = e('p',{class:'portfolio-count',role:'status'});
  const results = e('div',{class:'gallery portfolio-gallery'});
  function draw() {
    const matches = stories.filter(r => filters.every(({key,control}) => !control.value || r[key] === control.value));
    count.textContent = matches.length + (matches.length === 1 ? ' transformação' : ' transformações');
    results.replaceChildren(...matches.map(story => {
      const pair = [['Antes',story.before],['Depois',story.after]].map(([label,id]) =>
        e('figure',{},e('img',{src:image(id),alt:label+' da aplicação: '+story.title,loading:'lazy',decoding:'async'}),e('figcaption',{},label)));
      const attributes = [story.technique,story.length,story.texture].filter(Boolean);
      return e('article',{class:'portfolio-card'},e('div',{class:'portfolio-pair'},pair),
        e('div',{class:'portfolio-card-copy'},e('h2',{},story.title),
          attributes.length ? e('ul',{class:'portfolio-attributes'},attributes.map(value => e('li',{},value))) : null,
          paragraphs(story.description),
          story.video ? e('video',{class:'story-video',src:image(story.video),controls:true,preload:'none',playsinline:true,'aria-label':story.title}) : null));
    }));
    if (!matches.length) results.append(e('p',{class:'portfolio-empty'},'Nenhuma transformação combina com os filtros selecionados.'));
  }
  for (const filter of filters) filter.control.addEventListener('change',draw);
  if (filters.length) pageBody.append(e('div',{class:'portfolio-filters','aria-label':'Filtros do portfólio',role:'group'},
    filters.map(({label,control}) => field(label,control)),
    action('Limpar filtros',() => { for (const {control} of filters) control.value = ''; draw(); })));
  pageBody.append(count,results);
  draw();
}

async function profile() {
  const main = document.querySelector('main');
  const {hero,links,social} = await api('/api/editorial').catch(() => ({links:{},social:[]}));
  const instagram = links.instagram || 'https://www.instagram.com/tati_especialista_em_mega_hair/';
  const cover = e('section',{class:hero?.media ? 'profile-cover profile-with-photo' : 'profile-cover'},
    e('div',{class:'profile-cover-copy'},
      e('p',{class:'eyebrow'},'ESPECIALISTA EM MEGA HAIR'),
      e('h1',{},'Tatiane ',e('em',{},'Tognasca')),
      e('p',{class:'profile-intro'},'Atendimento personalizado e formação profissional pelo Powerful Hair Method.'),
      e('a',{class:'button',href:'/agenda'},'Agendar avaliação ↗')),
    hero?.media ? e('div',{class:'profile-photo'},
      e('img',{src:image(hero.media),alt:'Retrato de Tatiane Tognasca',fetchpriority:'high',decoding:'async'})) : null);
  const bio = paragraphs(hero?.description);
  const biography = bio.length ? e('section',{class:'section profile-biography'},
    e('h2',{},'Sobre Tatiane'),e('div',{class:'profile-bio'},bio,
      e('div',{class:'profile-links'},link('Conhecer a Academy ↗','/academy'),link('Instagram ↗',instagram)))) : null;
  const posts = social.length ? e('section',{class:'section profile-social'},e('h2',{},'No Instagram'),
    e('div',{class:'profile-social-grid'},social.map(post => e('article',{},
      post.media ? e('a',{href:post.url,'aria-label':'Abrir publicação: '+post.title},
        e('img',{src:image(post.media),alt:'',loading:'lazy',decoding:'async'})) : null,
      e('div',{class:'profile-post-copy'},e('h3',{},post.title),paragraphs(post.description),link('Ver publicação ↗',post.url)))))) : null;
  main.replaceChildren(cover,...[biography,posts].filter(Boolean));
}

async function concierge() {
  const main = document.querySelector('main');
  const heading = e('section',{class:'section support-intro concierge-intro'},
    e('h1',{},'Concierge'),
    e('p',{},'Agende uma avaliação, conte como quer transformar seu cabelo ou encontre a formação certa para você.'));

  const destinations = [
    ['Agendar avaliação','Envie sua preferência de horário. A Tatiane confirma a disponibilidade pelo WhatsApp.','Enviar pedido','/agenda'],
    ['Avaliar meu cabelo','Conte seus objetivos e, se quiser, envie uma foto de costas com o cabelo solto.','Abrir Hair Studio','/studio'],
    ['Conhecer os cursos','Compare programas, duração e formatos de formação com a Tatiane.','Ver formações','/academy#formacoes']
  ];
  const cards = e('div',{class:'concierge-cards'},destinations.map(([title,description,label,href]) =>
    e('article',{class:'concierge-card'},e('h2',{},title),e('p',{},description),
      e('a',{class:'text-link',href},label,' ',e('span',{'aria-hidden':'true'},'↗')))));
  const questions = e('div',{class:'concierge-faq'});
  const defaults = [
    {title:'O envio do pedido já confirma meu horário?',description:'A Tatiane confere a disponibilidade e confirma o horário com você pelo WhatsApp.'},
    {title:'Qual foto ajuda na avaliação?',description:'Prefira uma foto de costas, com o cabelo solto, em boa luz e mostrando o comprimento. O envio é opcional.'},
    {title:'Como saber qual curso combina comigo?',description:'Na Academy, compare o programa e o formato de cada curso. A página do curso tem um formulário para pedir informações à equipe.'}
  ];
  const contact = e('div',{class:'concierge-contact'},e('h2',{},'Fale com a equipe'),
    link('Instagram oficial ↗','https://www.instagram.com/tati_especialista_em_mega_hair/'));
  main.replaceChildren(heading,e('section',{class:'section concierge-services','aria-label':'Serviços'},cards),
    e('section',{class:'section concierge-help'},e('div',{},e('h2',{},'Dúvidas frequentes'),questions),contact));
  function addTopics(topics) {
    questions.append(...topics.map(topic => e('details',{class:'faq'},e('summary',{},topic.title),paragraphs(topic.description))));
  }
  addTopics(defaults);
  try {
    const {faq,links} = await api('/api/editorial');
    addTopics(faq);
    if (links.whatsapp) contact.append(link('Conversar no WhatsApp ↗','https://wa.me/'+links.whatsapp));
  } catch {
    // The main service links and default questions remain available.
  }
}

async function agenda() {
  const main = document.querySelector('main');
  const body = e('section',{class:'section agenda-workspace',id:'pedido'});
  const hero = e('section',{class:'agenda-hero'},
    e('div',{class:'agenda-hero-copy'},
      e('p',{class:'eyebrow'},'ATENDIMENTO COM TATIANE TOGNASCA'),
      e('h1',{},'Agende sua avaliação'),
      e('p',{},'Converse sobre comprimento, volume e o método mais adequado para o seu cabelo.'),
      e('a',{class:'button',href:'#pedido'},'Solicitar um horário ↓')),
    e('img',{src:'/video-cabelos-poster.webp',alt:'',width:1280,height:720,fetchpriority:'high'}));
  main.replaceChildren(hero,body);
  const access = e('section',{class:'booking-access'});
  const current = new URLSearchParams(location.hash.slice(1));
  let requestId = crypto.randomUUID();
  const appointment = form([
    e('h2',{},'Pedido de agendamento'),
    field('Seu nome',input('name',{autocomplete:'name',minlength:2,maxlength:120})),
    field('WhatsApp com DDD',input('phone',{type:'tel',autocomplete:'tel',maxlength:24})),
    field('Data e hora de preferência (opcional)',input('preferred',{type:'datetime-local',required:false})),
    field('Observações (opcional)',e('textarea',{name:'notes',maxlength:350})),
    e('label',{class:'check'},input('consent',{type:'checkbox'}),'Autorizo o uso dos meus dados para contato sobre este pedido.')
  ],'Enviar pedido de agendamento',async (values,feedback) => {
    const preferred = values.preferred ? date(values.preferred+'-03:00') : '';
    const details = [preferred && 'Preferência: '+preferred,values.notes.trim()].filter(Boolean).join(' · ');
    await api('/api/requests',{method:'POST',body:{id:requestId,kind:'agendamento',name:values.name,
      phone:values.phone,details,consent:values.consent === 'on'}});
    requestId = crypto.randomUUID();
    appointment.reset();
    feedback.textContent = 'Pedido enviado. Aguarde o contato da Tatiane para confirmar o horário.';
  });
  body.append(e('div',{class:'agenda-request-grid'},
    e('aside',{class:'agenda-process'},e('h2',{},'Como funciona'),
      e('ol',{},
        e('li',{},e('strong',{},'Envie seu pedido'),e('p',{},'Informe seu WhatsApp e, se já souber, o horário de sua preferência.')),
        e('li',{},e('strong',{},'Aguarde o retorno'),e('p',{},'A Tatiane confere a disponibilidade e combina o horário com você pelo WhatsApp.'))),
      e('p',{class:'agenda-timezone'},'Horários de Brasília.')),
    appointment),access);
  if (location.hash === '#pedido') body.scrollIntoView();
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
      await manage(id,secret);
    }));
    access.append(action('Cancelar reserva',async event => {
      if (!confirm('Confirma o cancelamento do horário?')) return;
      event.currentTarget.disabled = true;
      try {
        await api('/api/bookings/'+id,{method:'PATCH',token:secret,body:{action:'cancelar'}});
        await manage(id,secret);
      } catch (error) { feedback.textContent = error.message; }
      finally { access.querySelector('button')?.removeAttribute('disabled'); }
    }));
  }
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
