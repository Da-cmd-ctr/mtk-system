// backend/routes/asistencia.js
// ===============================================
//  Módulo de Asistencia - MTK
//  - Lista horarios por sede/fecha (filtra por día)
//  - Lista alumnos (solo rol 'Alumno') asignados al horario de esa sede
//  - Guarda asistencia (batch)
//  - Resumen (JSON y PDF)
//  - Historial por alumno (JSON y PDF)
//  - Pase de lista PDF (por sede/fecha/horario)
// ===============================================

import { Router } from "express";
import PDFDocument from "pdfkit";
import { pool } from "../db.js";

const router = Router();

/* ========================================================================
   Helpers y utilidades
======================================================================== */

/**
 * Devuelve 1..7 (1=Lunes .. 7=Domingo) a partir de una fecha YYYY-MM-DD
 */
function diaIdDesdeFecha(fecha) {
  try {
    const d = new Date(fecha + "T00:00:00");
    const dow = d.getDay(); // 0..6 (0=Dom)
    return dow === 0 ? 7 : dow;
  } catch {
    return null;
  }
}

/**
 * Limpia string para PDF/etiquetas
 */
function safeTxt(s) {
  if (s == null) return "";
  return String(s).replace(/\s+/g, " ").trim();
}

/**
 * Acorta una hora (HH:MM:SS => HH:MM)
 */
function hhmm(t) {
  if (!t) return "";
  return String(t).slice(0, 5);
}

/**
 * Devuelve info del horario (sede/dia/hora) por Id_Horarios_dias
 */
async function getHorarioInfo(horarioId) {
  const [[row]] = await pool.query(
    `SELECT 
        hd.Id_Horarios_dias     AS idHorario,
        hd.Sedes_idSedes        AS sedeId,
        hd.Dias_idDias          AS diaId,
        d.Descripcion           AS dia,
        h.Hora_inicio, 
        h.Hora_fin
     FROM Horarios_has_Dias hd
     JOIN Horarios h ON h.idHorarios = hd.Horarios_idHorarios
     JOIN Dias d     ON d.idDias     = hd.Dias_idDias
    WHERE hd.Id_Horarios_dias=? LIMIT 1`,
    [Number(horarioId)]
  );
  if (!row) return null;
  return {
    idHorario: Number(row.idHorario),
    sedeId: Number(row.sedeId),
    diaId: Number(row.diaId),
    dia: row.dia,
    horaInicio: row.Hora_inicio,
    horaFin: row.Hora_fin,
    label: `${row.dia} ${hhmm(row.Hora_inicio)} - ${hhmm(row.Hora_fin)}`
  };
}

/**
 * Encabezado visual común para PDFs
 */
function headerPDF(doc, color = "#0d6efd", titulo = "Marroquín´s Team Kenpo Karate") {
  doc.rect(0, 0, doc.page.width, 48).fill(color);
  doc.fill("#fff").fontSize(14).text(titulo, 36, 16);
  doc.fill("#000").moveDown(1.6);
}

/**
 * Valida que los parámetros mínimos estén presentes
 */
function requireParams(res, params) {
  for (const [name, val] of Object.entries(params)) {
    if (val === undefined || val === null || val === "" || (typeof val === "number" && Number.isNaN(val))) {
      res.status(400).json({ ok: false, msg: `Falta parámetro: ${name}` });
      return false;
    }
  }
  return true;
}

