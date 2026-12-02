import { experience } from './experience.js';
import { api, element as e } from './ui.js';
const path = location.pathname;
const main = document.querySelector('main');
const money = new Intl.NumberFormat('pt-BR', {style:'currency', currency:'BRL'});
const objectives = ['Crescer em comprimento', 'Ganhar volume', 'Comprimento e volume'];
const textures = ['Liso', 'Ondulado', 'Cacheado', 'Crespo', 'Ainda não sei'];
const choices = values => values.map(value => '<option>' + value + '</option>').join('');

function form(kind) {
  const assessment = kind === 'avaliacao';
  return `<form class="form" id="solicitar">
    <h2>${assessment ? 'Solicite sua avaliação' : 'Receba informações sobre a turma'}</h2>
    <label>Seu nome<input name="name" autocomplete="name" required minlength="2" maxlength="120"></label>
    <label>Telefone com DDD<input name="phone" autocomplete="tel" type="tel" required maxlength="24"></label>
    <label>Observações (opcional)<textarea name="details" maxlength="350"></textarea></label>
    <label class="check"><input type="checkbox" name="consent" required><span>Autorizo o uso dos dados para responder a esta solicitação. <a href="/privacidade">Saiba mais</a>.</span></label>
    <button class="button">${assessment ? 'Solicitar avaliação' : 'Enviar interesse'}</button>
    <p class="status" role="status"></p>
  </form>`;
}

