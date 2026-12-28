'use strict';

const simulationPattern=/\bS\d{8,}\b/i;
const tvPlanPattern=/\b(?:vivo play|tv por assinatura|vivo tv)\b/i;
function broadbandSpeed(name){
 const match=norm(name??'').match(/\b(\d+(?:[.,]\d+)?)\s*(gbps|mbps|mega(?:s)?|giga(?:s)?|mb)\b/);
 if(!match)return null;
 return Number(match[1].replace(',','.'))*(match[2].startsWith('g')?1000:1);
}
const broadbandName=name=>/\b(?:banda[ -]larga|fibra|internet fixa)\b/.test(norm(name??''));
const standaloneSpeed=/^\d+(?:[.,]\d+)?\s*(?:gbps|mbps|megas?|gigas?|mb)$/i;
function plansDiffer(contract,bko){
 if(Boolean(contract.tv)!==Boolean(bko.tv)||Boolean(contract.fixed)!==Boolean(bko.fixed))return true;
 if(!contract.fixed)return norm(contract.name)!==norm(bko.name);
 const first=broadbandSpeed(contract.name),second=broadbandSpeed(bko.name);
 return first!==null&&second!==null&&first!==second;
}
const landlineName=name=>/\b(?:fixa basica|telefonia fixa|telefone fixo|linha fixa|voz fixa|vivo fixo|ilimitado brasil empresas)\b/.test(norm(name??''));
function lineOperation(value){
 const text=norm(value).replace(/[()]/g,' ').replace(/\s+/g,' ').trim();
 if(/^(?:habilitacao )?alta$|^(?:nova linha|linha nova)$/.test(text))return 'nova';
 if(/^portabilidade(?:\b|$)/.test(text))return 'portabilidade';
 return '';
}
const compositionPattern=/^C\d{8,}$/i;
const isBusinessName=value=>/\p{L}/u.test(value??'');
const cellsOf=row=>row.split(/\s*\|\s*/);
const hasHeading=(rows,heading)=>rows.some(row=>cellsOf(row).some(cell=>norm(cell).replace(/\s*:$/,'')===heading));
const pdfMoney=text=>cents(text.replace(/\.(\d{2})$/ ,',$1'));
const cleanAddress=text=>text.replace(/\s*-*\s*ponto refer[eê]ncia:.*$/i,'').replace(/[\s-]+$/,'').trim();
const cepFormat=value=>value.replace(/^(\d{5})(\d{3})$/,'$1-$2');
const joinAddress=(street,parts)=>[cleanAddress(street),...parts].filter(Boolean).join(', ');

const installationLabel=/^endereco d[ea] instalacao(?:\s*[:–-]\s*|$)/;
const installationBoundary=/^(tipo endereco|svas|servicos migrados|conta cobranca|endereco (?:da )?receita|endereco (?:de )?cobranca|endereco cadastral|restricao agendamento|simulacao|portfolio|comercial:)/;
const installationHeaders=new Set(['endereco','logradouro','numero','complemento','bairro','cep','municipio','cidade','uf','qtd. composicoes']);

