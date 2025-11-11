// backend/routes/alumnos.js
import { Router } from "express";
import { pool } from "../db.js";

const router = Router();

/* ========================= Helpers ========================= */
function toISODate(d) {
  if (!d) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(d)) return d; // YYYY-MM-DD
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(d); // DD/MM/YYYY
  if (m) return `${m[3]}-${m[2]}-${m[1]}`;
  if (typeof d === "string" && d.includes("T")) return d.slice(0, 10); // recorta ISO
  return null;
}

async function datosHorario(conn, horarioId) {
  const [[row]] = await conn.query(
    `SELECT Sedes_idSedes AS sedeId,
            Dias_idDias    AS dia,
            Horarios_idHorarios AS idHora
       FROM Horarios_has_Dias
      WHERE Id_Horarios_dias=? LIMIT 1`,
    [Number(horarioId)]
  );
  if (!row) return { ok: false };
  return {
    ok: true,
    sedeId: Number(row.sedeId),
    dia: Number(row.dia),
    idHora: Number(row.idHora),
  };
}

async function buscarHorariosMismaHora(conn, horarioId) {
  const info = await datosHorario(conn, horarioId);
  if (!info.ok) return [];
  const [rows] = await conn.query(
    `SELECT Id_Horarios_dias AS id
       FROM Horarios_has_Dias
      WHERE Sedes_idSedes=? AND Horarios_idHorarios=? AND Id_Horarios_dias<>?`,
    [info.sedeId, info.idHora, Number(horarioId)]
  );
  return rows.map((r) => Number(r.id));
}

async function cintaDeProgramaValida(conn, cintaId, programaId) {
  const [[row]] = await conn.query(
    `SELECT 1 AS ok FROM Cinta WHERE idCinta=? AND Programa_idPrograma=? LIMIT 1`,
    [Number(cintaId), Number(programaId)]
  );
  return !!row;
}

async function primeraCintaDePrograma(conn, programaId) {
  const [[row]] = await conn.query(
    `SELECT idCinta FROM Cinta WHERE Programa_idPrograma=? ORDER BY idCinta ASC LIMIT 1`,
    [Number(programaId)]
  );
  return row?.idCinta || null;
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
    obj.Fecha_nac ?? null,
    obj.Año_inicio ?? null,
    obj.Sedes_idSedes ?? null,
    obj.Generos_idGeneros ?? null,
    obj.Ropa_personas_idRopa_personas ?? 1,
  ];
}

/** Inserta en Clases si no existe ya una fila para (persona, horario) */
async function insertClaseSiNoExiste(conn, { horarioId, sedeId, personaId }) {
  await conn.query(
    `INSERT INTO Clases (
       Horarios_has_Dias_Id_Horarios_dias,
       Sedes_idSedes,
       Personas_idPersonas,
       Asistencia_idAsistencia,
       Rutina_has_Ejercicios_Id_Rutina_Ejercicioscol,
       Observaciones
     )
     SELECT ?, ?, ?, 1, 1, ''
     WHERE NOT EXISTS (
       SELECT 1 FROM Clases
        WHERE Personas_idPersonas=? AND Horarios_has_Dias_Id_Horarios_dias=?
     )`,
    [Number(horarioId), Number(sedeId), Number(personaId), Number(personaId), Number(horarioId)]
  );
}

/* ========================= Catálogos ========================= */
router.get("/catalogos", async (_req, res) => {
  try {
    const [sedes] = await pool.query(
      `SELECT idSedes, Nombre FROM Sedes ORDER BY Nombre`
    );
    const [generos] = await pool.query(
      `SELECT idGeneros, Descripcion FROM Generos ORDER BY Descripcion`
    );
    const [programas] = await pool.query(
      `SELECT idPrograma, Descripcion FROM Programa ORDER BY idPrograma`
    );
    const [cintas] = await pool.query(
      `SELECT c.idCinta, c.Color, c.Programa_idPrograma
         FROM Cinta c
        ORDER BY c.Programa_idPrograma, c.idCinta`
    );
    res.json({ ok: true, data: { sedes, generos, programas, cintas } });
  } catch (e) {
    console.error(e);
    res.status(500).json({ ok: false, msg: "Error catálogos" });
  }
});

