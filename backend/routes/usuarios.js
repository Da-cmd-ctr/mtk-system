// backend/routes/usuarios.js
import { Router } from "express";
import { pool } from "../db.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import bcrypt from "bcrypt";

const router = Router();

// =====================================================
//  Roles permitidos
// =====================================================
const ONLY_ADMIN = requireRole("Administrador");

// Admin o Secretaria
function requireAdminOrSecretaria(req, res, next) {
  try {
    const rol = req.user?.rol || req.user?.Tipo_usuario || req.user?.role;
    if (rol === "Administrador" || rol === "Secretaria") return next();
    return res.status(403).json({ ok: false, msg: "No autorizado" });
  } catch {
    return res.status(403).json({ ok: false, msg: "No autorizado" });
  }
}
const ONLY_STAFF = (req, res, next) => requireAdminOrSecretaria(req, res, next);

// =====================================================
//  Helpers
// =====================================================
async function getRolById(id) {
  const [[r]] = await pool.query(
    `SELECT idRoles, Tipo_usuario FROM Roles WHERE idRoles=?`,
    [id]
  );
  return r || null;
}

async function ensurePersonaRole(personaId, rolId) {
  await pool.query(`DELETE FROM Personas_Roles WHERE Personas_idPersonas=?`, [personaId]);
  await pool.query(
    `INSERT INTO Personas_Roles (Personas_idPersonas, Roles_idRoles) VALUES (?,?)`,
    [personaId, rolId]
  );
}

function pickPersonaSet(obj = {}) {
  return [
    obj.Primer_nombre ?? null,
    obj.Segundo_nombre ?? null,
    obj.Primer_apellido ?? null,
    obj.Segundo_apellido ?? null,
    obj.Telefono ?? null,
    obj.Persona_emergencia ?? null,
    obj.Contacto_emergencia ?? null,
    obj.Edad ?? null,
    obj.Fecha_nac ?? null,          // yyyy-mm-dd
    obj.Año_inicio ?? null,
    obj.Sedes_idSedes ?? null,
    obj.Generos_idGeneros ?? null,
    obj.Ropa_personas_idRopa_personas ?? 1,
  ];
}

function sedeValidaParaSensei(rolNombre, sedeId) {
  if (rolNombre === "Sensei Gym Central") return Number(sedeId) === 1;
  if (rolNombre === "Sensei Joyabaj") return Number(sedeId) === 2;
  if (rolNombre === "Sensei Antigua Guatemala")
    return [3, 4, 5].includes(Number(sedeId));
  return true;
}

// =====================================================
//  Catálogos
// =====================================================
router.get("/catalogos", requireAuth, ONLY_STAFF, async (_req, res) => {
  try {
    const [roles] = await pool.query(
      `SELECT idRoles, Tipo_usuario FROM Roles ORDER BY idRoles`
    );
    const [sedes] = await pool.query(
      `SELECT idSedes, Nombre FROM Sedes ORDER BY Nombre`
    );
    const [generos] = await pool.query(
      `SELECT idGeneros, Descripcion FROM Generos ORDER BY Descripcion`
    );
    res.json({ ok: true, data: { roles, sedes, generos } });
  } catch (e) {
    console.error(e);
    res.status(500).json({ ok: false, msg: "Error al obtener catálogos" });
  }
});

// =====================================================
//  CRUD de Sedes
// =====================================================

// Listar sedes (para el gestor del frontend)
router.get("/sedes", requireAuth, ONLY_STAFF, async (_req, res) => {
  try {
    const [sedes] = await pool.query(
      `SELECT idSedes, Nombre, Tipo_sede, Departamento, Municipio, Direccion_exacta, sede_principal_id
       FROM Sedes ORDER BY Nombre`
    );
    res.json({ ok: true, data: sedes || [] });
  } catch (e) {
    console.error("Error obteniendo sedes:", e.message);
    res.status(500).json({ ok: false, msg: "Error obteniendo sedes", error: e.message });
  }
});

