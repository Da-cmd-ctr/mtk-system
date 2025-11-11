import express from "express";
import * as db from "../db.js"; // ✅ compatible con cualquier tipo de export

const router = express.Router();

// ✅ Listar todas las sedes
router.get("/", async (req, res) => {
  try {
    // Si tu conexión usa pool.query
    const [rows] = await db.default?.query
      ? await db.default.query("SELECT idSedes, Nombre FROM sedes")
      : await db.query("SELECT idSedes, Nombre FROM sedes");

    res.json(rows);
  } catch (err) {
    console.error("Error al obtener sedes:", err);
    res.status(500).json({ ok: false, msg: "Error al obtener sedes" });
  }
});

export default router;
