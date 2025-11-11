import { Router } from "express";
import { pool } from "../db.js";
import { requireAuth } from "../middleware/auth.js";
import PDFDocument from "pdfkit";

const router = Router();

/* ====================================
   CONFIG / HELPERS
==================================== */
const ROLES_OK = new Set(["Administrador", "Secretaria"]);
const ALLOWED_ESTADOS_MIEMBRO = new Set(["Activo", "Inactivo"]);
const ALLOWED_ROL_EQUIPO = new Set(["Competidor", "Coach", "Asistente"]);
const ALLOWED_ASIS = new Set(["Presente", "Tarde", "Ausente"]);

function can(req) { return ROLES_OK.has(req?.user?.rol); }
function needRole(req, res) {
  if (!can(req)) { res.status(403).json({ ok: false, msg: "No autorizado" }); return false; }
  return true;
}
function esc(v) { if (v === undefined || v === null) return null; return String(v).trim(); }
function num(v) { const n = Number(v); return Number.isFinite(n) ? n : null; }

async function q(sql, params = []) { const [rows] = await pool.query(sql, params); return rows; }
async function q1(sql, params = []) { const [rows] = await pool.query(sql, params); return rows?.[0] || null; }
async function tx(cb) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const r = await cb(conn);
    await conn.commit();
    return r;
  } catch (e) {
    try { await conn.rollback(); } catch {}
    throw e;
  } finally { conn.release(); }
}

function headerPDF(doc, color = "#dc3545", title = "Spartans MTK") {
  doc.fontSize(18).fillColor(color).text(title, 40, 36);
  doc.fontSize(11).fillColor("black").text(`Generado: ${new Date().toLocaleString()}`, 40, 60);
  doc.moveDown();
}

/* ====================================
   HEALTH
==================================== */
router.get("/health", (req, res) => res.json({ ok: true }));

/* ====================================
   CATEGORÍAS (CATÁLOGO)
==================================== */
// Listar categorías
router.get("/categorias", requireAuth, async (req, res) => {
  try {
    const rows = await q(`
      SELECT idCategoria_torneos, Descripcion, Codigo_categoria
      FROM categoria_torneos
      ORDER BY idCategoria_torneos`);
    res.json({ ok: true, data: rows });
  } catch {
    res.status(500).json({ ok: false, msg: "Error obteniendo categorías" });
  }
});

// Crear categoría (Descripcion y Codigo_categoria son NOT NULL en tu BD)
router.post("/categorias", requireAuth, async (req, res) => {
  if (!needRole(req, res)) return;
  try {
    let { Descripcion, Codigo_categoria } = req.body || {};
    Descripcion = esc(Descripcion);
    Codigo_categoria = esc(Codigo_categoria);
    if (!Descripcion || !Codigo_categoria) {
      return res.status(400).json({ ok: false, msg: "Faltan datos (Descripcion, Codigo_categoria)" });
    }
    await q("INSERT INTO categoria_torneos (Descripcion, Codigo_categoria) VALUES (?,?)", [Descripcion, Codigo_categoria]);
    res.json({ ok: true, msg: "Categoría creada" });
  } catch {
    res.status(500).json({ ok: false, msg: "Error creando categoría" });
  }
});

/* ====================================
   MIEMBROS
==================================== */
// Listar miembros (con sede por nombre desde `sedes`)
router.get("/miembros", requireAuth, async (req, res) => {
  try {
    const rows = await q(`
      SELECT m.idMiembro, p.idPersonas, p.Primer_nombre, p.Primer_apellido,
             p.Sedes_idSedes, s.Nombre AS sede_nombre,
             m.rol_equipo, m.estado, m.fecha_ingreso, m.observaciones
      FROM spartans_miembros m
      JOIN personas p ON p.idPersonas=m.persona_id
      LEFT JOIN sedes s ON s.idSedes=p.Sedes_idSedes
      ORDER BY p.Primer_nombre, p.Primer_apellido`);
    res.json({ ok: true, data: rows });
  } catch {
    res.status(500).json({ ok: false, msg: "Error obteniendo miembros" });
  }
});

// Crear miembro (equipo_id = 1 por defecto)
router.post("/miembros", requireAuth, async (req, res) => {
  if (!needRole(req, res)) return;
  try {
    const { persona_id, rol_equipo, estado, observaciones } = req.body || {};
    if (!persona_id) return res.status(400).json({ ok: false, msg: "Falta persona_id" });

    const rol = ALLOWED_ROL_EQUIPO.has(rol_equipo) ? rol_equipo : "Competidor";
    const est = ALLOWED_ESTADOS_MIEMBRO.has(estado) ? estado : "Activo";

    await q(
      `INSERT INTO spartans_miembros (persona_id, equipo_id, rol_equipo, estado, fecha_ingreso, observaciones)
       VALUES (?,?,?,?,CURDATE(),?)`,
      [num(persona_id), 1, rol, est, esc(observaciones)]
    );
    res.json({ ok: true, msg: "Miembro agregado" });
  } catch (e) {
    // Puede chocar con UNIQUE(persona_id) -> ya existe como miembro
    res.status(500).json({ ok: false, msg: "Error agregando miembro" });
  }
});