/* ========================================================================
   1) HORARIOS por sede y fecha (filtra por día de la fecha)
======================================================================== */
router.get("/horarios", async (req, res) => {
  try {
    const sedeId = Number(req.query.sedeId || 0);
    const fecha = String(req.query.fecha || "");
    if (!requireParams(res, { sedeId, fecha })) return;

    const diaId = diaIdDesdeFecha(fecha);
    if (!diaId) return res.status(400).json({ ok: false, msg: "Fecha inválida" });

    const [rows] = await pool.query(
      `
      SELECT hd.Id_Horarios_dias AS id, h.Hora_inicio, h.Hora_fin, d.Descripcion AS Dia
      FROM Horarios_has_Dias hd
      JOIN Horarios h ON h.idHorarios = hd.Horarios_idHorarios
      JOIN Dias d     ON d.idDias = hd.Dias_idDias
      WHERE hd.Sedes_idSedes = ? AND hd.Dias_idDias = ?
      ORDER BY h.Hora_inicio
      `,
      [sedeId, diaId]
    );

    const data = rows.map(r => ({
      id: Number(r.id),
      Dia: r.Dia,
      Hora_inicio: r.Hora_inicio,
      Hora_fin: r.Hora_fin,
      label: `${r.Dia} ${hhmm(r.Hora_inicio)} - ${hhmm(r.Hora_fin)}`
    }));

    res.json({ ok: true, data });
  } catch (e) {
    console.error("Error /asistencia/horarios:", e);
    res.status(500).json({ ok: false, msg: "Error listando horarios" });
  }
});

/* ========================================================================
   2) ALUMNOS por sede+fecha+horario (solo rol Alumno y ASIGNADOS al horario)
      También devuelve el estado (si ya existe en Clases ese día)
======================================================================== */
router.get("/alumnos", async (req, res) => {
  try {
    const sedeId    = Number(req.query.sedeId || 0);
    const fecha     = String(req.query.fecha || "");
    const horarioId = Number(req.query.horarioId || 0);
    if (!requireParams(res, { sedeId, fecha, horarioId })) return;

    // Seguridad: validamos que el horario pertenece a esa sede
    const hinfo = await getHorarioInfo(horarioId);
    if (!hinfo || hinfo.sedeId !== sedeId) {
      return res.status(400).json({ ok: false, msg: "El horario no pertenece a la sede" });
    }

    const [rows] = await pool.query(
      `
      SELECT
        p.idPersonas,
        CONCAT(p.Primer_nombre,' ',p.Primer_apellido) AS alumno,
        COALESCE(c.Asistencia_idAsistencia, 0) AS estadoId,
        COALESCE(c.Observaciones, '') AS Observaciones
      FROM Personas p
      JOIN Personas_Roles pr   ON pr.Personas_idPersonas = p.idPersonas
      JOIN Roles r              ON r.idRoles = pr.Roles_idRoles AND r.Tipo_usuario='Alumno'
      JOIN Personas_Horarios ph ON ph.Personas_idPersonas = p.idPersonas
                               AND ph.Horarios_has_Dias_Id_Horarios_dias = ?
      LEFT JOIN Clases c
        ON c.Personas_idPersonas = p.idPersonas
       AND c.Sedes_idSedes = ?
       AND c.Fecha = ?
       AND c.Horarios_has_Dias_Id_Horarios_dias = ?
      WHERE p.Sedes_idSedes = ?
      ORDER BY alumno
      `,
      [horarioId, sedeId, fecha, horarioId, sedeId]
    );

    res.json({ ok: true, data: rows });
  } catch (e) {
    console.error("Error /asistencia/alumnos:", e);
    res.status(500).json({ ok: false, msg: "Error listando alumnos" });
  }
});