/* ============ Horarios por sede (agrupados) ============ */
router.get("/horarios", async (req, res) => {
  try {
    const sedeId = Number(req.query.sedeId || 0);
    if (!sedeId)
      return res.status(400).json({ ok: false, msg: "Falta sedeId" });

    const [rows] = await pool.query(
      `SELECT hd.Id_Horarios_dias AS id,
              hd.Dias_idDias      AS DiaNum,
              d.Descripcion       AS Dia,
              h.Hora_inicio, h.Hora_fin
         FROM Horarios_has_Dias hd
         JOIN Horarios h ON h.idHorarios = hd.Horarios_idHorarios
         LEFT JOIN Dias d ON d.idDias = hd.Dias_idDias
        WHERE hd.Sedes_idSedes = ?
        ORDER BY h.Hora_inicio, hd.Dias_idDias`,
      [sedeId]
    );

    let data = [];

    // Gym Central y Antigua (ids: 1, 3, 4, 5) se agrupan por misma hora
    if ([1, 3, 4, 5].includes(sedeId)) {
      const grupos = {};
      for (const r of rows) {
        const key = `${r.Hora_inicio}-${r.Hora_fin}`;
        if (!grupos[key])
          grupos[key] = {
            id: r.id, // usamos el primer id real del grupo
            horaInicio: r.Hora_inicio,
            horaFin: r.Hora_fin,
            dias: [],
          };
        grupos[key].dias.push(r.Dia);
      }
      data = Object.values(grupos).map((g) => ({
        id: g.id,
        horaInicio: g.horaInicio,
        horaFin: g.horaFin,
        dia: g.dias.join(" - "),
        label: `${g.dias.join(" - ")} ${String(g.horaInicio).slice(
          0,
          5
        )} - ${String(g.horaFin).slice(0, 5)}`,
      }));
    } else {
      // otras sedes: cada fila es independiente
      data = rows.map((r) => ({
        id: r.id,
        horaInicio: r.Hora_inicio,
        horaFin: r.Hora_fin,
        dia: r.Dia,
        label: `${r.Dia} ${String(r.Hora_inicio).slice(
          0,
          5
        )} - ${String(r.Hora_fin).slice(0, 5)}`,
      }));
    }

    res.json({ ok: true, data });
  } catch (e) {
    console.error(e);
    res.status(500).json({ ok: false, msg: "Error listando horarios" });
  }
});

/* ========================= Listado (SOLO ALUMNOS) ========================= */
router.get("/", async (req, res) => {
  try {
    const q = String(req.query.q || "").trim();
    const sedeId = Number(req.query.sedeId || 0);
    const programaId = Number(req.query.programaId || 0);
    const cintaId = Number(req.query.cintaId || 0);
    const edadMin = Number(req.query.edadMin || 0);
    const edadMax = Number(req.query.edadMax || 0);

    const where = ["r.idRoles = 6"]; // 👈 Solo alumnos
    const args = [];

    if (q) {
      where.push(
        `(p.Primer_nombre LIKE ? OR p.Primer_apellido LIKE ? OR p.Segundo_nombre LIKE ? OR p.Segundo_apellido LIKE ?)`
      );
      args.push(`%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`);
    }
    if (sedeId) {
      where.push(`p.Sedes_idSedes=?`);
      args.push(sedeId);
    }
    if (edadMin) {
      where.push(`COALESCE(p.Edad,0) >= ?`);
      args.push(edadMin);
    }
    if (edadMax) {
      where.push(`COALESCE(p.Edad,0) <= ?`);
      args.push(edadMax);
    }
    if (cintaId) {
      where.push(`cp.Cinta_idCinta=?`);
      args.push(cintaId);
    } else if (programaId) {
      where.push(`c.Programa_idPrograma=?`);
      args.push(programaId);
    }

    const [rows] = await pool.query(
      `
      SELECT
        p.idPersonas, p.Primer_nombre, p.Segundo_nombre, p.Primer_apellido, p.Segundo_apellido,
        p.Edad, s.Nombre AS Sede,
        c.idCinta, c.Color AS CintaColor,
        prog.idPrograma, prog.Descripcion AS Programa
      FROM Personas p
      JOIN Personas_Roles pr ON pr.Personas_idPersonas = p.idPersonas
      JOIN Roles r ON r.idRoles = pr.Roles_idRoles
      LEFT JOIN Sedes s            ON s.idSedes = p.Sedes_idSedes
      LEFT JOIN Cinta_Personas cp  ON cp.Personas_idPersonas = p.idPersonas
      LEFT JOIN Cinta c            ON c.idCinta = cp.Cinta_idCinta
      LEFT JOIN Programa prog      ON prog.idPrograma = c.Programa_idPrograma
      ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
      ORDER BY p.Primer_apellido, p.Primer_nombre
      LIMIT 1000
      `,
      args
    );

    res.json({ ok: true, data: rows });
  } catch (e) {
    console.error(e);
    res.status(500).json({ ok: false, msg: "Error listando alumnos" });
  }
});