// Crear sede
router.post("/sedes", requireAuth, ONLY_STAFF, async (req, res) => {
  const {
    Nombre,
    Tipo_sede = "MTK",
    Departamento = null,
    Municipio = null,
    Direccion_exacta = null,
    sede_principal_id = null,
  } = req.body || {};

  if (!Nombre?.trim())
    return res.status(400).json({ ok: false, msg: "El nombre de sede es obligatorio" });

  try {
    const [r] = await pool.query(
      `INSERT INTO Sedes 
       (Nombre, Tipo_sede, Departamento, Municipio, Direccion_exacta, Horarios_has_Dias_Id_Horarios_dias, sede_principal_id)
       VALUES (?,?,?,?,?,1,?)`,
      [Nombre.trim(), Tipo_sede, Departamento, Municipio, Direccion_exacta, sede_principal_id]
    );
    res.json({ ok: true, msg: "Sede creada correctamente", idSedes: r.insertId });
  } catch (e) {
    console.error("Error creando sede:", e.message);
    res.status(500).json({ ok: false, msg: "Error creando sede", error: e.message });
  }
});

// Actualizar sede
router.put("/sedes/:id", requireAuth, ONLY_STAFF, async (req, res) => {
  const id = Number(req.params.id || 0);
  if (!id) return res.status(400).json({ ok: false, msg: "Id inválido" });

  const {
    Nombre,
    Tipo_sede,
    Departamento = null,
    Municipio = null,
    Direccion_exacta = null,
    sede_principal_id = null,
  } = req.body || {};

  try {
    const [r] = await pool.query(
      `UPDATE Sedes SET
         Nombre = COALESCE(?, Nombre),
         Tipo_sede = COALESCE(?, Tipo_sede),
         Departamento = COALESCE(?, Departamento),
         Municipio = COALESCE(?, Municipio),
         Direccion_exacta = COALESCE(?, Direccion_exacta),
         sede_principal_id = COALESCE(?, sede_principal_id)
       WHERE idSedes=?`,
      [Nombre, Tipo_sede, Departamento, Municipio, Direccion_exacta, sede_principal_id, id]
    );
    res.json({
      ok: true,
      msg: r.affectedRows ? "Sede actualizada" : "Nada que actualizar",
    });
  } catch (e) {
    console.error("Error actualizando sede:", e.message);
    res.status(500).json({ ok: false, msg: "Error actualizando sede", error: e.message });
  }
});

// Eliminar sede
router.delete("/sedes/:id", requireAuth, ONLY_STAFF, async (req, res) => {
  const id = Number(req.params.id || 0);
  if (!id) return res.status(400).json({ ok: false, msg: "Id inválido" });

  try {
    const [r] = await pool.query("DELETE FROM Sedes WHERE idSedes=?", [id]);
    res.json({
      ok: true,
      msg: r.affectedRows ? "Sede eliminada correctamente" : "Sede no encontrada",
    });
  } catch (e) {
    console.error("Error eliminando sede:", e.message);
    res.status(500).json({ ok: false, msg: "Error eliminando sede", error: e.message });
  }
});

// =====================================================
//  Crear/Editar Roles
// =====================================================
router.post("/roles", requireAuth, ONLY_STAFF, async (req, res) => {
  try {
    const { Tipo_usuario } = req.body || {};
    if (!Tipo_usuario || !Tipo_usuario.trim())
      return res.status(400).json({ ok: false, msg: "El nombre del rol es obligatorio" });

    const nombre = Tipo_usuario.trim();
    const [[existe]] = await pool.query(
      "SELECT idRoles FROM Roles WHERE LOWER(Tipo_usuario)=LOWER(?) LIMIT 1",
      [nombre]
    );
    if (existe)
      return res.status(409).json({ ok: false, msg: "Ya existe un rol con ese nombre" });

    const [r] = await pool.query("INSERT INTO Roles (Tipo_usuario) VALUES (?)", [nombre]);
    res.json({ ok: true, msg: "Rol creado correctamente", idRoles: r.insertId });
  } catch (e) {
    console.error("Error creando rol:", e.message);
    res.status(500).json({ ok: false, msg: "Error creando rol", error: e.message });
  }
});

