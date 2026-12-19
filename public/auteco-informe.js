/* Editor del informe semanal. Cada renglón se guarda en la sección original. */
window.openAutecoWeeklyEditor=function(report,{sections,dialog,esc,save,download}){
  const tabs=[
    ["Panorama","Estado general","Resume el avance del autobús y la prioridad de la semana.","Escribir prioridad"],
    ["Avances","Trabajos realizados","Describe el trabajo, la estación y el resultado.","Agregar avance"],
    ["Incidencias","Incidencias y acciones","Registra qué ocurrió, su impacto y quién lo atiende.","Agregar incidencia"],
    ["Ingeniería","Modificaciones","Indica qué cambió, por qué y cómo se validará.","Agregar modificación"],
    ["Abasto","Materiales faltantes","Indica el insumo, la cantidad, el área y la fecha requerida.","Agregar faltante"],
    ["Próxima semana","Próxima semana","Define la actividad, el responsable y la fecha objetivo.","Agregar actividad"],
    ["Decisiones","Decisiones pendientes","Especifica la decisión y quién debe resolverla.","Agregar decisión"],
    ["Evidencias","Evidencias y observaciones","Anota la referencia de la hoja, fotografía o plano y la observación.","Agregar referencia"]
  ];
  const draft=sections.map(([key])=>String(report.content[key]||"").split("\n").filter(Boolean));
  const symbols=["◉","✓","△","↗","◇","▦","◎","▧"];
  let active=0,preview=false,exportPDF=false;
  const header='<div class="wr-unit"><div><small>UNIDAD</small><strong>'+esc(report.unit)+'</strong><span>'+esc(report.title)+'</span></div><div><small>SEMANA DEL INFORME</small><strong>'+esc(report.week)+' — '+esc(report.end)+'</strong></div></div>';
  const sidebar=tabs.map(([name],i)=>'<button type="button" data-section="'+i+'"><i aria-hidden="true">'+symbols[i]+'</i><span>'+name+'</span><span data-state></span></button>').join("");
  dialog("Informe semanal",'<form id="editForm" class="wr-editor">'+header+'<div class="wr-layout"><nav class="wr-nav" aria-label="Secciones del informe">'+sidebar+'</nav><section class="wr-pane" aria-live="polite"></section></div><div id="formError" class="form-error" role="alert"></div><footer class="wr-footer"><span class="wr-progress"></span><div><button type="button" data-preview>Vista previa</button><button type="submit" value="save">Guardar borrador</button><button type="submit" value="pdf" class="primary">Guardar y descargar PDF</button></div></footer></form>',async()=>{
    const content=Object.fromEntries(sections.map(([key],i)=>[key,draft[i].map(s=>s.trim()).filter(Boolean).join("\n")]));
    const saved=await save(content);
    if(exportPDF)download(saved);
  });
  const form=document.getElementById("editForm"),pane=form.querySelector(".wr-pane");
  const hasData=i=>draft[i].some(s=>s.trim());
  function indicators(){
    const count=draft.filter((_,i)=>hasData(i)).length;
    form.querySelector(".wr-progress").textContent=count+" de "+sections.length+" secciones con contenido";
    form.querySelectorAll("[data-section]").forEach((b,i)=>{
      b.setAttribute("aria-current",!preview&&i===active?"step":"false");
      b.querySelector("[data-state]").textContent=hasData(i)?"✓":"";
    });
  }
  function render(focusIndex){
    indicators();
    form.querySelector("[data-preview]").textContent=preview?"Volver al llenado":"Vista previa";
    if(preview){
      pane.innerHTML='<h3>Vista previa del contenido</h3>'+sections.map(([key,label],i)=>'<article class="wr-preview"><h4>'+esc(label)+'</h4>'+draft[i].filter(s=>s.trim()).map(s=>'<p>'+esc(s)+'</p>').join("")+(!hasData(i)?'<small>Sin información registrada.</small>':'')+'</article>').join("");
    }else{
      const [,title,hint,add]=tabs[active];
      if(!draft[active].length)draft[active].push("");
      pane.innerHTML='<h3>'+title+'</h3><p class="wr-hint">'+hint+'</p><div class="wr-entries">'+draft[active].map((value,i)=>'<div class="wr-entry"><textarea data-entry="'+i+'" aria-label="'+title+', registro '+(i+1)+'" placeholder="'+esc(hint)+'" rows="'+Math.max(2,Math.min(8,Math.ceil(value.length/70)))+'">'+esc(value)+'</textarea><button type="button" data-remove="'+i+'" aria-label="Quitar registro '+(i+1)+'">Quitar</button></div>').join("")+'</div><div class="wr-tools"><button type="button" data-add>＋ '+add+'</button>'+(active<tabs.length-1?'<button type="button" data-next>Siguiente →</button>':'')+'</div>';
      if(focusIndex!==undefined)pane.querySelector('[data-entry="'+focusIndex+'"]')?.focus();
    }
    pane.scrollTop=0;
  }
  form.addEventListener("input",e=>{
    if(e.target.dataset.entry!==undefined){draft[active][Number(e.target.dataset.entry)]=e.target.value;indicators();}
  });
  form.addEventListener("click",e=>{
    const b=e.target.closest("button");if(!b)return;
    if(b.hasAttribute("data-section")){active=Number(b.dataset.section);preview=false;render();}
    else if(b.hasAttribute("data-preview")){preview=!preview;render();}
    else if(b.hasAttribute("data-next")){active++;render();}
    else if(b.hasAttribute("data-add")){draft[active].push("");render(draft[active].length-1);}
    else if(b.hasAttribute("data-remove")){draft[active].splice(Number(b.dataset.remove),1);form.dataset.dirty="true";render();}
  });
  form.addEventListener("submit",e=>{exportPDF=e.submitter?.value==="pdf";},true);
  render();
};
