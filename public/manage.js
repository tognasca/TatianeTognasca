import { element as e, action, field, input, select, api, status, form, link, date, money } from './ui.js';

const types = {
  hero:['Retrato e apresentação',['media']],story:['Transformação',['before','after','video','technique','length','texture','authorized']],
  cohort:['Turma',['course','starts']],lesson:['Aula',['course','module','media']],offer:['Oferta de matrícula',['course','cents']],
  passport:['Passaporte capilar',['learner']],certificate:['Certificado',['learner','media']],social:['Post do Instagram',['url','media']],faq:['Pergunta frequente',[]],
  promotion:['Promoção',['media']],
  settings:['Links públicos',['simulator','instagram','whatsapp']]
};
const labels = {starts:'Início da turma (horário de Brasília)',video:'Vídeo autorizado',url:'Link da publicação no Instagram',length:'Comprimento',texture:'Textura',title:'Título',description:'Descrição',media:'Arquivo',before:'Foto anterior',after:'Foto posterior',technique:'Técnica',
  authorized:'Tenho autorização para publicar as duas fotos',module:'Módulo',course:'Curso',cents:'Valor em centavos',learner:'Conta',
  simulator:'URL HTTPS do simulador',instagram:'URL HTTPS do Instagram',whatsapp:'WhatsApp (55 + DDD + número)'};
const panel = (name, ...children) => e('details',{class:'admin-section'},e('summary',{},name),e('div',{class:'admin-section-body'},children));

