"use strict";
const { createHash } = require("node:crypto");
const nextDay = (day) =>
  new Date(Date.parse(day + "T12:00:00Z") + 86400000)
    .toISOString()
    .slice(0, 10);
const later = (...dates) => dates.filter(Boolean).sort().pop() || "";
const closed = (task) => ["cancelado", "liberado"].includes(task.data.status);

// Only active, numbered activities in the same production station share a sequence.
function stationSequence(project, tasks) {
  const stages = new Map(
    (project.data.stages || []).map((s) => [s.id, s.name]),
  );
  const station = (d) =>
    String(d.station?.trim() || stages.get(d.stage) || d.stage || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .trim()
      .replace(/\s+/g, " ")
      .toLowerCase();
  const groups = new Map();
  for (const t of tasks) {
    if (t.data.status === "cancelado" || !t.data.processOrder) continue;
    const key = station(t.data);
    if (!groups.has(key)) groups.set(key, new Map());
    const group = groups.get(key),
      order = t.data.processOrder;
    if (!group.has(order)) group.set(order, []);
    group.get(order).push(t);
  }
  const prior = new Map(),
    waiting = new Map();
  for (const group of groups.values()) {
    let preceding = [],
      firstOpen = null;
    for (const order of [...group.keys()].sort((a, b) => a - b)) {
      const step = group.get(order);
      for (const t of step) {
        prior.set(t.id, preceding);
        if (firstOpen !== null) waiting.set(t.id, firstOpen);
      }
      if (firstOpen === null && step.some((t) => t.data.status !== "liberado"))
        firstOpen = order;
      preceding = step.map((t) => t.id);
    }
  }
  return { prior, waiting };
}
function buildPlan({ project, rows, shifts, outside, start, promises }) {
  const tasks = rows.filter(
    (r) => r.kind === "task" && r.data.status !== "cancelado",
  );
  const sequence = stationSequence(project, tasks);
  const supply = rows.filter(
    (r) =>
      r.kind === "material" &&
      r.data.status !== "cancelado" &&
      (r.data.kit || r.data.critical),
  );
  const planned = [],
    issues = [],
    finished = new Map(),
    allocations = new Map();
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const priority = { urgente: 0, alta: 1, normal: 2 };
  const queue = tasks
    .slice()
    .sort(
      (a, b) =>
        Number(b.data.status === "en_proceso") -
          Number(a.data.status === "en_proceso") ||
        (a.data.processOrder ?? Infinity) - (b.data.processOrder ?? Infinity) ||
        priority[a.data.priority] - priority[b.data.priority] ||
        (a.data.end || "9999").localeCompare(b.data.end || "9999") ||
        Number(a.folio) - Number(b.folio),
    );
  // Keep existing bookings, including work that this scenario cannot move.
  function booked(r, shift) {
    const d = r.data;
    if (d.technicianId !== shift.tech || closed(r) || d.status === "inspeccion")
      return 0;
    const exact =
      r.allocation &&
      r.allocation.tech === shift.tech &&
      r.allocation.start === d.start &&
      r.allocation.end === d.end &&
      r.allocation.hours === d.hours;
    if (exact) return Number(r.allocation.days[shift.day] || 0);
    if (d.start && d.end && d.start <= shift.day && shift.day <= d.end)
      return d.hours > 0
        ? Math.min(Number(shift.hours), d.hours)
        : Number(shift.hours);
    return 0;
  }
  for (const shift of shifts) {
    const used = [...outside, ...tasks].reduce(
      (sum, r) => sum + booked(r, shift),
      0,
    );
    allocations.set(shift.tech + "/" + shift.day, Number(shift.hours) - used);
  }
  function adjustOwnBooking(t, direction) {
    for (const shift of shifts) {
      const k = shift.tech + "/" + shift.day;
      allocations.set(k, allocations.get(k) + direction * booked(t, shift));
    }
  }
  const visited = new Set();
  function schedule(t) {
    if (visited.has(t.id)) return;
    visited.add(t.id);
    const d = t.data,
      fail = (reason) => issues.push({ id: t.id, title: d.title, reason });
    if (d.status === "liberado") {
      finished.set(t.id, "");
      return;
    }
    if (d.status === "inspeccion") {
      fail("Pendiente de liberación por Calidad.");
      return;
    }
    const needs = [
      ...new Set([
        ...(d.dependencies || []),
        ...(sequence.prior.get(t.id) || []),
        ...tasks.filter((x) => x.data.parentId === t.id).map((x) => x.id),
      ]),
    ];
    let from = start;
    for (const id of needs) {
      const prev = byId.get(id);
      if (prev) schedule(prev);
      if (!finished.has(id)) {
        fail(
          "Pendiente de " +
            (prev?.data.title || "una actividad previa cancelada") +
            ".",
        );
        return;
      }
      if (finished.get(id)) from = later(from, nextDay(finished.get(id)));
    }
    if (
      supply.some(
        (m) =>
          m.data.taskId === t.id &&
          m.data.critical &&
          m.data.delivered === m.data.quantity &&
          m.data.status !== "entregado",
      )
    ) {
      fail("Confirma el cierre de la entrega del material crítico.");
      return;
    }
    let waiting = false;
    for (const m of supply.filter(
      (m) => m.data.taskId === t.id && m.data.delivered < m.data.quantity,
    )) {
      const eta = promises[m.id] || m.data.promised;
      if (!eta) {
        fail("Falta fecha de entrega a piso para " + m.data.title + ".");
        return;
      }
      if (eta < start) {
        fail("Confirma la entrega vencida de " + m.data.title + ".");
        return;
      }
      from = later(from, eta);
      waiting = true;
    }
    const originalBlock = supply.find((m) => m.id === t.blockMaterial);
    const resume =
      d.status === "bloqueado" &&
      originalBlock?.data.status === "entregado" &&
      !waiting;
    if (
      d.status === "bloqueado" &&
      !resume &&
      !(
        waiting &&
        originalBlock &&
        originalBlock.data.delivered < originalBlock.data.quantity
      )
    ) {
      fail(
        "Producción debe confirmar que se resolvió el bloqueo: " +
          (d.blockReason || "sin motivo registrado"),
      );
      return;
    }
    if (!d.hours) {
      fail("Faltan horas estimadas de trabajo.");
      return;
    }
    adjustOwnBooking(t, 1);
    const candidates = new Map();
    for (const s of shifts) {
      const stageName = project.data.stages?.find(
        (stage) => stage.id === d.stage,
      )?.name;
      if (
        s.day < from ||
        !s.stages.includes(d.stage) ||
        (s.qualifications && s.qualifications[d.stage] !== stageName) ||
        (d.status === "en_proceso" && d.technicianId !== s.tech)
      )
        continue;
      const available = allocations.get(s.tech + "/" + s.day);
      if (available <= 0) continue;
      if (!candidates.has(s.tech))
        candidates.set(s.tech, {
          tech: s.tech,
          name: s.name,
          days: {},
          remaining: d.hours,
        });
      const c = candidates.get(s.tech);
      if (c.remaining <= 0) continue;
      const hours = Math.min(c.remaining, available);
      c.days[s.day] = hours;
      c.remaining = Math.round((c.remaining - hours) * 100) / 100;
    }
    const valid = [...candidates.values()].filter((c) => c.remaining === 0);
    const end = (c) => Object.keys(c.days).at(-1);
    valid.sort(
      (a, b) =>
        end(a).localeCompare(end(b)) ||
        Number(b.tech === d.technicianId) - Number(a.tech === d.technicianId) ||
        a.tech.localeCompare(b.tech),
    );
    const chosen = valid[0];
    if (!chosen) {
      adjustOwnBooking(t, -1);
      fail("Faltan turnos con capacidad y habilitación para esta etapa.");
      return;
    }
    for (const [day, h] of Object.entries(chosen.days)) {
      const k = chosen.tech + "/" + day;
      allocations.set(k, allocations.get(k) - h);
    }
    const first = Object.keys(chosen.days)[0],
      last = end(chosen);
    finished.set(t.id, last);
    planned.push({
      id: t.id,
      version: t.version,
      title: d.title,
      tech: chosen.tech,
      name: chosen.name,
      start: first,
      end: last,
      days: chosen.days,
      hours: d.hours,
      priorStart: d.start || "",
      priorEnd: d.end || "",
      priorTech: d.technicianId || "",
      resume: !!resume,
      waiting,
      reason: resume
        ? "Kit entregado · listo para reprogramar"
        : waiting
          ? "Condicionado a la entrega del kit"
          : needs.length
            ? "Después de sus actividades previas"
            : "Turno habilitado con capacidad",
    });
  }
  for (const t of queue) schedule(t);
  const forecast =
    tasks.length && !issues.length ? later(...planned.map((t) => t.end)) : "";
  const target = project.data.target || "";
  const delta =
    forecast && target
      ? Math.round((Date.parse(forecast) - Date.parse(target)) / 86400000)
      : null;
  const fingerprint = createHash("sha256")
    .update(
      JSON.stringify([
        project.id,
        start,
        promises,
        rows.map((r) => [r.id, r.version]),
        shifts,
        outside.map((r) => [r.id, r.version, r.allocation]),
        planned,
        issues,
        target,
      ]),
    )
    .digest("hex");
  return { planned, issues, forecast, target, delta, fingerprint };
}
module.exports = { buildPlan, stationSequence };
