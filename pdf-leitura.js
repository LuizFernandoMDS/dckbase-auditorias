import {getDocument, GlobalWorkerOptions} from './pdf.min.js?v=bko-combo-3';
GlobalWorkerOptions.workerSrc=new URL('./pdf.worker.min.js?v=bko-combo-3',import.meta.url).href;

function completeBkoLocation(rows){
 let installationStart=-1;
 const boundary=/^(svas|conta cobranca|servicos migrados|simulacao|endereco (?:da )?receita|endereco (?:de )?cobranca)/;
 for(const [index,row] of rows.entries()){
  const labels=row.cells.map(cell=>cell.text.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase());
  if(/^endereco d[ea] instalacao(?:$|:)/.test(labels[0]))installationStart=index;
  if(boundary.test(labels[0]))installationStart=-1;
  if(installationStart<0)continue;
  const cep=labels.findIndex(text=>/^\d{5}-?\d{3}$/.test(text));
  if(cep<1||!/^[a-z]{2}$/.test(labels[cep+2]??''))continue;
  for(const column of [cep-1,cep+1]){
   const target=row.cells[column],parts=[];
   // Linhas quebradas mantêm a posição horizontal da coluna no PDF.
   const nearby=rows.slice(Math.max(installationStart,index-4),index+5);
   for(const candidate of nearby){
    const label=candidate.cells[0]?.text.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
    if(boundary.test(label))break;
    if(candidate!==row&&candidate.cells.some(cell=>/^\d{5}-?\d{3}$/.test(cell.text)))continue;
    for(const cell of candidate.cells){
     if(cell.continuation||Math.abs(cell.x-target.x)>Math.max(2,target.font*.45)||!/^[\p{L}][\p{L} .’'-]*$/u.test(cell.text))continue;
     if(/^(bairro|munic[ií]pio|cidade|cep|uf)$/i.test(cell.text))continue;
     parts.push(cell.text);
     if(cell!==target)cell.continuation=true;
    }
   }
   if(parts.length)target.text=parts.join(' ');
  }
  installationStart=-1;
 }
}

function restoreWrappedBkoRows(rows){
 const aligned=(cell,x)=>Math.abs(cell.x-x)<2;
 const column=(block,x)=>block.flatMap(row=>row.cells.filter(cell=>aligned(cell,x)).map(cell=>cell.text)).join(' ');
 for(const [index,row] of rows.entries()){
  const [first,second]=row.cells;
  const next=rows[index+1]?.cells[0];
  if(!next)continue;
  if(/^razão social$/i.test(first.text)&&/^documento$/i.test(second?.text??'')){
   const block=rows.slice(index+1,index+4);
   const documentRows=block.filter(candidate=>candidate.cells.some(cell=>aligned(cell,second.x)&&/^\d{14}$/.test(cell.text)));
   const name=column(block,first.x);
   if(documentRows.length===1&&aligned(next,first.x)&&/^\p{L}/u.test(name)
    &&!rows[index+1].cells.some(cell=>aligned(cell,second.x))){
    rows[index+1].cells=[{...next,text:name},{...second,text:column(documentRows,second.x)}];
   }
  }
  const representative=row.cells.find(cell=>/^representante$/i.test(cell.text));
  if(representative&&rows[index+2]?.cells.some(cell=>aligned(cell,representative.x)&&/^legal$/i.test(cell.text))){
   const block=rows.slice(Math.max(0,index-1),index+4);
   const details=block.find(candidate=>candidate.cells.some(cell=>/^\d{11}$/.test(cell.text))
    &&candidate.cells.some(cell=>/^\S+@\S+\.\S+$/.test(cell.text)));
   const nameColumn=details?.cells[0];
   if(nameColumn&&nameColumn.x<representative.x){
    const cpf=details.cells.find(cell=>/^\d{11}$/.test(cell.text)).text;
    const email=details.cells.find(cell=>/^\S+@\S+\.\S+$/.test(cell.text));
    const contact=details.cells.filter(cell=>cell.x>email.x).map(cell=>column(block,cell.x).replace(/\D/g,''))
     .find(value=>/^\d{10,11}$/.test(value));
    const name=column(block,nameColumn.x);
    if(name&&contact)details.cells=[name,'Representante Legal',cpf,email.text,contact].map(text=>({text,x:NaN}));
   }
  }
  if(/^comercial:\s*banda$/i.test(first.text)){
   const continuation=rows.slice(index+1,index+4).flatMap(candidate=>candidate.cells)
    .find(cell=>aligned(cell,first.x)&&/^larga\s+\d/.test(cell.text.toLowerCase()));
   if(continuation)first.text+=' '+continuation.text;
  }
  if(/^comercial:\s*smart$/i.test(first.text)){
   const continuation=rows.slice(index+1,index+3).map(candidate=>candidate.cells.find(cell=>aligned(cell,first.x))?.text??'');
   if(/^empresas\s+\d+(?:[.,]\d+)?\s*gb\b/i.test(continuation[0])){
    first.text+=' '+continuation[0]+(/^mas$/i.test(continuation[1])?' '+continuation[1]:'');
   }
  }
  if(/^endere[cç]o d[ea] instala[cç][aã]o$/i.test(first.text)){
   const nearby=rows.slice(index+1,index+12);
   const boundary=nearby.findIndex(candidate=>/^svas/i.test(candidate.cells[0].text));
   const block=boundary<0?nearby:nearby.slice(0,boundary);
   const streetRow=block.find(candidate=>candidate.cells.some(cell=>/^bairro$/i.test(cell.text))
    &&candidate.cells.some(cell=>/^cep$/i.test(cell.text))&&/\d/.test(candidate.cells[0].text));
   const cityHeader=rows.slice(Math.max(0,index-1),index+5).flatMap(candidate=>candidate.cells)
    .find(cell=>/^munic[ií]pio$/i.test(cell.text));
   if(streetRow&&cityHeader){
    const zipIndex=streetRow.cells.findIndex(cell=>/^cep$/i.test(cell.text));
    const location=block.find(candidate=>candidate.cells.some(cell=>aligned(cell,streetRow.cells[zipIndex].x)
     &&/^\d{5}-?\d{3}$/.test(cell.text)));
    const districtHeader=streetRow.cells.find(cell=>/^bairro$/i.test(cell.text));
    const stateHeader=streetRow.cells.find(cell=>/^uf$/i.test(cell.text));
    const district=location?.cells.find(cell=>aligned(cell,districtHeader.x))?.text;
    const zip=location?.cells.find(cell=>aligned(cell,streetRow.cells[zipIndex].x))?.text;
    const state=stateHeader&&location?.cells.find(cell=>aligned(cell,stateHeader.x))?.text;
    const city=column(block,cityHeader.x);
    if(district&&zip&&/^[a-z]{2}$/i.test(state??'')&&city){
     first.text+=': '+streetRow.cells[0].text;
     rows.splice(index+1,0,{cells:[district,zip,city,state].map(text=>({text,x:NaN}))});
    }
   }
  }
  if(/^endere[cç]o de$/i.test(first.text)&&/^instala[cç][aã]o$/i.test(next.text)&&aligned(next,first.x)){
   const block=rows.slice(index+2,index+13);
   const headers=new Map(block.flatMap(candidate=>candidate.cells)
    .filter(cell=>/^(bairro|cep|munic[ií]pio|uf)$/i.test(cell.text))
    .map(cell=>[cell.text.toLowerCase(),cell.x]));
   if(headers.size!==4)continue;
   const value=label=>column(block,headers.get(label)).replace(/^(bairro|cep|munic[ií]pio|uf)\s+/i,'').trim();
   const zip=value('cep'), state=value('uf');
   const street=column(block,first.x).split(/\s*-*\s*ponto\s+(?:de\s+)?refer[eê]ncia\s*:|\s+tipo endere[cç]o/i)[0].replace(/[\s,-]+$/,'');
   if(!/^\d{5}-?\d{3}$/.test(zip)||!/^[a-z]{2}$/i.test(state)||!street)continue;
   first.text='Endereço de Instalação: '+street;
   rows[index+1].cells=[value('bairro'),zip,value('município'),state].map(text=>({text,x:NaN}));
  }
 }
}

export async function readPDF(file,bko=false){
 if(file.size>30*1024*1024)throw Error('O PDF ultrapassa 30 MB.');
 const task=getDocument({data:new Uint8Array(await file.arrayBuffer()),isEvalSupported:false,useSystemFonts:true});
 try{
  const pdf=await task.promise;
  if(pdf.numPages>150)throw Error('O PDF ultrapassa 150 páginas.');
  const pages=[];
  for(let number=1;number<=pdf.numPages;number++){
   const page=await pdf.getPage(number);
   const {items}=await page.getTextContent();
   const rows=[];
   for(const item of items.filter(item=>item.str?.trim()).sort((a,b)=>b.transform[5]-a.transform[5])){
    const y=item.transform[5];
    let row=rows.at(-1);
    if(!row||row.y-y>Math.max(2,item.height*.27)){row={y,items:[]};rows.push(row)}
    row.items.push(item);
   }
   for(const row of rows){
    const cells=[];
    let end=-Infinity;
    for(const item of row.items.sort((a,b)=>a.transform[4]-b.transform[4])){
     const x=item.transform[4];
     if(x-end>Math.max(5,item.height*.8))cells.push({x,font:item.height,text:item.str.trim()});
     else cells.at(-1).text+=' '+item.str.trim();
     end=x+item.width;
    }
    row.cells=cells;
   }
   if(bko){
    completeBkoLocation(rows);
    restoreWrappedBkoRows(rows);
   }
   pages.push(rows.map(row=>row.cells.filter(cell=>!cell.continuation).map(cell=>cell.text).join(' | ')).join('\n'));
   page.cleanup();
  }
  return pages;
 }finally{await task.destroy()}
}
