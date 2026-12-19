"use strict";
const express = require("express");
const { randomUUID } = require("crypto");

const plant = require("./plant");
const { stationSequence } = require("./planner");
const STAGES = [
  "Ingeniería y diseño",
  "Preparación de chasis",
  "Fabricación estructural",
  "Tratamiento y pintura estructural",
  "Laminado exterior",
  "Instalación de puertas",
  "Instalación eléctrica",
  "Instalación neumática",
  "Aire acondicionado",
  "Fabricación de interiores",
  "Instalación de cristales",
  "Pintura exterior",
  "Equipamiento y acabados",
  "Pruebas y control de calidad",
  "Liberación final",
].map((name, i) => ({
  id: String(i + 1).padStart(2, "0"),
  name,
  weight: [5, 5, 18, 5, 10, 5, 10, 5, 7, 10, 5, 5, 5, 4, 1][i],
}));
const STATES = [
  "pendiente",
  "programado",
  "en_proceso",
  "bloqueado",
  "inspeccion",
  "liberado",
  "cancelado",
];
const KINDS = [
  "task",
  "material",
  "person",
  "inspection",
  "change",
  "log",
  "document",
];
const FIELDS = {
  task: [
    "title",
    "stage",
    "start",
    "end",
    "owner",
    "personId",
    "priority",
    "status",
    "weight",
    "hours",
    "parentId",
    "dependencies",
    "evidence",
    "instructions",
    "equipment",
    "qualityRequired",
    "blockReason",
    "technicianId",
    "blockOwner",
    "weekCommitments",
    "station",
    "processOrder",
  ],
  material: [
    "title",
    "taskId",
    "category",
    "quantity",
    "unit",
    "received",
    "delivered",
    "status",
    "needed",
    "critical",
    "kit",
    "promised",
    "supplier",
    "unitPrice",
    "orderRef",
    "notes",
  ],
  person: ["title", "area", "capacity", "status", "notes"],
  inspection: ["title", "taskId", "result", "notes", "evidence"],
  change: [
    "title",
    "system",
    "problem",
    "solution",
    "taskId",
    "status",
    "notes",
    "evidence",
  ],
  log: [
    "title",
    "date",
    "people",
    "done",
    "problems",
    "next",
    "taskId",
    "evidence",
  ],
  document: ["title", "category", "revision", "notes", "files"],
};
function error(status, message) {
  return Object.assign(new Error(message), { status });
}
function assert(ok, message, status = 400) {
  if (!ok) throw error(status, message);
}
function company(s) {
  return String(s || "")
    .trim()
    .toLowerCase();
}
function engineeringBoundary(user, route) {
  if (!["ingenieria", "produccion", "tecnico", "directivo", "corporativo", "compras", "almacen"].includes(user.role)) return null;
  if (company(user.empresa) !== "auteco")
    return "La cuenta requiere la empresa auteco.";
  if (
    route.replace(/\/$/, "") !== "/api/auth/me" &&
    !route.startsWith("/api/auteco/")
  )
    return "Esta cuenta tiene acceso exclusivamente a AUTECO.";
  return null;
}
function canAccess(user) {
  return (
    user.role === "admin" ||
    (["ingenieria", "produccion", "tecnico", "directivo", "corporativo", "compras", "almacen"].includes(user.role) &&
      company(user.empresa) === "auteco")
  );
}
function text(v, max = 4000) {
  assert(typeof v === "string", "El texto tiene un formato inválido.");
  assert(v.length <= max, "El texto supera el tamaño permitido.");
  return v.trim();
}
function date(v) {
  if (!v) return "";
  assert(
    /^\d{4}-\d{2}-\d{2}$/.test(v) &&
      !Number.isNaN(Date.parse(v)) &&
      new Date(v).toISOString().slice(0, 10) === v,
    "Fecha inválida.",
  );
  return v;
}
function number(v, min, max) {
  const n = Number(v);
  assert(
    Number.isFinite(n) && n >= min && n <= max,
    "Cantidad fuera de rango.",
  );
  return n;
}
function choice(v, options) {
  assert(options.includes(v), "Estado u opción inválida.");
  return v;
}
function ids(v) {
  assert(
    Array.isArray(v) &&
      v.length <= 100 &&
      v.every((x) => typeof x === "string" && x.length < 100),
    "Lista de referencias inválida.",
  );
  return [...new Set(v)];
}
function stages(v) {
  assert(
    Array.isArray(v) && v.length > 0 && v.length <= 30,
    "Configura entre 1 y 30 etapas.",
  );
  const out = v.map((x) => ({
    id: text(x.id, 20),
    name: text(x.name, 100),
    weight: number(x.weight, 0.01, 100),
  }));
  assert(
    out.every((x) => x.id && x.name) &&
      new Set(out.map((x) => x.id)).size === out.length,
    "Las etapas necesitan códigos únicos y nombre.",
  );
  assert(
    Math.abs(out.reduce((n, x) => n + x.weight, 0) - 100) < 0.001,
    "Las ponderaciones deben sumar 100%.",
  );
  return out;
}
function clean(kind, raw, old = {}) {
  assert(KINDS.includes(kind), "Tipo de registro inválido.");
  assert(
    raw && typeof raw === "object" && !Array.isArray(raw),
    "Registro inválido.",
  );
  const d = { ...old };
  for (const key of Object.keys(raw)) {
    assert(FIELDS[kind].includes(key), "Campo no permitido: " + key);
    d[key] = raw[key];
  }
  const defaults = {
    task: {
      status: "pendiente",
      priority: "normal",
      weight: 1,
      hours: 0,
      dependencies: [],
      evidence: [],
      qualityRequired: true,
    },
    material: {
      status: "solicitado",
      category: "material",
      quantity: 1,
      received: 0,
      delivered: 0,
      unit: "pieza",
      critical: false,
    },
    person: { status: "activo", capacity: 48 },
    inspection: { result: "pendiente", evidence: [] },
    change: { status: "propuesto", evidence: [] },
    log: { evidence: [] },
    document: { files: [] },
  };
  const out = { ...defaults[kind], ...d };
  for (const key of Object.keys(out)) {
    if (key === "processOrder") {
      if (out[key] === "" || out[key] == null) delete out[key];
      else {
        out[key] = number(out[key], 1, 99999);
        assert(
          Number.isInteger(out[key]),
          "El orden debe ser un número entero.",
        );
      }
    } else if (key === "unitPrice") {
      assert(/^\d{1,9}(\.\d{1,2})?$/.test(String(out[key])), "Precio unitario inválido.");
      out[key]=Number(out[key]);
    } else if (key === "station") out[key] = text(out[key], 120);
    else if (["dependencies", "evidence", "files"].includes(key))
      out[key] = ids(out[key]);
    else if (["qualityRequired", "critical", "kit"].includes(key))
      assert(typeof out[key] === "boolean", "Valor lógico inválido.");
    else if (
      [
        "weight",
        "hours",
        "quantity",
        "received",
        "delivered",
        "capacity",
      ].includes(key)
    )
      out[key] = number(
        out[key],
        ["weight", "quantity", "capacity"].includes(key) ? 0.01 : 0,
        100000,
      );
    else if (["start", "end", "needed", "date", "promised"].includes(key))
      out[key] = date(out[key]);
    else
      out[key] = text(
        out[key],
        ["title", "owner", "area", "people", "system"].includes(key)
          ? 200
          : 6000,
      );
  }
  assert(out.title, "Escribe un título.");
  if (kind === "task") {
    choice(out.status, STATES);
    choice(out.priority, ["normal", "alta", "urgente"]);
    assert(
      !out.start || !out.end || out.start <= out.end,
      "El término no puede ser anterior al inicio.",
    );
  }
  if (kind === "material") {
    choice(out.status, [
      "solicitado",
      "autorizado",
      "en_adquisicion",
      "parcial",
      "entregado",
      "cancelado",
    ]);
    choice(out.category, [
      "material",
      "herramienta",
      "equipo",
      "consumible",
      "componente",
      "refaccion",
      "servicio",
    ]);
    assert(
      out.delivered <= out.received && out.received <= out.quantity,
      "Debe cumplirse: entregado ≤ recibido ≤ solicitado.",
    );
    assert(
      out.status !== "entregado" || out.delivered === out.quantity,
      "Para cerrar la solicitud entrega la cantidad completa.",
    );
    assert(
      out.status !== "parcial" || out.received > 0,
      "Registra la recepción parcial.",
    );
  }
  if (kind === "person") choice(out.status, ["activo", "inactivo"]);
  if (kind === "inspection")
    choice(out.result, ["pendiente", "aprobado", "rechazado"]);
  if (kind === "change")
    choice(out.status, [
      "propuesto",
      "en_desarrollo",
      "en_pruebas",
      "aprobado",
      "implementado",
      "rechazado",
    ]);
  return out;
}
function metrics(
  project,
  records,
  today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Mazatlan",
  }).format(new Date()),
) {
  const tasks = records.filter(
    (r) => r.kind === "task" && r.data.status !== "cancelado",
  );
  // Parent items organize the plan; only leaf activities contribute to progress.
  const parents = new Set(tasks.map((r) => r.data.parentId).filter(Boolean));
  const leaf = tasks.filter((r) => !parents.has(r.id));
  const breakdown = project.data.stages.map((s) => {
    const list = leaf.filter((r) => r.data.stage === s.id),
      total = list.reduce((n, r) => n + r.data.weight, 0);
    return {
      ...s,
      tasks: list.length,
      validated: total
        ? (list
            .filter((r) => r.data.status === "liberado")
            .reduce((n, r) => n + r.data.weight, 0) /
            total) *
          100
        : 0,
      executed: total
        ? (list
            .filter((r) => ["inspeccion", "liberado"].includes(r.data.status))
            .reduce((n, r) => n + r.data.weight, 0) /
            total) *
          100
        : 0,
    };
  });
  return {
    validated:
      Math.round(
        breakdown.reduce((n, s) => n + (s.validated * s.weight) / 100, 0) * 10,
      ) / 10,
    executed:
      Math.round(
        breakdown.reduce((n, s) => n + (s.executed * s.weight) / 100, 0) * 10,
      ) / 10,
    stages: breakdown,
    tasks: tasks.length,
    overdue: tasks.filter(
      (r) => r.data.end && r.data.end < today && r.data.status !== "liberado",
    ).length,
    blocked: tasks.filter((r) => r.data.status === "bloqueado").length,
    pendingMaterials: records.filter(
      (r) =>
        r.kind === "material" &&
        !["entregado", "cancelado"].includes(r.data.status),
    ).length,
    quality: records.filter(
      (r) => r.kind === "inspection" && r.data.result !== "aprobado",
    ).length,
  };
}
const procurement=require("./procurement");
const weeklyReport=require("./weekly-report");
const SCHEMA = `
CREATE TABLE IF NOT EXISTS auteco_projects(id TEXT PRIMARY KEY, company TEXT NOT NULL DEFAULT 'auteco' CHECK(company='auteco'), data JSONB NOT NULL,version INTEGER NOT NULL DEFAULT 1,created_by TEXT NOT NULL,created_at TIMESTAMPTZ DEFAULT now(),updated_at TIMESTAMPTZ DEFAULT now());
CREATE UNIQUE INDEX IF NOT EXISTS auteco_project_unit ON auteco_projects(lower(data->>'unit'));
CREATE TABLE IF NOT EXISTS auteco_records(id TEXT PRIMARY KEY,project_id TEXT NOT NULL REFERENCES auteco_projects(id),kind TEXT NOT NULL CHECK(kind IN ('task','material','person','inspection','change','log','document')),folio BIGSERIAL UNIQUE,data JSONB NOT NULL,version INTEGER NOT NULL DEFAULT 1,created_by TEXT NOT NULL,created_at TIMESTAMPTZ DEFAULT now(),updated_at TIMESTAMPTZ DEFAULT now());
ALTER TABLE auteco_records ADD COLUMN IF NOT EXISTS retired_at TIMESTAMPTZ;
ALTER TABLE auteco_records ADD COLUMN IF NOT EXISTS supervisor_signed BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE auteco_records ADD COLUMN IF NOT EXISTS approved_by TEXT;
ALTER TABLE auteco_records ADD COLUMN IF NOT EXISTS approved_name TEXT;
ALTER TABLE auteco_records ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ;
UPDATE auteco_records SET supervisor_signed=true WHERE kind='material' AND supervisor_signed=false
  AND approved_by IS NOT NULL AND approved_at IS NOT NULL AND data->>'status'<>'cancelado';
CREATE INDEX IF NOT EXISTS auteco_records_project ON auteco_records(project_id,kind);
CREATE TABLE IF NOT EXISTS auteco_files(id TEXT PRIMARY KEY,project_id TEXT NOT NULL REFERENCES auteco_projects(id),name TEXT NOT NULL,mime TEXT NOT NULL,kind TEXT NOT NULL CHECK(kind IN ('evidence','document','model')),label TEXT NOT NULL,notes TEXT NOT NULL DEFAULT '',bytes BYTEA NOT NULL,size INTEGER NOT NULL,created_by TEXT NOT NULL,created_at TIMESTAMPTZ DEFAULT now());
ALTER TABLE auteco_files ADD COLUMN IF NOT EXISTS revision_task TEXT REFERENCES auteco_records(id);
CREATE INDEX IF NOT EXISTS auteco_files_project ON auteco_files(project_id,kind);
CREATE TABLE IF NOT EXISTS auteco_audit(id BIGSERIAL PRIMARY KEY,project_id TEXT NOT NULL REFERENCES auteco_projects(id),record_id TEXT,actor TEXT NOT NULL,actor_name TEXT NOT NULL,action TEXT NOT NULL,before_data JSONB,after_data JSONB,created_at TIMESTAMPTZ DEFAULT now());
CREATE TABLE IF NOT EXISTS auteco_stock_items(id TEXT PRIMARY KEY, name TEXT NOT NULL, category TEXT NOT NULL, unit TEXT NOT NULL, balance NUMERIC NOT NULL DEFAULT 0 CHECK(balance>=0));
ALTER TABLE auteco_stock_items ADD COLUMN IF NOT EXISTS minimum NUMERIC NOT NULL DEFAULT 0;
ALTER TABLE auteco_stock_items ADD COLUMN IF NOT EXISTS target NUMERIC NOT NULL DEFAULT 0;
ALTER TABLE auteco_stock_items ADD COLUMN IF NOT EXISTS pack NUMERIC NOT NULL DEFAULT 1;
CREATE UNIQUE INDEX IF NOT EXISTS auteco_stock_name ON auteco_stock_items(lower(name),category,lower(unit));
CREATE TABLE IF NOT EXISTS auteco_stock_moves(id TEXT PRIMARY KEY,item TEXT REFERENCES auteco_stock_items(id) NOT NULL,delta NUMERIC NOT NULL,note TEXT NOT NULL,actor TEXT NOT NULL,created_at TIMESTAMPTZ NOT NULL DEFAULT now());
ALTER TABLE auteco_stock_moves ADD COLUMN IF NOT EXISTS area TEXT;
ALTER TABLE auteco_stock_moves ADD COLUMN IF NOT EXISTS route_id TEXT REFERENCES auteco_records(id);
ALTER TABLE auteco_stock_moves ADD COLUMN IF NOT EXISTS project_id TEXT REFERENCES auteco_projects(id);
CREATE INDEX IF NOT EXISTS auteco_stock_route ON auteco_stock_moves(route_id) WHERE route_id IS NOT NULL;
CREATE TABLE IF NOT EXISTS auteco_floor_supervisors(user_id TEXT PRIMARY KEY REFERENCES users(id), active BOOLEAN NOT NULL, changed_by TEXT NOT NULL, changed_at TIMESTAMPTZ DEFAULT now());
CREATE INDEX IF NOT EXISTS auteco_audit_project ON auteco_audit(project_id,id DESC);
CREATE TABLE IF NOT EXISTS auteco_data_migrations (
  key TEXT PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- Bind the existing tablet account to its user ID once. Subsequent renames,
-- new accounts and restarts must respect the administrator's saved decisions.
WITH first_run AS (
  INSERT INTO auteco_data_migrations (key) VALUES ('v3.3.1-supervisor-auteco')
  ON CONFLICT DO NOTHING RETURNING key
), candidates AS (
  SELECT id, role, count(*) OVER () AS matches
  FROM users
  WHERE lower(trim(empresa)) = 'auteco' AND activo IS TRUE AND deleted_at IS NULL
    -- Match the confirmed login without publishing the account address in the repository.
    AND encode(sha256(convert_to(lower(trim(email)), 'UTF8')), 'hex') =
        '8fbb4ddf81ec99d5cbcd723fc89fc0e224a811afbf56667d0e27751a18416c56'
)
INSERT INTO auteco_floor_supervisors (user_id, active, changed_by)
SELECT id, true, first_run.key FROM candidates CROSS JOIN first_run
WHERE matches = 1 AND role IN ('produccion', 'ingenieria')
ON CONFLICT (user_id) DO UPDATE
SET active = true, changed_by = EXCLUDED.changed_by, changed_at = now()
WHERE auteco_floor_supervisors.active IS FALSE;
`;
function register(app, { pool, authRequired }) {
  const router = express.Router();
  let readyPromise;
  function ready() {
    if (!readyPromise)
      readyPromise = pool.query(SCHEMA + plant.schema + procurement.schema + weeklyReport.schema).catch((e) => {
        readyPromise = null;
        throw e;
      });
    return readyPromise;
  }
  const wrap = (fn) => (req, res, next) =>
    Promise.resolve()
      .then(() => fn(req, res))
      .catch(next);
  const companySupervisor = (user) =>
    user.role === "supervisor" && company(user.empresa) === "auteco";
  const productionProfile = (user) =>
    ["produccion", "ingenieria"].includes(user.role) &&
    company(user.empresa) === "auteco";
  router.use(authRequired, (req, res, next) => {
    if (["almacen","compras"].includes(req.user.role)) {
      const buyer=req.user.role==="compras";
      if (/^\/procurement(?:\/|$)/.test(req.path)) return canAccess(req.user)?next():res.sendStatus(403);
      const read=req.method==="GET" && (req.path==="/bootstrap" ||
        (buyer ? /^\/(?:buying-units|purchases)\/[^/]+$/.test(req.path) : (req.path==="/warehouse" || (/^\/purchases\/[^/]+$/.test(req.path)&&req.query.export==="1"))));
      const write=req.method==="POST" && (buyer
        ? /^\/purchases\/[^/]+\/(quote|order|approve)$/.test(req.path)
        : ["/warehouse/items","/warehouse/moves"].includes(req.path));
      return canAccess(req.user) && (read || write) ? next() : res.status(403).json({error:"Acción fuera de tu módulo."});
    }
    if (req.user.role === "directivo") {
      const permitted = /^\/(bootstrap|warehouse(?:\/news)?|direction\/[^/]+|files\/[^/]+)\/?$/.test(req.path);
      return canAccess(req.user) && req.method === "GET" && permitted
        ? next() : res.status(403).json({error: "Directivo tiene acceso de consulta a planta."});
    }
    const supervisorRead =
      req.method === "GET" && (
      /^\/(bootstrap|quality(?:\/[^/]+\/photo\/[^/]+)?|projects\/[^/]+|plant\/[^/]+\/(state|reference\/[^/]+)|files\/[^/]+|purchases\/[^/]+)\/?$/.test(
        req.path,
      ) || /^\/procurement(?:\/|$)/.test(req.path) || ["/warehouse","/warehouse/news"].includes(req.path));
    if(req.user.role==="corporativo"){
      return canAccess(req.user) && supervisorRead ? next() :
        res.status(403).json({error:"Dirección Corporativa solo puede consultar y descargar."});
    }
    const decide =
      req.method === "POST" && /^\/(?:records\/[^/]+\/start|projects\/[^/]+\/reschedule|quality\/[^/]+\/decision|purchases\/[^/]+\/(?:approve|edit|remove))\/?$/.test(req.path);
    if (
      canAccess(req.user) ||
      (companySupervisor(req.user) && (/^\/procurement(?:\/|$)/.test(req.path) || supervisorRead || decide || (req.method === "POST" && ["/warehouse/items","/warehouse/moves"].includes(req.path))))
    )
      return next();
    return res.status(403).json({ error: "Acceso reservado a AUTECO." });
  });
  router.use((req, res, next) =>
    ready()
      .then(async () => {
        res.set("Cache-Control", "no-store");
        req.floorSupervisor =
          companySupervisor(req.user) || (req.user.role==="corporativo" && req.method==="GET") ||
          (productionProfile(req.user) &&
            !!(
              await pool.query(
                "SELECT 1 FROM auteco_floor_supervisors WHERE user_id=$1 AND active=true",
                [req.user.id],
              )
            ).rowCount);
        if(req.user.role==="produccion" && !req.floorSupervisor){
          const permitted=req.method==="GET" && (["/bootstrap","/procurement","/procurement/mine"].includes(req.path) || /^\/procurement\/[^/]+\/pdf$/.test(req.path)) ||
            req.method==="POST" && req.path==="/procurement";
          if(!permitted)return res.status(403).json({error:"Producción tiene acceso al turno de hoy."});
        }
        if (
          req.floorSupervisor &&
          req.method === "PATCH" &&
          /^\/projects\/[^/]+\/?$/.test(req.path)
        )
          return res
            .status(403)
            .json({ error: "Configuración reservada a administración." });
        next();
      })
      .catch(next),
  );
  const getProject = async (db, id, lock = false) => {
    const r = await db.query(
      "SELECT * FROM auteco_projects WHERE id=$1 AND company='auteco'" +
        (lock ? " FOR UPDATE" : ""),
      [id],
    );
    assert(r.rows[0], "Proyecto no encontrado.", 404);
    return r.rows[0];
  };
  const getRecords = async (db, id) =>
    (
      await db.query(
        "SELECT * FROM auteco_records WHERE project_id=$1 AND retired_at IS NULL ORDER BY folio",
        [id],
      )
    ).rows;
  const audit = async (db, req, pid, rid, action, before, after) =>
    db.query(
      "INSERT INTO auteco_audit(project_id,record_id,actor,actor_name,action,before_data,after_data) VALUES($1,$2,$3,$4,$5,$6,$7)",
      [
        pid,
        rid,
        req.user.id,
        req.user.nombre || req.user.email || req.user.id,
        action,
        before ? JSON.stringify(before) : null,
        after ? JSON.stringify(after) : null,
      ],
    );
  async function transaction(fn) {
    const db = await pool.connect();
    try {
      await db.query("BEGIN");
      const result = await fn(db);
      await db.query("COMMIT");
      return result;
    } catch (e) {
      await db.query("ROLLBACK");
      throw e;
    } finally {
      db.release();
    }
  }
  function projectData(raw, old) {
    const allowed = [
      "title",
      "unit",
      "model",
      "serial",
      "start",
      "target",
      "manager",
      "specifications",
      "status",
      "stages",
      "activeModelId",
    ];
    assert(raw && typeof raw === "object", "Proyecto inválido.");
    Object.keys(raw).forEach((k) =>
      assert(allowed.includes(k), "Campo no permitido: " + k),
    );
    const d = { status: "activo", stages: STAGES, ...old, ...raw };
    for (const k of Object.keys(d)) {
      if (k === "stages") d[k] = stages(d[k]);
      else if (["start", "target"].includes(k)) d[k] = date(d[k]);
      else d[k] = text(d[k], k === "specifications" ? 10000 : 200);
    }
    assert(d.title && d.unit, "Nombre y número de unidad son obligatorios.");
    choice(d.status, ["activo", "pausado", "liberado", "archivado"]);
    assert(
      !d.start || !d.target || d.start <= d.target,
      "Revisa las fechas del proyecto.",
    );
    return d;
  }
  async function validateRecord(
    db,
    project,
    records,
    kind,
    d,
    id,
    user,
    old,
    qualityDecision = false,
    canAdvanceStep = false,
  ) {
    const tasks = records.filter((r) => r.kind === "task");
    const task = (t) => tasks.find((r) => r.id === t);
    if (d.taskId)
      assert(task(d.taskId), "La actividad no pertenece a este proyecto.");
    if (kind === "task") {
      if (d.technicianId && d.technicianId !== old?.technicianId) {
        const assigned = await db.query(
          "SELECT id FROM users WHERE id=$1 AND role='tecnico' AND lower(trim(empresa))='auteco' AND activo=true AND deleted_at IS NULL",
          [d.technicianId],
        );
        assert(
          assigned.rows.length,
          "Selecciona una cuenta técnica activa de AUTECO.",
        );
      }
      assert(
        project.data.stages.some((s) => s.id === d.stage),
        "Selecciona una etapa del proyecto.",
      );
      if (d.personId)
        assert(
          records.some(
            (r) =>
              r.kind === "person" &&
              r.id === d.personId &&
              r.data.status === "activo",
          ),
          "Responsable no disponible.",
        );
      for (const dep of [
        ...d.dependencies,
        ...(d.parentId ? [d.parentId] : []),
      ])
        assert(dep !== id && task(dep), "Referencia de actividad inválida.");
      const nodes = new Map(tasks.map((r) => [r.id, r.data]));
      nodes.set(id, d);
      const sequence = stationSequence(
        project,
        [...nodes].map(([id, data]) => ({ id, data })),
      );
      const entering =
        ["en_proceso", "inspeccion", "liberado"].includes(d.status) &&
        !["en_proceso", "inspeccion", "liberado"].includes(old?.status);
      const resequencing =
        !!old &&
        (d.processOrder !== old.processOrder ||
          d.station !== old.station ||
          d.stage !== old.stage);
      if (
        entering ||
        (resequencing &&
          ["en_proceso", "inspeccion", "liberado"].includes(d.status))
      ) {
        const pending = sequence.waiting.get(id);
        assert(
          pending === undefined || (canAdvanceStep && entering && !resequencing && d.status==="en_proceso"),
          "Primero debe liberarse el paso " + pending + " de esta estación.",
          409,
        );
      }
      const structureChanged =
        !old ||
        resequencing ||
        old.parentId !== d.parentId ||
        JSON.stringify(old.dependencies) !== JSON.stringify(d.dependencies) ||
        (old.status === "cancelado" && d.status !== "cancelado");
      for (const field of ["dependencies", "parentId", "execution"]) {
        const visited = new Set(),
          active = new Set();
        function visit(n) {
          if (active.has(n))
            throw error(400, "La planificación contiene un ciclo.");
          if (visited.has(n)) return;
          active.add(n);
          const node = nodes.get(n);
          const edges =
            field === "execution"
              ? [
                  ...(node?.dependencies || []),
                  ...(structureChanged ? sequence.prior.get(n) || [] : []),
                  ...[...nodes]
                    .filter(([, value]) => value.parentId === n)
                    .map(([key]) => key),
                ]
              : field === "dependencies"
                ? node?.dependencies || []
                : node?.parentId
                  ? [node.parentId]
                  : [];
          for (const c of edges) visit(c);
          active.delete(n);
          visited.add(n);
        }
        for (const n of nodes.keys()) visit(n);
      }
      if (["en_proceso", "inspeccion", "liberado"].includes(d.status)) {
        assert(
          d.dependencies.every((dep) => task(dep).data.status === "liberado"),
          "Primero libera las actividades previas.",
          409,
        );
        assert(
          !records.some(
            (r) =>
              r.kind === "material" &&
              r.data.taskId === id &&
              r.data.status !== "cancelado" &&
              ((r.data.critical && r.data.status !== "entregado") ||
                (r.data.kit && r.data.delivered < r.data.quantity)),
          ),
          "Hay materiales críticos pendientes para esta actividad.",
          409,
        );
      }
      if (d.status === "bloqueado")
        assert(d.blockReason, "Describe el motivo del bloqueo.");
      if (old && d.instructions !== old.instructions) {
        const revision = await db.query(
          "SELECT 1 FROM auteco_revision_targets WHERE task=$1 LIMIT 1",
          [id],
        );
        assert(
          !revision.rows.length,
          "Propón una revisión para cambiar esta instrucción aprobada.",
          409,
        );
      }
      if (d.status === "liberado") {
        assert(
          !(await plant.outstanding(db, project.id, id)),
          "Completa el pasaporte y verifica las revisiones de esta actividad.",
          409,
        );
        assert(
          user.role === "admin" || qualityDecision,
          "Se requiere autorización de Calidad.",
          403,
        );
        assert(
          old?.status === "inspeccion" || old?.status === "liberado",
          "Envía primero la actividad a inspección.",
          409,
        );
        const checks = records.filter(
          (r) => r.kind === "inspection" && r.data.taskId === id,
        );
        assert(
          !checks.some((r) => r.data.result !== "aprobado"),
          "Hay inspecciones o defectos sin resolver.",
          409,
        );
        if (d.qualityRequired)
          assert(
            checks.length > 0 ||
              (
                await db.query(
                  "SELECT id FROM auteco_checks WHERE project=$1 AND task=$2 LIMIT 1",
                  [project.id, id],
                )
              ).rows.length > 0,
            "Registra al menos una inspección aprobada.",
            409,
          );
        assert(
          tasks
            .filter((r) => r.data.parentId === id)
            .every((r) => ["liberado", "cancelado"].includes(r.data.status)),
          "Faltan subactividades por liberar.",
          409,
        );
      }
      if (old?.status === "liberado") {
        assert(
          user.role === "admin",
          "Solo administración/calidad puede reabrir una actividad.",
          403,
        );
        if (d.status !== "liberado")
          assert(
            !tasks.some(
              (r) =>
                r.id !== id &&
                r.data.dependencies.includes(id) &&
                ["en_proceso", "inspeccion", "liberado"].includes(
                  r.data.status,
                ),
            ),
            "Reabre primero las actividades posteriores.",
            409,
          );
        else
          assert(
            FIELDS.task.every(
              (key) => JSON.stringify(d[key]) === JSON.stringify(old[key]),
            ),
            "Reabre la actividad antes de modificarla.",
            409,
          );
      }
      if (d.parentId)
        assert(
          task(d.parentId).data.status !== "liberado",
          "Reabre la actividad principal antes de agregar subtareas.",
          409,
        );
    }
    if (kind === "inspection") {
      assert(d.taskId, "Selecciona la actividad inspeccionada.");
      if (d.result !== "pendiente" || old?.result === "aprobado")
        assert(
          user.role === "admin",
          "Solo administración/calidad puede dictaminar inspecciones.",
          403,
        );
      assert(
        task(d.taskId).data.status !== "liberado",
        "Reabre la actividad antes de modificar sus inspecciones.",
        409,
      );
      if (d.result === "rechazado")
        assert(d.notes, "Describe el defecto y el retrabajo requerido.");
    }
    if (kind === "material" && d.kit)
      assert(d.taskId, "Vincula la pieza del kit a una actividad.");
    if (kind === "material" && d.taskId)
      assert(
        task(d.taskId).data.status !== "liberado",
        "Reabre la actividad para modificar sus materiales.",
        409,
      );
    if (
      kind === "change" &&
      (["aprobado", "implementado"].includes(d.status) ||
        ["aprobado", "implementado"].includes(old?.status))
    )
      assert(
        user.role === "admin",
        "Solo administración puede aprobar o reabrir cambios de ingeniería.",
        403,
      );
    for (const fid of [...(d.evidence || []), ...(d.files || [])]) {
      const f = (
        await db.query(
          "SELECT kind FROM auteco_files WHERE id=$1 AND project_id=$2",
          [fid, project.id],
        )
      ).rows[0];
      assert(
        f && f.kind !== "model",
        "Archivo ajeno al proyecto o no permitido.",
      );
    }
  }
  const restricted = (req) => req.user.role === "tecnico";
  const mine = (row, req) =>
    row?.kind === "task" && row.data.technicianId === req.user.id;
  // Only the work actually assigned to this account can be read or changed.
  router.use((req, res, next) => {
    if (!restricted(req)) return next();
    const safe =
      (req.method === "GET" && ["/plant-pulse","/warehouse","/warehouse/news"].includes(req.path)) ||
      (req.method === "GET" &&
        /^\/plant\/[^/]+\/(state|reference\/[^/]+)$/.test(req.path)) ||
      (req.method === "POST" &&
        /^\/plant\/[^/]+\/(propose|verify|fix)$/.test(req.path)) ||
      (req.method === "GET" &&
        /^\/(bootstrap|projects\/[^/]+|files\/[^/]+|purchases\/[^/]+)\/?$/.test(
          req.path,
        )) ||
      (req.method === "PATCH" && /^\/records\/[^/]+\/?$/.test(req.path)) ||
      (req.method === "POST" && /^\/projects\/[^/]+\/files\/?$/.test(req.path));
    return safe
      ? next()
      : res
          .status(403)
          .json({ error: "Acción reservada a Producción o Admin." });
  });
  function technicalTransition(old, data) {
    assert(
      Object.keys(data).every((k) => ["status", "blockReason"].includes(k)),
      "Solo puedes actualizar la ejecución de tu tarea.",
      403,
    );
    const transitions = {
      pendiente: ["en_proceso", "bloqueado"],
      programado: ["en_proceso", "bloqueado"],
      en_proceso: ["bloqueado", "inspeccion"],
      bloqueado: ["en_proceso"],
    };
    assert(
      transitions[old.status]?.includes(data.status),
      "El estado actual no permite esta acción.",
      409,
    );
  }
  router.get(
    "/supervisors",
    wrap(async (req, res) => {
      assert(
        req.user.role === "admin",
        "Solo Admin administra supervisores.",
        403,
      );
      res.json(
        (
          await pool.query(
            "SELECT u.id,u.nombre,u.email,COALESCE(s.active,false) AS enabled FROM users u LEFT JOIN auteco_floor_supervisors s ON s.user_id=u.id WHERE u.role IN ('produccion','ingenieria') AND lower(trim(u.empresa))='auteco' AND u.activo=true AND u.deleted_at IS NULL ORDER BY u.nombre,u.email",
          )
        ).rows,
      );
    }),
  );
  router.put(
    "/supervisors/:id",
    wrap(async (req, res) => {
      assert(
        req.user.role === "admin",
        "Solo Admin administra supervisores.",
        403,
      );
      assert(typeof req.body.enabled === "boolean", "Selecciona el permiso.");
      const result = await pool.query(
        "INSERT INTO auteco_floor_supervisors(user_id,active,changed_by) SELECT id,$2,$3 FROM users WHERE id=$1 AND role IN ('produccion','ingenieria') AND lower(trim(empresa))='auteco' AND activo=true AND deleted_at IS NULL ON CONFLICT(user_id) DO UPDATE SET active=EXCLUDED.active,changed_by=EXCLUDED.changed_by,changed_at=now() RETURNING user_id",
        [req.params.id, req.body.enabled, req.user.id],
      );
      assert(result.rowCount, "Cuenta de planta no disponible.", 404);
      res.json({ enabled: req.body.enabled });
    }),
  );
  router.get("/warehouse/news",wrap(async(req,res)=>{
    const shortages=await pool.query("SELECT id,name,unit,balance,reserved,minimum,target,pack FROM auteco_stock_items WHERE target>balance-reserved AND balance-reserved<=minimum ORDER BY balance NULLS FIRST,name");
    const changes=await pool.query("SELECT m.id,m.created_at,i.name,i.unit,m.delta,m.actor FROM auteco_stock_moves m JOIN auteco_stock_items i ON i.id=m.item ORDER BY m.created_at DESC,m.id DESC LIMIT 12");
    const events=await pool.query(`SELECT a.id,a.action,a.created_at,p.data->>'unit' AS unit,
      COALESCE(a.after_data->>'title',r.data->>'title','') AS title
      FROM auteco_audit a JOIN auteco_projects p ON p.id=a.project_id LEFT JOIN auteco_records r ON r.id=a.record_id
      WHERE p.company='auteco' AND a.action IN ('calidad_autorizada','calidad_devuelta','revision_propuesta','solicitud_por_bloqueo')
      AND ($1::boolean=false OR (r.kind='task' AND r.data->>'technicianId'=$2))
      ORDER BY a.id DESC LIMIT 10`,[restricted(req),req.user.id]);
    res.json({shortages:shortages.rows,changes:changes.rows,events:events.rows});
  }));
  router.get("/warehouse", wrap(async (req,res) => {
    const items = await pool.query("SELECT * FROM auteco_stock_items ORDER BY category,name");
    const moves = await pool.query("SELECT m.*,i.name,i.unit,r.folio,p.data->>'unit' AS bus FROM auteco_stock_moves m LEFT JOIN auteco_records r ON r.id=m.route_id LEFT JOIN auteco_projects p ON p.id=m.project_id JOIN auteco_stock_items i ON i.id=m.item ORDER BY m.created_at DESC,m.id DESC LIMIT 100");
    const usage = await pool.query(`SELECT i.id,i.name,i.unit,m.project_id,p.data->>'unit' AS bus,
      sum(-m.delta) AS used FROM auteco_stock_moves m JOIN auteco_stock_items i ON i.id=m.item
      JOIN auteco_projects p ON p.id=m.project_id WHERE m.route_id IS NOT NULL
      GROUP BY i.id,m.project_id,p.id ORDER BY i.name,bus`);
    res.json({items:items.rows,moves:moves.rows,usage:usage.rows});
  }));
  router.post("/warehouse/items",wrap(async (req,res) => {
    assert(["admin","almacen"].includes(req.user.role) || req.floorSupervisor,"Se requiere acceso de Almacén, Admin o Supervisor.",403);
    const {category}=req.body, name=text(req.body.name,120), unit=text(req.body.unit,25);
    assert(name && unit && ["Insumo","Herramienta","Refacción"].includes(category),"Revisa el nombre, tipo y unidad.");
    const replenishment=["minimum","target","pack"].map((key,index)=>{
      const value=req.body[key] ?? (index===2?1:0);
      assert(/^\d{1,9}(\.\d{1,3})?$/.test(String(value)),"Revisa las cantidades de reposición.");
      return Number(value);
    });
    const [minimum,target,pack]=replenishment;
    assert(pack>0 && target>=minimum,"La meta debe cubrir el mínimo y la presentación debe ser positiva.");
    if(req.body.configure){
      const changed=await pool.query("UPDATE auteco_stock_items SET minimum=$2,target=$3,pack=$4 WHERE id=$1 RETURNING id",[req.body.id,minimum,target,pack]);
      assert(changed.rowCount,"Artículo no encontrado.",404);
      return res.json(changed.rows[0]);
    }
    if (req.body.id) {
      try {
        const saved=await pool.query("UPDATE auteco_stock_items SET name=$2,location=COALESCE($3,location) WHERE id=$1 RETURNING id",[req.body.id,name,req.body.location==null?null:text(req.body.location,120)]);
        assert(saved.rowCount,"Artículo no encontrado.",404);
        return res.json(saved.rows[0]);
      } catch(e) {
        if(e.code==="23505") throw error("Ese artículo ya existe.",409);
        throw e;
      }
    }
    const opening=req.body.opening ?? 0;
    assert(/^\d{1,9}(\.\d{1,3})?$/.test(String(opening)) && (category!=="Herramienta" || Number.isInteger(Number(opening))),"Conteo inicial inválido.");
    const saved=await transaction(async db=>{
      const item=await db.query("INSERT INTO auteco_stock_items(id,name,category,unit,minimum,target,pack,balance) VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT DO NOTHING RETURNING id",[randomUUID(),name,category,unit,minimum,target,pack,opening]);
      assert(item.rowCount,"Ese artículo ya existe.",409);
      await db.query("UPDATE auteco_stock_items SET location=$2 WHERE id=$1",[item.rows[0].id,text(req.body.location||"",120)]);
      await require("./warehouse-qr").photo(db,assert,req.body.photo,"item",item.rows[0].id,req.user.nombre);
      if(Number(opening)>0) await db.query("INSERT INTO auteco_stock_moves(id,item,delta,note,actor) VALUES($1,$2,$3,'Conteo inicial',$4)",[randomUUID(),item.rows[0].id,opening,req.user.nombre]);
      return item.rows[0];
    });
    res.status(201).json(saved);
  }));
  router.post("/warehouse/moves",wrap(async (req,res) => {
    assert(["admin","almacen"].includes(req.user.role) || req.floorSupervisor,"Se requiere acceso de Almacén, Admin o Supervisor.",403);
    const {id,item,type,quantity}=req.body, note=text(req.body.note,300);
    assert(typeof id==="string" && /^[a-f0-9-]{36}$/i.test(id) && typeof item==="string" && note && ["entrada","salida"].includes(type) && /^\d{1,9}(\.\d{1,3})?$/.test(String(quantity)) && Number(quantity)>0,"Revisa cantidad y referencia.");
    const delta=Number(quantity)*(type==="entrada"?1:-1);
    await transaction(async db=>{
      const stock=await db.query("SELECT id,category FROM auteco_stock_items WHERE id=$1 FOR UPDATE",[item]);
      assert(stock.rowCount,"Artículo no encontrado.",404);
      assert(stock.rows[0].category!=="Herramienta" || Number.isInteger(delta),"Las herramientas se cuentan por piezas enteras.");
      const routeId=req.body.routeId || null;
      let area=null,projectId=null;
      if(routeId) {
        assert(delta<0 && stock.rows[0].category==="Insumo","El consumo requiere una salida de insumo.");
        const route=await db.query(`SELECT r.project_id,COALESCE(NULLIF(trim(r.data->>'station'),''),
          (SELECT stage->>'name' FROM jsonb_array_elements(p.data->'stages') stage WHERE stage->>'id'=r.data->>'stage' LIMIT 1)) AS area
          FROM auteco_records r JOIN auteco_projects p ON p.id=r.project_id
          WHERE r.id=$1 AND r.kind='task' AND r.retired_at IS NULL AND r.data->>'status'<>'cancelado' AND p.company='auteco'
          FOR SHARE OF r,p`,[routeId]);
        assert(route.rowCount && route.rows[0].area,"La hoja debe estar vigente y tener estación o etapa.");
        ({area,project_id:projectId}=route.rows[0]);
      } else if(delta<0) {
        area=text(req.body.area || "",120);
        assert(area,"Selecciona el área de destino.");
      }
      const inserted=await db.query("INSERT INTO auteco_stock_moves(id,item,delta,note,actor,area,route_id,project_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT DO NOTHING RETURNING id",[id,item,delta,note,req.user.nombre,area,routeId,projectId]);
      if (!inserted.rowCount) {
        const prior=await db.query("SELECT id FROM auteco_stock_moves WHERE id=$1 AND item=$2 AND delta=$3 AND note=$4 AND actor=$5 AND route_id IS NOT DISTINCT FROM $6 AND (route_id IS NOT NULL OR area IS NOT DISTINCT FROM $7)",[id,item,delta,note,req.user.nombre,routeId,area]);
        assert(prior.rowCount,"Referencia de movimiento utilizada.",409);
        return;
      }
      if(req.body.photo){
        const photo=await require("./warehouse-qr").photo(db,assert,req.body.photo,"move",id,req.user.nombre);
        await db.query("UPDATE auteco_stock_moves SET photo=$2 WHERE id=$1",[id,photo]);
      }
      if(delta<0 && stock.rows[0].category==="Herramienta")assert(-delta<=await require("./warehouse-qr").freeUnits(db,item),"Usa el préstamo de la pieza identificada.",409);
      const changed=await db.query("UPDATE auteco_stock_items SET balance=balance+$2 WHERE id=$1 AND balance+$2>=reserved RETURNING balance",[item,delta]);
      assert(changed.rowCount,"Existencia insuficiente.",409);
    });
    res.json({id});
  }));
  router.post("/records/:id/start",wrap(async(req,res)=>{
    assert(req.user.role==="admin" || req.floorSupervisor,"Solo Admin o Supervisor pueden iniciar por esta vía.",403);
    req.body={version:req.body.version,data:{status:"en_proceso",blockReason:""}};
    res.json(await saveRecord(req,false));
  }));
  router.post("/projects/:id/reschedule",wrap(async(req,res)=>{
    assert(req.user.role==="admin" || req.floorSupervisor,"Solo Admin o Supervisor pueden reprogramar.",403);
    const reason=text(req.body.reason||"",500).trim();
    assert(reason,"Escribe el motivo de la reprogramación.");
    res.json(await transaction(async db=>{
      const project=await getProject(db,req.params.id,true);
      assert(!["archivado","liberado"].includes(project.data.status),"Unidad cerrada.",409);
      const {rows}=await db.query("SELECT id,data,version FROM auteco_records WHERE project_id=$1 AND kind='task' AND retired_at IS NULL ORDER BY id FOR UPDATE",[project.id]);
      const open=rows.filter(r=>["programado","pendiente","en_proceso","bloqueado"].includes(r.data.status));
      const selected=open.find(r=>r.id===req.body.task);
      assert(selected && selected.version===req.body.version,"La actividad cambió. Actualiza la hoja.",409);
      const today=new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Mazatlan"}).format(new Date());
      const due=selected.data.end||selected.data.start;
      assert(due && due<=today,"La actividad todavía no vence.",409);
      const days=1+(Date.parse(today)-Date.parse(due))/86400000;
      const shift=value=>new Date(Date.parse(value)+days*86400000).toISOString().slice(0,10);
      const affected=open.filter(({data})=>(data.end||data.start)>=due);
      for(const row of affected){
        const d={...row.data};
        if(d.start)d.start=shift(d.start);
        if(d.end)d.end=shift(d.end);
        if(d.weekCommitments){
          const monday=value=>{
            const date=new Date(value+"T12:00:00Z");
            date.setUTCDate(date.getUTCDate()-(date.getUTCDay()+6)%7);
            return date.toISOString().slice(0,10);
          };
          const prior=monday(row.data.end||row.data.start);
          const next=monday(d.end||d.start);
          d.weekCommitments=[...new Set(d.weekCommitments.split(",").map(w=>w===prior?next:w))].join(",");
        }
        d.rescheduleReason=reason;
        await db.query("UPDATE auteco_records SET data=$2,version=version+1,updated_at=now() WHERE id=$1",[row.id,JSON.stringify(d)]);
        await db.query("DELETE FROM auteco_allocations WHERE task=$1",[row.id]);
        await audit(db,req,project.id,row.id,"actividad_reprogramada",row.data,d);
      }
      await db.query("UPDATE auteco_projects SET updated_at=now() WHERE id=$1",[project.id]);
      return {count:affected.length};
    }));
  }));
  router.get("/corporate/:id",wrap(async(req,res)=>{
    assert(["corporativo","admin"].includes(req.user.role),"Acceso reservado.",403);
    const p=await getProject(pool,req.params.id);
    const {unit,title,stages,activeModelId}=p.data;
    const records=(await pool.query("SELECT r.id,r.folio,r.kind,r.data,COALESCE(u.nombre,person.data->>'title',r.data->>'owner') AS technician FROM auteco_records r LEFT JOIN users u ON u.id=r.data->>'technicianId' LEFT JOIN auteco_records person ON person.id=r.data->>'personId' AND person.project_id=r.project_id AND person.kind='person' WHERE r.project_id=$1 AND r.retired_at IS NULL AND r.kind IN ('task','inspection','change') ORDER BY r.folio",[p.id])).rows;
    const keys=["title","status","stage","station","processOrder","weekCommitments","start","end","instructions","blockReason","taskId","system","problem","solution","result","evidence"];
    const decisions=(await pool.query("SELECT DISTINCT ON (record_id) record_id,action,actor_name,created_at FROM auteco_audit WHERE project_id=$1 AND action IN ('calidad_autorizada','calidad_devuelta') ORDER BY record_id,id DESC",[p.id])).rows;
    const requests=(await pool.query("SELECT folio,data FROM auteco_requisitions WHERE project_id=$1 AND retired_at IS NULL ORDER BY folio DESC",[p.id])).rows.map(({folio,data})=>({folio,replenishment:!!data.replenishment,needed:data.needed,taskId:data.taskId,area:data.area,lines:data.lines.filter(l=>l.stage!=="retirada").map(({name,requested,reserved,issued,received,unit,stage,orderRef,promised,quote})=>({name,requested,reserved,issued,received,unit,stage,orderRef,promised,ordered:quote?.ordered}))}));
    const legacy=(await pool.query("SELECT folio,data FROM auteco_records WHERE project_id=$1 AND kind='material' AND retired_at IS NULL AND approved_at IS NOT NULL AND data->>'status'<>'cancelado' ORDER BY folio DESC",[p.id])).rows;
    const previousOrders=legacy.map(({folio,data:d})=>({folio,legacy:true,area:d.area||"",taskId:d.taskId,needed:d.needed,lines:[{name:d.title,requested:d.quantity,ordered:d.quantity,received:d.received,issued:d.delivered,unit:d.unit,stage:d.status,orderRef:d.orderRef,promised:d.promised}]}));
    res.json({previousOrders,unit,title,stages:(stages||[]).map(({id,name})=>({id,name})),model:activeModelId,updated:new Date(),records:records.map(({id,folio,kind,data,technician})=>({id,folio,kind,technician,...Object.fromEntries(keys.filter(k=>data[k]!=null).map(k=>[k,data[k]]))})),decisions,requests});
  }));
  router.get("/direction/:id", wrap(async (req, res) => {
    assert(["admin", "directivo"].includes(req.user.role), "Consulta reservada a Dirección.", 403);
    const project = await getProject(pool, req.params.id);
    const {unit, title, stages, status, activeModelId} = project.data;
    const records = (await pool.query(
      "SELECT id,kind,folio,data FROM auteco_records WHERE project_id=$1 AND retired_at IS NULL AND kind IN ('task','inspection','change','material') ORDER BY folio",
      [project.id]
    )).rows;
    const files = (await pool.query(
      "SELECT id,kind,label,notes,created_at FROM auteco_files WHERE project_id=$1 AND kind='model' AND id=$2",
      [project.id, activeModelId || null]
    )).rows;
    const decisions = (await pool.query(
      "SELECT action,actor_name,created_at,after_data->>'title' AS title,after_data->>'notes' AS notes FROM auteco_audit WHERE project_id=$1 AND action IN ('calidad_autorizada','calidad_devuelta') ORDER BY id DESC LIMIT 50",
      [project.id]
    )).rows;
    const revisions = (await pool.query(
      "SELECT seq,title,instruction,approved_at FROM auteco_revisions WHERE source=$1 ORDER BY seq DESC",
      [project.id]
    )).rows;
    res.json({project:{id:project.id,data:{unit,title,stages,status,activeModelId}},records,files,decisions,revisions});
  }));
  router.get(
    "/bootstrap",
    wrap(async (req, res) => {
      if(req.user.role==="produccion" && !req.floorSupervisor){
        const shift=await require("./production-day").shift(pool);
        return res.json({user:{id:req.user.id,role:req.user.role,nombre:req.user.nombre},projects:[],shift});
      }
      if (["compras","almacen"].includes(req.user.role)) {
        const projects=(await pool.query("SELECT id,data FROM auteco_projects WHERE company='auteco' ORDER BY updated_at DESC")).rows.map(({id,data})=>({id,data:{unit:data.unit,title:data.title,status:data.status}}));
        return res.json({user:{id:req.user.id,role:req.user.role,nombre:req.user.nombre},projects,stages:STAGES});
      }
      if (restricted(req)) {
        const projects = (
          await pool.query(
            `SELECT DISTINCT p.id,p.data->>'unit' AS unit,p.data->>'title' AS title,p.data->>'status' AS status FROM auteco_projects p JOIN auteco_records r ON p.id=r.project_id WHERE r.kind='task' AND r.data->>'technicianId'=$1 AND p.company='auteco' AND p.data->>'status'<>'archivado' ORDER BY unit`,
            [req.user.id],
          )
        ).rows;
        return res.json({
          user: { id: req.user.id, nombre: req.user.nombre, role: "tecnico" },
          canPublish: false,
          canValidate: false,
          projects: projects.map((p) => ({
            id: p.id,
            data: { unit: p.unit, title: p.title, status: p.status },
          })),
          states: STATES,
          stages: STAGES,
        });
      }
      if (req.user.role === "directivo") {
        const projects = (await pool.query("SELECT id,data FROM auteco_projects WHERE company='auteco' ORDER BY updated_at DESC")).rows;
        const records = (await pool.query("SELECT project_id,kind,jsonb_build_object('status',data->>'status','parentId',data->>'parentId','stage',data->>'stage','weight',data->'weight','end',data->>'end','result',data->>'result') AS data,id FROM auteco_records WHERE retired_at IS NULL AND kind IN ('task','material','inspection')")).rows;
        const byProject = new Map();
        for (const row of records) {
          if (!byProject.has(row.project_id)) byProject.set(row.project_id, []);
          byProject.get(row.project_id).push(row);
        }
        return res.json({user:{id:req.user.id,nombre:req.user.nombre,role:"directivo"},projects:projects.map(p => ({
          id:p.id,data:{unit:p.data.unit,title:p.data.title,status:p.data.status},metrics:metrics(p,byProject.get(p.id)||[])
        }))});
      }
      const technicians = (
        await pool.query(
          "SELECT id,nombre FROM users WHERE role='tecnico' AND lower(trim(empresa))='auteco' AND activo=true AND deleted_at IS NULL ORDER BY nombre,id",
        )
      ).rows;
      const projects = (
        await pool.query(
          "SELECT * FROM auteco_projects WHERE company='auteco' ORDER BY updated_at DESC",
        )
      ).rows;
      const records = (
        await pool.query(
          "SELECT id,project_id,kind,jsonb_build_object('status',data->'status','weight',data->'weight','stage',data->'stage','parentId',data->'parentId','end',data->'end','result',data->'result') AS data FROM auteco_records WHERE retired_at IS NULL AND kind IN ('task','material','inspection')",
        )
      ).rows;
      res.json({
        user: {
          id: req.user.id,
          nombre: req.user.nombre,
          role: req.user.role,
          empresa: req.user.empresa,
        },
        technicians,
        floorSupervisor: !!req.floorSupervisor,
        canReadQuality: !!req.floorSupervisor || req.user.role === "admin",
        canReviewQuality: req.user.role !== "corporativo" && (!!req.floorSupervisor || req.user.role === "admin"),
        canValidate: req.user.role === "admin",
        canPublish: req.user.role === "admin",
        stages: STAGES,
        states: STATES,
        projects: projects.map((p) => ({
          ...p,
          metrics: metrics(
            p,
            records.filter((r) => r.project_id === p.id),
          ),
        })),
      });
    }),
  );
  router.post(
    "/projects",
    wrap(async (req, res) => {
      const result = await transaction(async (db) => {
        const raw = { ...req.body };
        const templateId = raw.templateId;
        delete raw.templateId;
        const source = templateId
          ? await getProject(db, templateId, true)
          : null;
        const data = projectData(
          raw,
          source
            ? {
                stages: source.data.stages,
                model: source.data.model || "",
                specifications: source.data.specifications || "",
              }
            : {},
        );
        assert(
          data.status === "activo",
          "Un proyecto nuevo debe iniciar activo.",
        );
        assert(
          !data.activeModelId,
          "Publica el modelo después de crear el proyecto.",
        );
        const duplicate = await db.query(
          "SELECT id FROM auteco_projects WHERE lower(data->>'unit')=lower($1)",
          [data.unit],
        );
        assert(!duplicate.rows.length, "Ya existe esa unidad.", 409);
        const p = (
          await db.query(
            "INSERT INTO auteco_projects(id,data,created_by) VALUES($1,$2,$3) RETURNING *",
            [randomUUID(), JSON.stringify(data), req.user.id],
          )
        ).rows[0];
        if (source) {
          const sourceTasks = (await getRecords(db, source.id)).filter(
            (r) => r.kind === "task" && r.data.status !== "cancelado",
          );
          const mapping = new Map(sourceTasks.map((r) => [r.id, randomUUID()]));
          for (const r of sourceTasks) {
            const d = {
              ...r.data,
              status: "pendiente",
              start: "",
              end: "",
              owner: "",
              personId: "",
              technicianId: "",
              blockOwner: "",
              weekCommitments: "",
              evidence: [],
              blockReason: "",
              parentId: mapping.get(r.data.parentId) || "",
              dependencies: r.data.dependencies
                .map((id) => mapping.get(id))
                .filter(Boolean),
            };
            await db.query(
              "INSERT INTO auteco_records(id,project_id,kind,data,created_by) VALUES($1,$2,'task',$3,$4)",
              [mapping.get(r.id), p.id, JSON.stringify(d), req.user.id],
            );
          }
        }
        await audit(
          db,
          req,
          p.id,
          null,
          source ? "proyecto_desde_plantilla" : "proyecto_creado",
          null,
          data,
        );
        return p;
      });
      res.status(201).json(result);
    }),
  );
  router.get(
    "/projects/:id",
    wrap(async (req, res) => {
      const project = await getProject(pool, req.params.id);
      const records = await getRecords(pool, project.id);
      const supplyRows=(await pool.query("SELECT folio,data FROM auteco_requisitions WHERE project_id=$1 AND retired_at IS NULL AND data->>'taskId' IS NOT NULL ORDER BY folio",[project.id])).rows;
      const tasksById=new Map(records.filter(r=>r.kind==="task").map(r=>[r.id,r]));
      for(const row of supplyRows){
        const task=tasksById.get(row.data.taskId);
        if(!task)continue;
        task.supplies=task.supplies||[];
        for(const l of row.data.lines)task.supplies.push({folio:row.folio,promised:l.promised||null,name:l.name,unit:l.unit,requested:l.requested,reserved:l.reserved,received:l.received,issued:l.issued,returned:l.returned,stage:l.stage,category:l.category});
      }
      const sequence = stationSequence(
        project,
        records.filter((r) => r.kind === "task"),
      );
      for (const r of records)
        if (r.kind === "task")
          r.waitingForStep = sequence.waiting.get(r.id) ?? null;
      if (restricted(req)) {
        const own = records.filter((r) => mine(r, req));
        assert(
          own.length && project.data.status !== "archivado",
          "Unidad no asignada.",
          403,
        );
        const ids = own.map((r) => r.id);
        const evidence = own.flatMap((r) => r.data.evidence || []);
        if (project.data.activeModelId)
          evidence.push(project.data.activeModelId);
        const files = (
          await pool.query(
            "SELECT id,name,mime,kind,label,notes,size,created_at FROM auteco_files WHERE project_id=$1 AND id=ANY($2::text[])",
            [project.id, evidence],
          )
        ).rows;
        const { unit, title, stages, status, activeModelId } = project.data;
        return res.json({
          project: {
            id: project.id,
            data: { unit, title, stages, status, activeModelId },
          },
          records: [
            ...own,
            ...records.filter(
              (r) => r.kind === "material" && ids.includes(r.data.taskId),
            ),
          ],
          files,
          history: [],
        });
      }
      const files = (
        await pool.query(
          "SELECT id,project_id,name,mime,kind,label,notes,size,created_by,created_at FROM auteco_files WHERE project_id=$1 ORDER BY created_at DESC",
          [project.id],
        )
      ).rows;
      const history = req.floorSupervisor
        ? []
        : (
            await pool.query(
              "SELECT id,record_id,actor_name,action,created_at,before_data,after_data FROM auteco_audit WHERE project_id=$1 ORDER BY id DESC LIMIT 100",
              [project.id],
            )
          ).rows;
      res.json({
        project,
        records: req.floorSupervisor
          ? records.filter((r) => r.kind !== "log")
          : records,
        files,
        history,
        metrics: metrics(project, records),
      });
    }),
  );
  router.patch(
    "/projects/:id",
    wrap(async (req, res) => {
      res.json(
        await transaction(async (db) => {
          const p = await getProject(db, req.params.id, true);
          assert(
            req.body.version === p.version,
            "Otro usuario modificó el proyecto. Actualiza antes de guardar.",
            409,
          );
          const d = projectData(req.body.data, p.data);
          const rows = await getRecords(db, p.id);
          const duplicate = await db.query(
            "SELECT id FROM auteco_projects WHERE lower(data->>'unit')=lower($1) AND id<>$2",
            [d.unit, p.id],
          );
          assert(!duplicate.rows.length, "Ya existe esa unidad.", 409);
          if (d.activeModelId !== p.data.activeModelId) {
            assert(
              req.user.role === "admin",
              "Solo IT (administrador) publica versiones 3D.",
              403,
            );
            assert(
              (
                await db.query(
                  "SELECT id FROM auteco_files WHERE id=$1 AND project_id=$2 AND kind='model'",
                  [d.activeModelId, p.id],
                )
              ).rows.length,
              "Modelo inválido.",
            );
          }
          if (JSON.stringify(d.stages) !== JSON.stringify(p.data.stages)) {
            assert(
              req.user.role === "admin",
              "Solo administración configura las ponderaciones.",
              403,
            );
            assert(
              rows
                .filter((r) => r.kind === "task")
                .every((r) => d.stages.some((s) => s.id === r.data.stage)),
              "No elimines etapas con actividades.",
            );
            assert(
              !rows.some(
                (r) => r.kind === "task" && r.data.status === "liberado",
              ),
              "Las ponderaciones se fijan antes de liberar actividades.",
              409,
            );
          }
          if (d.status === "liberado" || p.data.status === "liberado") {
            assert(
              req.user.role === "admin",
              "Solo administración puede liberar o reabrir proyectos.",
              403,
            );
            if (d.status === "liberado") {
              assert(
                !(await plant.outstanding(db, p.id)),
                "Hay pruebas o revisiones de ingeniería pendientes.",
                409,
              );
              const m = metrics({ ...p, data: d }, rows);
              assert(
                m.tasks > 0 &&
                  m.validated === 100 &&
                  rows
                    .filter((r) => r.kind === "task")
                    .every((r) =>
                      ["liberado", "cancelado"].includes(r.data.status),
                    ),
                "La liberación requiere el 100% validado en todas las etapas.",
                409,
              );
              assert(
                !rows.some(
                  (r) =>
                    (r.kind === "inspection" && r.data.result !== "aprobado") ||
                    (r.kind === "change" &&
                      !["implementado", "rechazado"].includes(r.data.status)) ||
                    (r.kind === "material" &&
                      !["entregado", "cancelado"].includes(r.data.status)),
                ),
                "Resuelve inspecciones, cambios y solicitudes pendientes.",
                409,
              );
            }
          }
          const saved = (
            await db.query(
              "UPDATE auteco_projects SET data=$2,version=version+1,updated_at=now() WHERE id=$1 RETURNING *",
              [p.id, JSON.stringify(d)],
            )
          ).rows[0];
          await audit(db, req, p.id, null, "proyecto_actualizado", p.data, d);
          return saved;
        }),
      );
    }),
  );
  async function saveRecord(req, isNew) {
    return transaction(async (db) => {
      const current = isNew
        ? null
        : (
            await db.query("SELECT * FROM auteco_records WHERE id=$1", [
              req.params.id,
            ])
          ).rows[0];
      if (!isNew)
        assert(current && !current.retired_at, "Registro no encontrado.", 404);
      if (req.route.path === "/purchases/:id/edit") assert(current?.kind==="material","Solicitud no encontrada.",404);
      if (["/purchases/:id/quote","/purchases/:id/order"].includes(req.route.path))
        assert(current?.kind==="material","Solicitud no encontrada.",404);
      if (restricted(req))
        assert(mine(current, req), "Actividad no asignada a tu cuenta.", 403);
      const p = await getProject(
        db,
        isNew ? req.params.id : current.project_id,
        true,
      );
      assert(
        !["liberado", "archivado"].includes(p.data.status),
        "Reabre el proyecto antes de modificarlo.",
        409,
      );
      const records = await getRecords(db, p.id);
      const old = current ? records.find((r) => r.id === current.id) : null;
      if (!isNew) assert(old, "La actividad fue retirada.", 409);
      if (old)
        assert(
          req.body.version === old.version,
          "Otro usuario modificó el registro. Actualiza antes de guardar.",
          409,
        );
      if (req.route.path==="/purchases/:id/order")
        assert(old.supervisor_signed && old.data.status==="autorizado","Se requiere una solicitud autorizada sin pedido previo.",409);
      if (req.route.path==="/purchases/:id/quote")
        assert(["solicitado","autorizado"].includes(old.data.status),"Esta solicitud ya no admite cotización.",409);
      if(req.route.path==="/records/:id/start"){
        assert(old?.kind==="task" && ["pendiente","programado","bloqueado"].includes(old.data.status),"La actividad no está disponible para iniciar.",409);
      }
      const kind = old?.kind || req.body.kind,
        id = old?.id || randomUUID();
      assert(
        !(req.floorSupervisor && kind === "log"),
        "Bitácora reservada a administración.",
        403,
      );
      if (restricted(req)) {
        assert(mine(old, req), "Actividad no asignada a tu cuenta.", 403);
        technicalTransition(old.data, req.body.data || {});
        if (req.body.data.status !== "bloqueado")
          req.body.data.blockReason = "";
      }
      if (
        kind === "task" &&
        Object.hasOwn(req.body.data || {}, "weekCommitments")
      ) {
        const key = date(req.body.data.weekCommitments);
        assert(
          key && new Date(key + "T12:00:00Z").getUTCDay() === 1,
          "Selecciona una semana válida.",
        );
        req.body.data.weekCommitments = [
          ...new Set([
            ...(old?.data.weekCommitments || "").split(",").filter(Boolean),
            key,
          ]),
        ].join(",");
      }
      const d = clean(kind, req.body.data, old?.data);
      if (kind === "task" && d.status === "bloqueado" && !d.blockOwner)
        d.blockOwner = "Producción";
      let invalidateApproval = false;
      if (kind === "material") {
        if(isNew)assert(req.user.role==="admin" || req.floorSupervisor,"Usa una requisición de Almacén, Admin o Supervisor.",403);
        if (d.status === "autorizado" && old?.data.status !== "autorizado")
          throw error(400, "Guarda la solicitud y usa Aprobar para Compras.");
        const signedFields = [
          "title",
          "taskId",
          "category",
          "quantity",
          "unit",
          "needed",
          "notes",
          "critical","supplier","unitPrice",
        ];
        invalidateApproval =
          !!old?.approved_at &&
          (d.status === "cancelado" ||
            signedFields.some((k) => (d[k] ?? "") !== (old.data[k] ?? "")));
        const advancing = ["en_adquisicion","parcial","entregado"].includes(d.status) && d.status!==old?.data.status;
        if (advancing || d.received>(old?.data.received||0) || d.delivered>(old?.data.delivered||0))
          assert(old?.supervisor_signed && !invalidateApproval,"Compras debe autorizar la solicitud antes de comprar o recibir.",409);
        if (invalidateApproval && d.status!=="cancelado")
          d.status = "solicitado";
      }
      await validateRecord(db, p, records, kind, d, id, req.user, old?.data, false, req.user.role==="admin" || !!req.floorSupervisor);
      if (req.body.supply) {
        assert(
          kind === "task" && old && d.status === "bloqueado",
          "La solicitud rápida requiere una tarea bloqueada.",
        );
        const supply = clean("material", {
          title: req.body.supply.title,
          quantity: req.body.supply.quantity,
          unit: req.body.supply.unit,
          category: "material",
          taskId: id,
          critical: true,
        });
        assert(supply.unit, "Indica la unidad de medida.");
        const mid = randomUUID();
        await db.query(
          "INSERT INTO auteco_records(id,project_id,kind,data,created_by) VALUES($1,$2,'material',$3,$4)",
          [mid, p.id, JSON.stringify(supply), req.user.id],
        );
        await db.query(
          "INSERT INTO auteco_supply_blocks(task,material) VALUES($1,$2) ON CONFLICT(task) DO UPDATE SET material=excluded.material",
          [id, mid],
        );
        await audit(db, req, p.id, mid, "solicitud_por_bloqueo", null, supply);
      }

      if (
        kind === "task" &&
        old &&
        !req.body.supply &&
        (d.status !== "bloqueado" || d.blockReason !== old.data.blockReason)
      )
        await db.query("DELETE FROM auteco_supply_blocks WHERE task=$1", [id]);
      if (invalidateApproval) {
        await db.query(
          "UPDATE auteco_records SET supervisor_signed=false,approved_by=NULL,approved_name=NULL,approved_at=NULL WHERE id=$1",
          [id],
        );
        await audit(
          db,
          req,
          p.id,
          id,
          "aprobacion_compras_invalidada",
          { aprobador: old.approved_name, fecha: old.approved_at },
          null,
        );
      }
      const saved = (
        await db.query(
          isNew
            ? "INSERT INTO auteco_records(id,project_id,kind,data,created_by) VALUES($1,$2,$3,$4,$5) RETURNING *"
            : "UPDATE auteco_records SET data=$2,version=version+1,updated_at=now() WHERE id=$1 RETURNING *",
          isNew
            ? [id, p.id, kind, JSON.stringify(d), req.user.id]
            : [id, JSON.stringify(d)],
        )
      ).rows[0];
      await audit(
        db,
        req,
        p.id,
        id,
        kind + (isNew ? "_creado" : "_actualizado"),
        old?.data,
        d,
      );
      if (kind === "inspection" && d.result === "rechazado") {
        const t = records.find((r) => r.id === d.taskId);
        const td = {
          ...t.data,
          status: "bloqueado",
          blockReason: "Calidad: " + d.notes,
        };
        await db.query(
          "UPDATE auteco_records SET data=$2,version=version+1,updated_at=now() WHERE id=$1",
          [t.id, JSON.stringify(td)],
        );
        await audit(db, req, p.id, t.id, "bloqueo_calidad", t.data, td);
      }
      await db.query(
        "UPDATE auteco_projects SET updated_at=now() WHERE id=$1",
        [p.id],
      );
      return saved;
    });
  }
  router.get("/buying-units/:id",wrap(async(req,res)=>{
    assert(req.user.role==="compras","Acceso reservado a Compras.",403);
    const project=await getProject(pool,req.params.id);
    const {unit,title,status}=project.data;
    const rows=await getRecords(pool,project.id);
    const records=rows.filter(r=>r.kind==="material" || r.kind==="task").map(r=>r.kind==="material"?r:
      {id:r.id,kind:r.kind,data:{title:r.data.title,status:r.data.status}});
    res.json({project:{id:project.id,data:{unit,title,status}},records});
  }));
  router.post("/buying-units/:id/request",wrap(async(req,res)=>{
    assert(req.user.role==="compras","Acceso reservado a Compras.",403);
    const {title,category,quantity,unit,needed,taskId,notes}=req.body.data || {};
    req.body={kind:"material",data:{title,category,quantity,unit,needed,taskId:taskId||"",notes:notes||""}};
    res.status(201).json(await saveRecord(req,true));
  }));
  router.post("/purchases/:id/quote",wrap(async(req,res)=>{
    assert(req.user.role==="compras","Acceso reservado a Compras.",403);
    const supplier=text(req.body.supplier,160);
    assert(supplier,"Indica el proveedor.");
    req.body={version:req.body.version,data:{supplier,unitPrice:req.body.unitPrice}};
    res.json(await saveRecord(req,false));
  }));
  router.post("/purchases/:id/order",wrap(async(req,res)=>{
    assert(req.user.role==="compras","Acceso reservado a Compras.",403);
    const orderRef=text(req.body.orderRef,120), promised=date(req.body.promised);
    assert(orderRef && promised,"Indica el folio y la fecha prometida.");
    req.body={version:req.body.version,data:{status:"en_adquisicion",orderRef,promised}};
    res.json(await saveRecord(req,false));
  }));
  // The paper copy is built from persisted data, including historical creator names.
  const canManageRequest = req => req.user.role === "admin" || !!req.floorSupervisor;
  router.get(
    "/purchases/:id",
    wrap(async (req, res) => {
      const result = await pool.query(
        `SELECT m.id,m.folio,m.version,m.data,m.created_at,m.supervisor_signed,m.approved_name,m.approved_at,
      p.data->>'unit' AS unit,p.data->>'title' AS project,t.data->>'title' AS task,
      COALESCE((SELECT a.actor_name FROM auteco_audit a WHERE a.project_id=m.project_id AND a.record_id=m.id AND a.action IN ('material_creado','solicitud_por_bloqueo') ORDER BY a.id LIMIT 1),u.nombre) AS requester
      FROM auteco_records m JOIN auteco_projects p ON p.id=m.project_id
      LEFT JOIN auteco_records t ON t.id=m.data->>'taskId' AND t.project_id=m.project_id AND t.kind='task'
      LEFT JOIN users u ON u.id=m.created_by
      WHERE m.id=$1 AND m.retired_at IS NULL AND m.kind='material' AND p.company='auteco'
      AND ($2::boolean=false OR (t.data->>'technicianId'=$3 AND p.data->>'status'<>'archivado'))`,
        [req.params.id, restricted(req), req.user.id],
      );
      assert(result.rows[0], "Solicitud no disponible.", 404);
      if(req.query.export==="1") assert(["compras","almacen","admin"].includes(req.user.role)||req.floorSupervisor,"Acceso reservado para imprimir la orden.",403);
      if(req.query.export==="1")assert(result.rows[0].supervisor_signed && result.rows[0].approved_at && result.rows[0].data.status!=="cancelado","Compras debe autorizar antes de exportar.",409);
      res.json(result.rows[0]);
    }),
  );
  router.post("/purchases/:id/edit",wrap(async(req,res)=>{
    assert(canManageRequest(req),"Solo Admin o Supervisión pueden editar la solicitud.",403);
    res.json(await saveRecord(req,false));
  }));
  router.post("/purchases/:id/remove",wrap(async(req,res)=>{
    assert(req.user.role==="admin","Solo Admin puede eliminar la solicitud.",403);
    res.json(await transaction(async db=>{
      const entry=await db.query("SELECT project_id FROM auteco_records WHERE id=$1 AND kind='material'",[req.params.id]);
      assert(entry.rowCount,"Solicitud no encontrada.",404);
      const project=await getProject(db,entry.rows[0].project_id,true);
      assert(!["archivado","liberado"].includes(project.data.status),"Reabre la unidad antes de modificarla.",409);
      const row=(await db.query("UPDATE auteco_records SET retired_at=now(),updated_at=now(),version=version+1 WHERE id=$1 AND retired_at IS NULL AND version=$2 RETURNING *",[req.params.id,req.body.version])).rows[0];
      assert(row,"La solicitud cambió o ya fue eliminada. Actualiza la vista.",409);
      await db.query("DELETE FROM auteco_supply_blocks WHERE material=$1",[row.id]);
      await audit(db,req,project.id,row.id,"solicitud_eliminada",row.data,null);
      await db.query("UPDATE auteco_projects SET updated_at=now() WHERE id=$1",[project.id]);
      return {id:row.id};
    }));
  }));
  router.post(
    "/purchases/:id/approve",
    wrap(async (req, res) => {
      assert(
        req.user.role==="compras",
        "Solo Compras puede autorizar.",
        403,
      );
      res.json(
        await transaction(async (db) => {
          const entry = (
            await db.query(
              "SELECT project_id FROM auteco_records WHERE id=$1 AND kind='material'",
              [req.params.id],
            )
          ).rows[0];
          assert(entry, "Solicitud no encontrada.", 404);
          const p = await getProject(db, entry.project_id, true);
          const r = (
            await db.query(
              "SELECT * FROM auteco_records WHERE id=$1 FOR UPDATE",
              [req.params.id],
            )
          ).rows[0];
          assert(
            !["archivado", "liberado"].includes(p.data.status) &&
              !r.retired_at && r.data.status !== "cancelado",
            "Solicitud cerrada o cancelada.",
            409,
          );
          assert(
            req.body.version === r.version,
            "La solicitud cambió. Actualiza antes de aprobar.",
            409,
          );
          if (r.supervisor_signed && r.approved_at) return r;
          const state =
            r.data.status === "solicitado" ? "autorizado" : r.data.status;
          const updated = (
            await db.query(
              "UPDATE auteco_records SET supervisor_signed=true,approved_by=$2,approved_name=$3,approved_at=now(),data=$4,version=version+1,updated_at=now() WHERE id=$1 RETURNING *",
              [
                r.id,
                req.user.id,
                req.user.nombre || req.user.email,
                JSON.stringify({ ...r.data, status: state }),
              ],
            )
          ).rows[0];
          await audit(db, req, p.id, r.id, "aprobacion_compras", null, {
            folio: r.folio,
            fecha: updated.approved_at,
            solicitud: updated.data,
          });
          return updated;
        }),
      );
    }),
  );
  router.post(
    "/projects/:id/records",
    wrap(async (req, res) => res.status(201).json(await saveRecord(req, true))),
  );
  router.patch(
    "/records/:id",
    wrap(async (req, res) => res.json(await saveRecord(req, false))),
  );
  router.post(
    "/projects/:id/files",
    wrap(async (req, res) => {
      const kind = choice(req.body.kind, ["evidence", "document", "model"]);
      if (restricted(req))
        assert(
          kind === "evidence",
          "Solo puedes adjuntar fotos a tus tareas.",
          403,
        );
      if (kind === "model")
        assert(
          req.user.role === "admin",
          "Solo IT (administrador) puede cargar versiones 3D.",
          403,
        );
      const name = text(req.body.name, 180).replace(/[\/\\\r\n]/g, "_");
      assert(name, "Nombre obligatorio.");
      const label = text(req.body.label || name, 200),
        notes = text(req.body.notes || "", 4000);
      const maxBytes = (kind === "model" ? 24 : 8) * 1024 * 1024;
      const b64 = req.body.base64;
      assert(
        typeof b64 === "string" &&
          b64.length <= Math.ceil(maxBytes / 3) * 4 &&
          /^[A-Za-z0-9+/]+={0,2}$/.test(b64),
        "Archivo inválido o demasiado grande.",
      );
      const bytes = Buffer.from(b64, "base64");
      assert(
        bytes.length > 0 && bytes.length <= maxBytes,
        "El archivo supera el límite permitido: 24 MB para modelos y 8 MB para documentos.",
      );
      let mime = "";
      if (kind === "model") {
        assert(
          /\.html?$/i.test(name) &&
            /<!doctype html|<html[\s>]/i.test(
              bytes.subarray(0, 2048).toString("utf8"),
            ),
          "Carga un simulador HTML autónomo.",
        );
        mime = "text/html";
      } else if (bytes.subarray(0, 5).toString() === "%PDF-")
        mime = "application/pdf";
      else if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff)
        mime = "image/jpeg";
      else if (
        bytes
          .subarray(0, 8)
          .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
      )
        mime = "image/png";
      else if (
        bytes.subarray(0, 4).toString() === "RIFF" &&
        bytes.subarray(8, 12).toString() === "WEBP"
      )
        mime = "image/webp";
      assert(
        mime,
        "Formatos permitidos: PDF, JPG, PNG y WEBP; HTML solo para versiones 3D.",
      );
      if (kind === "evidence")
        assert(mime.startsWith("image/"), "Las evidencias deben ser imágenes.");
      const saved = await transaction(async (db) => {
        const p = await getProject(db, req.params.id, true);
        assert(
          !["liberado", "archivado"].includes(p.data.status),
          "Reabre el proyecto para agregar archivos.",
          409,
        );
        let photoTask;
        const revisionPhoto =
          req.body.purpose === "revision" && kind === "evidence";
        const productionPhoto=req.user.role==="produccion" && kind==="evidence" && req.body.purpose==="production-task";
        if (restricted(req)||productionPhoto) {
          photoTask = (
            await db.query(
              "SELECT * FROM auteco_records WHERE project_id=$1 AND id=$2",
              [p.id, req.body.taskId || ""],
            )
          ).rows[0];
          assert(productionPhoto ? photoTask?.kind==="task" && !photoTask.retired_at : mine(photoTask, req), "Actividad no disponible.", 403);
          assert(
            (revisionPhoto && photoTask.data.status !== "cancelado") ||
              !["cancelado", "liberado", "inspeccion"].includes(
                photoTask.data.status,
              ),
            "Esta tarea ya está cerrada o en revisión.",
            409,
          );
          assert(
            revisionPhoto || (photoTask.data.evidence || []).length < 100,
            "Máximo 100 fotos por tarea.",
          );
        }
        const quota = await db.query(
          "SELECT COALESCE(SUM(size),0) AS size FROM auteco_files WHERE project_id=$1",
          [p.id],
        );
        assert(
          Number(quota.rows[0].size) + bytes.length <= 200 * 1024 * 1024,
          "Este proyecto alcanzó 200 MB de archivos.",
          413,
        );
        const f = (
          await db.query(
            "INSERT INTO auteco_files(id,project_id,name,mime,kind,label,notes,bytes,size,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id,project_id,name,mime,kind,label,notes,size,created_at",
            [
              randomUUID(),
              p.id,
              name,
              mime,
              kind,
              label,
              notes,
              bytes,
              bytes.length,
              req.user.id,
            ],
          )
        ).rows[0];
        if (photoTask && revisionPhoto)
          await db.query(
            "UPDATE auteco_files SET revision_task=$2 WHERE id=$1",
            [f.id, photoTask.id],
          );
        if (photoTask && !revisionPhoto) {
          const d = {
            ...photoTask.data,
            evidence: [...(photoTask.data.evidence || []), f.id],
          };
          await db.query(
            "UPDATE auteco_records SET data=$2,version=version+1,updated_at=now() WHERE id=$1",
            [photoTask.id, JSON.stringify(d)],
          );
          await audit(
            db,
            req,
            p.id,
            photoTask.id,
            "foto_de_ejecucion",
            photoTask.data,
            d,
          );
        }
        await audit(db, req, p.id, f.id, "archivo_cargado", null, {
          name,
          kind,
          label,
          size: bytes.length,
        });
        return f;
      });
      res.status(201).json(saved);
    }),
  );
  router.get(
    "/files/:id",
    wrap(async (req, res) => {
      const f = (
        await pool.query(
          "SELECT f.* FROM auteco_files f JOIN auteco_projects p ON p.id=f.project_id WHERE f.id=$1 AND p.company='auteco'",
          [req.params.id],
        )
      ).rows[0];
      assert(f, "Archivo no encontrado.", 404);
      if (req.user.role === "directivo") {
        const project = await getProject(pool, f.project_id);
        assert(f.kind === "model" && project.data.activeModelId === f.id, "Solo se puede consultar el simulador publicado.", 403);
      }
      if (restricted(req)) {
        const authorized = await pool.query(
          `SELECT 1 FROM auteco_records r JOIN auteco_projects p ON p.id=r.project_id WHERE p.id=$1 AND p.data->>'status'<>'archivado' AND r.kind='task' AND r.data->>'technicianId'=$2 AND ((r.data->'evidence') ? $3 OR p.data->>'activeModelId'=$3 OR r.id=$4) LIMIT 1`,
          [f.project_id, req.user.id, f.id, f.revision_task || null],
        );
        assert(authorized.rows.length, "Archivo no asignado.", 403);
      }
      res.set({
        "Content-Type": f.mime,
        "X-Content-Type-Options": "nosniff",
        "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(f.name)}`,
        "Content-Security-Policy":
          "sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline' https:; style-src 'unsafe-inline'; img-src data: blob: https:; connect-src https:; worker-src blob:",
      });
      res.send(Buffer.from(f.bytes));
    }),
  );
  const qualityReviewer = (req) =>
    req.floorSupervisor || req.user.role === "admin";
  router.get(
    "/quality",
    wrap(async (req, res) => {
      assert(qualityReviewer(req), "Acceso reservado a Calidad.", 403);
      const queue = (
        await pool.query(`SELECT t.id,t.folio,t.version,t.project_id,t.data->>'title' AS title,
      COALESCE(NULLIF(t.data->>'station',''),(SELECT s->>'name' FROM jsonb_array_elements(p.data->'stages') s WHERE s->>'id'=t.data->>'stage' LIMIT 1)) AS station,
      p.data->>'unit' AS unit,COALESCE(u.nombre,t.data->>'owner','') AS technician,t.data->>'instructions' AS instructions,
      t.data->'processOrder' AS step,t.data->>'start' AS start,t.data->>'end' AS deadline,t.data->>'equipment' AS equipment,t.data->>'priority' AS priority,t.data->'evidence' AS evidence,
      (SELECT COALESCE(jsonb_agg(c.data || jsonb_build_object('id',c.id,'version',c.version) ORDER BY c.folio),'[]'::jsonb) FROM auteco_records c WHERE c.kind='inspection' AND c.project_id=t.project_id AND c.data->>'taskId'=t.id) AS checks,submitted.actor_name AS sender,COALESCE(submitted.created_at,t.updated_at) AS sent_at
      FROM auteco_records t JOIN auteco_projects p ON p.id=t.project_id LEFT JOIN users u ON u.id=t.data->>'technicianId'
      LEFT JOIN LATERAL (SELECT actor_name,created_at FROM auteco_audit a WHERE a.record_id=t.id AND a.after_data->>'status'='inspeccion' AND a.before_data->>'status' IS DISTINCT FROM 'inspeccion' ORDER BY a.id DESC LIMIT 1) submitted ON true
      WHERE t.kind='task' AND t.retired_at IS NULL AND t.data->>'status'='inspeccion' AND p.company='auteco' AND p.data->>'status' NOT IN ('liberado','archivado') ORDER BY sent_at,t.folio`)
      ).rows;
      const decisions = (
        await pool.query(
          `SELECT a.action,a.actor_name,a.created_at,jsonb_build_object('folio',a.after_data->'folio','title',a.after_data->'title','notes',a.after_data->'notes') AS after_data,p.data->>'unit' AS unit FROM auteco_audit a JOIN auteco_projects p ON p.id=a.project_id WHERE p.company='auteco' AND a.action IN ('calidad_autorizada','calidad_devuelta') ORDER BY a.id DESC LIMIT 50`,
        )
      ).rows;
      res.json({
        user: { role: req.user.role, nombre: req.user.nombre },
        queue,
        decisions,
      });
    }),
  );
  router.get(
    "/quality/:id/photo/:file",
    wrap(async (req, res) => {
      assert(qualityReviewer(req), "Acceso reservado a Calidad.", 403);
      const f = (
        await pool.query(
          `SELECT f.mime,f.bytes FROM auteco_files f JOIN auteco_records t ON t.project_id=f.project_id JOIN auteco_projects p ON p.id=t.project_id WHERE t.id=$1 AND f.id=$2 AND f.kind='evidence' AND t.kind='task' AND t.data->>'status'='inspeccion' AND t.retired_at IS NULL AND (t.data->'evidence') ? f.id AND p.company='auteco'`,
          [req.params.id, req.params.file],
        )
      ).rows[0];
      assert(f, "Foto no disponible.", 404);
      res
        .type(f.mime)
        .set("X-Content-Type-Options", "nosniff")
        .send(Buffer.from(f.bytes));
    }),
  );
  router.post(
    "/quality/:id/decision",
    wrap(async (req, res) => {
      assert(
        qualityReviewer(req),
        "Solo Supervisor de AUTECO o Admin puede autorizar.",
        403,
      );
      const body = req.body,
        result = choice(body.result, ["aprobado", "rechazado"]),
        notes = text(body.notes || "", 2400);
      assert(
        result === "aprobado" || notes,
        "Describe la corrección necesaria.",
      );
      res.json(
        await transaction(async (db) => {
          const entry = (
            await db.query(
              "SELECT project_id FROM auteco_records WHERE id=$1 AND kind='task'",
              [req.params.id],
            )
          ).rows[0];
          assert(entry, "Actividad no encontrada.", 404);
          const p = await getProject(db, entry.project_id, true),
            rows = await getRecords(db, p.id),
            t = rows.find((r) => r.id === req.params.id);
          assert(
            t &&
              t.version === body.version &&
              t.data.status === "inspeccion" &&
              !["liberado", "archivado"].includes(p.data.status),
            "La actividad cambió o ya fue dictaminada. Actualiza la bandeja.",
            409,
          );
          const next = {
            ...t.data,
            status: result === "aprobado" ? "liberado" : "bloqueado",
            blockReason: result === "rechazado" ? "Calidad: " + notes : "",
            blockOwner: result === "rechazado" ? "Producción" : "",
          };
          if (result === "aprobado") {
            const checks = rows.filter(
              (x) => x.kind === "inspection" && x.data.taskId === t.id,
            );
            const versions = body.checks || {};
            assert(
              checks.length === Object.keys(versions).length &&
                checks.every((c) => versions[c.id] === c.version),
              "Se modificaron las inspecciones de la hoja. Actualiza antes de autorizar.",
              409,
            );
            assert(
              !checks.some((x) => x.data.result === "rechazado"),
              "Resuelve la inspección rechazada antes de liberar esta hoja.",
              409,
            );
            for (const c of checks.filter(
              (x) => x.data.result === "pendiente",
            )) {
              const d = { ...c.data, result: "aprobado" };
              await db.query(
                "UPDATE auteco_records SET data=$2,version=version+1,updated_at=now() WHERE id=$1",
                [c.id, JSON.stringify(d)],
              );
              await audit(
                db,
                req,
                p.id,
                c.id,
                "inspeccion_autorizada",
                c.data,
                d,
              );
              c.data = d;
            }
            const d = clean("inspection", {
              title: "Liberación · HR-" + t.folio,
              taskId: t.id,
              result: "aprobado",
              notes,
            });
            const c = (
              await db.query(
                "INSERT INTO auteco_records(id,project_id,kind,data,created_by) VALUES($1,$2,'inspection',$3,$4) RETURNING *",
                [randomUUID(), p.id, JSON.stringify(d), req.user.id],
              )
            ).rows[0];
            rows.push(c);
            await validateRecord(
              db,
              p,
              rows,
              "task",
              next,
              t.id,
              req.user,
              t.data,
              true,
            );
          }
          await db.query(
            "UPDATE auteco_records SET data=$2,version=version+1,updated_at=now() WHERE id=$1",
            [t.id, JSON.stringify(next)],
          );
          await audit(
            db,
            req,
            p.id,
            t.id,
            result === "aprobado" ? "calidad_autorizada" : "calidad_devuelta",
            t.data,
            { ...next, notes, folio: t.folio },
          );
          return { status: next.status };
        }),
      );
    }),
  );
  router.delete(
    "/records/:id",
    wrap(async (req, res) => {
      assert(
        ["admin", "produccion", "ingenieria"].includes(req.user.role),
        "Eliminación reservada a Producción o Admin.",
        403,
      );
      res.json(
        await transaction(async (db) => {
          const row = (
            await db.query(
              "SELECT project_id FROM auteco_records WHERE id=$1 AND kind='task'",
              [req.params.id],
            )
          ).rows[0];
          assert(row, "Actividad no encontrada.", 404);
          const p = await getProject(db, row.project_id, true),
            rows = await getRecords(db, p.id),
            t = rows.find((r) => r.id === req.params.id);
          assert(
            t && t.version === req.body.version,
            "La hoja cambió o ya fue retirada.",
            409,
          );
          assert(
            !["liberado", "archivado"].includes(p.data.status) &&
              !["liberado", "inspeccion"].includes(t.data.status),
            "Reabre la unidad o devuelve la actividad de Calidad antes de retirarla.",
            409,
          );
          assert(
            !rows.some(
              (r) =>
                r.kind === "task" &&
                (r.data.dependencies?.includes(t.id) ||
                  r.data.parentId === t.id),
            ),
            "Desvincula primero sus actividades dependientes o subtareas.",
            409,
          );
          assert(
            !rows.some(
              (r) =>
                r.data.taskId === t.id &&
                ((r.kind === "material" &&
                  !["entregado", "cancelado"].includes(r.data.status)) ||
                  (r.kind === "inspection" && r.data.result !== "aprobado") ||
                  (r.kind === "change" &&
                    !["implementado", "rechazado"].includes(r.data.status))),
            ),
            "Cierra o reasigna los materiales, inspecciones o cambios pendientes de esta actividad.",
            409,
          );
          assert(
            !(await plant.outstanding(db, p.id, t.id)),
            "Resuelve las pruebas y revisiones pendientes antes de retirarla.",
            409,
          );
          const d = { ...t.data, status: "cancelado", technicianId: "" };
          await db.query(
            "UPDATE auteco_records SET data=$2,retired_at=now(),updated_at=now(),version=version+1 WHERE id=$1",
            [t.id, JSON.stringify(d)],
          );
          await audit(db, req, p.id, t.id, "actividad_eliminada", t.data, {
            folio: t.folio,
            title: t.data.title,
          });
          return { ok: true };
        }),
      );
    }),
  );

  weeklyReport.register(router,{pool,getProject,wrap,assert});
  procurement.register(router,{pool,wrap,assert,text,date,transaction,getProject});
  plant.registerPlant(router, {
    pool,
    wrap,
    assert,
    date,
    text,
    number,
    ids,
    getProject,
    getRecords,
    transaction,
    audit,
    projectData,
    clean,
  });
  router.use((req, res) =>
    res.status(404).json({ error: "Ruta AUTECO no encontrada." }),
  );
  router.use((e, req, res, next) => {
    if (res.headersSent) return next(e);
    if (e.code === "23505")
      e = error(
        409,
        "Ya existe un registro con ese identificador. Actualiza la información.",
      );
    if (!e.status) console.error("[auteco]", e.message);
    res.status(e.status || 500).json({
      error: e.status
        ? e.message
        : "No se pudo guardar. Tus datos siguen en pantalla; intenta nuevamente.",
    });
  });
  app.use("/api/auteco", router);
  return { ready };
}
module.exports = {
  register,
  engineeringBoundary,
  canAccess,
  metrics,
  clean,
  STAGES,
  SCHEMA,
};