router.put("/roles/:id", requireAuth, ONLY_STAFF, async (req, res) => {
  const id = Number(req.params.id || 0);
  if (!id) return res.status(400).json({ ok: false, msg: "Id inválido" });

  const { Tipo_usuario } = req.body || {};
  try {
    const [r] = await pool.query(
      `UPDATE Roles SET Tipo_usuario=COALESCE(?,Tipo_usuario) WHERE idRoles=?`,
      [Tipo_usuario ?? null, id]
    );
    res.json({
      ok: true,
      msg: r.affectedRows ? "Rol actualizado" : "Nada que actualizar",
    });
  } catch (e) {
    console.error("Error actualizando rol:", e.message);
    res.status(500).json({ ok: false, msg: "Error actualizando rol", error: e.message });
  }
});

// =====================================================
//  Listar Usuarios
// =====================================================
router.get("/listar", requireAuth, ONLY_STAFF, async (req, res) => {
  try {
    const search = String(req.query.search || "").trim();
    const sedeId = Number(req.query.sedeId || 0);
    const rolId = Number(req.query.rolId || 0);
    const activos =
      req.query.activos === "0" ? 0 : req.query.activos === "1" ? 1 : null;

    const where = [];
    const args = [];
    if (search) {
      where.push(
        `(u.email LIKE ? OR u.nickname LIKE ? OR p.Primer_nombre LIKE ? OR p.Primer_apellido LIKE ?)`
      );
      args.push(`%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`);
    }
    if (sedeId) {
      where.push(`p.Sedes_idSedes=?`);
      args.push(sedeId);
    }
    if (rolId) {
      where.push(`r.idRoles=?`);
      args.push(rolId);
    }
    if (activos !== null) {
      where.push(`COALESCE(u.Activo,1)=?`);
      args.push(activos);
    }

    const [rows] = await pool.query(
      `
      SELECT 
        u.idUsuarios, u.email, u.nickname, COALESCE(u.Activo,1) AS Activo,
        p.idPersonas, p.Primer_nombre, p.Primer_apellido, s.Nombre AS SedeNombre,
        r.idRoles AS RolId, r.Tipo_usuario
      FROM Usuarios u
      JOIN Personas p ON p.idPersonas = u.Personas_idPersonas
      LEFT JOIN Sedes s ON s.idSedes = p.Sedes_idSedes
      LEFT JOIN Personas_Roles pr ON pr.Personas_idPersonas = p.idPersonas
      LEFT JOIN Roles r ON r.idRoles = pr.Roles_idRoles
      ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
      ORDER BY r.Tipo_usuario, s.Nombre, p.Primer_apellido, p.Primer_nombre
      LIMIT 1000
      `,
      args
    );

    const data = rows.map((r) => ({
      idUsuarios: r.idUsuarios,
      email: r.email,
      nickname: r.nickname,
      Activo: r.Activo,
      rol: { idRoles: r.RolId, Tipo_usuario: r.Tipo_usuario },
      persona: {
        idPersonas: r.idPersonas,
        Primer_nombre: r.Primer_nombre,
        Primer_apellido: r.Primer_apellido,
        SedeNombre: r.SedeNombre,
      },
    }));

    res.json({ ok: true, data });
  } catch (e) {
    console.error(e);
    res.status(500).json({ ok: false, msg: "Error listando usuarios" });
  }
});

