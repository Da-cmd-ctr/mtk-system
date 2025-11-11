// ===============================================
// routes/medallero.js — Módulo Medallero MTK 2025
// ===============================================
import express from "express";
import { pool } from "../db.js";

const router = express.Router();

// -----------------------------------------------
// Helper de consulta
// -----------------------------------------------
const q1 = (sql, params = []) =>
  new Promise(async (resolve, reject) => {
    try {
      const [rows] = await pool.query(sql, params);
      resolve(rows);
    } catch (e) {
      reject(e);
    }
  });

function asInt(v, def = null) {
  const n = Number(v);
  return Number.isFinite(n) ? n : def;
}

// -----------------------------------------------
// Combos (para frontend)
// -----------------------------------------------
router.get("/torneos", async (req, res) => {
  try {
    const rows = await q1(`
      SELECT idTorneos, Nombre, liga, Fecha_inicio, Fecha_fin
      FROM torneos
      ORDER BY Fecha_inicio DESC, idTorneos DESC
    `);
    res.json({ ok: true, data: rows });
  } catch (e) {
    console.error("GET /medallero/torneos", e);
    res.json({ ok: false, msg: "Error obteniendo torneos" });
  }
});

router.get("/candidatos", async (req, res) => {
  try {
    const rows = await q1(`
      SELECT p.idPersonas, p.Primer_nombre, p.Primer_apellido, s.Nombre AS sede_nombre
      FROM personas p
      LEFT JOIN sedes s ON s.idSedes = p.Sedes_idSedes
      ORDER BY p.Primer_nombre, p.Primer_apellido
    `);
    res.json({ ok: true, data: rows });
  } catch (e) {
    console.error("GET /medallero/candidatos", e);
    res.json({ ok: false, msg: "Error obteniendo candidatos" });
  }
});

// -----------------------------------------------
// CRUD Medallero
// -----------------------------------------------
router.get("/", async (req, res) => {
  try {
    const torneoId = asInt(req.query.torneo_id);
    const where = torneoId ? "WHERE m.Torneos_idTorneos=?" : "";
    const params = torneoId ? [torneoId] : [];

    const rows = await q1(
      `
      SELECT m.idMedallero, m.Lugar, m.Categoria,
             t.idTorneos, t.Nombre AS torneo, t.liga,
             p.idPersonas, p.Primer_nombre, p.Primer_apellido,
             s.Nombre AS sede
      FROM medallero m
      JOIN torneos t   ON t.idTorneos = m.Torneos_idTorneos
      JOIN personas p  ON p.idPersonas = m.Personas_idPersonas
      LEFT JOIN sedes s ON s.idSedes = p.Sedes_idSedes
      ${where}
      ORDER BY t.Fecha_inicio DESC, m.idMedallero DESC
      `,
      params
    );
    res.json({ ok: true, data: rows });
  } catch (e) {
    console.error("GET /medallero", e);
    res.json({ ok: false, msg: "Error listando medallero" });
  }
});

router.post("/", async (req, res) => {
  try {
    const { Torneos_idTorneos, Personas_idPersonas, Lugar, Categoria = null } = req.body;
    if (!Torneos_idTorneos || !Personas_idPersonas || !Lugar) {
      return res.json({ ok: false, msg: "Datos incompletos" });
    }
    if (![1, 2, 3].includes(Number(Lugar))) {
      return res.json({ ok: false, msg: "Lugar inválido (1,2,3)" });
    }

    await q1(
      `INSERT INTO medallero (Torneos_idTorneos, Personas_idPersonas, Lugar, Categoria)
       VALUES (?, ?, ?, ?)`,
      [Torneos_idTorneos, Personas_idPersonas, Number(Lugar), Categoria || null]
    );

    res.json({ ok: true, msg: "Registro de medalla agregado" });
  } catch (e) {
    console.error("POST /medallero", e);
    res.json({ ok: false, msg: "Error al registrar medalla" });
  }
});

router.put("/:id", async (req, res) => {
  try {
    const id = asInt(req.params.id);
    const { Torneos_idTorneos, Personas_idPersonas, Lugar, Categoria = null } = req.body;
    if (!id) return res.json({ ok: false, msg: "ID inválido" });

    await q1(
      `UPDATE medallero
       SET Torneos_idTorneos = COALESCE(?, Torneos_idTorneos),
           Personas_idPersonas = COALESCE(?, Personas_idPersonas),
           Lugar = COALESCE(?, Lugar),
           Categoria = ?
       WHERE idMedallero = ?`,
      [Torneos_idTorneos, Personas_idPersonas, Lugar, Categoria, id]
    );

    res.json({ ok: true, msg: "Registro actualizado" });
  } catch (e) {
    console.error("PUT /medallero/:id", e);
    res.json({ ok: false, msg: "Error al actualizar medalla" });
  }
});