// Candidatos (alumnos) para agregar como miembros
router.get("/candidatos", requireAuth, async (req, res) => {
  try {
    const rows = await q(`
      SELECT DISTINCT p.idPersonas, p.Primer_nombre, p.Primer_apellido
      FROM personas p
      JOIN personas_roles pr ON pr.Personas_idPersonas = p.idPersonas
      JOIN roles r ON r.idRoles = pr.Roles_idRoles
      WHERE r.Tipo_usuario='Alumno'
      ORDER BY p.Primer_nombre, p.Primer_apellido`);
    res.json({ ok: true, data: rows });
  } catch {
    res.status(500).json({ ok: false, msg: "Error obteniendo candidatos" });
  }
});

/* ====================================
   ENTRENAMIENTOS
==================================== */
// Listar entrenos (tu tabla quedó: idEntreno, fecha (datetime), descripcion)
router.get("/entrenos", requireAuth, async (req, res) => {
  try {
    const rows = await q(`
      SELECT idEntreno, fecha, descripcion
      FROM spartans_entrenos
      ORDER BY fecha DESC`);
    res.json({ ok: true, data: rows });
  } catch {
    res.status(500).json({ ok: false, msg: "Error obteniendo entrenamientos" });
  }
});

// Crear entreno (solo fecha + descripcion)
router.post("/entrenos", requireAuth, async (req, res) => {
  if (!needRole(req, res)) return;
  try {
    const { fecha, descripcion } = req.body || {};
    if (!fecha) return res.status(400).json({ ok: false, msg: "Falta fecha" });
    await q(
      "INSERT INTO spartans_entrenos (fecha, descripcion) VALUES (?,?)",
      [fecha, esc(descripcion)]
    );
    res.json({ ok: true, msg: "Entrenamiento creado" });
  } catch {
    res.status(500).json({ ok: false, msg: "Error creando entrenamiento" });
  }
});

// Eliminar entreno
router.delete("/entrenos/:id", requireAuth, async (req, res) => {
  if (!needRole(req, res)) return;
  try {
    const id = num(req.params.id);
    await q("DELETE FROM spartans_entrenos WHERE idEntreno=?", [id]);
    res.json({ ok: true, msg: "Entrenamiento eliminado" });
  } catch {
    res.status(500).json({ ok: false, msg: "Error eliminando entrenamiento" });
  }
});

/* ====================================
   ASISTENCIA
==================================== */
// Cargar miembros activos y asistencia del entreno
router.get("/asistencia/:entrenoId", requireAuth, async (req, res) => {
  try {
    const entrenoId = num(req.params.entrenoId);
    const miembros = await q(`
      SELECT m.idMiembro, CONCAT(p.Primer_nombre,' ',p.Primer_apellido) AS nombre
      FROM spartans_miembros m
      JOIN personas p ON p.idPersonas=m.persona_id
      WHERE m.estado='Activo'
      ORDER BY p.Primer_nombre, p.Primer_apellido`);
    const asistencia = await q(`
      SELECT miembro_id, estado, observaciones
      FROM spartans_asistencia
      WHERE entreno_id=?`, [entrenoId]);
    res.json({ ok: true, data: { miembros, asistencia } });
  } catch {
    res.status(500).json({ ok: false, msg: "Error obteniendo asistencia" });
  }
});

// Guardar asistencia (borra y re-inserta la lista para el entreno)
router.post("/asistencia/:entrenoId", requireAuth, async (req, res) => {
  if (!needRole(req, res)) return;
  try {
    const entrenoId = num(req.params.entrenoId);
    const { lista = [] } = req.body || {};

    await tx(async (conn) => {
      await conn.query("DELETE FROM spartans_asistencia WHERE entreno_id=?", [entrenoId]);
      if (Array.isArray(lista) && lista.length) {
        const values = lista.map(r => [
          entrenoId,
          num(r.miembro_id),
          ALLOWED_ASIS.has(r.estado) ? r.estado : "Ausente",
          esc(r.observacion)
        ]);
        await conn.query(
          "INSERT INTO spartans_asistencia (entreno_id, miembro_id, estado, observaciones) VALUES ?",
          [values]
        );
      }
    });

    res.json({ ok: true, msg: "Asistencia guardada" });
  } catch {
    res.status(500).json({ ok: false, msg: "Error guardando asistencia" });
  }
});

