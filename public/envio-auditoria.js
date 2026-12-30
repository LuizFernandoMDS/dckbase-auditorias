'use strict';
(()=>{
 const dialog=$('auditSendDialog');
 const form=$('auditSendForm');
 const status=$('auditSendStatus');
 const receipt=$('auditReceipt');
 const submit=$('auditSubmit');
 const queueLink=$('auditQueueLink');
 try{
  const auditorLink=sessionStorage.getItem('dckbase-auditor-link');
  if(/^fila\.html#[a-f0-9]{64}$/.test(auditorLink||'')){
   queueLink.href=auditorLink;
   queueLink.hidden=false;
  }
 }catch{}
 const open=$('openAudit');
 let draft;
 open.onclick=async()=>{
  open.disabled=true;
  try{
   try{
    const response=await fetch('/api/piloto',{cache:'no-store'});
    if(!response.ok||(await response.json()).fila!==true)throw Error();
   }catch{
    showValidation('A fila está indisponível neste endereço. Você ainda pode emitir o PDF.');
    return;
   }
   const meta=prepararRoteiro();
   if(!meta)return;
   draw();
   draft={empresa:meta.cliente,pdf:createPDF(meta)};
   form.reset();
   status.textContent='';
   receipt.hidden=true;
   submit.disabled=false;
   dialog.showModal();
  }catch{showValidation('Não foi possível preparar o roteiro.')}
  finally{open.disabled=false}
 };
 $('auditClose').onclick=()=>dialog.close();
 $('auditCopy').onclick=async()=>{
  try{await navigator.clipboard.writeText($('auditReceiptLink').href);status.textContent='Link copiado.'}
  catch{status.textContent='Abra o acompanhamento e copie o endereço do navegador.'}
 };
 form.onsubmit=async event=>{
  event.preventDefault();
  if(submit.disabled)return;
  submit.disabled=true;
  open.disabled=true;
  try{
   if(draft.pdf.size>3*1024*1024)throw Error('O roteiro excede 3 MB.');
   const pdf=await new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(reader.result.split(',')[1]);
    reader.onerror=reject;
    reader.readAsDataURL(draft.pdf);
   });
   const response=await fetch('/api/auditorias',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({pdf,empresa:draft.empresa,pedido:$('auditOrder').value,supervisor:$('auditSupervisor').value})});
   const result=await response.json();
   if(!response.ok)throw Error(result.error);
   $('auditReceiptLink').href='fila.html#'+result.receipt+'/'+result.id;
   receipt.hidden=false;
   try{
    const saved=JSON.parse(localStorage.getItem('dckbase-pedidos')||'{}');
    saved[result.id]=result.receipt;
    localStorage.setItem('dckbase-pedidos',JSON.stringify(saved));
   }catch{}
   status.textContent='Demanda enviada. Acompanhe pela fila neste navegador ou guarde o link para abrir em outro dispositivo.';
  }catch(error){status.textContent=error.message||'Não foi possível enviar a demanda.';submit.disabled=false}
  finally{open.disabled=false}
 };
})();
