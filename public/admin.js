import { mountOperations } from './manage.js';
const login = document.querySelector('#login');
const logout = document.querySelector('#logout');
const operations = document.querySelector('#operations');
const list = document.querySelector('#list');
const status = document.querySelector('#status');
const workspace = document.querySelector('#admin-workspace');
const navigation = [...workspace.querySelectorAll('[data-admin-target]')];
function selectView(active) {
  workspace.dataset.adminView = active.dataset.adminTarget;
  for (const button of navigation) button.setAttribute('aria-pressed',String(button === active));
  status.textContent = '';
}
for (const button of navigation) button.addEventListener('click',() => selectView(button));
const labels = {nova:'Nova',em_contato:'Em contato',encerrada:'Encerrada'};
const kinds = {agendamento:'Pedido de agendamento',avaliacao:'Avaliação',iniciante:'Iniciante',intermediario:'Intermediário','avancado-vip':'Avançado VIP','fita-adesiva-vip':'Fita Adesiva VIP'};
let token = '';

async function request(path, options = {}) {
  const headers = {'Authorization':'Bearer ' + token, 'Content-Type':'application/json'};
  const response = await fetch('/api/admin/requests' + path, {...options, headers});
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Não foi possível concluir.');
  return data;
}

function render(rows) {
  list.replaceChildren();
  document.querySelector('#requests-empty').hidden = rows.length > 0;
  for (const row of rows) {
    const article = document.createElement('article');
    const heading = document.createElement('h3');
    heading.textContent = row.name + ' · ' + kinds[row.kind];
    const detail = document.createElement('p');
    detail.textContent = [row.phone, row.details].filter(Boolean).join('\n');
    const label = document.createElement('label');
    label.textContent = 'Status ';
    const select = document.createElement('select');
    for (const [value, text] of Object.entries(labels)) select.add(new Option(text,value));
    if (row.kind === 'agendamento') select.add(new Option('Confirmada','confirmada'),2);
    select.value = row.status;
    select.addEventListener('change', async () => {
      select.disabled = true;
      try {
        await request('/' + row.id, {method:'PATCH',body:JSON.stringify({status:select.value})});
        row.status = select.value;
        status.textContent = 'Status atualizado.';
      } catch (error) {
        select.value = row.status;
        status.textContent = error.message;
      } finally {
        select.disabled = false;
      }
    });
    label.append(select);
    article.append(heading, detail);
    if (row.kind === 'agendamento') {
      const whatsapp = document.createElement('a');
      whatsapp.className = 'text-link';
      whatsapp.textContent = 'Conversar no WhatsApp ↗';
      whatsapp.href = 'https://wa.me/' + (row.phone.length <= 11 ? '55' : '') + row.phone;
      article.append(whatsapp,document.createElement('br'));
    }
    if (row.has_photo) {
      const photo = document.createElement('button');
      photo.type = 'button';
      photo.className = 'button';
      photo.textContent = 'Baixar foto da avaliação';
      photo.addEventListener('click',async () => {
        photo.disabled = true;
        try {
          const response = await fetch('/api/admin/requests/'+row.id+'/photo',{headers:{Authorization:'Bearer '+token}});
          if (!response.ok) throw new Error('Não foi possível abrir a foto.');
          const blob = await response.blob();
          const url = URL.createObjectURL(blob);
          const download = document.createElement('a');
          download.href = url;
          download.download = 'avaliacao.'+({'image/jpeg':'jpg','image/png':'png','image/webp':'webp'}[blob.type]);
          download.click();
          setTimeout(() => URL.revokeObjectURL(url),1000);
        } catch (error) { status.textContent = error.message; }
        finally { photo.disabled = false; }
      });
      article.append(photo,document.createElement('br'));
    }
    article.append(label);
    list.append(article);
  }
}

login.addEventListener('submit', async event => {
  event.preventDefault();
  token = login.elements.token.value;
  const button = login.querySelector('button');
  button.disabled = true;
  try {
    await mountOperations(operations,token);
    render(await request(''));
    login.reset();
    login.hidden = true;
    logout.hidden = false;
    workspace.hidden = false;
    selectView(navigation[0]);
    navigation[0].focus();
  } catch (error) {
    token = '';
    status.textContent = error.message;
  } finally {
    button.disabled = false;
  }
});
logout.addEventListener('click', () => {
  token = '';
  list.replaceChildren();
  operations.replaceChildren();
  status.textContent = '';
  logout.hidden = true;
  workspace.hidden = true;
  login.hidden = false;
  login.elements.token.focus();
});
