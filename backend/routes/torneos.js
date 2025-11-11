// ===============================================
// routes/torneos.js — Módulo de torneos MTK 2025
// ===============================================
import express from "express";
import { pool } from "../db.js";

const router = express.Router();

// ======================================================
// Helper para consultas (promesas)
// ======================================================
const q1 = (sql, params = []) =>
  new Promise(async (resolve, reject) => {
    try {
      const [rows] = await pool.query(sql, params);
      resolve(rows);
    } catch (err) {
      reject(err);
    }
  });

// ======================================================
// Funciones auxiliares
// ======================================================
function convertirPesoAuto(valor) {
  if (valor === null || valor === undefined || valor === "") return 0;
  const match = String(valor).toLowerCase().match(/^(\d+(?:\.\d+)?)\s*(kg|lb|lbs)?$/);
  if (!match) return 0;
  const num = parseFloat(match[1]);
  const unidad = match[2] || "kg";
  return unidad.startsWith("l") ? parseFloat((num * 0.453592).toFixed(2)) : num;
}

// Normalizar fecha (acepta 1/3/2026 → 2026-03-01)
function normalizarFecha(f) {
  if (!f) return null;
  const parts = String(f).split(/[\/\-]/);
  if (parts.length === 3) {
    const [a, b, c] = parts;
    if (a.length === 4) return `${a}-${b.padStart(2, "0")}-${c.padStart(2, "0")}`; // YYYY-MM-DD
    return `${c}-${b.padStart(2, "0")}-${a.padStart(2, "0")}`; // DD/MM/YYYY → YYYY-MM-DD
  }
  return f;
}

async function detectarSpartans(persona_id) {
  const rows = await q1(
    "SELECT idMiembro FROM spartans_miembros WHERE persona_id=? AND estado='Activo' LIMIT 1",
    [persona_id]
  );
  return rows.length > 0;
}

function calcularMonto(numCat, torneo) {
  const precio = Number(torneo?.precio_categoria || 0);
  const promoN = Number(torneo?.promo_categorias || 0);
  const promoP = Number(torneo?.promo_precio || 0);
  if (Number(torneo?.tiene_promocion || 0) === 1 && promoN && promoP && numCat >= promoN) {
    const promos = Math.floor(numCat / promoN);
    const resto  = numCat % promoN;
    return promos * promoP + resto * precio;
    }
  return numCat * precio;
}

// ======================================================
// 🎯 ENDPOINT QUE FALTABA: candidatos (alumnos)
// ======================================================
// Devuelve la lista de personas para llenar el combo del modal.
// Si más adelante quieres filtrar solo alumnos, aquí es el lugar.
router.get("/candidatos", async (req, res) => {
  try {
    const rows = await q1(`
      SELECT p.idPersonas,
             p.Primer_nombre,
             p.Primer_apellido,
             s.Nombre AS sede_nombre
      FROM personas p
      LEFT JOIN sedes s ON s.idSedes = p.Sedes_idSedes
      ORDER BY p.Primer_nombre, p.Primer_apellido
    `);
    res.json({ ok: true, data: rows });
  } catch (err) {
    console.error("GET /torneos/candidatos", err);
    res.json({ ok: false, msg: "Error obteniendo candidatos" });
  }
});

// ======================================================
// 🎯 CRUD de Torneos
// ======================================================

// Listar torneos
router.get("/", async (req, res) => {
  try {
    const rows = await q1(`
      SELECT idTorneos, Nombre, Lugar, Fecha_inicio, Fecha_fin, liga, costo,
             precio_categoria, tiene_promocion, promo_categorias, promo_precio
      FROM torneos
      ORDER BY Fecha_inicio DESC
    `);
    res.json({ ok: true, data: rows });
  } catch (err) {
    console.error(err);
    res.json({ ok: false, msg: "Error obteniendo torneos" });
  }
});

