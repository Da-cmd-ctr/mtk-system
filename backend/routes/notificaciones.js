// backend/routes/notificaciones.js
import { Router } from "express";
import { pool } from "../db.js";
import { requireAuth } from "../middleware/auth.js";

const router = Router();

// ============================================================
// ENVIAR NOTIFICACIÓN (solo Admin y Secretaria)
// ============================================================
router.post("/enviar", requireAuth, async (req, res) => {
  const rol = req.user?.rol;
  const idUsuario = req.user?.idUsuarios;

  if (!["Administrador", "Secretaria"].includes(rol))
    return res.status(403).json({ ok: false, msg: "No autorizado para enviar notificaciones." });

  const { titulo, mensaje, tipo_destino, sede_id, usuario_id } = req.body || {};
  if (!titulo || !mensaje || !tipo_destino)
    return res.status(400).json({ ok: false, msg: "Faltan datos obligatorios." });

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    // Crear la notificación
    const [insertN] = await conn.query(
      `INSERT INTO notificaciones (titulo, mensaje, tipo_destino, sede_id, enviado_por)
       VALUES (?,?,?,?,?)`,
      [titulo, mensaje, tipo_destino, sede_id || null, idUsuario]
    );
    const idNotificacion = insertN.insertId;

    // Definir destinatarios
    let destinatarios = [];
    switch (tipo_destino) {
      case "todos_usuarios":
        [destinatarios] = await conn.query(`SELECT idUsuarios FROM Usuarios WHERE Activo=1`);
        break;
      case "todos_admins":
        [destinatarios] = await conn.query(`
          SELECT u.idUsuarios FROM Usuarios u
          JOIN Personas_Roles pr ON pr.Personas_idPersonas=u.Personas_idPersonas
          JOIN Roles r ON r.idRoles=pr.Roles_idRoles
          WHERE r.Tipo_usuario='Administrador' AND u.Activo=1`);
        break;
      case "todas_secretarias":
        [destinatarios] = await conn.query(`
          SELECT u.idUsuarios FROM Usuarios u
          JOIN Personas_Roles pr ON pr.Personas_idPersonas=u.Personas_idPersonas
          JOIN Roles r ON r.idRoles=pr.Roles_idRoles
          WHERE r.Tipo_usuario='Secretaria' AND u.Activo=1`);
        break;
      case "todos_senseis":
        [destinatarios] = await conn.query(`
          SELECT u.idUsuarios FROM Usuarios u
          JOIN Personas_Roles pr ON pr.Personas_idPersonas=u.Personas_idPersonas
          JOIN Roles r ON r.idRoles=pr.Roles_idRoles
          WHERE r.Tipo_usuario LIKE 'Sensei%' AND u.Activo=1`);
        break;
      case "senseis_sede":
        if (!sede_id) throw new Error("Debe indicar la sede para este tipo de destino.");
        [destinatarios] = await conn.query(`
          SELECT u.idUsuarios FROM Usuarios u
          JOIN Personas p ON p.idPersonas=u.Personas_idPersonas
          JOIN Personas_Roles pr ON pr.Personas_idPersonas=p.idPersonas
          JOIN Roles r ON r.idRoles=pr.Roles_idRoles
          WHERE r.Tipo_usuario LIKE 'Sensei%' AND p.Sedes_idSedes=? AND u.Activo=1`,
          [sede_id]);
        break;
      case "usuario_especifico":
        if (!usuario_id) throw new Error("Debe indicar el usuario destino.");
        destinatarios = [{ idUsuarios: usuario_id }];
        break;
      default:
        throw new Error("Tipo de destino no reconocido.");
    }

    // Insertar destinatarios
    if (destinatarios.length > 0) {
      const values = destinatarios.map(d => [idNotificacion, d.idUsuarios]);
      await conn.query(
        `INSERT INTO notificaciones_destinatarios (idNotificacion, idUsuarioDestino) VALUES ?`,
        [values]
      );
    }

    await conn.commit();
    res.json({ ok: true, msg: "Notificación enviada correctamente", idNotificacion });
  } catch (e) {
    await conn.rollback();
    console.error("Error POST /notificaciones/enviar:", e);
    res.status(500).json({ ok: false, msg: "Error enviando notificación" });
  } finally {
    conn.release();
  }
});

