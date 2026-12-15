"use strict";
(()=>{
 const $=s=>document.querySelector(s), esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 let en=false,data=null,page=0,station="",ticket=0,assetURL="",photoURL="",photoTicket=0;
 const t=(es,eng)=>en?eng:es;
 const names=()=>[t("Panorama","Overview"),t("Trabajo en planta","Plant floor"),t("Calidad","Quality"),t("Simulador 3D","3D simulator"),t("Materiales","Materials"),t("Cambios de ingeniería","Engineering changes"),t("Planificación semanal","Weekly planning"),t("Órdenes de compra","Purchase orders"),t("Hojas de ruta","Route sheets")];
 const glossary={"Ingeniería y diseño":"Engineering and design","Preparación de chasis":"Chassis preparation","Fabricación estructural":"Structural fabrication","Tratamiento y pintura estructural":"Structural treatment and painting","Laminado exterior":"Exterior paneling","Instalación de puertas":"Door installation","Instalación eléctrica":"Electrical installation","Instalación neumática":"Pneumatic installation","Aire acondicionado":"Air conditioning","Fabricación de interiores":"Interior fabrication","Instalación de cristales":"Glazing","Pintura exterior":"Exterior painting","Equipamiento y acabados":"Equipment and finishes","Pruebas y control de calidad":"Testing and quality control","Liberación final":"Final release",pendiente:"Pending",programado:"Scheduled",en_proceso:"In progress",bloqueado:"Blocked",inspeccion:"Under inspection",liberado:"Released",cancelado:"Cancelled",aprobado:"Approved",rechazado:"Rejected",implementado:"Implemented",propuesto:"Proposed",en_desarrollo:"In development",en_pruebas:"In testing",autorizada:"Authorized",pedida:"Ordered",parcial:"Partially received",recibida:"Received",existencia:"Reserved from stock",aclaración:"Clarification requested",rechazada:"Rejected"};
 const tr=v=>(en&&glossary[v])||String(v||"—").replaceAll("_"," ");
 const date=v=>v?new Intl.DateTimeFormat(en?"en-US":"es-MX",{dateStyle:"medium",timeZone:"America/Mazatlan"}).format(new Date(v.length===10?v+"T12:00:00Z":v)):"—";
 const attr=(id,label,cls="")=>'<button class="'+cls+'" data-page="'+id+'">'+esc(label)+'</button>';
 const text=v=>'<p>'+esc(v)+'</p>';
 const details=(title,body)=>'<details><summary>'+esc(title)+'</summary>'+body+'</details>';
 async function api(path,binary=false){
  const r=await fetch("/api/auteco/"+path,{headers:{Authorization:"Bearer "+localStorage.getItem("carlabToken")}});
  if(r.status===401){location.replace("/?access=account");throw Error(t("Sesión vencida","Session expired"));}
  if(!r.ok)throw Error(t("Consulta no disponible","Unable to load data"));
  return binary?r.blob():r.json();
 }
 function place(task){return task?.station||data.stages.find(s=>s.id===task?.stage)?.name||"";}
 function selection(){
  const all=data.records.filter(r=>r.kind==="task"&&r.status!=="cancelado");
  const tasks=all.filter(r=>!station||place(r)===station),ids=new Set(tasks.map(r=>r.id));
  const day=new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Mazatlan"}).format(new Date());
  const today=tasks.filter(r=>r.status==="en_proceso"||((r.start||r.end)<=day&&(r.end||r.start)>=day));
  const open=tasks.filter(r=>r.status!=="liberado");
  const next=open.filter(r=>r.end).sort((a,b)=>a.end.localeCompare(b.end))[0];
  const active=[...new Set(open.filter(r=>r.status==="en_proceso").map(r=>data.stages.find(s=>s.id===r.stage)?.name||place(r)).filter(Boolean))];
  const checks=data.records.filter(r=>r.kind==="inspection"&&(!station||ids.has(r.taskId)));
  const quality=tasks.filter(r=>["inspeccion","liberado"].includes(r.status)||checks.some(c=>c.taskId===r.id));
  const changes=data.records.filter(r=>r.kind==="change"&&(!station||ids.has(r.taskId)));
  const orders=data.requests.filter(r=>!station||ids.has(r.taskId)||r.area===station);
  return {all,tasks,today,next,active,checks,quality,changes,orders,blocked:open.filter(r=>r.status==="bloqueado"),done:tasks.length-open.length};
 }
 const evidence=r=>(Array.isArray(r.evidence)?r.evidence:[]).slice().reverse().map((id,i)=>'<button data-photo="'+esc(id)+'">'+t("Ver evidencia","View evidence")+' '+(i+1)+'</button>').join(" ");
 function taskCard(r){return details("HR-"+r.folio+" · "+r.title,text(tr(place(r))+" · "+tr(r.status))+text(r.instructions)+text(r.blockReason)+evidence(r));}
 function info(){return t("Sin registros para esta selección.","No records for this selection.");}
 let weekOffset=0;
 function weekPlan(tasks){
  const day=new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Mazatlan"}).format(new Date());
  const monday=new Date(day+"T12:00:00Z");
  monday.setUTCDate(monday.getUTCDate()-(monday.getUTCDay()+6)%7+7*weekOffset);
  const start=monday.toISOString().slice(0,10);
  monday.setUTCDate(monday.getUTCDate()+6);
  const end=monday.toISOString().slice(0,10);
  const rows=tasks.filter(r=>(r.weekCommitments||"").split(",").includes(start)||
    ((r.start||r.end)<=end&&(r.end||r.start)>=start))
    .sort((a,b)=>String(a.start||a.end||"").localeCompare(String(b.start||b.end||""))||Number(a.processOrder||0)-Number(b.processOrder||0));
  return {start,end,rows};
 }
 function routeRow(r){
  return details("HR-"+r.folio+" · "+r.title+" · "+tr(r.status),text(tr(place(r))+" · "+tr(r.status))+
    text(date(r.start)+" — "+date(r.end))+(r.technician?text(t("Responsable","Assigned to")+" · "+r.technician):"")+
    (r.processOrder?text(t("Paso","Step")+" "+r.processOrder):"")+text(r.instructions)+evidence(r));
 }
 function purchaseRow(o){
  const ref=(o.legacy?"MAT-":"RQ-")+o.folio;
  const fulfilled=!o.replenishment&&o.lines.length&&o.lines.every(l=>Number(l.issued)>=Number(l.requested));
  const stages=[...new Set(o.lines.map(l=>l.stage).filter(Boolean))];
  const label=fulfilled?t("Surtida a planta","Issued to plant"):stages.map(tr).join(" / ");
  return details(ref+" · "+(o.area||data.unit)+(label?" · "+label:""),text(t("Fecha requerida","Required by")+" · "+date(o.needed))+
    o.lines.map(l=>'<article class="oc-line"><strong>'+esc(l.name)+'</strong>'+text(tr(l.stage)+(l.orderRef?" · "+l.orderRef:""))+
      text(t("Solicitado","Requested")+" "+l.requested+" · "+t("Pedido","Ordered")+" "+(l.orderRef||["pedida","parcial","recibida"].includes(l.stage)?l.ordered??"—":"—")+" · "+t("Recibido","Received")+" "+(l.received||0)+" · "+t("Surtido","Issued")+" "+(l.issued||0)+" "+(l.unit||""))+
      (l.promised?text(t("Entrega prometida","Promised delivery")+" · "+date(l.promised)):"")+'</article>').join(""));
 }
 function draw(){
  if(!data)return;
  URL.revokeObjectURL(assetURL);assetURL="";
  const s=selection(),n=names(),none=text(info());
  const tiles=[s.done+" / "+s.tasks.length,s.today.length,s.quality.length+s.checks.filter(c=>!c.taskId).length,data.model?"3D":"—",s.orders.length,s.changes.length];
  const plan=weekPlan(s.tasks);
  const purchases=[...s.orders,...(data.previousOrders||[]).filter(o=>!station||o.area===station||s.tasks.some(r=>r.id===o.taskId))];
  const stages=s.active.map(tr).join(", ")||t("Sin actividad en proceso","No activity in progress");
  const target=s.next?s.next.title+" · "+date(s.next.end):t("Sin fecha registrada","No date recorded");
  const shortage=s.orders.filter(o=>!o.replenishment&&o.lines.some(l=>l.requested>Number(l.issued||0)+Number(l.reserved||0))).length;
  let content="";
  if(page===0)content='<div class="grid">'+tiles.map((v,i)=>'<button class="tile" '+(i?'data-page="'+i+'"':'id="sequenceLink"')+'><span>'+(i?n[i]:t("Actividades liberadas","Released activities"))+'</span><strong>'+esc(v)+'</strong></button>').join("")+'</div><section><h2>'+t("Avance por actividad","Activity progress")+'</h2>'+text(s.done+" / "+s.tasks.length+" "+t("actividades liberadas","activities released"))+'<progress value="'+s.done+'" max="'+(s.tasks.length||1)+'"></progress><h3>'+t("Requiere atención","Needs attention")+'</h3>'+(s.blocked.map(taskCard).join("")||text(t("Sin actividades bloqueadas.","No blocked activities.")))+(shortage?attr(4,shortage+" · "+t("Requisiciones con faltantes","Requisitions with shortages")):"")+'<details id="sequence"><summary>'+t("Secuencia de fabricación","Manufacturing sequence")+'</summary>'+data.stages.map(stage=>text(tr(stage.name))+s.tasks.filter(r=>r.stage===stage.id).map(taskCard).join("")).join("")+s.tasks.filter(r=>!data.stages.some(stage=>stage.id===r.stage)).map(taskCard).join("")+'</details></section>';
  if(page===1)content=s.today.map(taskCard).join("")||none;
  if(page===2)content=(s.checks.filter(c=>!c.taskId).map(c=>details(c.title,text(tr(c.result))+evidence(c))).join("")+s.quality.map(r=>{
   const d=data.decisions.find(x=>x.record_id===r.id);
   return details("HR-"+r.folio+" · "+r.title,text(tr(r.status))+text(r.instructions)+evidence(r)+(d?text((d.action==="calidad_autorizada"?t("Liberó","Released by"):t("Regresó a planta","Returned by"))+" · "+d.actor_name+" · "+date(d.created_at)):"")+s.checks.filter(c=>c.taskId===r.id).map(c=>text(c.title+" · "+tr(c.result))+evidence(c)).join(""));
  }).join(""))||none;
  if(page===3)content=data.model?'<iframe id="model" title="'+n[3]+'" sandbox="allow-scripts" allow="fullscreen"></iframe>':text(t("Esta unidad aún no tiene un modelo publicado.","This unit has no published model yet."));
  if(page===4)content=s.orders.map(o=>details("RQ-"+o.folio+" · "+o.area,text(s.all.find(r=>r.id===o.taskId)?.title||"")+o.lines.map(l=>text(l.name+" · "+tr(l.stage))+text(t("Solicitado / recibido / surtido","Requested / received / issued")+" · "+[l.requested,l.received,l.issued].join(" / ")+" "+l.unit)+text((o.replenishment?t("Reposición para almacén","Warehouse replenishment"):l.issued>=l.requested?t("Surtida a planta","Issued to plant"):t("Pendiente de surtir","Remaining to issue")+" · "+Math.max(0,l.requested-l.issued)+" "+l.unit))).join(""))).join("")||none;
  if(page===5)content=s.changes.map(c=>details(c.title,text(tr(c.status)+" · "+(c.system||""))+text(c.problem)+text(c.solution)+evidence(c))).join("")||none;
  if(page===6){
    const controls='<div class="actions"><button data-week="-1">‹ '+t("Anterior","Previous")+'</button><b>'+esc(date(plan.start)+" — "+date(plan.end))+'</b><button data-week="1">'+t("Siguiente semana","Next week")+' ›</button><button data-week="0">'+t("Esta semana","This week")+'</button></div>';
    const stations=[...new Set(plan.rows.map(place))];
    content=controls+(stations.map(v=>'<section><h3>'+esc(tr(v))+'</h3>'+plan.rows.filter(r=>place(r)===v).map(routeRow).join("")+'</section>').join("")||text(t("Sin actividades programadas o comprometidas para esta semana.","No scheduled or committed work this week.")));
  }
  if(page===7){
    const ordered=purchases.filter(o=>o.legacy||o.lines.some(l=>l.orderRef||["autorizada","pedida","parcial","recibida"].includes(l.stage)));
    const other=purchases.filter(o=>!ordered.includes(o));
    content='<h3>'+t("Órdenes autorizadas y pedidos","Authorized orders and purchases")+' · '+ordered.length+'</h3>'+(ordered.map(purchaseRow).join("")||none)+
      '<h3>'+t("Otras requisiciones","Other requisitions")+' · '+other.length+'</h3>'+(other.map(purchaseRow).join("")||none);
  }
  if(page===8)content=s.tasks.map(routeRow).join("")||none;
  if(page===0){
    const preview=(title,list,render,id)=>'<section class="preview"><h2>'+title+'</h2>'+list.slice(0,3).map(render).join("")+(!list.length?text(info()):"")+attr(id,t("Ver todo","View all"))+'</section>';
    content='<div class="previews">'+preview(n[6],plan.rows,routeRow,6)+preview(n[7],purchases,purchaseRow,7)+'</div>'+content;
  }
  const menu='<nav class="desk-menu" aria-label="'+t("Operación","Operations")+'">'+[0,1,6,8,7,4,2,5,3].map(i=>'<button data-page="'+i+'" aria-current="'+(page===i?"page":"false")+'">'+n[i]+'</button>').join("")+'</nav>';
  const stations=[...new Set(s.all.map(place).filter(Boolean))].sort();
  $("#dashboard").innerHTML=menu+'<div class="desk-content"><div class="hero"><small>'+t("DIRECCIÓN CORPORATIVA","CORPORATE LEADERSHIP")+'</small><h1>'+t("Panorama de planta","Plant overview")+'</h1>'+text(data.unit+" · "+data.title)+text(t("En proceso","In progress")+" · "+stages)+text(t("Próximo objetivo programado","Next scheduled target")+" · "+target)+'<small>'+t("Consultado","Updated")+" · "+new Date(data.updated).toLocaleString(en?"en-US":"es-MX",{timeZone:"America/Mazatlan"})+'</small></div><div class="actions"><label>'+t("Estación","Station")+' <select id="station"><option value="">'+t("Todas","All")+'</option>'+stations.map(v=>'<option value="'+esc(v)+'" '+(station===v?"selected":"")+'>'+esc(tr(v))+'</option>').join("")+'</select></label><button id="pdf">'+t("Resumen ejecutivo PDF","Executive brief PDF")+'</button></div><section><div class="heading"><h2>'+n[page]+'</h2><nav>'+(page?attr(0,t("Panorama","Overview")):"")+(page<3?attr(page+1,page===0?t("Recorrer esta unidad","Tour this unit"):t("Siguiente","Next"),"primary"):"")+'</nav></div>'+content+'</section></div>';
  if(page===3&&data.model)loadModel($("#model"),data.model);
 }
 async function loadModel(frame,id){try{const blob=await api("files/"+encodeURIComponent(id),true);if(!frame.isConnected)return;assetURL=URL.createObjectURL(new Blob([blob],{type:"text/html"}));frame.src=assetURL;}catch(e){if(frame.isConnected)frame.replaceWith(e.message);}}
 function brief(){const s=selection(),doc=new window.jspdf.jsPDF();let y=25;
  doc.setFontSize(21);doc.text("AUTECO | "+t("Panorama de planta","Plant overview"),14,y);y+=14;
  function row(label,value){doc.setFontSize(10);doc.text(label,14,y);y+=6;doc.setFontSize(13);const lines=doc.splitTextToSize(String(value),177);doc.text(lines.slice(0,3),14,y);y+=8+5*Math.min(3,lines.length);}
  row(t("Unidad / estación","Unit / station"),data.unit+" · "+data.title+" / "+(station?tr(station):t("Todas","All")));row(t("Etapas en proceso","Stages in progress"),s.active.map(tr).join(", ")||"—");
  row(t("Actividades liberadas","Released activities"),s.done+" / "+s.tasks.length);row(t("Próximo objetivo","Next target"),s.next?s.next.title+" · "+date(s.next.end):"—");
  row(t("Trabajo de hoy / en inspección","Today's work / under inspection"),s.today.length+" / "+s.tasks.filter(r=>r.status==="inspeccion").length);
  row(t("Bloqueos activos","Active blockers"),s.blocked.length+" · "+s.blocked.slice(0,2).map(r=>r.title).join(", "));
  row(t("Requisiciones / cambios de ingeniería","Requisitions / engineering changes"),s.orders.length+" / "+s.changes.length);
  doc.setFontSize(9);doc.text(date(data.updated)+"   |   CARLAB CLOUD",14,286);doc.save("AUTECO-"+data.unit+".pdf");
 }
 async function load(){
  const id=$("#unit").value,seq=++ticket;data=null;$("#dashboard").textContent=t("Cargando panorama…","Loading overview…");
  if(!id){$("#dashboard").textContent=t("Sin unidades registradas.","No registered units.");return;}
  try{const d=await api("corporate/"+encodeURIComponent(id));if(seq!==ticket)return;data=d;draw();}catch(e){if(seq===ticket)$("#dashboard").textContent=e.message;}
 }
 $("#dashboard").onclick=async e=>{const b=e.target.closest("button");if(!b)return;
  if(b.dataset.page!==undefined){page=Number(b.dataset.page);draw();}
  if(b.dataset.week!==undefined){const delta=Number(b.dataset.week);weekOffset=delta?weekOffset+delta:0;draw();}
  if(b.id==="sequenceLink"){$("#sequence").open=true;$("#sequence").scrollIntoView();}
  if(b.id==="pdf")brief();
  if(b.dataset.photo){const token=++photoTicket;try{const blob=await api("files/"+encodeURIComponent(b.dataset.photo),true);if(!b.isConnected||token!==photoTicket)return;URL.revokeObjectURL(photoURL);photoURL=URL.createObjectURL(blob);$("#photo img").src=photoURL;$("#photo").showModal();}catch(err){if(b.isConnected)b.textContent=err.message;}}
 };
 $("#dashboard").onchange=e=>{if(e.target.id==="station"){station=e.target.value;draw();}};
 $("#unit").onchange=()=>{station="";page=0;load();};$("#refresh").onclick=load;
 $("#lang").onclick=()=>{en=!en;document.documentElement.lang=en?"en":"es";$("#lang").textContent=en?"Español":"English";$("#full").textContent=t("Pantalla completa","Full screen");$("#refresh").textContent=t("Actualizar","Refresh");$("#exit").textContent=t("Salir","Sign out");draw();};
 $("#full").onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen();}catch{$("#full").textContent=t("Usa pantalla completa del navegador","Use browser full screen");}};
 $("#exit").onclick=()=>{localStorage.removeItem("carlabToken");location.replace("/");};
 $("#dismiss").onclick=()=>$("#photo").close();$("#photo").onclose=()=>{URL.revokeObjectURL(photoURL);$("#photo img").removeAttribute("src");};
 api("bootstrap").then(b=>{if(!["corporativo","admin"].includes(b.user.role)){location.replace("/auteco.html");return;}$("#unit").innerHTML=b.projects.map(p=>'<option value="'+esc(p.id)+'">'+esc(p.data.unit+" · "+p.data.title)+'</option>').join("");load();}).catch(e=>$("#dashboard").textContent=e.message);
})();
