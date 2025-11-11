// backend/routes/calendario.js
import express from "express";
import { pool } from "../db.js";
import PDFDocument from "pdfkit";
import dayjs from "dayjs";

const router = express.Router();
const LOGO_PATH = "./public/Logomtk.png";

function toDateTimeLocal(str) {
  if (!str) return null;
  return str.replace("T", " ") + ":00";
}

// ============================================================
// LISTAR EVENTOS POR RANGO / SEDE
// ============================================================
router.get("/", async (req, res) => {
  try {
    const sedeId = Number(req.query.sedeId) || 1;
    const desde = req.query.desde || dayjs().startOf("month").format("YYYY-MM-DD");
    const hasta = req.query.hasta || dayjs().endOf("month").format("YYYY-MM-DD");

    const [rows] = await pool.query(
      `SELECT c.idCalendario, c.titulo, c.descripcion, c.tipo, 
              c.fecha_inicio, c.fecha_fin, c.color, c.sede_id, s.Nombre AS sede
         FROM calendario c
         JOIN sedes s ON s.idSedes = c.sede_id
        WHERE c.fecha_inicio BETWEEN ? AND ?
          AND c.sede_id = ?
        ORDER BY c.fecha_inicio ASC`,
      [desde, hasta, sedeId]
    );

    res.json({ ok: true, data: rows });
  } catch (e) {
    console.error("❌ Error listando eventos:", e);
    res.status(500).json({ ok: false, msg: "Error obteniendo calendario" });
  }
});

// ============================================================
// LISTAR EVENTOS DEL MES ACTUAL (para modal)
// ============================================================
router.get("/mes", async (req, res) => {
  try {
    const sedeId = Number(req.query.sedeId) || 1;
    const mesInicio = dayjs().startOf("month").format("YYYY-MM-DD");
    const mesFin = dayjs().endOf("month").format("YYYY-MM-DD");

    const [rows] = await pool.query(
      `SELECT c.idCalendario, c.titulo, c.descripcion, c.tipo, 
              c.fecha_inicio, c.fecha_fin, c.color, s.Nombre AS sede
         FROM calendario c
         JOIN sedes s ON s.idSedes = c.sede_id
        WHERE c.fecha_inicio BETWEEN ? AND ?
          AND c.sede_id = ?
        ORDER BY c.fecha_inicio ASC`,
      [mesInicio, mesFin, sedeId]
    );

    res.json({ ok: true, data: rows });
  } catch (e) {
    console.error("❌ Error eventos del mes:", e);
    res.status(500).json({ ok: false, msg: "Error obteniendo eventos del mes" });
  }
});

// ============================================================
// CREAR EVENTO
// ============================================================
router.post("/", async (req, res) => {
  try {
    const { titulo, descripcion, tipo, fecha_inicio, fecha_fin, color, sede_id, creador_id, visibilidad } = req.body;

    if (!titulo || !fecha_inicio)
      return res.status(400).json({ ok: false, msg: "Título y fecha inicio son obligatorios" });

    const fi = toDateTimeLocal(fecha_inicio);
    const ff = fecha_fin ? toDateTimeLocal(fecha_fin) : fi;

    await pool.query(
      `INSERT INTO calendario 
       (titulo, descripcion, tipo, fecha_inicio, fecha_fin, sede_id, creador_id, visibilidad, color)
       VALUES (?,?,?,?,?,?,?,?,?)`,
      [titulo, descripcion || "", tipo || "otro", fi, ff, sede_id || 1, creador_id || null, visibilidad || "sede", color || "#0d6efd"]
    );

    res.json({ ok: true, msg: "Evento agregado correctamente" });
  } catch (e) {
    console.error("❌ Error insertando evento:", e);
    res.status(500).json({ ok: false, msg: "Error guardando evento" });
  }
});