/* ========================================================================
   3) GUARDAR/ACTUALIZAR ASISTENCIA (batch)
      - Inserta/Actualiza en Clases
      - (No auto-inscribe a Personas_Horarios aquí; ya exigimos que venga asignado)
======================================================================== */
router.post("/marcar-multiple", async (req, res) => {
  const conn = await pool.getConnection();
  try {
    const { sedeId, fecha, horarioId, items } = req.body || {};
    if (!requireParams(res, { sedeId, fecha, horarioId })) { conn.release(); return; }
    if (!Array.isArray(items) || !items.length) {
      conn.release(); return res.status(400).json({ ok: false, msg: "No hay items para marcar" });
    }

    const sedeNum    = Number(sedeId);
    const horarioNum = Number(horarioId);

    // Valida que el horario pertenece a la sede
    const hinfo = await getHorarioInfo(horarioNum);
    if (!hinfo || hinfo.sedeId !== sedeNum) {
      conn.release();
      return res.status(400).json({ ok: false, msg: "El horario no pertenece a la sede" });
    }

    await conn.beginTransaction();

    for (const it of items) {
      const personaId = Number(it.personaId || 0);
      if (!personaId) continue;

      const estadoId = Number(it.estado ?? 3); // 1=Asistió, 2=Justificado, 3=Faltó
      const obs = safeTxt(it.observaciones || "");

      // Confirmar que el alumno está asignado al horario
      const [[asig]] = await conn.query(
        `SELECT 1 AS ok
           FROM Personas_Horarios 
          WHERE Personas_idPersonas=? AND Horarios_has_Dias_Id_Horarios_dias=? 
          LIMIT 1`,
        [personaId, horarioNum]
      );
      if (!asig) {
        // NO insertamos aquí; el flujo esperado es que esté asignado desde el módulo de alumnos
        // Saltamos o podríamos retornar error específico:
        // continue;
        await conn.rollback();
        conn.release();
        return res.status(400).json({ ok: false, msg: `El alumno ${personaId} no está asignado a ese horario` });
      }

      // Upsert Clases (por persona + sede + fecha + horario)
      const [[exist]] = await conn.query(
        `SELECT idClases FROM Clases
          WHERE Personas_idPersonas=? AND Sedes_idSedes=? AND Fecha=? AND Horarios_has_Dias_Id_Horarios_dias=? 
          LIMIT 1`,
        [personaId, sedeNum, fecha, horarioNum]
      );

      if (exist?.idClases) {
        await conn.query(
          `UPDATE Clases
              SET Asistencia_idAsistencia=?, Observaciones=?
            WHERE idClases=?`,
          [estadoId, obs, Number(exist.idClases)]
        );
      } else {
        // Rutina_has_Ejercicios... es NULLable en tu esquema (lo ajustaste). Usamos NULL explícito.
        await conn.query(
          `INSERT INTO Clases
            (Personas_idPersonas, Sedes_idSedes, Asistencia_idAsistencia,
             Fecha, Observaciones, Horarios_has_Dias_Id_Horarios_dias,
             Rutina_has_Ejercicios_Id_Rutina_Ejercicioscol)
           VALUES (?,?,?,?,?,?,NULL)`,
          [personaId, sedeNum, estadoId, fecha, obs, horarioNum]
        );
      }
    }

    await conn.commit();
    res.json({ ok: true, msg: "Asistencia guardada" });
  } catch (e) {
    console.error("❌ Error /asistencia/marcar-multiple:", e);
    try { await conn.rollback(); } catch {}
    res.status(500).json({ ok: false, msg: "Error guardando asistencia" });
  } finally {
    conn.release();
  }
});

/* ========================================================================
   4) RESUMEN (JSON) - por sede, rango y opcional horario
======================================================================== */
router.get("/resumen", async (req, res) => {
  try {
    const sedeId    = Number(req.query.sedeId || 0);
    const desde     = req.query.desde ? String(req.query.desde) : null;
    const hasta     = req.query.hasta ? String(req.query.hasta) : null;
    const horarioId = req.query.horarioId ? Number(req.query.horarioId) : null;

    if (!requireParams(res, { sedeId })) return;

    const params = [sedeId];
    let where = "c.Sedes_idSedes=?";

    if (desde) { where += " AND c.Fecha >= ?"; params.push(desde); }
    if (hasta) { where += " AND c.Fecha <= ?"; params.push(hasta); }
    if (horarioId) { where += " AND c.Horarios_has_Dias_Id_Horarios_dias=?"; params.push(horarioId); }

    const [rows] = await pool.query(
      `SELECT a.idAsistencia AS estadoId, a.Descripcion_Estado AS estado, COUNT(*) total
         FROM Clases c
         JOIN Asistencia a ON a.idAsistencia = c.Asistencia_idAsistencia
        WHERE ${where}
        GROUP BY a.idAsistencia, a.Descripcion_Estado
        ORDER BY a.idAsistencia`,
      params
    );

    const total = rows.reduce((acc, r) => acc + Number(r.total || 0), 0);
    const data = rows.map(r => ({
      estadoId: Number(r.estadoId),
      estado: r.estado,
      total: Number(r.total || 0),
      porcentaje: total ? +(Number(r.total) * 100 / total).toFixed(1) : 0
    }));

    res.json({ ok: true, total, data });
  } catch (e) {
    console.error("Error /asistencia/resumen:", e);
    res.status(500).json({ ok: false, msg: "Error en resumen" });
  }
});