function readInstallationAddress(rows, index){
 const title=cellsOf(rows[index]);
 const inline=title[0].replace(/^endere[cç]o d[ea] instala[cç][aã]o\s*[:–-]?\s*/i,'');
 const street=inline?[inline,...title.slice(1)]:title.slice(1);
 const parts=[...street];
 for(const row of rows.slice(index+1)){
  let cells=cellsOf(row);
  const label=norm(cells[0]);
  // Em alguns BKOs, o rótulo do tipo de imóvel divide a linha com os dados do endereço.
  const sharedLocationRow=/^tipo endereco(?: de)? instalacao$/.test(label)
   &&cells.length>=5&&/^\d{5}-?\d{3}$/.test(cells[2])&&/^[a-z]{2}$/i.test(cells[4]);
  if(sharedLocationRow)cells=cells.slice(1);
  else if(installationBoundary.test(label)||installationLabel.test(label))break;
  cells=cells.filter(cell=>!installationHeaders.has(norm(cell)));
  if(!cells.length)continue;
  if(cells.length>=4&&/^\d{5}-?\d{3}$/.test(cells[1])&&/^[a-z]{2}$/i.test(cells[3])&&street.length){
   return joinAddress(street.join(' ').replace(/\s+-\s+(?=apartamento|apto|bloco|sala)/i,', '),[cells[0],cells[2],cells[3],cepFormat(cells[1])]);
  }
  street.push(cells.join(' '));
  parts.push(...cells);
 }
 const content=parts.join(', ').replace(/\s*-*\s*ponto\s*,?\s*(?:de\s+)?refer[eê]ncia\s*:\s*\.?\s*,?/gi,', ');
 const postalCodes=[...content.matchAll(/(?<!\d)\d{5}[ -]?\d{3}(?!\d)/g)];
 if(postalCodes.length!==1)return '';
 const match=postalCodes[0];
 const address=(content.slice(0,match.index)+content.slice(match.index+match[0].length))
  .replace(/^\s*cep\s*:\s*/i,'').replace(/\bcep\s*:\s*,?/gi,'')
  .replace(/(\b[A-Z]{2})\s*,\s*\d+\s*$/, '$1')
  .replace(/,\s*,+/g,',').replace(/^[,\s]+|[,\s]+$/g,'');
 if(!/\p{L}{3}/u.test(address)||!/\d/.test(address))return '';
 return joinAddress(address,[cepFormat(match[0].replace(/\D/g,''))]);
}

function readContinuedInstallationAddress(rows, index, nextPage){
 const [title,...headers]=cellsOf(rows[index]);
 if(!/^endereco d[ea] instalacao$/.test(norm(title))
  ||headers.slice(0,4).map(norm).join('|')!=='bairro|cep|municipio|uf'
  ||rows.slice(index+1).some(row=>!/^https?:/i.test(row)))return '';

 const continuation=linesOf(nextPage).slice(0,8);
 const addressIndex=continuation.findIndex(row=>{
  const [street,district,zip,city,state]=cellsOf(row);
  return /\p{L}/u.test(street)&&/\d/.test(street)&&district&&city
   &&/^\d{5}-?\d{3}$/.test(zip??'')&&/^[a-z]{2}$/i.test(state??'');
 });
 if(addressIndex<0||continuation.slice(0,addressIndex).some(row=>{
  const label=norm(cellsOf(row)[0]);
  return (installationBoundary.test(label)&&!/^portfolio\s*\/\s*plano$/.test(label))
   ||installationLabel.test(label);
 }))return '';

 const [street,district,zip,city,state]=cellsOf(continuation[addressIndex]);
 const [reference,districtTail]=cellsOf(continuation[addressIndex+1]??'');
 const fullDistrict=/^ponto refer[eê]ncia:/i.test(reference)&&/^\([^()]+\)$/.test(districtTail??'')
  ?district+' '+districtTail:district;
 return joinAddress(street,[fullDistrict,city,state,cepFormat(zip)]);
}