export async function mountOperations(host, token) {
  const request = (path, options) => api('/api/admin/'+path,{token,...options});
  const [data,courses] = await Promise.all([request('operations'),api('/courses.json')]);
  const courseOptions = courses.map(r => [r.id,r.title]);
  const learnerOptions = data.learners.map(r => [r.id,r.name]);
  const feedback = status();
  function post(path, body) { return request(path,{method:'POST',body}); }
  async function refresh() {
    const open = [...host.querySelectorAll('details[open] > summary')].map(node => node.textContent);
    await mountOperations(host,token);
    for (const entry of host.querySelectorAll('details > summary')) entry.parentElement.open = open.includes(entry.textContent);
  }
  function command(label, fn) {
    return action(label,async () => {
      try { await fn(); await refresh(); }
      catch (error) { feedback.textContent = error.message; }
    });
  }

  function edit(record) {
    const [name,fields] = types[record.kind];
    const portrait = record.kind === 'hero';
    const promotion = record.kind === 'promotion';
    const upload = portrait || promotion
      ? input('mediaUpload',{type:'file',accept:'image/jpeg,image/png,image/webp'+(promotion ? ',video/mp4' : ''),required:false}) : null;
    const schema = record.kind === 'settings' ? fields : ['title','description',...fields,'published'];
    const controls = schema.map(key => {
      if (key === 'authorized' || key === 'published') return e('label',{class:'check'},input(key,{type:'checkbox',required:false,checked:record[key]}),labels[key] || 'Publicado');
      let control;
      if (key === 'description') control = e('textarea',{name:key,maxlength:5000},record[key] || '');
      else if (key === 'starts') {
        const local = record.starts ? new Date(Date.parse(record.starts)-3*3600000).toISOString().slice(0,16) : '';
        control = input(key,{type:'datetime-local',value:local});
      } else if (key === 'course' || key === 'learner') {
        control = select(key,key === 'course' ? courseOptions : learnerOptions);
        control.value = record[key] || '';
      } else if (['media','before','after','video'].includes(key)) {
        const mime = key === 'video' ? /^video\/mp4$/ : record.kind === 'certificate' ? /^application\/pdf$/ :
          record.kind === 'lesson' ? /^(video\/|application\/pdf)/ : record.kind === 'promotion' ? /^(image\/|video\/mp4$)/ : /^image\//;
        control = select(key,data.media.filter(r => mime.test(r.mime)).map(r => [r.id,r.title]),'Selecionar arquivo');
        control.required = false;
        control.value = record[key] || '';
        if (portrait && key === 'media') {
          control.options[0].textContent = 'Sem retrato personalizado';
          const remove = action('Remover foto do retrato',() => {
            control.value = '';
            upload.value = '';
            remove.disabled = true;
          });
          const updateRemove = () => { remove.disabled = !control.value && !upload.files.length; };
          control.addEventListener('change',updateRemove);
          upload.addEventListener('change',updateRemove);
          updateRemove();
          return e('div',{class:'actions'},field('Foto atual ou da Biblioteca',control),remove);
        }
      } else control = input(key,{value:record[key] ?? '',required:key === 'title' || key === 'cents',
        type:key === 'cents' ? 'number' : 'text',min:key === 'cents' ? 100 : null});
      return field(record.kind === 'promotion' && key === 'media' ? 'Imagem ou vídeo já enviado' : record.kind === 'social' && key === 'media' ? 'Foto ou capa do post (enviada na Biblioteca de mídia)' : labels[key],control);
    });
    const uploaded = new WeakMap();
    return form([e('h3',{},name),...controls,
      upload ? field(portrait ? 'Enviar nova foto (opcional, até 24 MB)' : 'Enviar nova imagem ou vídeo (opcional, até 24 MB)',upload) : null,
      portrait ? e('p',{},'Clique em Salvar para aplicar a troca ou remoção. Sem retrato personalizado, a home volta a mostrar o banner padrão.') : null
    ],'Salvar',async (values,message) => {
      delete values.mediaUpload;
      const file = upload?.files[0];
      if (file?.size) {
        if (file.size > 24 * 1024 * 1024 || !upload.accept.split(',').includes(file.type)) {
          throw new Error(portrait ? 'Envie um JPG, PNG ou WebP de até 24 MB.' : 'Envie um JPG, PNG, WebP ou MP4 de até 24 MB.');
        }
        if (!uploaded.has(file)) {
          message.textContent = 'Enviando mídia…';
          const {id} = await request('media?'+new URLSearchParams({title:values.title}),{method:'POST',upload:file});
          uploaded.set(file,id);
        }
        values.media = uploaded.get(file);
      }
      if (record.kind === 'promotion' && !values.description.trim() && !values.media) {
        throw new Error('Escreva o texto da promoção ou selecione uma imagem ou vídeo.');
      }
      await post('editorial',{...values,id:record.id,kind:record.kind,published:values.published === 'on',
        authorized:values.authorized === 'on',cents:Number(values.cents),starts:values.starts ? values.starts+'-03:00' : undefined});
      await refresh();
    });
  }
  const editor = e('div',{class:'operations-editor'});
  const type = select('kind',Object.entries(types).filter(([key]) => key !== 'promotion').map(([key,value]) => [key,value[0]]),'Novo conteúdo');
  type.addEventListener('change',() => editor.replaceChildren(...(type.value ? [edit({kind:type.value})] : [])));
  const content = panel('Conteúdo editorial',field('Tipo de conteúdo',type),editor,...data.editorial.filter(record => record.kind !== 'promotion').map(record =>
    action((record.published ? 'Publicado · ' : '') + (record.title || types[record.kind][0]),() => {
      editor.replaceChildren(edit(record)); editor.scrollIntoView({block:'nearest'});
    })));
  const promotionEditor = e('div',{class:'operations-editor'});
  function openPromotion(record) {
    promotionEditor.replaceChildren(edit(record));
    promotionEditor.querySelector('input')?.focus();
  }
  const promotions = panel('Promoções',
    e('p',{},'Marque Publicado para mostrar a promoção na home. Desmarque para retirá-la do site.'),
    action('Nova promoção',() => openPromotion({kind:'promotion',published:true})),
    promotionEditor,
    ...data.editorial.filter(record => record.kind === 'promotion').reverse().map(record =>
      action((record.published ? 'Publicada · ' : 'Rascunho · ')+record.title,() => openPromotion(record))));
  const library = panel('Biblioteca de mídia',form([
    field('Título',input('title',{maxlength:140})),
    field('Arquivo JPEG, PNG, WebP, MP4 ou PDF',input('file',{type:'file',accept:'image/jpeg,image/png,image/webp,video/mp4,application/pdf'}))
  ],'Enviar arquivo',async ({file,title}) => {
    await request('media?'+new URLSearchParams({title}),{method:'POST',upload:file});
    await refresh();
  }),...data.media.map(r => e('p',{},r.title+' · '+r.mime)));

  const photoTypes = 'image/jpeg,image/png,image/webp';
  const uploadedPhotos = new WeakMap();
  const photoInputs = ['before','after'].map((key,index) => {
    const label = index === 0 ? 'Foto de antes' : 'Foto de depois';
    const picker = input(key,{type:'file',accept:photoTypes});
    const preview = e('canvas',{width:240,height:250,role:'img','aria-label':label+' selecionada',hidden:true});
    const feedback = e('span',{role:'status'});
    const context = preview.getContext('2d');
    function clear() {
      preview.hidden = true;
      feedback.textContent = '';
    }
    picker.addEventListener('change',async () => {
      clear();
      const file = picker.files[0];
      if (!file) return;
      try {
        const bitmap = await createImageBitmap(file);
        if (picker.files[0] === file) {
          const scale = Math.min(preview.width/bitmap.width,preview.height/bitmap.height);
          const width = bitmap.width*scale;
          const height = bitmap.height*scale;
          context.clearRect(0,0,preview.width,preview.height);
          context.drawImage(bitmap,(preview.width-width)/2,(preview.height-height)/2,width,height);
          preview.hidden = false;
        }
        bitmap.close();
      } catch {
        if (picker.files[0] === file) feedback.textContent = 'Não foi possível mostrar esta foto.';
      }
    });
    return {picker,clear,element:e('div',{},field(label,picker),preview,feedback)};
  });
  const publishedPairs = data.editorial.filter(record => record.kind === 'story' && record.published);
  const reviewPairs = publishedPairs.length ? e('details',{},
    e('summary',{},'Conferir e corrigir fotos publicadas'),
    ...publishedPairs.map(record => e('article',{class:'film-pair-review'},
      e('h3',{},record.title),
      e('div',{class:'film-pair'},[['Antes',record.before],['Depois',record.after]].map(([label,id]) =>
        e('figure',{},e('img',{src:'/api/media/'+id,alt:label+' · '+record.title,loading:'lazy'}),e('figcaption',{},label)))),
      action('Editar esta transformação',() => {
        content.open = true;
        editor.replaceChildren(edit(record));
        editor.querySelector('input')?.focus();
      })))) : null;
  const filmPhotos = panel('Fotos do filme',
    e('p',{},'A foto de depois aparece no filme da página inicial. As duas fotos aparecem em Transformações.'),
    form([
      field('Título da transformação',input('title',{maxlength:150})),
      e('div',{class:'film-pair'},photoInputs.map(item => item.element)),
      e('label',{class:'check'},input('authorized',{type:'checkbox'}),'Tenho autorização para publicar as duas fotos.')
    ],'Publicar transformação',async ({title,authorized},message) => {
      const name = title.trim();
      if (!name || authorized !== 'on') throw new Error('Informe o título e confirme a autorização para publicar.');
      const photos = photoInputs.map(({picker},index) => [index === 0 ? 'Antes' : 'Depois',picker.files[0]]);
      for (const [label,file] of photos) {
        if (!file?.size || !photoTypes.split(',').includes(file.type) || file.size > 24 * 1024 * 1024) {
          throw new Error('Foto de '+label.toLowerCase()+': selecione um JPEG, PNG ou WebP de até 24 MB.');
        }
      }
      const ids = [];
      for (const [label,file] of photos) {
        message.textContent = 'Enviando foto de '+label.toLowerCase()+'…';
        if (!uploadedPhotos.has(file)) {
          const query = new URLSearchParams({title:label+' · '+name});
          const {id} = await request('media?'+query,{method:'POST',upload:file});
          uploadedPhotos.set(file,id);
        }
        ids.push(uploadedPhotos.get(file));
      }
      await post('editorial',{kind:'story',title:name,before:ids[0],after:ids[1],authorized:true,published:true});
      message.textContent = 'Transformação publicada. A foto de depois já está no filme.';
      filmPhotos.querySelector('form').reset();
      photoInputs.forEach(item => item.clear());
      const showResult = e('p',{role:'status'},'Transformação publicada. ',link('Ver o filme na home','/#results-film-title'));
      await refresh().catch(() => {});
      host.querySelector('details')?.querySelector('.admin-section-body')?.prepend(showResult);
    }),reviewPairs);
  filmPhotos.open = true;

  const calendar = panel('Agenda e reservas',form([field('Data e hora de Brasília',input('starts',{type:'datetime-local'}))],'Abrir horário',async values => {
    await post('slots',{starts:values.starts+'-03:00'});
    await refresh();
  }),...data.slots.filter(s => Date.parse(s.starts) > Date.now()).map(s =>
    e('p',{},date(s.starts)+' · ',command(s.closed ? 'Reabrir' : 'Bloquear',() => post('slots',{id:s.id,closed:!s.closed})))),
  e('h3',{},'Histórico de reservas'),...data.bookings.map(b => e('p',{},date(b.starts)+' · '+b.name+' · '+b.phone+' · '+b.status,
    b.status === 'reservada' ? e('span',{class:'actions'},command('Cancelar',() => post('bookings',{id:b.id,status:'cancelada'})),
      command('Concluir',() => post('bookings',{id:b.id,status:'concluida'}))) : null)));

  const issued = e('div',{role:'status'});
  async function issue(values) {
    const {secret} = await post('learners',values);
    await refresh();
    const output = host.querySelector('[data-issued]');
    output.append(field('Código individual de '+values.name,input('secret',{value:secret,readonly:true})));
    output.scrollIntoView({block:'nearest'});
  }
  issued.dataset.issued = '1';
  const learners = panel('Alunas e matrículas',issued,form([field('Nome da aluna',input('name',{maxlength:120}))],'Criar acesso',issue),
    ...data.learners.map(r => e('p',{},r.name+' · ',action('Gerar novo código',async () => {
      if (confirm('Substituir o código de acesso desta aluna?')) {
        try { await issue({id:r.id,name:r.name}); } catch (error) { feedback.textContent = error.message; }
      }
    }))),
    ...(data.learners.length ? [form([field('Aluna',select('learner',learnerOptions)),field('Curso',select('course',courseOptions)),
      e('label',{class:'check'},input('revoke',{type:'checkbox',required:false}),'Revogar matrícula concedida manualmente')],
    'Salvar matrícula',async values => {
      await post('enrollments',{...values,revoke:values.revoke === 'on'});
      await refresh();
    })] : []),
    ...data.enrollments.map(r => e('p',{},learnerOptions.find(([id]) => id === r.learner)?.[1]+' · '+(courseOptions.find(([id]) => id === r.course)?.[1] || r.course))),
    e('h3',{},'Pagamentos'),...data.orders.map(r => e('p',{},r.course+' · '+money(r.cents/100)+' · '+r.status)));

  const integrationOutput = e('div',{role:'status'});
  async function check(which) {
    integrationOutput.textContent = 'Consultando…';
    try {
      const result = await request(which);
      integrationOutput.replaceChildren(...(Array.isArray(result)
        ? result.map(r => e('p',{},r.url ? link(r.caption || r.type,r.url) : r.caption || r.type))
        : Object.entries(result).map(([key,values]) => e('p',{},key+' · '+values.join(', ')))));
      if (!integrationOutput.childNodes.length) integrationOutput.textContent = 'Nenhum item retornado.';
    } catch (error) { integrationOutput.textContent = error.message; }
  }
  const connections = data.integrations;
  const integrations = panel('Integrações',
    e('p',{},'Mercado Pago · '+(connections.mercadoPago ? (connections.sandbox ? 'Sandbox configurado' : 'Produção configurada') : 'Aguardando SITE_ORIGIN, MP_ACCESS_TOKEN e MP_WEBHOOK_SECRET')),
    connections.webhook ? field('URL do webhook de pagamentos',input('webhook',{value:connections.webhook,readonly:true})) : null,
    e('p',{},'Instagram · '+(connections.instagram ? 'Token configurado' : 'Seleção manual em Conteúdo editorial')),
    e('p',{},'MegaHairPro · '+(connections.megaHairPro ? 'Endpoint configurado' : 'Aguardando MEGAHAIRPRO_CATALOG_URL')),
    e('p',{},'Simulador · ',connections.simulator ? link('Abrir e conferir',connections.simulator) : 'Aguardando URL'),
    e('p',{},'WhatsApp · ',connections.whatsapp ? link('Abrir canal de atendimento','https://wa.me/'+connections.whatsapp) : 'Aguardando número'),
    action('Editar links do simulador, Instagram e WhatsApp',() => {
      content.open=true; editor.replaceChildren(edit(data.editorial.find(r => r.kind === 'settings') || {kind:'settings'}));
      editor.scrollIntoView({block:'nearest'});
    }),
    data.integrations.instagram ? action('Consultar Instagram',() => check('instagram')) : null,
    data.integrations.megaHairPro ? action('Consultar catálogo',() => check('megahairpro')) : null,integrationOutput);
  host.replaceChildren(feedback,
    e('section',{class:'admin-views admin-view-site'},e('h2',{},'Conteúdo do site'),filmPhotos,promotions,content,library),
    e('section',{class:'admin-views admin-view-agenda'},e('h2',{},'Agenda'),calendar),
    e('section',{class:'admin-views admin-view-academy'},e('h2',{},'Academy'),learners),
    e('section',{class:'admin-views admin-view-integracoes'},e('h2',{},'Integrações'),integrations));
}