/* ========================================================================
   5) PDF Pase de lista (sede + fecha + horario)
======================================================================== */
router.get("/pdf", async (req, res) => {
  try {
    const sedeId    = Number(req.query.sedeId || 0);
    const fecha     = String(req.query.fecha || "");
    const horarioId = Number(req.query.horarioId || 0);
    if (!requireParams(res, { sedeId, fecha, horarioId })) return;

    // Validar vínculo sede-horario
    const hinfo = await getHorarioInfo(horarioId);
    if (!hinfo || hinfo.sedeId !== sedeId) {
      return res.status(400).json({ ok: false, msg: "El horario no pertenece a la sede" });
    }

    // Datos cabecera + lista por estado
    const [rows] = await pool.query(
      `
      SELECT
        p.idPersonas,
        CONCAT(p.Primer_nombre,' ',p.Primer_apellido) AS alumno,
        COALESCE(c.Asistencia_idAsistencia, 0) AS estadoId
      FROM Personas p
      JOIN Personas_Roles pr   ON pr.Personas_idPersonas = p.idPersonas
      JOIN Roles r              ON r.idRoles = pr.Roles_idRoles AND r.Tipo_usuario='Alumno'
      JOIN Personas_Horarios ph ON ph.Personas_idPersonas = p.idPersonas
                               AND ph.Horarios_has_Dias_Id_Horarios_dias = ?
      LEFT JOIN Clases c
        ON c.Personas_idPersonas = p.idPersonas
       AND c.Sedes_idSedes = ?
       AND c.Fecha = ?
       AND c.Horarios_has_Dias_Id_Horarios_dias = ?
      WHERE p.Sedes_idSedes = ?
      ORDER BY alumno
      `,
      [horarioId, sedeId, fecha, horarioId, sedeId]
    );

    const asistentes   = rows.filter(r => Number(r.estadoId) === 1).map(r => safeTxt(r.alumno));
    const justificados = rows.filter(r => Number(r.estadoId) === 2).map(r => safeTxt(r.alumno));
    const faltantes    = rows.filter(r => Number(r.estadoId) === 3 || Number(r.estadoId) === 0).map(r => safeTxt(r.alumno));

    // PDF
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="asistencia_${sedeId}_${fecha}_h${horarioId}.pdf"`);

    const doc = new PDFDocument({ margin: 36, size: "LETTER" });
    doc.pipe(res);

    headerPDF(doc, "#0d6efd");

    doc.fontSize(16).text(`Pase de lista — ${safeTxt(hinfo.label)} — ${fecha}`);
    doc.moveDown(0.6);

    const section = (title, list) => {
      doc.fontSize(13).text(title, { underline: true });
      if (!list.length) {
        doc.moveDown(0.15).fontSize(11).text("— Ninguno —");
      } else {
        list.forEach((nm, i) => doc.fontSize(11).text(`${i + 1}. ${nm}`));
      }
      doc.moveDown(0.5);
    };

    section("Asistentes",   asistentes);
    section("Justificados", justificados);
    section("Faltantes",    faltantes);

    doc.end();
  } catch (e) {
    console.error("Error /asistencia/pdf:", e);
    res.status(500).json({ ok: false, msg: "Error generando PDF de pase" });
  }
});

/* ========================================================================
   6) HISTORIAL por alumno (opcionalmente puedes filtrar por sede/horario)
======================================================================== */
router.get("/historial", async (req, res) => {
  try {
    const personaId = Number(req.query.personaId || 0);
    const sedeId    = req.query.sedeId    ? Number(req.query.sedeId)    : null;
    const horarioId = req.query.horarioId ? Number(req.query.horarioId) : null;

    if (!requireParams(res, { personaId })) return;

    const params = [personaId];
    let where = "c.Personas_idPersonas=?";

    if (sedeId)    { where += " AND c.Sedes_idSedes=?"; params.push(sedeId); }
    if (horarioId) { where += " AND c.Horarios_has_Dias_Id_Horarios_dias=?"; params.push(horarioId); }

    const [rows] = await pool.query(
      `SELECT 
          c.idClases,
          c.Fecha,
          a.Descripcion_Estado AS Estado,
          d.Descripcion AS Dia,
          h.Hora_inicio, h.Hora_fin,
          s.Nombre AS Sede,
          c.Observaciones
       FROM Clases c
       JOIN Asistencia a       ON a.idAsistencia = c.Asistencia_idAsistencia
       JOIN Horarios_has_Dias hd ON hd.Id_Horarios_dias = c.Horarios_has_Dias_Id_Horarios_dias
       JOIN Dias d             ON d.idDias = hd.Dias_idDias
       JOIN Horarios h         ON h.idHorarios = hd.Horarios_idHorarios
       JOIN Sedes s            ON s.idSedes = c.Sedes_idSedes
      WHERE ${where}
      ORDER BY c.Fecha DESC, h.Hora_inicio`,
      params
    );

    res.json({ ok: true, data: rows });
  } catch (e) {
    console.error("Error /asistencia/historial:", e);
    res.status(500).json({ ok: false, msg: "Error obteniendo historial" });
  }
});

/* ========================================================================
   7) PDF HISTORIAL por alumno (con filtros opcionales de sede/horario)
======================================================================== */
router.get("/historial-pdf", async (req, res) => {
  try {
    const personaId = Number(req.query.personaId || 0);
    const sedeId    = req.query.sedeId    ? Number(req.query.sedeId)    : null;
    const horarioId = req.query.horarioId ? Number(req.query.horarioId) : null;

    if (!requireParams(res, { personaId })) return;

    const [[p]] = await pool.query(
      `SELECT Primer_nombre, Segundo_nombre, Primer_apellido, Segundo_apellido
         FROM Personas WHERE idPersonas=? LIMIT 1`,
      [personaId]
    );

    const params = [personaId];
    let where = "c.Personas_idPersonas=?";

    if (sedeId)    { where += " AND c.Sedes_idSedes=?"; params.push(sedeId); }
    if (horarioId) { where += " AND c.Horarios_has_Dias_Id_Horarios_dias=?"; params.push(horarioId); }

    const [rows] = await pool.query(
      `SELECT 
          c.Fecha,
          a.Descripcion_Estado AS Estado,
          d.Descripcion AS Dia,
          h.Hora_inicio, h.Hora_fin,
          s.Nombre AS Sede,
          c.Observaciones
       FROM Clases c
       JOIN Asistencia a       ON a.idAsistencia = c.Asistencia_idAsistencia
       JOIN Horarios_has_Dias hd ON hd.Id_Horarios_dias = c.Horarios_has_Dias_Id_Horarios_dias
       JOIN Dias d             ON d.idDias = hd.Dias_idDias
       JOIN Horarios h         ON h.idHorarios = hd.Horarios_idHorarios
       JOIN Sedes s            ON s.idSedes = c.Sedes_idSedes
      WHERE ${where}
      ORDER BY c.Fecha DESC, h.Hora_inicio`,
      params
    );

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="historial_${personaId}.pdf"`);

    const doc = new PDFDocument({ margin: 36, size: "LETTER" });
    doc.pipe(res);

    headerPDF(doc, "#0d6efd");

    const nombre = p
      ? safeTxt(`${p.Primer_nombre} ${p.Segundo_nombre || ""} ${p.Primer_apellido} ${p.Segundo_apellido}`)
      : `Alumno #${personaId}`;

    doc.fontSize(16).text(`Historial de Asistencia — ${nombre}`);
    if (sedeId || horarioId) {
      let subt = [];
      if (sedeId) subt.push(`SedeId: ${sedeId}`);
      if (horarioId) {
        const hinfo = await getHorarioInfo(horarioId);
        subt.push(`Horario: ${hinfo ? hinfo.label : horarioId}`);
      }
      doc.moveDown(0.2).fontSize(12).text(subt.join(" | "));
    }
    doc.moveDown(0.6);

    if (!rows.length) {
      doc.fontSize(12).text("— Sin asistencias registradas para los filtros —");
    } else {
      rows.forEach((r, i) => {
        const line =
          `${i + 1}. ${r.Fecha} — ${r.Dia} ${hhmm(r.Hora_inicio)}-${hhmm(r.Hora_fin)} — ${r.Sede} — ${r.Estado}` +
          (r.Observaciones ? ` — ${safeTxt(r.Observaciones)}` : "");
        doc.fontSize(11).text(line);
      });
    }

    doc.end();
  } catch (e) {
    console.error("Error /asistencia/historial-pdf:", e);
    res.status(500).json({ ok: false, msg: "Error generando historial PDF" });
  }
});