function extractDocuments(pages,type){
 const all=pages.join('\n'), rows=linesOf(all), fields={}, offers=new Map(), terminals=new Map(), lineDetails=new Map(), warnings=[];
 const add=(key,value,page)=>{
  if(!value)return;
  (fields[key]??=[]).push({value,source:type+' · pág. '+page});
 };
 const labeledSimulations=[...norm(all).matchAll(/\bsimulacao\b[\s|:#-]*s[\s|]*(\d{8,})\b/g)];
 const simulations=new Set((labeledSimulations.length
  ?labeledSimulations.map(match=>'S'+match[1])
  :[...all.matchAll(new RegExp(simulationPattern,'gi'))].map(match=>match[0].toUpperCase())));
 if(simulations.size>1)throw new DocumentIdentityError(type+': foram encontrados números de simulação diferentes no PDF.');
 const sim=simulations.values().next().value;
 const signed=type==='Contrato'&&pages.some(page=>/\bClicksign\b/i.test(all)&&/assinou como representante legal em\s+\d/i.test(page)&&/processo de assinatura finalizado/i.test(page));
 if(type==='BKO'&&!hasHeading(rows,'formulario bko'))throw Error('O arquivo selecionado como BKO não foi reconhecido.');
 if(type==='Contrato'&&!hasHeading(rows,'resumo da contratacao'))throw Error('O resumo da contratação não foi localizado no PDF.');
 const recordLine=(id,ddd,operation)=>{
  if(!brazilDDD.has(ddd))return;
  const details=lineDetails.get(id)??{ddds:new Set(),operations:new Set()};
  details.ddds.add(ddd);
  if(operation)details.operations.add(operation);
  lineDetails.set(id,details);
 };
 let current, activeContractService;
 for(const [pageIndex,page] of pages.entries()){
  const n=pageIndex+1,list=linesOf(page);
  const summaryPage=hasHeading(list,'detalhes da oferta');
  const customerPage=type==='Contrato'&&hasHeading(list,'resumo da contratacao');
  const contractRows=list.map(row=>row.replace(/^(C\d{8,})\s+(?=[^|])/i,'$1 | '));
  const compactBroadband=type==='Contrato'&&!summaryPage
   &&contractRows.some(row=>{
    const cols=cellsOf(row);
    return compositionPattern.test(cols[0])&&cols.some(cell=>broadbandName(cell)||standaloneSpeed.test(cell))
     &&cols.some(cell=>/^\d{2}\/\d{2}\/\d{4}$/.test(cell));
   })&&list.some(row=>/^total(?:\s+mensal)?(?:\s|:|\|)+(?:R\$)/i.test(row));
  if(type==='Contrato'&&summaryPage)activeContractService=list.includes('Dados de Instalação')?null:'vencimentoMovel';
  for(const [index,row] of list.entries()){
   const cols=cellsOf(compactBroadband?contractRows[index]:row), label=norm(cols[0]), next=cellsOf(list[index+1]??'');
   const text=cols.join(' ');
   if(type==='BKO'){
    if(label==='razao social'&&norm(cols[1])==='documento'){
     if(validDocument(next[1],true)){
      if(isBusinessName(next[0]))add('cliente',next[0],n);
      add('cnpj',formatDoc(next[1],true),n);
     }
    }
    if(norm(cols[1])==='representante legal'){
     add('responsavel',cols[0],n);
     if(validDocument(cols[2],false))add('cpf',formatDoc(cols[2],false),n);
     add('email',cols.find(v=>/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)),n);
     add('contato',cols.slice(3).map(phone).find(Boolean),n);
    }
    if(label==='endereco receita'||label==='endereco cobranca'){
     const [_,address,district,cep,city,state]=cols;
     add(label.endsWith('receita')?'enderecoCadastral':'enderecoCobranca',joinAddress(address,[district,city,state,cepFormat(cep??'')]),n);
    }
    if(label==='forma pagamento'){
     const payment=list.slice(index+1,index+4).find(v=>/^(boleto|d[eé]bito autom[aá]tico|cart[aã]o)$/i.test(v));
     add('formaPagamento',payment,n);
    }
    const mobileDue=text.match(/M[oó]vel:\s*Dia\s*(\d{1,2})/i);
    if(mobileDue)add('vencimentoMovel',mobileDue[1],n);
    if(label==='data agendamento'){
     const slots=list.slice(index+1).filter((_,i,a)=>a.slice(0,i+1).every(v=>/^\d{2}\/\d{2}\/\d{4}\s*\|/.test(v)));
     add('opcoesInstalacao',slots.map(v=>v.replace(' | ',' · ')).join('\n'),n);
    }
    const id=row.match(/composiç[aã]o\s*n[°º]\s*(C\d+)/i)?.[1].toUpperCase()
     ??norm(row).match(/\bcomposicao(?:\s*n[°ºo])?[\s|:#-]*(c\d{8,})\b/i)?.[1].toUpperCase();
    if(id){current={id,source:'BKO · pág. '+n,components:[]};offers.set(id,current)}
    const commercialName=cols[0].match(/^comercial\s*(?::\s*(?:\|\s*)?|\|\s*)(.+)$/i)?.[1]??(/^comercial\s*:?$/i.test(cols[0])?cols[1]:undefined);
    if(current&&commercialName&&!current.name){
     current.name=commercialName;
     current.fixed=broadbandName(current.name)||standaloneSpeed.test(current.name);
     current.tv=tvPlanPattern.test(current.name);
    }
    if(current?.name&&!current.fixed&&!current.tv&&/^habilitação$/i.test(list[index-1]??'')
     &&/^\(alta\)$/i.test(list[index+1]??'')&&/^\d{2}$/.test(cols[1]??'')
     &&/^[1-9]\d*$/.test(cols[2]??'')&&/^\d{1,3}$/.test(cols[3]??'')){
     current.operation='Habilitação (Alta)';
     current.quantity=Number(cols[2]);
     current.term=Number(cols[3]);
    }
    const splitFixedPrice=(current?.fixed||landlineName(current?.name))&&/^\d{1,3}$/.test(cols[0])
     &&cols.filter(v=>/^R\$/.test(v)).length===2
     &&cellsOf(list[index-1]??'').some(v=>/^habilitação$/i.test(v));
    if(splitFixedPrice){
     current.amount=pdfMoney(cols.at(-1));
     current.operation=landlineName(current.name)&&cellsOf(list[index+1]??'').some(cell=>/^\(alta\)$/i.test(cell))?'Habilitação (Alta)':'Habilitação';
     current.quantity=1;
     current.term=Number(cols[0])||null;
    }
    if(current&&(/(habilitaç[aã]o|portabilidade|nova linha)/i.test(text)||cols.some(cell=>lineOperation(cell)==='nova'))&&cols.some(v=>/^R\$/.test(v))){
     const amounts=cols.filter(v=>/^R\$/.test(v));
     current.amount=pdfMoney(amounts.at(-1));
     current.operation=cols.find(v=>/(habilitaç[aã]o|portabilidade|nova linha)/i.test(v)||lineOperation(v)==='nova');
     const operationIndex=cols.indexOf(current.operation);
     const voice=landlineName(current.name);
     const voiceHasDDD=voice&&brazilDDD.has(cols[operationIndex+1]);
     const voiceHasNumber=voiceHasDDD&&/^\d{4,5}-?\d{4}$/.test(cols[operationIndex+2]??'');
     current.quantity=(current.fixed||current.tv||voice)?1:Number(cols[operationIndex+2])||null;
     const termOffset=voiceHasNumber?3:voiceHasDDD?2:(current.fixed||current.tv||voice)?1:3;
     current.term=Number(cols[operationIndex+termOffset])||null;
    }
    if(current?.name&&(!current.fixed||landlineName(current.name))&&!current.tv){
     const operationIndex=cols.findIndex(cell=>lineOperation(cell));
     const mobileSplit=!current.fixed&&/^habilitação$/i.test(list[index-1]??'')
      &&/^\(alta\)$/i.test(list[index+1]??'');
     const ddd=mobileSplit?cols[1]:cols[operationIndex+1];
     if(mobileSplit||operationIndex>=0){
      const operation=mobileSplit?'nova':lineOperation(cols[operationIndex]);
      recordLine(current.id,ddd,operation);
      const nextNumber=cols[operationIndex+2]??'';
      if(operationIndex>=0&&brazilDDD.has(ddd)&&/^\d{4,5}-?\d{4}$/.test(nextNumber)){
       const number=phone(ddd+nextNumber);
       if(number){
        const numbers=terminals.get(current.id)??new Set();
        numbers.add(number);
        terminals.set(current.id,numbers);
       }
      }
     }
    }
    if(current&&/chip\s*-\s*esim/i.test(row))current.chip='eSIM';
    if(current&&!current.fixed&&!current.tv&&/\/\s*R\$\s*(?!0[,.]00)\d+[,.]\d{2}\s*\//.test(row))current.reviewPrice=true;
    if(installationLabel.test(label)&&(current?.fixed||landlineName(current?.name))){
     const address=readInstallationAddress(list,index)
      ||readContinuedInstallationAddress(list,index,pages[pageIndex+1]);
     add('enderecoCompleto',address,n);
    }
    continue;
   }
   const customerDocument=next.join(' ').match(/^Documento:\s*(\S+)/i)?.[1];
   if(/^à\s+/i.test(row)&&customerDocument&&validDocument(customerDocument,true)){
    const name=row.replace(/^à\s+/i,'');
    if(isBusinessName(name))add('cliente',name,n);
    add('cnpj',formatDoc(customerDocument,true),n);
   }
   if(customerPage){
    add('responsavel',text.match(/^Representante Legal:\s*(.+)/i)?.[1],n);
    const contact=text.match(/^CPF:\s*(\S+)\s+Telefone:\s*([\d() -]+)\s+E-mail:\s*(\S+)/i);
    if(contact){
     if(validDocument(contact[1],false))add('cpf',formatDoc(contact[1],false),n);
     add('contato',phone(contact[2]),n);add('email',contact[3],n);
    }
    const headerAddress=text.match(/^Endereço:\s*(.+)/i)?.[1];
    if(headerAddress)add('enderecoCadastral',joinAddress(headerAddress,[next.join(' ').match(/^CEP:\s*(\S+)/i)?.[1]]),n);
   }
   if(activeContractService&&list.includes('Condições Comerciais')){
    add(activeContractService,text.match(/^Data de Vencimento:.*todo dia\s*(\d{1,2})/i)?.[1],n);
   }
   const lineIdIndex=cols.findIndex(cell=>compositionPattern.test(cell));
   if(lineIdIndex>=0&&cols.filter(cell=>compositionPattern.test(cell)).length===1){
    const operation=cols.map(lineOperation).find(Boolean)
     ||(/^\(alta\)$/i.test(list[index+1]?.split('|')[0].trim()??'')?'nova':'');
    if(operation)recordLine(cols[lineIdIndex].toUpperCase(),cols[lineIdIndex+1],operation);
   }
   if(!compositionPattern.test(cols[0]))continue;
   const dateIndex=cols.findIndex(v=>/^\d{2}\/\d{2}\/\d{4}$/.test(v));
   if(dateIndex>0&&(summaryPage||compactBroadband)){
    const id=cols[0].toUpperCase();
    current=offers.get(id)??{id,source:'Contrato · pág. '+n,components:[],term:Number(cols[dateIndex+2])||null};
    offers.set(id,current);
    const amount=pdfMoney(cols[dateIndex+1]??'');
    if(amount!==null)current.components.push(amount);else current.reviewPrice=true;
    let name=cols.slice(1,dateIndex).find(v=>/smart empresas/i.test(v)||broadbandName(v)||standaloneSpeed.test(v)||tvPlanPattern.test(v)||landlineName(v));
    if(!name&&/^VIV\d+$/i.test(cols[1]??'')&&dateIndex===2){
     const before=list[index-1]??'', after=list[index+1]??'';
     const wrapped=before+' '+after;
     if(/^ilimitado brasil empresas$/i.test(wrapped)||broadbandName(wrapped)&&broadbandSpeed(wrapped)!==null
      &&cellsOf(before).length===1&&cellsOf(after).length===1)name=wrapped;
    }
    if(!name&&/^vivo play$/i.test(list[index-1]??''))name=list[index-1];
    if(name&&/^vivo play$/i.test(name)&&/^[\p{L}][\p{L} -]{1,35}$/u.test(list[index+1]??''))name+=' '+list[index+1];
    if(name&&tvPlanPattern.test(name))current.tv=true;
    const nextRow=list[index+1]??'';
    const speed=standaloneSpeed.test(nextRow)?nextRow:'';
    if(!name&&broadbandName(list[index-1]??'')&&speed&&cellsOf(list[index-1]).length===1)name=list[index-1];
    if((name||speed)&&(!landlineName(name)||!current.name||landlineName(current.name))){
     current.fixed=!current.tv&&(broadbandName(name)||standaloneSpeed.test(name??'')||!name&&Boolean(speed));
     current.name=name??'Banda Larga '+speed;
     if(current.fixed&&name&&speed&&broadbandSpeed(name)===null)current.name+=' '+speed;
    }
   }
  }
  if(type==='Contrato'&&(summaryPage||compactBroadband)){
   const standardTotal=list.find(row=>/^Total\s*\|\s*R\$/i.test(row));
   const totals=new Set((standardTotal?[standardTotal]:list).flatMap(row=>{
    const amount=standardTotal?cellsOf(row)[1]:row.match(/^total(?:\s+mensal)?(?:\s|:|\|)+(R\$\s*[\d.,]+)\s*$/i)?.[1];
    const value=amount?pdfMoney(amount):null;
    return value===null?[]:[value];
   }));
   const published=totals.size===1?totals.values().next().value:null;
   const pageOffers=[...offers.values()].filter(offer=>offer.source==='Contrato · pág. '+n);
   const computed=pageOffers.flatMap(offer=>offer.components).reduce((sum,value)=>sum+value,0);
   if(published===null||computed!==published){
    for(const offer of pageOffers)offer.reviewPrice=true;
    warnings.push('Não foi possível conciliar o total do contrato na página '+n+'.');
   }
  }
  if(type==='Contrato'&&list.some(row=>norm(row)==='relacao de terminais da negociacao')){
   for(const row of list){
    for(const m of row.matchAll(/(C\d{8,})\s*\|\s*(\d{2})(?=\s*(?:\||$))(?:\s*\|\s*(\d{4,5}-?\d{4})(?=\s*(?:\||$)))?/gi)){
     const id=m[1].toUpperCase();
     const numbers=terminals.get(id)??new Set();
     recordLine(id,m[2],'');
     const number=m[3]?phone(m[2]+m[3]):'';
     if(number)numbers.add(number);
     terminals.set(id,numbers);
    }
   }
  }
 }
 if(type==='Contrato'){
  for(const offer of offers.values())offer.amount=!offer.reviewPrice&&offer.components.length?offer.components.reduce((sum,value)=>sum+value,0):null;
 }
 if(!sim||!fields.cnpj?.length)warnings.push(type+': simulação ou CNPJ do cliente não identificado. Confira antes de combinar arquivos.');
 return {type,sim,fields,offers,terminals,lineDetails,signed,warnings};
}

class DocumentIdentityError extends Error {}
class UnverifiedDocumentIdentityError extends DocumentIdentityError {}
const missingInstallationAddressWarning='Endereço de instalação não identificado. Anexe o BKO ou preencha o endereço manualmente.';
const missingProductsWarning='Nenhum plano reconhecido nos quadros comerciais. Confira os documentos ou preencha manualmente.';

function combineDocuments(documents){
 const warnings=documents.flatMap(doc=>doc.warnings), candidates={};
 const identities=documents.flatMap(doc=>doc.fields.cnpj??[]).map(entry=>digits(entry.value));
 const simulations=[...new Set(documents.map(doc=>doc.sim).filter(Boolean))];
 if(new Set(identities).size>1||simulations.length>1)throw new DocumentIdentityError('Importação bloqueada. Os documentos têm CNPJs ou números de simulação diferentes.');
 if(documents.length>1&&documents.some(doc=>!doc.sim||!doc.fields.cnpj?.length))throw new UnverifiedDocumentIdentityError('Importação bloqueada. Não foi possível conferir o CNPJ e a simulação nos dois documentos.');
 for(const doc of documents){
  for(const [key,entries] of Object.entries(doc.fields)){
   if(key==='enderecoCadastral'&&doc.type==='Contrato'&&documents.some(other=>other.type==='BKO'&&other.fields.enderecoCadastral))continue;
   (candidates[key]??=[]).push(...entries);
  }
 }
 const contract=documents.find(doc=>doc.type==='Contrato'),bko=documents.find(doc=>doc.type==='BKO');
 const ids=[...new Set(documents.flatMap(doc=>[...doc.offers.keys()]))];
 const products=[],numbers=[],prices=[];
 const add=(key,value,source)=>{candidates[key]=[{value,source}]};
 let mobile=false,fixed=false,landline=false,tv=false,allPrices=true;
 for(const id of ids){
  const c=contract?.offers.get(id),b=bko?.offers.get(id),offer=b?.name?b:c;
  if(!offer?.name){warnings.push('Composição '+id+' sem plano identificado.');allPrices=false;continue}
  if(c?.name&&b?.name&&plansDiffer(c,b)){
   warnings.push('Os planos da composição '+id+' divergem entre contrato e BKO.');allPrices=false;continue;
  }
  fixed||=offer.fixed;tv||=offer.tv;
  const landlineOffer=landlineName(offer.name);
  landline||=landlineOffer;
  const mobileOffer=!offer.fixed&&!offer.tv&&!landlineOffer;
  mobile||=mobileOffer;
  if([c?.term,b?.term].filter(Boolean).some(term=>term!==24))warnings.push('A composição '+id+' exige revisão do prazo de permanência.');
  const declared=b?.amount!=null&&b.quantity?b.amount*b.quantity:null;
  let amount=c?.name?c.amount:(b?.reviewPrice?null:declared);
  if(amount!=null&&declared!=null&&amount!==declared&&(!b?.reviewPrice||offer.fixed)){
   warnings.push('O valor mensal da composição '+id+' diverge entre contrato e BKO.');amount=null;
  }
  if(amount===null){allPrices=false;warnings.push('Confira o valor final mensal da composição '+id+'.')}
  const details=[contract?.lineDetails?.get(id),bko?.lineDetails?.get(id)].filter(Boolean);
  const ddds=[...new Set(details.flatMap(detail=>[...detail.ddds]))];
  const operations=new Set([...details.flatMap(detail=>[...detail.operations]),lineOperation(b?.operation)].filter(Boolean));
  const newLine=(mobileOffer||landlineOffer)&&operations.size===1&&operations.has('nova');
  const ported=operations.size===1&&operations.has('portabilidade');
  const lines=[...new Set([...(contract?.terminals.get(id)??[]),...(bko?.terminals.get(id)??[])])];
  const quantity=b?.quantity??(lines.length||(newLine&&ddds.length===1?1:null));
  if(mobileOffer&&((!lines.length&&!(newLine&&ddds.length))||lines.length&&quantity&&lines.length!==quantity))warnings.push('Confira os números móveis da composição '+id+'.');
  if(mobileOffer)numbers.push(...lines.map(number=>number+' · '+offer.name+[b?.operation,b?.chip].filter(Boolean).map(value=>' · '+value).join('')));
  const quantityLabel=quantity===1?(newLine?'linha nova':'linha'):(newLine?'linhas novas':'linhas');
  const lineLabel=landlineOffer?(newLine?'Fixo novo · ':ported?'Portabilidade de fixo · ':'')
   :mobileOffer&&quantity?quantity+' '+quantityLabel+' · ':'';
  const lineReference=landlineOffer&&lines.length?' · '+lines.join(', ')
   :(newLine||landlineOffer&&ported)&&!lines.length&&ddds.length===1?' · DDD '+ddds[0]:'';
  const plan=[lineLabel,(offer.tv?'TV por assinatura · ':'')+offer.name,lineReference,amount===null?'':' · '+(quantity>1?'Total ':'')+currency(amount)].join('');
  products.push(plan);
  prices.push(amount??0);
 }
 const source=documents.map(doc=>doc.type).join(' + ');
 if(products.length)add('produtosTexto',products.join('\n'),source);
 if(tv)add('temTV','Sim',source);
 if(numbers.length)add('numerosLinhas',numbers.join('\n'),source);
 if(fixed||mobile||landline)add('tipoServico',fixed&&mobile?'Móvel + banda larga':fixed?'Somente banda larga':mobile?'Somente móvel':'Somente telefonia fixa',source);
 if(allPrices&&prices.length)add('valor_total',currency(prices.reduce((sum,value)=>sum+value,0)),source);
 if(simulations.length)add('simulacao',simulations[0],source);
 if(contract?.signed)add('assinatura','Confirmada', 'Contrato · log Clicksign');
 else warnings.push('Assinatura sem confirmação nos documentos lidos.');
 if(fixed&&!candidates.enderecoCompleto)warnings.push(missingInstallationAddressWarning);
 if(!products.length)warnings.push(missingProductsWarning);
 return {candidates,warnings:[...new Set(warnings)]};
}
