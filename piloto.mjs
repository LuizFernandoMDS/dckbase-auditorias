import {spawn} from 'node:child_process';
import {createServer} from 'node:http';
import {randomBytes, timingSafeEqual} from 'node:crypto';
import {mkdirSync, readFileSync, writeFileSync, renameSync, readdirSync, unlinkSync} from 'node:fs';
import {resolve, extname} from 'node:path';

const root = new URL('./public/', import.meta.url);
const storage = resolve(process.env.DCKBASE_STORAGE || '.fila-auditorias');
mkdirSync(storage, {recursive:true, mode:0o700});
const supervisors = ['Rogério Trindade','Nill Amaral','George Gonçalves','Bruno Silva','Pedro Granieri'];
const secret = () => randomBytes(32).toString('hex');
const auditorKey = process.env.DCKBASE_AUDITOR_KEY || secret();
const ttl = 24 * 60 * 60 * 1000;
const validKey = /^[a-f0-9]{64}$/;
const equal = (a,b) => typeof a === 'string' && Buffer.byteLength(a) === Buffer.byteLength(b)
 && timingSafeEqual(Buffer.from(a),Buffer.from(b));
const file = id => resolve(storage,id+'.json');
function get(id){
 if(!validKey.test(id))return;
 let record;
 try{record=JSON.parse(readFileSync(file(id),'utf8'))}catch(error){if(error.code==='ENOENT')return;throw error}
 const now=Date.now();
 if(record.expiresAt && record.expiresAt<=now){unlinkSync(file(id));return}
 if(record.audio?.expiresAt<=now){delete record.audio;save(record)}
 return record;
}
function save(record){
 const temp=file(record.id)+'.tmp';
 writeFileSync(temp,JSON.stringify(record),{mode:0o600});
 renameSync(temp,file(record.id));
}
function list(){
 return readdirSync(storage).filter(name=>validKey.test(name.slice(0,-5))&&name.endsWith('.json'))
  .map(name=>get(name.slice(0,-5))).filter(Boolean);
}
function summary({pdf,audio,receipt,...record}){
 return {...record,hasAudio:Boolean(audio)};
}
async function payload(req){
 let size=0;
 const chunks=[];
 for await(const chunk of req){
  size+=chunk.length;
  if(size>30*1024*1024)throw Object.assign(new Error('Arquivo acima do limite do piloto.'),{status:413});
  chunks.push(chunk);
 }
 try{return JSON.parse(Buffer.concat(chunks).toString('utf8'))}
 catch{throw Object.assign(new Error('Solicitação inválida.'),{status:400})}
}
const audioTypes=new Set(['audio/mpeg','audio/mp4','audio/x-m4a','audio/wav','audio/x-wav','audio/webm','audio/ogg','audio/aac']);
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.webp':'image/webp','.woff2':'font/woff2','.ico':'image/x-icon','.txt':'text/plain'};
const clean=(value,max)=>typeof value==='string'?value.trim().slice(0,max):'';
const base64=/^[A-Za-z0-9+/]+={0,2}$/;
const binary=(value,max)=>typeof value==='string' && value.length%4===0 && value.length<=Math.ceil(max/3)*4 && base64.test(value);
const port=Number(process.env.PORT || 3000);
const host=process.env.HOST || '127.0.0.1';
const server=createServer(async(req,res)=>{
 const send=(status,data,type='application/json; charset=utf-8')=>{
  res.writeHead(status,{'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'});
  res.end(type.startsWith('application/json')?JSON.stringify(data):data);
 };
 const fail=(status,error)=>send(status,{error});
 try{
  const {pathname}=new URL(req.url,'http://localhost');
  if(!pathname.startsWith('/api/')){
   if(req.method!=='GET')return fail(405,'Método indisponível.');
   if(!/^\/(?:[\w.-]+\/)*[\w.-]*$/.test(pathname)||pathname.split('/').some(part=>part==='.'||part==='..'))return fail(404,'Página indisponível.');
   const path=pathname==='/'?'index.html':pathname.slice(1);
   try{return send(200,readFileSync(new URL(path,root)),types[extname(path)]||'application/octet-stream')}
   catch(error){if(['ENOENT','EISDIR'].includes(error.code))return fail(404,'Página indisponível.');throw error}
  }
  if(pathname==='/api/piloto'&&req.method==='GET')return send(200,{fila:true});
  if(['POST','PATCH'].includes(req.method)&&!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))return fail(415,'Envie dados JSON.');
  const key=req.headers.authorization?.replace(/^Bearer /,'');
  const auditor=equal(key,auditorKey);
  if(pathname==='/api/auditorias'&&req.method==='POST'){
   const data=await payload(req);
   const supervisor=clean(data?.supervisor,100), pedido=clean(data?.pedido,80), empresa=clean(data?.empresa,180);
   if(!supervisors.includes(supervisor)||!pedido||!empresa||!binary(data?.pdf,5*1024*1024)
    ||!Buffer.from(data.pdf,'base64').subarray(0,5).equals(Buffer.from('%PDF-')))return fail(400,'Confira supervisor, pedido e roteiro em PDF.');
   const record={id:secret(),receipt:secret(),supervisor,pedido,empresa,pdf:data.pdf,status:'Aguardando',createdAt:Date.now()};
   save(record);
   return send(201,{id:record.id,receipt:record.receipt});
  }
  if(pathname==='/api/auditorias'&&req.method==='GET'){
   if(!auditor)return fail(403,'Abra o link do auditor.');
   return send(200,list().map(summary).sort((a,b)=>a.createdAt-b.createdAt));
  }
  const match=pathname.match(/^\/api\/auditorias\/([a-f0-9]{64})(?:\/(pdf|audio))?$/);
  if(!match)return fail(404,'Rota indisponível.');
  const [,id,media]=match;
  let record=get(id);
  if(!record||!(auditor||equal(key,record.receipt)))return fail(404,'Pedido indisponível ou expirado.');
  if(req.method==='GET'){
   if(media==='pdf')return send(200,Buffer.from(record.pdf,'base64'),'application/pdf');
   if(media==='audio')return record.audio?send(200,Buffer.from(record.audio.content,'base64'),record.audio.type):fail(404,'Áudio indisponível.');
   return send(200,summary(record));
  }
  if(req.method!=='PATCH'||media)return fail(405,'Método indisponível.');
  if(!auditor)return fail(403,'Alteração reservada ao auditor.');
  const data=await payload(req);
  record=get(id);
  if(!record)return fail(404,'Pedido indisponível ou expirado.');
  if(record.status==='Aprovada')return fail(409,'Pedido já aprovado.');
  if(!['Em auditoria','Aprovada','Ajuste solicitado'].includes(data?.status))return fail(400,'Selecione um status.');
  const audio=data.audio;
  if(audio&&(!audioTypes.has(audio.type)||!binary(audio.content,20*1024*1024)))return fail(400,'Use um áudio compatível de até 20 MB.');
  if(data.status==='Aprovada'&&!audio)return fail(400,'Anexe a gravação antes de aprovar.');
  record.status=data.status;
  record.observacao=clean(data.observacao,2000);
  const expiresAt=Date.now()+ttl;
  if(audio)record.audio={type:audio.type,content:audio.content,expiresAt};
  if(data.status==='Aprovada')record.expiresAt=expiresAt;
  save(record);
  return send(200,summary(record));
 }catch(error){
  if(!res.headersSent)fail(error.status||500,error.status?error.message:'Não foi possível concluir a operação.');
 }
});
list();
setInterval(()=>{try{list()}catch(error){console.error('Falha ao limpar auditorias expiradas:',error.message)}},60000).unref();
server.listen(port,host,()=>{
 const address=host==='0.0.0.0'?'localhost':host;
 console.log('Gerador: http://'+address+':'+port);
 console.log('Painel do auditor: http://'+address+':'+port+'/fila.html#'+auditorKey);
 if(process.platform==='win32'&&process.argv.includes('--abrir')){
  const browser=spawn('explorer.exe',['http://'+address+':'+port+'/fila.html#'+auditorKey],{stdio:'ignore',detached:true});
  browser.on('error',()=>console.log('Abra o endereço do gerador acima no navegador.'));
  browser.unref();
 }
});
