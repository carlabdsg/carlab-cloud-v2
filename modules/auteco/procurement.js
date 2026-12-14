const {randomUUID,createHash}=require("crypto");
const qr=require('./warehouse-qr');
const schema=`
ALTER TABLE auteco_stock_items ADD COLUMN IF NOT EXISTS reserved NUMERIC NOT NULL DEFAULT 0 CHECK(reserved>=0 AND reserved<=balance);
ALTER TABLE auteco_stock_items ADD COLUMN IF NOT EXISTS location TEXT NOT NULL DEFAULT '';
CREATE TABLE IF NOT EXISTS auteco_requisitions(
 id TEXT PRIMARY KEY, folio BIGSERIAL UNIQUE, version INTEGER NOT NULL DEFAULT 1,
 project_id TEXT REFERENCES auteco_projects, created_by TEXT NOT NULL, requester TEXT NOT NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(), data JSONB NOT NULL
 );
ALTER TABLE auteco_requisitions ADD COLUMN IF NOT EXISTS retired_at TIMESTAMPTZ;
ALTER TABLE auteco_requisitions ADD COLUMN IF NOT EXISTS retired_by TEXT;
CREATE TABLE IF NOT EXISTS auteco_quote_files(
 request_id TEXT PRIMARY KEY REFERENCES auteco_requisitions(id), name TEXT NOT NULL, mime TEXT NOT NULL, bytes BYTEA NOT NULL
);
`;
function fulfillment(data){
  const lines=data.lines.filter(l=>l.stage!=="retirada" && Number(l.requested)>0);
  if(!lines.length)return "";
  if(data.replenishment)return lines.every(l=>l.stage==="recibida")?"Cerrada · recibida en almacén":"";
  if(lines.every(l=>Number(l.issued)>=Number(l.requested)))return "Surtida a planta";
  return lines.some(l=>Number(l.issued)>0)?"Surtido parcial":"";
}
function register(router,{pool,wrap,assert,text,date,transaction,getProject}){
  qr.register(router,{pool,wrap,assert,text,transaction});
  const requester=req=>["admin","almacen"].includes(req.user.role)||req.floorSupervisor;
  const buyer=req=>req.user.role==="compras";
  const store=req=>req.user.role==="almacen";
  const required=(s,max)=>{const value=text(s||"",max);assert(value,"Completa los datos obligatorios.");return value;};
  function decimal(value,places,positive=false){
    assert(new RegExp("^\\d{1,8}(\\.\\d{1,"+places+"})?$").test(String(value)),"Cantidad o importe inválido.");
    const n=Number(value);assert(!positive || n>0,"La cantidad debe ser mayor que cero.");return n;
  }
  function whole(value,positive=false){
    assert(/^\d{1,8}$/.test(String(value)),"Escribe un número entero de hasta 8 dígitos.");
    const n=Number(value);
    assert(!positive || n>0,"La cantidad debe ser mayor que cero.");
    return n;
  }
  const qty=n=>Math.round(n*1000)/1000;
  const money=n=>Math.round((n+Number.EPSILON)*100)/100;
  function attachment(file){
    if(!file)return null;
    const name=required(file.name,180);
    assert(typeof file.base64==="string" && file.base64.length<=5592408,"Máximo 4 MB por cotización.");
    const bytes=Buffer.from(file.base64,"base64");
    assert(bytes.length>0 && bytes.length<=4194304,"Archivo vacío o demasiado grande.");
    let mime;
    if(bytes.subarray(0,5).toString()==="%PDF-")mime="application/pdf";
    if(bytes.subarray(0,8).toString("hex")==="89504e470d0a1a0a")mime="image/png";
    if(bytes.subarray(0,3).toString("hex")==="ffd8ff")mime="image/jpeg";
    assert(mime,"Selecciona un PDF, JPG o PNG válido.");
    return {name,mime,bytes,digest:createHash("sha256").update(bytes).digest("hex")};
  }
  router.get("/procurement/:id/attachment",wrap(async(req,res)=>{
    assert(buyer(req)||requester(req),"Acceso reservado.",403);
    const f=(await pool.query("SELECT f.* FROM auteco_quote_files f JOIN auteco_requisitions r ON r.id=f.request_id WHERE r.id=$1 AND r.retired_at IS NULL",[req.params.id])).rows[0];
    assert(f,"Sin cotización adjunta.",404);
    res.set("X-Content-Type-Options","nosniff").type(f.mime).attachment(f.name).type(f.mime).send(Buffer.from(f.bytes));
  }));
  const snapshot=async db=>(await db.query("SELECT * FROM auteco_requisitions WHERE retired_at IS NULL ORDER BY folio DESC")).rows;
  router.get("/procurement",wrap(async(req,res)=>{
    const production=req.user.role==="produccion" && !req.floorSupervisor;
    assert(requester(req)||buyer(req)||production,"Acceso reservado.",403);
    const items=(await pool.query("SELECT id,name,category,unit,balance,reserved,pack,location FROM auteco_stock_items ORDER BY name")).rows;
    if(production){
      const {rows}=await require("./production-day").shift(pool);
      return res.json({items,tasks:rows.map(({id,project_id,title})=>({id,project_id,title})),requests:[]});
    }
    const tasks=(await pool.query("SELECT r.id,r.folio,r.project_id,r.data->>'title' AS title FROM auteco_records r JOIN auteco_projects p ON p.id=r.project_id WHERE r.kind='task' AND r.retired_at IS NULL AND r.data->>'status'<>'cancelado' AND p.company='auteco' AND p.data->>'status' NOT IN ('archivado','liberado') ORDER BY r.folio")).rows;
    const legacyOrders=store(req)?(await pool.query(`SELECT r.id,r.folio,r.data->>'title' AS title,p.data->>'unit' AS unit
      FROM auteco_records r JOIN auteco_projects p ON p.id=r.project_id
      WHERE p.company='auteco' AND r.kind='material' AND r.retired_at IS NULL AND r.supervisor_signed=true
      AND r.approved_at IS NOT NULL AND r.data->>'status'<>'cancelado' ORDER BY r.folio DESC`)).rows:[];
    const tags=(await pool.query("SELECT * FROM auteco_tool_tags ORDER BY number")).rows;
    const photos=(await pool.query("SELECT id,subject_id FROM auteco_stock_photos WHERE subject='item' ORDER BY created_at DESC")).rows;
    res.json({items,tasks,tags,photos,legacyOrders,requests:(await snapshot(pool)).map(r=>({...r,fulfillment:fulfillment(r.data)}))});
  }));
  router.get("/procurement/mine",wrap(async(req,res)=>{
    const {rows}=await pool.query("SELECT id,folio,data FROM auteco_requisitions WHERE created_by=$1 AND retired_at IS NULL ORDER BY folio DESC",[req.user.id]);
    res.json(rows.map(r=>({id:r.id,folio:r.folio,area:r.data.area,unit:r.data.unit,fulfillment:fulfillment(r.data)})));
  }));
  router.get("/procurement/:id/pdf",wrap(async(req,res)=>{
    const shared=buyer(req)||requester(req);
    assert(shared || req.user.role==="produccion","Acceso reservado.",403);
    const row=(await pool.query("SELECT id,folio,requester,created_at,data FROM auteco_requisitions WHERE id=$1 AND retired_at IS NULL"+(shared?"":" AND created_by=$2"),shared?[req.params.id]:[req.params.id,req.user.id])).rows[0];
    assert(row,"Requisición inexistente.",404);
    const {area,unit,needed,lines}=row.data;
    res.json({...row,fulfillment:fulfillment(row.data),data:{area,unit,needed,lines:lines.map(({name,unit,requested,stage,quote,orderRef})=>({name,unit,requested,stage,quote,orderRef}))}});
  }));
  router.post("/procurement",wrap(async(req,res)=>{
    assert(requester(req)||req.user.role==="produccion","Solo Producción, Almacén, Admin o Supervisor pueden solicitar.",403);
    const b=req.body, id=required(b.id,64), area=required(b.area,120), needed=date(b.needed);
    assert(needed && Array.isArray(b.lines) && b.lines.length && b.lines.length<=60,"Indica fecha y de 1 a 60 partidas.");
    if(req.user.role==="produccion" && !req.floorSupervisor){
      const {rows}=await require("./production-day").shift(pool);
      assert(rows.some(t=>t.id===b.taskId && t.project_id===b.projectId),"Selecciona una actividad del turno de hoy.",403);
    }
    const replenishment=b.purpose==="reposición";
    const file=attachment(b.attachment);
    const result=await transaction(async db=>{
      const fingerprint=JSON.stringify([b.projectId||null,b.taskId||null,area,needed,replenishment,b.lines.map(l=>[l.item,l.newItem,Number(l.quantity),l.offer]),file?.digest,file?.name,...(b.photo?[createHash("sha256").update(String(b.photo)).digest("hex")]:[])]);
      const inserted=await db.query("INSERT INTO auteco_requisitions(id,created_by,requester,data) VALUES($1,$2,$3,$4) ON CONFLICT(id) DO NOTHING RETURNING id",[id,req.user.id,req.user.nombre,JSON.stringify({fingerprint})]);
      if(!inserted.rowCount){
        const prior=(await db.query("SELECT * FROM auteco_requisitions WHERE id=$1",[id])).rows[0];
        assert(!prior.retired_at,"La requisición ya fue eliminada.",409);
        assert(prior.created_by===req.user.id && prior.data.fingerprint===fingerprint,"Referencia de requisición ya utilizada.",409);
        return prior;
      }
      const project=b.projectId?await getProject(db,b.projectId,true):null;
      assert(!project || !["archivado","liberado"].includes(project.data.status),"Unidad cerrada.",409);
      if(b.taskId){
        const task=await db.query("SELECT id FROM auteco_records WHERE id=$1 AND project_id=$2 AND kind='task' AND retired_at IS NULL AND data->>'status'<>'cancelado' FOR SHARE",[b.taskId,project?.id||null]);
        assert(task.rowCount,"La actividad debe pertenecer a la unidad.");
      }
      const ids=[];
      for(const raw of b.lines){
        if(!raw.newItem){ids.push(required(raw.item,80));continue;}
        const {category}=raw.newItem,name=required(raw.newItem.name,120),unit=required(raw.newItem.unit,25);
        assert(["Insumo","Herramienta","Refacción"].includes(category),"Selecciona el tipo de artículo.");
        const created=await db.query("INSERT INTO auteco_stock_items(id,name,unit,category) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING id",[randomUUID(),name,unit,category]);
        const existing=created.rows[0] || (await db.query("SELECT id FROM auteco_stock_items WHERE lower(name)=lower($1) AND category=$2 AND lower(unit)=lower($3)",[name,category,unit])).rows[0];
        assert(existing,"Actualiza el catálogo y vuelve a intentar.",409);ids.push(existing.id);
      }
      assert(new Set(ids).size===ids.length,"Agrupa cada artículo en una sola partida.");
      const rows=(await db.query("SELECT * FROM auteco_stock_items WHERE id=ANY($1::text[]) ORDER BY id FOR UPDATE",[ids])).rows;
      const lines=[];
      for(const [index,raw] of b.lines.entries()){
        const item=rows.find(i=>i.id===ids[index]), requested=whole(raw.quantity,true);
        assert(item,"Artículo fuera del catálogo.");
        assert(item.category!=="Herramienta"||Number.isInteger(requested),"Solicita herramientas por pieza.");
        const reserved=replenishment?0:Math.min(requested,qty(item.balance-item.reserved));
        await db.query("UPDATE auteco_stock_items SET reserved=reserved+$2 WHERE id=$1",[item.id,reserved]);
        lines.push({id:randomUUID(),item:item.id,name:item.name,unit:item.unit,category:item.category,requested,reserved,shortage:qty(requested-reserved),stage:reserved===requested?"existencia":"pendiente",received:0,issued:0,returned:0,history:[]});
        if(raw.offer && requested>reserved){
          const o=raw.offer,pack=whole(o.pack,true),packs=whole(o.packs,true),price=whole(o.price);
          const discount=whole(o.discount),freight=whole(o.freight),tax=whole(o.tax),subtotal=money(price*packs),ordered=qty(packs*pack);
          assert(ordered>0 && ordered<=100000000 && subtotal<=1000000000 && tax<=100 && discount<=subtotal && (item.category!=="Herramienta"||Number.isInteger(ordered)),"Revisa los importes y la cantidad cotizada.");
          const base=money(subtotal-discount+freight),iva=money(base*tax/100);
          lines.at(-1).options=[{supplier:required(o.supplier,160),pack,packs,price,discount,freight,tax,subtotal,iva,ordered,total:money(base+iva),actor:req.user.nombre,at:new Date().toISOString(),note:text(o.note||"",500)}];
        }
      }
      if(file)await db.query("INSERT INTO auteco_quote_files(request_id,name,mime,bytes) VALUES($1,$2,$3,$4)",[id,file.name,file.mime,file.bytes]);
      const photo=await qr.photo(db,assert,b.photo,"request",id,req.user.nombre);
      const data={photo,attachment:file?{name:file.name,mime:file.mime}:null,fingerprint,replenishment,area,needed,taskId:b.taskId||null,unit:project?.data.unit||"Planta general",lines};
      return (await db.query("UPDATE auteco_requisitions SET project_id=$2,data=$3 WHERE id=$1 RETURNING *",[id,project?.id||null,JSON.stringify(data)])).rows[0];
    });
    res.status(201).json(result);
  }));
  router.post("/procurement/:id/remove",wrap(async(req,res)=>{
    assert(req.user.role==="admin","Solo Admin puede eliminar requisiciones.",403);
    res.json(await transaction(async db=>{
      const row=(await db.query("SELECT * FROM auteco_requisitions WHERE id=$1 AND retired_at IS NULL FOR UPDATE",[req.params.id])).rows[0];
      assert(row,"Requisición inexistente.",404);
      assert(row.version===req.body.version,"La requisición cambió. Actualiza antes de eliminarla.",409);
      assert(!row.data.lines.some(l=>l.category==="Herramienta" && l.issued>(l.returned||0)),
        "Registra primero la devolución de las herramientas prestadas.",409);
      const reservations=row.data.lines.filter(l=>l.reserved>0).sort((a,b)=>a.item.localeCompare(b.item));
      for(const line of reservations){
        const updated=await db.query("UPDATE auteco_stock_items SET reserved=reserved-$2 WHERE id=$1 AND reserved>=$2 RETURNING id",[line.item,line.reserved]);
        assert(updated.rowCount,"La reserva cambió. Revisa el inventario antes de continuar.",409);
      }
      await db.query("UPDATE auteco_requisitions SET retired_at=now(),retired_by=$2,version=version+1 WHERE id=$1",[row.id,req.user.id]);
      return {id:row.id};
    }));
  }));
  router.post("/procurement/:id/action",wrap(async(req,res)=>{
    const b=req.body,action=b.action;
    const physical=["receive","issue","return"].includes(action);
    assert(physical?store(req):["amend","withdraw"].includes(action)?(req.user.role==="admin"||req.floorSupervisor):action==="resubmit"?requester(req):buyer(req),"Tu rol no puede realizar esta operación.",403);
    res.json(await transaction(async db=>{
      const row=(await db.query("SELECT * FROM auteco_requisitions WHERE id=$1 AND retired_at IS NULL FOR UPDATE",[req.params.id])).rows[0];
      assert(row,"Requisición inexistente.",404);
      assert(row.version===b.version,"La requisición cambió. Actualiza antes de continuar.",409);
      const l=row.data.lines.find(line=>line.id===b.line);
      assert(l,"Partida inexistente.",404);
      const actor=req.user.nombre,at=new Date().toISOString();
      let note="";
      if(action==="amend" || action==="withdraw"){
        assert(!l.issued && !l.received && !l.orderRef && l.stage!=="retirada","Solo puedes corregir una partida antes del pedido o surtido.",409);
        const item=(await db.query("SELECT balance,reserved FROM auteco_stock_items WHERE id=$1 FOR UPDATE",[l.item])).rows[0];
        const requested=action==="amend"?whole(b.quantity,true):0;
        assert(l.category!=="Herramienta" || Number.isInteger(requested),"Las herramientas se cuentan por pieza.");
        note=required(b.note,500)+" · "+l.requested+" → "+requested+" "+l.unit;
        const reserved=row.data.replenishment?0:Math.min(requested,qty(item.balance-item.reserved+l.reserved));
        await db.query("UPDATE auteco_stock_items SET reserved=reserved+$2 WHERE id=$1",[l.item,qty(reserved-l.reserved)]);
        l.requested=requested;l.reserved=reserved;l.shortage=qty(requested-reserved);
        l.stage=action==="withdraw"?"retirada":l.shortage?"pendiente":"existencia";
        delete l.quote;l.options=[];
      }else if(action==="authorize" || action==="offer"){
        assert(["pendiente","autorizada"].includes(l.stage),"La partida ya fue procesada.",409);
        const packs=whole(b.packs,true),pack=whole(b.pack,true),price=whole(b.price);
        const ordered=qty(pack*packs),discount=whole(b.discount),freight=whole(b.freight),tax=whole(b.tax);
        const subtotal=money(price*packs);
        assert(ordered>0 && ordered<=100000000 && subtotal<=1000000000 && discount<=subtotal && tax<=100 && (l.category!=="Herramienta"||Number.isInteger(ordered)),"Revisa cantidades, descuento e IVA.");
        note=ordered!==l.shortage?required(b.note,500):text(b.note||"",500);
        const base=money(subtotal-discount+freight),iva=money(base*tax/100);
        const quote={supplier:required(b.supplier,160),pack,packs,price,discount,freight,tax,subtotal,iva,total:money(base+iva),ordered,actor,at,note};
        if(action==="offer"){
          assert(l.stage==="pendiente","La partida ya fue autorizada.",409);
          l.options=l.options||[];
          assert(l.options.length<30,"Se alcanzó el límite de cotizaciones.");
          l.options.push(quote);
        }else{l.quote=quote;l.stage="autorizada";}
      }else if(action==="reject" || action==="clarify"){
        assert(["pendiente","autorizada"].includes(l.stage),"La partida ya fue procesada.",409);
        note=required(b.note,500);l.stage=action==="reject"?"rechazada":"aclaración";delete l.quote;
      }else if(action==="resubmit"){
        assert(l.stage==="aclaración","La partida no requiere aclaración.",409);note=required(b.note,500);l.stage="pendiente";
      }else if(action==="order"){
        assert(l.stage==="autorizada","Compras debe autorizar primero.",409);
        l.orderRef=required(b.orderRef,120);l.promised=date(b.promised);assert(l.promised,"Indica la fecha prometida.");l.stage="pedida";
      }else if(physical){
        if(["issue","return"].includes(action))required(b.holder,160);
        await qr.track(db,assert,b,l,row);
        const n=decimal(b.quantity,3,action!=="receive");
        assert(l.category!=="Herramienta"||Number.isInteger(n),"Las herramientas se cuentan por pieza.");
        let delta=0,reserve=0;
        if(action==="receive"){
          assert(["pedida","parcial"].includes(l.stage),"Falta un pedido abierto.",409);
          const damaged=decimal(b.damaged||0,3);
          assert((l.category!=="Herramienta"||Number.isInteger(damaged)) && n+damaged>0 && qty(n+damaged)<=qty(l.quote.ordered-l.received),"La recepción supera el pendiente.");
          note=required(b.ref,160)+" · Aceptado "+n+" · Dañado "+damaged;
          l.received=qty(l.received+n);l.stage=l.received===l.quote.ordered?"recibida":"parcial";
          delta=n;reserve=row.data.replenishment?0:Math.min(n,Math.max(0,qty(l.requested-l.issued-l.reserved)));
        }else if(action==="issue"){
          assert(n<=l.reserved,"Cantidad superior a la reservada.",409);
          const holder=required(b.holder,160);note=holder+(l.category==="Herramienta"?" · "+required(b.condition,160):"");
          l.holders=l.holders||{};const key="persona/"+holder;
          l.holders[key]=qty((l.holders[key]||0)+n);
          delta=-n;reserve=-n;l.issued=qty(l.issued+n);
        }else{
          const holder=required(b.holder,160),key="persona/"+holder;
          assert(n<=(l.holders?.[key]||0),"La devolución supera lo entregado a esa persona.");
          l.holders[key]=qty(l.holders[key]-n);note=holder+" · "+required(b.condition,160);
          delta=n;l.returned=qty(l.returned+n);
        }
        l.reserved=qty(l.reserved+reserve);
        const changed=await db.query("UPDATE auteco_stock_items SET balance=balance+$2,reserved=reserved+$3 WHERE id=$1 AND balance+$2>=reserved+$3 AND reserved+$3>=0 RETURNING id",[l.item,delta,reserve]);
        assert(changed.rowCount,"Revisa existencia y reserva.",409);
        if(delta)await db.query("INSERT INTO auteco_stock_moves(id,item,delta,note,actor,area,route_id,project_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8)",[randomUUID(),l.item,delta,"RQ-"+row.folio+" · "+note,actor,row.data.area,action!=="receive"&&l.category!=="Herramienta"?row.data.taskId:null,row.project_id]);
      }else assert(false,"Acción desconocida.");
      const photo=await qr.photo(db,assert,b.photo,"request",row.id,actor);
      if(b.tag && l.category==="Herramienta" && ["issue","return"].includes(action)){
        const event={action:action==="issue"?"Préstamo":"Devolución",holder:b.holder.trim(),condition:text(b.condition||"",160),request:row.folio,photo,actor,at};
        await db.query("UPDATE auteco_tool_tags SET history=history || $2::jsonb WHERE id=$1",[b.tag,JSON.stringify([event])]);
      }
      l.history.push({photo,tag:b.tag||undefined,action,actor,actorId:req.user.id,at,note,quantity:physical?Number(b.quantity):undefined,quote:["authorize","offer"].includes(action)?l.quote:undefined});
      return (await db.query("UPDATE auteco_requisitions SET data=$2,version=version+1 WHERE id=$1 RETURNING *",[row.id,JSON.stringify(row.data)])).rows[0];
    }));
  }));
}
module.exports={schema:schema+qr.schema,register};