function connectForm(kind, preferences = () => '') {
  const element = document.querySelector('#solicitar');
  const status = element.querySelector('.status');
  const button = element.querySelector('button');
  let id = crypto.randomUUID();
  element.addEventListener('submit', async event => {
    event.preventDefault();
    const data = new FormData(element);
    const details = [preferences(), data.get('details')].filter(Boolean).join('\n');
    button.disabled = true;
    status.textContent = 'Enviando…';
    try {
      const response = await fetch('/api/requests', {
        method:'POST', headers:{'Content-Type':'application/json'},
        body:JSON.stringify({id,kind,name:data.get('name'),phone:data.get('phone'),details,consent:data.has('consent')})
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      element.reset();
      id = crypto.randomUUID();
      status.textContent = 'Solicitação recebida. Aguarde o contato para confirmar os próximos passos.';
    } catch (error) {
      status.textContent = error instanceof TypeError ? 'Falha na conexão. Tente novamente.' : error.message;
    } finally {
      button.disabled = false;
    }
  });
}

function studio() {
  document.title = 'Hair Studio — Tatiane Tognasca';
  main.innerHTML = `<section class="page"><p class="eyebrow">CONSULTORIA PERSONALIZADA</p><h1 class="page-title">Hair Studio</h1>
    <p>Conte o que você deseja mudar. Suas preferências acompanham o pedido de avaliação.</p>
    <div class="two-col"><form id="preferences" class="form"><h2>Imagine o resultado</h2>
    <label>Seu objetivo<select name="objective">${choices(objectives)}</select></label>
    <label>Textura atual<select name="texture">${choices(textures)}</select></label>
    <label>Comprimento atual<select name="current">${choices(['Curto','Na altura dos ombros','Abaixo dos ombros','Abaixo da cintura'])}</select></label>
    <label>Comprimento desejado<select name="length">${choices(['Quero conversar sobre isso','Até os ombros','Até o meio das costas','Até a cintura','Abaixo da cintura'])}</select></label>
    <label>Manutenção<select name="care">${choices(['Quero orientação','Prefiro uma rotina simples','Posso me dedicar aos cuidados'])}</select></label>
    <p id="recommendation" class="status" role="status"></p><p id="simulator"></p></form>${form('avaliacao')}</div></section>`;
  const preferences = document.querySelector('#preferences');
  preferences.addEventListener('submit', event => event.preventDefault());
  function recommend() {
    const objective = preferences.elements.objective.selectedIndex;
    document.querySelector('#recommendation').textContent = [
      'Na avaliação, converse sobre como integrar o comprimento desejado ao corte atual.',
      'Na avaliação, explore a distribuição de volume nas áreas onde você quer mais preenchimento.',
      'Na avaliação, compare opções de comprimento e distribuição de volume para manter o movimento.'
    ][objective];
  }
  preferences.addEventListener('change', recommend);
  recommend();
  const labels = ['Objetivo', 'Textura', 'Comprimento atual', 'Comprimento desejado', 'Manutenção'];
  connectForm('avaliacao', () => Array.from(new FormData(preferences).values()).map((v,i) => labels[i] + ': ' + v).join('\n'));
  api('/api/editorial').then(({links: {simulator}}) => {
    if (!simulator) return;
    const link = document.createElement('a');
    link.href = simulator;
    link.textContent = 'Abrir simulador Mega Hair AI ↗';
    document.querySelector('#simulator').append(link);
  }).catch(() => {});
  if (location.hash === '#solicitar') document.querySelector('#solicitar').scrollIntoView();
}

async function academy() {
  const response = await fetch('/courses.json');
  if (!response.ok) throw new Error();
  const courses = await response.json();
  const course = courses.find(item => path === '/academy/' + item.id);
  if (!course) {
    document.title = 'Tati Mega Hair Academy';
    main.innerHTML = `<section class="academy-stage">
      <div class="academy-stage-copy">
        <p class="academy-signature"><span>Tati Mega Hair</span><small>by Tatiane <em>Tognasca</em></small></p>
        <h1>Powerful Hair<br><em>Method.</em></h1>
        <p>Formação em Mega Hair com Tatiane Tognasca. Da primeira aplicação ao aperfeiçoamento da sua técnica.</p>
        <div class="academy-actions"><a class="button" href="#formacoes">Ver formações ↓</a><a href="/aluna">Área da aluna ↗</a></div>
      </div>
      <img src="/video-cabelos-poster.webp" alt="" width="1280" height="720" fetchpriority="high">
    </section>
    <section class="section academy-catalog" id="formacoes">
      <div class="academy-catalog-heading"><h2>Escolha sua formação</h2><p>Compare o formato, o investimento e o programa de cada curso.</p></div>
      <div class="academy-grid">${courses.map(item => `<article class="academy-course">
        <p class="eyebrow">${item.duration}</p><h3>${item.title}</h3><p>${item.description}</p>
        <div class="academy-course-footer"><strong>${money.format(item.price)}</strong><a href="/academy/${item.id}" aria-label="Ver programa de ${item.title}">Ver programa ↗</a></div>
      </article>`).join('')}</div>
    </section>`;
    if (location.hash === '#formacoes') document.querySelector('#formacoes').scrollIntoView();
    return;
  }
  document.title = course.title + ' — Tati Mega Hair Academy';
  main.innerHTML = `<section class="academy-stage academy-stage-detail"><div class="academy-stage-copy">
  <p><a href="/academy#formacoes">← Todas as formações</a></p>
  <h1>${course.title}</h1><p>${course.description}</p><p><strong>${course.duration} · ${money.format(course.price)}</strong></p>
  <div class="academy-actions"><a class="button" href="#solicitar">Tenho interesse ↗</a><a href="/aluna">Área da aluna ↗</a></div>
  </div><img src="/video-cabelos-poster.webp" alt="" width="1280" height="720"></section>
  <section class="page academy-detail"><div class="two-col"><div><h2>Programa</h2><ol class="program">${course.program.map(item => '<li>' + item + '</li>').join('')}</ol><p>${course.included}</p><p class="subtle">Confirme datas, condições de pagamento e disponibilidade com a equipe.</p></div>${form(course.id)}</div></section>`;
  connectForm(course.id);
  if (location.hash === '#solicitar') document.querySelector('#solicitar')?.scrollIntoView();
  api('/api/editorial').then(({cohorts,links}) => {
    if (links?.whatsapp) {
      const contact = document.createElement('a');
      contact.className = 'text-link';
      contact.textContent = 'Tirar dúvidas pelo WhatsApp ↗';
      contact.href = 'https://wa.me/' + links.whatsapp + '?text=' + encodeURIComponent('Olá! Gostaria de informações sobre o curso ' + course.title + '.');
      document.querySelector('#solicitar')?.append(contact);
    }
    const relevant = cohorts.filter(r => r.course === course.id);
    if (!relevant.length) return;
    const group = document.createElement('section');
    const heading = document.createElement('h2');
    heading.textContent = 'Turmas';
    group.append(heading);
    for (const item of relevant) {
      const article = document.createElement('article');
      const title = document.createElement('h3');
      title.textContent = item.title;
      const description = document.createElement('p');
      description.textContent = new Intl.DateTimeFormat('pt-BR',{dateStyle:'long',timeZone:'America/Sao_Paulo'}).format(new Date(item.starts)) +
        (item.description ? ' · ' + item.description : '');
      article.append(title,description);
      group.append(article);
    }
    document.querySelector('.page').append(group);
  }).catch(() => {});
}

if (path === '/studio') studio();
else if (path.startsWith('/academy')) {
  academy().catch(() => {
    main.innerHTML = '<section class="page"><h1>Academy temporariamente indisponível</h1><a href="/academy">Tentar novamente</a></section>';
  });
} else if (path !== '/') {
  experience(path).catch(() => {
    main.textContent = 'Não foi possível carregar esta página. Tente novamente.';
  });
}

function resultsFilm(stories) {
  const photos = stories.filter(story => story.after).slice(-12).reverse();
  if (!photos.length) return;

  const section = document.querySelector('.results-film');
  const frame = section.querySelector('#results-film-image');
  const caption = section.querySelector('#results-film-caption');
  const controls = section.querySelector('.results-film-controls');
  const play = section.querySelector('#results-film-play');
  const position = section.querySelector('#results-film-position');
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let current = 0;
  let playing = !motion.matches;
  let visible = false;
  let timer;

  function show(index) {
    current = (index + photos.length) % photos.length;
    const photo = photos[current];
    const previous = frame.lastElementChild;
    const next = e('img',{src:'/api/media/'+photo.after,alt:photo.title,decoding:'async'});
    frame.replaceChildren(next);
    if (previous?.complete && previous.naturalWidth) {
      previous.alt = '';
      previous.className = 'results-film-outgoing';
      frame.prepend(previous);
      next.addEventListener('load',() => {
        if (motion.matches) previous.remove();
        else {
          next.className = 'results-film-incoming';
          previous.classList.add('is-fading');
          previous.addEventListener('animationend',() => previous.remove(),{once:true});
        }
      },{once:true});
      next.addEventListener('error',() => previous.remove(),{once:true});
    }
    caption.textContent = [photo.title,photo.technique,photo.length].filter(Boolean).join(' · ');
    position.textContent = (current + 1) + ' / ' + photos.length;
  }

  function sync() {
    clearInterval(timer);
    play.textContent = playing ? 'Pausar' : 'Reproduzir';
    position.setAttribute('aria-live',playing ? 'off' : 'polite');
    if (playing && visible && !document.hidden && photos.length > 1) {
      timer = setInterval(() => show(current + 1),5000);
    }
  }

  show(0);
  section.querySelector('.results-film-frame').hidden = false;
  section.querySelector('#results-film-empty').hidden = true;
  if (photos.length === 1) return;
  controls.hidden = false;
  for (const [id,step] of [['results-film-prev',-1],['results-film-next',1]]) {
    section.querySelector('#'+id).addEventListener('click',() => {
      playing = false;
      sync();
      show(current + step);
    });
  }
  play.addEventListener('click',() => { playing = !playing; sync(); });
  motion.addEventListener('change',() => { if (motion.matches) playing = false; sync(); });
  document.addEventListener('visibilitychange',sync);
  const observer = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; sync(); });
  observer.observe(frame);
  sync();
}