/* ========================================================================
   8) PDF RESUMEN por sede/fecha/horario
======================================================================== */
router.get("/resumen-pdf", async (req, res) => {
  try {
    const sedeId    = Number(req.query.sedeId || 0);
    const fecha     = String(req.query.fecha || "");
    const horarioId = Number(req.query.horarioId || 0);
    if (!requireParams(res, { sedeId, fecha, horarioId })) return;

    const hinfo = await getHorarioInfo(horarioId);
    if (!hinfo || hinfo.sedeId !== sedeId) {
      return res.status(400).json({ ok: false, msg: "El horario no pertenece a la sede" });
    }

    const [rows] = await pool.query(
      `SELECT a.idAsistencia AS estadoId, a.Descripcion_Estado AS estado, COUNT(*) total
         FROM Clases c
         JOIN Asistencia a ON a.idAsistencia = c.Asistencia_idAsistencia
        WHERE c.Sedes_idSedes=? AND c.Fecha=? AND c.Horarios_has_Dias_Id_Horarios_dias=?
        GROUP BY a.idAsistencia, a.Descripcion_Estado
        ORDER BY a.idAsistencia`,
      [sedeId, fecha, horarioId]
    );

    const total = rows.reduce((acc, r) => acc + Number(r.total || 0), 0);

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="resumen_${sedeId}_${fecha}_h${horarioId}.pdf"`);

    const doc = new PDFDocument({ margin: 36, size: "LETTER" });
    doc.pipe(res);

    headerPDF(doc, "#198754");

    doc.fontSize(16).text(`Resumen de asistencia — ${safeTxt(hinfo.label)} — ${fecha}`);
    doc.moveDown(0.6);

    if (!rows.length) {
      doc.fontSize(12).text("— No hay asistencias registradas —");
    } else {
      rows.forEach((r) => {
        const pct = total ? ((Number(r.total) * 100) / total).toFixed(1) : "0.0";
        doc.fontSize(12).text(`${r.estado}: ${r.total} (${pct}%)`, { indent: 16 });
      });
      doc.moveDown(0.4).fontSize(12).text(`Total marcadas: ${total}`, { indent: 8 });
    }

    doc.end();
  } catch (e) {
    console.error("❌ Error /asistencia/resumen-pdf:", e);
    res.status(500).json({ ok: false, msg: "Error generando resumen PDF" });
  }
});

export default router;
