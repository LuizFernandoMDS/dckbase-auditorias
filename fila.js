'use strict';
const get = id => document.getElementById(id);
const notice = get('notice');
const detail = get('detail');
const queue = get('queue');
const statuses = ['Aguardando','Em auditoria','Aprovada','Ajuste solicitado'];
let savedLink;
try{savedLink=sessionStorage.getItem('dckbase-auditor-link')}catch{}
const [key, receipt] = (location.hash||savedLink?.split('#')[1]||'').replace(/^#/,'').split('/');
const root = '/api/auditorias';
let filter = statuses[0], selected, records = [], mediaURL, loadVersion = 0;
function element(tag,text){
 const node=document.createElement(tag);
 if(text)node.textContent=text;
 return node;
}
function button(text,action){
 const node=element('button',text);
 node.type='button';
 node.onclick=action;
 return node;
}
async function request(path, options={}){
 const response=await fetch(root+path,{...options,headers:{Authorization:'Bearer '+key,
  ...(options.body?{'Content-Type':'application/json'}:{})}});
 if(!response.ok)throw Error((await response.json()).error);
 return response;
}
function encode(file){
 return new Promise((resolve,reject)=>{
  const reader=new FileReader();
  reader.onload=()=>resolve(reader.result.split(',')[1]);
  reader.onerror=reject;
  reader.readAsDataURL(file);
 });
}
const message=error=>{notice.textContent=error.message||'Não foi possível concluir a operação.'};
function clearMedia(){
 if(mediaURL)URL.revokeObjectURL(mediaURL);
 mediaURL=null;
}
function clearDetail(){
 ++loadVersion;
 clearMedia();
 detail.replaceChildren();
 detail.hidden=true;
}
function renderList(){
 get('tabs').replaceChildren(...statuses.map(status=>{
  const tab=button(status==='Aprovada'?'Aprovadas':status,()=>{
   filter=status;selected=null;clearDetail();renderList();
  });
  tab.setAttribute('aria-pressed',String(status===filter));
  return tab;
 }));
 const visible=records.filter(record=>record.status===filter);
 if(!visible.length){get('list').replaceChildren(element('p','Nenhum pedido neste status.'));return}
 const table=element('table'), header=table.createTHead().insertRow(), body=table.createTBody();
 for(const text of ['Pedido','Empresa','Supervisor','Status'])header.append(element('th',text));
 for(const record of visible){
  const row=body.insertRow();
  const open=button(record.pedido,()=>{selected=record.id;renderList();openRecord(record.id).catch(message)});
  open.setAttribute('aria-pressed',String(record.id===selected));
  row.insertCell().append(open);
  for(const text of [record.empresa,record.supervisor,record.status])row.insertCell().textContent=text;
 }
 get('list').replaceChildren(table);
}
async function openRecord(id){
 const version=++loadVersion;
 const record=await (await request('/'+id)).json();
 if(version!==loadVersion)return;
 clearMedia();
 notice.textContent='';
 detail.hidden=false;
 const openPDF=button('Abrir roteiro em PDF',async()=>{
  const tab=window.open('about:blank','_blank');
  try{
   const url=URL.createObjectURL(await (await request('/'+id+'/pdf')).blob());
   if(tab){tab.opener=null;tab.location=url}
   else{const link=element('a');link.href=url;link.download='roteiro.pdf';link.click()}
   setTimeout(()=>URL.revokeObjectURL(url),60000);
  }catch(error){tab?.close();message(error)}
 });
 detail.replaceChildren(element('h2','Pedido '+record.pedido),element('p',record.empresa+' • '+record.supervisor),
  element('p',record.status),openPDF);
 if(record.expiresAt)detail.append(element('p','Disponível até '+new Date(record.expiresAt).toLocaleString('pt-BR')));
 if(record.observacao)detail.append(element('p',record.observacao));
 const player=element('audio');
 player.controls=true;
 if(record.hasAudio){
  detail.append(button('Carregar gravação',async()=>{
   try{
    const blob=await (await request('/'+id+'/audio')).blob();
    if(version!==loadVersion)return;
    clearMedia();mediaURL=URL.createObjectURL(blob);player.src=mediaURL;player.hidden=false;
   }catch(error){message(error)}
  }));
 }
 player.hidden=true;
 detail.append(player);
 if(receipt||record.status==='Aprovada')return;
 const form=element('form'), status=element('select'), note=element('textarea'), audio=element('input');
 for(const text of statuses.slice(1))status.append(element('option',text));
 status.value=record.status==='Aguardando'?'Em auditoria':record.status;
 audio.type='file';
 audio.accept='.mp3,.m4a,.wav,.webm,.ogg,.aac,audio/*';
 note.maxLength=2000;
 note.value=record.observacao||'';
 for(const [text,control] of [['Status',status],['Anexar gravação',audio],['Observação',note]]){
  const label=element('label',text);label.append(control);form.append(label);
 }
 audio.onchange=()=>{
  clearMedia();
  const file=audio.files[0];
  player.hidden=!file;
  if(file){mediaURL=URL.createObjectURL(file);player.src=mediaURL}
  else{player.removeAttribute('src');player.load()}
 };
 const submit=element('button','Enviar devolutiva');
 submit.className='primary';
 form.append(submit);
 form.onsubmit=async event=>{
  event.preventDefault();
  submit.disabled=true;
  try{
   const file=audio.files[0];
   if(file?.size>3*1024*1024)throw Error('O áudio deve ter até 3 MB.');
   const formats={mp3:'audio/mpeg',m4a:'audio/mp4',wav:'audio/wav',webm:'audio/webm',ogg:'audio/ogg',aac:'audio/aac'};
   const type=file&&(formats[file.name.split('.').at(-1).toLowerCase()]||file.type);
   await request('/'+id,{method:'PATCH',body:JSON.stringify({status:status.value,observacao:note.value,
    audio:file?{type,content:await encode(file)}:undefined})});
   filter=status.value;
   await refresh();
   if(selected===id)await openRecord(id);
  }catch(error){message(error)}
  finally{submit.disabled=false}
 };
 detail.append(element('hr'),element('h3','Devolutiva da auditoria'),form);
}
async function refresh(){
 if(receipt){
  try{
   const record=await (await request('/'+receipt)).json();
   const revision=JSON.stringify(record);
   if(detail.dataset.revision!==revision){await openRecord(receipt);detail.dataset.revision=revision}
  }catch(error){clearDetail();delete detail.dataset.revision;throw error}
  return;
 }
 records=await (await request('')).json();
 if(/^[a-f0-9]{64}$/.test(key)){
  try{sessionStorage.setItem('dckbase-auditor-link','fila.html#'+key)}catch{}
 }
 queue.hidden=false;
 if(selected&&!records.some(record=>record.id===selected)){selected=null;clearDetail()}
 renderList();
}
if(receipt)get('title').textContent='Acompanhar auditoria';
if(key){
 refresh().catch(message);
 setInterval(()=>refresh().catch(message),10000);
}else{
 get('title').textContent='Fila de auditorias';
 queue.hidden=false;
 const renderOwn=async()=>{
  let saved={};
  try{saved=JSON.parse(localStorage.getItem('dckbase-pedidos')||'{}')}catch{}
  const entries=Object.entries(saved).filter(([id,token])=>/^[a-f0-9]{64}$/.test(id)&&/^[a-f0-9]{64}$/.test(token));
  const results=await Promise.allSettled(entries.map(async([id,token])=>{
   const result=await fetch(root+'/'+id,{headers:{Authorization:'Bearer '+token},cache:'no-store'});
   if(result.status===404){delete saved[id];return null}
   if(!result.ok)throw Error('Pedido temporariamente indisponível.');
   return {...await result.json(),token};
  }));
  try{
   const current=JSON.parse(localStorage.getItem('dckbase-pedidos')||'{}');
   for(const [id] of entries)if(!(id in saved))delete current[id];
   localStorage.setItem('dckbase-pedidos',JSON.stringify(current));
  }catch{}
  const visible=results.flatMap(item=>item.status==='fulfilled'&&item.value?[item.value]:[]);
  const table=element('table'), header=table.createTHead().insertRow(), body=table.createTBody();
  for(const text of ['Pedido','Empresa','Supervisor','Status','Observações'])header.append(element('th',text));
  for(const record of visible){
   const row=body.insertRow();
   const link=element('a',record.pedido);
   link.href='fila.html#'+record.token+'/'+record.id;
   row.insertCell().append(link);
   for(const text of [record.empresa,record.supervisor,record.status,record.observacao||''])row.insertCell().textContent=text;
  }
  notice.textContent=results.some(item=>item.status==='rejected')?'Alguns pedidos estão temporariamente indisponíveis.':'';
  get('list').replaceChildren(visible.length?table:element('p','Os pedidos enviados neste navegador aparecem aqui.'));
 };
 renderOwn().catch(message);
 setInterval(()=>renderOwn().catch(message),10000);
}
window.addEventListener('hashchange',()=>location.reload());
