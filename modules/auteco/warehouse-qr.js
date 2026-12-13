const {randomUUID}=require('node:crypto');
const schema=`
CREATE TABLE IF NOT EXISTS auteco_tool_tags(
 id TEXT PRIMARY KEY, item TEXT NOT NULL REFERENCES auteco_stock_items(id), number BIGSERIAL UNIQUE,
 holder TEXT, request_id TEXT REFERENCES auteco_requisitions(id), line_id TEXT
);
ALTER TABLE auteco_tool_tags ADD COLUMN IF NOT EXISTS version INTEGER NOT NULL DEFAULT 1;
ALTER TABLE auteco_tool_tags ADD COLUMN IF NOT EXISTS history JSONB NOT NULL DEFAULT '[]';
CREATE INDEX IF NOT EXISTS auteco_tags_item ON auteco_tool_tags(item);
CREATE TABLE IF NOT EXISTS auteco_stock_photos(
 id TEXT PRIMARY KEY, subject TEXT NOT NULL, subject_id TEXT NOT NULL,
 mime TEXT NOT NULL, bytes BYTEA NOT NULL, actor TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE auteco_stock_moves ADD COLUMN IF NOT EXISTS photo TEXT REFERENCES auteco_stock_photos(id);
CREATE INDEX IF NOT EXISTS auteco_photos_subject ON auteco_stock_photos(subject,subject_id);
`;
async function photo(db,assert,raw,subject,id,actor){
 if(!raw)return null;
 assert(typeof raw==='string' && raw.length<=4194304,'La foto debe pesar menos de 3 MB.');
 const bytes=Buffer.from(raw,'base64'), sig=bytes.subarray(0,8).toString('hex');
 const mime=sig.startsWith('ffd8ff')?'image/jpeg':sig==='89504e470d0a1a0a'?'image/png':null;
 assert(mime && bytes.length<=3145728,'Selecciona una foto JPG o PNG válida.');
 const key=randomUUID();
 await db.query('INSERT INTO auteco_stock_photos(id,subject,subject_id,mime,bytes,actor) VALUES($1,$2,$3,$4,$5,$6)',[key,subject,id,mime,bytes,actor]);
 return key;
}
async function freeUnits(db,item){
 const {rows}=await db.query('SELECT balance-(SELECT count(*) FROM auteco_tool_tags WHERE item=$1 AND holder IS NULL) AS untagged FROM auteco_stock_items WHERE id=$1',[item]);
 return Number(rows[0].untagged);
}
async function track(db,assert,b,l,row){
 if(l.category!=='Herramienta'||!['issue','return'].includes(b.action))return;
 await db.query('SELECT id FROM auteco_stock_items WHERE id=$1 FOR UPDATE',[l.item]);
 if(!b.tag){
   if(b.action==='issue')assert(Number(b.quantity)<=await freeUnits(db,l.item),'Selecciona la pieza identificada por QR.',409);
   else{
    const {rows}=await db.query('SELECT count(*) AS n FROM auteco_tool_tags WHERE request_id=$1 AND line_id=$2 AND holder=$3',[row.id,l.id,b.holder.trim()]);
    assert(Number(b.quantity)<=Number(l.holders?.['persona/'+b.holder.trim()]||0)-Number(rows[0].n),'Selecciona la pieza que estás devolviendo.',409);
   }
   return;
 }
 const t=(await db.query('SELECT * FROM auteco_tool_tags WHERE id=$1 AND item=$2 FOR UPDATE',[b.tag,l.item])).rows[0];
 assert(t && Number(b.quantity)===1,'La etiqueta identifica una sola pieza.');
 if(b.action==='issue'){
   assert(!t.holder,'Esta herramienta ya está prestada.',409);
   await db.query('UPDATE auteco_tool_tags SET version=version+1,holder=$2,request_id=$3,line_id=$4 WHERE id=$1',[t.id,b.holder.trim(),row.id,l.id]);
 }else{
   assert(t.request_id===row.id && t.line_id===l.id && t.holder===b.holder.trim(),'La pieza no corresponde a este préstamo.',409);
   await db.query('UPDATE auteco_tool_tags SET version=version+1,holder=NULL,request_id=NULL,line_id=NULL WHERE id=$1',[t.id]);
 }
}
function register(router,{assert,text,pool,wrap,transaction}){
 const manager=req=>['admin','almacen'].includes(req.user.role)||req.floorSupervisor;
 router.get('/procurement/photo/:id',wrap(async(req,res)=>{
   assert(manager(req)||req.user.role==='compras','Sin acceso.',403);
   const f=(await pool.query('SELECT mime,bytes FROM auteco_stock_photos WHERE id=$1',[req.params.id])).rows[0];
   assert(f,'Foto no disponible.',404);res.set('X-Content-Type-Options','nosniff').type(f.mime).send(Buffer.from(f.bytes));
 }));
 router.post('/procurement/item/:id/photo',wrap(async(req,res)=>{
   assert(manager(req),'Solo personal de almacén autorizado.',403);
   assert((await pool.query('SELECT id FROM auteco_stock_items WHERE id=$1',[req.params.id])).rowCount,'Artículo inexistente.',404);
   assert(req.body.photo,'Selecciona la foto.');
   res.json({id:await photo(pool,assert,req.body.photo,'item',req.params.id,req.user.nombre)});
 }));
 router.post('/procurement/tool/:id/move',wrap(async(req,res)=>{
   assert(req.user.role==='almacen','Solo Almacén confirma el movimiento.',403);
   res.json(await transaction(async db=>{
     const item=(await db.query('SELECT item FROM auteco_tool_tags WHERE id=$1',[req.params.id])).rows[0];
     assert(item,'Etiqueta desconocida.',404);
     await db.query('SELECT id FROM auteco_stock_items WHERE id=$1 FOR UPDATE',[item.item]);
     const tag=(await db.query('SELECT * FROM auteco_tool_tags WHERE id=$1 FOR UPDATE',[req.params.id])).rows[0];
     const loan=req.body.action==='loan',condition=text(req.body.condition||'',160),holder=loan?text(req.body.holder||'',160):tag.holder;
     assert(tag.version===req.body.version && !tag.request_id && (loan?!tag.holder:req.body.action==='back'&&tag.holder),'La pieza cambió o pertenece a una requisición.',409);
     assert(holder && condition,'Registra el responsable y el estado.');
     const delta=loan?-1:1;
     assert((await db.query('UPDATE auteco_stock_items SET balance=balance+$2 WHERE id=$1 AND balance+$2>=reserved RETURNING id',[item.item,delta])).rowCount,'Esta pieza está reservada. Surte desde la requisición.',409);
     const evidence=await photo(db,assert,req.body.photo,'tool',tag.id,req.user.nombre);
     const event={action:loan?'Préstamo':'Devolución',holder,condition,photo:evidence,actor:req.user.nombre,at:new Date().toISOString()};
     await db.query('UPDATE auteco_tool_tags SET holder=$2,version=version+1,history=$3 WHERE id=$1',[tag.id,loan?holder:null,JSON.stringify([...tag.history,event])]);
     await db.query('INSERT INTO auteco_stock_moves(id,item,delta,note,actor) VALUES($1,$2,$3,$4,$5)',[randomUUID(),item.item,delta,event.action+' H-'+tag.number+' · '+holder+' · '+condition,req.user.nombre]);
     return {id:tag.id};
   }));
 }));
 router.post('/procurement/item/:id/tag',wrap(async(req,res)=>{
   assert(manager(req),'Solo personal de almacén autorizado.',403);
   res.json(await transaction(async db=>{
     const item=(await db.query('SELECT category FROM auteco_stock_items WHERE id=$1 FOR UPDATE',[req.params.id])).rows[0];
     assert(item?.category==='Herramienta','Selecciona una herramienta.');
     const id=req.body.id||randomUUID();
     assert(/^[a-f0-9-]{36}$/i.test(id),'Identificador de pieza inválido.');
     const prior=(await db.query('SELECT * FROM auteco_tool_tags WHERE id=$1',[id])).rows[0];
     if(prior){assert(prior.item===req.params.id,'Referencia de pieza utilizada.',409);return prior;}
     assert(await freeUnits(db,req.params.id)>=1,'Todas las piezas presentes ya están identificadas.',409);
     return (await db.query('INSERT INTO auteco_tool_tags(id,item) VALUES($1,$2) RETURNING *',[id,req.params.id])).rows[0];
   }));
 }));
}
module.exports={schema,photo,freeUnits,track,register};
