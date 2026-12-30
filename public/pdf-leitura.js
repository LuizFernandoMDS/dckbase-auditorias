import {getDocument, GlobalWorkerOptions} from './pdf.min.js?v=bko-adaptavel-5';
GlobalWorkerOptions.workerSrc=new URL('./pdf.worker.min.js?v=bko-adaptavel-5',import.meta.url).href;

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
  if(/^comercial:\s*(?:banda(?:\s+larga)?|fibra|internet\s+fixa)$/i.test(first.text)){
   const prefix=first.text.replace(/^comercial:\s*/i,'');
   const continuations=[];
   for(const candidate of rows.slice(index+1,index+5)){
    const cell=candidate.cells.find(cell=>aligned(cell,first.x));
    if(!cell)continue;
    if(/^(?:larga|\d+(?:[.,]\d+)?|(?:mbps|gbps|megas?|gigas?))$/i.test(cell.text)
     ||/^(?:larga\s+)?\d+(?:[.,]\d+)?\s*(?:mbps|gbps|megas?|gigas?)$/i.test(cell.text)){
     continuations.push(cell.text);
    }else break;
   }
   const restored=[prefix,...continuations].join(' ');
   if(/^(?:banda\s+larga|fibra|internet\s+fixa)\s+\d+(?:[.,]\d+)?\s*(?:mbps|gbps|megas?|gigas?)$/i.test(restored)){
    first.text='Comercial: '+restored;
   }
  }
  if(/^comercial:\s*smart$/i.test(first.text)){
   const continuation=rows.slice(index+1,index+3).map(candidate=>candidate.cells.find(cell=>aligned(cell,first.x))?.text??'');
   if(/^empresas\s+\d+(?:[.,]\d+)?\s*gb\b/i.test(continuation[0])){
    first.text+=' '+continuation[0]+(/^mas$/i.test(continuation[1])?' '+continuation[1]:'');
   }
  }
  if(/^comercial:\s*ilimitado(?: brasil)?$/i.test(first.text)){
   const prefix=first.text.replace(/^comercial:\s*/i,'');
   const tail=rows.slice(index+1,index+5).flatMap(candidate=>candidate.cells)
    .find(cell=>aligned(cell,first.x)&&/^(?:brasil )?empresas$/i.test(cell.text));
   if(tail&&/^ilimitado brasil empresas$/i.test(prefix+' '+tail.text))first.text='Comercial: '+prefix+' '+tail.text;
  }
  const splitAddressHeading=/^endere[cç]o d[ea]$/i.test(first.text)&&/^instala[cç][aã]o$/i.test(next.text)&&aligned(next,first.x);
  if(!splitAddressHeading&&!/^endere[cç]o d[ea] instala[cç][aã]o$/i.test(first.text))continue;
  const start=index+1;
  const nearby=rows.slice(start,start+14);
  const boundary=nearby.findIndex(candidate=>/^(?:svas|conta cobran[cç]a|servi[cç]os migrados|simula[cç][aã]o|endere[cç]o (?:d[ea] instala|receita|cobran))/i.test(candidate.cells[0].text));
  const block=boundary<0?nearby:nearby.slice(0,boundary);
  const headers=[...rows.slice(Math.max(0,index-1),index),row,...block.slice(0,8)].flatMap(candidate=>candidate.cells);
  const value=label=>{
   const matching=headers.filter(cell=>label.test(cell.text));
   if(matching.length!==1)return '';
   return block.flatMap(candidate=>candidate.cells.filter(cell=>aligned(cell,matching[0].x)
    &&!cell.continuation&&!label.test(cell.text)).map(cell=>cell.text)).join(' ');
  };
  const district=value(/^bairro$/i), zip=value(/^cep$/i);
  const city=value(/^(?:munic[ií]pio|cidade)$/i), state=value(/^uf$/i);
  const street=column(splitAddressHeading?block.slice(1):block,first.x).split(/\s*-*\s*ponto\s+(?:de\s+)?refer[eê]ncia\s*:|\s+tipo endere[cç]o/i)[0].replace(/[\s,-]+$/,'');
  if(district&&city&&/^[a-z]{2}$/i.test(state)&&/^\d{5}-?\d{3}$/.test(zip)&&/\d/.test(street)){
   row.cells=[{...first,text:'Endereço de Instalação: '+street}];
   rows.splice(index+1,0,{cells:[district,zip,city,state].map(text=>({text,x:NaN}))});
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