// ============================================================
// EDITAR EVENTO
// ============================================================
router.put("/:id", async (req, res) => {
  try {
    const id = Number(req.params.id);
    const { titulo, descripcion, tipo, fecha_inicio, fecha_fin, color, visibilidad } = req.body;
    if (!id) return res.status(400).json({ ok: false, msg: "ID inválido" });

    const fi = toDateTimeLocal(fecha_inicio);
    const ff = fecha_fin ? toDateTimeLocal(fecha_fin) : fi;

    await pool.query(
      `UPDATE calendario
          SET titulo=?, descripcion=?, tipo=?, fecha_inicio=?, fecha_fin=?, color=?, visibilidad=?
        WHERE idCalendario=?`,
      [titulo, descripcion, tipo, fi, ff, color, visibilidad, id]
    );

    res.json({ ok: true, msg: "Evento actualizado correctamente" });
  } catch (e) {
    console.error("❌ Error actualizando evento:", e);
    res.status(500).json({ ok: false, msg: "Error actualizando evento" });
  }
});

// ============================================================
// ELIMINAR EVENTO
// ============================================================
router.delete("/:id", async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!id) return res.status(400).json({ ok: false, msg: "ID inválido" });
    await pool.query(`DELETE FROM calendario WHERE idCalendario=?`, [id]);
    res.json({ ok: true, msg: "Evento eliminado correctamente" });
  } catch (e) {
    console.error("❌ Error eliminando evento:", e);
    res.status(500).json({ ok: false, msg: "Error eliminando evento" });
  }
});

// ============================================================
// REPORTE PDF
// ============================================================
router.get("/pdf", async (req, res) => {
  try {
    const sedeId = Number(req.query.sedeId) || 1;
    const desde = req.query.desde || dayjs().startOf("month").format("YYYY-MM-DD");
    const hasta = req.query.hasta || dayjs().endOf("month").format("YYYY-MM-DD");

    const [[sede]] = await pool.query(`SELECT Nombre FROM sedes WHERE idSedes=?`, [sedeId]);
    const sedeNombre = sede?.Nombre || `Sede ${sedeId}`;

    const [rows] = await pool.query(
      `SELECT titulo, descripcion, tipo, fecha_inicio, fecha_fin, color
         FROM calendario
        WHERE sede_id = ?
          AND fecha_inicio BETWEEN ? AND ?
        ORDER BY fecha_inicio ASC`,
      [sedeId, desde, hasta]
    );

    // PDF
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `inline; filename="calendario_${sedeId}_${desde}_a_${hasta}.pdf"`);

    const doc = new PDFDocument({ margin: 40 });
    doc.pipe(res);

    try { doc.image(LOGO_PATH, 260, 25, { width: 100 }); } catch {}
    doc.moveDown(4);
    doc.fontSize(18).fillColor("#c62828").text("Marroquín’s Team Kenpo Karate", { align: "center" });
    doc.fontSize(14).fillColor("black").text("Reporte de Calendario de Actividades", { align: "center" });
    doc.fontSize(12).text(`Sede: ${sedeNombre} — ${dayjs(desde).format("DD/MM/YYYY")} a ${dayjs(hasta).format("DD/MM/YYYY")}`, { align: "center" });
    doc.moveDown(1);
    doc.moveTo(40, doc.y).lineTo(560, doc.y).strokeColor("#c62828").stroke();
    doc.moveDown(0.8);

    if (!rows.length) {
      doc.fontSize(12).fillColor("#666").text("No hay eventos en este rango.");
    } else {
      rows.forEach((r, i) => {
        doc.moveDown(0.5);
        doc.fontSize(12).fillColor("#c62828").text(`${i + 1}. ${r.titulo}`);
        doc.fontSize(10).fillColor("#000")
          .text(`Tipo: ${r.tipo}`)
          .text(`Inicio: ${dayjs(r.fecha_inicio).format("DD/MM/YYYY HH:mm")} | Fin: ${dayjs(r.fecha_fin).format("DD/MM/YYYY HH:mm")}`)
          .text(`Color: ${r.color}`);
        if (r.descripcion) doc.text(`Descripción: ${r.descripcion}`);
      });
    }

    doc.moveDown(1);
    doc.fontSize(10).fillColor("#666").text(`Generado: ${dayjs().format("DD/MM/YYYY HH:mm")}`, { align: "right" });
    doc.end();
  } catch (e) {
    console.error("❌ Error generando PDF:", e);
    res.status(500).send("Error generando PDF");
  }
});

export default router;