if (path === '/') {
  api('/api/editorial').then(({hero:entry,social,stories}) => {
    resultsFilm(stories);
    const posts = social.filter(post => post.media).slice(-6).reverse();
    document.querySelector('#instagram-posts').replaceChildren(...posts.map(post =>
      e('a',{class:'instagram-post',href:post.url},
        e('img',{src:'/api/media/'+post.media,alt:'',loading:'lazy',decoding:'async',width:360,height:450}),
        e('span',{},post.title,e('span',{'aria-hidden':'true'},'↗')))));
    if (!entry?.media) return;
    const portrait = new Image();
    portrait.className = 'hero-portrait';
    portrait.alt = 'Retrato de Tatiane Tognasca';
    portrait.onload = () => {
      const hero = document.querySelector('.hero');
      hero.classList.add('has-portrait');
      hero.prepend(portrait);
      hero.dispatchEvent(new Event('portraitloaded'));
    };
    portrait.src = '/api/media/' + entry.media;
  }).catch(() => {});
}

if (path === '/') {
  const hero = document.querySelector('.hero');
  const video = document.querySelector('#hero-video');
  const control = document.querySelector('#hero-motion');
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const canLoad = () => !motion.matches && !navigator.connection?.saveData;
  let generation = 0;
  function showFallback() {
    generation++;
    video.pause();
    hero.classList.remove('has-video');
    control.hidden = true;
  }
  async function playHero() {
    if (!canLoad() || hero.classList.contains('has-portrait')) return;
    const request = ++generation;
    if (!video.getAttribute('src')) video.src = video.dataset.src;
    try {
      await video.play();
      if (generation !== request) return;
      hero.classList.add('has-video');
      control.hidden = false;
      control.textContent = 'Pausar vídeo';
    } catch {
      if (generation === request && !hero.classList.contains('has-video')) showFallback();
    }
  }
  control.addEventListener('click', () => {
    if (video.paused) void playHero();
    else {
      video.pause();
      control.textContent = 'Reproduzir vídeo';
    }
  });
  motion.addEventListener('change', () => canLoad() ? void playHero() : showFallback());
  video.addEventListener('error', showFallback);
  hero.addEventListener('portraitloaded', showFallback);
  void playHero();
}