// Crear torneo
router.post("/", async (req, res) => {
  try {
    const {
      nombre,
      lugar,
      fecha_inicio,
      fecha_fin,
      liga,
      costo,
      precio_categoria,
      tiene_promocion,
      promo_categorias,
      promo_precio,
      Asociacion_torneo_idAsociacion_torneo = 1,
    } = req.body;

    const fechaInicioSQL = normalizarFecha(fecha_inicio);
    const fechaFinSQL    = normalizarFecha(fecha_fin);

    await q1(
      `INSERT INTO torneos
        (Nombre, Lugar, Fecha_inicio, Fecha_fin, liga, costo, precio_categoria,
         tiene_promocion, promo_categorias, promo_precio, Asociacion_torneo_idAsociacion_torneo)
       VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
      [
        nombre,
        lugar,
        fechaInicioSQL,
        fechaFinSQL,
        liga,
        costo || 0,
        precio_categoria || 0,
        tiene_promocion ? 1 : 0,
        promo_categorias || null,
        promo_precio || null,
        Asociacion_torneo_idAsociacion_torneo,
      ]
    );

    res.json({ ok: true, msg: "Torneo creado correctamente" });
  } catch (err) {
    console.error("POST /torneos", err);
    res.json({ ok: false, msg: "Error al crear torneo" });
  }
});

// Editar torneo
router.put("/:id", async (req, res) => {
  try {
    const id = req.params.id;
    const {
      nombre,
      lugar,
      fecha_inicio,
      fecha_fin,
      liga,
      costo,
      precio_categoria,
      tiene_promocion,
      promo_categorias,
      promo_precio,
    } = req.body;

    const fechaInicioSQL = normalizarFecha(fecha_inicio);
    const fechaFinSQL    = normalizarFecha(fecha_fin);

    await q1(
      `UPDATE torneos SET 
        Nombre=?, Lugar=?, Fecha_inicio=?, Fecha_fin=?, liga=?, costo=?,
        precio_categoria=?, tiene_promocion=?, promo_categorias=?, promo_precio=?
       WHERE idTorneos=?`,
      [
        nombre,
        lugar,
        fechaInicioSQL,
        fechaFinSQL,
        liga,
        costo || 0,
        precio_categoria || 0,
        tiene_promocion ? 1 : 0,
        promo_categorias || null,
        promo_precio || null,
        id,
      ]
    );

    res.json({ ok: true, msg: "Torneo actualizado correctamente" });
  } catch (err) {
    console.error("PUT /torneos", err);
    res.json({ ok: false, msg: "Error al actualizar torneo" });
  }
});

// Eliminar torneo
router.delete("/:id", async (req, res) => {
  try {
    await q1("DELETE FROM torneos WHERE idTorneos=?", [req.params.id]);
    res.json({ ok: true, msg: "Torneo eliminado correctamente" });
  } catch (err) {
    console.error("DELETE /torneos", err);
    res.json({ ok: false, msg: "Error al eliminar torneo" });
  }
});

// ======================================================
// 👥 Participantes
// ======================================================

// Listar participantes
router.get("/:id/participantes", async (req, res) => {
  try {
    const rows = await q1(
      `SELECT tp.*, p.Primer_nombre, p.Primer_apellido, s.Nombre AS sede_nombre
       FROM torneos_participantes tp
       JOIN personas p ON p.idPersonas = tp.persona_id
       LEFT JOIN sedes s ON s.idSedes = p.Sedes_idSedes
       WHERE tp.torneo_id=?
       ORDER BY p.Primer_nombre, p.Primer_apellido`,
      [req.params.id]
    );
    res.json({ ok: true, data: rows });
  } catch (err) {
    console.error("GET /torneos/:id/participantes", err);
    res.json({ ok: false, msg: "Error obteniendo participantes" });
  }
});

// Agregar participante
router.post("/:id/participantes", async (req, res) => {
  try {
    const torneo_id = req.params.id;
    let {
      persona_id,
      categorias_texto,
      pago_categorias,
      peso,                 // puede venir "70", "154 lb", etc.
      peso_kg,              // si ya viene calculado, lo respetamos
      es_patrocinado,
      estado_pago,
      lugar_obtenido,
      competicion,
      observaciones,
    } = req.body;

    const [torneo] = await q1("SELECT * FROM torneos WHERE idTorneos=?", [torneo_id]);
    if (!torneo) return res.json({ ok: false, msg: "Torneo no encontrado" });

    const pesoFinal = Number.isFinite(Number(peso_kg)) ? Number(peso_kg) : convertirPesoAuto(peso);
    const numCat    = Number(pago_categorias || 0);
    let monto_pagado = 0;

    const esSpartans = await detectarSpartans(persona_id);
    if (esSpartans) es_patrocinado = 1;

    if (Number(es_patrocinado || 0) === 1) {
      monto_pagado = 0;
      estado_pago  = "Pagado";
    } else {
      monto_pagado = calcularMonto(numCat, torneo);
      if (!estado_pago) estado_pago = "Pendiente";
    }

    await q1(
      `INSERT INTO torneos_participantes
       (torneo_id, persona_id, peso_kg, es_patrocinado, pago_categorias, monto_pagado, 
        lugar_obtenido, competicion, estado_pago, categorias_texto, observaciones)
       VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
      [
        torneo_id,
        persona_id,
        pesoFinal,
        es_patrocinado ? 1 : 0,
        numCat,
        monto_pagado,
        lugar_obtenido || null,
        competicion || torneo.liga,
        estado_pago,
        categorias_texto || null,
        observaciones || null,
      ]
    );

    res.json({ ok: true, msg: "Participante registrado correctamente" });
  } catch (err) {
    console.error("POST /torneos/:id/participantes", err);
    res.json({ ok: false, msg: "Error al registrar participante" });
  }
});

