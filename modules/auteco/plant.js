"use strict";
const { randomUUID } = require("node:crypto");
const { buildPlan } = require("./planner");
const schema = `
CREATE TABLE IF NOT EXISTS auteco_revisions(id TEXT PRIMARY KEY, seq BIGSERIAL UNIQUE, source TEXT NOT NULL REFERENCES auteco_projects, origin_task TEXT NOT NULL REFERENCES auteco_records, title TEXT NOT NULL, instruction TEXT NOT NULL, photo TEXT REFERENCES auteco_files, proposer TEXT NOT NULL, created_at TIMESTAMPTZ DEFAULT now(), approver TEXT, approved_at TIMESTAMPTZ);
CREATE TABLE IF NOT EXISTS auteco_revision_targets(revision TEXT REFERENCES auteco_revisions, task TEXT REFERENCES auteco_records, applies_at TIMESTAMPTZ DEFAULT now(), installed BOOLEAN NOT NULL DEFAULT false, verifier TEXT, verified_at TIMESTAMPTZ, PRIMARY KEY(revision,task));
CREATE INDEX IF NOT EXISTS auteco_targets_task ON auteco_revision_targets(task);
CREATE TABLE IF NOT EXISTS auteco_supply_blocks(task TEXT PRIMARY KEY REFERENCES auteco_records,material TEXT NOT NULL REFERENCES auteco_records);
CREATE TABLE IF NOT EXISTS auteco_checks(id TEXT PRIMARY KEY, project TEXT NOT NULL REFERENCES auteco_projects,task TEXT NOT NULL REFERENCES auteco_records,title TEXT NOT NULL,criterion TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS auteco_checks_project ON auteco_checks(project);
CREATE TABLE IF NOT EXISTS auteco_trials(id TEXT PRIMARY KEY,seq BIGSERIAL UNIQUE,check_id TEXT NOT NULL REFERENCES auteco_checks,result TEXT NOT NULL,notes TEXT NOT NULL,photo TEXT REFERENCES auteco_files,inspector TEXT NOT NULL,created_at TIMESTAMPTZ DEFAULT now(),fix TEXT,fixer TEXT,fixed_at TIMESTAMPTZ);
CREATE INDEX IF NOT EXISTS auteco_trials_check ON auteco_trials(check_id,seq);
CREATE TABLE IF NOT EXISTS auteco_standards(id TEXT PRIMARY KEY,seq BIGSERIAL UNIQUE,source TEXT NOT NULL REFERENCES auteco_projects,title TEXT NOT NULL,snapshot JSONB NOT NULL,approver TEXT NOT NULL,created_at TIMESTAMPTZ DEFAULT now());
CREATE TABLE IF NOT EXISTS auteco_shifts(tech TEXT NOT NULL, day TEXT NOT NULL, hours NUMERIC NOT NULL, stages JSONB NOT NULL, qualifications JSONB NOT NULL, PRIMARY KEY(tech,day));
CREATE TABLE IF NOT EXISTS auteco_allocations(task TEXT PRIMARY KEY REFERENCES auteco_records,allocation JSONB NOT NULL);
CREATE TABLE IF NOT EXISTS auteco_plan_lock(id INTEGER PRIMARY KEY);
INSERT INTO auteco_plan_lock VALUES(1) ON CONFLICT DO NOTHING;
`;
const rows = async (db, q, params = []) => (await db.query(q, params)).rows;
const one = async (db, q, params = []) => (await rows(db, q, params))[0];
const latestTrials = `SELECT DISTINCT ON (check_id) * FROM auteco_trials ORDER BY check_id,seq DESC`;
async function outstanding(db, project, task = null) {
  const [counts] = await rows(
    db,
    `SELECT
    (SELECT count(*) FROM auteco_checks c LEFT JOIN (${latestTrials}) a ON a.check_id=c.id WHERE c.project=$1 AND ($2::text IS NULL OR c.task=$2) AND COALESCE(a.result,'pendiente')<>'aprobado') AS checks,
    (SELECT count(*) FROM auteco_revision_targets x JOIN auteco_records r ON r.id=x.task WHERE r.project_id=$1 AND ($2::text IS NULL OR r.id=$2) AND x.verified_at IS NULL) AS revisions`,
    [project, task],
  );
  return Number(counts.checks) + Number(counts.revisions);
}
function registerPlant(router, h) {
  const {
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
  } = h;
  const name = (req) => req.user.nombre || req.user.email || req.user.id;
  const admin = (req) =>
    assert(
      req.user.role === "admin",
      "Solo Admin puede aprobar esta operación.",
      403,
    );
  const manager = (req) =>
    assert(req.user.role !== "tecnico", "Acción de Producción o Admin.", 403);
  const open = (p) =>
    assert(
      !["archivado", "liberado"].includes(p.data.status),
      "Reabre la unidad antes de guardar.",
      409,
    );
  const required = (v, max) => {
    const s = text(v || "", max);
    assert(s, "Completa los campos obligatorios.");
    return s;
  };
  const taskAccess = async (db, req, p, id) => {
    const t = await one(
      db,
      "SELECT * FROM auteco_records WHERE project_id=$1 AND kind='task' AND retired_at IS NULL AND id=$2",
      [p.id, id],
    );
    assert(
      t && (req.user.role !== "tecnico" || t.data.technicianId === req.user.id),
      "Actividad no disponible.",
      403,
    );
    return t;
  };
  function post(path, fn) {
    router.post(
      "/plant/:id/" + path,
      wrap(async (req, res) =>
        res.json(await transaction((db) => fn(db, req))),
      ),
    );
  }
  const lock = async (db) =>
    db.query("SELECT id FROM auteco_plan_lock WHERE id=1 FOR UPDATE");
  const loadProject = (db, req) => getProject(db, req.params.id, true);
  async function refTargets(db, pid) {
    return rows(
      db,
      `SELECT v.id,v.seq,v.title,v.instruction,v.photo,v.approver,v.approved_at,x.task,x.installed,x.verifier,x.verified_at FROM auteco_revision_targets x JOIN auteco_revisions v ON v.id=x.revision JOIN auteco_records t ON t.id=x.task WHERE t.project_id=$1 ORDER BY v.approved_at DESC,v.seq DESC`,
      [pid],
    );
  }
  router.get(
    "/plant-pulse",
    wrap(async (req, res) => {
      assert(
        req.user.role === "tecnico",
        "Consulta reservada al turno técnico.",
        403,
      );
      const list = await rows(
        pool,
        `SELECT p.id, (SELECT max(a.id) FROM auteco_audit a WHERE a.project_id=p.id) AS mark FROM auteco_projects p WHERE p.data->>'status'<>'archivado' AND EXISTS(SELECT 1 FROM auteco_records r WHERE r.project_id=p.id AND r.kind='task' AND r.data->>'technicianId'=$1) ORDER BY p.id`,
        [req.user.id],
      );
      res.json({
        mark: require("node:crypto")
          .createHash("sha256")
          .update(JSON.stringify(list))
          .digest("hex"),
      });
    }),
  );
  router.get(
    "/plant/:id/state",
    wrap(async (req, res) => {
      const p = await getProject(pool, req.params.id),
        tech = req.user.role === "tecnico";
      const taskRows = await rows(
        pool,
        "SELECT id,data->>'technicianId' AS tech FROM auteco_records WHERE project_id=$1 AND kind='task'",
        [p.id],
      );
      const assigned = new Set(
        taskRows
          .filter((t) => !tech || t.tech === req.user.id)
          .map((t) => t.id),
      );
      if (tech)
        assert(
          assigned.size && p.data.status !== "archivado",
          "Unidad no asignada.",
          403,
        );
      const targets = (await refTargets(pool, p.id)).filter((t) =>
        assigned.has(t.task),
      );
      const proposals = (
        await rows(
          pool,
          "SELECT * FROM auteco_revisions WHERE source=$1 ORDER BY seq DESC",
          [p.id],
        )
      ).filter((v) => assigned.has(v.origin_task));
      if (!tech && proposals.length) {
        const destinations = await rows(
          pool,
          `SELECT x.revision,x.task,x.installed,x.verified_at,x.verifier,p.data->>'unit' AS unit,t.data->>'title' AS title FROM auteco_revision_targets x JOIN auteco_revisions v ON v.id=x.revision JOIN auteco_records t ON t.id=x.task JOIN auteco_projects p ON p.id=t.project_id WHERE v.source=$1 ORDER BY unit,title`,
          [p.id],
        );
        for (const v of proposals)
          v.destinations = destinations.filter((x) => x.revision === v.id);
      }
      const checks = (
        await rows(
          pool,
          "SELECT * FROM auteco_checks WHERE project=$1 ORDER BY title,id",
          [p.id],
        )
      ).filter((c) => assigned.has(c.task));
      const trials = checks.length
        ? await rows(
            pool,
            "SELECT * FROM auteco_trials WHERE check_id=ANY($1::text[]) ORDER BY seq DESC",
            [checks.map((c) => c.id)],
          )
        : [];
      const standards = tech
        ? []
        : await rows(
            pool,
            "SELECT id,source,seq,title,approver,created_at,snapshot->>'model' AS model FROM auteco_standards ORDER BY seq DESC",
          );
      const shifts = tech
        ? []
        : await rows(
            pool,
            "SELECT s.*,u.nombre AS name FROM auteco_shifts s JOIN users u ON u.id=s.tech WHERE s.day >= $1 AND u.activo=true ORDER BY s.day,u.nombre LIMIT 600",
            [
              new Intl.DateTimeFormat("en-CA", {
                timeZone: "America/Mazatlan",
              }).format(new Date()),
            ],
          );
      res.json({ targets, proposals, checks, trials, standards, shifts });
    }),
  );
  router.get(
    "/plant/:id/reference/:file",
    wrap(async (req, res) => {
      const p = await getProject(pool, req.params.id);
      const f = await one(
        pool,
        `SELECT f.bytes,f.mime FROM auteco_files f WHERE f.id=$1 AND f.kind='evidence' AND EXISTS(SELECT 1 FROM auteco_revisions v JOIN auteco_revision_targets x ON x.revision=v.id JOIN auteco_records t ON t.id=x.task WHERE v.photo=f.id AND t.project_id=$2 AND ($3::boolean=false OR t.data->>'technicianId'=$4))`,
        [req.params.file, p.id, req.user.role === "tecnico", req.user.id],
      );
      assert(
        f && (req.user.role !== "tecnico" || p.data.status !== "archivado"),
        "Referencia no disponible.",
        404,
      );
      res
        .type(f.mime)
        .set("X-Content-Type-Options", "nosniff")
        .send(Buffer.from(f.bytes));
    }),
  );
  post("propose", async (db, req) => {
    const p = await loadProject(db, req);
    open(p);
    const b = req.body,
      t = await taskAccess(db, req, p, b.task);
    assert(t.data.status !== "cancelado", "La actividad está cancelada.");
    if (b.photo) {
      assert(
        await one(
          db,
          "SELECT id FROM auteco_files WHERE project_id=$1 AND id=$2 AND kind='evidence'",
          [p.id, b.photo],
        ),
        "Foto ajena a la unidad.",
      );
      if (req.user.role === "tecnico")
        assert(
          (t.data.evidence || []).includes(b.photo) ||
            (await one(
              db,
              "SELECT id FROM auteco_files WHERE id=$1 AND revision_task=$2",
              [b.photo, t.id],
            )),
          "Selecciona una foto de tu actividad.",
          403,
        );
    }
    const v = await one(
      db,
      "INSERT INTO auteco_revisions(id,source,origin_task,title,instruction,photo,proposer) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *",
      [
        randomUUID(),
        p.id,
        t.id,
        required(b.title, 200),
        required(b.instruction, 6000),
        b.photo || null,
        name(req),
      ],
    );
    await audit(db, req, p.id, t.id, "revision_propuesta", null, {
      revision: v.id,
    });
    return v;
  });
  post("approve", async (db, req) => {
    admin(req);
    const b = req.body;
    assert(
      Array.isArray(b.targets) &&
        b.targets.length > 0 &&
        b.targets.length <= 100,
      "Selecciona de 1 a 100 actividades.",
    );
    const keys = ids(b.targets.map((t) => t.id));
    assert(keys.length === b.targets.length, "Actividad repetida.");
    const projects = await rows(
      db,
      "SELECT DISTINCT project_id FROM auteco_records WHERE id=ANY($1::text[])",
      [keys],
    );
    for (const id of [
      ...new Set([req.params.id, ...projects.map((x) => x.project_id)]),
    ].sort())
      await getProject(db, id, true);
    const v = await one(
      db,
      "SELECT * FROM auteco_revisions WHERE id=$1 AND source=$2 FOR UPDATE",
      [b.revision, req.params.id],
    );
    assert(v && !v.approved_at, "Revisión inexistente o ya aprobada.", 409);
    for (const selection of b.targets) {
      const t = await one(
        db,
        `SELECT t.*,p.data->>'status' AS unit_status FROM auteco_records t JOIN auteco_projects p ON p.id=t.project_id WHERE t.id=$1 AND t.kind='task'`,
        [selection.id],
      );
      assert(
        t &&
          t.version === selection.version &&
          t.data.status !== "cancelado" &&
          t.unit_status !== "archivado",
        "Cambió una actividad o unidad. Actualiza la selección.",
        409,
      );
      const installed =
        ["en_proceso", "inspeccion", "liberado"].includes(t.data.status) ||
        t.unit_status === "liberado";
      await db.query(
        "INSERT INTO auteco_revision_targets(revision,task,installed) VALUES($1,$2,$3)",
        [v.id, t.id, installed],
      );
      const data = { ...t.data };
      if (!["liberado", "cancelado"].includes(data.status))
        data.instructions = v.instruction;
      await db.query(
        "UPDATE auteco_records SET data=$2,version=version+1,updated_at=now() WHERE id=$1",
        [t.id, JSON.stringify(data)],
      );
      await audit(
        db,
        req,
        t.project_id,
        t.id,
        "revision_asignada",
        { instructions: t.data.instructions || "" },
        { revision: v.id, instruction: v.instruction, inspeccionar: installed },
      );
    }
    // Approved standards are immutable. Carry this approved instruction into a successor.
    for (const project of projects) {
      const master = await one(
        db,
        "SELECT * FROM auteco_standards WHERE source=$1 ORDER BY seq DESC LIMIT 1",
        [project.project_id],
      );
      if (!master) continue;
      const current = master.snapshot;
      const affected = current.tasks.filter((t) => keys.includes(t.key));
      if (!affected.length) continue;
      for (const t of affected) {
        t.revision = v.id;
        t.data.instructions = v.instruction;
      }
      const next = await one(
        db,
        "INSERT INTO auteco_standards(id,source,title,snapshot,approver) VALUES($1,$2,$3,$4,$5) RETURNING seq",
        [
          randomUUID(),
          master.source,
          master.title,
          JSON.stringify(current),
          name(req),
        ],
      );
      await audit(
        db,
        req,
        master.source,
        null,
        "version_actualizada_por_revision",
        { version: master.seq },
        { version: next.seq, revision: v.seq },
      );
    }
    return one(
      db,
      "UPDATE auteco_revisions SET approver=$2,approved_at=now() WHERE id=$1 RETURNING *",
      [v.id, name(req)],
    );
  });
  post("verify", async (db, req) => {
    const p = await loadProject(db, req);
    assert(p.data.status !== "archivado", "Unidad archivada.", 409);
    const t = await taskAccess(db, req, p, req.body.task);
    const x = await one(
      db,
      "SELECT * FROM auteco_revision_targets WHERE revision=$1 AND task=$2",
      [req.body.revision, t.id],
    );
    assert(x && !x.verified_at, "Verificación no disponible.", 409);
    if (x.installed) admin(req);
    await db.query(
      "UPDATE auteco_revision_targets SET verifier=$3,verified_at=now() WHERE revision=$1 AND task=$2",
      [x.revision, t.id, name(req)],
    );
    await audit(db, req, p.id, t.id, "revision_verificada", null, {
      revision: x.revision,
    });
    return { ok: true };
  });
  post("check", async (db, req) => {
    manager(req);
    const p = await loadProject(db, req);
    open(p);
    const b = req.body,
      t = await taskAccess(db, req, p, b.task);
    assert(
      !["cancelado", "liberado"].includes(t.data.status),
      "Reabre la actividad para agregar una prueba.",
      409,
    );
    const c = await one(
      db,
      "INSERT INTO auteco_checks VALUES($1,$2,$3,$4,$5) RETURNING *",
      [
        randomUUID(),
        p.id,
        t.id,
        required(b.title, 180),
        required(b.criterion, 2400),
      ],
    );
    await audit(db, req, p.id, t.id, "prueba_definida", null, c);
    return c;
  });
  async function checkContext(db, req) {
    const p = await loadProject(db, req);
    open(p);
    const c = await one(
      db,
      "SELECT * FROM auteco_checks WHERE id=$1 AND project=$2",
      [req.body.check, p.id],
    );
    assert(c, "Prueba inexistente.", 404);
    const t = await taskAccess(db, req, p, c.task);
    assert(
      !["liberado", "cancelado"].includes(t.data.status),
      "Reabre la actividad para registrar resultados.",
      409,
    );
    const last = await one(
      db,
      "SELECT * FROM auteco_trials WHERE check_id=$1 ORDER BY seq DESC LIMIT 1",
      [c.id],
    );
    return { p, c, t, last };
  }
  post("trial", async (db, req) => {
    admin(req);
    const { p, c, last } = await checkContext(db, req),
      b = req.body;
    assert(
      (b.last || null) === (last?.id || null),
      "Cambió el historial de la prueba.",
      409,
    );
    assert(
      !last || last.result !== "rechazado" || last.fixed_at,
      "Registra la corrección antes de repetir la prueba.",
      409,
    );
    assert(
      ["aprobado", "rechazado"].includes(b.result),
      "Selecciona un resultado.",
    );
    if (b.photo)
      assert(
        await one(
          db,
          "SELECT id FROM auteco_files WHERE id=$1 AND project_id=$2 AND kind='evidence'",
          [b.photo, p.id],
        ),
        "Foto de otra unidad.",
      );
    const a = await one(
      db,
      "INSERT INTO auteco_trials(id,check_id,result,notes,photo,inspector) VALUES($1,$2,$3,$4,$5,$6) RETURNING *",
      [
        randomUUID(),
        c.id,
        b.result,
        required(b.notes, 2400),
        b.photo || null,
        name(req),
      ],
    );
    await audit(
      db,
      req,
      p.id,
      c.task,
      b.result === "rechazado" ? "correccion_abierta" : "prueba_aprobada",
      null,
      { check: c.id, attempt: a.id },
    );
    return a;
  });
  post("fix", async (db, req) => {
    const { p, c, last } = await checkContext(db, req);
    assert(
      last &&
        last.id === req.body.last &&
        last.result === "rechazado" &&
        !last.fixed_at,
      "No hay una corrección abierta.",
      409,
    );
    await db.query(
      "UPDATE auteco_trials SET fix=$2,fixer=$3,fixed_at=now() WHERE id=$1",
      [last.id, required(req.body.fix, 2400), name(req)],
    );
    await audit(db, req, p.id, c.task, "correccion_registrada", null, {
      attempt: last.id,
    });
    return { ok: true };
  });
  post("publish", async (db, req) => {
    admin(req);
    const p = await loadProject(db, req);
    assert(p.data.status !== "archivado", "Unidad archivada.", 409);
    const r = await getRecords(db, p.id);
    const tasks = r.filter(
      (x) => x.kind === "task" && x.data.status !== "cancelado",
    );
    assert(tasks.length, "Agrega al menos una actividad a la versión.");
    const active = new Set(tasks.map((t) => t.id)),
      revs = await refTargets(db, p.id);
    const snapshot = {
      stages: p.data.stages,
      model: p.data.model || "",
      specifications: p.data.specifications || "",
      tasks: tasks.map((t) => {
        const d = t.data,
          rev = revs.find((x) => x.task === t.id);
        assert(
          (d.dependencies || []).every((k) => active.has(k)),
          "Corrige las dependencias canceladas antes de publicar.",
          409,
        );
        return {
          key: t.id,
          revision: rev?.id || null,
          data: {
            title: d.title,
            stage: d.stage,
            ...(d.station ? { station: d.station } : {}),
            ...(d.processOrder ? { processOrder: d.processOrder } : {}),
            hours: d.hours,
            weight: d.weight,
            priority: d.priority,
            parentId: d.parentId || "",
            dependencies: d.dependencies || [],
            instructions: rev?.instruction || d.instructions || "",
            equipment: d.equipment || "",
            qualityRequired: d.qualityRequired,
          },
        };
      }),
      materials: r
        .filter(
          (r) =>
            r.kind === "material" &&
            active.has(r.data.taskId) &&
            r.data.status !== "cancelado",
        )
        .map(({ data: d }) => ({
          title: d.title,
          taskId: d.taskId,
          quantity: d.quantity,
          unit: d.unit,
          category: d.category,
          notes: d.notes || "",
          kit: !!(d.kit || d.critical),
          critical: !!d.critical,
        })),
      checks: (
        await rows(
          db,
          "SELECT task,title,criterion FROM auteco_checks WHERE project=$1",
          [p.id],
        )
      ).filter((c) => active.has(c.task)),
    };
    const s = await one(
      db,
      "INSERT INTO auteco_standards(id,source,title,snapshot,approver) VALUES($1,$2,$3,$4,$5) RETURNING id,seq,title",
      [
        randomUUID(),
        p.id,
        required(req.body.title, 180),
        JSON.stringify(snapshot),
        name(req),
      ],
    );
    await audit(db, req, p.id, null, "version_publicada", null, s);
    return s;
  });
  post("build", async (db, req) => {
    manager(req);
    await getProject(db, req.params.id);
    const b = req.body,
      s = await one(db, "SELECT * FROM auteco_standards WHERE id=$1", [
        b.standard,
      ]);
    assert(s, "Versión no disponible.", 404);
    const v = s.snapshot;
    const data = projectData(
      {
        title: required(b.title, 200),
        unit: required(b.unit, 120),
        start: date(b.start),
        target: date(b.target),
        model: v.model,
        stages: v.stages,
        specifications: v.specifications,
      },
      {},
    );
    const p = await one(
      db,
      "INSERT INTO auteco_projects(id,data,created_by) VALUES($1,$2,$3) RETURNING *",
      [randomUUID(), JSON.stringify(data), req.user.id],
    );
    const taskIds = new Map(v.tasks.map((t) => [t.key, randomUUID()]));
    async function insert(kind, id, d) {
      await db.query(
        "INSERT INTO auteco_records(id,project_id,kind,data,created_by) VALUES($1,$2,$3,$4,$5)",
        [id, p.id, kind, JSON.stringify(clean(kind, d)), req.user.id],
      );
    }
    for (const t of v.tasks) {
      await insert("task", taskIds.get(t.key), {
        ...t.data,
        parentId: taskIds.get(t.data.parentId) || "",
        dependencies: t.data.dependencies.map((id) => taskIds.get(id)),
      });
      if (t.revision)
        await db.query(
          "INSERT INTO auteco_revision_targets(revision,task) VALUES($1,$2)",
          [t.revision, taskIds.get(t.key)],
        );
    }
    for (const m of v.materials)
      await insert("material", randomUUID(), {
        ...m,
        taskId: taskIds.get(m.taskId),
      });
    for (const c of v.checks)
      await db.query("INSERT INTO auteco_checks VALUES($1,$2,$3,$4,$5)", [
        randomUUID(),
        p.id,
        taskIds.get(c.task),
        c.title,
        c.criterion,
      ]);
    await audit(db, req, p.id, null, "unidad_desde_version", null, {
      version: s.seq,
      titulo: s.title,
      origen: s.source,
    });
    return p;
  });
  post("shift", async (db, req) => {
    manager(req);
    await lock(db);
    const p = await loadProject(db, req);
    open(p);
    const b = req.body,
      first = date(b.day),
      last = date(b.until || b.day);
    assert(
      first &&
        last >= first &&
        (Date.parse(last) - Date.parse(first)) / 86400000 <= 30,
      "Elige entre 1 y 31 días.",
    );
    const stages = ids(b.stages);
    assert(
      stages.length &&
        stages.every((id) => p.data.stages.some((s) => s.id === id)),
      "Selecciona las etapas habilitadas.",
    );
    const qualifications = Object.fromEntries(
      p.data.stages
        .filter((s) => stages.includes(s.id))
        .map((s) => [s.id, s.name]),
    );
    const hours = number(b.hours, 0, 24);
    assert(
      await one(
        db,
        "SELECT id FROM users WHERE id=$1 AND role='tecnico' AND activo=true AND deleted_at IS NULL AND lower(trim(empresa))='auteco'",
        [b.tech],
      ),
      "Cuenta técnica no disponible.",
    );
    for (
      let day = first;
      day <= last;
      day = new Date(Date.parse(day) + 86400000).toISOString().slice(0, 10)
    ) {
      await db.query(
        "INSERT INTO auteco_shifts(tech,day,hours,stages,qualifications) VALUES($1,$2,$3,$4,$5) ON CONFLICT(tech,day) DO UPDATE SET hours=excluded.hours,stages=excluded.stages,qualifications=excluded.qualifications",
        [
          b.tech,
          day,
          hours,
          JSON.stringify(stages),
          JSON.stringify(qualifications),
        ],
      );
    }
    await audit(db, req, p.id, null, "disponibilidad_actualizada", null, {
      tech: b.tech,
      desde: first,
      hasta: last,
      horas: hours,
      etapas: stages,
    });
    return { ok: true };
  });
  async function plan(db, req, apply) {
    manager(req);
    await lock(db);
    await db.query(
      "SELECT id FROM auteco_projects WHERE company='auteco' ORDER BY id FOR UPDATE",
    );
    const p = await getProject(db, req.params.id);
    open(p);
    const b = req.body,
      start = date(b.start),
      r = await getRecords(db, p.id);
    assert(start, "Selecciona el inicio del escenario.");
    const promises = {};
    for (const [key, value] of Object.entries(b.promises || {}).sort(
      ([a], [b]) => a.localeCompare(b),
    )) {
      assert(
        r.some(
          (m) =>
            m.id === key &&
            m.kind === "material" &&
            m.data.status !== "cancelado",
        ),
        "Material ajeno a la unidad.",
      );
      promises[key] = date(value);
      assert(promises[key], "Indica la fecha de entrega.");
    }
    const shifts = await rows(
      db,
      `SELECT s.*,u.nombre AS name FROM auteco_shifts s JOIN users u ON u.id=s.tech WHERE s.day>=$1 AND s.day<=$2 AND u.role='tecnico' AND u.activo=true AND u.deleted_at IS NULL AND lower(trim(u.empresa))='auteco' ORDER BY s.day,s.tech`,
      [
        start,
        new Date(Date.parse(start) + 180 * 86400000).toISOString().slice(0, 10),
      ],
    );
    const outside = await rows(
      db,
      `SELECT r.id,r.data,r.version,a.allocation FROM auteco_records r JOIN auteco_projects p ON p.id=r.project_id LEFT JOIN auteco_allocations a ON a.task=r.id WHERE r.kind='task' AND r.project_id<>$1 AND p.data->>'status' IN ('activo','pausado') AND r.data->>'status' NOT IN ('cancelado','liberado','inspeccion') ORDER BY r.id`,
      [p.id],
    );
    const bookings = await rows(
      db,
      "SELECT a.* FROM auteco_allocations a JOIN auteco_records t ON t.id=a.task WHERE t.project_id=$1",
      [p.id],
    );
    const ownBookings = new Map(bookings.map((b) => [b.task, b.allocation]));
    for (const t of r) t.allocation = ownBookings.get(t.id);
    const blocks = await rows(
      db,
      "SELECT b.* FROM auteco_supply_blocks b JOIN auteco_records t ON t.id=b.task WHERE t.project_id=$1",
      [p.id],
    );
    for (const t of r)
      t.blockMaterial = blocks.find((b) => b.task === t.id)?.material;
    const result = buildPlan({
      project: p,
      rows: r,
      shifts,
      outside,
      start,
      promises,
    });
    if (!apply) return result;
    assert(
      result.fingerprint === b.fingerprint,
      "El escenario cambió. Vuelve a simular antes de aplicarlo.",
      409,
    );
    assert(result.planned.length, "No hay trabajo programable.", 409);
    for (const [id, promised] of Object.entries(promises)) {
      const m = r.find((t) => t.id === id);
      if (m.data.promised !== promised) {
        await db.query(
          "UPDATE auteco_records SET data=$2,version=version+1,updated_at=now() WHERE id=$1",
          [m.id, JSON.stringify({ ...m.data, promised })],
        );
        await audit(db, req, p.id, id, "fecha_entrega_a_piso", null, {
          promised,
        });
      }
    }
    for (const change of result.planned) {
      const t = r.find((x) => x.id === change.id),
        d = {
          ...t.data,
          start: change.start,
          end: change.end,
          technicianId: change.tech,
        };
      if (d.status === "pendiente" || change.resume) d.status = "programado";
      if (change.resume) {
        d.blockReason = "";
        d.blockOwner = "";
        await db.query("DELETE FROM auteco_supply_blocks WHERE task=$1", [
          t.id,
        ]);
      }
      await db.query(
        "UPDATE auteco_records SET data=$2,version=version+1,updated_at=now() WHERE id=$1",
        [t.id, JSON.stringify(d)],
      );
      await db.query(
        "INSERT INTO auteco_allocations(task,allocation) VALUES($1,$2) ON CONFLICT(task) DO UPDATE SET allocation=excluded.allocation",
        [
          t.id,
          JSON.stringify({
            tech: change.tech,
            start: d.start,
            end: d.end,
            hours: d.hours,
            days: change.days,
          }),
        ],
      );
      await audit(
        db,
        req,
        p.id,
        t.id,
        "actividad_reprogramada",
        { inicio: t.data.start, fin: t.data.end, tecnico: t.data.technicianId },
        {
          inicio: d.start,
          fin: d.end,
          tecnico: change.tech,
          horas: change.days,
        },
      );
    }
    return { applied: result.planned.length };
  }
  post("simulate", (db, req) => plan(db, req, false));
  post("apply", (db, req) => plan(db, req, true));
}
module.exports = { schema, registerPlant, outstanding };
