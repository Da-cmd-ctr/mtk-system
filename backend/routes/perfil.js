// backend/routes/perfil.js
import { Router } from "express";
import { pool } from "../db.js";
import { requireAuth } from "../middleware/auth.js";
import multer from "multer";
import cloudinary from "../config/cloudinary.js";

const router = Router();
const upload = multer({ storage: multer.memoryStorage() });

// ============================================================
// Obtener perfil del usuario actual
// ============================================================
router.get("/", requireAuth, async (req, res) => {
  try {
    const userId = req.user?.idUsuarios;
    if (!userId) return res.status(401).json({ ok: false, msg: "No autenticado" });

    const [[u]] = await pool.query(
      `
      SELECT 
        u.idUsuarios, u.email, u.nickname, COALESCE(u.Activo,1) AS Activo, u.foto_url,
        p.idPersonas, p.Primer_nombre, p.Segundo_nombre, p.Primer_apellido, p.Segundo_apellido,
        p.Telefono, p.Persona_emergencia, p.Contacto_emergencia, p.Edad, p.Fecha_nac, 
        p.Año_inicio, p.Sedes_idSedes, s.Nombre AS SedeNombre, 
        p.Generos_idGeneros, g.Descripcion AS Genero,
        r.Tipo_usuario AS RolNombre
      FROM Usuarios u
      JOIN Personas p ON p.idPersonas = u.Personas_idPersonas
      LEFT JOIN Sedes s ON s.idSedes = p.Sedes_idSedes
      LEFT JOIN Generos g ON g.idGeneros = p.Generos_idGeneros
      LEFT JOIN Personas_Roles pr ON pr.Personas_idPersonas = p.idPersonas
      LEFT JOIN Roles r ON r.idRoles = pr.Roles_idRoles
      WHERE u.idUsuarios=? LIMIT 1
      `,
      [userId]
    );

    if (!u) return res.status(404).json({ ok: false, msg: "Perfil no encontrado" });

    res.json({
      ok: true,
      data: {
        usuario: {
          idUsuarios: u.idUsuarios,
          email: u.email,
          nickname: u.nickname,
          Activo: u.Activo,
          RolNombre: u.RolNombre,
          foto_url: u.foto_url
        },
        persona: {
          idPersonas: u.idPersonas,
          Primer_nombre: u.Primer_nombre,
          Segundo_nombre: u.Segundo_nombre,
          Primer_apellido: u.Primer_apellido,
          Segundo_apellido: u.Segundo_apellido,
          Telefono: u.Telefono,
          Persona_emergencia: u.Persona_emergencia,
          Contacto_emergencia: u.Contacto_emergencia,
          Edad: u.Edad,
          Fecha_nac: u.Fecha_nac,
          Año_inicio: u.Año_inicio,
          Sedes_idSedes: u.Sedes_idSedes,
          SedeNombre: u.SedeNombre,
          Generos_idGeneros: u.Generos_idGeneros,
          Genero: u.Genero
        }
      }
    });
  } catch (e) {
    console.error("Error GET /perfil:", e);
    res.status(500).json({ ok: false, msg: "Error obteniendo perfil" });
  }
});

// ============================================================
// Actualizar datos personales y nickname
// ============================================================
router.put("/", requireAuth, async (req, res) => {
  const conn = await pool.getConnection();
  try {
    const userId = req.user?.idUsuarios;
    if (!userId) {
      conn.release();
      return res.status(401).json({ ok: false, msg: "No autenticado" });
    }

    const { persona, usuario } = req.body || {};
    if (!persona && !usuario) {
      conn.release();
      return res.status(400).json({ ok: false, msg: "Sin datos para actualizar" });
    }

    const [[u]] = await conn.query(`SELECT Personas_idPersonas FROM Usuarios WHERE idUsuarios=?`, [userId]);
    if (!u) {
      conn.release();
      return res.status(404).json({ ok: false, msg: "Usuario no encontrado" });
    }

    await conn.beginTransaction();

    if (persona && Object.keys(persona).length > 0) {
      await conn.query(
        `UPDATE Personas SET
          Telefono = COALESCE(?, Telefono),
          Persona_emergencia = COALESCE(?, Persona_emergencia),
          Contacto_emergencia = COALESCE(?, Contacto_emergencia),
          Edad = COALESCE(?, Edad),
          Fecha_nac = COALESCE(?, Fecha_nac)
        WHERE idPersonas=?`,
        [
          persona.Telefono ?? null,
          persona.Persona_emergencia ?? null,
          persona.Contacto_emergencia ?? null,
          persona.Edad ?? null,
          persona.Fecha_nac ?? null,
          u.Personas_idPersonas
        ]
      );
    }

    if (usuario && usuario.nickname) {
      await conn.query(`UPDATE Usuarios SET nickname=? WHERE idUsuarios=?`, [usuario.nickname, userId]);
    }

    await conn.commit();
    res.json({ ok: true, msg: "Perfil actualizado correctamente" });
  } catch (e) {
    await conn.rollback();
    console.error("Error PUT /perfil:", e);
    res.status(500).json({ ok: false, msg: "Error actualizando perfil" });
  } finally {
    conn.release();
  }
});

// ============================================================
// Cambiar contraseña
// ============================================================
router.put("/password", requireAuth, async (req, res) => {
  try {
    const userId = req.user?.idUsuarios;
    const { pasword } = req.body || {};
    if (!userId || !pasword) {
      return res.status(400).json({ ok: false, msg: "Datos inválidos" });
    }

    await pool.query(`UPDATE Usuarios SET pasword=? WHERE idUsuarios=?`, [pasword, userId]);
    res.json({ ok: true, msg: "Contraseña actualizada correctamente" });
  } catch (e) {
    console.error("Error PUT /perfil/password:", e);
    res.status(500).json({ ok: false, msg: "Error actualizando contraseña" });
  }
});

// ============================================================
// Subir o cambiar foto de perfil (Cloudinary)
// ============================================================
router.post("/foto", requireAuth, upload.single("foto"), async (req, res) => {
  try {
    const userId = req.user?.idUsuarios;
    if (!req.file) return res.status(400).json({ ok: false, msg: "No se subió ninguna imagen" });

    const result = await new Promise((resolve, reject) => {
      const stream = cloudinary.uploader.upload_stream(
        {
          folder: "mtk_perfiles",
          public_id: `perfil_${userId}`,
          overwrite: true,
          transformation: [{ width: 400, height: 400, crop: "fill" }]
        },
        (error, result) => {
          if (error) reject(error);
          else resolve(result);
        }
      );
      stream.end(req.file.buffer);
    });

    await pool.query(`UPDATE Usuarios SET foto_url=? WHERE idUsuarios=?`, [result.secure_url, userId]);
    res.json({ ok: true, msg: "Foto actualizada correctamente", url: result.secure_url });
  } catch (e) {
    console.error("Error POST /perfil/foto:", e);
    res.status(500).json({ ok: false, msg: "Error subiendo foto" });
  }
});

export default router;