// =====================================================
//  Obtener usuario por ID
// =====================================================
router.get("/:id", requireAuth, ONLY_STAFF, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const [[u]] = await pool.query(
      `SELECT u.idUsuarios, u.email, u.nickname, COALESCE(u.Activo,1) AS Activo, p.*
       FROM Usuarios u
       JOIN Personas p ON p.idPersonas = u.Personas_idPersonas
       WHERE u.idUsuarios=? LIMIT 1`,
      [id]
    );
    if (!u)
      return res.status(404).json({ ok: false, msg: "Usuario no encontrado" });

    const [[rol]] = await pool.query(
      `SELECT r.idRoles, r.Tipo_usuario
       FROM Personas_Roles pr JOIN Roles r ON r.idRoles=pr.Roles_idRoles
       WHERE pr.Personas_idPersonas=? LIMIT 1`,
      [u.idPersonas]
    );

    res.json({
      ok: true,
      data: {
        idUsuarios: u.idUsuarios,
        email: u.email,
        nickname: u.nickname,
        Activo: u.Activo,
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
          Fecha_nac: u.Fecha_nac, // YYYY-MM-DD o DATETIME según BD
          Año_inicio: u.Año_inicio,
          Sedes_idSedes: u.Sedes_idSedes,
          Generos_idGeneros: u.Generos_idGeneros,
          Ropa_personas_idRopa_personas: u.Ropa_personas_idRopa_personas,
        },
        rol: rol || null,
      },
    });
  } catch (e) {
    console.error(e);
    res.status(500).json({ ok: false, msg: "Error obteniendo usuario" });
  }
});

