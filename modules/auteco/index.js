'use strict';
const { randomUUID, createHash } = require('node:crypto');
const stages = ['Ingeniería y diseño','Preparación de chasis','Fabricación estructural','Pintura estructural','Laminado exterior','Puertas','Instalación eléctrica','Instalación neumática','Climatización','Interiores','Cristales','Pintura exterior','Equipamiento y acabados','Pruebas y calidad','Liberación final'];
const statuses = {
 project:['Programado','Fabricación','Pausado','Liberado'],
 route:['Borrador','Activa','Cerrada'],
 task:['Pendiente','Programado','En proceso','Bloqueado','Inspección','Liberado'],
 material:['Solicitado','Autorizado','En adquisición','Recepción parcial','Entregado','Crítico','Cancelado'],
 quality:['Pendiente','Conforme','No conforme'],
 change:['Propuesto','En desarrollo','En prueba','Aprobado','Rechazado'],
 log:['Registrado'], document:['Borrador','Vigente','Obsoleto'], person:['Activo','Inactivo'], template:['Borrador','Vigente']
};
const own = u => u?.role === 'ingenieria' && String(u.empresa||'').trim().toLowerCase() === 'auteco';
const allowed = u => u?.role === 'admin' || own(u);
function fault(message,status=400){return Object.assign(new Error(message),{status});}
function checkDate(s){return !s || (/^\d{4}-\d{2}-\d{2}$/.test(s)&&!isNaN(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s);}
function clean(kind, input, old={}){
 if(!statuses[kind]) throw fault('Tipo no válido');
 const b={...old,...input}, out={};
 for(const k of ['title','description','code','model','serial','owner','stage','start','due','status','priority','unit','category','reference','result','reason','shift','contact','revision','instructions']){
  if(b[k]!=null){if(typeof b[k]!=='string')throw fault('Campo inválido: '+k);out[k]=b[k].trim().slice(0,k==='description'||k==='instructions'||k==='result'?12000:250);}
 }
 if(!out.title)throw fault('El título es obligatorio');
 out.status=out.status||statuses[kind][0]; if(!statuses[kind].includes(out.status))throw fault('Estado inválido');
 if(!checkDate(out.start)||!checkDate(out.due)||out.start&&out.due&&out.start>out.due)throw fault('Fechas inválidas');
 if(out.stage&&!stages.includes(out.stage))throw fault('Etapa inválida');
 if(out.priority&&!['Normal','Alta','Crítica'].includes(out.priority))throw fault('Prioridad inválida');
 for(const k of ['parent','task','dependency','route','template']){if(b[k]){if(typeof b[k]!=='string'||!/^[a-f0-9-]{36}$/.test(b[k]))throw fault('Referencia inválida');out[k]=b[k];}}
 for(const k of ['weight','quantity','received']){if(b[k]!=null&&b[k]!==''){const n=Number(b[k]);if(!Number.isFinite(n)||n<0||n>1000000||k==='weight'&&n>100)throw fault('Cantidad inválida');out[k]=n;}}
 if(kind==='task'){out.weight=out.weight??1; if(out.weight<=0)throw fault('La ponderación debe ser positiva');}
 if(kind==='material'){if(!(out.quantity>0)||!out.unit)throw fault('Indica cantidad y unidad');out.received=out.received||0;if(out.received>out.quantity)throw fault('Recepción mayor a solicitud');if(out.status==='Entregado'&&out.received!==out.quantity)throw fault('La entrega requiere cantidad completa');if(out.status==='Recepción parcial'&&!(out.received>0&&out.received<out.quantity))throw fault('Cantidad parcial inválida');}
 if(kind==='quality'&&out.status!=='Pendiente'&&!out.result)throw fault('Registra el resultado de inspección');
 if(kind==='task'&&out.status==='Bloqueado'&&!out.reason)throw fault('Indica motivo del bloqueo');
 return out;
}
function register(app,{pool,authRequired}){
 let ready;
 function ensure(){return ready ||= pool.query(`
 CREATE TABLE IF NOT EXISTS auteco_records(id uuid PRIMARY KEY, project_id uuid REFERENCES auteco_records(id), kind text NOT NULL, data jsonb NOT NULL, version integer NOT NULL DEFAULT 1, created_by text NOT NULL, updated_by text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
 CREATE INDEX IF NOT EXISTS auteco_project_kind ON auteco_records(project_id,kind);
 CREATE TABLE IF NOT EXISTS auteco_audit(id bigserial PRIMARY KEY, record_id uuid NOT NULL REFERENCES auteco_records(id), actor text NOT NULL, action text NOT NULL, snapshot jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
 CREATE TABLE IF NOT EXISTS auteco_models(id uuid PRIMARY KEY, project_id uuid REFERENCES auteco_records(id), revision text NOT NULL, notes text NOT NULL, html bytea NOT NULL, sha256 text NOT NULL, published_by text NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
 CREATE UNIQUE INDEX IF NOT EXISTS auteco_model_revision ON auteco_models(COALESCE(project_id,'00000000-0000-0000-0000-000000000000'::uuid),revision);
 CREATE TABLE IF NOT EXISTS auteco_evidence(id uuid PRIMARY KEY, record_id uuid NOT NULL REFERENCES auteco_records(id), filename text NOT NULL, mime text NOT NULL, bytes bytea NOT NULL, actor text NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
 `).catch(e=>{ready=null;throw e;});}
 const guard=(req,res,next)=>allowed(req.user)?next():res.status(403).json({error:'Acceso exclusivo AUTECO'});
 const run=fn=>(req,res,next)=>Promise.resolve().then(ensure).then(()=>fn(req,res)).catch(e=>{if(e.status===400||e.status===403||e.status===404||e.status===409)return res.status(e.status).json({error:e.message});if(e.code==='23505')return res.status(409).json({error:'Ya existe ese registro o versión'});if(e.code==='22P02')return res.status(400).json({error:'Identificador inválido'});next(e);});
 const admin=(req,res,next)=>req.user.role==='admin'?next():res.status(403).json({error:'Publicación reservada a IT / administrador'});
 const route=(method,url,...f)=>app[method]('/api/auteco'+url,authRequired,guard,...f);
 const row=async(c,id)=>{const r=(await c.query('SELECT * FROM auteco_records WHERE id=$1',[id])).rows[0];if(!r)throw fault('Registro no encontrado',404);return r;};
 async function transaction(fn){const c=await pool.connect();try{await c.query('BEGIN');await c.query('SELECT pg_advisory_xact_lock(741902)');const value=await fn(c);await c.query('COMMIT');return value;}catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}}
 async function validate(c,kind,project,d,actor,id,old){
  if(project){const p=await row(c,project);if(p.kind!=='project')throw fault('Proyecto inválido');if(p.data.status==='Liberado')throw fault('Proyecto cerrado',409);}
  const refs={parent:'task',task:'task',dependency:'task',route:'route',template:'template'};
  for(const [k,type] of Object.entries(refs)){if(!d[k])continue;const ref=await row(c,d[k]);if(ref.kind!==type||ref.project_id!==project&&type!=='template'||ref.id===id)throw fault('Referencia fuera del proyecto o inválida');}
  if(kind==='task'&&(d.parent||d.dependency)){
   const seen=new Set([id]);const visiting=new Set();
   async function visit(key){if(!key)return;if(visiting.has(key)||key===id)throw fault('Dependencia circular');if(seen.has(key))return;visiting.add(key);const r=await row(c,key);await visit(r.data.parent);await visit(r.data.dependency);visiting.delete(key);seen.add(key);}
   await visit(d.parent);await visit(d.dependency);
  }
  if(kind==='task'&&['En proceso','Inspección','Liberado'].includes(d.status)){
   if(d.dependency&&(await row(c,d.dependency)).data.status!=='Liberado')throw fault('Dependencia pendiente',409);
   const blocked=await c.query("SELECT 1 FROM auteco_records WHERE project_id=$1 AND kind='material' AND data->>'task'=$2 AND data->>'status' NOT IN ('Entregado','Cancelado') LIMIT 1",[project,id]);if(blocked.rowCount)throw fault('Material pendiente de entrega',409);
   if(d.status==='Liberado'){
    if(actor.role!=='admin')throw fault('Liberación reservada a administrador/calidad',403);
    const checks=await c.query("SELECT data FROM auteco_records WHERE project_id=$1 AND kind='quality' AND data->>'task'=$2",[project,id]);if(!checks.rowCount||checks.rows.some(x=>x.data.status!=='Conforme'))throw fault('Se requiere inspección conforme',409);
    const children=await c.query("SELECT 1 FROM auteco_records WHERE project_id=$1 AND kind='task' AND data->>'parent'=$2 AND data->>'status'<>'Liberado' LIMIT 1",[project,id]);if(children.rowCount)throw fault('Subtareas pendientes',409);
   }
  }
  if(kind==='quality'&&d.status!=='Pendiente'&&actor.role!=='admin')throw fault('Validación reservada a administrador/calidad',403);
  if((kind==='material'&&['Autorizado','Entregado','Recepción parcial'].includes(d.status)&&old?.status!==d.status||kind==='change'&&d.status==='Aprobado'&&old?.status!==d.status)&&actor.role!=='admin')throw fault('Autorización reservada a administrador',403);
  if(kind==='project'&&d.status==='Liberado'){
   if(actor.role!=='admin')throw fault('Liberación reservada a administrador/calidad',403);
   const tasks=await c.query("SELECT data FROM auteco_records WHERE project_id=$1 AND kind='task'",[id]);if(!tasks.rowCount||tasks.rows.some(x=>x.data.status!=='Liberado'))throw fault('Hay actividades pendientes',409);
   const q=await c.query("SELECT 1 FROM auteco_records WHERE project_id=$1 AND kind='quality' AND data->>'status'<>'Conforme' LIMIT 1",[id]);if(q.rowCount)throw fault('Inspecciones pendientes o no conformes',409);
  }
 }
 route('get','/workspace',run(async(req,res)=>{
  const records=await pool.query('SELECT * FROM auteco_records ORDER BY created_at DESC');
  const models=await pool.query('SELECT id,project_id,revision,notes,sha256,published_by,created_at FROM auteco_models ORDER BY created_at DESC');
  const evidence=await pool.query('SELECT id,record_id,filename,mime,actor,created_at FROM auteco_evidence ORDER BY created_at DESC');
  res.set('Cache-Control','no-store').json({records:records.rows,models:models.rows,evidence:evidence.rows,stages,statuses});
 }));
 route('post','/records',run(async(req,res)=>{
  const {kind,project_id=null,data}=req.body||{};if(!data||typeof data!=='object'||!statuses[kind])throw fault('Registro inválido');
  if(['project','person','template'].includes(kind)?!!project_id:!project_id)throw fault('Selecciona un proyecto válido');
  const id=randomUUID(),d=clean(kind,data);
  const value=await transaction(async c=>{await validate(c,kind,project_id,d,req.user,id);const r=(await c.query('INSERT INTO auteco_records(id,project_id,kind,data,created_by,updated_by) VALUES($1,$2,$3,$4,$5,$5) RETURNING *',[id,project_id,kind,d,req.user.id])).rows[0];await c.query('INSERT INTO auteco_audit(record_id,actor,action,snapshot) VALUES($1,$2,$3,$4)',[id,req.user.id,'create',d]);return r;});res.status(201).json(value);
 }));
 route('patch','/records/:id',run(async(req,res)=>{
  const value=await transaction(async c=>{const r=await row(c,req.params.id);if(r.version!==req.body?.version)throw fault('El registro cambió. Actualiza antes de guardar.',409);if(r.kind==='project'&&r.data.status==='Liberado'||r.kind==='task'&&r.data.status==='Liberado')throw fault('Registro liberado e inmutable',409);
  const d=clean(r.kind,req.body.data||{},r.data);await validate(c,r.kind,r.project_id,d,req.user,r.id,r.data);
  const v=(await c.query('UPDATE auteco_records SET data=$2,version=version+1,updated_by=$3,updated_at=now() WHERE id=$1 RETURNING *',[r.id,d,req.user.id])).rows[0];await c.query('INSERT INTO auteco_audit(record_id,actor,action,snapshot) VALUES($1,$2,$3,$4)',[r.id,req.user.id,'update',{before:r.data,after:d}]);return v;});res.json(value);
 }));
 route('get','/records/:id/audit',run(async(req,res)=>{await row(pool,req.params.id);res.json((await pool.query('SELECT a.*,u.nombre AS actor_name FROM auteco_audit a LEFT JOIN users u ON u.id=a.actor WHERE record_id=$1 ORDER BY a.id DESC',[req.params.id])).rows);}));
 route('post','/models',admin,run(async(req,res)=>{
  const {project_id=null,revision,notes,html}=req.body||{};if(typeof revision!=='string'||!revision.trim()||revision.length>80||typeof notes!=='string'||!notes.trim()||notes.length>4000||typeof html!=='string'||Buffer.byteLength(html)>4*1024*1024||!/<html[\s>]/i.test(html))throw fault('HTML, revisión y notas obligatorios (máximo 4 MB)');
  if(project_id&&(await row(pool,project_id)).kind!=='project')throw fault('Proyecto inválido');const bytes=Buffer.from(html),sha=createHash('sha256').update(bytes).digest('hex');
  const r=(await pool.query('INSERT INTO auteco_models(id,project_id,revision,notes,html,sha256,published_by) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id,revision,sha256',[randomUUID(),project_id,revision.trim(),notes.trim(),bytes,sha,req.user.id])).rows[0];res.status(201).json(r);
 }));
 route('get','/models/:id',run(async(req,res)=>{const r=(await pool.query('SELECT html FROM auteco_models WHERE id=$1',[req.params.id])).rows[0];if(!r)throw fault('Modelo no encontrado',404);res.set({'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}).json({html:r.html.toString('utf8')});}));
 route('post','/records/:id/evidence',run(async(req,res)=>{
  const {filename,mime,base64}=req.body||{};if(typeof filename!=='string'||!filename.trim()||filename.length>200||!['image/jpeg','image/png','image/webp','application/pdf'].includes(mime)||typeof base64!=='string'||base64.length>7*1024*1024||!/^([A-Za-z0-9+/]+={0,2})$/.test(base64))throw fault('Archivo inválido');
  const bytes=Buffer.from(base64,'base64');if(!bytes.length||bytes.length>5*1024*1024)throw fault('Máximo 5 MB');
  const magic=mime==='image/jpeg'?bytes[0]===255&&bytes[1]===216:mime==='image/png'?bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])):mime==='image/webp'?bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP':bytes.toString('ascii',0,5)==='%PDF-';if(!magic)throw fault('Formato no coincide');
  const r=await transaction(async c=>{const parent=await row(c,req.params.id);if(parent.data.status==='Liberado'||parent.project_id&&(await row(c,parent.project_id)).data.status==='Liberado')throw fault('Registro cerrado',409);return (await c.query('INSERT INTO auteco_evidence(id,record_id,filename,mime,bytes,actor) VALUES($1,$2,$3,$4,$5,$6) RETURNING id,filename',[randomUUID(),req.params.id,filename, mime,bytes,req.user.id])).rows[0];});res.status(201).json(r);
 }));
 route('get','/evidence/:id',run(async(req,res)=>{const r=(await pool.query('SELECT mime,bytes FROM auteco_evidence WHERE id=$1',[req.params.id])).rows[0];if(!r)throw fault('Archivo no encontrado',404);res.set({'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Disposition':'attachment'}).type(r.mime).send(r.bytes);}));
 return {ensure};
}
module.exports={register,allowed,own,clean,stages,statuses};
