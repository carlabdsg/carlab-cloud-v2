/* AUTECO Production System · CARLAB CLOUD · no external frontend dependencies */
(() => {
  "use strict";
  const $ = (s) => document.querySelector(s),
    esc = (v) =>
      String(v ?? "").replace(
        /[&<>"']/g,
        (c) =>
          ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#39;",
          })[c],
      );
  const today = () =>
    new Intl.DateTimeFormat("en-CA", { timeZone: "America/Mazatlan" }).format(
      new Date(),
    );
  const S = {
    boot: null,
    bundle: null,
    projectId: "",
    view: "floor",
    search: "",
    stage: "",
    status: "",
    period: "week",
    date: today(),
    busy: false,
    drag: null,
    modelId: "",
    modelUrl: "",
    loadId: 0,
  };
  const labels = {
    refaccion: "Refacción",
    pendiente: "Pendiente",
    programado: "Programado",
    en_proceso: "En proceso",
    bloqueado: "Bloqueado",
    inspeccion: "Inspección",
    liberado: "Liberado",
    cancelado: "Cancelado",
    solicitado: "Solicitado",
    autorizado: "Autorizado",
    en_adquisicion: "En adquisición",
    parcial: "Recepción parcial",
    entregado: "Entregado",
    activo: "Activo",
    pausado: "Pausado",
    archivado: "Archivado",
    inactivo: "Inactivo",
    aprobado: "Aprobado",
    rechazado: "Rechazado",
    propuesto: "Propuesto",
    en_desarrollo: "En desarrollo",
    en_pruebas: "En pruebas",
    implementado: "Implementado",
    normal: "Normal",
    alta: "Alta",
    urgente: "Urgente",
  };
  const NAV = [
    ["floor", "◉", "Hoy en planta"],
    ["plant", "▦", "Operación de planta"],
    ["overview", "◈", "Centro de mando"],
    ["projects", "▣", "Autobuses"],
    ["tasks", "☷", "Hojas de ruta"],
    ["planning", "▦", "Planificación"],
    ["board", "▤", "Producción"],
    ["buying","▤","Compras"],
    ["orders","◷","Pedidos y entregas"],
    ["prices","◇","Proveedores y precios"],
    ["warehouse","▤","Almacén"],
    ["material", "◇", "Materiales y equipos"],
    ["person", "♙", "Personal"],
    ["inspection", "✓", "Control de calidad"],
    ["change", "↗", "Cambios de ingeniería"],
    ["model", "⬡", "Simulador 3D"],
    ["document", "▧", "Banco técnico"],
    ["log", "≡", "Bitácora"],
    ["history", "↺", "Trazabilidad"],
    ["settings", "⚙", "Configuración"],
    ["portfolio", "▦", "Panorama de fabricación"],
    ["attention", "◎", "Prioridades de dirección"],
  ];
  const records = (kind) =>
      (S.bundle?.records || []).filter((r) => r.kind === kind),
    data = () => S.bundle?.project.data || {},
    stages = () => data().stages || S.boot?.stages || [],
    find = (id) => S.bundle?.records.find((r) => r.id === id),
    stageName = (id) => stages().find((s) => s.id === id)?.name || "Sin etapa";
  const status = (v) =>
      `<span class="pill ${esc(v)}">${esc(labels[v] || v)}</span>`,
    fmt = (v) =>
      v
        ? new Date(v + "T12:00:00").toLocaleDateString("es-MX", {
            day: "2-digit",
            month: "short",
          })
        : "Sin fecha",
    stamp = (v) =>
      new Date(v).toLocaleString("es-MX", {
        timeZone: "America/Mazatlan",
        dateStyle: "short",
        timeStyle: "short",
      });
  const supervisorWriteActions = new Set([
    "new",
    "project-new",
    "project-edit",
    "project-clone",
    "upload",
    "floor-state",
    "floor-block",
    "floor-commit",
    "floor-photo",
    "task-remove",
    "model-publish",
    "stages",
    "plant-apply",
    "plant-shift",
    "plant-scenario",
    "plant-propose",
    "plant-approve",
    "plant-verify",
    "plant-check",
    "plant-kit",
    "plant-publish",
    "plant-build",
    "plant-fix",
    "plant-trial",
  ]);
  const canManageRequest = () => S.boot?.user?.role === "admin" || !!S.boot?.floorSupervisor;
  const corporateReader = () => S.boot?.user?.role === "corporativo";
  // These controls only navigate, inspect data, or generate local documents.
  const corporateActions = new Set([
    "view","menu","refresh","logout","select-project","close","edit","preview","download",
    "pdf","task-pdf","period","today","date-step","floor-more","floor-filter","floor-open",
    "qc-open","qc-photo","model-view","fullscreen","plant-open","plant-tab","plant-qr",
    "plant-photo","plant-reference","plant-passport-pdf","purchase-pdf","buy-filter",
    "rq-print","rq-pdf","rq-filter","rq-attachment","stock-page","stock-filter","stock-news",
    "stock-plan","stock-copy","wh-open","wh-search","wh-scan","wh-camera","wh-tools",
    "wh-photo","wh-label","wh-sheet"
  ]);
  const btn = (label, action, extra = "", cls = "") =>
    (corporateReader() && !corporateActions.has(action)) || (action==="purchase-pdf" && !["admin","almacen","compras"].includes(S.boot?.user.role) && !S.boot?.floorSupervisor) || (["purchase-approve","plant-receipt"].includes(action) && S.boot?.user.role!=="compras") || (S.boot?.user.role === "supervisor" && supervisorWriteActions.has(action))
      ? ""
      : `<button type="button" class="${cls}" data-action="${action}" ${extra}>${label}</button>`;
  const opt = (value, label, selected) =>
    `<option value="${esc(value)}" ${String(value) === String(selected) ? "selected" : ""}>${esc(label)}</option>`;
  const options = (items, selected) =>
    items
      .map((x) =>
        Array.isArray(x)
          ? opt(x[0], x[1], selected)
          : opt(x, labels[x] || x, selected),
      )
      .join("");
  const noData = (title, detail, action = "") =>
    `<div class="empty"><h2>${title}</h2><p>${detail}</p>${action}</div>`;
  function notify(msg, bad = false) {
    const el = $("#toast");
    el.textContent = msg;
    el.className = "visible" + (bad ? " error" : "");
    clearTimeout(notify.timer);
    notify.timer = setTimeout(() => (el.className = ""), 6500);
  }
  async function api(path, { method = "GET", body, binary = false } = {}) {
    if(corporateReader() && method!=="GET")throw Error("Cuenta de solo consulta.");
    const token = localStorage.getItem("carlabToken");
    if (!token) {
      if (qrEntry()||new URLSearchParams(location.search || "").has("almacenqr")) {
        qrLogin();
        throw Error("Acceso QR");
      }
      location.replace("/?access=account");
      throw Error("Inicia sesión.");
    }
    const r = await fetch("/api/auteco" + path, {
      method,
      headers: {
        Authorization: "Bearer " + token,
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    if (r.status === 401) {
      localStorage.removeItem("carlabToken");
      if (qrEntry()||new URLSearchParams(location.search || "").has("almacenqr")) {
        qrLogin();
        throw Error("Acceso QR");
      }
      location.replace("/?access=account");
      throw Error("Sesión vencida.");
    }
    if (!r.ok) {
      const e = await r.json().catch(() => ({
        error: "El servidor no respondió. Intenta de nuevo.",
      }));
      throw Error(e.error || "No se pudo completar.");
    }
    return binary ? r.blob() : r.json();
  }
  function releaseModel() {
    if (S.modelUrl) URL.revokeObjectURL(S.modelUrl);
    S.modelUrl = "";
  }
  async function load(projectId = S.projectId) {
    const ticket = ++S.loadId;
    $("#app")?.setAttribute("aria-busy", "true");
    try {
      const boot = await api("/bootstrap");
      if (ticket !== S.loadId) return;
      if(boot.user.role==="produccion" && !boot.floorSupervisor){
        Object.assign(S,{boot,view:"floor",bundle:null,plant:null,warehouse:null,procurement:null,projectId:""});
        releaseModel();render();return;
      }
      if (!S.boot) {
        if (boot.user.role === "directivo") S.view = "portfolio";
        try {
          const last = JSON.parse(
            sessionStorage.getItem("auteco:v2:" + boot.user.id) || "null",
          );
          if (last) {
            projectId = last.projectId;
            if (
              NAV.some((n) => n[0] === last.view) &&
              (boot.user.role !== "tecnico" ||
                ["floor", "model"].includes(last.view))
            )
              S.view = last.view;
          }
        } catch {}
      }
      if (
        !S.boot &&
        new URLSearchParams(location.search || "").get("calidad") === "1" &&
        (boot.canReadQuality || boot.canReviewQuality)
      )
        S.view = "inspection";
      const openWeeklyOnLoad=!S.boot && boot.user.role==="admin" && new URLSearchParams(location.search||"").get("informe")==="semanal";
      const whKey=!S.boot && new URLSearchParams(location.search||"").get("almacenqr");
      if(whKey && (["compras","almacen","admin"].includes(boot.user.role)||boot.floorSupervisor))S.view=boot.user.role==="compras"?"buying":"warehouse";
      const desk={compras:"buying",almacen:"warehouse"}[boot.user.role];
      if (desk && !allowedView(S.view,boot)) S.view=desk;
      if (!allowedView(S.view, boot))
        S.view = boot.floorSupervisor ? "inspection" : "floor";
      const qr = !S.boot ? qrEntry() : "";
      if (qr && !desk) {
        if (!boot.projects.some((p) => p.id === qr))
          throw Error(
            "Esta unidad no está asignada a tu cuenta o ya está archivada.",
          );
        projectId = qr;
        S.view = "floor";
        S.floorFilter = "all";
      }
      const selected =
        boot.projects.find((p) => p.id === projectId)?.id ||
        boot.projects.find((p) => p.data.status === "activo")?.id ||
        boot.projects[0]?.id ||
        "";
      const [bundle, plantData, qualityData] = selected
        ? await Promise.all([
            boot.user.role==="almacen" ? null : boot.user.role === "compras" ? api("/buying-units/"+selected) : boot.user.role === "directivo" ? api("/direction/" + selected) : api("/projects/" + selected),
            desk || boot.user.role === "directivo" ? null : api("/plant/" + selected + "/state"),
            (boot.canReadQuality || boot.canReviewQuality) && S.view === "inspection"
              ? api("/quality")
              : null,
          ])
        : [null, null];
      if (ticket !== S.loadId) return;
      if (S.projectId !== selected) {
        S.modelId = "";
        S.stationFilter = "";
        S.techFilter = "";
      }
      const warehouse = S.view==="warehouse" ? await api("/warehouse") : null;
      if(ticket!==S.loadId) return;
      const logistics=["admin","compras","almacen"].includes(boot.user.role)||boot.floorSupervisor;
      const procurement=logistics && ["warehouse","buying","prices","orders"].includes(S.view)?await api("/procurement"):null;
      if(ticket!==S.loadId)return;
      S.procurement=procurement;
      S.warehouse=warehouse;
      S.qualityData = qualityData;
      S.plant = plantData;
      S.scenario = S.nextScenario?.unit === selected ? S.nextScenario : null;
      S.nextScenario = null;
      S.boot = boot;
      S.projectId = selected;
      S.bundle = bundle;
      releaseModel();
      render();
      if(openWeeklyOnLoad)selectWeeklyReport();
      if(whKey){
        const e=qrEntries().find(e=>e.kind+":"+e.id===whKey);
        if(e)openStockRecord(e);else notify("Etiqueta no disponible para esta cuenta.",true);
      }
      if(!desk) stockNews().catch(()=>{});
    } finally {
      if (ticket === S.loadId) $("#app")?.setAttribute("aria-busy", "false");
    }
  }
  function allowedView(view, boot = S.boot) {
    const role = boot?.user?.role;
    if(role==="produccion"&&!boot.floorSupervisor)return view==="floor";
    if(role==="compras") return ["buying","orders","prices"].includes(view);
    if(role==="almacen") return view==="warehouse";
    if(["orders","prices"].includes(view)) return false;
    if (view==="warehouse") return true;
    if (["portfolio","attention"].includes(view)) return ["admin","directivo"].includes(role);
    if (role === "directivo") return ["floor","plant","overview","projects","board","material","inspection","change","model"].includes(view);
    if (boot?.floorSupervisor && ["settings", "history", "log"].includes(view))
      return false;
    return boot?.user?.role !== "tecnico" || ["floor", "model"].includes(view);
  }
  function canReview() {
    return S.boot?.canReviewQuality === true || S.boot?.user?.role === "admin";
  }
  function shell() {
    const u = S.boot.user;
    const nav = NAV.filter(([v]) => allowedView(v));
    const director = u.role === "directivo";
    const executive = ([v]) => ["portfolio","attention"].includes(v);
    const ordered = director ? [...nav.filter(executive), ...nav.filter(item => !executive(item))] : nav;
    return `<div class="layout${director || ["portfolio","attention"].includes(S.view) ? " direction-layout" : ""}"><aside class="sidebar" id="sidebar"><div class="brand"><b>AUTECO</b><small>PRODUCTION SYSTEM</small><div class="brand-line"></div></div><nav aria-label="Navegación AUTECO"><div class="nav-label">${director ? "DIRECCIÓN" : "OPERACIÓN"}</div>${ordered
      .map(
        ([v, i, n], idx) =>
          `${director && v === 'floor' ? '<div class="nav-label">OPERACIÓN</div>' : director && v === 'inspection' || !director && idx === 8 ? '<div class="nav-label">INGENIERÍA Y CONTROL</div>' : !director && v === 'portfolio' ? '<div class="nav-label">DIRECCIÓN</div>' : ""}${btn(`<span class="nav-symbol" aria-hidden="true">${i}</span>${v === "floor" && isTechnician() ? "Mi jornada" : n}`, "view", `data-view="${v}" aria-current="${S.view === v ? "page" : "false"}"`, S.view === v ? "active" : "")}${v==="floor"?weeklyAccess(true):""}`,
      )
      .join(
        "",
      )}</nav><div class="side-bottom"><span>CARLAB CLOUD · AUTECO<br>Fabricación y seguimiento operativo</span>${u.role === "admin" ? '<a class="button" href="/auteco-direccion.html">Panorama corporativo</a><a class="button" href="/">Volver a CARLAB</a>' : ""}${btn("Cerrar sesión", "logout")}</div></aside><main class="main"><header class="topbar"><div class="actions">${btn("☰", "menu", 'aria-label="Abrir menú"', "mobile-menu")}<div><div class="eyebrow">CARLAB CLOUD / FABRICACIÓN</div><strong>${esc(NAV.find((n) => n[0] === S.view)?.[2])}</strong></div></div><div class="top-tools"><select id="projectSelect" ${u.role==="almacen"||productionDesk()?"hidden":""} aria-label="Autobús seleccionado">${S.boot.projects.length ? S.boot.projects.map((p) => opt(p.id, p.data.unit + " · " + p.data.title, S.projectId)).join("") : opt("", "Sin autobuses", "")}</select>${productionDesk()||["compras","almacen"].includes(u.role)?"":btn(esc(S.newsLabel || "Avisos"),"stock-news")}${btn("Actualizar", "refresh")}<div class="avatar">${esc((u.nombre || "A").charAt(0).toUpperCase())}</div><span class="session-name"><strong>${esc(u.nombre || "AUTECO")}</strong><br><small>${u.role === "admin" ? "Administración / Calidad / IT" : u.role==="almacen" ? "Almacén · AUTECO" : u.role==="compras" ? "Compras · AUTECO" : u.role === "directivo" ? "Directivo · AUTECO" : isTechnician() ? "Técnico · AUTECO" : corporateReader() ? "Dirección Corporativa · Consulta" : S.boot.floorSupervisor ? "Supervisor · AUTECO" : "Producción · AUTECO"}</small></span></div></header><div class="workspace" id="workspace">${view()}</div></main></div>`;
  }
  function render() {
    try {
      sessionStorage.setItem(
        "auteco:v2:" + S.boot.user.id,
        JSON.stringify({ projectId: S.projectId, view: S.view }),
      );
    } catch {}
    const oldTop = window.scrollY;
    $("#app").innerHTML = shell();
    if (S.view === "model" && S.bundle)
      showModel(S.modelId || data().activeModelId).catch((e) =>
        notify(e.message, true),
      );
    window.scrollTo(0, oldTop);
  }
  function heading(title, subtitle, actions = "") {
    const related = {
      projects: ["standards", "Versiones aprobadas"],
      planning: ["schedule", "Reprogramar"],
      material: ["kits", "Kits por actividad"],
      inspection: ["passport", "Pasaporte de pruebas"],
      change: ["revisions", "Revisiones por unidad"],
    }[S.view];
    if (related && S.bundle && !isTechnician() && S.boot.user.role !== "directivo")
      actions += plantButton(related[1], "open", related[0]);
    return `<div class="heading"><div><div class="kicker">${S.view === "projects" ? "LÍNEA DE PRODUCCIÓN" : esc(data().unit || "AUTECO") + " / FABRICACIÓN"}</div><h1>${title}</h1><p>${subtitle}</p></div><div class="actions">${actions}</div></div>`;
  }
  const foldText = (v) =>
    String(v || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .trim();
  function filteredTasks() {
    const q = foldText(S.search);
    return records("task")
      .filter(
        (r) =>
          (!S.techFilter ||
            r.data.technicianId === S.techFilter ||
            (!r.data.technicianId && r.data.personId === S.techFilter)) &&
          (!S.stationFilter ||
            (r.data.station || stageName(r.data.stage)) === S.stationFilter) &&
          (!S.stage || r.data.stage === S.stage) &&
          (!S.status
            ? r.data.status !== "cancelado"
            : r.data.status === S.status) &&
          (!q ||
            foldText(
              [
                r.data.station,
                stageName(r.data.stage),
                r.data.title,
                assignedName(r),
                r.data.owner,
                r.folio,
                r.data.instructions,
              ].join(" "),
            ).includes(q)),
      )
      .sort(
        (a, b) =>
          (a.data.processOrder ?? Infinity) -
            (b.data.processOrder ?? Infinity) ||
          Number(a.folio) - Number(b.folio),
      );
  }
  function taskToolbar() {
    const tasks = records("task"),
      stations = [
        ...new Set(tasks.map((r) => r.data.station || stageName(r.data.stage))),
      ].sort((a, b) => a.localeCompare(b, "es"));
    const people = new Map(
      tasks
        .filter((t) => t.data.technicianId || t.data.personId)
        .map((t) => [t.data.technicianId || t.data.personId, assignedName(t)]),
    );
    const filters =
      '<select id="stationFilter" aria-label="Estación">' +
      opt("", "Todas las estaciones", S.stationFilter) +
      options(stations, S.stationFilter) +
      "</select>" +
      (isTechnician()
        ? ""
        : '<select id="technicianFilter" aria-label="Técnico">' +
          opt("", "Todos los técnicos", S.techFilter) +
          options([...people], S.techFilter) +
          "</select>");

    return `<div class="toolbar"><input type="search" id="taskSearch" placeholder="Buscar estación, técnico o actividad…" value="${esc(S.search)}" aria-label="Buscar estación, técnico o actividad">${filters}<select id="stageFilter" aria-label="Filtrar etapa">${opt("", "Todas las etapas", S.stage)}${options(
      stages().map((s) => [s.id, s.name]),
      S.stage,
    )}</select><select id="statusFilter" aria-label="Filtrar estado">${opt("", "Estados activos", S.status)}${options(S.boot.states, S.status)}</select></div>`;
  }
  function weekStart(value = today()) {
    const d = new Date(value + "T12:00:00Z");
    d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
    return d.toISOString().slice(0, 10);
  }
  function assignedName(task) {
    return (
      (isTechnician() && S.boot.user.id === task.data.technicianId
        ? S.boot.user.nombre
        : "") ||
      S.boot.technicians?.find((user) => user.id === task.data.technicianId)
        ?.nombre ||
      find(task.data.personId)?.data.title ||
      task.data.owner ||
      "Sin asignar"
    );
  }
  const productionDesk=()=>S.boot?.user.role==="produccion" && !S.boot.floorSupervisor;
  function isTechnician() {
    return S.boot?.user?.role === "tecnico";
  }
  function taskCard(task) {
    const d = task.data,
      idAttr = 'data-id="' + esc(task.id) + '"';
    const parts = records("material").filter(
      (r) =>
        r.data.taskId === task.id &&
        !["cancelado", "entregado"].includes(r.data.status),
    );
    const progress =
      {
        pendiente: 0,
        programado: 1,
        en_proceso: 2,
        bloqueado: 2,
        inspeccion: 3,
        liberado: 4,
      }[d.status] || 0;
    const waiting =
      task.waitingForStep != null &&
      ["pendiente", "programado", "bloqueado"].includes(d.status);
    const priorityStart=!corporateReader() && (S.boot.user.role==="admin" || S.boot.floorSupervisor);
    const actions = [];
    const open =
      !["liberado", "cancelado", "inspeccion"].includes(d.status) &&
      !["archivado", "liberado"].includes(data().status);
    if (open) {
      if (["pendiente", "programado", "bloqueado"].includes(d.status))
        actions.push(
          btn(
            waiting && priorityStart ? "Iniciar fuera de secuencia" : d.status === "bloqueado" ? "Reanudar" : "Iniciar",
            priorityStart ? "floor-start" : "floor-state",
            idAttr + ' data-state="en_proceso"' + (waiting && !priorityStart ? " disabled" : ""),
            "small primary",
          ),
        );
      if (d.status === "en_proceso")
        actions.push(
          btn(
            "Enviar a calidad",
            "floor-state",
            idAttr + ' data-state="inspeccion"',
            "small primary",
          ),
        );
      if (d.status !== "bloqueado")
        actions.push(btn("Reportar bloqueo", "floor-block", idAttr, "small"));
      if (isTechnician())
        actions.push(btn("＋ Foto", "floor-photo", idAttr, "small"));
    }
    let readiness="";
    if(productionDesk()){
      const supplies=(task.supplies||[]).filter(l=>!["retirada","rechazada"].includes(l.stage));
      const needs=supplies.map(l=>{
        const missing=Math.max(0,Number((l.requested-l.issued-l.reserved).toFixed(3)));
        return "RQ-"+l.folio+" · "+l.name+" · "+(missing?"faltan "+missing+" "+l.unit:"cantidad cubierta")+(l.promised?" · entrega "+fmt(l.promised):"");
      });
      const dependencies=(d.dependencies||[]).filter(id=>find(id)?.data.status!=="liberado");
      readiness='<section class="production-ready"><strong>¿Podemos empezar?</strong>'+
        line(waiting?"Espera el paso "+task.waitingForStep:dependencies.length?"Actividades previas pendientes: "+dependencies.length:"Secuencia sin pendientes")+
        line("Técnico · "+assignedName(task))+(needs.length?needs.map(line).join(""):line("Sin requisiciones vinculadas"))+'</section>';
      if(open)actions.push(btn("Solicitar para esta hoja","rq-new",'data-task="'+esc(task.id)+'"',"small"),btn("Adjuntar evidencia","floor-photo",idAttr,"small"));
    }
    actions.push(
      btn(
        isTechnician() ? "Ver instrucción" : "Abrir hoja",
        "floor-open",
        idAttr,
        "small",
      ),
    );
    if (
      S.view === "tasks" &&
      !isTechnician() &&
      !["inspeccion", "liberado"].includes(d.status) &&
      openUnit()
    )
      actions.push(btn("Eliminar", "task-remove", idAttr, "small"));
    const due=d.end||d.start;
    if(S.view==="tasks" && openUnit() && (S.boot.floorSupervisor||S.boot.user.role==="admin") &&
       ["pendiente","programado","en_proceso","bloqueado"].includes(d.status) && due && due<=today())
      actions.push(btn("Reprogramar","route-reschedule",idAttr,"small primary"));
    if(d.rescheduleReason)readiness+=line("Última reprogramación · "+d.rescheduleReason);
    if ((S.boot.floorSupervisor || S.boot.user.role==="admin") && d.status!=="cancelado" && openUnit())
      actions.push(btn("Registrar insumo utilizado","route-usage",idAttr,"small"));
    if (!isTechnician() && open && !isCommitted(task) && S.view === "floor")
      actions.push(btn("＋ Semana", "floor-commit", idAttr, "small"));
    return `<article class="work-ticket ${esc(d.status)}"><header><small>${d.processOrder ? "Paso " + esc(d.processOrder) + " · " : ""}HR-${esc(task.folio)} · ${esc(d.station || stageName(d.stage))}</small>${status(d.status)}</header><h3>${esc(d.title)}</h3><div class="ticket-track" aria-hidden="true">${[1, 2, 3, 4].map((i) => '<i class="' + (i <= progress ? "done" : "") + '"></i>').join("")}</div><div class="ticket-meta"><span>${esc(isTechnician() ? "Mi tarea" : assignedName(task))}</span><span>${d.end ? "Para " + fmt(d.end) : "Sin fecha final"}</span></div>${d.status === "bloqueado" ? `<p class="ticket-alert">${esc(d.blockReason || "Pendiente de resolución")}${d.blockOwner ? " · Atiende " + esc(d.blockOwner) : ""}</p>` : ""}${parts.length ? `<small class="ticket-material">${parts.length} solicitud(es) pendiente(s) · ${esc(parts.map((r) => r.data.title).join(", "))}</small>` : ""}${waiting ? '<p class="ticket-alert">' + (priorityStart?"Pendiente de liberación: paso ":"Espera la liberación del paso ") + esc(task.waitingForStep) + " de esta estación.</p>" : ""}${readiness}${kitSummary(task.id)}${plantState().targets.some((v) => v.task === task.id && !v.verified_at) ? '<small class="ticket-material">Revisión de ingeniería por verificar</small>' : ""}<footer>${actions.join("")}</footer></article>`;
  }
  function isCommitted(t) {
    return (t.data.weekCommitments || "")
      .split(",")
      .includes(weekStart(S.weekDate || today()));
  }
  function shiftRows(){
    const rows=S.boot.shift?.rows||[];
    return S.shiftStation?rows.filter(t=>t.station===S.shiftStation):rows;
  }
  function shiftView(){
    const shift=S.boot.shift||{rows:[],day:today()},stations=[...new Set(shift.rows.map(t=>t.station))];
    if(!stations.includes(S.shiftStation))S.shiftStation="";
    const rows=shiftRows();
    return heading("Hoy en planta",esc(fmt(shift.day))+" · "+rows.length+" actividades",
      (rows.length?btn("Descargar plan PDF","shift-pdf","","primary"):"")+btn("Mis requisiciones","production-requests"))+
      field("shiftStation","Estación de trabajo",S.shiftStation,{items:[["","Todas las estaciones"],...stations]})+
      '<div class="ticket-grid">'+rows.map(t=>'<article class="work-ticket"><header><small>'+esc(t.station+" · "+t.unit+" · HR-"+t.folio)+'</small>'+status(t.status)+'</header><h3>'+esc(t.title)+'</h3>'+line("Técnico · "+t.technician)+(t.step?line("Paso "+t.step):"")+(t.instructions?line(t.instructions):"")+(t.status==="bloqueado"?line(t.reason||"Bloqueada"):"")+
        (!["liberado","inspeccion"].includes(t.status)?btn("Solicitar material","rq-new",'data-task="'+esc(t.id)+'"'):"")+'</article>').join("")+'</div>'+(!rows.length?line("Sin actividades programadas ni en proceso para hoy."):"");
  }
  function shiftPDF(){
    const rows=shiftRows(),doc=new window.jspdf.jsPDF();
    doc.setFontSize(16);doc.text("AUTECO | Plan del turno",14,20);
    doc.setFontSize(10);doc.text(S.boot.shift.day+" · "+(S.shiftStation||"Todas las estaciones"),14,29,{maxWidth:180});
    doc.autoTable({startY:40,head:[["Estación","Unidad / HR","Paso","Actividad","Técnico","Estado"]],body:rows.map(t=>[t.station,t.unit+" / "+t.folio,t.step||"—",t.title,t.technician,labels[t.status]||t.status])});
    doc.save("AUTECO_Plan_"+S.boot.shift.day+"_"+(S.shiftStation||"Planta").replace(/[^a-z0-9áéíóúñ -]/gi,"")+".pdf");
  }
  function productionBar(){
    return '<nav class="wh-launch" aria-label="Panel de producción">'+btn("Hoy en planta","floor-filter",'data-filter="today"')+btn("Semana de trabajo","floor-filter",'data-filter="week"')+btn("Solicitar material","rq-new","","primary")+btn("Mis solicitudes","production-requests")+'</nav>';
  }
  async function productionRequests(){
    const requests=await api("/procurement/mine");
    const cards=requests.map(r=>'<article class="work-ticket"><small>RQ-'+esc(r.folio)+' · '+esc(r.unit)+'</small><h3>'+esc(r.area)+'</h3>'+(r.fulfillment?line(r.fulfillment):'')+btn("Descargar orden PDF","rq-pdf",'data-rq="'+esc(r.id)+'"',"primary")+'</article>').join("");
    dialog("Mis requisiciones",'<div class="ticket-grid">'+cards+'</div>'+(cards?"":line("Todavía no has enviado requisiciones.")));

  }
  function floorView() {
    const all = filteredTasks(),
      active = all.filter(
        (r) => !["liberado", "cancelado"].includes(r.data.status),
      );
    const now = today(),
      due = active.filter((r) => (r.data.start || r.data.end || now) <= now),
      blocked = active.filter((r) => r.data.status === "bloqueado"),
      review = active.filter((r) => r.data.status === "inspeccion"),
      weekly = all.filter(t=>{
        if(isCommitted(t))return true;
        if(!productionDesk()||t.data.status==="cancelado")return false;
        const start=weekStart(S.weekDate||today()),end=new Date(start+"T12:00:00Z");end.setUTCDate(end.getUTCDate()+4);
        const first=t.data.start||t.data.end,last=t.data.end||t.data.start;
        return first && first<=end.toISOString().slice(0,10) && last>=start;
      });
    const sets = { today: due, blocked, review, week: weekly, all };
    const filter = S.floorFilter || "today",
      chosen = sets[filter] || due;
    const tabs = [
      ["today", "Hoy", due],
      ["blocked", "Bloqueos", blocked],
      ["review", "En calidad", review],
      ["week", productionDesk()?"Hojas de la semana":"Compromiso semanal", weekly],
      ["all", "Todas", all],
    ];
    const released = weekly.filter((t) => t.data.status === "liberado").length;
    const unit = data();
    return (
      (productionDesk()?productionBar():"")+heading(
        isTechnician() ? "Mi jornada" : "Hoy en planta",
        unit.title
          ? esc(unit.unit) + " · " + esc(unit.title)
          : "Actividades asignadas a tu cuenta",
        isTechnician()
          ? ""
          : weeklyAccess()+plantButton("QR de la unidad", "qr") +
              btn("+ Hoja de ruta", "new", 'data-kind="task"', "primary"),
      ) +
      `<section class="shift-summary"><div><small>SEMANA DEL ${esc(fmt(weekStart(S.weekDate || now)).toUpperCase())}</small><h2>${released} de ${weekly.length} actividades liberadas</h2><div class="shift-meter"><i style="width:${weekly.length ? (100 * released) / weekly.length : 0}%"></i></div></div><label>Consultar semana<input type="date" id="weekPicker" value="${esc(S.weekDate || now)}"></label></section>
      ${taskToolbar()}<div class="filter-strip" aria-label="Filtrar actividades">${tabs.map(([key, title, rows]) => btn(title + " <b>" + rows.length + "</b>", "floor-filter", 'data-filter="' + key + '" aria-pressed="' + (key === filter) + '"', key === filter ? "selected" : "")).join("")}</div>
      <div class="ticket-grid">${chosen
        .slice(0, S.floorLimit || 24)
        .map(taskCard)
        .join("")}</div>` +
      (chosen.length > (S.floorLimit || 24)
        ? btn("Ver más actividades", "floor-more", "", "small")
        : "") +
      (chosen.length
        ? ""
        : noData(
            filter === "blocked"
              ? "Sin bloqueos"
              : filter === "week"
                ? "Semana sin compromisos"
                : "Sin actividades en esta vista",
            filter === "week" && !isTechnician()
              ? "Desde Todas, pulsa «＋ Semana» en las actividades que quieres comprometer."
              : "Puedes consultar las tareas de la unidad desde Todas.",
          ))
    );
  }
  function routeSupplies(r){
    if(!r?.supplies?.length)return "";
    return '<section class="field full"><h3>Requisiciones de esta hoja</h3>'+r.supplies.map(l=>line("RQ-"+l.folio+" · "+l.name+" · "+rqStages[l.stage])+
      line("Solicitado "+l.requested+" · Reservado "+l.reserved+" · Recibido "+l.received+" · "+(l.category==="Herramienta"?"En préstamo ":"Consumo neto ")+Number((l.issued-l.returned).toFixed(3))+" "+l.unit)).join("")+'</section>';
  }
  function techDetail(r) {
    const d = r.data;
    const files = S.bundle.files.filter((f) =>
      (d.evidence || []).includes(f.id),
    );
    dialog(
      esc(d.title),
      `<div class="panel-head">${status(d.status)}<small>HR-${esc(r.folio)}</small></div><h3>Instrucción vigente</h3><p class="preserve">${esc(plantState().targets.find((x) => x.task === r.id)?.instruction || d.instructions || "Sin instrucciones adicionales.")}</p><h3>Equipo requerido</h3><p>${esc(d.equipment || "Sin equipo indicado.")}</p><h3>Materiales</h3>${
        records("material")
          .filter((m) => m.data.taskId === r.id)
          .map(
            (m) =>
              "<p>" +
              esc(m.data.title) +
              " · " +
              m.data.delivered +
              " / " +
              m.data.quantity +
              " " +
              esc(m.data.unit) +
              " " +
              btn(
                "PDF para Compras",
                "purchase-pdf",
                'data-id="' + m.id + '"',
                "small",
              ) +
              "</p>",
          )
          .join("") || "<p>Sin solicitudes.</p>"
      }${routeSupplies(r)}${kitSummary(r.id)}${revisionBlock(r.id)}${plantState()
        .checks.filter((c) => c.task === r.id)
        .map(checkCard)
        .join(
          "",
        )}${openUnit() ? plantButton("Proponer cambio de ingeniería", "propose", r.id) : ""}<h3>Evidencias</h3>${files.map(fileRow).join("") || "<p>Sin fotos.</p>"}`,
    );
  }
  async function floorAction(action, b) {
    const r = find(b.dataset.id);
    if (action === "floor-more") {
      S.floorLimit = (S.floorLimit || 24) + 24;
      render();
      return;
    }
    if (action === "floor-filter") {
      S.floorLimit = 24;
      S.floorFilter = b.dataset.filter;
      render();
      return;
    }
    if (!r) return;
    if (action === "floor-open") {
      if (isTechnician()) techDetail(r);
      else editRecord("task", r);
      return;
    }
    const patch = (changes) =>
      api("/records/" + r.id, {
        method: "PATCH",
        body: { version: r.version, data: changes },
      });
    if (action === "floor-block") {
      const fields =
        field("reason", "¿Qué impide continuar?", "", {
          required: true,
          full: true,
          type: "textarea",
        }) +
        (isTechnician()
          ? ""
          : field(
              "owner",
              "Quién atenderá el bloqueo",
              r.data.blockOwner || "Producción",
              { full: true },
            )) +
        (productionDesk()?field("linkedRQ","Requisición relacionada","",{items:[["","Sin vincular"],...[...new Set((r.supplies||[]).filter(l=>l.stage!=="retirada").map(l=>l.folio))].map(f=>[String(f),"RQ-"+f])]})+photoInputs():'<details class="field full"><summary>Solicitar material para resolverlo</summary>' +
        field("supply", "Material necesario", "") +
        field("quantity", "Cantidad", 1, { type: "number", min: 0.01 }) +
        field("unit", "Unidad de medida", "pieza") +
        "</details>");
      dialog("Reportar bloqueo", formWrap(fields), async (fd) => {
        const changes = {
          status: "bloqueado",
          blockReason: fd.get("reason")+(fd.get("linkedRQ")?" · RQ-"+fd.get("linkedRQ"):""),
          ...(isTechnician() ? {} : { blockOwner: fd.get("owner") }),
        };
        const supply = (fd.get("supply")||"").trim()
          ? {
              title: fd.get("supply"),
              quantity: fd.get("quantity"),
              unit: fd.get("unit"),
            }
          : undefined;
        await api("/records/" + r.id, {
          method: "PATCH",
          body: { version: r.version, data: changes, supply },
        });
        const photo=[fd.get("cameraPhoto"),fd.get("galleryPhoto")].find(f=>f?.size);
        if(photo){try{await uploadFile(photo,"evidence",photo.name,"Bloqueo",r.id,"production-task");}catch{window.alert("Bloqueo guardado. La foto no se cargó. Usa Adjuntar evidencia para reintentar.");}}
      });
      return;
    }
    if (action === "floor-photo") {
      dialog(
        "Evidencia de " + esc(r.data.title),
        formWrap(
          '<label class="field full">Foto del trabajo<input required type="file" name="photo" accept="image/jpeg,image/png,image/webp"></label>',
        ),
        async (fd) => {
          const file = fd.get("photo");
          await uploadFile(file, "evidence", file.name, "", r.id,productionDesk()?"production-task":undefined);
        },
      );
      return;
    }
    b.disabled = true;
    if(action==="floor-start")await api("/records/"+r.id+"/start",{method:"POST",body:{version:r.version}});
    if (action === "floor-commit")
      await patch({ weekCommitments: weekStart(S.weekDate || today()) });
    if (action === "floor-state")
      await patch({ status: b.dataset.state, blockReason: "" });
    await load();
    notify(
      action === "floor-commit"
        ? "Actividad comprometida para la semana."
        : "Actividad actualizada.",
    );
  }

  function taskTable(tasks) {
    return tasks.length
      ? '<div class="ticket-grid">' + tasks.map(taskCard).join("") + "</div>"
      : noData(
          "Sin actividades en esta vista",
          "Ajusta los filtros o crea una hoja de ruta.",
          btn("+ Hoja de ruta", "new", 'data-kind="task"', "primary"),
        );
  }
  const weeklySections=[
    ["summary","Estado general y prioridad"],["done","Trabajo realizado"],["issues","Incidencias y acciones correctivas"],
    ["changes","Modificaciones de ingeniería"],["materials","Materiales y herramientas faltantes al preparar el informe"],
    ["next","Plan de la siguiente semana"],["decisions","Decisiones y responsables"],["review","Evidencias y observaciones de dirección"]
  ];
  function weeklyPDF(report){
    const doc=new window.jspdf.jsPDF({unit:"mm",format:"letter"});
    doc.setTextColor(32,43,52);doc.setFontSize(10);doc.text("CARLAB   /   AUTECO",16,16);
    doc.setFontSize(23);doc.text("Informe semanal de fabricación",16,33);
    doc.autoTable({startY:40,margin:{left:16,right:16},theme:"plain",body:[
      ["Unidad",report.unit+" · "+report.title],["Periodo",report.week+"  /  "+report.end],
      ["Elaboró",report.author+" · "+stamp(report.updated_at)]],styles:{fontSize:10,cellPadding:2}});
    const margin={top:19,bottom:22,left:16,right:16};
    for(const [key,label] of weeklySections){
      if(key==="materials"){
        doc.addPage();doc.setFontSize(18);doc.text("Plan y requerimientos",16,27);
      }
      doc.autoTable({startY:key==="materials"?35:doc.lastAutoTable.finalY+5,margin,theme:"plain",head:[[label]],
        body:(report.content[key]||"Sin información registrada.").split("\n").filter(Boolean).map(s=>[s]),
        headStyles:{fillColor:[239,241,243],textColor:[36,48,58],fontSize:11,cellPadding:3},
        styles:{fontSize:10,textColor:[44,49,55],cellPadding:2.5,overflow:"linebreak"}});
    }
    for(let i=1;i<=doc.getNumberOfPages();i++){
      doc.setPage(i);doc.setDrawColor(205);doc.line(16,260,199,260);doc.setFontSize(8);
      doc.text("CARLAB  /  Dirección operativa    ·    "+report.unit,16,266);
      doc.text(i+" / "+doc.getNumberOfPages(),199,266,{align:"right"});
    }
    doc.save("AUTECO_Informe_semanal_"+report.unit+"_"+report.week+".pdf");
  }
  function weeklyAccess(sidebar=false){
    if(S.boot.user.role!=="admin")return "";
    const icon=sidebar?'<span class="nav-symbol" aria-hidden="true">▤</span>':"";
    return btn(icon+"Informe semanal","weekly-report","",sidebar?"":"primary");
  }
  function selectWeeklyReport(){
    if(S.boot.user.role!=="admin")return;
    if(!S.boot.projects.length){
      dialog("Informe semanal",line("Registra un autobús en AUTECO para preparar su informe."));
      return;
    }
    const unit=field("unit","Autobús",S.projectId,{required:true,items:S.boot.projects.map(p=>[p.id,p.data.unit+" · "+p.data.title])});
    const day=field("day","Elige un día de la semana",S.weekDate||today(),{type:"date",required:true});
    dialog("Informe semanal",formWrap(unit+day).replace('class="primary">Guardar','class="primary">Abrir informe'),async fd=>{
      const path="/projects/"+encodeURIComponent(fd.get("unit"))+"/weekly/"+weekStart(fd.get("day"));
      const report=await api(path);
      return ()=>openWeeklyReport(path,report);
    });
  }
  function openWeeklyReport(path,report){
    window.openAutecoWeeklyEditor(report,{
      sections:weeklySections,dialog,esc,download:weeklyPDF,
      save:content=>api(path,{method:"POST",body:{version:report.version,content}})
    });
  }
  function overview() {
    const m = S.bundle.metrics,
      tasks = records("task"),
      urgent = tasks
        .filter(
          (r) =>
            r.data.status === "bloqueado" ||
            (r.data.end &&
              r.data.end < today() &&
              !["liberado", "cancelado"].includes(r.data.status)),
        )
        .slice(0, 6);
    const active = S.boot.projects.filter(
      (p) => p.data.status === "activo",
    ).length;
    return (
      heading(
        "Cada etapa, bajo control.",
        "Producción, materiales y calidad del autobús seleccionado.",
        weeklyAccess() +
        btn("Reporte PDF", "pdf") +
          btn("+ Hoja de ruta", "new", 'data-kind="task"', "primary"),
      ) +
      `<div class="welcome"><div><div class="kicker">${esc(data().unit)} · ${esc(data().model || "PROYECTO DE FABRICACIÓN")}</div><h2>${esc(data().title)}</h2><p>Responsable: ${esc(data().manager || "Por asignar")} · Entrega objetivo: ${fmt(data().target)}</p></div><div><strong>${m.validated}%</strong><small>AVANCE VALIDADO</small></div></div><div class="cards">${[
        [active, "Autobuses activos", "En toda la línea", ""],
        [m.executed + "%", "Avance ejecutado", "Inspección + liberado", "rose"],
        [
          m.overdue,
          "Actividades atrasadas",
          "Respecto a su fecha final",
          m.overdue ? "red" : "",
        ],
        [
          m.pendingMaterials,
          "Solicitudes abiertas",
          "Materiales, herramientas y equipos",
          "",
        ],
      ]
        .map(
          ([v, l, d, c]) =>
            `<div class="card metric"><small>${l}</small><strong class="${c}">${v}</strong><em>${d}</em></div>`,
        )
        .join(
          "",
        )}</div><div class="grid2"><section class="panel"><div class="panel-head"><h2>Avance por etapa</h2><small>Ponderación total: 100%</small></div>${m.stages.map((s) => `<div class="stage"><div class="stage-top"><span><span class="stage-num">${esc(s.id)}</span>${esc(s.name)}</span><strong>${Math.round(s.validated)}%</strong></div><div class="progress"><i style="width:${s.validated}%"></i></div></div>`).join("")}<div class="health-strip"><span>Actividades: ${m.tasks}</span><span>Bloqueadas: ${m.blocked}</span><span>Calidad pendiente: ${m.quality}</span></div></section><div><section class="panel"><div class="panel-head"><h2>Requieren atención</h2>${status(m.blocked ? "bloqueado" : "activo")}</div>${urgent.length ? urgent.map((r) => `<div class="row-item"><span class="dot"></span><div class="body"><h3>${esc(r.data.title)}</h3><p>${esc(r.data.blockReason || "Fecha objetivo vencida")}<br>${esc(r.data.owner || "Sin responsable")} · ${fmt(r.data.end)}</p></div>${btn("Ver", "edit", `data-id="${r.id}"`, "small")}</div>`).join("") : '<p class="muted">No hay bloqueos ni actividades vencidas.</p>'}</section><section class="panel spaced"><div class="panel-head"><h2>Últimos movimientos</h2></div>${
        S.bundle.history
          .slice(0, 5)
          .map(
            (r) =>
              `<div class="row-item"><span class="dot"></span><div class="body"><h3>${esc(r.actor_name)}</h3><p>${esc(r.action.replaceAll("_", " "))}<br>${stamp(r.created_at)}</p></div></div>`,
          )
          .join("") ||
        '<p class="muted">El historial se construye con cada registro.</p>'
      }</section></div></div>`
    );
  }
  function projects() {
    return (
      heading(
        "Autobuses en fabricación",
        "Un expediente independiente para cada unidad.",
        btn("+ Nuevo autobús", "project-new", "", "primary"),
      ) +
      (S.boot.projects.length
        ? `<div class="grid3">${S.boot.projects.map((p) => `<article class="card unit-card"><div class="unit-title"><div><small>${esc(p.data.unit)}</small><h2>${esc(p.data.title)}</h2></div>${status(p.data.status)}</div><div class="unit-meta"><div><small>MODELO</small>${esc(p.data.model || "Por definir")}</div><div><small>RESPONSABLE</small>${esc(p.data.manager || "Por asignar")}</div><div><small>FECHA OBJETIVO</small>${fmt(p.data.target)}</div><div><small>ACTIVIDADES</small>${p.metrics.tasks}</div></div><div><div class="stage-top"><span>Avance validado</span><strong>${p.metrics.validated}%</strong></div><div class="progress"><i style="width:${p.metrics.validated}%"></i></div></div><div class="unit-bottom"><small>${p.metrics.blocked} bloqueadas · ${p.metrics.overdue} atrasadas</small>${btn("Abrir unidad →", "select-project", `data-id="${p.id}"`, "small")}</div></article>`).join("")}</div>`
        : noData(
            "El primer autobús empieza aquí",
            "Crea su expediente y configura actividades, responsables y fechas.",
            btn("+ Crear autobús", "project-new", "", "primary"),
          ))
    );
  }
  function planning() {
    const base = new Date(S.date + "T12:00:00");
    let start = new Date(base),
      days = 1;
    if (S.period === "week") {
      start.setDate(base.getDate() - ((base.getDay() + 6) % 7));
      days = 7;
    }
    if (S.period === "month") {
      start = new Date(base.getFullYear(), base.getMonth(), 1, 12);
      start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
      days = 42;
    }
    const local = (d) =>
      [
        d.getFullYear(),
        String(d.getMonth() + 1).padStart(2, "0"),
        String(d.getDate()).padStart(2, "0"),
      ].join("-");
    const tasks = filteredTasks();
    const list = Array.from({ length: days }, (_, i) => {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      return { date: local(d), d };
    });
    const bar = `<div class="toolbar"><div class="view-switch">${[
      ["day", "Día"],
      ["week", "Semana"],
      ["month", "Mes"],
    ]
      .map(([v, l]) =>
        btn(l, "period", `data-period="${v}"`, S.period === v ? "active" : ""),
      )
      .join(
        "",
      )}</div>${btn("←", "date-step", 'data-step="-1" aria-label="Periodo anterior"')}<input type="date" id="planDate" value="${S.date}" aria-label="Fecha de planificación">${btn("→", "date-step", 'data-step="1" aria-label="Periodo siguiente"')}${btn("Hoy", "today")}</div>`;
    let calendar =
      S.period === "day"
        ? taskTable(
            tasks.filter(
              (r) =>
                (r.data.start || r.data.end) <= S.date &&
                (r.data.end || r.data.start) >= S.date,
            ),
          )
        : `<div class="calendar">${list
            .map(
              ({ date, d }) =>
                `<section class="day ${date === today() ? "today" : ""} ${d.getMonth() !== base.getMonth() && S.period === "month" ? "other" : ""}"><header><span>${d.toLocaleDateString("es-MX", { weekday: "short" })}</span><strong>${d.getDate()}</strong></header>${tasks
                  .filter(
                    (r) =>
                      (r.data.start || r.data.end) <= date &&
                      (r.data.end || r.data.start) >= date,
                  )
                  .map((r) =>
                    btn(
                      `${esc(r.data.title)}<br><small>${esc(find(r.data.personId)?.data.title || r.data.owner || "Sin asignar")}</small>`,
                      "edit",
                      `data-id="${r.id}"`,
                      "cal-task",
                    ),
                  )
                  .join("")}</section>`,
            )
            .join("")}</div>`;
    return (
      heading(
        "Planificación conectada",
        "Una sola actividad, visible en el día, la semana y el mes.",
        btn("PDF del periodo", "pdf") +
          btn("+ Actividad", "new", 'data-kind="task"', "primary"),
      ) +
      bar +
      taskToolbar() +
      calendar +
      `<div class="notice spaced">${tasks.filter((r) => !r.data.start && !r.data.end).length} actividades sin fecha. Programa sus fechas desde la hoja de ruta para incorporarlas al calendario.</div>`
    );
  }
  function board() {
    return (
      heading(
        "Tablero de producción",
        "Arrastra una tarjeta para cambiar su estado o usa «Abrir» en cualquier dispositivo.",
        btn("+ Actividad", "new", 'data-kind="task"', "primary"),
      ) +
      taskToolbar() +
      `<div class="kanban">${S.boot.states
        .filter((s) => s !== "cancelado")
        .map((s) => {
          const rows = filteredTasks().filter((r) => r.data.status === s);
          return `<section class="lane" data-lane="${s}"><h3>${labels[s]} <span>${rows.length}</span></h3>${rows.map((r) => `<article class="task-card" draggable="${!corporateReader() && S.boot.user.role !== "supervisor"}" data-drag="${r.id}"><span class="unit-number">HR-${String(r.folio).padStart(4, "0")}</span><h3>${esc(r.data.title)}</h3><p>${esc(stageName(r.data.stage))}</p>${status(r.data.priority)}<p>${esc(r.data.blockReason || "")}</p><footer><small>${esc(find(r.data.personId)?.data.title || r.data.owner || "Sin asignar")}<br>${fmt(r.data.end)}</small>${btn("Abrir", "edit", `data-id="${r.id}"`)}</footer></article>`).join("")}</section>`;
        })
        .join("")}</div>`
    );
  }
  function purchaseStamp(value) {
    if (!value) return "Sin registro";
    return new Intl.DateTimeFormat("es-MX", {
      timeZone: "America/Mazatlan",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).format(new Date(value));
  }
  function purchasePDF(record) {
    if (!record.supervisor_signed || !record.approved_at || record.data.status==="cancelado") throw Error("Falta autorización vigente de Compras.");
    const doc = new window.jspdf.jsPDF({ unit: "mm", format: "letter" }),
      width = doc.internal.pageSize.getWidth(),
      left = 17;
    const d = record.data,
      folio = "MAT-" + String(record.folio).padStart(4, "0");
    const ink = [34, 39, 48],
      muted = [87, 94, 101];
    doc.setFont("helvetica", "bold");
    doc.setFontSize(12);
    doc.setTextColor(...ink);
    doc.text("CARLAB  /  AUTECO", left, 19);
    doc.setFontSize(12);
    doc.text(folio, width - left, 19, { align: "right" });
    doc.setDrawColor(198, 202, 207);
    doc.line(left, 24, width - left, 24);
    doc.setFontSize(22);
    doc.text("Solicitud de compra", left, 38);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    doc.text("Departamento de Compras", left, 45);
    let y = 56;
    function group(title, rows) {
      if (y > 224) {
        doc.addPage();
        y = 20;
      }
      doc.setFont("helvetica", "bold");
      doc.setFontSize(10);
      doc.setTextColor(...ink);
      doc.text(title, left, y);
      doc.autoTable({
        startY: y + 3,
        theme: "plain",
        margin: { left, right: left, top: 15, bottom: 19 },
        body: rows,
        columnStyles: {
          0: { cellWidth: 48, fontStyle: "bold", textColor: muted },
        },
        styles: {
          fontSize: 10,
          textColor: ink,
          cellPadding: { top: 2.4, bottom: 2.4, left: 2, right: 2 },
          overflow: "linebreak",
        },
        alternateRowStyles: { fillColor: [247, 248, 249] },
      });
      y = doc.lastAutoTable.finalY + 11;
    }
    group("Destino y suministro", [
      [
        "Proyecto / unidad",
        [record.project, record.unit].filter(Boolean).join(" / "),
      ],
      ["Actividad", record.task || "General de la unidad"],
      ["Tipo de solicitud", d.category==="refaccion"?"Refacción":d.category],
      ["Descripción", d.title],
      ["Cantidad solicitada", d.quantity + " " + (d.unit || "")],
      ["Fecha requerida", d.needed || "Sin fecha indicada"],
      ["Especificaciones", d.notes || "Sin observaciones."],
    ]);
    const approved = !!record.approved_at && d.status !== "cancelado";
    if(d.unitPrice!=null) group("Cotización en MXN",[["Proveedor",d.supplier],["Precio unitario",mxn(d.unitPrice)],["Importe",mxn(d.unitPrice*d.quantity)]]);
    group("Registro de la solicitud", [
      ["Solicitó", record.requester || "Sin nombre registrado"],
      ["Fecha y hora de solicitud", purchaseStamp(record.created_at)],
      [
        "Aprobación para Compras",
        d.status === "cancelado"
          ? "Cancelada"
          : approved
            ? "Aprobada"
            : "Pendiente de aprobación registrada",
      ],
      ["Aprobó", approved ? record.approved_name : "—"],
      [
        "Fecha y hora de aprobación",
        approved ? purchaseStamp(record.approved_at) : "—",
      ],
    ]);
    if (y > 226) { doc.addPage(); y=26; }
    doc.setFontSize(9);
    doc.setDrawColor(155);
    const step=(width-2*left)/3;
    ["Solicitante","Autorizó · nombre y firma","Compras · recibió"].forEach((label,n)=>{
      const x=left+n*step;
      doc.line(x,y+16,x+step-5,y+16);
      doc.text(label,x,y+22);
    });
    doc.text("Fecha y hora de recepción: ______________________",left,y+34);
    const pages = doc.internal.getNumberOfPages();
    for (let i = 1; i <= pages; i++) {
      doc.setPage(i);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8);
      doc.setTextColor(...muted);
      doc.text(
        "AUTECO  /  " + folio + "   ·   Hora local de Culiacán",
        left,
        269,
      );
      doc.text(i + " / " + pages, width - left, 269, { align: "right" });
    }
    doc.save("AUTECO_Solicitud_Compras_" + folio + ".pdf");
  }
  async function purchaseAction(action, id) {
    const receipt = await api("/purchases/" + id + (action==="purchase-pdf"?"?export=1":""));
    if (action === "purchase-pdf") {
      purchasePDF(receipt);
      return;
    }
    dialog(
      "Aprobar solicitud para Compras",
      formWrap(
        '<div class="field full"><strong>' +
          esc(receipt.data.title) +
          "</strong><p>" +
          esc(receipt.data.quantity) +
          " " +
          esc(receipt.data.unit) +
          " · " +
          esc(receipt.unit) +
          "</p><p>" + esc(receipt.data.category==="refaccion"?"Refacción":receipt.data.category) +
          " · " + esc(receipt.task || "General de la unidad") + "</p><p>Fecha requerida: " +
          esc(receipt.data.needed || "Sin fecha") + "</p><p>" + esc(receipt.data.notes || "Sin especificaciones adicionales.") +
          "</p><p>"+esc(quoteText(receipt.data))+"</p><p>Solicitó " +
          esc(receipt.requester || "Sin registro") +
          " el " +
          esc(purchaseStamp(receipt.created_at)) +
          ". Al confirmar quedarán registrados tu nombre y la hora de aprobación.</p></div>", "", true,
      ).replace(
        'class="primary">Guardar',
        'class="primary">Confirmar aprobación',
      ),
      async () =>
        api("/purchases/" + id + "/approve", {
          method: "POST",
          body: { version: receipt.version },
        }),
    );
  }

  function requestForPurchasing() {
    const projectId=S.projectId;
    plantForm("Nueva solicitud de compra",
      line(data().unit+" · "+data().title) +
      field("category","Tipo de solicitud","material",{items:[["material","Material"],["herramienta","Herramienta"],["refaccion","Refacción"]]})+
      field("title","Artículo o número de parte","",{required:true,full:true})+
      field("quantity","Cantidad",1,{type:"number",min:0.01,required:true})+
      field("unit","Unidad de medida","pieza",{required:true})+
      field("needed","Fecha requerida",today(),{type:"date",required:true})+
      field("taskId","Destino en hoja de ruta","",{items:taskOptions()})+
      field("notes","Especificación, medida y uso previsto","",{type:"textarea",full:true}),
      async fd=>{
        await api(S.boot.user.role==="compras"?"/buying-units/"+projectId+"/request":"/projects/"+projectId+"/records",{method:"POST",body:{kind:"material",data:Object.fromEntries(fd)}});
        S.buyFilter="pending";
      },"Enviar a autorización");
  }
  function requestControls(r){
    if(corporateReader())return btn("Consultar solicitud","edit",'data-id="'+esc(r.id)+'"',"small");
    if(!openUnit() || !canManageRequest()) return "";
    const attr='data-id="'+esc(r.id)+'"';
    return btn("Editar solicitud","buy-edit",attr,"small")+(S.boot.user.role==="admin"?btn("Eliminar solicitud","buy-remove",attr,"small"):"");
  }
  const mxn=value=>Number(value).toLocaleString("es-MX",{style:"currency",currency:"MXN"});
  function quoteText(d){
    return d.unitPrice==null ? "Por cotizar" : d.supplier+" · "+mxn(d.unitPrice)+" / "+d.unit+" · Importe "+mxn(d.unitPrice*d.quantity)+" MXN";
  }
  function buyerDesk(){
    const orders=S.view==="orders";
    const rows=records("material").filter(r=>orders ? r.supervisor_signed && r.data.status!=="cancelado" : r.data.supplier);
    return heading(orders?"Pedidos y entregas":"Proveedores y precios",orders?"Solicitudes autorizadas de la unidad seleccionada.":"Cotizaciones registradas para la unidad seleccionada.")+
      '<div class="ticket-grid">'+rows.map(r=>{
        const d=r.data;
        return '<article class="work-ticket"><header><small>MAT-'+esc(r.folio)+'</small>'+status(d.status)+'</header><h3>'+esc(d.title)+'</h3>'+line(quoteText(d))+
          (orders?line("Recibido: "+(d.received||0)+" de "+d.quantity+" "+d.unit)+(d.orderRef?line("Pedido "+d.orderRef+" · Entrega "+fmt(d.promised)):"")+
            (openUnit() && d.status==="autorizado"?btn("Registrar pedido","buyer-order",'data-id="'+esc(r.id)+'"',"primary"):""):"")+'</article>';
      }).join("")+'</div>'+(!rows.length?line(orders?"Sin solicitudes autorizadas para esta unidad.":"Todavía no hay precios registrados para esta unidad."):"");
  }
  const rqRole=()=>S.boot.user.role;
  const rqCanRequest=()=>["almacen","admin","produccion"].includes(rqRole())||S.boot.floorSupervisor;
  const rqStages={pendiente:"Por autorizar",autorizada:"Autorizada por pedir",pedida:"Pedido abierto",parcial:"Entrega parcial",recibida:"Recepción completa",existencia:"Cubierta en almacén","aclaración":"Requiere aclaración",rechazada:"Compra rechazada",retirada:"Partida retirada"};
  const rqActions={amend:"Corrigió cantidad",withdraw:"Retiró partida",offer:"Cotizó",authorize:"Autorizó",order:"Registró pedido",receive:"Recibió",issue:"Surtió",return:"Registró devolución",reject:"Rechazó",clarify:"Pidió aclaración",resubmit:"Respondió aclaración"};
  const qrAttr=(kind,id)=>'data-kind="'+esc(kind)+'" data-id="'+esc(id)+'"';
  function qrLink(kind,id){
    const url=new URL("/auteco.html",location.origin);url.searchParams.set("almacenqr",kind+":"+id);return url.href;
  }
  function drawLabel(doc,kind,id,x,y,width){
    const qr=window.qrcode(0,"M");qr.addData(qrLink(kind,id));qr.make();
    const count=qr.getModuleCount(),step=width/(count+8);
    doc.setFillColor(255,255,255);doc.rect(x,y,width,width,"F");doc.setFillColor(15,25,30);
    for(let r=0;r<count;r++)for(let c=0;c<count;c++)if(qr.isDark(r,c))doc.rect(x+(c+4)*step,y+(r+4)*step,step+.012,step+.012,"F");
  }
  function qrEntries(){
    const p=S.procurement;if(!p)return [];
    const names=new Map(p.items.map(i=>[i.id,i.name]));
    return [...p.items.map(i=>({kind:"item",id:i.id,title:i.name,detail:i.category+" · "+i.unit})),
      ...(p.tags||[]).map(t=>({kind:"tool",id:t.id,title:"H-"+t.number+" · "+names.get(t.item),detail:t.holder||"Disponible"})),
      ...p.tasks.map(t=>({kind:"task",id:t.id,title:"HR-"+t.folio+" · "+t.title,detail:S.boot.projects.find(p=>p.id===t.project_id)?.data.unit||""})),
      ...p.requests.map(r=>({kind:"order",id:r.id,title:"RQ-"+r.folio+" · "+r.data.unit,detail:r.data.area}))];
  }
  function printTag(entry){
    const doc=new window.jspdf.jsPDF({unit:"mm",format:[70,85]});
    doc.setFontSize(10);doc.text("AUTECO   /   ALMACÉN",35,9,{align:"center"});
    drawLabel(doc,entry.kind,entry.id,12,12,46);
    doc.setFontSize(12);doc.text(doc.splitTextToSize(entry.title,62).slice(0,2),35,65,{align:"center"});
    doc.setFontSize(9);doc.text(doc.splitTextToSize(entry.kind==="tool"?"Herramienta individual":entry.detail,62).slice(0,1),35,80,{align:"center"});
    doc.save("AUTECO_etiqueta_"+entry.kind+"_"+entry.id+".pdf");
  }
  const photoInputs=()=>'<fieldset class="wh-photo"><legend>Foto opcional</legend><label>Tomar foto<input type="file" name="cameraPhoto" accept="image/*" capture="environment"></label><label>Elegir de galería<input type="file" name="galleryPhoto" accept="image/*"></label><img hidden alt="Foto seleccionada"></fieldset>';
  async function photoPayload(fd){
    const file=[fd.get("cameraPhoto"),fd.get("galleryPhoto")].find(f=>f?.size);
    if(!file)return undefined;
    if(file.size>25*1024*1024)throw Error("Selecciona una imagen menor a 25 MB.");
    const url=URL.createObjectURL(file);
    try{
      const img=new Image();img.src=url;await img.decode();
      const scale=Math.min(1,1600/Math.max(img.width,img.height)),c=document.createElement("canvas");
      c.width=Math.max(1,Math.round(img.width*scale));c.height=Math.max(1,Math.round(img.height*scale));
      const g=c.getContext("2d");g.fillStyle="white";g.fillRect(0,0,c.width,c.height);g.drawImage(img,0,0,c.width,c.height);
      return c.toDataURL("image/jpeg",.78).split(",")[1];
    }catch{throw Error("No se pudo leer la foto. Elige una imagen JPG o PNG.");}finally{URL.revokeObjectURL(url);}
  }
  const photoButton=(id,label="Ver foto")=>id?btn(label,"wh-photo",'data-id="'+esc(id)+'"',"small"):"";
  let scanSession=null;
  function stopScanner(){
    if(!scanSession)return;
    clearTimeout(scanSession.timer);scanSession.stream?.getTracks().forEach(t=>t.stop());scanSession=null;
  }
  function qrPicker(mode,taskId=""){
    const all=qrEntries().filter(e=>!taskId||["item","tool"].includes(e.kind));
    const choices=needle=>all.filter(e=>foldText(e.title+" "+e.detail+" "+e.id).includes(foldText(needle))).slice(0,60)
      .map(e=>btn(esc(e.title)+"<small>"+esc(e.detail)+"</small>","wh-open",qrAttr(e.kind,e.id)+' data-task="'+esc(taskId)+'"')).join("")||line("Sin coincidencias.");
    dialog(taskId?"Seleccionar artículo para surtir":"Buscar o escanear",'<div class="wh-reader" id="whReader" hidden><video playsinline muted></video><p role="status"></p></div>'+
      btn("Activar cámara","wh-camera",'data-task="'+esc(taskId)+'"',"primary")+
      '<label class="field">Buscar por nombre, folio o código<input type="search" id="whLookup" autocomplete="off"></label><div class="wh-choices" id="whChoices">'+choices("")+'</div>');
    $("#whLookup").oninput=e=>{$("#whChoices").innerHTML=choices(e.target.value);};
    if(mode==="scan")startScanner(taskId);
  }
  async function startScanner(taskId){
    stopScanner();const session={};scanSession=session;
    const panel=$("#whReader"),video=panel.querySelector("video"),msg=panel.querySelector("p");
    panel.hidden=false;msg.textContent="Centra la etiqueta QR dentro de la cámara.";
    try{
      const stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:"environment"}},audio:false});
      if(session!==scanSession||!$("#editor").open||!video.isConnected){stream.getTracks().forEach(t=>t.stop());return;}
      session.stream=stream;video.srcObject=stream;await video.play();
      const c=document.createElement("canvas"),g=c.getContext("2d",{willReadFrequently:true});
      const frame=()=>{
        if(session!==scanSession)return;
        if(!$("#editor").open||!video.isConnected){stopScanner();return;}
        if(video.readyState>=2 && video.videoWidth){
          c.width=Math.min(720,video.videoWidth);c.height=Math.round(c.width*video.videoHeight/video.videoWidth);
          g.drawImage(video,0,0,c.width,c.height);
          const raw=window.jsQR(g.getImageData(0,0,c.width,c.height).data,c.width,c.height)?.data;
          if(raw){
            let key;try{const u=new URL(raw);if(u.origin===location.origin && u.pathname==="/auteco.html")key=u.searchParams.get("almacenqr");}catch{}
            const e=qrEntries().find(e=>key===e.kind+":"+e.id);
            if(e && (!taskId||["item","tool"].includes(e.kind))){
              try{openStockRecord(e,taskId);return;}catch(err){msg.textContent=err.message;}
            }else msg.textContent="Etiqueta fuera de esta selección. Prueba con otra o busca por nombre.";
          }
        }
        session.timer=setTimeout(frame,160);
      };frame();
    }catch{if(session===scanSession){stopScanner();msg.textContent="Cámara no disponible. Puedes buscar abajo o habilitar el permiso de cámara.";}}
  }
  function openStockRecord(e,taskId=""){
    const p=S.procurement,t=p.tags?.find(t=>t.id===e.id),id=t?.item||e.id,item=p.items.find(i=>i.id===id);
    const entries=p.requests.flatMap(r=>r.data.lines.map(l=>({r,l}))).filter(({r,l})=>
      e.kind==="order"?r.id===e.id:e.kind==="task"?r.data.taskId===e.id:l.item===id&&(!taskId||r.data.taskId===taskId));
    if(taskId && !entries.some(({l})=>l.reserved>0))throw Error("Ese artículo no tiene surtido pendiente en la hoja seleccionada.");
    const attr=qrAttr(e.kind,e.id),isStore=rqRole()==="almacen",manager=isStore||canManageRequest();
    let content=line(e.detail)+btn("Descargar etiqueta QR","wh-label",attr);
    if(e.kind==="task")content+=btn("Escanear artículo para esta hoja","wh-scan",'data-task="'+esc(e.id)+'"',"primary")+btn("Elegir artículo manualmente","wh-search",'data-task="'+esc(e.id)+'"');
    if(e.kind==="item"){
      content+=line("Existencia "+item.balance+" · Reservado "+item.reserved+" · Disponible "+Number((item.balance-item.reserved).toFixed(3))+" "+item.unit);
      if(manager){
        content+=btn("Solicitar más","rq-new",'data-item="'+esc(id)+'"')+btn("Agregar foto","wh-addphoto",attr);
        if(S.warehouse)content+=btn("Entrada a inventario","stock-in",'data-id="'+esc(id)+'"');
        if(item.category==="Herramienta")content+=btn("Identificar una pieza","wh-enroll",attr);
      }
      content+=(p.photos||[]).filter(f=>f.subject_id===id).map(f=>photoButton(f.id)).join("");
      content+=(p.tags||[]).filter(t=>t.item===id).map(t=>btn("H-"+t.number+" · "+esc(t.holder||"Disponible"),"wh-open",qrAttr("tool",t.id))).join("");
    }
    if(t){
      content+=line("Responsable: "+(t.holder||"En almacén"));
      if(isStore&&!t.request_id)content+=btn(t.holder?"Recibir devolución":"Prestar herramienta","wh-loan",attr,"primary");
      content+=(t.history||[]).map(h=>line(stamp(h.at)+" · "+h.action+(h.request?" · RQ-"+h.request:"")+" · "+h.holder+" · "+h.condition)+photoButton(h.photo)).join("");
    }
    let printed=false;
    for(const {r,l} of entries){
      const data='data-rq="'+esc(r.id)+'" data-line="'+esc(l.id)+'"'+(t?' data-tag="'+esc(t.id)+'"':"");
      content+='<section class="rq-entry">'+line("RQ-"+r.folio+" · "+l.name+" · "+(rqStages[l.stage]||l.stage))+(r.fulfillment?line(r.fulfillment):"")+line("Reservado "+l.reserved+" · Surtido "+l.issued+" · "+l.unit);
      if(l.promised && l.quote && l.received<l.quote.ordered)content+=line("Pendiente del proveedor: "+Number((l.quote.ordered-l.received).toFixed(3))+" "+l.unit+" · Entrega "+fmt(l.promised));
      if(isStore){
        if(l.reserved>0 && !t?.holder)content+=btn("Surtir a planta","rq-issue",data,"primary");
        if(l.issued>l.returned && (!t||t.line_id===l.id))content+=btn("Registrar devolución","rq-return",data);
        if(["pedida","parcial"].includes(l.stage))content+=btn("Recibir completo","rq-receive",data+' data-full="1"',"primary")+btn("Recepción parcial o daño","rq-receive",data);
      }
      if(rqRole()==="compras" && l.stage==="pendiente")content+=btn("Revisar y autorizar","rq-authorize",data);
      if(rqRole()==="compras" && l.stage==="autorizada")content+=btn("Registrar pedido","rq-order",data);
      if(e.kind==="order"&&!printed){content+=btn("Imprimir orden","rq-print",data);printed=true;}
      content+='</section>';
    }
    dialog(esc(e.title),'<div class="wh-record">'+content+'</div>');
  }
  async function whAction(action,b){
    if(action==="sheet"){
      const rows=qrEntries().filter(e=>["item","tool"].includes(e.kind));
      if(!rows.length)throw Error("Registra un artículo para generar etiquetas.");
      const doc=new window.jspdf.jsPDF({unit:"mm",format:"letter"});
      rows.forEach((e,i)=>{
        if(i&&i%8===0)doc.addPage();
        const x=8+(i%2)*101,y=8+(Math.floor(i/2)%4)*65;
        doc.setDrawColor(202,211,207);doc.rect(x,y,98,61);drawLabel(doc,e.kind,e.id,x+2,y+9,43);
        doc.setFontSize(9);doc.text("AUTECO / ALMACÉN",x+46,y+12);
        doc.setFontSize(10);doc.text(doc.splitTextToSize(e.title,47).slice(0,5),x+46,y+21);
        doc.setFontSize(8);doc.text(doc.splitTextToSize(e.kind==="tool"?"Herramienta individual":e.detail,47).slice(0,2),x+46,y+52);
      });doc.save("AUTECO_etiquetas_almacen.pdf");return;
    }
    if(action==="tools"){
      const entries=qrEntries().filter(e=>e.kind==="tool"||e.kind==="item"&&S.procurement.items.find(i=>i.id===e.id)?.category==="Herramienta");
      dialog("Préstamos y devoluciones",entries.length?entries.map(e=>btn(esc(e.title)+" · "+esc(e.detail),"wh-open",qrAttr(e.kind,e.id))).join(""):line("Da de alta una herramienta en Inventario y altas."));return;
    }
    if(action==="scan"||action==="search"){qrPicker(action,b.dataset.task);return;}
    if(action==="camera"){await startScanner(b.dataset.task);return;}
    if(action==="photo"){
      const url=URL.createObjectURL(await api("/procurement/photo/"+b.dataset.id,{binary:true}));
      dialog("Evidencia fotográfica",'<img class="wh-picture" alt="Evidencia de planta" src="'+esc(url)+'">');closeDialog.url=url;return;
    }
    const e=qrEntries().find(e=>e.id===b.dataset.id&&e.kind===b.dataset.kind);
    if(!e)throw Error("Actualiza para consultar esta etiqueta.");
    if(action==="open"){openStockRecord(e,b.dataset.task);return;}
    if(action==="label"){printTag(e);return;}
    if(action==="enroll"){const tagKey=crypto.randomUUID();plantForm("Identificar una pieza",line(e.title)+line("Asigna una etiqueta a una pieza física presente en almacén."),async()=>{const t=await api("/procurement/item/"+e.id+"/tag",{method:"POST",body:{id:tagKey}});printTag({kind:"tool",id:t.id,title:"H-"+t.number+" · "+e.title,detail:"Herramienta individual"});},"Crear y descargar etiqueta",true);return;}
    if(action==="addphoto"){plantForm("Foto del artículo",line(e.title)+photoInputs(),async fd=>api("/procurement/item/"+e.id+"/photo",{method:"POST",body:{photo:await photoPayload(fd)}}),"Guardar foto",true);return;}
    if(action==="loan"){
      const t=S.procurement.tags.find(t=>t.id===e.id),title=t.holder?"Recibir devolución":"Prestar herramienta";
      plantForm(title,line(e.title)+(t.holder?line(t.holder):field("holder","Responsable","",{required:true}))+field("condition","Estado físico","",{required:true})+photoInputs(),
        async fd=>api("/procurement/tool/"+e.id+"/move",{method:"POST",body:{action:t.holder?"back":"loan",version:t.version,condition:fd.get("condition"),holder:fd.get("holder"),photo:await photoPayload(fd)}}),title,true);
    }
  }
  function procurementView(){
    const warehouse=S.view==="warehouse",buyer=rqRole()==="compras",prices=S.view==="prices";
    const entries=S.procurement.requests.flatMap(r=>r.data.lines.map(l=>({r,l})));
    const lanes=warehouse?[["supply","Por surtir",l=>l.reserved>0],["incoming","Por recibir",l=>["pedida","parcial"].includes(l.stage)],["loans","Herramientas en préstamo",l=>l.category==="Herramienta"&&l.issued>l.returned],["low","Bajo mínimo",()=>false]]:
      [["pending","Por autorizar",l=>l.stage==="pendiente"],["ready","Autorizadas por pedir",l=>l.stage==="autorizada"],["follow","En seguimiento",l=>["pedida","parcial"].includes(l.stage)]];
    if(!warehouse)lanes.push(["late","Entregas atrasadas",l=>l.promised && l.promised<today() && ["parcial","pedida"].includes(l.stage)]);
    const filter=S.rqFilter?.view===S.view?S.rqFilter.key:(S.view==="orders"?"follow":"all");
    const active=lanes.find(lane=>lane[0]===filter);
    const low=(S.warehouse?.items||[]).filter(i=>restock(i).needed);
    const headingText=warehouse?"Almacén de planta":prices?"Proveedores y precios":S.view==="orders"?"Pedidos y entregas":"Requisiciones de planta";
    const looseLoans=(S.procurement.tags||[]).filter(t=>t.holder&&!t.request_id);
    const supplied=S.procurement.requests.filter(r=>r.fulfillment==="Surtida a planta");
    const suppliedButton=!prices?btn("Órdenes surtidas · "+supplied.length,"rq-filter",'data-key="supplied" aria-pressed="'+(filter==="supplied")+'"',filter==="supplied"?"primary":""):"";
    const closed=S.procurement.requests.filter(r=>r.fulfillment==="Cerrada · recibida en almacén");
    const closedButton=btn("Reposiciones cerradas · "+closed.length,"rq-filter",'data-key="closed" aria-pressed="'+(filter==="closed")+'"',filter==="closed"?"primary":"");
    const toolbar=prices?"":'<div class="toolbar">'+btn("Todas · "+entries.length,"rq-filter",'data-key="all" aria-pressed="'+(filter==="all")+'"')+
      suppliedButton+closedButton+lanes.map(([key,label,match])=>btn(label+" · "+(key==="low"?low.length:entries.filter(e=>match(e.l)).length+(key==="loans"?looseLoans.length:0)),"rq-filter",'data-key="'+key+'" aria-pressed="'+(filter===key)+'"',filter===key?"primary":"")).join("")+'</div>';
    const urgent=l=>l.promised && l.promised<today() && ["parcial","pedida"].includes(l.stage);
    const shortcuts='<div class="wh-launch">'+btn("Escanear QR","wh-scan","","primary")+btn("Buscar artículo, herramienta o folio","wh-search")+
      (warehouse?btn("Recibir pedido","rq-filter",'data-key="incoming"')+btn("Surtir a planta","rq-filter",'data-key="supply"')+btn("Préstamos y devoluciones","wh-tools")+btn("Imprimir etiquetas","wh-sheet"):"")+'</div>';
    const head=shortcuts+heading(headingText,prices?"Cotizaciones autorizadas en MXN por artículo y presentación.":"Requisiciones de todas las unidades.",(rqCanRequest()?btn("Nueva requisición","rq-new","","primary"):"")+(warehouse&&rqCanRequest()?btn("Alta de artículo","stock-new"):""));
    if(!prices && ["supplied","closed"].includes(filter)){
      const replenished=filter==="closed";
      const cards=(replenished?closed:supplied).map(r=>{
        const deliveries=r.data.lines.flatMap(l=>(l.history||[]).filter(e=>e.action===(replenished?"receive":"issue"))).sort((a,b)=>String(b.at).localeCompare(String(a.at)));
        const last=deliveries[0],attr='data-rq="'+esc(r.id)+'"';
        return '<article class="work-ticket"><header><small>RQ-'+esc(r.folio)+' · '+esc(r.data.unit)+'</small>'+status(r.fulfillment)+'</header><h3>'+esc(r.data.area)+'</h3>'+
          (last?line((replenished?"Última recepción · ":"Último surtido · ")+purchaseStamp(last.at)+" · "+last.actor):"")+
          r.data.lines.filter(l=>l.stage!=="retirada").map(l=>line(l.name+" · "+(replenished?l.received:l.issued)+" de "+(replenished?l.quote?.ordered??l.requested:l.requested)+" "+l.unit)).join("")+
          '<footer>'+btn("Ver detalle","wh-open",qrAttr("order",r.id))+btn("Imprimir orden","rq-print",attr)+btn("Descargar orden PDF","rq-pdf",attr)+'</footer></article>';
      }).join("");
      return head+toolbar+'<div class="ticket-grid">'+cards+'</div>'+(!cards?line(replenished?"Aún no hay reposiciones cerradas.":"Aún no hay órdenes surtidas por completo a planta."):"");
    }
    if(filter==="low" && warehouse)return head+toolbar+(low.map(i=>line(i.name+" · Disponible "+(i.balance-i.reserved)+" "+i.unit+" · "+needText(i))).join("")||line("Sin artículos bajo mínimo."));
    const directCards=warehouse&&filter==="loans"?looseLoans.map(t=>btn("H-"+esc(t.number)+" · "+esc(t.holder),"wh-open",qrAttr("tool",t.id))).join(""):"";
    const displayedRequests=new Set();
    const cards=directCards+entries.filter(({l})=>prices?!!l.quote:!active||active[2](l)).map(({r,l})=>{
      const attr='data-rq="'+esc(r.id)+'" data-line="'+esc(l.id)+'"',button=(name,action)=>btn(name,"rq-"+action,attr,"small");
      const q=l.quote,buttons=[];
      if(canManageRequest() && !l.issued && !l.received && !l.orderRef && l.stage!=="retirada")buttons.push(button("Editar cantidad","amend"),button("Retirar partida","withdraw"));
      if(buyer && l.stage==="pendiente")buttons.push(button("Agregar cotización","offer"));
      if(buyer && ["pendiente","autorizada"].includes(l.stage)){
        buttons.push(button(q?"Revisar autorización":l.options?.length?"Revisar y autorizar cotización":"Cotizar y autorizar","authorize"),button("Pedir aclaración","clarify"),button("Rechazar compra","reject"));
      }
      if(buyer && l.stage==="autorizada")buttons.push(button("Registrar pedido","order"));
      if((buyer || rqCanRequest()) && !displayedRequests.has(r.id))buttons.push(button("Imprimir orden","print"),button("Descargar orden PDF","pdf"));
      if(r.data.photo)buttons.push(photoButton(r.data.photo,"Foto de solicitud"));
      if(r.data.attachment)buttons.push(button("Descargar cotización","attachment"));
      if(rqCanRequest() && l.stage==="aclaración")buttons.push(button("Responder aclaración","resubmit"));
      if(rqRole()==="almacen"){
        if(["pedida","parcial"].includes(l.stage))buttons.push(btn("Recibir completo","rq-receive",attr+' data-full="1"',"primary"),button("Recepción parcial o daño","receive"));
        if(l.reserved>0)buttons.push(button(l.category==="Herramienta"?"Entregar en préstamo":"Surtir a planta","issue"));
        if(l.issued>l.returned)buttons.push(button("Registrar devolución","return"));
      }
      if(S.boot.user.role==="admin" && !displayedRequests.has(r.id)){
        buttons.push(button("Eliminar requisición RQ-"+r.folio,"remove"));
      }
      displayedRequests.add(r.id);
      return '<article class="work-ticket"><header><small>RQ-'+esc(r.folio)+' · '+esc(r.data.unit)+'</small>'+status(rqStages[l.stage]||l.stage)+(r.fulfillment?status(r.fulfillment):'')+'</header><h3>'+esc(l.name)+'</h3>'+
        (urgent(l)?line("Entrega atrasada · "+fmt(l.promised)):"")+
        line((r.data.replenishment?"Reposición · ":"")+r.data.area+" · Requerido "+fmt(r.data.needed))+
        line("Solicitado "+l.requested+" "+l.unit+" · Reservado "+l.reserved+" · Faltante inicial "+l.shortage)+
        (r.data.taskId?line("Hoja de ruta · "+(S.procurement.tasks.find(t=>t.id===r.data.taskId)?.title||"Actividad vinculada")):"")+
        line("Recibido "+l.received+" · Surtido "+l.issued+" · Devuelto "+l.returned)+
        (q?line(q.supplier+" · "+q.packs+" presentaciones de "+q.pack+" · "+mxn(q.price)+" por presentación · Total "+mxn(q.total)):"")+
        (l.orderRef?line(l.orderRef+" · Entrega "+fmt(l.promised)+" · Pendiente "+Number((q.ordered-l.received).toFixed(3))+" "+l.unit):"")+
        (l.options?.length?'<details><summary>Comparar cotizaciones · '+l.options.length+'</summary>'+l.options.map((o,i)=>line(o.supplier+" · "+o.packs+" × "+o.pack+" "+l.unit+" · "+mxn(o.total)+" MXN")+(buyer&&l.stage==="pendiente"?btn("Usar esta cotización","rq-authorize",attr+' data-offer="'+i+'"'):"")).join("")+'</details>':"")+
        '<details><summary>Detalle e historial</summary>'+line("Solicitó "+r.requester+" · "+purchaseStamp(r.created_at))+
        (r.data.taskId?line("Hoja de ruta · "+(S.procurement.tasks.find(t=>t.id===r.data.taskId)?.title||r.data.taskId)):"")+
        (l.history||[]).map(h=>line(purchaseStamp(h.at)+" · "+h.actor+" · "+rqActions[h.action]+(h.quantity!=null?" · "+h.quantity+" "+l.unit:"")+(h.note?" · "+h.note:""))+photoButton(h.photo)).join("")+'</details><footer>'+buttons.join("")+'</footer></article>';
    }).join("");
    const previous=warehouse && S.procurement.legacyOrders?.length?'<details class="panel"><summary>Solicitudes individuales autorizadas · '+S.procurement.legacyOrders.length+'</summary>'+S.procurement.legacyOrders.map(o=>'<p>'+esc("MAT-"+o.folio+" · "+o.unit+" · "+o.title)+" "+btn("Abrir PDF para imprimir","purchase-pdf",'data-id="'+esc(o.id)+'"',"small")+'</p>').join("")+'</details>':"";
    return head+toolbar+'<div class="ticket-grid">'+cards+'</div>'+(!cards?line("Sin partidas en esta bandeja."):"")+previous;
  }
  function procurementPDF(r,printTab=null){
    const doc=new window.jspdf.jsPDF({unit:"mm",format:"letter"}),lines=r.data.lines;
    const approved=lines.filter(l=>l.quote);
    const pending=lines.some(l=>["pendiente","aclaración"].includes(l.stage));
    const state=pending?(approved.length?"AUTORIZACIÓN PARCIAL":"PENDIENTE DE AUTORIZACIÓN"):
      approved.length?(lines.some(l=>l.stage==="rechazada")?"AUTORIZADA CON PARTIDAS RECHAZADAS":"AUTORIZADA"):
      lines.every(l=>l.stage==="existencia")?"CUBIERTA EN ALMACÉN":lines.every(l=>l.stage==="retirada")?"REQUISICIÓN RETIRADA":"SIN COMPRA AUTORIZADA";
    if(r.id)drawLabel(doc,"order",r.id,173,6,32);
    doc.setFontSize(18);doc.text("AUTECO | Orden de compra",14,17);
    doc.setFontSize(11);doc.text(state,14,26);
    if(r.fulfillment)doc.text(r.fulfillment,14,33);
    doc.autoTable({startY:40,body:[["Requisición","RQ-"+r.folio,r.data.unit],["Área",r.data.area,"Requerida "+fmt(r.data.needed)],["Solicitó",r.requester,purchaseStamp(r.created_at)]]});
    doc.autoTable({head:[["Artículo","Solicitado","Estado de la partida"]],body:lines.map(l=>[l.name,l.requested+" "+l.unit,l.quote?"Autorizada":l.stage==="pendiente"?"Pendiente de autorización":rqStages[l.stage]||l.stage])});
    if(approved.length){
      doc.autoTable({head:[["Artículo / proveedor","Presentación","Costo","Importe autorizado"]],body:approved.map(l=>{
        const q=l.quote;return [l.name+"\n"+q.supplier+(l.orderRef?"\nPedido "+l.orderRef:""),q.packs+" × "+q.pack+" "+l.unit,mxn(q.price),mxn(q.total)];
      })});
      doc.autoTable({head:[["Partida","Descuento","Flete","IVA","Autorizó / fecha"]],body:approved.map(l=>[l.name,mxn(l.quote.discount),mxn(l.quote.freight),mxn(l.quote.iva),l.quote.actor+"\n"+purchaseStamp(l.quote.at)])});
    }
    let y=doc.lastAutoTable.finalY+12;if(y>230){doc.addPage();y=25;}
    doc.setFontSize(10);
    doc.text(approved.length?"Total autorizado: "+mxn(approved.reduce((sum,l)=>sum+l.quote.total,0))+" MXN":"Sin importe autorizado por Compras.",14,y);
    doc.text("___________________      ___________________      ___________________",14,y+20);
    doc.text("Solicitante                         Compras                               Almacén",14,y+26);
    for(let page=1;page<=doc.getNumberOfPages();page++){
      doc.setPage(page);doc.setFontSize(8);
      doc.text("RQ-"+r.folio+"   |   "+state,14,274);
    }
    if(printTab){
      doc.autoPrint();
      const url=URL.createObjectURL(doc.output("blob"));
      printTab.location.replace(url);setTimeout(()=>URL.revokeObjectURL(url),300000);
    }else doc.save("AUTECO_RQ-"+r.folio+".pdf");
  }
  async function procurementAction(action,b){
    if(action==="pdf"||action==="print"){
      const tab=action==="print"?window.open("about:blank","_blank"):null;
      if(tab)tab.opener=null;
      try{procurementPDF(await api("/procurement/"+encodeURIComponent(b.dataset.rq)+"/pdf"),tab);}
      catch(error){tab?.close();throw error;}
      return;
    }
    if(action==="filter"){S.rqFilter={view:S.view,key:b.dataset.key};render();return;}
    const ctx=productionDesk()?(action==="new"?(S.productionForm=await api("/procurement")):S.productionForm):S.procurement||(S.procurement=await api("/procurement"));
    const stockOptions=[["","Selecciona artículo"],...ctx.items.map(i=>[i.id,i.category+" · "+i.name+" · "+i.unit+" · disponibles "+Number((i.balance-i.reserved).toFixed(3))])];
    const row=()=>'<section class="rq-entry" data-rq-row><div class="rq-entry-head"><strong>Partida</strong>'+btn("Quitar","rq-drop","","small")+'</div>'+
      field("item","Artículo del almacén","",{items:[...stockOptions.slice(0,1),["NEW","＋ Artículo fuera de catálogo"],...stockOptions.slice(1)],required:true})+
      '<fieldset data-rq-custom hidden disabled>'+field("newCategory","Tipo","Insumo",{items:[["Insumo","Material o insumo"],"Herramienta","Refacción"]})+field("newName","Nombre, medida o número de parte","",{required:true})+field("newUnit","Unidad de medida","pieza",{required:true})+'<small class="field full">Al enviar, el artículo se agrega al catálogo con existencia inicial de cero. Si ya existe, se usa su ficha.</small></fieldset>'+
      field("quantity","Cantidad solicitada","",{type:"number",step:1,min:1,required:true})+
      '<details class="rq-terms"><summary>Agregar precios del proveedor</summary>'+field("supplier","Proveedor","")+field("pack","Unidades por presentación",1,{type:"number",step:1,min:1})+
      field("packs","Presentaciones cotizadas","",{type:"number",step:1,min:1})+field("price","Precio por presentación · MXN","",{type:"number",step:1,min:0})+
      field("discount","Descuento · MXN",0,{type:"number",step:1,min:0})+field("freight","Flete · MXN",0,{type:"number",step:1,min:0})+field("tax","IVA (%)",0,{type:"number",step:1,min:0,max:100})+
      field("note","Motivo si la cantidad cotizada difiere","")+'</details></section>';
    if(action==="add"){document.querySelector("#rqRows").insertAdjacentHTML("beforeend",row());return;}
    if(action==="drop"){if(document.querySelectorAll("[data-rq-row]").length>1)b.closest("[data-rq-row]").remove();return;}
    if(action==="new"){
      const shiftTask=productionDesk()?S.boot.shift.rows.find(t=>t.id===b.dataset.task):null;
      if(productionDesk()&&!shiftTask)throw Error("Selecciona una actividad de hoy.");
      const key=crypto.randomUUID();
      const pending=ctx.requests.flatMap(r=>r.data.lines.filter(l=>["pendiente","autorizada","pedida","parcial"].includes(l.stage)).map(l=>"RQ-"+r.folio+" · "+l.name+" · "+r.data.unit+" · "+rqStages[l.stage]+(l.promised?" · "+fmt(l.promised):"")));
      plantForm("Nueva requisición",field("purpose","Destino del material","actividad",{items:[["actividad","Reservar para uso en planta"],["reposición","Reponer existencias de almacén"]]})+field("projectId","Unidad",S.projectId||"",{items:[...(shiftTask?[[shiftTask.project_id,shiftTask.unit]]:[["","Planta general"]]),...S.boot.projects.filter(p=>!["archivado","liberado"].includes(p.data.status)).map(p=>[p.id,p.data.unit])]})+
        field("taskId","Hoja de ruta","",{items:[["","Sin hoja de ruta"],...ctx.tasks.map(t=>[t.id,(S.boot.projects.find(p=>p.id===t.project_id)?.data.unit||"")+" · "+t.title])]})+
        field("area","Área de destino","",{required:true})+field("needed","Fecha requerida",today(),{type:"date",required:true})+
        '<details><summary>Requisiciones y pedidos abiertos · '+pending.length+'</summary>'+pending.map(line).join("")+'</details><div class="field full" id="rqRows">'+row()+'</div>' +btn("Agregar partida","rq-add")+
        '<label class="field full">Cotización del proveedor (opcional)<input type="file" name="quoteFile" accept=".pdf,.jpg,.jpeg,.png"><small>PDF, JPG o PNG · Hasta 4 MB por requisición.</small></label>'+photoInputs(),
        async fd=>{
          const lines=Array.from(document.querySelectorAll("#rqRows [data-rq-row]"),el=>{
            const val=k=>el.querySelector('[name="'+k+'"]').value.trim();
            const item=val("item"),line={quantity:val("quantity")};
            if(item==="NEW")line.newItem={name:val("newName"),category:val("newCategory"),unit:val("newUnit")};
            else line.item=item;
            if(val("supplier")||val("price")||val("packs"))line.offer=Object.fromEntries(["supplier","pack","packs","price","discount","freight","tax","note"].map(k=>[k,val(k)]));
            return line;
          });
          const f=fd.get("quoteFile");let attachment;
          if(f?.name){
            if(f.size>4194304)throw Error("La cotización supera los 4 MB.");
            const base64=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result.split(",")[1]);reader.onerror=()=>reject(Error("No se pudo leer la cotización."));reader.readAsDataURL(f);});
            attachment={name:f.name,base64};
          }
          const created=await api("/procurement",{method:"POST",body:{id:key,purpose:fd.get("purpose"),projectId:fd.get("projectId"),taskId:fd.get("taskId"),needed:fd.get("needed"),area:fd.get("area"),lines,attachment,photo:await photoPayload(fd)}});
          return ()=>dialog("Requisición RQ-"+esc(created.folio),line(created.data.area+" · "+created.data.unit)+
            line(created.data.lines.some(l=>l.stage==="pendiente")?"Pendiente de autorización de Compras.":"Solicitud cubierta en almacén.")+
            btn("Descargar orden PDF","rq-pdf",'data-rq="'+esc(created.id)+'"',"primary"));
        },"Enviar requisición",true);
      const form=document.querySelector("#editForm"), unit=form.elements.projectId,task=form.elements.taskId;
      form.addEventListener("change",event=>{
        if(event.target.name!=="item")return;
        const custom=event.target.closest("[data-rq-row]").querySelector("[data-rq-custom]");
        custom.hidden=custom.disabled=event.target.value!=="NEW";
      });
      const refreshTasks=()=>{task.innerHTML=options([["","Sin hoja de ruta"],...ctx.tasks.filter(t=>t.project_id===unit.value && (!shiftTask||t.id===shiftTask.id)).map(t=>[t.id,t.title])],"");};
      unit.addEventListener("change",refreshTasks);refreshTasks();
      if(shiftTask){task.value=shiftTask.id;form.elements.area.value=shiftTask.station;}
      if(b.dataset.task){const r=find(b.dataset.task);if(r){task.value=r.id;form.elements.area.value=r.data.station||stageName(r.data.stage);}}
      if(b.dataset.item)form.querySelector('[name="item"]').value=b.dataset.item;
      return;
    }
    const r=ctx.requests.find(r=>r.id===b.dataset.rq),l=r?.data.lines.find(l=>l.id===b.dataset.line);
    if(!l)return;
    if(action==="remove"){
      if(S.boot.user.role!=="admin")return;
      plantForm("Eliminar requisición RQ-"+r.folio,line(r.data.unit+" · "+r.data.area)+
        line("Se eliminará el folio completo con "+r.data.lines.length+" partida(s). Las reservas pendientes quedarán disponibles en almacén.")+
        r.data.lines.map(item=>line(item.name+" · "+item.requested+" "+item.unit)).join(""),
        ()=>api("/procurement/"+encodeURIComponent(r.id)+"/remove",{method:"POST",body:{version:r.version}}),"Confirmar eliminación",true);
      return;
    }
    if(action==="attachment"){
      const blob=await api("/procurement/"+r.id+"/attachment",{binary:true});
      const url=URL.createObjectURL(blob),link=document.createElement("a");
      link.href=url;link.download=r.data.attachment.name;link.click();setTimeout(()=>URL.revokeObjectURL(url),60000);return;
    }
    const num=(k,label,v)=>field(k,label,v,{type:"number",required:true,min:["pack","packs"].includes(k)||action==="amend"?1:0,step:["amend","authorize","offer"].includes(action)?1:"any"}),str=(k,label,v="")=>field(k,label,v,{required:true});
    const q=l.options?.[Number(b.dataset.offer)]||l.quote||(action==="authorize"?l.options?.[0]:null)||{},stock=ctx.items.find(i=>i.id===l.item),pack=q.pack||Number(stock?.pack)||1;
    let form,title;
    if(action==="amend"||action==="withdraw"){
      title=action==="amend"?"Corregir cantidad solicitada":"Retirar partida";
      form=(action==="amend"?num("quantity","Cantidad solicitada",l.requested):"")+str("note","Motivo");
    }else if(action==="authorize" || action==="offer"){
      const prior=ctx.requests.flatMap(r=>r.data.lines).filter(p=>p.item===l.item && p.quote?.pack===pack).sort((a,b)=>b.quote.at.localeCompare(a.quote.at))[0];
      title=action==="offer"?"Guardar cotización":"Autorizar compra";form=line("Faltan "+l.shortage+" "+l.unit)+(prior?line("Última autorización por presentación: "+mxn(prior.quote.price)+" · "+prior.quote.supplier):"")+
        str("supplier","Proveedor",q.supplier)+num("pack","Unidades por presentación",pack)+num("packs","Presentaciones a comprar",q.packs||Math.ceil(l.shortage/pack))+num("price","Precio por presentación · MXN",q.price??"")+
        num("discount","Descuento · MXN",q.discount||0)+num("freight","Flete · MXN",q.freight||0)+num("tax","IVA (%)",q.tax??0)+field("note","Motivo si cambia la cantidad",q.note||"")+'<strong class="field full" id="rqTotal"></strong>';
    }else if(action==="order"){title="Registrar pedido";form=str("orderRef","Folio del proveedor")+field("promised","Fecha prometida","",{type:"date",required:true});}
    else if(action==="receive"){title="Recibir pedido";form=num("quantity","Cantidad aceptada",b.dataset.full?Number((l.quote.ordered-l.received).toFixed(3)):0)+num("damaged","Cantidad dañada",0)+str("ref","Remisión o referencia");}
    else if(action==="issue"){title=l.category==="Herramienta"?"Entregar herramienta":"Surtir material";form=num("quantity","Cantidad a entregar",l.reserved)+str("holder","Técnico responsable")+(l.category==="Herramienta"?str("condition","Estado al entregar"):"");}
    else if(action==="return"){title="Registrar devolución";form=num("quantity","Cantidad devuelta","")+field("holder","Responsable","",{required:true,items:Object.entries(l.holders||{}).filter(([,n])=>n>0).map(([key,n])=>[key.slice(8),key.slice(8)+" · "+n])})+str("condition","Estado o motivo");}
    else{title={clarify:"Pedir aclaración",reject:"Rechazar compra",resubmit:"Responder aclaración"}[action];form=str("note","Motivo o aclaración");}
    if(["issue","return"].includes(action)&&l.category==="Herramienta"){
      const tags=(ctx.tags||[]).filter(t=>t.item===l.item && (action==="issue"?!t.holder:t.line_id===l.id));
      if(tags.length)form+=field("tag","Pieza identificada",b.dataset.tag||"",{items:[["","Pieza sin etiqueta"],...tags.map(t=>[t.id,"H-"+t.number+(t.holder?" · "+t.holder:"")])]});
    }
    if(action==="receive")form+=field("receivedPacks","Presentaciones completas recibidas","",{type:"number",min:0,hint:"Calcula la cantidad aceptada usando la presentación autorizada."});
    plantForm(title,line("RQ-"+r.folio+" · "+l.name)+form+photoInputs(),async fd=>api("/procurement/"+r.id+"/action",{method:"POST",body:{...Object.fromEntries([...fd].filter(([k])=>!["cameraPhoto","galleryPhoto"].includes(k))),action,version:r.version,line:l.id,photo:await photoPayload(fd)}}),title,true);
    const movementForm=document.querySelector("#editForm");
    if(action==="receive")movementForm.elements.receivedPacks.oninput=e=>{if(e.target.value!=="")movementForm.elements.quantity.value=Number((Number(e.target.value)*l.quote.pack).toFixed(3));};
    if(movementForm.elements.tag){
      const sync=()=>{const tag=(ctx.tags||[]).find(t=>t.id===movementForm.elements.tag.value);
        if(tag){movementForm.elements.quantity.value=1;if(tag.holder)movementForm.elements.holder.value=tag.holder;}
      };movementForm.elements.tag.onchange=sync;sync();
    }
    if(action==="authorize"||action==="offer"){
      const el=document.querySelector("#editForm");
      const update=()=>{const v=k=>Number(el.elements[k].value),base=v("price")*v("packs")-v("discount")+v("freight");document.querySelector("#rqTotal").textContent="Total a autorizar · "+mxn(base*(1+v("tax")/100))+" MXN";};
      el.addEventListener("input",update);update();
    }
  }
  function buyingView(){
    const rows=records("material");
    const filters=[["pending","Por autorizar"],["signed","Autorizadas"],["cancel","Canceladas"]];
    const bucket=r=>r.data.status==="cancelado"?"cancel":r.supervisor_signed?"signed":"pending";
    const selected=S.buyFilter||"pending";
    const visible=rows.filter(r=>bucket(r)===selected);
    return heading("Compras",esc([data().unit,data().title].filter(Boolean).join(" · ")),
      "")+
      '<div class="toolbar">'+filters.map(([key,label])=>btn(label+" · "+rows.filter(r=>bucket(r)===key).length,"buy-filter",'data-key="'+key+'" aria-pressed="'+(key===selected)+'"',key===selected?"primary":"")).join("")+'</div>'+
      '<div class="ticket-grid">'+visible.map(r=>{
        const d=r.data,attr='data-id="'+esc(r.id)+'"';
        return '<article class="work-ticket"><header><small>MAT-'+esc(r.folio)+' · '+esc(labels[d.category]||d.category)+'</small>'+status(d.status)+'</header><h3>'+esc(d.title)+'</h3>'+
          line(d.quantity+" "+d.unit+" · "+(d.needed?"Se requiere "+fmt(d.needed):"Sin fecha requerida"))+
          line(find(d.taskId)?.data.title||"General de la unidad")+line(d.notes||"")+line(quoteText(d))+
          (S.boot.user.role==="compras" && openUnit() && ["solicitado","autorizado"].includes(d.status)?btn("Capturar cotización","buyer-quote",attr):"")+
          '<footer>'+(selected==="signed"?line("Autorizó "+r.approved_name+" · "+purchaseStamp(r.approved_at))+btn("Exportar PDF","purchase-pdf",attr):
          selected==="pending" && S.boot.user.role==="compras" && openUnit()?btn("Revisar y autorizar","purchase-approve",attr,"primary"):"")+requestControls(r)+'</footer></article>';
      }).join("")+'</div>'+(!visible.length?line("Sin solicitudes en esta bandeja."):"");
  }
  function material() {
    const list = records("material");
    return (
      heading(
        "Materiales, herramientas y equipos",
        "Solicitudes vinculadas con el trabajo. Recepción y entrega por cantidades.",
        btn("Resumen PDF", "pdf") +
          (rqCanRequest()?btn("Solicitar material","rq-new","","primary"):""),
      ) +
      (list.length
        ? `<div class="ticket-grid">${list
            .map((r) => {
              const d = r.data;
              return `<article class="work-ticket"><header><small>MAT-${esc(r.folio)} · ${esc(d.category)}</small>${status(d.status)}</header><h3>${esc(d.title)}</h3><p>${esc(find(d.taskId)?.data.title || "Material general de la unidad")}</p><strong>${d.delivered} / ${d.quantity} ${esc(d.unit)} entregados</strong><div class="progress"><i style="width:${(100 * d.delivered) / d.quantity}%"></i></div><div class="ticket-meta"><span>Recibidos: ${d.received}</span><span>${fmt(d.needed)}</span></div>${d.critical ? '<span class="pill urgente">Crítico para el trabajo</span>' : ""}<div class="purchase-signoff">${r.supervisor_signed && r.approved_at ? "Aprobó " + esc(r.approved_name) + " · " + esc(purchaseStamp(r.approved_at)) : d.status === "cancelado" ? "Solicitud cancelada" : "Aprobación para Compras pendiente"}</div><footer>${r.supervisor_signed && d.status!=="cancelado" ? btn("PDF para Compras", "purchase-pdf", 'data-id="' + r.id + '"', "small") : ""}${canManageRequest() && !r.supervisor_signed && d.status !== "cancelado" && !["liberado", "archivado"].includes(data().status) ? btn("Aprobar", "purchase-approve", 'data-id="' + r.id + '"', "small") : ""}${canManageRequest()?requestControls(r):btn("Actualizar entrega", "edit", 'data-id="' + r.id + '"', "small")}</footer></article>`;
            })
            .join("")}</div>`
        : noData(
            "Anticipa lo que necesita producción",
            "Registra materiales y equipos antes de iniciar cada actividad.",
            (rqCanRequest()?btn("Solicitar material","rq-new","","primary"):""),
          ))
    );
  }
  function personnel() {
    const now = new Date(S.date + "T12:00:00"),
      start = new Date(now);
    start.setDate(now.getDate() - ((now.getDay() + 6) % 7));
    const end = new Date(start);
    end.setDate(start.getDate() + 6);
    const a = start.toISOString().slice(0, 10),
      b = end.toISOString().slice(0, 10);
    return (
      heading(
        "Personas y carga de trabajo",
        `Capacidad de la semana del ${fmt(a)} al ${fmt(b)}. Horas estimadas de actividades que cruzan el periodo.`,
        btn("+ Integrante", "new", 'data-kind="person"', "primary"),
      ) +
      `<div class="toolbar"><label>Semana de referencia <input id="planDate" type="date" value="${S.date}"></label></div>` +
      (records("person").length
        ? `<div class="grid3">${records("person")
            .map((r) => {
              const tasks = records("task").filter(
                  (t) =>
                    t.data.personId === r.id && t.data.status !== "cancelado",
                ),
                hours = tasks
                  .filter(
                    (t) =>
                      t.data.start &&
                      t.data.end &&
                      t.data.start <= b &&
                      t.data.end >= a,
                  )
                  .reduce((n, t) => n + t.data.hours, 0);
              return `<div class="card"><div class="panel-head"><h2>${esc(r.data.title)}</h2>${status(r.data.status)}</div><p class="muted">${esc(r.data.area || "Área por definir")}</p><div class="capacity ${hours > r.data.capacity ? "over" : ""}"><div class="stage-top"><span>${hours} h programadas / ${r.data.capacity} h disponibles</span></div><div class="progress"><i style="width:${Math.min(100, (hours / r.data.capacity) * 100)}%"></i></div></div><p class="muted spaced">${tasks.length} actividades asignadas${hours > r.data.capacity ? " · Sobrecarga detectada" : ""}</p>${btn(corporateReader()?"Consultar integrante":"Editar integrante", "edit", `data-id="${r.id}"`, "small")}</div>`;
            })
            .join("")}</div>`
        : noData(
            "Asigna responsables reales",
            "El personal se registra por proyecto; no crea cuentas de acceso.",
            btn("+ Integrante", "new", 'data-kind="person"', "primary"),
          ))
    );
  }
  function reviewRows() {
    if (S.qualityData)
      return S.qualityData.queue.filter((t) => t.project_id === S.projectId);
    if (!openUnit()) return [];
    const submissions = new Map();
    for (const h of S.bundle.history || [])
      if (
        !submissions.has(h.record_id) &&
        h.after_data?.status === "inspeccion" &&
        h.before_data?.status !== "inspeccion"
      )
        submissions.set(h.record_id, h);
    return records("task")
      .filter((t) => t.data.status === "inspeccion")
      .map((t) => ({
        id: t.id,
        folio: t.folio,
        version: t.version,
        title: t.data.title,
        unit: data().unit,
        sender: submissions.get(t.id)?.actor_name,
        sent_at: submissions.get(t.id)?.created_at,
        station: t.data.station || stageName(t.data.stage),
        technician: assignedName(t),
        step: t.data.processOrder,
        start: t.data.start,
        deadline: t.data.end,
        equipment: t.data.equipment,
        priority: t.data.priority,
        instructions: t.data.instructions,
        evidence: t.data.evidence || [],
        checks: records("inspection")
          .filter((c) => c.data.taskId === t.id)
          .map((c) => ({ ...c.data, id: c.id, version: c.version })),
      }));
  }
  function reviewPanel() {
    const rows = reviewRows();
    return (
      "<h2>Hojas pendientes de autorización · " +
      rows.length +
      "</h2>" +
      cards(
        rows.map(
          (t) =>
            '<button type="button" class="qc-ticket" data-action="qc-open" data-id="' +
            esc(t.id) +
            '" aria-haspopup="dialog">' +
            "<small>" +
            esc(t.unit) +
            " · HR-" +
            esc(t.folio) +
            "</small><strong>" +
            esc(t.title) +
            "</strong><span>" +
            esc([t.station, t.technician].filter(Boolean).join(" · ")) +
            "</span><b>Revisar actividad →</b></button>",
        ),
        "No hay actividades en inspección.",
      )
    );
  }
  function openReview(t) {
    const attr = 'data-id="' + esc(t.id) + '"';
    const fields = [
      ["Unidad", t.unit],
      ["Estación", t.station],
      ["Técnico", t.technician],
      ["Paso", t.step],
      ["Inicio", t.start && fmt(t.start)],
      ["Fecha objetivo", t.deadline && fmt(t.deadline)],
      ["Prioridad", labels[t.priority] || t.priority],
      ["Envió", t.sender],
      ["En inspección desde", t.sent_at && purchaseStamp(t.sent_at)],
    ].filter(([, v]) => v);
    const checks = (t.checks || [])
      .map(
        (c) =>
          "<li><strong>" +
          esc(c.title) +
          "</strong> · " +
          esc(labels[c.result] || c.result) +
          (c.notes ? line(c.notes) : "") +
          "</li>",
      )
      .join("");
    const photos = (t.evidence || [])
      .map((id, i) =>
        btn(
          "Ver foto " + (i + 1),
          "qc-photo",
          attr + ' data-file="' + esc(id) + '"',
          "small",
        ),
      )
      .join("");
    const actions = canReview()
      ? btn("Liberar actividad", "qc-approve", attr, "primary") +
        btn("Regresar a producción", "qc-reject", attr, "qc-return")
      : "";
    dialog(
      "HR-" + esc(t.folio) + " · " + esc(t.title),
      '<dl class="qc-facts">' +
        fields
          .map(
            ([key, v]) =>
              "<div><dt>" + esc(key) + "</dt><dd>" + esc(v) + "</dd></div>",
          )
          .join("") +
        "</dl><h3>Instrucción de trabajo</h3>" +
        line(t.instructions || "Sin instrucción registrada.") +
        (t.equipment
          ? "<h3>Equipo y herramientas</h3>" + line(t.equipment)
          : "") +
        "<h3>Inspecciones</h3>" +
        (checks
          ? "<ul>" + checks + "</ul>"
          : line("Sin inspecciones adicionales.")) +
        "<h3>Evidencia de la actividad</h3>" +
        (photos
          ? '<div class="actions">' +
            photos +
            '</div><div id="qcImage" aria-live="polite"></div>'
          : line("Sin fotos adjuntas.")),
      null,
      corporateReader() ? line("Dirección Corporativa · Solo consulta") : actions ||
        line(
          "Cuenta: " +
            (S.boot.user.nombre || "") +
            " · Consulta. Admin puede habilitar la supervisión de esta cuenta en Configuración → Supervisores de planta.",
        ),
    );
  }
  function decisionHistory(rows) {
    return rows.length
      ? detail(
          "Dictámenes recientes",
          rows
            .map((d) =>
              line(
                (d.unit || "") +
                  " · HR-" +
                  d.after_data.folio +
                  " · " +
                  d.after_data.title +
                  " · " +
                  (d.action === "calidad_autorizada"
                    ? "Autorizó "
                    : "Devolvió ") +
                  d.actor_name +
                  " · " +
                  purchaseStamp(d.created_at) +
                  (d.after_data.notes ? " · " + d.after_data.notes : ""),
              ),
            )
            .join(""),
        )
      : "";
  }
  async function qualityAction(action, b) {
    const t = reviewRows().find((t) => t.id === b.dataset.id);
    if (!t) return;
    if (action === "qc-open") {
      openReview(t);
      return;
    }
    if (action === "qc-photo") {
      const panel = $("#qcImage");
      if (!panel) return;
      const key = b.dataset.file;
      panel.dataset.file = key;
      panel.textContent = "Cargando foto…";
      const path = (S.boot.canReadQuality || canReview())
        ? "/quality/" + t.id + "/photo/" + key
        : "/files/" + key;
      try {
        const blob = await api(path, { binary: true });
        if (panel !== $("#qcImage") || panel.dataset.file !== key) return;
        if (closeDialog.url) URL.revokeObjectURL(closeDialog.url);
        closeDialog.url = URL.createObjectURL(blob);
        panel.innerHTML =
          '<img class="preview-img" src="' +
          closeDialog.url +
          '" alt="Evidencia de la actividad">';
      } catch (e) {
        if (panel.dataset.file === key) panel.textContent = e.message;
      }
      return;
    }
    const approve = action === "qc-approve";
    plantForm(
      approve ? "Autorizar actividad" : "Devolver a producción",
      line("HR-" + t.folio + " · " + t.title) +
        (approve
          ? line(
              "La autorización aprueba las inspecciones pendientes de esta hoja y libera la actividad. Los requisitos de calidad deben estar resueltos.",
            )
          : "") +
        field(
          "notes",
          approve ? "Observaciones (opcional)" : "Corrección solicitada",
          "",
          { type: "textarea", full: true, required: !approve },
        ),
      (fd) =>
        api("/quality/" + t.id + "/decision", {
          method: "POST",
          body: {
            result: approve ? "aprobado" : "rechazado",
            version: t.version,
            checks: Object.fromEntries(
              (t.checks || []).map((c) => [c.id, c.version]),
            ),
            notes: fd.get("notes"),
          },
        }),
      approve ? "Confirmar liberación" : "Confirmar regreso a producción",
      true,
    );
    $("#editor").classList.add("qc-confirm");
  }

  function generic(kind) {
    const meta = {
      inspection: [
        "Control de calidad",
        "Inspecciones por actividad. Un rechazo bloquea la ejecución hasta corregir el defecto.",
        "+ Inspección",
      ],
      change: [
        "Cambios de ingeniería",
        "Documenta el problema, la solución y su validación para conservar el conocimiento.",
        "+ Cambio",
      ],
      log: [
        "Bitácora de fabricación",
        "Qué se hizo, quién participó, problemas y siguientes pasos.",
        "+ Registro",
      ],
      document: [
        "Banco técnico",
        "Planos, diagramas, procedimientos y documentos con revisión identificada.",
        "+ Documento",
      ],
    }[kind];
    let rows = records(kind);
    let content = rows.length
      ? `<div class="grid3">${rows
          .slice()
          .reverse()
          .map(
            (r) =>
              `<article class="card"><div class="panel-head"><span class="unit-number">${kind === "inspection" ? "QC" : kind === "change" ? "ECO" : kind === "log" ? "BIT" : "DOC"}-${r.folio}</span>${r.data.result ? status(r.data.result) : r.data.status ? status(r.data.status) : `<small>${esc(r.data.revision || fmt(r.data.date))}</small>`}</div><h2>${esc(r.data.title)}</h2><p class="muted">${esc(kind === "change" ? r.data.problem : kind === "log" ? r.data.done : r.data.notes)}</p><p class="muted">${esc(find(r.data.taskId)?.data.title || r.data.category || "")}</p><div class="actions">${btn("Abrir", "edit", `data-id="${r.id}"`, "small")}${(r.data.evidence || r.data.files || []).length ? `<small>${(r.data.evidence || r.data.files).length} archivos</small>` : ""}</div></article>`,
          )
          .join("")}</div>`
      : noData(
          "Sin registros todavía",
          meta[1],
          btn(meta[2], "new", `data-kind="${kind}"`, "primary"),
        );
    if (kind === "document")
      content += `<section class="panel spaced"><div class="panel-head"><h2>Archivos del expediente</h2>${btn("Cargar archivo", "upload", 'data-kind="document"', "small")}</div>${
        S.bundle.files
          .filter((f) => f.kind !== "model")
          .map((f) => fileRow(f))
          .join("") ||
        '<p class="muted">Las evidencias y los documentos adjuntos aparecerán aquí.</p>'
      }</section>`;
    return (
      heading(
        meta[0],
        meta[1],
        btn("Reporte PDF", "pdf") +
          btn(meta[2], "new", `data-kind="${kind}"`, "primary"),
      ) +
      (kind === "inspection"
        ? reviewPanel() +
          decisionHistory(
            (S.bundle.history || []).filter((h) =>
              ["calidad_autorizada", "calidad_devuelta"].includes(h.action),
            ),
          )
        : "") +
      (!corporateReader() && !canReview() && kind === "inspection"
        ? '<div class="notice">Ingeniería registra inspecciones y evidencias. Supervisor de AUTECO o Admin emite el dictamen y libera las actividades.</div>'
        : "") +
      content
    );
  }
  function fileRow(f) {
    return `<div class="row-item file-card"><span class="file-icon">${f.mime.startsWith("image/") ? "FOTO" : "PDF"}</span><div class="body"><h3>${esc(f.label || f.name)}</h3><small>${esc(f.name)} · ${(f.size / 1024).toFixed(0)} KB · ${stamp(f.created_at)}</small></div><div class="actions">${f.mime.startsWith("image/") ? btn("Ver", "preview", `data-id="${f.id}"`, "small") : ""}${btn("Descargar", "download", `data-id="${f.id}"`, "small")}</div></div>`;
  }
  function model() {
    const files = S.bundle.files.filter((f) => f.kind === "model");
    return (
      heading(
        "Ingeniería AUTECO 3D",
        "Referencia de fabricación por versiones. Publicación manual de IT.",
        (S.boot.canPublish
          ? btn("+ Cargar versión", "upload", 'data-kind="model"', "primary")
          : "") + btn("Pantalla completa", "fullscreen"),
      ) +
      `<div class="model-layout"><div class="model-frame" id="modelFrame">${noData("Selecciona una versión 3D", files.length ? "Consulta la versión vigente o revisa una anterior." : "IT puede cargar el HTML del simulador y después publicarlo como versión vigente.")}</div><aside><h3>Versiones del simulador</h3><p class="muted">El modelo no cambia automáticamente con el avance.</p><div class="model-versions">${files.map((f) => `<div class="model-version ${(S.modelId || data().activeModelId) === f.id ? "active" : ""}"><strong>${esc(f.label)}</strong>${data().activeModelId === f.id ? '<span class="pill aprobado">Vigente</span>' : ""}<p>${esc(f.notes || "Sin notas de versión.")}</p><small>${stamp(f.created_at)}</small><div class="actions spaced">${btn("Visualizar", "model-view", `data-id="${f.id}"`, "small")}${S.boot.canPublish && data().activeModelId !== f.id ? btn("Publicar", "model-publish", `data-id="${f.id}"`, "small") : ""}</div></div>`).join("") || "<small>No hay versiones cargadas.</small>"}</div></aside></div>`
    );
  }
  function history() {
    return (
      heading(
        "Historial de fabricación",
        "Últimos 100 movimientos. Cada cambio conserva responsable, fecha y valores anteriores.",
      ) +
      `<section class="panel">${S.bundle.history.map((h) => `<div class="row-item"><span class="dot"></span><div class="body"><h3>${esc(h.action.replaceAll("_", " "))}</h3><p>${esc(h.actor_name)} · ${stamp(h.created_at)}</p><details class="audit"><summary>Ver cambio registrado</summary><pre>${esc(JSON.stringify({ anterior: h.before_data, nuevo: h.after_data }, null, 2))}</pre></details></div></div>`).join("")}</section>`
    );
  }
  async function configureSupervisors() {
    const users = await api("/supervisors");
    dialog(
      "Supervisores de planta",
      line(
        "Elige la cuenta que usa la tablet. La supervisión permite dictaminar Calidad y conserva las pantallas operativas.",
      ) +
        (users.length
          ? users
              .map((u) =>
                card(
                  u.nombre,
                  line(u.email) +
                    line(u.enabled ? "Supervisor de planta" : "Producción"),
                  btn(
                    u.enabled ? "Quitar supervisión" : "Habilitar supervisión",
                    "supervisor-set",
                    'data-id="' +
                      esc(u.id) +
                      '" data-enabled="' +
                      !u.enabled +
                      '"',
                    "small",
                  ),
                ),
              )
              .join("")
          : line(
              "No hay cuentas activas de Producción o Ingeniería de AUTECO.",
            )),
    );
  }
  function settings() {
    return (
      heading(
        "Expediente y configuración",
        "Información técnica, etapas de fabricación y plantilla para la siguiente unidad.",
        (S.boot.user.role === "admin"
          ? btn("Supervisores de planta", "supervisor-list")
          : "") +
          btn("Editar expediente", "project-edit") +
          btn("Crear desde esta unidad", "project-clone", "", "primary"),
      ) +
      `<div class="grid2"><section class="panel"><h2>${esc(data().title)}</h2><div class="unit-meta">${[
        ["Unidad", data().unit],
        ["Modelo", data().model],
        ["Serie / VIN", data().serial],
        ["Responsable", data().manager],
        ["Inicio", fmt(data().start)],
        ["Objetivo", fmt(data().target)],
      ]
        .map(
          ([a, b]) =>
            `<div><small>${a}</small>${esc(b || "Sin capturar")}</div>`,
        )
        .join(
          "",
        )}</div><p class="spaced">${status(data().status)}</p><p class="muted">${esc(data().specifications || "Agrega las especificaciones técnicas del autobús.")}</p></section><section class="panel"><div class="panel-head"><h2>Ponderación de etapas</h2>${S.boot.canValidate ? btn("Configurar", "stages", "", "small") : ""}</div>${stages()
        .map(
          (s) =>
            `<div class="stage-top"><span>${esc(s.id)} · ${esc(s.name)}</span><strong>${s.weight}%</strong></div>`,
        )
        .join(
          "",
        )}<p class="muted spaced">El avance cuenta actividades finales, sin duplicar sus agrupadores. Las etapas sin actividad aportan 0%. La ponderación se fija antes de la primera liberación.</p></section></div><div class="notice spaced">La liberación interna de producción no sustituye pruebas reglamentarias ni certificaciones del vehículo. El expediente conserva sus evidencias y no se elimina al archivarlo.</div>`
    );
  }
  const plantTabs = [
    ["schedule", "Reprogramador"],
    ["revisions", "Ingeniería"],
    ["kits", "Kits de material"],
    ["passport", "Pasaporte"],
    ["standards", "Versiones"],
  ];
  const plantState = () =>
    S.plant || {
      targets: [],
      proposals: [],
      checks: [],
      trials: [],
      standards: [],
      shifts: [],
    };
  const plantPost = (route, body) =>
    api("/plant/" + S.projectId + "/" + route, { method: "POST", body });
  const plantButton = (label, action, id = "", cls = "small") =>
    btn(label, "plant-" + action, 'data-id="' + esc(id) + '"', cls);
  const taskTitle = (id) => find(id)?.data.title || "Actividad";
  const detail = (title, inside) =>
    '<details class="plant-detail"><summary>' +
    esc(title) +
    "</summary>" +
    inside +
    "</details>";
  const card = (title, body, actions = "", meta = "") =>
    '<article class="work-ticket plant-card">' +
    (meta ? "<small>" + esc(meta) + "</small>" : "") +
    "<h3>" +
    esc(title) +
    "</h3>" +
    body +
    (actions ? "<footer>" + actions + "</footer>" : "") +
    "</article>";
  const cards = (items, empty) =>
    items.length
      ? '<div class="plant-grid">' + items.join("") + "</div>"
      : '<p class="plant-empty">' + esc(empty) + "</p>";
  const line = (s) => "<p>" + esc(s) + "</p>";
  const sourceTasks = () =>
    records("task").filter((t) => t.data.status !== "cancelado");
  const checkRows = (name, items) =>
    '<div class="checks">' +
    items
      .map(
        ([value, title, checked]) =>
          '<label><input type="checkbox" name="' +
          name +
          '" value="' +
          esc(value) +
          '" ' +
          (checked ? "checked" : "") +
          ">" +
          esc(title) +
          "</label>",
      )
      .join("") +
    "</div>";
  const photoInput =
    '<label class="field full">Adjuntar foto (opcional)<input type="file" name="picture" accept="image/jpeg,image/png,image/webp"></label>';
  const taskChoice = (selected) =>
    field("task", "Actividad", selected, {
      items: sourceTasks().map((t) => [t.id, t.data.title]),
      required: true,
      full: true,
    });
  const openUnit = () => !["archivado", "liberado"].includes(data().status);
  const kitParts = (id) =>
    records("material").filter(
      (m) =>
        m.data.taskId === id &&
        m.data.status !== "cancelado" &&
        (m.data.kit || m.data.critical),
    );
  function kitSummary(id) {
    const parts = kitParts(id);
    if (!parts.length) return "";
    const missing = parts.filter((m) => m.data.delivered < m.data.quantity);
    if (
      !missing.length &&
      parts.some((m) => m.data.critical && m.data.status !== "entregado")
    )
      return '<div class="plant-kit"><strong>Confirma la entrega del material crítico</strong></div>';
    const description = missing
      .map(
        (m) =>
          Math.round((m.data.quantity - m.data.delivered) * 100) / 100 +
          " " +
          m.data.unit +
          " · " +
          m.data.title,
      )
      .join(", ");
    return (
      '<div class="plant-kit"><strong>' +
      (missing.length ? "Falta entregar al piso" : "Kit completo en piso") +
      "</strong>" +
      (description ? "<span>" + esc(description) + "</span>" : "") +
      "</div>"
    );
  }
  function revisionBlock(taskId) {
    const list = plantState().targets.filter((v) => v.task === taskId);
    if (!list.length) return "";
    return list
      .map((v) =>
        card(
          "Rev. " + v.seq + " · " + v.title,
          line(v.instruction) +
            line(
              v.verified_at
                ? "Verificó " +
                    v.verifier +
                    " · " +
                    purchaseStamp(v.verified_at)
                : v.installed
                  ? "Instalación existente · requiere inspección de Admin"
                  : "Pendiente de verificar en piso",
            ),
          (v.photo
            ? plantButton("Ver foto de referencia", "reference", v.photo)
            : "") +
            (!v.verified_at && (!v.installed || S.boot.canValidate)
              ? btn(
                  v.installed ? "Confirmar inspección" : "Verificar aplicación",
                  "plant-verify",
                  'data-id="' + esc(v.id) + '" data-task="' + esc(taskId) + '"',
                  "small",
                )
              : ""),
        ),
      )
      .join("");
  }
  function plantView() {
    const tab = S.plantTab || "schedule",
      p = plantState();
    let actions = "",
      body = "";
    if (tab === "schedule") {
      if (openUnit())
        actions =
          plantButton("Configurar turnos", "shift") +
          plantButton("Simular escenario", "scenario", "", "primary");
      const scenario = S.scenario;
      body = !scenario
        ? line(
            "Configura los turnos y simula la semana para ver qué trabajos caben y cuáles siguen bloqueados.",
          )
        : "";
      if (scenario) {
        const r = scenario.result;
        body += card(
          "Resultado del escenario",
          line(
            r.forecast
              ? "Fin estimado de fabricación: " +
                  fmt(r.forecast) +
                  (r.delta !== null
                    ? " · " +
                      (r.delta > 0
                        ? r.delta + " días después de la meta"
                        : r.delta === 0
                          ? "en la fecha objetivo"
                          : Math.abs(r.delta) + " días antes de la meta")
                    : "")
              : "Entrega por confirmar. Revisa las actividades sin estimación.",
          ) +
            (scenario.baseline
              ? line(
                  "Con las fechas de material anteriores: " +
                    (scenario.baseline.forecast
                      ? fmt(scenario.baseline.forecast)
                      : "sin estimación completa"),
                )
              : "") +
            line(
              r.planned.length +
                " actividades programables · " +
                r.issues.length +
                " sin programar",
            ) +
            line(
              "Supone entrega a piso en la fecha prevista y liberación de Calidad al terminar cada actividad.",
            ),
          r.planned.length && openUnit()
            ? plantButton("Revisar y aplicar", "apply", "", "primary")
            : "",
        );
        body += cards(
          r.planned.map((t) =>
            card(
              t.title,
              line(t.name + " · " + fmt(t.start) + " a " + fmt(t.end)) +
                line(t.reason) +
                detail(
                  "Ver horas y fechas actuales",
                  line(
                    "Antes: " +
                      (t.priorStart ? fmt(t.priorStart) : "sin inicio") +
                      " / " +
                      (t.priorEnd ? fmt(t.priorEnd) : "sin fecha final"),
                  ) +
                    line(
                      Object.entries(t.days)
                        .map(([d, h]) => fmt(d) + " · " + h + " h")
                        .join(" / "),
                    ),
                ),
            ),
          ),
          "Sin propuestas de asignación.",
        );
        if (r.issues.length)
          body += detail(
            "Actividades sin programar (" + r.issues.length + ")",
            r.issues.map((x) => card(x.title, line(x.reason))).join(""),
          );
      }
      body += detail(
        "Turnos registrados (" + p.shifts.length + ")",
        p.shifts
          .map((s) =>
            line(
              fmt(s.day) +
                " · " +
                s.name +
                " · " +
                s.hours +
                " h · " +
                s.stages
                  .map((id) => s.qualifications?.[id] || stageName(id))
                  .join(", "),
            ),
          )
          .join("") || line("Todavía no hay turnos."),
      );
    }
    if (tab === "revisions") {
      if (openUnit() && sourceTasks().length)
        actions = plantButton("Proponer revisión", "propose", "", "primary");
      body = cards(
        p.proposals.map((v) =>
          card(
            v.title,
            line(v.instruction) +
              line(
                "Propuso " + v.proposer + " · " + purchaseStamp(v.created_at),
              ) +
              (v.approved_at
                ? detail(
                    "Unidades y verificación",
                    (v.destinations || [])
                      .map((x) =>
                        line(
                          x.unit +
                            " · " +
                            x.title +
                            " · " +
                            (x.verified_at
                              ? "Verificó " +
                                x.verifier +
                                " el " +
                                purchaseStamp(x.verified_at)
                              : x.installed
                                ? "Inspección pendiente"
                                : "Aplicación pendiente"),
                        ),
                      )
                      .join(""),
                  )
                : ""),
            (v.photo
              ? plantButton("Foto de propuesta", "photo", v.photo)
              : "") +
              (!v.approved_at && S.boot.canValidate
                ? plantButton("Elegir unidades y aprobar", "approve", v.id)
                : ""),
            "Rev. " +
              v.seq +
              " · " +
              (v.approver ? "Aprobó " + v.approver : "Pendiente de aprobación"),
          ),
        ),
        "Aún no hay propuestas de esta unidad.",
      );
      if (p.targets.length)
        body += detail(
          "Revisiones recibidas en esta unidad",
          [...new Set(p.targets.map((x) => x.task))]
            .map(
              (id) => "<h3>" + esc(taskTitle(id)) + "</h3>" + revisionBlock(id),
            )
            .join(""),
        );
    }
    if (tab === "kits") {
      if (openUnit() && sourceTasks().length)
        actions = plantButton("Agregar pieza al kit", "kit", "", "primary");
      body = cards(
        sourceTasks()
          .filter((t) => kitParts(t.id).length)
          .map((t) =>
            card(
              t.data.title,
              kitSummary(t.id) +
                detail(
                  "Piezas y solicitudes",
                  kitParts(t.id)
                    .map(
                      (m) =>
                        '<div class="plant-part">' +
                        line(
                          m.data.title +
                            " · " +
                            m.data.delivered +
                            " de " +
                            m.data.quantity +
                            " " +
                            m.data.unit +
                            " en piso",
                        ) +
                        (m.data.promised
                          ? line("Entrega prevista: " + fmt(m.data.promised))
                          : "") +
                        plantButton(
                          "Solicitud MAT-" + m.folio,
                          "receipt",
                          m.id,
                        ) +
                        (openUnit()
                          ? btn(
                              "Actualizar entrega",
                              "edit",
                              'data-id="' + esc(m.id) + '"',
                              "small",
                            )
                          : "") +
                        "</div>",
                    )
                    .join(""),
                ),
              openUnit() ? plantButton("Agregar pieza", "kit", t.id) : "",
            ),
          ),
        "Vincula las piezas que necesita cada actividad. Los materiales críticos existentes ya forman parte del kit.",
      );
    }
    if (tab === "passport") {
      actions =
        plantButton("Descargar expediente PDF", "passport-pdf") +
        (openUnit() && sourceTasks().length
          ? plantButton("Definir prueba", "check", "", "primary")
          : "");
      body = cards(
        p.checks.map((c) => checkCard(c)),
        "Define la primera prueba de esta unidad con su criterio de aceptación.",
      );
    }
    if (tab === "standards") {
      actions =
        S.boot.canValidate && sourceTasks().length
          ? plantButton("Publicar versión aprobada", "publish", "", "primary")
          : "";
      const latest = p.standards.filter(
        (s, i, all) => all.findIndex((v) => v.source === s.source) === i,
      );
      const older = p.standards.filter((s) => !latest.includes(s));
      body = cards(
        latest.map((s) =>
          card(
            s.title,
            line(
              (s.model || "Modelo sin especificar") +
                " · Aprobó " +
                s.approver +
                " · " +
                purchaseStamp(s.created_at),
            ),
            plantButton("Crear unidad desde esta versión", "build", s.id),
            "Versión " + s.seq,
          ),
        ),
        "Publica una versión de fabricación para reutilizar sus actividades, kits e instrucciones.",
      );
      if (older.length)
        body += detail(
          "Versiones anteriores",
          older
            .map((s) =>
              line(
                "V" +
                  s.seq +
                  " · " +
                  s.title +
                  " · " +
                  s.approver +
                  " · " +
                  purchaseStamp(s.created_at),
              ),
            )
            .join(""),
        );
    }
    return (
      heading(
        "Operación de planta",
        esc(data().unit) + " · " + esc(data().title),
        plantButton("QR de la unidad", "qr"),
      ) +
      '<div class="plant-tabs" aria-label="Herramientas de planta">' +
      plantTabs
        .map(([id, n]) =>
          btn(
            n,
            "plant-tab",
            'data-id="' + id + '" aria-pressed="' + (tab === id) + '"',
            tab === id ? "active" : "",
          ),
        )
        .join("") +
      "</div>" +
      '<div class="panel-head"><h2>' +
      plantTabs.find((t) => t[0] === tab)[1] +
      '</h2><div class="actions">' +
      actions +
      "</div></div>" +
      body
    );
  }
  function trialHistory(c) {
    return plantState().trials.filter((t) => t.check_id === c.id);
  }
  function checkCard(c) {
    const history = trialHistory(c),
      last = history[0];
    const active =
      openUnit() &&
      !["liberado", "cancelado"].includes(find(c.task)?.data.status);
    let action = "";
    if (active && last?.result === "rechazado" && !last.fixed_at)
      action = plantButton("Registrar corrección", "fix", c.id);
    else if (active && S.boot.canValidate)
      action = plantButton(
        last ? "Repetir prueba" : "Registrar resultado",
        "trial",
        c.id,
      );
    const historyHtml = history
      .map(
        (t) =>
          '<div class="plant-part">' +
          line(
            (t.result === "aprobado" ? "Aprobó" : "Rechazó") +
              " · " +
              t.inspector +
              " · " +
              purchaseStamp(t.created_at),
          ) +
          line(t.notes) +
          (t.photo && !isTechnician()
            ? plantButton("Ver evidencia", "photo", t.photo)
            : "") +
          (t.fix
            ? line(
                "Corrección: " +
                  t.fix +
                  " · " +
                  t.fixer +
                  " · " +
                  purchaseStamp(t.fixed_at),
              )
            : "") +
          "</div>",
      )
      .join("");
    return card(
      c.title,
      line(c.criterion) +
        (history.length
          ? detail("Historial (" + history.length + ")", historyHtml)
          : ""),
      action,
      taskTitle(c.task) +
        " · " +
        (!last
          ? "Pendiente"
          : last.result === "aprobado"
            ? "Aprobada"
            : last.fixed_at
              ? "Pendiente de repetir"
              : "Corrección abierta"),
    );
  }
  function plantForm(title, content, handler, label, quality = false) {
    let form = formWrap(content, "", quality);
    if (label)
      form = form.replace(
        'class="primary">Guardar',
        'class="primary">' + label,
      );
    if (label === "Calcular escenario")
      form = form
        .replace(
          '<form id="editForm">',
          '<form id="editForm" data-simulation="true">',
        )
        .replace(
          "Los cambios se guardan al confirmar.",
          "La simulación conserva la programación actual.",
        );
    dialog(title, form, handler);
  }
  async function plantAction(action, b) {
    const id = b.dataset.id,
      p = plantState();
    if (action === "open") {
      S.view = "plant";
      S.plantTab = id;
      render();
      return;
    }
    if (action === "tab") {
      S.plantTab = id;
      render();
      return;
    }
    if (action === "qr") {
      unitQr();
      return;
    }
    if (action === "receipt") {
      await purchaseAction("purchase-pdf", id);
      return;
    }
    if (action === "photo") {
      await preview(id);
      return;
    }
    if (action === "reference") {
      const blob = await api("/plant/" + S.projectId + "/reference/" + id, {
        binary: true,
      });
      if (closeDialog.url) URL.revokeObjectURL(closeDialog.url);
      closeDialog.url = URL.createObjectURL(blob);
      dialog(
        "Referencia aprobada",
        '<img class="preview-img" src="' +
          closeDialog.url +
          '" alt="Foto de la instrucción aprobada">',
      );
      return;
    }
    if (action === "kit") {
      editRecord("material", null, {
        kit: true,
        taskId: id || sourceTasks()[0]?.id,
      });
      return;
    }
    if (action === "propose") {
      const task = id || sourceTasks()[0]?.id;
      const fields =
        (id ? line(taskTitle(id)) : taskChoice(task)) +
        field("title", "Nombre del cambio", "", {
          required: true,
          full: true,
        }) +
        field("instruction", "Nueva instrucción de trabajo", "", {
          type: "textarea",
          required: true,
          full: true,
        }) +
        photoInput;
      plantForm(
        "Proponer revisión",
        fields,
        async (fd) => {
          const taskId = id || fd.get("task"),
            photo = fd.get("picture");
          const file = photo?.size
            ? await uploadFile(
                photo,
                "evidence",
                photo.name,
                "Propuesta de ingeniería",
                taskId,
                "revision",
              )
            : null;
          await plantPost("propose", {
            task: taskId,
            title: fd.get("title"),
            instruction: fd.get("instruction"),
            photo: file?.id,
          });
        },
        "Enviar propuesta",
      );
      return;
    }
    if (action === "approve") {
      const rev = p.proposals.find((x) => x.id === id);
      const projects = S.boot.projects.filter(
        (p) => p.data.status !== "archivado",
      );
      const versions = new Map();
      const group = (unit) =>
        '<details class="task-fold" data-unit="' +
        esc(unit.id) +
        '" ' +
        (unit.id === S.projectId ? "open" : "") +
        "><summary>" +
        esc(unit.data.unit + " · " + unit.data.title) +
        "</summary><div data-choices></div></details>";
      plantForm(
        "Aprobar revisión " + rev.seq,
        line(rev.instruction) + projects.map(group).join(""),
        async (fd) => {
          const targets = fd
            .getAll("target")
            .map((id) => ({ id, version: versions.get(id) }));
          if (!targets.length)
            throw Error("Selecciona al menos una actividad.");
          await plantPost("approve", { revision: id, targets });
        },
        "Aprobar para las actividades elegidas",
      );
      for (const el of document.querySelectorAll("#editor [data-unit]")) {
        const fill = async () => {
          if (!el.open || el.dataset.loaded) return;
          el.dataset.loaded = "loading";
          const out = el.querySelector("[data-choices]");
          out.textContent = "Cargando actividades…";
          try {
            const bundle =
              el.dataset.unit === S.projectId
                ? S.bundle
                : await api("/projects/" + el.dataset.unit);
            const list = bundle.records.filter(
              (t) => t.kind === "task" && t.data.status !== "cancelado",
            );
            list.forEach((t) => versions.set(t.id, t.version));
            out.innerHTML = list.length
              ? checkRows(
                  "target",
                  list.map((t) => [
                    t.id,
                    t.data.title +
                      " · " +
                      (labels[t.data.status] || t.data.status),
                    t.id === rev.origin_task,
                  ]),
                )
              : line("Sin actividades.");
            el.dataset.loaded = "yes";
          } catch (e) {
            delete el.dataset.loaded;
            out.textContent =
              e.message + " Cierra y abre la unidad para reintentar.";
          }
        };
        el.addEventListener("toggle", fill);
        await fill();
      }
      return;
    }
    if (action === "verify") {
      const v = p.targets.find((x) => x.id === id && x.task === b.dataset.task);
      plantForm(
        "Verificar revisión",
        line(v.instruction) + line(taskTitle(v.task)),
        () => plantPost("verify", { revision: id, task: v.task }),
        v.installed ? "Registrar inspección" : "Confirmar aplicación",
      );
      return;
    }
    if (action === "check") {
      plantForm(
        "Definir prueba",
        taskChoice() +
          field("title", "Prueba", "", { required: true, full: true }) +
          field("criterion", "Criterio de aceptación", "", {
            type: "textarea",
            required: true,
            full: true,
          }),
        (fd) => plantPost("check", Object.fromEntries(fd)),
      );
      return;
    }
    if (action === "trial" || action === "fix") {
      const c = p.checks.find((x) => x.id === id),
        last = trialHistory(c)[0];
      if (action === "fix") {
        plantForm(
          "Registrar corrección",
          line(c.title) +
            line(last.notes) +
            field("fix", "Trabajo realizado", "", {
              required: true,
              full: true,
              type: "textarea",
            }),
          (fd) =>
            plantPost("fix", { check: id, last: last.id, fix: fd.get("fix") }),
        );
        return;
      }
      plantForm(
        "Registrar resultado",
        line(c.title + " · " + c.criterion) +
          field("result", "Resultado", "", {
            items: [
              ["", "Seleccionar"],
              ["aprobado", "Aprobado"],
              ["rechazado", "Rechazado"],
            ],
            required: true,
          }) +
          field("notes", "Medición u observación", "", {
            required: true,
            full: true,
            type: "textarea",
          }) +
          photoInput,
        async (fd) => {
          const photo = fd.get("picture"),
            file = photo?.size
              ? await uploadFile(
                  photo,
                  "evidence",
                  photo.name,
                  "Prueba " + c.title,
                )
              : null;
          await plantPost("trial", {
            check: id,
            last: last?.id,
            result: fd.get("result"),
            notes: fd.get("notes"),
            photo: file?.id,
          });
        },
      );
      return;
    }
    if (action === "passport-pdf") {
      await passportPdf();
      return;
    }
    if (action === "publish") {
      plantForm(
        "Publicar versión de fabricación",
        line(
          "Se guardarán las instrucciones vigentes, dependencias, kits y criterios de prueba de " +
            data().unit +
            ".",
        ) +
          field("title", "Nombre de la versión", "", {
            required: true,
            full: true,
          }),
        (fd) => plantPost("publish", { title: fd.get("title") }),
        "Aprobar y publicar",
      );
      return;
    }
    if (action === "build") {
      const v = p.standards.find((s) => s.id === id);
      plantForm(
        "Crear desde versión " + v.seq,
        line(v.title) +
          field("unit", "Número de la nueva unidad", "", { required: true }) +
          field("title", "Nombre del proyecto", "", { required: true }) +
          field("start", "Inicio", "", { type: "date" }) +
          field("target", "Entrega objetivo", "", { type: "date" }),
        async (fd) => {
          const created = await plantPost("build", {
            ...Object.fromEntries(fd),
            standard: id,
          });
          S.projectId = created.id;
          S.view = "floor";
          S.floorFilter = "all";
        },
        "Crear unidad",
      );
      return;
    }
    if (action === "shift") {
      plantForm(
        "Disponibilidad de turno",
        field("tech", "Técnico", "", {
          items: (S.boot.technicians || []).map((t) => [t.id, t.nombre]),
          required: true,
          full: true,
        }) +
          field("day", "Desde", today(), { type: "date", required: true }) +
          field("until", "Hasta (incluido)", today(), {
            type: "date",
            required: true,
          }) +
          field("hours", "Horas disponibles por día", 8, {
            type: "number",
            min: 0,
            max: 24,
            required: true,
          }) +
          section("Etapas para las que está habilitado") +
          checkRows(
            "stages",
            stages().map((s) => [s.id, s.name, false]),
          ) +
          line(
            "El rango incluye fines de semana. Un turno de 0 horas registra descanso. Reemplaza la disponibilidad de esa cuenta para esos días.",
          ),
        (fd) =>
          plantPost("shift", {
            ...Object.fromEntries(fd),
            stages: fd.getAll("stages"),
          }),
      );
      return;
    }
    if (action === "scenario") {
      const pending = records("material").filter(
        (m) =>
          (m.data.kit || m.data.critical) &&
          m.data.status !== "cancelado" &&
          m.data.delivered < m.data.quantity,
      );
      plantForm(
        "Simular producción",
        field("start", "Planificar a partir de", today(), {
          type: "date",
          required: true,
          full: true,
        }) +
          detail(
            "Probar fechas de entrega de material (" + pending.length + ")",
            pending
              .map((m) =>
                field(
                  m.id,
                  m.data.title + " · MAT-" + m.folio,
                  m.data.promised || "",
                  { type: "date" },
                ),
              )
              .join("") || line("Sin faltantes."),
          ),
        async (fd) => {
          const start = fd.get("start"),
            promises = {};
          for (const m of pending) {
            const d = fd.get(m.id);
            if (d && d !== m.data.promised) promises[m.id] = d;
          }
          const baseline = Object.keys(promises).length
            ? await plantPost("simulate", { start })
            : null;
          const result = await plantPost("simulate", { start, promises });
          S.nextScenario = {
            unit: S.projectId,
            start,
            promises,
            result,
            baseline,
          };
        },
        "Calcular escenario",
      );
      return;
    }
    if (action === "apply") {
      const s = S.scenario;
      plantForm(
        "Aplicar reprogramación",
        line(
          s.result.planned.length +
            " hojas recibirán fechas y técnico. Las actividades sin estimación conservarán su programación.",
        ) +
          line(
            "Las fechas de entrega a piso que modificaste en el escenario quedarán registradas.",
          ) +
          line(
            "La estimación supone que Calidad libera cada actividad a tiempo.",
          ),
        () =>
          plantPost("apply", {
            start: s.start,
            promises: s.promises,
            fingerprint: s.result.fingerprint,
          }),
        "Confirmar y aplicar",
      );
      return;
    }
  }
  let technicianMark = null,
    checkingShift = false;
  async function syncShift() {
    if (
      S.boot &&
      S.view === "inspection" &&
      !checkingShift &&
      !S.busy &&
      !document.hidden &&
      !$("#editor")?.open
    ) {
      checkingShift = true;
      try {
        await load();
      } catch {
      } finally {
        checkingShift = false;
      }
      return;
    }
    if (
      !S.boot ||
      !isTechnician() ||
      checkingShift ||
      S.busy ||
      document.hidden ||
      $("#editor")?.open
    )
      return;
    checkingShift = true;
    try {
      const { mark } = await api("/plant-pulse");
      if (mark !== technicianMark && !$("#editor")?.open && !S.busy) {
        await load();
        technicianMark = mark;
      }
    } catch {
    } finally {
      checkingShift = false;
    }
  }
  function qrEntry() {
    const value = new URLSearchParams(location.search || "").get("unidad");
    return value && /^[a-zA-Z0-9-]{1,80}$/.test(value) ? value : "";
  }
  function unitQr() {
    const url = new URL("/auteco.html", location.origin);
    url.searchParams.set("unidad", S.projectId);
    const qr = window.qrcode(0, "M");
    qr.addData(url.href);
    qr.make();
    dialog(
      "QR de la unidad " + esc(data().unit),
      '<div class="plant-qr">' +
        qr.createSvgTag({ cellSize: 5, margin: 22, scalable: true }) +
        "</div>" +
        line(
          "Escanea con la cámara del celular para abrir esta unidad con tu cuenta.",
        ) +
        '<div class="actions"><button type="button" id="saveQr" class="primary">Descargar etiqueta PDF</button></div>',
    );
    $("#saveQr").onclick = () => {
      const doc = new window.jspdf.jsPDF({ unit: "mm", format: [80, 100] });
      const count = qr.getModuleCount(),
        size = 56 / count;
      doc.setFillColor(21, 25, 35);
      for (let y = 0; y < count; y++)
        for (let x = 0; x < count; x++)
          if (qr.isDark(y, x))
            doc.rect(
              12 + x * size,
              21 + y * size,
              size + 0.015,
              size + 0.015,
              "F",
            );
      doc.setFont("helvetica", "bold");
      doc.setFontSize(12);
      doc.text("CARLAB  /  AUTECO", 40, 11, { align: "center" });
      doc.setFontSize(11);
      doc.text(doc.splitTextToSize(data().unit, 70).slice(0, 2), 40, 86, {
        align: "center",
      });
      doc.setFontSize(8);
      doc.text("Abrir hoja de ruta", 40, 97, { align: "center" });
      doc.save("AUTECO_QR_" + data().unit + ".pdf");
    };
  }
  function qrLogin() {
    const target = $("#app");
    target.innerHTML =
      '<div class="boot"><div class="plant-login"><strong>AUTECO</strong><h1>'+ (qrEntry()?"Acceso a la unidad":"Acceso a Almacén y Compras") +'</h1><form id="qrLogin"><label>Correo<input type="email" name="email" autocomplete="username" required></label><label>Contraseña<input type="password" name="password" autocomplete="current-password" required></label><p role="alert"></p><button class="primary">Entrar a mi jornada</button></form></div></div>';
    target.setAttribute("aria-busy", "false");
    $("#qrLogin").onsubmit = async (e) => {
      e.preventDefault();
      const form = e.target,
        button = form.querySelector("button");
      button.disabled = true;
      try {
        const r = await fetch("/api/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(Object.fromEntries(new FormData(form))),
        });
        const data = await r.json();
        if (!r.ok) throw Error(data.error || "No se pudo entrar.");
        localStorage.setItem("carlabToken", data.token);
        location.reload();
      } catch (err) {
        form.querySelector("p").textContent = err.message;
        button.disabled = false;
      }
    };
  }
  async function passportPdf() {
    const p = plantState(),
      doc = new window.jspdf.jsPDF({ unit: "mm", format: "letter" }),
      unit = S.projectId;
    const unitLabel = data().unit,
      projectTitle = data().title;
    const taskNames = new Map(records("task").map((t) => [t.id, t.data.title]));
    const attemptsFor = (c) =>
      p.trials
        .filter((t) => t.check_id === c.id)
        .slice()
        .reverse();
    const url = (id) => "/files/" + id;
    const rowData = [];
    for (const c of p.checks) {
      const attempts = attemptsFor(c);
      rowData.push([
        c.title,
        taskNames.get(c.task) || "Actividad",
        c.criterion,
        attempts.at(-1)?.result || "Pendiente",
      ]);
    }
    doc.setFontSize(11);
    doc.text("CARLAB  /  AUTECO", 16, 18);
    doc.setFontSize(21);
    doc.text("Pasaporte de pruebas", 16, 33);
    doc.setFontSize(10);
    doc.text(
      doc.splitTextToSize(
        unitLabel + " · " + projectTitle + " · " + purchaseStamp(Date.now()),
        180,
      ),
      16,
      44,
    );
    doc.autoTable({
      startY: 62,
      head: [["Prueba", "Actividad", "Criterio", "Último resultado"]],
      body: rowData.length ? rowData : [["Sin pruebas definidas", "", "", ""]],
      theme: "striped",
      styles: { fontSize: 9 },
      headStyles: { fillColor: [44, 49, 57] },
      margin: { bottom: 20 },
    });
    for (const c of p.checks) {
      doc.addPage();
      doc.setFontSize(15);
      const title = doc.splitTextToSize(c.title, 180);
      doc.text(title, 16, 20);
      const attempts = attemptsFor(c);
      doc.autoTable({
        startY: 25 + title.length * 5,
        body: [
          ["Actividad", taskNames.get(c.task) || "Actividad"],
          ["Criterio de aceptación", c.criterion],
          ...attempts.flatMap((a, i) => [
            [
              "Intento " + (i + 1),
              a.result +
                " · " +
                a.inspector +
                " · " +
                purchaseStamp(a.created_at),
            ],
            ["Observación", a.notes],
            ...(a.result === "rechazado"
              ? [
                  [
                    "Corrección",
                    a.fixed_at
                      ? a.fix +
                        " · " +
                        a.fixer +
                        " · " +
                        purchaseStamp(a.fixed_at)
                      : "Pendiente",
                  ],
                ]
              : []),
          ]),
        ],
        theme: "grid",
        columnStyles: { 0: { cellWidth: 40 } },
        styles: { fontSize: 9 },
        margin: { bottom: 20 },
      });
      for (const [i, a] of attempts.entries()) {
        if (!a.photo) continue;
        if (S.projectId !== unit)
          throw Error("Cambió la unidad. Genera el expediente nuevamente.");
        const blob = await api(url(a.photo), { binary: true });
        const printable =
          ["image/png", "image/jpeg"].includes(blob.type) &&
          blob.size <= 1024 * 1024
            ? blob
            : await imageBlob(blob);
        const buffer = new Uint8Array(await printable.arrayBuffer());
        const image = doc.getImageProperties(buffer);
        doc.addPage();
        doc.setFontSize(11);
        doc.text(
          doc.splitTextToSize(
            c.title + " · Evidencia del intento " + (i + 1),
            180,
          ),
          16,
          20,
        );
        const k = Math.min(180 / image.width, 202 / image.height);
        doc.addImage(
          buffer,
          image.fileType,
          16,
          44,
          image.width * k,
          image.height * k,
        );
      }
    }
    for (let i = 1; i <= doc.getNumberOfPages(); i++) {
      doc.setPage(i);
      doc.setFontSize(8);
      doc.text("AUTECO · " + i + " / " + doc.getNumberOfPages(), 16, 269);
    }
    doc.save("AUTECO_Pasaporte_" + unitLabel + ".pdf");
  }

  function directionPortfolio() {
    const units = S.boot.projects;
    const portfolio = S.view === "portfolio";
    const filter = S.directionFilter || "all";
    const match = (unit, key) => key === "all" || Number(unit.metrics?.[key]) > 0;
    const filtered = units.filter(unit => match(unit, filter));
    const total = key => units.reduce((sum, unit) => sum + Number(unit.metrics?.[key] || 0), 0);
    const filters = [["all","Todas"], ["blocked","Con bloqueos"], ["overdue","Con vencimientos"]];
    const meter = (label, value, type) => {
      const percent = Math.max(0, Math.min(100, Number(value) || 0));
      return '<label class="dir-meter ' + type + '"><span>' + label + '</span><b>' +
        percent.toLocaleString("es-MX") + '%</b><progress max="100" value="' + percent +
        '">' + percent + '%</progress></label>';
    };
    const card = unit => {
      const m = unit.metrics || {}, attr = 'data-id="' + esc(unit.id) + '"';
      const blocked = Number(m.blocked || 0), overdue = Number(m.overdue || 0);
      return '<article class="dir-unit"><header><strong>' + esc(unit.data.unit) + '</strong>' +
        status(unit.data.status) + '</header><h2>' + esc(unit.data.title) + '</h2>' +
        meter("Avance ejecutado",m.executed,"executed") + meter("Avance liberado",m.validated,"released") +
        '<div class="dir-signals"><span class="' + (blocked ? 'has-risk' : '') + '">' + blocked +
        (blocked === 1 ? ' bloqueo' : ' bloqueos') + '</span><span>' + overdue +
        (overdue === 1 ? ' actividad vencida' : ' actividades vencidas') + '</span></div>' +
        '<footer>' + btn("Ver unidad","select-project",attr,"dir-open") +
        btn("Prioridades","direction-attention",attr,"dir-secondary") +
        (unit.data.activeModelId || (unit.id === S.projectId && data().activeModelId)
          ? btn("Simulador 3D","direction-model",attr,"dir-secondary") : '') + '</footer></article>';
    };
    const stat = (value,label) => '<div><strong>' + value + '</strong><span>' + label + '</span></div>';
    const hero = '<header class="dir-hero"><div class="dir-hero-copy"><small>AUTECO / DIRECCIÓN</small><h1>' +
      (portfolio ? 'Panorama de fabricación' : 'Autobuses') + '</h1><div class="dir-stats">' +
      stat(units.length,"Unidades") + stat(total("blocked"),"Actividades bloqueadas") +
      stat(total("overdue"),"Actividades vencidas") + '</div></div></header>';
    if (!portfolio) return hero + '<div class="fleet-directory">' + units.map(unit =>
      '<article><div><small>' + esc(unit.data.unit) + '</small><h2>' + esc(unit.data.title) + '</h2></div>' +
      status(unit.data.status) + btn("Abrir unidad","select-project",'data-id="' + esc(unit.id) + '"',"dir-open") +
      '</article>').join("") + (!units.length ? line("Sin unidades registradas.") : "") + '</div>';
    return hero + '<section aria-label="Unidades de fabricación"><div class="dir-tools"><h2>Avance por unidad</h2>' +
      '<div class="dir-filters" role="group" aria-label="Filtrar unidades">' + filters.map(([key,label]) =>
        btn(label + ' <span>' + units.filter(unit=>match(unit,key)).length + '</span>',"direction-filter",
          'data-filter="' + key + '" aria-pressed="' + (filter === key) + '"')).join('') +
      '</div></div><div class="dir-units">' + filtered.map(card).join('') + '</div>' +
      (filtered.length ? '' : '<p class="dir-clear" role="status">' + (!units.length ? 'Sin unidades registradas.' :
        filter === 'blocked' ? 'Ninguna unidad tiene actividades bloqueadas.' : 'Ninguna unidad tiene actividades vencidas.') + '</p>') + '</section>';
  }

  function directionDaily(tasks, blocked, metric, day) {
    const scheduled = tasks.filter(({data:d}) => !["liberado","cancelado"].includes(d.status) &&
      (d.status === "en_proceso" || (d.start && d.start <= day && (d.end || d.start) >= day)));
    const date = new Intl.DateTimeFormat("es-MX",{weekday:"long",day:"numeric",month:"long",timeZone:"UTC"})
      .format(new Date(day+"T12:00:00Z"));
    const row = ({folio,data:d}) => '<details class="shift-row"><summary><span class="shift-dot"></span><span>' +
      '<small>HR-' + esc(folio) + ' · ' + esc(d.station || stageName(d.stage)) + '</small><strong>' + esc(d.title) +
      '</strong></span>' + status(d.status) + '<span class="shift-plus" aria-hidden="true"></span></summary>' +
      '<div class="shift-detail">' + line(d.instructions || "Sin instrucción registrada.") +
      (d.end ? line("Fecha objetivo · " + fmt(d.end)) : "") + '</div></details>';
    return '<header class="brief-title"><div><small>' + esc(data().unit) + ' / ' + esc(data().title) +
      '</small><h1>Hoy en planta</h1></div><time datetime="' + esc(day) + '">' + esc(date) + '</time></header>' +
      '<div class="shift-strip">' + [[scheduled.length,"Actividades de la jornada"],[blocked.length,"Bloqueos activos"],
      [(metric.validated || 0)+"%","Avance liberado"]].map(([n,label])=>'<div><strong>'+esc(n)+'</strong><span>'+label+'</span></div>').join("") +
      '</div><div class="shift-columns"><section class="shift-agenda"><h2>Agenda de producción</h2>' +
      (scheduled.map(row).join("") || line("Sin actividades programadas o en proceso.")) +
      '</section><aside class="shift-watch"><h2>Atención de planta</h2>' +
      (blocked.map(({data:d,folio})=>'<article><small>HR-' + esc(folio) + ' · ' + esc(d.station || stageName(d.stage)) +
      '</small><h3>' + esc(d.title) + '</h3>' + line(d.blockReason || "Motivo pendiente de registro.") + '</article>').join("") ||
      line("La unidad está libre de bloqueos registrados.")) + btn("Revisar prioridades","direction-attention",
      'data-id="'+esc(S.projectId)+'"',"dir-secondary") + '</aside></div>';
  }

  function directionView() {
    const project = S.boot.projects.find(p => p.id === S.projectId);
    const metric = project?.metrics || {};
    const tile = (label, value) => '<article class="card"><small>' + esc(label) +
      '</small><h2>' + esc(value ?? 0) + '</h2></article>';
    const grid = cards => '<div class="grid3">' + cards.join("") + '</div>';
    const progress = value => '<progress max="100" value="' + esc(value || 0) +
      '" aria-label="Avance liberado"></progress> <strong>' + esc(value || 0) + '%</strong>';
    if (["portfolio","projects"].includes(S.view)) return directionPortfolio();
    if (!project) return heading("Estado de planta","Sin unidades registradas.");
    if (S.view === "model") return '<section class="direction-studio">' + model() + '</section>';
    const tasks = records("task").filter(r => r.data.status !== "cancelado");
    const materials = records("material");
    const inspections = records("inspection");
    const changes = records("change");
    const pending = tasks.filter(r => r.data.status === "inspeccion");
    const blocked = tasks.filter(r => r.data.status === "bloqueado");
    const unfinished = r => !["cancelado","liberado"].includes(r.data.status);
    const day = today();
    const late = tasks.filter(r => unfinished(r) && r.data.end && r.data.end < day);
    const critical = materials.filter(r => r.data.critical && !["cancelado","entregado"].includes(r.data.status));
    const group = (title, rows) => '<details class="panel" ' + (rows.length ? 'open' : '') + '><summary>' +
      '<span>' + esc(title) + '</span><b class="dir-count">' + rows.length + '</b></summary>' + grid(rows.map(r => {
        const d = r.data;
        const fact = (label,value) => value ? '<div class="brief-fact"><small>' + esc(label) + '</small>' +
          line(value) + '</div>' : '';
        let body;
        if (r.kind === "material") {
          const quantity = Number(d.quantity || 0), received = Number(d.received || 0);
          body = fact("Recepción", received + " de " + quantity + " " + (d.unit || "")) +
            (quantity > 0 ? '<progress class="supply-meter" aria-label="Cantidad recibida" max="' + quantity +
              '" value="' + Math.min(quantity,received) + '"></progress>' : "") +
            fact("Entregado a planta",(d.delivered || 0) + " " + (d.unit || "")) +
            fact("Fecha requerida",d.needed && fmt(d.needed)) + fact("Observaciones",d.notes);
        } else if (r.kind === "change") {
          body = fact("Sistema",d.system) + fact("Problema detectado",d.problem) +
            fact("Solución propuesta",d.solution) + fact("Observaciones",d.notes);
        } else if (r.kind === "inspection") {
          body = fact("Actividad vinculada",find(d.taskId)?.data.title) + fact("Resultado de la revisión",d.notes);
        } else {
          body = fact("Estación",d.station || stageName(d.stage)) + fact("Objetivo",d.end && fmt(d.end)) +
            fact("Motivo del bloqueo",d.blockReason) + fact("Instrucción",d.instructions);
        }
        return '<article class="card director-record"><header><small>' + esc(data().unit) + ' · #' + esc(r.folio) +
          '</small>' + status(d.result || d.status) + '</header><h3>' + esc(d.title) + '</h3>' + body + '</article>';
      })) + '</details>';
    const detailCards = (label, cards) => cards.length
      ? '<details class="panel"><summary>' + esc(label) + ' · ' + cards.length + '</summary>' + grid(cards) + '</details>' : "";
    const title = NAV.find(([key]) => key === S.view)?.[2];
    const head = '<header class="brief-title"><div><small>' + esc(data().unit) + ' / ' + esc(data().title) +
      '</small><h1>' + esc(title) + '</h1></div></header>';
    function attentionGroups(groups) {
      const selected = groups.some(([key]) => key === S.directionPriority)
        ? S.directionPriority : (groups.find(([,rows]) => rows.length) || groups[0])[0];
      const controls = groups.map(([key,rows]) => btn('<b>' + rows.length + '</b><span>' + esc(key) + '</span>',
        "direction-priority",'data-priority="' + esc(key) + '" aria-pressed="' + (key === selected) + '"')).join("");
      const rows = groups.find(([key]) => key === selected)[1];
      return '<div class="dir-priorities" role="group" aria-label="Seleccionar prioridad">' + controls + '</div>' +
        (rows.length ? group(selected,rows) : '<p class="dir-clear" role="status">Sin pendientes en esta categoría.</p>');
    }
    switch (S.view) {
      case "attention": return head + attentionGroups([["Bloqueos activos",blocked],["Fechas objetivo vencidas",late],["Material crítico pendiente",critical],["En espera de calidad",pending]]);
      case "inspection": return head + group("En espera de liberación",pending) + group("Inspecciones registradas",inspections) +
        group("Actividades liberadas",tasks.filter(r => r.data.status === "liberado")) +
        detailCards("Dictámenes recientes",(S.bundle.decisions || []).map(d => '<article class="card"><small>' +
          esc(stamp(d.created_at)) + '</small><h3>' + esc(d.title) + '</h3>' +
          line((d.action === "calidad_autorizada" ? "Liberó " : "Devolvió ") + d.actor_name) + line(d.notes) + '</article>'));
      case "change": return head + group("Cambios de ingeniería registrados",changes) +
        detailCards("Revisiones originadas en esta unidad",(S.bundle.revisions || []).map(r =>
          '<article class="card"><small>Rev. ' + esc(r.seq) + '</small><h3>' + esc(r.title) + '</h3>' +
          line(r.instruction) + line(r.approved_at ? "Aprobada · " + stamp(r.approved_at) : "Pendiente de aprobación") + '</article>'));
      case "material": return head + group("Por surtir",materials.filter(r=>!["entregado","cancelado"].includes(r.data.status))) +
        group("Entregados",materials.filter(r=>r.data.status==="entregado"));
      case "floor": return directionDaily(tasks,blocked,metric,day);
      case "board": return head + '<div class="production-lanes">' +
        ["pendiente","programado","en_proceso","bloqueado","inspeccion","liberado"].map(state =>
          group(labels[state] || state,tasks.filter(r=>r.data.status===state))).join("") + '</div>';
      case "plant": return head + '<section class="phase-list">' + (metric.stages || []).map(s =>
        '<article><div><h3>' + esc(s.name) + '</h3><small>' + esc(s.tasks) +
        ' actividades</small></div><div>' + progress(Math.round(s.validated)) + '</div></article>').join("") + '</section>';
      default: return head + '<section class="command-metrics">' + grid([tile("Avance ejecutado",(metric.executed || 0)+"%"),tile("Avance liberado",(metric.validated || 0)+"%"),
        tile("Actividades",tasks.length),tile("Bloqueos",blocked.length),tile("En calidad",pending.length),tile("Materiales pendientes",metric.pendingMaterials)]) + '</section>' +
        btn("Consultar prioridades","direction-attention",'data-id="'+esc(S.projectId)+'"',"dir-open");
    }
  }

  const stockTemplates = [
    ["Tornillo M6 × 20 mm","pieza"],["Tuerca M6","pieza"],["Rondana M6","pieza"],
    ["Remache 3/16″","pieza"],["Sikaflex","cartucho"],["Cinta de enmascarar","rollo"],
    ["Cinta doble cara","rollo"],["Disco de corte","pieza"],["Lija grano 120","hoja"]
  ];
  function restock(item){
    const available=Number(item.balance)-Number(item.reserved||0);
    const gap=Math.max(0,Math.round((Number(item.target)-available)*1000)/1000);
    const needed=gap>0 && available<=Number(item.minimum);
    const packs=needed?Math.ceil(Math.round(gap*1000)/Math.round(Number(item.pack)*1000)):0;
    return {needed,gap,packs};
  }
  function stockSettings(item={}){
    return field("minimum","Avisar al llegar a",item.minimum ?? 0,{type:"number",min:0,required:true})+
      field("target","Existencia deseada",item.target ?? 0,{type:"number",min:0,required:true})+
      field("pack","Cantidad por presentación de compra",item.pack ?? 1,{type:"number",min:0.001,required:true});
  }
  const needText=i=>{
    const {gap,packs}=restock(i);
    return "Faltan "+gap+" "+i.unit+" para la meta. Pedir "+packs+" presentación(es) de "+Number(i.pack)+".";
  };
  async function stockNews(open=false){
    const news=await api("/warehouse/news");
    const events=news.events || [];
    const newest=[news.changes[0]?.id,events[0]?.id].filter(Boolean).join("/");
    const key="auteco:noticias:"+S.boot.user.id;
    let seen="";
    try{seen=localStorage.getItem(key)||"";}catch{}
    if(open){
      const names={calidad_autorizada:"Calidad liberó",calidad_devuelta:"Regresó a producción",revision_propuesta:"Revisión de ingeniería",solicitud_por_bloqueo:"Solicitud por bloqueo"};
      dialog("Avisos de planta",'<h3>Reposición pendiente</h3>'+ (news.shortages.map(i=>line(i.name+" · "+needText(i))).join("")||line("Sin reposiciones pendientes."))+
        '<h3>Calidad e ingeniería</h3>'+(events.map(e=>line(stamp(e.created_at)+' · '+e.unit+' · '+names[e.action]+' · '+e.title)).join('')||line('Sin novedades.'))+'<h3>Últimos movimientos de almacén</h3>'+(news.changes.map(m=>line(stamp(m.created_at)+" · "+m.actor+" · "+m.name+" · "+(Number(m.delta)>0?"+":"")+Number(m.delta)+" "+m.unit)).join("")||line("Sin movimientos.")),null);
      try{localStorage.setItem(key,newest);seen=newest;}catch{}
    }
    const b=document.querySelector('[data-action="stock-news"]');
    S.newsLabel="Avisos"+(news.shortages.length?" · "+news.shortages.length+" por surtir":"")+(newest && newest!==seen?" • Nuevo":"");
    if(b)b.textContent=S.newsLabel;
  }
  function planSupply(){
    const items=S.warehouse.items.filter(i=>i.category==="Insumo");
    if(!items.length){notify("Da de alta al menos un insumo.");return;}
    dialog("Preparar un lote",field("supplyItem","Insumo",items[0].id,{items:items.map(i=>[i.id,i.name])})+
      field("supplyUnits","Autobuses a fabricar",1,{type:"number",min:1})+
      field("supplyRate","Cantidad prevista por autobús","",{type:"number",min:0})+
      '<div id="supplyEstimate" class="panel" aria-live="polite"></div>',null);
    const itemInput=$('[name="supplyItem"]'),units=$('[name="supplyUnits"]'),rate=$('[name="supplyRate"]');
    function update(reset){
      const i=items.find(i=>i.id===itemInput.value);
      const rows=S.warehouse.usage.filter(r=>r.id===i.id);
      if(reset) rate.value=rows.length?(rows.reduce((sum,r)=>sum+Number(r.used),0)/rows.length).toFixed(3):"";
      const buses=Number(units.value),perBus=Number(rate.value);
      const format=n=>n.toLocaleString("es-MX",{maximumFractionDigits:3});
      const required=buses*perBus,gap=Math.max(0,required-(i.balance-(i.reserved||0)));
      $("#supplyEstimate").innerHTML=line("Unidad de medida: "+i.unit+" · Existencia: "+format(Number(i.balance)))+
        line(rows.length?"Referencia histórica: "+rows.length+" autobús(es) con consumo registrado.":"Captura el consumo previsto de la hoja de ruta.")+
        (Number.isSafeInteger(buses)&&buses>0&&Number.isFinite(required)&&perBus>0?
        line("Requerido para el lote: "+format(required)+" "+i.unit)+line(gap>0?"Faltan "+format(gap)+" "+i.unit+" · Comprar "+Math.ceil(Math.round(gap*1000)/Math.round(Number(i.pack)*1000))+" presentación(es).":"El inventario cubre el lote."):
        line("Indica el número de autobuses y la cantidad por autobús."));
    }
    itemInput.onchange=()=>update(true);units.oninput=rate.oninput=()=>update(false);update(true);
  }
  function warehouseView() {
    const {items=[],moves=[]}=S.warehouse || {};
    const writable=!corporateReader() && (["admin","almacen"].includes(S.boot.user.role) || S.boot.floorSupervisor);
    const totals=new Map();
    for(const row of S.warehouse?.usage || []) {
      if(!totals.has(row.id)) totals.set(row.id,{name:row.name,unit:row.unit,rows:[],sum:0});
      const total=totals.get(row.id);
      total.rows.push(row); total.sum+=Number(row.used);
    }
    const report='<section class="panel"><h2>Consumo promedio por autobús</h2>'+line("Por insumo, entre las unidades que registraron uso en una hoja de ruta.")+
      [...totals.values()].map(t=>'<details><summary>'+esc(t.name)+' · '+esc((t.sum/t.rows.length).toLocaleString("es-MX",{maximumFractionDigits:3}))+' '+esc(t.unit)+'/autobús</summary>'+
        t.rows.map(r=>line(r.bus+" · "+Number(r.used)+" "+t.unit)).join("")+'</details>').join("")+
      (!totals.size?line("Sin consumos registrados en hojas de ruta."):"")+'</section>';
    const shortages=items.filter(i=>restock(i).needed);
    const filter=S.stockFilter || "all";
    const replenish='<section class="panel"><h2>Qué comprar · '+shortages.length+'</h2>'+
      (shortages.map(i=>line(i.name+" · "+needText(i))).join("")||line("Sin faltantes según los mínimos configurados."))+
      (shortages.length?btn("Copiar lista para compras","stock-copy","","small"):"")+'</section>';
    const categories=writable?'<div class="stock-launch">'+[["Insumo","Material o insumo","Consumibles y suministros"],["Herramienta","Herramienta","Equipo para préstamo"],["Refacción","Refacción","Piezas de reemplazo"]].map(([type,label,detail])=>btn('<strong>'+label+'</strong><small>'+detail+'</small><span aria-hidden="true">＋</span>',"stock-type",'data-type="'+type+'" aria-label="Agregar '+label+'"')).join("")+'</div>':"";
    const templates=writable?'<details class="panel" '+(!items.length?"open":"")+'><summary>Alta rápida de insumos frecuentes</summary><div class="actions">'+stockTemplates.map(([name],n)=>btn(esc(name),"stock-template",'data-index="'+n+'"',"small")).join("")+'</div></details>':"";
    const toolbar='<div class="toolbar"><input type="search" id="stockSearch" placeholder="Buscar por artículo o medida" aria-label="Buscar artículo" value="'+esc(S.stockSearch||"")+'">'+[["all","Todos"],["low","Por surtir"],["unset","Sin meta"]].map(([key,label])=>
      btn(label,"stock-filter",'data-key="'+key+'" aria-pressed="'+(filter===key)+'"',filter===key?"primary":"")).join("")+'</div>';
    const groups=["Insumo","Herramienta","Refacción"].map(category=>{
      const rows=items.filter(i=>i.category===category && (filter==="all" || (filter==="low"?restock(i).needed:!Number(i.target))));
      return '<section class="panel"><h2>'+({Insumo:'Insumos',Herramienta:'Herramientas','Refacción':'Refacciones'}[category])+' · '+rows.length+'</h2><div class="grid3">'+rows.map(i=>
        '<article class="card" data-stock-name="'+esc(foldText(i.name))+'" '+(!foldText(i.name).includes(foldText(S.stockSearch))?'hidden':'')+'><h3>'+esc(i.name)+'</h3><h2>'+esc(Number(i.balance))+' <small>'+esc(i.unit)+'</small></h2>'+
        line((i.location?i.location+" · ":"")+"Disponible "+Number((i.balance-(i.reserved||0)).toFixed(3))+" · Reservado "+Number(i.reserved||0))+line(Number(i.target)?"Mínimo "+Number(i.minimum)+" · Meta "+Number(i.target):"Reposición sin configurar")+
        (S.procurement?btn("Ficha y QR","wh-open",qrAttr("item",i.id)):"")+(writable?btn("Reposición","stock-config",'data-id="'+esc(i.id)+'"',"small")+btn("Entrada","stock-in",'data-id="'+esc(i.id)+'"')+btn("Salida","stock-out",'data-id="'+esc(i.id)+'"')+btn("Editar ficha","stock-rename",'data-id="'+esc(i.id)+'"'):"")+'</article>'
      ).join("")+'</div>'+(!rows.length?line("Sin artículos registrados."):"")+'</section>';
    }).join("");
    return heading("Almacén","Existencias compartidas de toda la planta AUTECO.",(S.procurement?btn("Escanear QR","wh-scan"):"")+btn("Preparar un lote","stock-plan")+(writable?btn("Alta de artículo","stock-new","","primary"):""))+categories+replenish+templates+toolbar+groups+report+
      '<details class="panel"><summary>Últimos movimientos · '+moves.length+'</summary>'+moves.map(m=>line(stamp(m.created_at)+" · "+m.actor+" · "+m.name+" · "+(Number(m.delta)>0?"+":"")+Number(m.delta)+" "+m.unit+" · "+[m.bus,m.folio && "HR-"+m.folio,m.area,m.note].filter(Boolean).join(" · "))+photoButton(m.photo)).join("")+'</details>';
  }
  function stockForm(action,id,template=[],category="Insumo") {
    if(action==="stock-new")return plantForm("Alta de artículo",field("name","Artículo, medida y especificación",template[0] || "",{required:true})+
      field("location","Ubicación física","")+field("category","Tipo",category,{items:["Insumo","Herramienta","Refacción"]})+field("unit","Unidad de medida",template[1] || "pieza",{required:true})+field("opening","Conteo físico inicial",0,{type:"number",min:0,required:true})+stockSettings()+photoInputs(),
      async fd=>api("/warehouse/items",{method:"POST",body:{...Object.fromEntries(fd),photo:await photoPayload(fd)}}),"Crear artículo",true);
    const item=S.warehouse.items.find(i=>i.id===id);
    if(!item)return;
    if(action==="stock-config")return plantForm("Reposición · "+esc(item.name),line("Todas las cantidades se expresan en "+item.unit+".")+stockSettings(item),
      fd=>api("/warehouse/items",{method:"POST",body:{id:item.id,category:item.category,name:item.name,unit:item.unit,configure:true,...Object.fromEntries(fd)}}),"Guardar reposición",true);
    if(action==="stock-rename")return plantForm("Renombrar artículo",field("name","Nombre",item.name,{required:true})+field("location","Ubicación física",item.location||""),
      fd=>api("/warehouse/items",{method:"POST",body:{id:item.id,name:fd.get("name"),location:fd.get("location"),category:item.category,unit:item.unit}}),"Guardar nombre",true);
    const key=crypto.randomUUID(),type=action==="stock-in"?"entrada":"salida";
    plantForm(type==="entrada"?"Entrada al almacén":"Salida del almacén",line(item.name+" · Disponible: "+item.balance+" "+item.unit)+
      (type==="entrada"?field("stockPacks","Presentaciones recibidas","",{type:"number",min:0,hint:"Cada presentación contiene "+Number(item.pack||1)+" "+esc(item.unit)+"."}):"")+field("quantity","Cantidad ("+esc(item.unit)+")","",{type:"number",required:true,min:0})+
      (type==="salida"?field("area","Área de destino","",{required:true,items:[["","Selecciona el área"],...new Set([...stages().map(s=>s.name),...records("task").map(r=>r.data.station).filter(Boolean),"Servicios generales"])]}):"")+
      field("note","Referencia, destino o responsable","",{required:true,full:true})+photoInputs(),
      async fd=>api("/warehouse/moves",{method:"POST",body:{id:key,item:id,type,quantity:fd.get("quantity"),area:fd.get("area"),note:fd.get("note"),photo:await photoPayload(fd)}}) ,"Registrar movimiento",true);
    if(type==="entrada"){const f=$("#editForm");f.elements.stockPacks.oninput=e=>{if(e.target.value!=="")f.elements.quantity.value=Number((Number(e.target.value)*Number(item.pack||1)).toFixed(3));};}
  }
  function view() {
    if(productionDesk())return shiftView();
    if(S.procurement && ["buying","warehouse","orders","prices"].includes(S.view)){
      const main=procurementView();
      if(S.view==="warehouse"){
        const catalog=S.stockPage==="catalog";
        return '<section class="stock-desk"><nav class="stock-switch" aria-label="Secciones de almacén">'+
          btn("Operación","stock-page",'data-key="operations" aria-pressed="'+!catalog+'"')+
          btn("Inventario y altas","stock-page",'data-key="catalog" aria-pressed="'+catalog+'"')+'</nav>'+(catalog?warehouseView():main)+'</section>';
      }
      if(S.view==="buying" && records("material").length)return main+'<details class="panel"><summary>Solicitudes individuales anteriores</summary>'+buyingView()+'</details>';
      return main;
    }
    if(["prices","orders"].includes(S.view) && allowedView(S.view)) return buyerDesk();
    if(S.view==="buying" && allowedView("buying")) return S.bundle ? buyingView() : heading("Compras","Selecciona o crea una unidad para registrar solicitudes.");
    if(S.view==="warehouse") return warehouseView();
    if (!allowedView(S.view)) S.view = "floor";
    if (S.boot.user.role === "directivo" || ["portfolio","attention"].includes(S.view)) return '<section class="dir-workspace">' + directionView() + '</section>';
    if (isTechnician() && !S.bundle)
      return noData(
        "Aún no tienes asignaciones",
        "Tus trabajos aparecerán aquí cuando Producción asigne una tarea a tu cuenta.",
      );
    if (S.view === "floor" && S.bundle) return floorView();
    if(S.view==="floor"&&productionDesk())return productionBar()+line("Sin unidades registradas.");
    if (S.view === "plant" && S.bundle && !isTechnician()) return plantView();
    if (S.view === "projects") return projects();
    if (!S.bundle) return projects();
    const views = {
      overview,
      planning,
      board,
      material,
      person: personnel,
      model,
      history,
      settings,
    };
    if (views[S.view]) return views[S.view]();
    if (S.view === "tasks")
      return (
        heading(
          "Hojas de ruta",
          "Instrucción de fabricación: fechas, responsable, dependencias, equipo y evidencias.",
          btn("Exportar PDF", "pdf") +
            btn("+ Hoja de ruta", "new", 'data-kind="task"', "primary"),
        ) +
        taskToolbar() +
        taskTable(filteredTasks())
      );
    return generic(S.view);
  }
  function field(
    name,
    label,
    value = "",
    {
      type = "text",
      required = false,
      full = false,
      items = null,
      hint = "",
      min = null,
      max = null,
      step = "0.01",
      disabled = false,
    } = {},
  ) {
    const attrs = `name="${name}" ${required ? "required" : ""} ${disabled ? "disabled" : ""}`;
    let input = items
      ? `<select ${attrs}>${options(items, value)}</select>`
      : type === "textarea"
        ? `<textarea ${attrs}>${esc(value)}</textarea>`
        : `<input ${attrs} type="${type}" value="${esc(value)}" ${min !== null ? `min="${min}"` : ""} ${max !== null ? `max="${max}"` : ""} ${type === "number" ? 'step="'+step+'"' : ""}>`;
    return `<label class="field ${full ? "full" : ""}">${label}${input}${hint ? `<small>${hint}</small>` : ""}</label>`;
  }
  function check(name, label, value) {
    return `<label class="field check full"><input type="checkbox" name="${name}" ${value ? "checked" : ""}>${label}</label>`;
  }
  function closeDialog() {
    if (
      $("#editForm")?.dataset.dirty === "true" &&
      !confirm("Tienes cambios sin guardar. ¿Cerrar el formulario?")
    )
      return;
    stopScanner();
    $("#editor").close();
    document.body.classList.remove("modal-open");
    if (closeDialog.url) {
      URL.revokeObjectURL(closeDialog.url);
      closeDialog.url = "";
    }
  }
  function dialog(title, content, submit, reviewActions = null) {
    stopScanner();
    const el = $("#editor");
    el.classList.toggle("qc-dialog", reviewActions !== null);
    el.classList.remove("qc-confirm");
    if (
      closeDialog.url &&
      reviewActions === null &&
      !content.includes(closeDialog.url)
    ) {
      URL.revokeObjectURL(closeDialog.url);
      closeDialog.url = "";
    }
    el.innerHTML = `<div class="dialog-head"><h2 id="dialogTitle">${title}</h2>${btn("✕", "close", 'aria-label="Cerrar"', "ghost")}</div><div class="dialog-body">${content}</div>${reviewActions ? '<div class="qc-bar">' + reviewActions + "</div>" : ""}`;
    document.body.classList.add("modal-open");
    if (!el.open) el.showModal();
    const form = $("#editForm");
    if (form) {
      form.addEventListener(
        "invalid",
        (event) => {
          const section = event.target.closest("details");
          if (section) section.open = true;
        },
        true,
      );
      form.addEventListener("input", () => (form.dataset.dirty = "true"));
      form.addEventListener("change", () => (form.dataset.dirty = "true"));
      form.addEventListener("submit", async (e) => {
        e.preventDefault();
        if (S.busy) return;
        S.busy = true;
        const button = form.querySelector("[type=submit]");
        button.disabled = true;
        $("#formError").textContent = "";
        try {
          const afterSave=await submit(new FormData(form), form);
          form.dataset.dirty = "false";
          closeDialog();
          await load();
          if(typeof afterSave==="function")afterSave();
          notify(
            form.dataset.simulation
              ? "Escenario calculado. Revisa las fechas antes de aplicar."
              : "Guardado correctamente.",
          );
        } catch (error) {
          if ($("#formError")) $("#formError").textContent = error.message;
          else
            notify(
              "Cambios guardados. Error al actualizar la vista: " +
                error.message,
              true,
            );
          button.disabled = false;
        } finally {
          S.busy = false;
        }
      });
    }
  }
  function formWrap(content, extra = "", quality = false) {
    if (corporateReader() || (S.boot?.user.role === "supervisor" && !quality))
      return (
        '<fieldset disabled class="form-grid">' +
        content +
        "</fieldset>" + (corporateReader()?extra:"") +
        btn("Cerrar", "close")
      );
    return `<form id="editForm"><div class="form-grid">${content}</div><div id="formError" class="form-error" role="alert"></div><div class="form-footer"><small>Los cambios se guardan al confirmar.<br>Las fechas usan la zona de Mazatlán.</small><div class="actions">${extra}${btn("Cancelar", "close")}<button type="submit" class="primary">Guardar</button></div></div></form>`;
  }
  const taskOptions = () => [
    ["", "General / sin vincular"],
    ...records("task")
      .filter((r) => r.data.status !== "cancelado")
      .map((r) => [r.id, r.data.title]),
  ];
  const section = (t) => `<div class="section-label">${t}</div>`;
  function filesField(r, kind) {
    if(corporateReader())return "";
    const list =
      kind === "document" ? r?.data.files || [] : r?.data.evidence || [];
    return (
      section("Archivos y evidencias") +
      `<div class="field full"><span>Archivos actuales</span>${
        list
          .map((id) => {
            const f = S.bundle.files.find((f) => f.id === id);
            return f
              ? `<label class="field check"><input type="checkbox" name="attached" value="${id}" checked>${esc(f.label)} ${btn("Descargar", "download", `data-id="${id}"`, "small")}</label>`
              : "";
          })
          .join("") || "<small>Sin archivos adjuntos.</small>"
      }</div><label class="field full">Agregar ${kind === "document" ? "documentos o fotos" : "fotografías"}<input name="uploads" type="file" multiple accept="${kind === "document" ? ".pdf," : ""}image/jpeg,image/png,image/webp"><span class="upload-note">Máximo 8 MB por archivo. Las fotos se ajustan a 1,600 px antes de guardar.</span></label>`
    );
  }
  const taskSuggestions = [
    ["Pintura estructural", "04"],
    ["Laminado exterior", "05"],
    ["Ajuste de puerta", "06"],
    ["Canalización eléctrica", "07"],
  ];
  function taskFields(d, r) {
    const technicians = (S.boot.technicians || []).map((u) => [u.id, u.nombre]);
    if (d.technicianId && !technicians.some(([id]) => id === d.technicianId))
      technicians.push([d.technicianId, "Cuenta asignada anteriormente"]);
    const group = (title, contents, open = false) =>
      `<details class="task-fold" ${open ? "open" : ""}><summary>${title}</summary><div class="form-grid">${contents}</div></details>`;
    const dates =
      field("start", "Inicio", d.start, { type: "date" }) +
      field("end", "Fecha objetivo", d.end, { type: "date" });
    const suggestions = r
      ? ""
      : '<div class="task-shortcuts"><span>Actividades frecuentes</span>' +
        taskSuggestions
          .map(([title], i) =>
            btn(title, "task-template", 'data-idx="' + i + '"', "small"),
          )
          .join("") +
        "</div>";
    const configuredStages = stages();
    const stations = new Set(configuredStages.map((stage) => stage.name));
    // Keep a previously assigned station available when editing its own sheet.
    if (d.station) stations.add(d.station);
    const orders = new Set(configuredStages.map((_, index) => index + 1));
    orders.add(1);
    for (const task of records("task")) {
      if (task.data.station) stations.add(task.data.station);
      if (task.data.processOrder) orders.add(Number(task.data.processOrder));
    }
    if (d.processOrder) orders.add(Number(d.processOrder));
    const lastOrder = Math.max(...orders);
    if (lastOrder < 99999) orders.add(lastOrder + 1);
    const basics =
      suggestions +
      field("processOrder", "Orden en el proceso", d.processOrder || (r ? "" : 1), {
        items: [["", "Sin orden asignado"], ...[...orders].sort((a, b) => a - b).map(n => [n, "Paso " + n])],
      }) +
      field("station", "Estación de trabajo", d.station || "", {
        items: [["", "Usar la etapa seleccionada"], ...Array.from(stations, name => [name, name])],
      }) +
      field("title", "Actividad", d.title, { required: true, full: true }) +
      field("stage", "Etapa", d.stage || stages()[0]?.id, {
        items: stages().map((s) => [s.id, s.name]),
      }) +
      field("technicianId", "Técnico asignado", d.technicianId, {
        items: [["", "Asignar después"], ...technicians],
      }) +
      dates +
      '<div class="task-shortcuts"><span>Programar</span>' +
      btn("Hoy", "task-date", 'data-days="0"', "small") +
      btn("Mañana", "task-date", 'data-days="1"', "small") +
      "</div>";
    const stateControl = field("status", "Estado", d.status || "pendiente", {
      items: S.boot.states.filter(
        (s) =>
          s !== "liberado" || S.boot.canValidate || d.status === "liberado",
      ),
    });
    const assignments =
      field("priority", "Prioridad", d.priority || "normal", {
        items: ["normal", "alta", "urgente"],
      }) +
      stateControl +
      field("personId", "Personal del proyecto", d.personId, {
        items: [
          ["", "Sin asignar"],
          ...records("person")
            .filter((p) => p.data.status === "activo" || p.id === d.personId)
            .map((p) => [p.id, p.data.title]),
        ],
      }) +
      field("owner", "Cuadrilla o responsable adicional", d.owner) +
      field("hours", "Horas estimadas", d.hours ?? 0, {
        type: "number",
        min: 0,
      }) +
      field("weight", "Peso en la etapa", d.weight ?? 1, {
        type: "number",
        min: 0.01,
      }) +
      field("blockOwner", "Quién atiende el bloqueo", d.blockOwner) +
      field("blockReason", "Motivo del bloqueo", d.blockReason);
    const dependencies = records("task").filter(
      (t) =>
        t.id !== r?.id &&
        (t.data.status !== "cancelado" ||
          (d.dependencies || []).includes(t.id)),
    );
    const links =
      field("parentId", "Actividad principal", d.parentId, {
        items: taskOptions().filter(([id]) => id !== r?.id),
        full: true,
      }) +
      '<div class="field full">Actividades previas<div class="checks">' +
      (dependencies
        .map(
          (t) =>
            '<label><input type="checkbox" name="dependencies" value="' +
            esc(t.id) +
            '" ' +
            ((d.dependencies || []).includes(t.id) ? "checked" : "") +
            ">" +
            esc(t.data.title) +
            "</label>",
        )
        .join("") || "<small>Sin actividades previas disponibles.</small>") +
      "</div></div>" +
      check(
        "qualityRequired",
        "Requiere inspección aprobada",
        d.qualityRequired !== false,
      );
    return (
      basics +
      group(
        "Instrucciones y equipo",
        field(
          "instructions",
          "Trabajo y criterio de aceptación",
          d.instructions,
          { type: "textarea", full: true },
        ) +
          field("equipment", "Equipo y herramientas", d.equipment, {
            type: "textarea",
            full: true,
          }),
      ) +
      group(
        "Responsables y seguimiento",
        assignments,
        d.status === "bloqueado",
      ) +
      group("Dependencias y calidad", links) +
      group(
        "Fotos y evidencias" +
          (d.evidence?.length ? " (" + d.evidence.length + ")" : ""),
        filesField(r, "task"),
      )
    );
  }
  function applyTaskShortcut(button) {
    const form = $("#editForm");
    if (!form) return;
    if (button.dataset.action === "task-template") {
      const [title, stage] = taskSuggestions[Number(button.dataset.idx)];
      if (
        form.elements.title.value &&
        form.elements.title.value !== title &&
        !confirm("¿Reemplazar el nombre de esta actividad?")
      )
        return;
      form.elements.title.value = title;
      if ([...form.elements.stage.options].some((o) => o.value === stage))
        form.elements.stage.value = stage;
      form.elements.technicianId.focus();
    } else {
      const day = new Date(today() + "T12:00:00Z");
      day.setUTCDate(day.getUTCDate() + Number(button.dataset.days));
      const previous = form.elements.start.value,
        date = day.toISOString().slice(0, 10);
      form.elements.start.value = date;
      if (
        !form.elements.end.value ||
        form.elements.end.value === previous ||
        form.elements.end.value < date
      )
        form.elements.end.value = date;
    }
    form.dataset.dirty = "true";
  }

  function editRecord(kind, r = null, preset = {}) {
    const d = { ...r?.data, ...preset };
    let fields = field(
      "title",
      kind === "person" ? "Nombre completo" : "Título",
      d.title,
      { required: true, full: true },
    );
    if (kind === "task") fields = taskFields(d, r);
    if (kind === "material")
      fields +=
        field("taskId", "Actividad vinculada", d.taskId, {
          items: taskOptions(),
          full: true,
        }) +
        field("category", "Tipo", d.category || "material", {
          items: [
            "material",
            "herramienta",
            "equipo",
            "consumible",
            ["refaccion","Refacción"],
            "componente",
            "servicio",
          ],
        }) +
        field("status", "Estado", d.status || "solicitado", {
          items: [
            "solicitado",
            ...(d.status === "autorizado" ? ["autorizado"] : []),
            ...(r?.supervisor_signed ? ["en_adquisicion","parcial","entregado"] : ["en_adquisicion","parcial","entregado"].filter(state=>state===d.status)),
            "cancelado",
          ],
        }) +
        field("quantity", "Cantidad solicitada", d.quantity ?? 1, {
          type: "number",
          min: 0.01,
        }) +
        field("unit", "Unidad de medida", d.unit || "pieza", {
          required: true,
        }) +
        field("received", "Cantidad recibida", d.received ?? 0, {
          type: "number",
          min: 0,
        }) +
        field(
          "delivered",
          "Cantidad entregada a producción",
          d.delivered ?? 0,
          { type: "number", min: 0 },
        ) +
        check("kit", "Pieza obligatoria del kit de esta actividad", d.kit) +
        field("promised", "Entrega prevista a piso", d.promised, {
          type: "date",
        }) +
        field("needed", "Fecha requerida", d.needed, { type: "date" }) +
        check(
          "critical",
          "Crítico: impide iniciar o liberar la actividad hasta entregarlo",
          d.critical,
        ) +
        field("notes", "Especificaciones / notas", d.notes, {
          type: "textarea",
          full: true,
        });
    if (kind === "person")
      fields +=
        field("area", "Área / especialidad", d.area) +
        field("capacity", "Disponibilidad semanal (horas)", d.capacity ?? 48, {
          type: "number",
          min: 0.01,
        }) +
        field("status", "Disponibilidad", d.status || "activo", {
          items: ["activo", "inactivo"],
        }) +
        field("notes", "Observaciones", d.notes, {
          type: "textarea",
          full: true,
        });
    if (kind === "inspection")
      fields +=
        field("taskId", "Actividad inspeccionada", d.taskId, {
          items: taskOptions(),
          required: true,
          full: true,
        }) +
        field("result", "Dictamen", d.result || "pendiente", {
          items: S.boot.canValidate
            ? ["pendiente", "aprobado", "rechazado"]
            : ["pendiente"],
          disabled: !S.boot.canValidate,
        }) +
        field("notes", "Criterio, hallazgos y retrabajo requerido", d.notes, {
          type: "textarea",
          full: true,
        }) +
        filesField(r, kind);
    if (kind === "change")
      fields +=
        field("system", "Sistema afectado", d.system) +
        field("status", "Estado", d.status || "propuesto", {
          items: S.boot.canValidate
            ? [
                "propuesto",
                "en_desarrollo",
                "en_pruebas",
                "aprobado",
                "implementado",
                "rechazado",
              ]
            : ["propuesto", "en_desarrollo", "en_pruebas", "rechazado"],
        }) +
        field("taskId", "Actividad relacionada", d.taskId, {
          items: taskOptions(),
          full: true,
        }) +
        field("problem", "Problema detectado", d.problem, {
          type: "textarea",
          full: true,
        }) +
        field("solution", "Solución propuesta / ejecutada", d.solution, {
          type: "textarea",
          full: true,
        }) +
        field("notes", "Validación y notas técnicas", d.notes, {
          type: "textarea",
          full: true,
        }) +
        filesField(r, kind);
    if (kind === "log")
      fields +=
        field("date", "Fecha de jornada", d.date || today(), {
          type: "date",
          required: true,
        }) +
        field("people", "Personal participante", d.people) +
        field("taskId", "Actividad vinculada", d.taskId, {
          items: taskOptions(),
          full: true,
        }) +
        field("done", "Trabajos realizados", d.done, {
          type: "textarea",
          full: true,
        }) +
        field("problems", "Problemas encontrados y solución", d.problems, {
          type: "textarea",
          full: true,
        }) +
        field("next", "Pendientes y siguiente jornada", d.next, {
          type: "textarea",
          full: true,
        }) +
        filesField(r, kind);
    if (kind === "document")
      fields +=
        field("category", "Categoría", d.category || "Plano", {
          items: [
            "Plano",
            "Diagrama eléctrico",
            "Diagrama neumático",
            "Procedimiento",
            "Manual",
            "Componente",
            "Plantilla de corte",
            "Solución técnica",
          ],
        }) +
        field("revision", "Revisión", d.revision || "A") +
        field("notes", "Descripción / instrucciones", d.notes, {
          type: "textarea",
          full: true,
        }) +
        filesField(r, kind);
    let extra =
      r && kind === "task" ? btn("PDF", "task-pdf", `data-id="${r.id}"`) : "";
    if(corporateReader() && r){
      const attached=r.data.files||r.data.evidence||[];
      extra+=attached.map(id=>S.bundle.files.find(f=>f.id===id)).filter(Boolean).map(fileRow).join("");
    }
    dialog(
      (corporateReader() ? "Consultar" : r ? "Editar" : "Nuevo") +
        " · " +
        {
          task: "Hoja de ruta",
          material: "Solicitud",
          person: "Personal",
          inspection: "Inspección",
          change: "Cambio de ingeniería",
          log: "Bitácora",
          document: "Documento",
        }[kind],
      formWrap(fields+(kind==="task"?routeSupplies(r):""), extra, !!r && kind==="material" && canManageRequest()),
      async (fd) => {
        const payload = {};
        for (const [k, v] of fd.entries())
          if (!["uploads", "attached", "dependencies"].includes(k))
            payload[k] = v;
        if (kind === "task") {
          payload.dependencies = fd.getAll("dependencies");
          payload.qualityRequired = fd.has("qualityRequired");
        }
        if (kind === "material") {
          payload.critical = fd.has("critical");
          payload.kit = fd.has("kit");
        }
        if (kind === "inspection" && !S.boot.canValidate)
          payload.result = d.result || "pendiente";
        if (
          ["task", "inspection", "change", "log", "document"].includes(kind)
        ) {
          const key = kind === "document" ? "files" : "evidence";
          payload[key] = fd.getAll("attached");
          for (const file of fd.getAll("uploads").filter((f) => f.size)) {
            const f = await uploadFile(
              file,
              kind === "document" ? "document" : "evidence",
              file.name,
              "",
            );
            payload[key].push(f.id);
          }
        }
        await api(
          r && kind==="material" && canManageRequest() ? "/purchases/"+r.id+"/edit" : r ? "/records/" + r.id : "/projects/" + S.projectId + "/records",
          {
            method: r && !(kind==="material" && canManageRequest()) ? "PATCH" : "POST",
            body: r
              ? { version: r.version, data: payload }
              : { kind, data: payload },
          },
        );
      },
    );
  }
  function editProject(mode) {
    const isEdit = mode === "edit",
      d = isEdit ? data() : {},
      title = isEdit ? "Editar expediente" : "Nuevo autobús";
    let fields =
      field("title", "Nombre del proyecto", d.title, {
        required: true,
        full: true,
      }) +
      field("unit", "Número de unidad / proyecto", d.unit, { required: true }) +
      field("model", "Modelo", d.model) +
      field("serial", "Serie / VIN", d.serial) +
      field("manager", "Responsable de fabricación", d.manager) +
      field("start", "Fecha de inicio", d.start || today(), { type: "date" }) +
      field("target", "Terminación objetivo", d.target, { type: "date" }) +
      field("specifications", "Especificaciones técnicas", d.specifications, {
        type: "textarea",
        full: true,
      });
    if (isEdit)
      fields += field("status", "Estado del proyecto", d.status, {
        items: S.boot.canValidate
          ? ["activo", "pausado", "liberado", "archivado"]
          : ["activo", "pausado", "archivado"],
      });
    else
      fields += field(
        "templateId",
        "Usar estructura de otro autobús",
        mode === "clone" ? S.projectId : "",
        {
          items: [
            ["", "Plantilla estándar · 15 etapas"],
            ...S.boot.projects.map((p) => [
              p.id,
              p.data.unit + " · " + p.data.title,
            ]),
          ],
          full: true,
          hint: "Copia etapas e instrucciones. Reinicia estados, fechas, responsables y evidencias. Las solicitudes e inspecciones se registran para la nueva unidad.",
        },
      );
    dialog(title, formWrap(fields), async (fd) => {
      const payload = Object.fromEntries(fd);
      const p = await api(isEdit ? "/projects/" + S.projectId : "/projects", {
        method: isEdit ? "PATCH" : "POST",
        body: isEdit
          ? { version: S.bundle.project.version, data: payload }
          : payload,
      });
      S.projectId = p.id;
      S.view = "floor";
    });
  }
  function editStages() {
    const row = (s) =>
      `<div class="stage-editor field full" data-stage-row><label>Código<input name="stageId" value="${esc(s.id)}" required maxlength="20"></label><label>Nombre<input name="stageName" value="${esc(s.name)}" required maxlength="100"></label><label>Peso %<input name="stageWeight" value="${s.weight}" type="number" min="0.01" max="100" step="0.01" required></label>${btn("Quitar", "stage-remove", "", "small")}</div>`;
    dialog(
      "Etapas y ponderación",
      formWrap(
        `<div class="notice field full">Deben sumar exactamente 100%. No se pueden modificar después de liberar la primera actividad. Conserva el código de las etapas que ya tengan actividades.</div><div id="stageRows" class="field full">${stages().map(row).join("")}</div><div class="field full">${btn("+ Agregar etapa", "stage-add")}</div>`,
      ),
      async (fd) => {
        const ids = fd.getAll("stageId"),
          names = fd.getAll("stageName"),
          weights = fd.getAll("stageWeight");
        await api("/projects/" + S.projectId, {
          method: "PATCH",
          body: {
            version: S.bundle.project.version,
            data: {
              stages: ids.map((id, i) => ({
                id,
                name: names[i],
                weight: Number(weights[i]),
              })),
            },
          },
        });
      },
    );
    $("#editor").querySelector('[data-action="stage-add"]').onclick = () => {
      $("#stageRows").insertAdjacentHTML(
        "beforeend",
        row({ id: "", name: "", weight: 1 }),
      );
      $("#editForm").dataset.dirty = "true";
    };
  }

  async function imageBlob(file) {
    if (!file.type.startsWith("image/")) return file;
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      const scale = Math.min(1, 1600 / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * scale);
      c.height = Math.round(img.height * scale);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      return await new Promise((resolve) =>
        c.toBlob(resolve, "image/jpeg", 0.82),
      );
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  async function uploadFile(file, kind, label, notes, taskId, purpose) {
    const maxMB = kind === "model" ? 24 : 8;
    if (file.size > maxMB * 1024 * 1024)
      throw Error("El archivo " + file.name + " supera " + maxMB + " MB.");
    const blob = kind !== "model" ? await imageBlob(file) : file;
    const base64 = await new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result.split(",")[1]);
      r.onerror = () => reject(Error("No se pudo leer el archivo."));
      r.readAsDataURL(blob);
    });
    return api("/projects/" + S.projectId + "/files", {
      method: "POST",
      body: {
        name: blob !== file ? file.name.replace(/\.[^.]+$/, ".jpg") : file.name,
        kind,
        label,
        notes,
        base64,
        taskId,
        purpose,
      },
    });
  }
  function uploadDialog(kind) {
    dialog(
      kind === "model" ? "Cargar versión del simulador" : "Cargar documento",
      formWrap(
        field("label", "Nombre / versión", "", { required: true, full: true }) +
          field("notes", "Notas de la versión o documento", "", {
            type: "textarea",
            full: true,
          }) +
          `<label class="field full">Archivo ${kind === "model" ? "HTML autónomo" : "PDF o imagen"}<input type="file" name="file" required accept="${kind === "model" ? ".html,.htm" : ".pdf,image/jpeg,image/png,image/webp"}"><small>Hasta ${kind === "model" ? 24 : 8} MB. ${kind === "model" ? "Carga el HTML completo con su modelo integrado. Después usa «Publicar» para hacerlo vigente. Los recursos locales externos deben estar embebidos." : ""}</small></label>`,
      ),
      async (fd) => {
        await uploadFile(
          fd.get("file"),
          kind,
          fd.get("label"),
          fd.get("notes"),
        );
      },
    );
  }
  async function showModel(id) {
    if (!id) return;
    const f = S.bundle.files.find((f) => f.id === id && f.kind === "model");
    if (!f) return;
    const project = S.projectId;
    S.modelId = id;
    const blob = await api("/files/" + id, { binary: true });
    if (S.view !== "model" || S.modelId !== id || S.projectId !== project)
      return;
    releaseModel();
    S.modelUrl = URL.createObjectURL(
      new Blob([await blob.text()], { type: "text/html" }),
    );
    const frame = document.createElement("iframe");
    frame.title = f.label;
    frame.sandbox = "allow-scripts allow-downloads";
    frame.allow = "fullscreen";
    frame.src = S.modelUrl;
    $("#modelFrame").replaceChildren(frame);
  }
  async function download(id) {
    const f = S.bundle.files.find((f) => f.id === id);
    if (!f) return;
    const blob = await api("/files/" + id, { binary: true }),
      url = URL.createObjectURL(blob),
      a = document.createElement("a");
    a.href = url;
    a.download = f.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  async function preview(id) {
    const f = S.bundle.files.find((f) => f.id === id);
    const blob = await api("/files/" + id, { binary: true });
    closeDialog.url = URL.createObjectURL(blob);
    dialog(
      esc(f?.label || "Evidencia"),
      `<img class="preview-img" src="${closeDialog.url}" alt="${esc(f?.label || "Evidencia")}">`,
    );
  }
  function pdf(taskId) {
    if (!window.jspdf?.jsPDF)
      throw Error("No se cargó el generador PDF. Actualiza la página.");
    const doc = new window.jspdf.jsPDF({ orientation: "portrait" }),
      p = data();
    let y = 40;
    doc.setFillColor(24, 29, 40);
    doc.rect(0, 0, 210, 31, "F");
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(19);
    doc.text("AUTECO / CARLAB CLOUD", 14, 14);
    doc.setFontSize(9);
    doc.text("CONTROL DE FABRICACIÓN", 14, 23);
    doc.setTextColor(30, 35, 48);
    doc.setFontSize(12);
    const titleLines = doc.splitTextToSize(`${p.unit} · ${p.title}`, 180);
    doc.text(titleLines, 14, y);
    y += titleLines.length * 6 + 5;
    doc.setFontSize(9);
    const metaLines = doc.splitTextToSize(
      `Emisión: ${stamp(new Date())} · Responsable: ${p.manager || "Por asignar"}`,
      180,
    );
    doc.text(metaLines, 14, y);
    y += metaLines.length * 5 + 5;
    const table = (title, head, body) => {
      if (y > 240) {
        doc.addPage();
        y = 20;
      }
      doc.setFontSize(11);
      doc.text(title, 14, y);
      doc.autoTable({
        startY: y + 5,
        head: [head],
        body: body.length ? body : [["Sin registros"]],
        theme: "grid",
        styles: { fontSize: 8, cellPadding: 3, overflow: "linebreak" },
        headStyles: { fillColor: [36, 43, 58] },
        margin: { left: 14, right: 14, top: 18, bottom: 18 },
      });
      y = doc.lastAutoTable.finalY + 12;
    };
    let ts = taskId ? [find(taskId)] : filteredTasks();
    if (S.view === "planning" && !taskId) {
      const d = new Date(S.date + "T12:00:00");
      let start = new Date(d),
        end = new Date(d);
      if (S.period === "week") {
        start.setDate(d.getDate() - ((d.getDay() + 6) % 7));
        end = new Date(start);
        end.setDate(start.getDate() + 6);
      }
      if (S.period === "month") {
        start = new Date(d.getFullYear(), d.getMonth(), 1, 12);
        end = new Date(d.getFullYear(), d.getMonth() + 1, 0, 12);
      }
      const a = start.toISOString().slice(0, 10),
        b = end.toISOString().slice(0, 10);
      ts = ts.filter(
        (r) =>
          (r.data.start || r.data.end) <= b &&
          (r.data.end || r.data.start) >= a,
      );
      table("Periodo de planificación", ["Desde", "Hasta"], [[a, b]]);
    }
    if (taskId) {
      drawLabel(doc,"task",taskId,162,y,35);y+=38;
      const t = ts[0];
      table(
        "Hoja de ruta HR-" + t.folio,
        ["Campo", "Detalle"],
        [
          ["Orden", String(t.data.processOrder || "Sin orden asignado")],
          ["Estación", t.data.station || stageName(t.data.stage)],
          ["Actividad", t.data.title],
          ["Etapa", stageName(t.data.stage)],
          [
            "Responsable",
            find(t.data.personId)?.data.title || t.data.owner || "",
          ],
          ["Programa", (t.data.start || "") + " / " + (t.data.end || "")],
          ["Estado", labels[t.data.status]],
          ["Instrucciones", t.data.instructions || ""],
          ["Equipo", t.data.equipment || ""],
          [
            "Actividades previas",
            t.data.dependencies.map((id) => find(id)?.data.title).join("\n"),
          ],
          ["Bloqueo", t.data.blockReason || ""],
        ],
      );
    } else if (
      ["overview", "tasks", "board", "planning", "settings"].includes(S.view)
    ) {
      table(
        "Avance",
        ["Ejecutado", "Validado", "Bloqueadas"],
        [
          [
            S.bundle.metrics.executed + "%",
            S.bundle.metrics.validated + "%",
            S.bundle.metrics.blocked,
          ],
        ],
      );
      table(
        "Actividades",
        ["Folio / Actividad", "Responsable", "Inicio / Fin", "Estado"],
        ts.map((t) => [
          (t.data.processOrder ? "Paso " + t.data.processOrder + " · " : "") +
            "HR-" +
            t.folio +
            " / " +
            t.data.title,
          find(t.data.personId)?.data.title || t.data.owner || "",
          (t.data.start || "") + "\n" + (t.data.end || ""),
          labels[t.data.status],
        ]),
      );
    }
    if (taskId || ["material", "overview", "planning"].includes(S.view))
      table(
        "Materiales y equipos",
        ["Solicitud", "Solicitado", "Recibido / Entregado", "Estado"],
        records("material")
          .filter((r) => !taskId || r.data.taskId === taskId)
          .map((r) => [
            r.data.title,
            r.data.quantity + " " + r.data.unit,
            r.data.received + " / " + r.data.delivered,
            labels[r.data.status],
          ]),
      );
    if (taskId || S.view === "inspection")
      table(
        "Control de calidad",
        ["Inspección", "Actividad", "Dictamen", "Notas"],
        records("inspection")
          .filter((r) => !taskId || r.data.taskId === taskId)
          .map((r) => [
            r.data.title,
            find(r.data.taskId)?.data.title || "",
            labels[r.data.result],
            r.data.notes || "",
          ]),
      );
    if (["log", "change", "document"].includes(S.view))
      table(
        NAV.find((n) => n[0] === S.view)[2],
        ["Registro", "Detalle", "Seguimiento"],
        records(S.view).map((r) => [
          r.data.title,
          r.data.done || r.data.problem || r.data.notes || "",
          r.data.next || r.data.solution || r.data.revision || "",
        ]),
      );
    if (taskId) {
      table(
        "Validación",
        ["Responsable de ejecución", "Calidad / liberación"],
        [
          [
            "Nombre y firma: ____________________",
            "Nombre y firma: ____________________",
          ],
        ],
      );
    }
    const pages = doc.internal.getNumberOfPages();
    for (let i = 1; i <= pages; i++) {
      doc.setPage(i);
      doc.setFontSize(8);
      doc.setTextColor(120);
      doc.text("AUTECO · Documento operativo · " + i + " / " + pages, 14, 289);
    }
    doc.save(
      (
        "AUTECO_" +
        p.unit +
        "_" +
        (taskId ? "HR_" + find(taskId).folio : S.view) +
        ".pdf"
      ).replace(/[^a-zA-Z0-9_.-]/g, "_"),
    );
  }
  async function moveTask(id, state) {
    const r = find(id);
    if (corporateReader() || !r || r.data.status === state) return;
    if (state === "bloqueado") {
      editRecord("task", r, { status: state });
      return;
    }
    await api("/records/" + id, {
      method: "PATCH",
      body: { version: r.version, data: { status: state } },
    });
    await load();
    notify("Actividad actualizada.");
  }
  window.addEventListener("pagehide",stopScanner);
  document.addEventListener("change",e=>{
    if(!["cameraPhoto","galleryPhoto"].includes(e.target.name))return;
    const box=e.target.closest(".wh-photo"),img=box.querySelector("img"),file=e.target.files[0];
    if(!file)return;
    box.querySelectorAll("input").forEach(input=>{if(input!==e.target)input.value="";});
    const url=URL.createObjectURL(file);img.onload=img.onerror=()=>URL.revokeObjectURL(url);img.src=url;img.hidden=false;
  });
  document.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-action]");
    if (!b) return;
    const a = b.dataset.action;
    if(corporateReader() && !corporateActions.has(a))return;
    try {
      if (["direction-filter","direction-priority","direction-model"].includes(a) && allowedView("portfolio")) {
        if (a === "direction-model") {
          S.view = "model";
          await load(b.dataset.id);
        } else {
          if (a === "direction-filter") S.directionFilter = b.dataset.filter;
          else S.directionPriority = b.dataset.priority;
          render();
          document.querySelector('.dir-workspace [data-action="' + a + '"][aria-pressed="true"]')?.focus();
        }
        return;
      }
      if (a === "direction-attention" && allowedView("attention")) {
        S.directionPriority = "";
        S.view = "attention";
        await load(b.dataset.id);
        return;
      }
      if(a==="weekly-report" && S.boot.user.role==="admin"){
        selectWeeklyReport();
        return;
      }
      if(a==="route-reschedule"){
        const r=find(b.dataset.id),due=r.data.end||r.data.start;
        const tomorrow=new Date(Date.parse(today())+86400000).toISOString().slice(0,10);
        const count=records("task").filter(({data:d})=>["pendiente","programado","en_proceso","bloqueado"].includes(d.status)&&(d.end||d.start)>=due).length;
        plantForm("Reprogramar HR-"+esc(r.folio),line(r.data.title+" · "+fmt(due)+" → "+fmt(tomorrow))+
          line("Se moverán "+count+" actividades pendientes de "+data().unit+" con vencimiento desde el "+fmt(due)+", conservando la separación entre sus fechas.")+
          field("reason","Motivo de la reprogramación","",{type:"textarea",required:true,full:true}),
          fd=>api("/projects/"+S.projectId+"/reschedule",{method:"POST",body:{task:r.id,version:r.version,reason:fd.get("reason")}}),"Confirmar reprogramación",true);
        return;
      }
      if(a==="route-usage"){
        const task=find(b.dataset.id);
        const project=S.projectId;
        const stock=await api("/warehouse");
        if(project!==S.projectId || !task)return;
        const options=stock.items.filter(i=>i.category==="Insumo" && Number(i.balance)>0)
          .map(i=>[i.id,i.name+" · "+Number(i.balance)+" "+i.unit]);
        if(!options.length){notify("Sin insumos con existencia disponible.");return;}
        const id=crypto.randomUUID();
        plantForm("Consumo de insumo",line([data().unit,"HR-"+task.folio,task.data.title,task.data.station||stageName(task.data.stage)].join(" · "))+
          field("item","Insumo y existencia","",{required:true,items:[["","Selecciona un insumo"],...options]})+
          field("quantity","Cantidad utilizada","",{type:"number",required:true,min:0})+
          line("Al confirmar se descuenta del almacén. Registra solo material que aún no tenga una salida."),
          fd=>api("/warehouse/moves",{method:"POST",body:{id,item:fd.get("item"),quantity:fd.get("quantity"),type:"salida",routeId:task.id,note:"Consumo en hoja de ruta"}}),"Registrar consumo",true);
        return;
      }
      if(a==="shift-pdf"){shiftPDF();return;}
      if(a==="production-requests"){await productionRequests();return;}
      if(a.startsWith("wh-")){await whAction(a.slice(3),b);return;}
      if(a.startsWith("rq-")){await procurementAction(a.slice(3),b);return;}
      if(a==="buy-edit" || a==="buy-remove"){
        const r=find(b.dataset.id);
        if(!canManageRequest() || r?.kind!=="material")return;
        if(a.startsWith("rq-")){await procurementAction(a.slice(3),b);return;}
      if(a==="buy-edit") editRecord("material",r);
        else plantForm("Eliminar solicitud",line("MAT-"+r.folio+" · "+r.data.title)+line("Se retirará de Materiales y Compras y quedará constancia en el historial."),
          ()=>api("/purchases/"+r.id+"/remove",{method:"POST",body:{version:r.version}}),"Confirmar eliminación",true);
        return;
      }
      if(a==="buyer-order" || a==="buyer-quote"){
        const r=find(b.dataset.id);
        if(!r || S.boot.user.role!=="compras") return;
        const order=a==="buyer-order";
        plantForm(order?"Registrar pedido":"Cotizar solicitud",line(r.data.title+" · "+r.data.quantity+" "+r.data.unit)+
          (order?field("orderRef","Folio del proveedor",r.data.orderRef||"",{required:true})+field("promised","Entrega prometida",r.data.promised||"",{type:"date",required:true}):
            field("supplier","Proveedor",r.data.supplier||"",{required:true})+field("unitPrice","Precio unitario en MXN",r.data.unitPrice??"",{type:"number",min:0,required:true})),
          fd=>api("/purchases/"+r.id+(order?"/order":"/quote"),{method:"POST",body:{...Object.fromEntries(fd),version:r.version}}),order?"Guardar pedido":"Guardar cotización");
        return;
      }
      if(a==="buy-new"){requestForPurchasing();return;}
      if(a==="buy-filter"){S.buyFilter=b.dataset.key;render();return;}
      if(a==="stock-page"){S.stockPage=b.dataset.key;render();return;}
      if(a==="stock-plan"){planSupply();return;}
      if(a==="stock-copy"){
        const lines=S.warehouse.items.filter(i=>restock(i).needed).map(i=>i.name+" · Existencia: "+Number(i.balance)+" "+i.unit+" · "+needText(i));
        const list=["AUTECO · Reposición · "+today(),...lines].join("\n");
        try {await navigator.clipboard.writeText(list);notify("Lista de compras copiada.");}
        catch {dialog("Lista para compras",'<textarea readonly rows="8" aria-label="Lista para copiar">'+esc(list)+'</textarea>',null);}
        return;
      }
      if(a==="stock-news"){await stockNews(true);return;}
      if(a==="stock-type"){stockForm("stock-new",null,[],b.dataset.type);return;}
      if(a==="stock-template"){stockForm("stock-new",null,stockTemplates[Number(b.dataset.index)]);return;}
      if(a==="stock-filter"){S.stockFilter=b.dataset.key;render();return;}
      if (["stock-config","stock-new","stock-in","stock-out","stock-rename"].includes(a)) {stockForm(a,b.dataset.id);return;}
      if (a === "supervisor-list") {
        await configureSupervisors();
        return;
      }
      if (a === "supervisor-set") {
        b.disabled = true;
        await api("/supervisors/" + b.dataset.id, {
          method: "PUT",
          body: { enabled: b.dataset.enabled === "true" },
        });
        await configureSupervisors();
        return;
      }
      if (a.startsWith("qc-")) {
        await qualityAction(a, b);
        return;
      }
      if (a === "task-remove") {
        const r = find(b.dataset.id);
        plantForm(
          "Eliminar actividad de la hoja de ruta",
          line("HR-" + r.folio + " · " + r.data.title) +
            line(
              "Se retirará de la ruta y del tablero. El historial conservará quién la eliminó.",
            ),
          () =>
            api("/records/" + r.id, {
              method: "DELETE",
              body: { version: r.version },
            }),
          "Confirmar eliminación",
        );
        return;
      }
      if (a.startsWith("plant-")) {
        await plantAction(a.slice(6), b);
        return;
      }
      if (a === "task-date" || a === "task-template") {
        applyTaskShortcut(b);
        return;
      }
      if (a === "purchase-pdf" || a === "purchase-approve") {
        await purchaseAction(a, b.dataset.id);
        return;
      }
      if (a.startsWith("floor-")) {
        await floorAction(a, b);
        return;
      }
      if (a === "stage-remove") {
        b.closest("[data-stage-row]").remove();
        $("#editForm").dataset.dirty = "true";
      } else if (a === "view") {
        releaseModel();
        if (!allowedView(b.dataset.view)) return;
        S.view = b.dataset.view;
        S.search = "";
        S.techFilter = "";
        S.stationFilter = "";
        S.stage = "";
        S.status = "";
        if (["inspection","warehouse","buying","orders","prices"].includes(S.view)) await load();
        else render();
        window.scrollTo(0, 0);
      } else if (a === "menu") $("#sidebar").classList.toggle("open");
      else if (a === "close") closeDialog();
      else if (a === "refresh") await load();
      else if (a === "logout") {
        localStorage.removeItem("carlabToken");
        location.replace("/?access=account");
      } else if (a === "select-project") {
        S.view = "floor";
        S.modelId = "";
        await load(b.dataset.id);
      } else if (a === "project-new") editProject("new");
      else if (a === "project-edit") editProject("edit");
      else if (a === "project-clone") editProject("clone");
      else if (a === "new") editRecord(b.dataset.kind);
      else if (a === "edit") {
        const r = find(b.dataset.id);
        editRecord(r.kind, r);
      } else if (a === "stages") editStages();
      else if (a === "period") {
        S.period = b.dataset.period;
        render();
      } else if (a === "today") {
        S.date = today();
        render();
      } else if (a === "date-step") {
        const d = new Date(S.date + "T12:00:00"),
          n = Number(b.dataset.step);
        if (S.period === "month") {
          d.setDate(1);
          d.setMonth(d.getMonth() + n);
        } else d.setDate(d.getDate() + n * (S.period === "week" ? 7 : 1));
        S.date = d.toISOString().slice(0, 10);
        render();
      } else if (a === "upload") uploadDialog(b.dataset.kind);
      else if (a === "download") await download(b.dataset.id);
      else if (a === "preview") await preview(b.dataset.id);
      else if (a === "model-view") {
        S.modelId = b.dataset.id;
        render();
      } else if (a === "model-publish") {
        b.disabled = true;
        await api("/projects/" + S.projectId, {
          method: "PATCH",
          body: {
            version: S.bundle.project.version,
            data: { activeModelId: b.dataset.id },
          },
        });
        S.modelId = b.dataset.id;
        await load();
        notify("Versión publicada como vigente.");
      } else if (a === "fullscreen") await $("#modelFrame").requestFullscreen();
      else if (a === "pdf") pdf();
      else if (a === "task-pdf") pdf(b.dataset.id);
    } catch (error) {
      notify(error.message, true);
      b.disabled = false;
    }
  });
  document.addEventListener("change", async (e) => {
    try {
      if (e.target.id === "weekPicker" && e.target.value) {
        S.weekDate = e.target.value;
        S.floorFilter = "week";
        render();
      }
      if(e.target.name==="shiftStation" && productionDesk()){S.shiftStation=e.target.value;render();return;}
      if (e.target.id === "projectSelect") {
        S.modelId = "";
        await load(e.target.value);
      }
      if (
        e.target.id === "technicianFilter" ||
        e.target.id === "stationFilter"
      ) {
        S[e.target.id === "technicianFilter" ? "techFilter" : "stationFilter"] =
          e.target.value;
        render();
      }
      if (e.target.id === "stageFilter") {
        S.stage = e.target.value;
        render();
      }
      if (e.target.id === "statusFilter") {
        S.status = e.target.value;
        render();
      }
      if (e.target.id === "planDate" && e.target.value) {
        S.date = e.target.value;
        render();
      }
    } catch (error) {
      if (e.target.id === "weekPicker" && e.target.value) {
        S.weekDate = e.target.value;
        S.floorFilter = "week";
        render();
      }
      if (e.target.id === "projectSelect") e.target.value = S.projectId;
      notify(error.message, true);
    }
  });
  document.addEventListener("input", (e) => {
    if(e.target.id==="stockSearch"){
      S.stockSearch=e.target.value;
      for(const card of document.querySelectorAll("[data-stock-name]"))card.hidden=!card.dataset.stockName.includes(foldText(S.stockSearch));
      return;
    }
    if (e.target.id === "taskSearch") {
      S.search = e.target.value;
      clearTimeout(S.searchTimer);
      const pos = e.target.selectionStart;
      S.searchTimer = setTimeout(() => {
        render();
        $("#taskSearch")?.focus();
        $("#taskSearch")?.setSelectionRange(pos, pos);
      }, 250);
    }
  });
  document.addEventListener("dragstart", (e) => {
    const c = e.target.closest("[data-drag]");
    if(corporateReader())return;
    if (c) {
      S.drag = c.dataset.drag;
      e.dataTransfer.setData("text/plain", S.drag);
    }
  });
  document.addEventListener("dragover", (e) => {
    const lane = e.target.closest("[data-lane]");
    if (lane) {
      e.preventDefault();
      lane.classList.add("dragover");
    }
  });
  document.addEventListener("dragleave", (e) =>
    e.target.closest("[data-lane]")?.classList.remove("dragover"),
  );
  document.addEventListener("drop", async (e) => {
    const lane = e.target.closest("[data-lane]");
    if (!lane) return;
    e.preventDefault();
    lane.classList.remove("dragover");
    try {
      await moveTask(S.drag, lane.dataset.lane);
    } catch (error) {
      notify(error.message, true);
    } finally {
      S.drag = null;
    }
  });
  $("#editor").addEventListener("cancel", (e) => {
    e.preventDefault();
    closeDialog();
  });
  window.addEventListener("beforeunload", (e) => {
    if ($("#editForm")?.dataset.dirty === "true") {
      e.preventDefault();
      e.returnValue = "";
    }
  });
  if (typeof window.setInterval === "function") {
    window.setInterval(syncShift, 30000);
    document.addEventListener("visibilitychange", syncShift);
  }
  window.setInterval?.(()=>{
    if(S.boot && !productionDesk() && !document.hidden)stockNews().catch(()=>{});
  },60000);
  load().catch((error) => {
    if (error.message === "Acceso QR") return;
    $("#app").innerHTML =
      `<div class="boot"><strong>AUTECO</strong><p>${esc(error.message)}</p><div class="actions">${btn("Volver a intentar", "refresh")}<a class="button" href="/?access=account">Ir al acceso CARLAB</a>${btn("Cerrar sesión", "logout")}</div></div>`;
  });
})();