// =====================================================
//  Crear nuevo usuario
// =====================================================
router.post("/crear", requireAuth, ONLY_STAFF, async (req, res) => {
  const conn = await pool.getConnection();
  try {
    const { persona, personaId, usuario, rolId } = req.body || {};
    if (
      (!persona && !personaId) ||
      !usuario?.email ||
      !usuario?.nickname ||
      !usuario?.pasword ||
      !rolId
    ) {
      conn.release();
      return res.status(400).json({ ok: false, msg: "Faltan datos" });
    }

    const rol = await getRolById(Number(rolId));
    if (!rol) {
      conn.release();
      return res.status(400).json({ ok: false, msg: "Rol inválido" });
    }

    await conn.beginTransaction();

    let pid = Number(personaId) || 0;
    if (!pid) {
      if (
        !persona.Primer_nombre ||
        !persona.Primer_apellido ||
        !persona.Sedes_idSedes ||
        !persona.Generos_idGeneros
      ) {
        await conn.rollback();
        conn.release();
        return res.status(400).json({ ok: false, msg: "Datos incompletos en Persona" });
      }

      if (!sedeValidaParaSensei(rol.Tipo_usuario, persona.Sedes_idSedes)) {
        await conn.rollback();
        conn.release();
        return res.status(400).json({
          ok: false,
          msg: "La sede no corresponde con el rol de sensei seleccionado",
        });
      }

      const [pIns] = await conn.query(
        `INSERT INTO Personas (
          Primer_nombre, Segundo_nombre, Primer_apellido, Segundo_apellido, Telefono,
          Persona_emergencia, Contacto_emergencia, Edad, Fecha_nac, Año_inicio,
          Sedes_idSedes, Generos_idGeneros, Ropa_personas_idRopa_personas
        ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        pickPersonaSet(persona)
      );
      pid = pIns.insertId;
    }

    const [[dup]] = await conn.query(
      `SELECT 1 FROM Usuarios WHERE email=? LIMIT 1`,
      [usuario.email]
    );
    if (dup) {
      await conn.rollback();
      conn.release();
      return res.status(409).json({ ok: false, msg: "Email ya existe" });
    }

    const hashed = await bcrypt.hash(String(usuario.pasword), 10);
    const [uIns] = await conn.query(
      `INSERT INTO Usuarios (email, nickname, pasword, Personas_idPersonas, Activo) VALUES (?,?,?,?,?)`,
      [usuario.email, usuario.nickname, hashed, pid, usuario.Activo ?? 1]
    );

    await ensurePersonaRole(pid, rol.idRoles);

    await conn.commit();
    res.json({ ok: true, msg: "Usuario creado", idUsuarios: uIns.insertId, idPersonas: pid });
  } catch (e) {
    await conn.rollback();
    console.error(e);
    res.status(500).json({ ok: false, msg: "Error creando usuario" });
  } finally {
    conn.release();
  }
});

// =====================================================
//  Actualizar usuario
// =====================================================
router.put("/:id", requireAuth, ONLY_STAFF, async (req, res) => {
  const conn = await pool.getConnection();
  try {
    const id = Number(req.params.id);
    const { persona, usuario, rolId } = req.body || {};
    if (!id) {
      conn.release();
      return res.status(400).json({ ok: false, msg: "Id inválido" });
    }

    const [[u]] = await conn.query(
      `SELECT Personas_idPersonas FROM Usuarios WHERE idUsuarios=?`,
      [id]
    );
    if (!u) {
      conn.release();
      return res.status(404).json({ ok: false, msg: "Usuario no encontrado" });
    }

    await conn.beginTransaction();

    if (persona && Object.keys(persona).length) {
      await conn.query(
        `UPDATE Personas SET
           Primer_nombre = COALESCE(?, Primer_nombre),
           Segundo_nombre = COALESCE(?, Segundo_nombre),
           Primer_apellido = COALESCE(?, Primer_apellido),
           Segundo_apellido = COALESCE(?, Segundo_apellido),
           Telefono = COALESCE(?, Telefono),
           Persona_emergencia = COALESCE(?, Persona_emergencia),
           Contacto_emergencia = COALESCE(?, Contacto_emergencia),
           Edad = COALESCE(?, Edad),
           Fecha_nac = COALESCE(?, Fecha_nac),
           Año_inicio = COALESCE(?, Año_inicio),
           Sedes_idSedes = COALESCE(?, Sedes_idSedes),
           Generos_idGeneros = COALESCE(?, Generos_idGeneros),
           Ropa_personas_idRopa_personas = COALESCE(?, Ropa_personas_idRopa_personas)
         WHERE idPersonas=?`,
        [...pickPersonaSet(persona), u.Personas_idPersonas]
      );
    }

    if (usuario && (usuario.email || usuario.nickname || typeof usuario.Activo === "number")) {
      await conn.query(
        `UPDATE Usuarios SET
           email = COALESCE(?, email),
           nickname = COALESCE(?, nickname),
           Activo = COALESCE(?, Activo)
         WHERE idUsuarios=?`,
        [
          usuario.email ?? null,
          usuario.nickname ?? null,
          (usuario.Activo === 0 || usuario.Activo === 1) ? usuario.Activo : null,
          id,
        ]
      );
    }

    if (rolId) {
      const rol = await getRolById(Number(rolId));
      if (!rol) {
        await conn.rollback();
        conn.release();
        return res.status(400).json({ ok: false, msg: "Rol inválido" });
      }
      await ensurePersonaRole(u.Personas_idPersonas, rol.idRoles);
    }

    await conn.commit();
    res.json({ ok: true, msg: "Usuario actualizado" });
  } catch (e) {
    await conn.rollback();
    console.error(e);
    res.status(500).json({ ok: false, msg: "Error actualizando usuario" });
  } finally {
    conn.release();
  }
});

// =====================================================
//  Cambio de contraseña
// =====================================================
router.put("/:id/password", requireAuth, ONLY_STAFF, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const { pasword } = req.body || {};
    if (!id || !pasword)
      return res.status(400).json({ ok: false, msg: "Datos inválidos" });

    const hashed = await bcrypt.hash(String(pasword), 10);
    await pool.query(`UPDATE Usuarios SET pasword=? WHERE idUsuarios=?`, [hashed, id]);
    res.json({ ok: true, msg: "Contraseña actualizada" });
  } catch (e) {
    console.error(e);
    res.status(500).json({ ok: false, msg: "Error cambiando contraseña" });
  }
});

// =====================================================
//  Activar/Inactivar
// =====================================================
router.put("/:id/activar", requireAuth, ONLY_STAFF, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const Activo = Number(req.body.Activo);
    if (!id || ![0, 1].includes(Activo))
      return res.status(400).json({ ok: false, msg: "Datos inválidos" });

    await pool.query(`UPDATE Usuarios SET Activo=? WHERE idUsuarios=?`, [Activo, id]);
    res.json({ ok: true, msg: Activo ? "Usuario activado" : "Usuario inactivado" });
  } catch (e) {
    console.error(e);
    res.status(500).json({ ok: false, msg: "Error cambiando estado" });
  }
});

export default router;