/* ====================================
   CATEGORÍAS POR MIEMBRO
==================================== */
// Listar categorías asignadas a un miembro
router.get("/miembros/:miembroId/categorias", requireAuth, async (req, res) => {
  try {
    const miembroId = num(req.params.miembroId);
    const rows = await q(`
      SELECT c.idCategoria_torneos, c.Descripcion, c.Codigo_categoria
      FROM spartans_miembros_categorias mc
      JOIN categoria_torneos c ON c.idCategoria_torneos = mc.categoria_id
      WHERE mc.miembro_id=?`, [miembroId]);
    res.json({ ok: true, data: rows });
  } catch {
    res.status(500).json({ ok: false, msg: "Error obteniendo categorías del miembro" });
  }
});

// Reemplazar categorías de un miembro (delete + bulk insert)
router.post("/miembros/:miembroId/categorias", requireAuth, async (req, res) => {
  if (!needRole(req, res)) return;
  try {
    const miembroId = num(req.params.miembroId);
    const { categorias = [] } = req.body || {};

    await tx(async (conn) => {
      await conn.query("DELETE FROM spartans_miembros_categorias WHERE miembro_id=?", [miembroId]);
      const ids = (Array.isArray(categorias) ? categorias : []).map(n => num(n)).filter(Boolean);
      if (ids.length) {
        const values = ids.map(cid => [miembroId, cid]);
        await conn.query("INSERT INTO spartans_miembros_categorias (miembro_id, categoria_id) VALUES ?", [values]);
      }
    });

    res.json({ ok: true, msg: "Categorías actualizadas" });
  } catch {
    res.status(500).json({ ok: false, msg: "Error guardando categorías del miembro" });
  }
});

/* ====================================
   REPORTES BÁSICOS PDF (opcionales)
==================================== */
// Miembros
router.get("/reportes/miembros", requireAuth, async (req, res) => {
  if (!needRole(req, res)) return;
  try {
    const rows = await q(`
      SELECT p.Primer_nombre, p.Primer_apellido, m.rol_equipo, m.estado, m.fecha_ingreso, s.Nombre AS sede
      FROM spartans_miembros m
      JOIN personas p ON p.idPersonas=m.persona_id
      LEFT JOIN sedes s ON s.idSedes=p.Sedes_idSedes
      ORDER BY p.Primer_nombre, p.Primer_apellido`);

    const doc = new PDFDocument({ margin: 40 });
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `inline; filename=spartans_miembros.pdf`);
    doc.pipe(res);
    headerPDF(doc, "#dc3545", "Spartans - Miembros");

    if (!rows.length) doc.text("Sin miembros.");
    rows.forEach(r => {
      doc.text(`• ${r.Primer_nombre} ${r.Primer_apellido} — ${r.rol_equipo} (${r.estado}) | Ingreso: ${r.fecha_ingreso} | ${r.sede || "-"}`);
    });
    doc.end();
  } catch {
    res.status(500).end();
  }
});

// Entrenos
router.get("/reportes/entrenos", requireAuth, async (req, res) => {
  if (!needRole(req, res)) return;
  try {
    const rows = await q(`
      SELECT fecha, descripcion
      FROM spartans_entrenos
      ORDER BY fecha DESC`);

    const doc = new PDFDocument({ margin: 40 });
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `inline; filename=spartans_entrenos.pdf`);
    doc.pipe(res);
    headerPDF(doc, "#dc3545", "Spartans - Entrenamientos");

    if (!rows.length) doc.text("Sin entrenamientos.");
    rows.forEach(r => {
      doc.text(`• ${new Date(r.fecha).toLocaleString()} | ${r.descripcion || ""}`);
    });
    doc.end();
  } catch {
    res.status(500).end();
  }
});

// Asistencia (último entreno)
router.get("/reportes/asistencia", requireAuth, async (req, res) => {
  if (!needRole(req, res)) return;
  try {
    const ent = await q("SELECT idEntreno, fecha FROM spartans_entrenos ORDER BY fecha DESC LIMIT 1");
    const doc = new PDFDocument({ margin: 40 });
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `inline; filename=spartans_asistencia.pdf`);
    doc.pipe(res);
    headerPDF(doc, "#dc3545", "Spartans - Asistencia");

    if (!ent.length) {
      doc.text("No hay entrenamientos registrados.");
      doc.end();
      return;
    }

    const e = ent[0];
    const asis = await q(`
      SELECT p.Primer_nombre, p.Primer_apellido, a.estado, a.observaciones
      FROM spartans_asistencia a
      JOIN spartans_miembros m ON m.idMiembro=a.miembro_id
      JOIN personas p ON p.idPersonas=m.persona_id
      WHERE a.entreno_id=?`, [e.idEntreno]);

    doc.text(`Asistencia del ${new Date(e.fecha).toLocaleString()}`);
    doc.moveDown();
    if (!asis.length) doc.text("Sin registros.");
    asis.forEach(a => doc.text(`• ${a.Primer_nombre} ${a.Primer_apellido} — ${a.estado}${a.observaciones ? " | " + a.observaciones : ""}`));
    doc.end();
  } catch {
    res.status(500).end();
  }
});

export default router;