// ============================================================
// RECIBIDAS POR USUARIO
// ============================================================
router.get("/recibidas", requireAuth, async (req, res) => {
  try {
    const idUsuario = req.user?.idUsuarios;
    const [rows] = await pool.query(
      `SELECT n.idNotificacion, n.titulo, n.mensaje, n.fecha_envio,
              u.nickname AS enviadoPorNombre, nd.leido, nd.fecha_lectura
       FROM notificaciones_destinatarios nd
       JOIN notificaciones n ON n.idNotificacion=nd.idNotificacion
       JOIN Usuarios u ON u.idUsuarios=n.enviado_por
       WHERE nd.idUsuarioDestino=?
       ORDER BY n.fecha_envio DESC`,
      [idUsuario]
    );
    res.json({ ok: true, data: rows });
  } catch (e) {
    console.error("Error GET /notificaciones/recibidas:", e);
    res.status(500).json({ ok: false, msg: "Error obteniendo notificaciones" });
  }
});

// ============================================================
// CONTADOR DE NO LEÍDAS
// ============================================================
router.get("/recibidas/noleidas", requireAuth, async (req, res) => {
  try {
    const idUsuario = req.user?.idUsuarios;
    const [[{ total }]] = await pool.query(
      `SELECT COUNT(*) AS total 
       FROM notificaciones_destinatarios 
       WHERE idUsuarioDestino=? AND leido=0`,
      [idUsuario]
    );
    res.json({ ok: true, total });
  } catch (e) {
    console.error("Error GET /notificaciones/recibidas/noleidas:", e);
    res.status(500).json({ ok: false, msg: "Error obteniendo contador" });
  }
});

// ============================================================
// ENVIADAS POR ADMIN / SECRETARIA
// ============================================================
router.get("/enviadas", requireAuth, async (req, res) => {
  const rol = req.user?.rol;
  if (!["Administrador", "Secretaria"].includes(rol))
    return res.status(403).json({ ok: false, msg: "No autorizado." });

  try {
    const idUsuario = req.user?.idUsuarios;
    const [rows] = await pool.query(
      `SELECT idNotificacion, titulo, mensaje, tipo_destino, sede_id, fecha_envio
       FROM notificaciones
       WHERE enviado_por=?
       ORDER BY fecha_envio DESC`,
      [idUsuario]
    );
    res.json({ ok: true, data: rows });
  } catch (e) {
    console.error("Error GET /notificaciones/enviadas:", e);
    res.status(500).json({ ok: false, msg: "Error obteniendo notificaciones enviadas" });
  }
});

// ============================================================
// DETALLE POR ID
// ============================================================
router.get("/:id", requireAuth, async (req, res) => {
  try {
    const idNotif = Number(req.params.id);
    const [[n]] = await pool.query(`
      SELECT n.*, u.nickname AS enviadoPorNombre
      FROM notificaciones n
      JOIN Usuarios u ON u.idUsuarios = n.enviado_por
      WHERE n.idNotificacion = ?`, [idNotif]);
    if (!n) return res.status(404).json({ ok: false, msg: "Notificación no encontrada" });
    res.json({ ok: true, data: n });
  } catch (e) {
    console.error("Error GET /notificaciones/:id", e);
    res.status(500).json({ ok: false, msg: "Error obteniendo detalle" });
  }
});

// ============================================================
// MARCAR COMO LEÍDA
// ============================================================
router.put("/:id/leer", requireAuth, async (req, res) => {
  try {
    const idUsuario = req.user?.idUsuarios;
    const idNotif = Number(req.params.id);
    await pool.query(
      `UPDATE notificaciones_destinatarios
       SET leido=1, fecha_lectura=NOW()
       WHERE idNotificacion=? AND idUsuarioDestino=?`,
      [idNotif, idUsuario]
    );
    res.json({ ok: true, msg: "Notificación marcada como leída" });
  } catch (e) {
    console.error("Error PUT /notificaciones/:id/leer:", e);
    res.status(500).json({ ok: false, msg: "Error marcando notificación" });
  }
});

// ============================================================
// ELIMINAR NOTIFICACIÓN
// ============================================================
router.delete("/:id/eliminar", requireAuth, async (req, res) => {
  try {
    const idNotif = Number(req.params.id);
    const idUsuario = req.user?.idUsuarios;

    const [[n]] = await pool.query(
      "SELECT enviado_por FROM notificaciones WHERE idNotificacion=?",
      [idNotif]
    );
    if (!n) return res.status(404).json({ ok: false, msg: "Notificación no encontrada" });
    if (n.enviado_por !== idUsuario)
      return res.status(403).json({ ok: false, msg: "Solo el remitente puede eliminar esta notificación" });

    await pool.query("DELETE FROM notificaciones_destinatarios WHERE idNotificacion=?", [idNotif]);
    await pool.query("DELETE FROM notificaciones WHERE idNotificacion=?", [idNotif]);
    res.json({ ok: true, msg: "Notificación eliminada correctamente" });
  } catch (e) {
    console.error("Error DELETE /notificaciones/:id/eliminar:", e);
    res.status(500).json({ ok: false, msg: "Error eliminando notificación" });
  }
});

export default router;
