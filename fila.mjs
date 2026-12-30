import {randomBytes,timingSafeEqual} from 'node:crypto';

const names=new Set(['Rogério Trindade','Nill Amaral','George Gonçalves','Bruno Silva','Pedro Granieri']);
const types=new Set(['audio/mpeg','audio/mp4','audio/x-m4a','audio/wav','audio/x-wav','audio/webm','audio/ogg','audio/aac']);
const ttl=86400000;
const limit=3*1024*1024;
const token=()=>randomBytes(32).toString('hex');
const hex=/^[a-f0-9]{64}$/;
const equal=(a,b)=>hex.test(a||'')&&hex.test(b||'')&&timingSafeEqual(Buffer.from(a),Buffer.from(b));
const clean=(value,max)=>typeof value==='string'?value.trim().slice(0,max):'';
const binary=value=>typeof value==='string'&&value.length%4===0&&value.length<=limit/3*4&&/^[A-Za-z0-9+/]+={0,2}$/.test(value);
const output=row=>({...row.details,expiresAt:row.expires_at,hasAudio:Boolean(row.audio_expires_at&&Date.parse(row.audio_expires_at)>Date.now())});
const metadata='id,receipt,details,expires_at,audio_expires_at,revision';

export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store');
 res.setHeader('X-Content-Type-Options','nosniff');
 res.setHeader('Referrer-Policy','no-referrer');
 const send=(status,data)=>res.status(status).json(data);
 const fail=(status,error)=>send(status,{error});
 const {SUPABASE_URL,SUPABASE_SERVICE_ROLE_KEY,DCKBASE_AUDITOR_KEY}=process.env;
 const route=req.query.route;
 if(!SUPABASE_URL||!SUPABASE_SERVICE_ROLE_KEY||!hex.test(DCKBASE_AUDITOR_KEY||''))return fail(503,'Fila ainda não configurada no site.');
 if(route==='piloto'&&req.method==='GET')return send(200,{fila:true});
 const auth=req.headers.authorization?.replace(/^Bearer /,'');
 const auditor=equal(auth,DCKBASE_AUDITOR_KEY);
 function db(query='',method='GET',body){
  return fetch(SUPABASE_URL.replace(/\/$/,'')+'/rest/v1/dck_auditorias'+query,{
   method,headers:{apikey:SUPABASE_SERVICE_ROLE_KEY,Authorization:'Bearer '+SUPABASE_SERVICE_ROLE_KEY,
    'Content-Type':'application/json',Prefer:'return=representation'},body:body===undefined?undefined:JSON.stringify(body)
  }).then(async response=>{
   if(!response.ok)throw Error('Banco indisponível');
   return response.json();
  });
 }
 try{
  if(!['GET','POST','PATCH'].includes(req.method))return fail(405,'Método indisponível.');
  if(req.method!=='GET'&&!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))return fail(415,'Envie dados JSON.');
  const body=typeof req.body==='string'?JSON.parse(req.body):req.body;
  const active=()=> 'or=(expires_at.is.null,expires_at.gt.'+encodeURIComponent(new Date().toISOString())+')';
  if(route==='auditorias'&&req.method==='POST'){
   const supervisor=clean(body?.supervisor,100),pedido=clean(body?.pedido,80),empresa=clean(body?.empresa,180);
   if(!names.has(supervisor)||!pedido||!empresa||!binary(body?.pdf)
    ||Buffer.from(body.pdf,'base64').subarray(0,5).toString()!=='%PDF-')return fail(400,'Confira os dados e o PDF de até 3 MB.');
   const id=token(),receipt=token();
   await db('?select=id','POST',{id,receipt,pdf:body.pdf,details:{id,supervisor,pedido,empresa,status:'Aguardando',createdAt:Date.now()}});
   return send(201,{id,receipt});
  }
  if(route==='auditorias'&&req.method==='GET'){
   if(!auditor)return fail(403,'Abra o link do auditor.');
   const rows=await db('?select='+metadata+'&'+active());
   return send(200,rows.map(output).sort((a,b)=>a.createdAt-b.createdAt));
  }
  const match=typeof route==='string'&&route.match(/^auditorias\/([a-f0-9]{64})(?:\/(pdf|audio))?$/);
  if(!match)return fail(404,'Rota indisponível.');
  const [,id,media]=match;
  const selector='?id=eq.'+id+'&'+active();
  const [row]=await db(selector+'&select='+metadata);
  if(!row||!(auditor||equal(auth,row.receipt)))return fail(404,'Pedido indisponível ou expirado.');
  if(req.method==='GET'){
   if(!media)return send(200,output(row));
   if(media==='audio'&&!output(row).hasAudio)return fail(404,'Gravação indisponível.');
   const audioFilter=media==='audio'?'&audio_expires_at=gt.'+encodeURIComponent(new Date().toISOString()):'';
   const [asset]=await db(selector+audioFilter+'&select='+(media==='audio'?'audio,audio_type':'pdf'));
   if(!asset?.[media])return fail(404,'Arquivo indisponível.');
   res.setHeader('Content-Type',media==='pdf'?'application/pdf':asset.audio_type);
   return res.status(200).send(Buffer.from(asset[media],'base64'));
  }
  if(req.method!=='PATCH'||media)return fail(405,'Método indisponível.');
  if(!auditor)return fail(403,'Alteração reservada ao auditor.');
  if(row.details.status==='Aprovada')return fail(409,'Pedido já aprovado.');
  const status=body?.status,audio=body?.audio;
  if(!['Em auditoria','Aprovada','Ajuste solicitado'].includes(status))return fail(400,'Selecione um status.');
  if(audio&&(!types.has(audio.type)||!binary(audio.content)))return fail(400,'Use um áudio compatível de até 3 MB.');
  if(status==='Aprovada'&&!audio)return fail(400,'Anexe a gravação antes de aprovar.');
  const expiry=new Date(Date.now()+ttl).toISOString();
  const details={...row.details,status,observacao:clean(body.observacao,2000)};
  const changes={details,revision:row.revision+1,
   ...(audio?{audio:audio.content,audio_type:audio.type,audio_expires_at:expiry}:{}),
   ...(status==='Aprovada'?{expires_at:expiry}:{})};
  const [updated]=await db(selector+'&revision=eq.'+row.revision+'&select='+metadata,'PATCH',changes);
  if(!updated)return fail(409,'O pedido mudou. Reabra e tente novamente.');
  return send(200,output(updated));
 }catch(error){
  if(error instanceof SyntaxError)return fail(400,'Dados inválidos.');
  return fail(500,'Não foi possível concluir a operação na fila.');
 }
}