/* ========================= Obtener por id (SOLO ALUMNO) ========================= */
router.get("/:id", async (req, res) => {
  try {
    const id = Number(req.params.id || 0);
    if (!id) return res.status(400).json({ ok: false, msg: "Id inválido" });

    // Verificamos que sea alumno
    const [[rol]] = await pool.query(
      `SELECT 1 FROM Personas_Roles WHERE Personas_idPersonas=? AND Roles_idRoles=6 LIMIT 1`,
      [id]
    );
    if (!rol) return res.status(403).json({ ok: false, msg: "Este usuario no es alumno" });

    const [[p]] = await pool.query(
      `SELECT * FROM Personas WHERE idPersonas=? LIMIT 1`,
      [id]
    );
    if (!p) return res.status(404).json({ ok: false, msg: "Alumno no encontrado" });

    if (p.Fecha_nac) p.Fecha_nac = toISODate(p.Fecha_nac);

    const [[belt]] = await pool.query(
      `SELECT c.idCinta, c.Color, c.Programa_idPrograma, pr.Descripcion AS Programa
         FROM Cinta_Personas cp
         JOIN Cinta c     ON c.idCinta = cp.Cinta_idCinta
         JOIN Programa pr ON pr.idPrograma = c.Programa_idPrograma
        WHERE cp.Personas_idPersonas=? LIMIT 1`,
      [id]
    );

    const [hhs] = await pool.query(
      `SELECT ph.Horarios_has_Dias_Id_Horarios_dias AS horarioId,
              d.Descripcion AS Dia,
              h.Hora_inicio, h.Hora_fin
         FROM Personas_Horarios ph
         JOIN Horarios_has_Dias hd ON hd.Id_Horarios_dias = ph.Horarios_has_Dias_Id_Horarios_dias
         JOIN Horarios h ON h.idHorarios = hd.Horarios_idHorarios
         LEFT JOIN Dias d ON d.idDias = hd.Dias_idDias
        WHERE ph.Personas_idPersonas=? 
        ORDER BY h.Hora_inicio, hd.Dias_idDias`,
      [id]
    );

    res.json({
      ok: true,
      data: {
        persona: p,
        cinta: belt || null,
        horarios: hhs,
      },
    });
  } catch (e) {
    console.error(e);
    res.status(500).json({ ok: false, msg: "Error obteniendo alumno" });
  }
});