router.delete("/:id", async (req, res) => {
  try {
    const id = asInt(req.params.id);
    if (!id) return res.json({ ok: false, msg: "ID inválido" });
    await q1("DELETE FROM medallero WHERE idMedallero=?", [id]);
    res.json({ ok: true, msg: "Registro eliminado" });
  } catch (e) {
    console.error("DELETE /medallero/:id", e);
    res.json({ ok: false, msg: "Error al eliminar medalla" });
  }
});

// -----------------------------------------------
// Rankings
// -----------------------------------------------
async function rankingBase({ onlySpartans = false, torneoId = null }) {
  const params = [];
  const where = [];
  if (onlySpartans)
    where.push(
      "p.idPersonas IN (SELECT persona_id FROM spartans_miembros WHERE estado='Activo')"
    );
  if (torneoId) {
    where.push("m.Torneos_idTorneos=?");
    params.push(torneoId);
  }
  const clause = where.length ? `WHERE ${where.join(" AND ")}` : "";

  const rows = await q1(
    `
    SELECT 
      COALESCE(s.Nombre,'Sin sede') AS club,
      SUM(CASE WHEN m.Lugar=1 THEN 1 ELSE 0 END) AS Oro,
      SUM(CASE WHEN m.Lugar=2 THEN 1 ELSE 0 END) AS Plata,
      SUM(CASE WHEN m.Lugar=3 THEN 1 ELSE 0 END) AS Bronce,
      COUNT(m.idMedallero) AS Total
    FROM medallero m
    JOIN personas p ON p.idPersonas = m.Personas_idPersonas
    LEFT JOIN sedes s ON s.idSedes = p.Sedes_idSedes
    ${clause}
    GROUP BY club
    ORDER BY Oro DESC, Plata DESC, Bronce DESC
  `,
    params
  );
  return rows;
}

router.get("/ranking/general", async (req, res) => {
  try {
    const torneoId = asInt(req.query.torneo_id);
    const rows = await rankingBase({ onlySpartans: false, torneoId });
    res.json({ ok: true, data: rows });
  } catch (e) {
    console.error("GET /medallero/ranking/general", e);
    res.json({ ok: false, msg: "Error generando ranking general" });
  }
});

router.get("/ranking/spartans", async (req, res) => {
  try {
    const torneoId = asInt(req.query.torneo_id);
    const rows = await rankingBase({ onlySpartans: true, torneoId });
    res.json({ ok: true, data: rows });
  } catch (e) {
    console.error("GET /medallero/ranking/spartans", e);
    res.json({ ok: false, msg: "Error generando ranking Spartans" });
  }
});

router.get("/ranking/personas", async (req, res) => {
  try {
    const torneoId = asInt(req.query.torneo_id);
    const onlySp = String(req.query.spartans || "0") === "1";
    const params = [];
    const where = [];
    if (torneoId) {
      where.push("m.Torneos_idTorneos=?");
      params.push(torneoId);
    }
    if (onlySp) {
      where.push(
        "p.idPersonas IN (SELECT persona_id FROM spartans_miembros WHERE estado='Activo')"
      );
    }
    const clause = where.length ? `WHERE ${where.join(" AND ")}` : "";

    const rows = await q1(
      `
      SELECT p.idPersonas,
             CONCAT(p.Primer_nombre,' ',p.Primer_apellido) AS alumno,
             COALESCE(s.Nombre,'Sin sede') AS sede,
             SUM(CASE WHEN m.Lugar=1 THEN 1 ELSE 0 END) AS Oro,
             SUM(CASE WHEN m.Lugar=2 THEN 1 ELSE 0 END) AS Plata,
             SUM(CASE WHEN m.Lugar=3 THEN 1 ELSE 0 END) AS Bronce,
             COUNT(m.idMedallero) AS Total
      FROM medallero m
      JOIN personas p ON p.idPersonas = m.Personas_idPersonas
      LEFT JOIN sedes s ON s.idSedes = p.Sedes_idSedes
      ${clause}
      GROUP BY p.idPersonas, alumno, sede
      ORDER BY Oro DESC, Plata DESC, Bronce DESC
      `,
      params
    );
    res.json({ ok: true, data: rows });
  } catch (e) {
    console.error("GET /medallero/ranking/personas", e);
    res.json({ ok: false, msg: "Error generando ranking individual" });
  }
});

export default router;
