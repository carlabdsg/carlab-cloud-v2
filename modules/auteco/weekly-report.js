const keys=["summary","done","issues","changes","materials","next","decisions","review"];
const schema=`CREATE TABLE IF NOT EXISTS auteco_weekly_reports(
 project_id TEXT REFERENCES auteco_projects(id), week DATE NOT NULL, version INTEGER NOT NULL,
 content JSONB NOT NULL, author TEXT NOT NULL, updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 PRIMARY KEY(project_id,week));`;
const offset=(day,n)=>new Date(Date.parse(day)+86400000*n).toISOString().slice(0,10);
function register(router,{pool,getProject,wrap,assert}){
  const path="/projects/:id/weekly/:week";
  async function context(req){
    assert(req.user.role==="admin","El informe semanal está reservado a Admin.",403);
    const {week,id}=req.params;
    assert(/^\d{4}-\d\d-\d\d$/.test(week)&&Number.isFinite(Date.parse(week))&&offset(week,0)===week&&new Date(week).getUTCDay()===1,"Selecciona la semana del informe.");
    const p=await getProject(pool,id);
    return {week,end:offset(week,6),unit:p.data.unit,title:p.data.title};
  }
  router.get(path,wrap(async(req,res)=>{
    const meta=await context(req),{week}=meta,id=req.params.id;
    const saved=(await pool.query("SELECT version,content,author,updated_at FROM auteco_weekly_reports WHERE project_id=$1 AND week=$2",[id,week])).rows[0];
    if(saved)return res.json({...meta,...saved});
    const end=offset(week,7),following=offset(week,14);
    const {rows:logs}=await pool.query("SELECT folio,data FROM auteco_records WHERE project_id=$1 AND kind='log' AND retired_at IS NULL AND data->>'date'>=$2 AND data->>'date'<$3 ORDER BY data->>'date',folio",[id,week,end]);
    const {rows:events}=await pool.query(`SELECT a.action,a.record_id,a.before_data->>'status' AS previous_status,a.after_data AS d,r.kind,r.folio FROM auteco_audit a
      JOIN auteco_records r ON r.id=a.record_id WHERE a.project_id=$1 AND (a.created_at AT TIME ZONE 'America/Mazatlan')::date >= $2::date
      AND (a.created_at AT TIME ZONE 'America/Mazatlan')::date < $3::date AND r.kind IN ('task','change','inspection') ORDER BY a.id`,[id,week,end]);
    const {rows:tasks}=await pool.query(`SELECT folio,data FROM auteco_records WHERE project_id=$1 AND kind='task' AND retired_at IS NULL
      AND data->>'status' NOT IN ('cancelado','liberado') AND ((COALESCE(NULLIF(data->>'start',''),data->>'end')<$3 AND
      COALESCE(NULLIF(data->>'end',''),data->>'start')>=$2) OR $2=ANY(string_to_array(data->>'weekCommitments',','))) ORDER BY data->>'start',folio`,[id,end,following]);
    const {rows:requests}=await pool.query("SELECT folio,data FROM auteco_requisitions WHERE project_id=$1 AND retired_at IS NULL ORDER BY folio",[id]);
    const out=Object.fromEntries(keys.map(k=>[k,[]]));
    for(const {folio,data:d} of logs)for(const [k,v] of [["done",d.done],["issues",d.problems],["next",d.next]])if(v)out[k].push("Bitácora "+folio+" · "+v);
    for(const {action,d,kind,folio,previous_status} of events){
      if(!d)continue;
      if(kind==="task" && previous_status!==d.status && ["en_proceso","inspeccion"].includes(d.status))out.done.push("HR-"+folio+" · "+d.title+" · "+(d.status==="inspeccion"?"Enviada a inspección":"Trabajo iniciado"));
      if(action==="calidad_autorizada")out.done.push("HR-"+folio+" · "+d.title+" · Liberada por Calidad");
      if(action==="actividad_reprogramada"||action==="calidad_devuelta"||d.status==="bloqueado")out.issues.push("HR-"+folio+" · "+d.title+" · "+(d.notes||d.rescheduleReason||d.blockReason||"Devuelta a producción"));
      if(kind==="change")out.changes.push(["ECO-"+folio,d.title,d.system,d.solution||d.problem,d.status].filter(Boolean).join(" · "));
      if(kind==="inspection"&&d.result==="rechazado")out.issues.push(["QC-"+folio,d.title,d.notes].filter(Boolean).join(" · "));
    }
    for(const {folio,data:d} of tasks)out.next.push([d.start||d.end,"HR-"+folio,d.station,d.title,d.owner].filter(Boolean).join(" · "));
    const {rows:legacy}=await pool.query("SELECT folio,data FROM auteco_records WHERE project_id=$1 AND kind='material' AND retired_at IS NULL AND data->>'status' NOT IN ('cancelado','entregado') ORDER BY folio",[id]);
    for(const {folio,data:d} of legacy){
      const missing=Number(d.quantity)-Math.max(Number(d.received||0),Number(d.delivered||0));
      if(missing>0)out.materials.push(["MAT-"+folio,d.title,Number(missing.toFixed(3))+" "+d.unit,d.needed].filter(Boolean).join(" · "));
    }
    for(const {folio,data:d} of requests)for(const l of d.lines){
      if(["retirada","rechazada"].includes(l.stage))continue;
      const missing=d.replenishment?Number(l.requested)-Number(l.received||0):Number(l.requested)-Number(l.reserved||0)-Number(l.issued||0);
      if(missing>0)out.materials.push(["RQ-"+folio,l.name,Number(missing.toFixed(3))+" "+l.unit,d.area,d.needed].filter(Boolean).join(" · "));
    }
    res.json({...meta,version:0,author:req.user.nombre,content:Object.fromEntries(keys.map(k=>[k,[...new Set(out[k])].join("\n")]))});
  }));
  router.post(path,wrap(async(req,res)=>{
    const meta=await context(req),{content,version}=req.body;
    assert(Number.isInteger(version)&&version>=0&&keys.every(k=>typeof content?.[k]==="string"&&content[k].length<=60000),"Revisa las secciones del informe (máximo 60 000 caracteres por sección).");
    const values=[req.params.id,meta.week,JSON.stringify(Object.fromEntries(keys.map(k=>[k,content[k].trim()]))),req.user.nombre];
    const sql=version===0?"INSERT INTO auteco_weekly_reports(project_id,week,content,author,version) VALUES($1,$2,$3,$4,1) ON CONFLICT DO NOTHING":
      "UPDATE auteco_weekly_reports SET content=$3,author=$4,updated_at=now(),version=version+1 WHERE project_id=$1 AND week=$2 AND version=$5";
    if(version)values.push(version);
    const result=await pool.query(sql+" RETURNING version,content,author,updated_at",values);
    assert(result.rowCount,"Otro administrador guardó cambios. Vuelve a abrir el informe para consultarlos.",409);
    res.json({...meta,...result.rows[0]});
  }));
}
module.exports={register,schema};