/* ========================= Crear alumno (asigna rol=Alumno) ========================= */
router.post("/", async (req, res) => {
  const conn = await pool.getConnection();
  try {
    const { persona, asignacion } = req.body || {};
    if (!persona) {
      conn.release();
      return res.status(400).json({ ok: false, msg: "Faltan datos de persona" });
    }

    const oblig = ["Primer_nombre", "Primer_apellido", "Sedes_idSedes", "Generos_idGeneros"];
    for (const c of oblig)
      if (!persona[c]) {
        conn.release();
        return res.status(400).json({ ok: false, msg: `Falta ${c} en Persona` });
      }

    if (persona.Fecha_nac) persona.Fecha_nac = toISODate(persona.Fecha_nac);

    await conn.beginTransaction();

    // Persona
    const [pIns] = await conn.query(
      `INSERT INTO Personas (
        Primer_nombre, Segundo_nombre, Primer_apellido, Segundo_apellido, Telefono,
        Persona_emergencia, Contacto_emergencia, Edad, Fecha_nac, Año_inicio,
        Sedes_idSedes, Generos_idGeneros, Ropa_personas_idRopa_personas
      ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      pickPersonaSet(persona)
    );
    const personaId = pIns.insertId;

    // Rol = Alumno
    await conn.query(
      `INSERT INTO Personas_Roles (Personas_idPersonas, Roles_idRoles) VALUES (?,6)`,
      [personaId]
    );

    // Asignación inicial obligatoria (horario)
    if (!asignacion?.horarioId) {
      await conn.rollback(); conn.release();
      return res.status(400).json({ ok: false, msg: "Debes seleccionar un horario" });
    }

    const hInfo = await datosHorario(conn, asignacion.horarioId);
    if (!hInfo.ok) { await conn.rollback(); conn.release(); return res.status(400).json({ ok: false, msg: "El horario seleccionado no existe" }); }

    // Sincroniza sede si difiere
    if (Number(persona.Sedes_idSedes) !== hInfo.sedeId) {
      await conn.query(`UPDATE Personas SET Sedes_idSedes=? WHERE idPersonas=?`, [hInfo.sedeId, personaId]);
    }

    // Personas_Horarios (no sobrescribe, permite múltiples)
    await conn.query(
      `INSERT IGNORE INTO Personas_Horarios (Personas_idPersonas, Horarios_has_Dias_Id_Horarios_dias)
       VALUES (?,?)`,
      [personaId, Number(asignacion.horarioId)]
    );

    // Clases base
    await insertClaseSiNoExiste(conn, {
      horarioId: Number(asignacion.horarioId),
      sedeId: hInfo.sedeId,
      personaId,
    });

    // Hermanos (mismas horas otros días)
    const hermanos = await buscarHorariosMismaHora(conn, asignacion.horarioId);
    for (const hId of hermanos) {
      await conn.query(
        `INSERT IGNORE INTO Personas_Horarios (Personas_idPersonas, Horarios_has_Dias_Id_Horarios_dias)
         VALUES (?,?)`,
        [personaId, hId]
      );
      const hHermInfo = await datosHorario(conn, hId);
      if (hHermInfo.ok) {
        await insertClaseSiNoExiste(conn, {
          horarioId: hId,
          sedeId: hHermInfo.sedeId,
          personaId,
        });
      }
    }

    // Cinta (si viene programa/cinta)
    if (asignacion?.programaId) {
      let cintaId = asignacion.cintaId ? Number(asignacion.cintaId) : null;
      if (cintaId) {
        const okC = await cintaDeProgramaValida(conn, cintaId, asignacion.programaId);
        if (!okC) { await conn.rollback(); conn.release(); return res.status(400).json({ ok: false, msg: "La cinta seleccionada no pertenece al programa" }); }
      } else {
        cintaId = await primeraCintaDePrograma(conn, asignacion.programaId);
        if (!cintaId) { await conn.rollback(); conn.release(); return res.status(400).json({ ok: false, msg: "No hay cintas para el programa" }); }
      }
      await conn.query(
        `INSERT INTO Cinta_Personas (Personas_idPersonas, Cinta_idCinta) VALUES (?,?)`,
        [personaId, cintaId]
      );
    }

    await conn.commit();
    res.json({ ok: true, msg: "Alumno creado", idPersonas: personaId });
  } catch (e) {
    try { await conn.rollback(); } catch {}
    console.error("Error creando alumno:", e?.sqlMessage || e?.message || e);
    res.status(500).json({ ok: false, msg: e?.sqlMessage || "Error creando alumno con asignaciones" });
  } finally {
    conn.release();
  }
});

/* ========================= Actualizar alumno ========================= */
router.put("/:id", async (req, res) => {
  const conn = await pool.getConnection();
  try {
    const id = Number(req.params.id || 0);
    const { persona } = req.body || {};
    if (!id) { conn.release(); return res.status(400).json({ ok: false, msg: "Id inválido" }); }

    if (persona?.Fecha_nac) persona.Fecha_nac = toISODate(persona.Fecha_nac);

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
        [...pickPersonaSet(persona), id]
      );
    }
    await conn.commit();
    res.json({ ok: true, msg: "Alumno actualizado" });
  } catch (e) {
    try { await conn.rollback(); } catch {}
    console.error(e);
    res.status(500).json({ ok: false, msg: "Error actualizando alumno" });
  } finally {
    conn.release();
  }
});

/* ========================= Cinta ========================= */
router.put("/:id/cinta", async (req, res) => {
  const conn = await pool.getConnection();
  try {
    const id = Number(req.params.id || 0);
    const cintaId = Number(req.body?.cintaId || 0);
    if (!id || !cintaId) { conn.release(); return res.status(400).json({ ok: false, msg: "Datos inválidos" }); }

    const [[c]] = await conn.query(`SELECT 1 FROM Cinta WHERE idCinta=?`, [cintaId]);
    if (!c) { conn.release(); return res.status(400).json({ ok: false, msg: "Cinta inválida" }); }

    await conn.beginTransaction();
    await conn.query(`DELETE FROM Cinta_Personas WHERE Personas_idPersonas=?`, [id]);
    await conn.query(`INSERT INTO Cinta_Personas (Personas_idPersonas, Cinta_idCinta) VALUES (?,?)`, [id, cintaId]);
    await conn.commit();

    res.json({ ok: true, msg: "Cinta actualizada" });
  } catch (e) {
    try { await pool.query("ROLLBACK"); } catch {}
    console.error(e);
    res.status(500).json({ ok: false, msg: "Error actualizando cinta" });
  } finally {
    conn.release();
  }
});

/* ========================= Horarios ========================= */
router.post("/:id/horarios", async (req, res) => {
  const conn = await pool.getConnection();
  try {
    const id = Number(req.params.id || 0);
    const horarioId = Number(req.body?.horarioId || 0);
    if (!id || !horarioId) { conn.release(); return res.status(400).json({ ok: false, msg: "Datos inválidos" }); }

    const info = await datosHorario(conn, horarioId);
    if (!info.ok) { conn.release(); return res.status(400).json({ ok: false, msg: "El horario no existe" }); }

    await conn.query(`UPDATE Personas SET Sedes_idSedes=? WHERE idPersonas=?`, [info.sedeId, id]);

    // ✅ permitir múltiples horarios (sin sobrescribir)
    await conn.query(
      `INSERT IGNORE INTO Personas_Horarios (Personas_idPersonas, Horarios_has_Dias_Id_Horarios_dias)
       VALUES (?,?)`,
      [id, horarioId]
    );

    await insertClaseSiNoExiste(conn, { horarioId, sedeId: info.sedeId, personaId: id });

    const hermanos = await buscarHorariosMismaHora(conn, horarioId);
    for (const hId of hermanos) {
      await conn.query(
        `INSERT IGNORE INTO Personas_Horarios (Personas_idPersonas, Horarios_has_Dias_Id_Horarios_dias)
         VALUES (?,?)`,
        [id, hId]
      );
      const hHermInfo = await datosHorario(conn, hId);
      if (hHermInfo.ok) {
        await insertClaseSiNoExiste(conn, { horarioId: hId, sedeId: hHermInfo.sedeId, personaId: id });
      }
    }

    res.json({ ok: true, msg: "Horario agregado" });
  } catch (e) {
    console.error(e);
    res.status(500).json({ ok: false, msg: "Error agregando horario" });
  } finally {
    conn.release();
  }
});

router.delete("/:id/horarios/:horarioId", async (req, res) => {
  try {
    const id = Number(req.params.id || 0);
    const horarioId = Number(req.params.horarioId || 0);
    if (!id || !horarioId) return res.status(400).json({ ok: false, msg: "Datos inválidos" });

    await pool.query(
      `DELETE FROM Personas_Horarios
        WHERE Personas_idPersonas=? AND Horarios_has_Dias_Id_Horarios_dias=?`,
      [id, horarioId]
    );
    await pool.query(
      `DELETE FROM Clases
        WHERE Personas_idPersonas=? AND Horarios_has_Dias_Id_Horarios_dias=?`,
      [id, horarioId]
    );

    res.json({ ok: true, msg: "Horario eliminado" });
  } catch (e) {
    console.error(e);
    res.status(500).json({ ok: false, msg: "Error eliminando horario" });
  }
});

/* ========================= Eliminar alumno ========================= */
router.delete("/:id", async (req, res) => {
  const conn = await pool.getConnection();
  try {
    const id = Number(req.params.id || 0);
    if (!id) return res.status(400).json({ ok: false, msg: "Id inválido" });

    await conn.beginTransaction();

    await conn.query(`DELETE FROM Cinta_Personas WHERE Personas_idPersonas=?`, [id]);
    await conn.query(`DELETE FROM Personas_Horarios WHERE Personas_idPersonas=?`, [id]);
    await conn.query(`DELETE FROM Personas_Roles WHERE Personas_idPersonas=?`, [id]);
    await conn.query(`DELETE FROM Personas_Pagos_mensualidad WHERE Personas_idPersonas=?`, [id]);
    await conn.query(`DELETE FROM Personas_Pagos_examen WHERE Personas_idPersonas=?`, [id]);
    await conn.query(`DELETE FROM Medallero WHERE Personas_idPersonas=?`, [id]);
    await conn.query(`DELETE FROM Clases WHERE Personas_idPersonas=?`, [id]);
    await conn.query(`DELETE FROM Personas WHERE idPersonas=?`, [id]);

    await conn.commit();

    res.json({ ok: true, msg: "Alumno eliminado" });
  } catch (e) {
    try { await conn.rollback(); } catch {}
    console.error(e);
    res.status(500).json({ ok: false, msg: "Error eliminando alumno" });
  } finally {
    conn.release();
  }
});

/* ============================================================
   =     GESTOR DE HORARIOS POR SEDE (CRUD COMPLETO)          =
   =  (Se añadió al final, sin modificar lo anterior)         =
   ============================================================ */

/** Util: obtiene o crea un idHorarios por (horaInicio, horaFin) */
async function getOrCreateHorarioId(conn, horaInicio, horaFin) {
  const [[exist]] = await conn.query(
    `SELECT idHorarios FROM Horarios WHERE Hora_inicio=? AND Hora_fin=? LIMIT 1`,
    [horaInicio, horaFin]
  );
  if (exist) return Number(exist.idHorarios);
  const [ins] = await conn.query(
    `INSERT INTO Horarios (Hora_inicio, Hora_fin) VALUES (?,?)`,
    [horaInicio, horaFin]
  );
  return Number(ins.insertId);
}

/** Util: verifica referencias antes de eliminar un Id_Horarios_dias */
async function horarioDiaTieneReferencias(conn, idHorarioDia) {
  const [[a]] = await conn.query(
    `SELECT COUNT(*) AS c FROM Personas_Horarios WHERE Horarios_has_Dias_Id_Horarios_dias=?`,
    [idHorarioDia]
  );
  const [[b]] = await conn.query(
    `SELECT COUNT(*) AS c FROM Clases WHERE Horarios_has_Dias_Id_Horarios_dias=?`,
    [idHorarioDia]
  );
  return (Number(a?.c || 0) > 0) || (Number(b?.c || 0) > 0);
}

/** GET /alumnos/dias  -> lista de días para selects */
router.get("/dias", async (_req, res) => {
  try {
    const [rows] = await pool.query(`SELECT idDias, Descripcion FROM Dias ORDER BY idDias`);
    res.json({ ok: true, data: rows });
  } catch (e) {
    console.error(e);
    res.status(500).json({ ok: false, msg: "Error listando días" });
  }
});

/** GET /alumnos/gestor-horarios?sedeId=#
 *  Lista detallada (sin agrupar) de horarios de una sede. */
router.get("/gestor-horarios", async (req, res) => {
  try {
    const sedeId = Number(req.query.sedeId || 0);
    if (!sedeId) return res.status(400).json({ ok: false, msg: "Falta sedeId" });

    const [rows] = await pool.query(
      `SELECT
          hd.Id_Horarios_dias       AS idHorarioDia,
          hd.Sedes_idSedes          AS sedeId,
          hd.Dias_idDias            AS diaId,
          d.Descripcion             AS dia,
          h.idHorarios              AS idHorarios,
          h.Hora_inicio             AS horaInicio,
          h.Hora_fin                AS horaFin
       FROM Horarios_has_Dias hd
       JOIN Horarios h ON h.idHorarios = hd.Horarios_idHorarios
       LEFT JOIN Dias d ON d.idDias = hd.Dias_idDias
       WHERE hd.Sedes_idSedes=?
       ORDER BY h.Hora_inicio, hd.Dias_idDias`,
      [sedeId]
    );

    res.json({ ok: true, data: rows });
  } catch (e) {
    console.error(e);
    res.status(500).json({ ok: false, msg: "Error listando horarios por sede" });
  }
});

/** POST /alumnos/gestor-horarios
 *  Crea un nuevo horario para una sede y un día.
 *  body: { sedeId, diaId, horaInicio:"HH:MM:SS", horaFin:"HH:MM:SS" } */
router.post("/gestor-horarios", async (req, res) => {
  const conn = await pool.getConnection();
  try {
    const sedeId = Number(req.body?.sedeId || 0);
    const diaId = Number(req.body?.diaId || 0);
    const horaInicio = String(req.body?.horaInicio || "").trim();
    const horaFin = String(req.body?.horaFin || "").trim();

    if (!sedeId || !diaId || !horaInicio || !horaFin) {
      conn.release();
      return res.status(400).json({ ok: false, msg: "Faltan sedeId, diaId, horaInicio y horaFin" });
    }

    await conn.beginTransaction();

    // asegurar horario base
    const idHorarios = await getOrCreateHorarioId(conn, horaInicio, horaFin);

    // evitar duplicados exactos
    const [[dup]] = await conn.query(
      `SELECT Id_Horarios_dias AS id
         FROM Horarios_has_Dias
        WHERE Sedes_idSedes=? AND Dias_idDias=? AND Horarios_idHorarios=? LIMIT 1`,
      [sedeId, diaId, idHorarios]
    );
    if (dup) {
      await conn.rollback(); conn.release();
      return res.status(409).json({ ok: false, msg: "Ya existe un horario con ese día y hora en esta sede" });
    }

    const [ins] = await conn.query(
      `INSERT INTO Horarios_has_Dias (Sedes_idSedes, Dias_idDias, Horarios_idHorarios)
       VALUES (?,?,?)`,
      [sedeId, diaId, idHorarios]
    );

    await conn.commit();
    res.json({ ok: true, msg: "Horario creado", idHorarioDia: ins.insertId });
  } catch (e) {
    try { await pool.query("ROLLBACK"); } catch {}
    console.error(e);
    res.status(500).json({ ok: false, msg: "Error creando horario" });
  } finally {
    conn.release();
  }
});

/** PUT /alumnos/gestor-horarios/:idHorarioDia
 *  Actualiza el día/hora/sede del registro de relación.
 *  body: { sedeId?, diaId?, horaInicio?, horaFin? } */
router.put("/gestor-horarios/:idHorarioDia", async (req, res) => {
  const conn = await pool.getConnection();
  try {
    const idHorarioDia = Number(req.params.idHorarioDia || 0);
    if (!idHorarioDia) { conn.release(); return res.status(400).json({ ok: false, msg: "Id inválido" }); }

    const sedeId = req.body?.sedeId !== undefined ? Number(req.body.sedeId) : undefined;
    const diaId = req.body?.diaId !== undefined ? Number(req.body.diaId) : undefined;
    const horaInicio = req.body?.horaInicio !== undefined ? String(req.body.horaInicio).trim() : undefined;
    const horaFin = req.body?.horaFin !== undefined ? String(req.body.horaFin).trim() : undefined;

    // Cargar actual
    const [[curr]] = await conn.query(
      `SELECT Sedes_idSedes AS sedeId, Dias_idDias AS diaId, Horarios_idHorarios AS idHorarios
         FROM Horarios_has_Dias WHERE Id_Horarios_dias=? LIMIT 1`,
      [idHorarioDia]
    );
    if (!curr) { conn.release(); return res.status(404).json({ ok: false, msg: "Horario no encontrado" }); }

    await conn.beginTransaction();

    let newSedeId = sedeId ?? Number(curr.sedeId);
    let newDiaId  = diaId  ?? Number(curr.diaId);
    let newIdHorarios = Number(curr.idHorarios);

    // Si se pide cambiar la hora, obtenemos/creamos un idHorarios que cuadre
    if (horaInicio !== undefined || horaFin !== undefined) {
      // Leer horas actuales
      const [[h]] = await conn.query(
        `SELECT Hora_inicio AS hi, Hora_fin AS hf FROM Horarios WHERE idHorarios=? LIMIT 1`,
        [curr.idHorarios]
      );
      const hi = (horaInicio !== undefined && horaInicio) ? horaInicio : String(h?.hi);
      const hf = (horaFin !== undefined && horaFin) ? horaFin : String(h?.hf);

      if (!hi || !hf) {
        await conn.rollback(); conn.release();
        return res.status(400).json({ ok: false, msg: "Horas inválidas" });
      }

      newIdHorarios = await getOrCreateHorarioId(conn, hi, hf);
    }

    // Revisar duplicado
    const [[dup]] = await conn.query(
      `SELECT Id_Horarios_dias AS id
         FROM Horarios_has_Dias
        WHERE Sedes_idSedes=? AND Dias_idDias=? AND Horarios_idHorarios=? AND Id_Horarios_dias<>?
        LIMIT 1`,
      [newSedeId, newDiaId, newIdHorarios, idHorarioDia]
    );
    if (dup) {
      await conn.rollback(); conn.release();
      return res.status(409).json({ ok: false, msg: "Ya existe otro horario con ese día y hora en esta sede" });
    }

    await conn.query(
      `UPDATE Horarios_has_Dias
          SET Sedes_idSedes=?, Dias_idDias=?, Horarios_idHorarios=?
        WHERE Id_Horarios_dias=?`,
      [newSedeId, newDiaId, newIdHorarios, idHorarioDia]
    );

    await conn.commit();
    res.json({ ok: true, msg: "Horario actualizado" });
  } catch (e) {
    try { await pool.query("ROLLBACK"); } catch {}
    console.error(e);
    res.status(500).json({ ok: false, msg: "Error actualizando horario" });
  } finally {
    conn.release();
  }
});

/** DELETE /alumnos/gestor-horarios/:idHorarioDia
 *  Elimina el registro de relación si no tiene referencias en alumnos/clases. */
router.delete("/gestor-horarios/:idHorarioDia", async (req, res) => {
  const conn = await pool.getConnection();
  try {
    const idHorarioDia = Number(req.params.idHorarioDia || 0);
    if (!idHorarioDia) { conn.release(); return res.status(400).json({ ok: false, msg: "Id inválido" }); }

    // ¿tiene referencias?
    const tieneRefs = await horarioDiaTieneReferencias(conn, idHorarioDia);
    if (tieneRefs) {
      conn.release();
      return res.status(409).json({
        ok: false,
        msg: "No se puede eliminar: el horario está asignado a alumnos o clases. Desasigna primero."
      });
    }

    await conn.query(
      `DELETE FROM Horarios_has_Dias WHERE Id_Horarios_dias=?`,
      [idHorarioDia]
    );

    res.json({ ok: true, msg: "Horario eliminado" });
  } catch (e) {
    console.error(e);
    res.status(500).json({ ok: false, msg: "Error eliminando horario" });
  } finally {
    conn.release();
  }
});

export default router;
