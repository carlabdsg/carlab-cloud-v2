// A production shift uses the plant's civil date, including ongoing work.
async function shift(pool){
  const day=new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Mazatlan",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
  const {rows}=await pool.query(`
    SELECT r.id,r.project_id,r.folio,r.data->>'title' AS title,r.data->>'status' AS status,
      p.data->>'unit' AS unit,COALESCE(NULLIF(r.data->>'station',''),s.name,'Sin estación') AS station,
      COALESCE(u.nombre,person.data->>'title',NULLIF(r.data->>'owner',''),'Sin asignar') AS technician,
      r.data->>'instructions' AS instructions,r.data->>'blockReason' AS reason,r.data->>'processOrder' AS step
    FROM auteco_records r JOIN auteco_projects p ON p.id=r.project_id
    LEFT JOIN users u ON u.id=r.data->>'technicianId'
    LEFT JOIN auteco_records person ON person.id=r.data->>'personId' AND person.project_id=p.id AND person.kind='person'
    LEFT JOIN LATERAL (SELECT stage->>'name' AS name FROM jsonb_array_elements(p.data->'stages') stage WHERE stage->>'id'=r.data->>'stage' LIMIT 1) s ON true
    WHERE p.company='auteco' AND p.data->>'status' NOT IN ('liberado','archivado') AND r.kind='task'
      AND r.retired_at IS NULL AND r.data->>'status'<>'cancelado'
      AND (r.data->>'status'='en_proceso' OR
        (COALESCE(NULLIF(r.data->>'start',''),NULLIF(r.data->>'end','')) <= $1 AND
         COALESCE(NULLIF(r.data->>'end',''),NULLIF(r.data->>'start','')) >= $1))
    ORDER BY station,unit,NULLIF(r.data->>'processOrder','')::numeric NULLS LAST,r.folio`,[day]);
  return {day,rows};
}
module.exports={shift};