// Actualizar participante
router.put("/participantes/:id", async (req, res) => {
  try {
    const id = req.params.id;
    const {
      estado_pago,
      monto_pagado,
      lugar_obtenido,
      observaciones,
      competicion,
      peso_kg,
      categorias_texto
    } = req.body;

    await q1(
      `UPDATE torneos_participantes 
       SET estado_pago=?, monto_pagado=?, lugar_obtenido=?, observaciones=?, competicion=?,
           peso_kg = COALESCE(?, peso_kg), categorias_texto = COALESCE(?, categorias_texto)
       WHERE idParticipante=?`,
      [
        estado_pago || null,
        Number(monto_pagado || 0),
        lugar_obtenido || null,
        observaciones || null,
        competicion || "LIGA",
        (peso_kg === undefined ? null : Number(peso_kg)),
        (categorias_texto === undefined ? null : String(categorias_texto)),
        id,
      ]
    );

    res.json({ ok: true, msg: "Participante actualizado correctamente" });
  } catch (err) {
    console.error("PUT /torneos/participantes/:id", err);
    res.json({ ok: false, msg: "Error al actualizar participante" });
  }
});

// Eliminar participante
router.delete("/participantes/:id", async (req, res) => {
  try {
    await q1("DELETE FROM torneos_participantes WHERE idParticipante=?", [req.params.id]);
    res.json({ ok: true, msg: "Participante eliminado correctamente" });
  } catch (err) {
    console.error("DELETE participante", err);
    res.json({ ok: false, msg: "Error al eliminar participante" });
  }
});

// ======================================================
// 📊 Reportes / Dashboard
// ======================================================

// Resumen general
router.get("/reportes/general", async (req, res) => {
  try {
    const rows = await q1(`
      SELECT t.idTorneos, t.Nombre,
             COUNT(tp.idParticipante) AS total_participantes,
             SUM(CASE WHEN tp.es_patrocinado=1 THEN 1 ELSE 0 END) AS total_patrocinados,
             COALESCE(SUM(tp.monto_pagado),0) AS total_recaudado
      FROM torneos t
      LEFT JOIN torneos_participantes tp ON t.idTorneos = tp.torneo_id
      GROUP BY t.idTorneos
      ORDER BY t.Fecha_inicio DESC
    `);
    res.json({ ok: true, data: rows });
  } catch (err) {
    console.error("GET /reportes/general", err);
    res.json({ ok: false, msg: "Error generando reporte general" });
  }
});

// Reporte de pagos
router.get("/reportes/pagos", async (req, res) => {
  try {
    const rows = await q1(`
      SELECT estado_pago, COALESCE(SUM(monto_pagado),0) AS total_q
      FROM torneos_participantes
      GROUP BY estado_pago
    `);
    res.json({ ok: true, data: rows });
  } catch (err) {
    console.error("GET /reportes/pagos", err);
    res.json({ ok: false, msg: "Error generando reporte de pagos" });
  }
});

// Reporte Spartans
router.get("/reportes/spartans", async (req, res) => {
  try {
    const rows = await q1(`
      SELECT p.Primer_nombre, p.Primer_apellido, s.Nombre AS sede,
             t.Nombre AS torneo, tp.estado_pago, tp.lugar_obtenido
      FROM torneos_participantes tp
      JOIN personas p ON p.idPersonas = tp.persona_id
      LEFT JOIN sedes s ON s.idSedes = p.Sedes_idSedes
      JOIN torneos t ON t.idTorneos = tp.torneo_id
      WHERE tp.es_patrocinado = 1
      ORDER BY t.Fecha_inicio DESC
    `);
    res.json({ ok: true, data: rows });
  } catch (err) {
    console.error("GET /reportes/spartans", err);
    res.json({ ok: false, msg: "Error obteniendo reporte Spartans" });
  }
});

export default router;
