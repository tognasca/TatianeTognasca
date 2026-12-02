export function element(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key,value] of Object.entries(props)) {
    if (value === null || value === undefined || value === false) continue;
    if (key.startsWith('on')) node.addEventListener(key.slice(2),value);
    else node.setAttribute(key,value === true ? '' : value);
  }
  node.append(...children.flat().filter(child => child !== null && child !== undefined));
  return node;
}
export function action(label, handler) {
  return element('button',{class:'button',type:'button',onclick:handler},label);
}
export function field(label, input) {
  return element('label',{},label,input);
}
export function link(label, href) {
  return element('a',{href,class:'text-link'},label);
}
export function status() { return element('p',{class:'status',role:'status'}); }
export function form(fields, label, submit) {
  const message = status();
  const button = element('button',{class:'button'},label);
  return element('form',{class:'form',onsubmit:async event => {
    event.preventDefault();
    button.disabled = true;
    message.textContent = '';
    try { await submit(Object.fromEntries(new FormData(event.currentTarget)),message); }
    catch (error) { message.textContent = error.message; }
    finally { button.disabled = false; }
  }},fields,button,message);
}
export async function api(path, {method='GET',token,body,upload} = {}) {
  const headers = {};
  if (token) headers.Authorization = 'Bearer ' + token;
  if (body) headers['Content-Type'] = 'application/json';
  if (upload) headers['Content-Type'] = upload.type;
  const response = await fetch(path,{method,headers,body:upload || (body ? JSON.stringify(body) : undefined)});
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Ocorreu um erro.');
  return result;
}
export const date = value => new Intl.DateTimeFormat('pt-BR',{dateStyle:'medium',timeStyle:'short',timeZone:'America/Sao_Paulo'}).format(new Date(value));
export const money = value => new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(value);
export const select = (name, options, placeholder = 'Selecione') => element('select',{name,required:true},[
  element('option',{value:''},placeholder),
  ...options.map(([id,label]) => element('option',{value:id},label))
]);
export const input = (name, attrs = {}) => element('input',{name,required:true,...attrs});
