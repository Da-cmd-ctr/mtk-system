// backend/routes/pagos.js
import express from "express";
import { pool } from "../db.js";
import dayjs from "dayjs";
import PDFDocument from "pdfkit";

const router = express.Router();

/* =========================
   CONFIG / CONSTANTES
========================= */
const LOGO_PATH = "./public/Logomtk.png"; // asegúrate de servir la carpeta public
const ROL_ALUMNO = 6;
const SEDES_ANTIGUA = new Set([3, 4, 5]); // Antigua no paga mensualidad
const DEFAULT_MENSUALIDAD = 200;

/* =========================
   HELPERS
========================= */
const clean = (s) => String(s ?? "").trim().replace(/\s+/g, " ");
const money = (n) => `Q${Number(n || 0).toFixed(2)}`;
const monthName = (m) =>
  ["", "Enero","Febrero","Marzo","Abril","Mayo","Junio","Julio","Agosto","Septiembre","Octubre","Noviembre","Diciembre"][m];

/* PDF: encabezado común */
function pdfHeader(doc, t1, t2) {
  try { doc.image(LOGO_PATH, 260, 25, { width: 100 }); } catch {}
  doc.moveDown(4);
  doc.fontSize(18).fillColor("#c62828").text("Marroquín’s Team Kenpo Karate", { align: "center" });
  if (t1) doc.fontSize(14).fillColor("black").text(t1, { align: "center" });
  if (t2) doc.fontSize(12).fillColor("black").text(t2, { align: "center" });
  doc.moveDown(0.6);
  doc.moveTo(40, doc.y).lineTo(560, doc.y).strokeColor("#c62828").stroke();
  doc.moveDown(0.6);
  doc.fontSize(10).fillColor("#666").text(`Generado: ${dayjs().format("YYYY-MM-DD HH:mm")}`);
  doc.moveDown(0.4);
}

/* filas simples para PDFs */
function row4(doc, y, c1, c2, c3, c4) {
  doc.text(c1, 50, y, { width: 150 });
  doc.text(c2, 210, y, { width: 150 });
  doc.text(c3, 370, y, { width: 80 });
  doc.text(c4, 460, y, { width: 120 });
}
function row7(doc, y, c1, c2, c3, c4, c5, c6, c7) {
  doc.text(c1, 46, y, { width: 60 });
  doc.text(c2, 110, y, { width: 140 });
  doc.text(c3, 252, y, { width: 110 });
  doc.text(c4, 365, y, { width: 60 });
  doc.text(c5, 428, y, { width: 40 });
  doc.text(c6, 470, y, { width: 60 });
  doc.text(c7, 534, y, { width: 40 });
}

/* =========================
   QUERIES REUSABLES
========================= */
async function alumnosPorSede(sedeId) {
  const [rows] = await pool.query(
    `SELECT p.idPersonas,
            CONCAT_WS(' ', p.Primer_nombre, p.Segundo_nombre, p.Primer_apellido, p.Segundo_apellido) AS alumno
       FROM personas p
       JOIN personas_roles pr 
         ON pr.Personas_idPersonas = p.idPersonas AND pr.Roles_idRoles = ?
      WHERE p.Sedes_idSedes = ?
      ORDER BY p.Primer_nombre, p.Primer_apellido`,
    [ROL_ALUMNO, sedeId]
  );
  return rows.map((r) => ({ idPersonas: r.idPersonas, alumno: clean(r.alumno) }));
}
async function nombreSede(sedeId) {
  const [[s]] = await pool.query(`SELECT Nombre FROM sedes WHERE idSedes=?`, [sedeId]);
  return s?.Nombre || `Sede ${sedeId}`;
}

/* =========================
   CATALOGOS
========================= */
// Devuelve TODO lo necesario para los formularios (al cargar la vista o al cambiar sede)
router.get("/catalogos", async (req, res) => {
  try {
    const sedeId = Number(req.query.sedeId) || 1;

    const [sedes] = await pool.query(`SELECT idSedes, Nombre FROM sedes ORDER BY idSedes`);

    // Catálogo de playeras (el modelo + talla provienen de playeras + talla_letra)
    const [playeras] = await pool.query(`
      SELECT pl.idPlayeras, pl.Descripcion, tl.Medida
        FROM playeras pl
        JOIN talla_letra tl ON tl.idTalla_Letra = pl.Talla_Letra_idTalla_Letra
       ORDER BY pl.Descripcion, tl.Medida
    `);

    // Tallas (letra) para playeras/uniformes
    const [tallasLetra] = await pool.query(
      `SELECT idTalla_Letra AS id, Medida FROM talla_letra ORDER BY Medida`
    );

    // Cintas (para exámenes y promoción)
    const [cintas] = await pool.query(
      `SELECT idCinta AS id, Color FROM cinta ORDER BY idCinta`
    );

    // Modelos de uniforme por sede (según tu tabla real)
    const [uniformesModelo] = await pool.query(
      `SELECT um.idUniformModelo AS id, um.Sedes_idSedes AS sedeId, um.Programa_idPrograma AS programaId, um.Nombre AS nombre, um.Activo
         FROM uniform_modelo um
        WHERE um.Sedes_idSedes = ? AND um.Activo = 1
        ORDER BY um.idUniformModelo`,
      [sedeId]
    );

    res.json({
      ok: true,
      data: { sedes, playeras, tallasLetra, cintas, uniformesModelo },
    });
  } catch (e) {
    console.error(e);
    res.status(500).json({ ok: false, msg: "Error obteniendo catálogos" });
  }
});

/* =========================================================
   MENSUALIDAD
   - Lista / guarda mes-a-mes
   - PDF por mes
   - Estado de cuenta individual + PDF
========================================================= */
router.get("/mensualidad", async (req, res) => {
  try {
    const anio = Number(req.query.anio) || new Date().getFullYear();
    const sedeId = Number(req.query.sedeId) || 1;

    const alumnos = await alumnosPorSede(sedeId);
    const meses = [];
    if (!alumnos.length) {
      for (let m = 1; m <= 12; m++) meses.push({ mes: m, label: monthName(m), alumnos: [] });
      return res.json({ ok: true, anio, sedeId, meses, isAntigua: SEDES_ANTIGUA.has(sedeId) });
    }

    const ids = alumnos.map((a) => a.idPersonas);
    const [pagos] = await pool.query(
      `SELECT ppm.Personas_idPersonas AS personaId,
              MONTH(pm.Fecha_pago) AS mes, pm.Monto, pm.Estado
         FROM personas_pagos_mensualidad ppm
         JOIN pagos_mensualidad pm ON pm.idPagos = ppm.Pagos_mensualidad_idPagos
        WHERE YEAR(pm.Fecha_pago)=?
          AND ppm.Personas_idPersonas IN (${ids.map(() => "?").join(",")})`,
      [anio, ...ids]
    );

    const idx = new Map(pagos.map((p) => [`${p.personaId}:${p.mes}`, p]));
    for (let m = 1; m <= 12; m++) {
      const lista = alumnos.map((a) => {
        const hit = idx.get(`${a.idPersonas}:${m}`);
        return {
          idPersonas: a.idPersonas,
          alumno: a.alumno,
          pagado: hit ? Number(hit.Estado) === 1 : false,
          monto: hit ? Number(hit.Monto) : DEFAULT_MENSUALIDAD,
        };
      });
      meses.push({ mes: m, label: monthName(m), alumnos: lista });
    }

    res.json({ ok: true, anio, sedeId, meses, isAntigua: SEDES_ANTIGUA.has(sedeId) });
  } catch (e) {
    console.error(e);
    res.status(500).json({ ok: false, msg: "Error mensualidad" });
  }
});

router.post("/mensualidad/guardar", async (req, res) => {
  const conn = await pool.getConnection();
  try {
    const { anio, sedeId, cambios } = req.body || {};
    if (!anio || !Array.isArray(cambios))
      return res.status(400).json({ ok: false, msg: "Datos incompletos" });

    if (SEDES_ANTIGUA.has(Number(sedeId)))
      return res.json({ ok: true, msg: "Sedes de Antigua no registran mensualidad" });

    await conn.beginTransaction();
    for (const c of cambios) {
      const mes = Number(c.mes);
      const personaId = Number(c.personaId);
      const pagado = !!c.pagado;
      const monto = Number(c.monto) || DEFAULT_MENSUALIDAD;

      const [[ex]] = await conn.query(
        `SELECT pm.idPagos
           FROM personas_pagos_mensualidad ppm
           JOIN pagos_mensualidad pm ON pm.idPagos=ppm.Pagos_mensualidad_idPagos
          WHERE ppm.Personas_idPersonas=? AND YEAR(pm.Fecha_pago)=? AND MONTH(pm.Fecha_pago)=? LIMIT 1`,
        [personaId, anio, mes]
      );

      if (pagado) {
        if (ex) {
          await conn.query(
            `UPDATE pagos_mensualidad SET Monto=?, Estado=1 WHERE idPagos=?`,
            [monto, ex.idPagos]
          );
        } else {
          const fecha = `${anio}-${String(mes).padStart(2, "0")}-01`;
          const [ins] = await conn.query(
            `INSERT INTO pagos_mensualidad (Fecha_pago, Monto, Estado, Mora) VALUES (?,?,1,0)`,
            [fecha, monto]
          );
          await conn.query(
            `INSERT INTO personas_pagos_mensualidad (Personas_idPersonas, Pagos_mensualidad_idPagos) VALUES (?,?)`,
            [personaId, ins.insertId]
          );
        }
      } else if (ex) {
        await conn.query(`UPDATE pagos_mensualidad SET Estado=0 WHERE idPagos=?`, [ex.idPagos]);
      }
    }
    await conn.commit();
    res.json({ ok: true, msg: "Mensualidad guardada" });
  } catch (e) {
    try { await conn.rollback(); } catch {}
    console.error(e);
    res.status(500).json({ ok: false, msg: "Error guardando mensualidad" });
  } finally { conn.release(); }
});

/* Resumen mensual PDF */
router.get("/mensualidad/pdf", async (req, res) => {
  try {
    const anio = Number(req.query.anio);
    const mes = Number(req.query.mes);
    const sedeId = Number(req.query.sedeId);
    if (!anio || !mes || !sedeId) return res.status(400).send("Parámetros inválidos");
    if (SEDES_ANTIGUA.has(sedeId)) return res.status(400).send("Sedes de Antigua no generan mensualidad.");

    const sedeNombre = await nombreSede(sedeId);
    const alumnos = await alumnosPorSede(sedeId);
    const ids = alumnos.map((a) => a.idPersonas);

    let pagados = [], pendientes = [], totPagado = 0, totPendiente = 0;
    if (ids.length) {
      const [rows] = await pool.query(
        `SELECT ppm.Personas_idPersonas AS personaId, pm.Monto, pm.Estado
           FROM personas_pagos_mensualidad ppm
           JOIN pagos_mensualidad pm ON pm.idPagos=ppm.Pagos_mensualidad_idPagos
          WHERE YEAR(pm.Fecha_pago)=? AND MONTH(pm.Fecha_pago)=? AND ppm.Personas_idPersonas IN (${ids.map(()=>"?" ).join(",")})`,
        [anio, mes, ...ids]
      );
      for (const a of alumnos) {
        const hit = rows.find((r) => r.personaId === a.idPersonas && Number(r.Estado) === 1);
        if (hit) {
          const m = Number(hit.Monto || DEFAULT_MENSUALIDAD);
          pagados.push({ alumno: a.alumno, monto: m });
          totPagado += m;
        } else {
          pendientes.push({ alumno: a.alumno, monto: DEFAULT_MENSUALIDAD });
          totPendiente += DEFAULT_MENSUALIDAD;
        }
      }
    }

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `inline; filename="mensualidad_${sedeId}_${anio}-${String(mes).padStart(2,"0")}.pdf"`);

    const doc = new PDFDocument({ margin: 36 });
    doc.pipe(res);
    pdfHeader(doc, "Reporte de Mensualidades", `Sede: ${sedeNombre} — ${monthName(mes)} ${anio}`);

    doc.fontSize(12).text("Pagados", { underline: true });
    if (!pagados.length) doc.fontSize(10).fillColor("#666").text("— Ninguno —");
    else {
      let y = doc.y + 8;
      pagados.forEach((x, i) => {
        if (y > 760) { doc.addPage(); y = 60; }
        doc.fontSize(10).fillColor("#000");
        row4(doc, y, `${i+1}.`, x.alumno, money(x.monto), "");
        y += 16;
      });
      doc.moveDown(0.6);
      doc.fontSize(11).text(`Total pagado: ${money(totPagado)}`);
    }

    doc.moveDown(1.0);
    doc.fontSize(12).text("Pendientes", { underline: true });
    if (!pendientes.length) doc.fontSize(10).fillColor("#666").text("— Ninguno —");
    else {
      let y = doc.y + 8;
      pendientes.forEach((x, i) => {
        if (y > 760) { doc.addPage(); y = 60; }
        doc.fontSize(10).fillColor("#000");
        row4(doc, y, `${i+1}.`, x.alumno, money(x.monto), "");
        y += 16;
      });
      doc.moveDown(0.6);
      doc.fontSize(11).text(`Total pendiente: ${money(totPendiente)}`);
    }

    doc.end();
  } catch (e) {
    console.error(e);
    res.status(500).send("Error generando PDF");
  }
});

/* Estado de cuenta Mensualidad (JSON + PDF) */
router.get("/mensualidad/estado-cuenta", async (req, res) => {
  try {
    const personaId = Number(req.query.personaId);
    const anio = Number(req.query.anio) || new Date().getFullYear();
    if (!personaId) return res.status(400).json({ ok: false, msg: "Falta personaId" });

    const [[persona]] = await pool.query(`
      SELECT p.idPersonas,
             CONCAT_WS(' ', p.Primer_nombre, p.Segundo_nombre, p.Primer_apellido, p.Segundo_apellido) AS alumno,
             s.Nombre AS sede
        FROM personas p
        JOIN sedes s ON s.idSedes = p.Sedes_idSedes
       WHERE p.idPersonas = ?`, [personaId]);

    if (!persona) return res.json({ ok: false, msg: "Alumno no encontrado" });

    const meses = ["Enero","Febrero","Marzo","Abril","Mayo","Junio","Julio","Agosto","Septiembre","Octubre","Noviembre","Diciembre"];

    const [rows] = await pool.query(`
      SELECT MONTH(pm.Fecha_pago) AS mes, pm.Monto, pm.Estado, pm.Fecha_pago
        FROM personas_pagos_mensualidad ppm
        JOIN pagos_mensualidad pm ON pm.idPagos = ppm.Pagos_mensualidad_idPagos
       WHERE ppm.Personas_idPersonas = ? AND YEAR(pm.Fecha_pago) = ?`, [personaId, anio]);

    const byMes = new Map(rows.map((r) => [r.mes, r]));
    let totalPagado = 0, totalPendiente = 0;

    const detalles = meses.map((label, i) => {
      const m = i + 1;
      const r = byMes.get(m);
      if (r?.Estado === 1) totalPagado += Number(r.Monto || 0);
      else totalPendiente += DEFAULT_MENSUALIDAD;
      return {
        mes: m,
        label,
        monto: r ? Number(r.Monto || 0) : DEFAULT_MENSUALIDAD,
        estado: r && r.Estado === 1 ? "Pagado" : "Pendiente",
        fecha: r?.Fecha_pago || null,
      };
    });

    res.json({
      ok: true,
      data: {
        alumno: clean(persona.alumno),
        sede: clean(persona.sede),
        anio,
        detalles,
        totalPagado,
        totalPendiente,
      },
    });
  } catch (e) {
    console.error(e);
    res.status(500).json({ ok: false, msg: "Error generando estado de cuenta" });
  }
});

router.get("/mensualidad/estado-cuenta/pdf", async (req, res) => {
  try {
    const personaId = Number(req.query.personaId);
    const anio = Number(req.query.anio) || new Date().getFullYear();
    if (!personaId) return res.status(400).send("Falta personaId");

    const st = await (await fetchLike(`/pagos/mensualidad/estado-cuenta?personaId=${personaId}&anio=${anio}`)).json();
    if (!st.ok) return res.status(404).send("Alumno/estado no encontrado");

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `inline; filename="estado_cuenta_${clean(st.data.alumno)}_${anio}.pdf"`);
    const doc = new PDFDocument({ margin: 40 });
    doc.pipe(res);

    pdfHeader(doc, `Estado de Cuenta - Mensualidad ${anio}`, `Alumno: ${clean(st.data.alumno)} — Sede: ${clean(st.data.sede)}`);

    // cabecera de tabla
    let y = doc.y + 12;
    doc.fontSize(11).fillColor("#000");
    row4(doc, y, "Mes", "Estado", "Monto", "Fecha");
    y += 12;
    doc.moveTo(50, y).lineTo(560, y).strokeColor("#999").stroke();
    y += 8;

    st.data.detalles.forEach((r) => {
      if (y > 760) { doc.addPage(); y = 60; }
      doc.fontSize(10).fillColor("#000");
      row4(
        doc,
        y,
        r.label,
        r.estado,
        money(r.monto),
        r.fecha ? dayjs(r.fecha).format("DD/MM/YYYY") : "-"
      );
      y += 16;
    });

    doc.moveDown(1.0);
    doc.fontSize(12).text(`Total pagado: ${money(st.data.totalPagado)}`);
    doc.fontSize(12).text(`Total pendiente: ${money(st.data.totalPendiente)}`);

    doc.end();
  } catch (e) {
    console.error(e);
    res.status(500).send("Error PDF estado de cuenta");
  }
});

/* helper interno simple (para reusar estado-cuenta ya implementado) */
async function fetchLike(_url) { // NO hace solicitudes externas; es un puente interno
  return {
    json: async () => {
      const u = new URL("http://x" + _url); // truco para parsear
      const personaId = Number(u.searchParams.get("personaId"));
      const anio = Number(u.searchParams.get("anio"));
      const [[persona]] = await pool.query(`
        SELECT p.idPersonas,
               CONCAT_WS(' ', p.Primer_nombre, p.Segundo_nombre, p.Primer_apellido, p.Segundo_apellido) AS alumno,
               s.Nombre AS sede
          FROM personas p
          JOIN sedes s ON s.idSedes = p.Sedes_idSedes
         WHERE p.idPersonas = ?`, [personaId]);

      if (!persona) return { ok:false, msg:"Alumno no encontrado" };

      const meses = ["Enero","Febrero","Marzo","Abril","Mayo","Junio","Julio","Agosto","Septiembre","Octubre","Noviembre","Diciembre"];

      const [rows] = await pool.query(`
        SELECT MONTH(pm.Fecha_pago) AS mes, pm.Monto, pm.Estado, pm.Fecha_pago
          FROM personas_pagos_mensualidad ppm
          JOIN pagos_mensualidad pm ON pm.idPagos = ppm.Pagos_mensualidad_idPagos
         WHERE ppm.Personas_idPersonas = ? AND YEAR(pm.Fecha_pago) = ?`, [personaId, anio]);

      const byMes = new Map(rows.map((r) => [r.mes, r]));
      let totalPagado = 0, totalPendiente = 0;

      const detalles = meses.map((label, i) => {
        const m = i + 1;
        const r = byMes.get(m);
        if (r?.Estado === 1) totalPagado += Number(r.Monto || 0);
        else totalPendiente += DEFAULT_MENSUALIDAD;
        return {
          mes: m, label, monto: r ? Number(r.Monto || 0) : DEFAULT_MENSUALIDAD,
          estado: r && r.Estado === 1 ? "Pagado" : "Pendiente",
          fecha: r?.Fecha_pago || null
        };
      });

      return {
        ok: true,
        data: {
          alumno: clean(persona.alumno),
          sede: clean(persona.sede),
          anio,
          detalles,
          totalPagado,
          totalPendiente
        }
      };
    }
  };
}

/* =========================================================
   EXÁMENES (listar + registrar + PDF + promoción de cinta)
========================================================= */
router.get("/examenes", async (req, res) => {
  try {
    const desde = req.query.desde || dayjs().startOf("month").format("YYYY-MM-DD");
    const hasta = req.query.hasta || dayjs().endOf("month").format("YYYY-MM-DD");
    const sedeId = Number(req.query.sedeId) || 1;

    const [rows] = await pool.query(
      `SELECT pe.idPagos_examen AS idPago, pe.Fecha, pe.Monto, pe.Descripcion, pe.Estado, pe.Resultado,
              p.idPersonas, CONCAT_WS(' ',p.Primer_nombre,p.Segundo_nombre,p.Primer_apellido,p.Segundo_apellido) AS alumno
         FROM pagos_examen pe
         JOIN personas_pagos_examen ppe ON ppe.Pagos_examen_idPagos_examen = pe.idPagos_examen
         JOIN personas p ON p.idPersonas = ppe.Personas_idPersonas
        WHERE pe.Fecha BETWEEN ? AND ? AND p.Sedes_idSedes = ?
        ORDER BY pe.Fecha DESC, p.Primer_nombre`,
      [desde, hasta, sedeId]
    );

    res.json({ ok: true, data: rows.map((r) => ({ ...r, alumno: clean(r.alumno) })) });
  } catch (e) {
    console.error(e);
    res.status(500).json({ ok: false, msg: "Error listando exámenes" });
  }
});

/* Registrar examen
   Campos REALES (según tu DESCRIBE):
   idPagos_examen (AI), Monto (float), Descripcion (varchar),
   Cinta_idCinta (int, NULL), CintaSiguiente_idCinta (int, NULL),
   Resultado (tinyint, default 0), Estado (int 1/0), Fecha (date)
   Relación: personas_pagos_examen(Personas_idPersonas, Pagos_examen_idPagos_examen)
   Extra: si aprobar=true y cintaId especificada, actualizamos/creamos en cinta_personas.
*/
router.post("/examenes/registrar", async (req, res) => {
  const conn = await pool.getConnection();
  try {
    const { personaId, fecha, monto, descripcion, estado, cintaId, promover, cintaSiguienteId, resultado } = req.body || {};
    if (!personaId || !fecha || !monto) return res.status(400).json({ ok: false, msg: "Datos incompletos" });

    const _estado = Number(estado ?? 1);
    const _resultado = Number(resultado ?? 0);
    const _cintaId = cintaId ? Number(cintaId) : null;
    const _cintaSig = cintaSiguienteId ? Number(cintaSiguienteId) : (_cintaId || null);

    await conn.beginTransaction();

    // INSERT en pagos_examen (con columnas reales)
    const [ins] = await conn.query(
      `INSERT INTO pagos_examen 
         (Monto, Descripcion, Cinta_idCinta, CintaSiguiente_idCinta, Resultado, Estado, Fecha)
       VALUES (?,?,?,?,?,?,?)`,
      [Number(monto), descripcion || "", _cintaId, _cintaSig, _resultado, _estado, fecha]
    );

    // Relacionar con la persona
    await conn.query(
      `INSERT INTO personas_pagos_examen (Personas_idPersonas, Pagos_examen_idPagos_examen) VALUES (?,?)`,
      [Number(personaId), ins.insertId]
    );

    // Promoción de cinta (opcional, sólo si promueves y existe cinta destino)
    if (promover && _cintaSig) {
      const [[existe]] = await conn.query(
        `SELECT idCinta_Personas AS id FROM cinta_personas WHERE Personas_idPersonas=? LIMIT 1`,
        [Number(personaId)]
      ).catch(() => [ [null] ]);
      if (existe?.id) {
        await conn.query(`UPDATE cinta_personas SET Cinta_idCinta=?, Fecha=? WHERE idCinta_Personas=?`,
          [_cintaSig, fecha, existe.id]);
      } else {
        await conn.query(`INSERT INTO cinta_personas (Cinta_idCinta, Personas_idPersonas, Fecha) VALUES (?,?,?)`,
          [_cintaSig, Number(personaId), fecha]);
      }
    }

    await conn.commit();
    res.json({ ok: true, msg: "Pago de examen registrado" });
  } catch (e) {
    try { await conn.rollback(); } catch {}
    console.error(e);
    res.status(500).json({ ok: false, msg: "Error registrando examen" });
  } finally { conn.release(); }
});

/* PDF de exámenes por sede-rango */
router.get("/examenes/pdf", async (req, res) => {
  try {
    const desde = req.query.desde || dayjs().startOf("month").format("YYYY-MM-DD");
    const hasta = req.query.hasta || dayjs().endOf("month").format("YYYY-MM-DD");
    const sedeId = Number(req.query.sedeId) || 1;
    const sedeNombre = await nombreSede(sedeId);

    const [rows] = await pool.query(
      `SELECT pe.Fecha, pe.Monto, pe.Descripcion, pe.Estado,
              CONCAT_WS(' ',p.Primer_nombre,p.Segundo_nombre,p.Primer_apellido,p.Segundo_apellido) AS alumno
         FROM pagos_examen pe
         JOIN personas_pagos_examen ppe ON ppe.Pagos_examen_idPagos_examen = pe.idPagos_examen
         JOIN personas p ON p.idPersonas = ppe.Personas_idPersonas
        WHERE pe.Fecha BETWEEN ? AND ? AND p.Sedes_idSedes = ?
        ORDER BY pe.Fecha DESC, p.Primer_nombre`,
      [desde, hasta, sedeId]
    );

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `inline; filename="examenes_${sedeId}_${desde}_a_${hasta}.pdf"`);

    const doc = new PDFDocument({ margin: 36, size: "A4" });
    doc.pipe(res);
    pdfHeader(doc, "Reporte de Exámenes", `Sede: ${sedeNombre} — ${dayjs(desde).format("DD/MM/YYYY")} a ${dayjs(hasta).format("DD/MM/YYYY")}`);

    let y = doc.y + 10;
    row4(doc, y, "Fecha", "Alumno", "Monto", "Estado");
    y += 12;
    doc.moveTo(50, y).lineTo(560, y).strokeColor("#999").stroke();
    y += 8;

    rows.forEach((r) => {
      if (y > 760) { doc.addPage(); y = 60; }
      row4(
        doc,
        y,
        dayjs(r.Fecha).format("DD/MM/YYYY"),
        clean(r.alumno) + (r.Descripcion ? ` — ${clean(r.Descripcion)}` : ""),
        money(r.Monto),
        r.Estado ? "Pagado" : "Pendiente"
      );
      y += 16;
    });

    doc.end();
  } catch (e) {
    console.error(e);
    res.status(500).send("Error PDF exámenes");
  }
});

/* =========================================================
   PLAYERAS (listar + registrar + resumen + PDF)
========================================================= */
router.get("/playeras", async (req, res) => {
  try {
    const desde = req.query.desde || dayjs().startOf("month").format("YYYY-MM-DD");
    const hasta = req.query.hasta || dayjs().endOf("month").format("YYYY-MM-DD");
    const sedeId = Number(req.query.sedeId) || 1;

    const [rows] = await pool.query(
      `SELECT pg.idPagos_playera AS idPago, pg.Fecha, pg.Monto, pg.Cantidad, pg.Estado,
              per.idPersonas, CONCAT_WS(' ',per.Primer_nombre,per.Segundo_nombre,per.Primer_apellido,per.Segundo_apellido) AS alumno,
              pl.idPlayeras, pl.Descripcion, tl.Medida
         FROM pagos_playera pg
         JOIN personas per ON per.idPersonas = pg.Personas_idPersonas
         JOIN playeras pl  ON pl.idPlayeras  = pg.Playeras_idPlayeras
         JOIN talla_letra tl ON tl.idTalla_Letra = pl.Talla_Letra_idTalla_Letra
        WHERE pg.Fecha BETWEEN ? AND ? AND per.Sedes_idSedes = ?
        ORDER BY pg.Fecha ASC, per.Primer_nombre, per.Primer_apellido`,
      [desde, hasta, sedeId]
    );

    res.json({ ok: true, data: rows.map((r) => ({ ...r, alumno: clean(r.alumno) })) });
  } catch (e) {
    console.error(e);
    res.status(500).json({ ok: false, msg: "Error listando playeras" });
  }
});

/* Registrar playera (monto libre, modelo+talla desde idPlayera, cantidad) */
router.post("/playeras/registrar", async (req, res) => {
  try {
    const { personaId, fecha, idPlayera, cantidad, estado, monto } = req.body || {};
    if (!personaId || !fecha || !idPlayera || !monto)
      return res.status(400).json({ ok: false, msg: "Datos incompletos" });

    await pool.query(
      `INSERT INTO pagos_playera (Personas_idPersonas, Playeras_idPlayeras, Fecha, Monto, Cantidad, Estado)
       VALUES (?,?,?,?,?,?)`,
      [Number(personaId), Number(idPlayera), fecha, Number(monto), Number(cantidad || 1), Number(estado ?? 1)]
    );
    res.json({ ok: true, msg: "Pago de playera registrado" });
  } catch (e) {
    console.error(e);
    res.status(500).json({ ok: false, msg: "Error registrando playera" });
  }
});

router.get("/playeras/pdf", async (req, res) => {
  try {
    const desde = req.query.desde || dayjs().startOf("month").format("YYYY-MM-DD");
    const hasta = req.query.hasta || dayjs().endOf("month").format("YYYY-MM-DD");
    const sedeId = Number(req.query.sedeId) || 1;
    const sedeNombre = await nombreSede(sedeId);

    const [rows] = await pool.query(
      `SELECT pg.Fecha, pg.Monto, pg.Cantidad, pg.Estado,
              CONCAT_WS(' ', per.Primer_nombre, per.Segundo_nombre, per.Primer_apellido, per.Segundo_apellido) AS alumno,
              pl.Descripcion, tl.Medida
         FROM pagos_playera pg
         JOIN personas per    ON per.idPersonas = pg.Personas_idPersonas
         JOIN playeras  pl    ON pl.idPlayeras  = pg.Playeras_idPlayeras
         JOIN talla_letra tl  ON tl.idTalla_Letra = pl.Talla_Letra_idTalla_Letra
        WHERE pg.Fecha BETWEEN ? AND ? AND per.Sedes_idSedes = ?
        ORDER BY pg.Fecha ASC, per.Primer_nombre, per.Primer_apellido`,
      [desde, hasta, sedeId]
    );

    const totalCantidad = rows.reduce((a, r) => a + Number(r.Cantidad || 1), 0);
    const totalMonto = rows.reduce((a, r) => a + Number(r.Monto || 0) * Number(r.Cantidad || 1), 0);

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `inline; filename="playeras_${sedeId}_${desde}_a_${hasta}.pdf"`);

    const doc = new PDFDocument({ margin: 36, size: "A4" });
    doc.pipe(res);
    pdfHeader(doc, "Reporte de Playeras", `Sede: ${sedeNombre} — ${dayjs(desde).format("DD/MM/YYYY")} a ${dayjs(hasta).format("DD/MM/YYYY")}`);

    let y = doc.y + 10;
    row7(doc, y, "Fecha","Alumno","Modelo","Talla","Cant.","Monto","Est");
    y += 12;
    doc.moveTo(46, y).lineTo(560, y).strokeColor("#999").stroke();
    y += 8;

    rows.forEach((r) => {
      if (y > 760) { doc.addPage(); y = 60; }
      row7(
        doc,
        y,
        dayjs(r.Fecha).format("DD/MM/YYYY"),
        clean(r.alumno),
        clean(r.Descripcion || "-"),
        String(r.Medida || "-"),
        String(Number(r.Cantidad || 1)),
        money(r.Monto),
        r.Estado ? "✓" : "—"
      );
      y += 16;
    });

    doc.moveDown(1.0);
    doc.fontSize(12).text(`Total playeras: ${totalCantidad}`);
    doc.fontSize(12).text(`Total monto: ${money(totalMonto)}`);

    doc.end();
  } catch (e) {
    console.error(e);
    res.status(500).send("Error PDF playeras");
  }
});

/* =========================================================
   UNIFORMES (listar + registrar con uniform_modelo)
========================================================= */
router.get("/uniformes", async (req, res) => {
  try {
    const desde = req.query.desde || dayjs().startOf("month").format("YYYY-MM-DD");
    const hasta = req.query.hasta || dayjs().endOf("month").format("YYYY-MM-DD");
    const sedeId = Number(req.query.sedeId) || 1;

    const [rows] = await pool.query(
      `SELECT u.idPagos_uniforme AS idPago, u.Fecha, u.Monto, u.Detalle, u.Estado,
              p.idPersonas, CONCAT_WS(' ',p.Primer_nombre,p.Segundo_nombre,p.Primer_apellido,p.Segundo_apellido) AS alumno
         FROM pagos_uniforme u
         JOIN personas p ON p.idPersonas = u.Personas_idPersonas
        WHERE u.Fecha BETWEEN ? AND ? AND p.Sedes_idSedes=?
        ORDER BY u.Fecha DESC, p.Primer_nombre`,
      [desde, hasta, sedeId]
    );

    res.json({ ok: true, data: rows.map((r) => ({ ...r, alumno: clean(r.alumno) })) });
  } catch (e) {
    console.error(e);
    res.status(500).json({ ok: false, msg: "Error listando uniformes" });
  }
});

/* Registrar uniforme con uniform_modelo:
   - personaId, fecha, monto, estado
   - modeloId (de uniform_modelo) obligatorio
   - tallaLetraId (opcional)
   - detalle libre (opcional) => se concatena
*/
router.post("/uniformes/registrar", async (req, res) => {
  try {
    const { personaId, fecha, monto, estado, modeloId, tallaLetraId, detalle } = req.body || {};
    if (!personaId || !fecha || !monto || !modeloId) return res.status(400).json({ ok: false, msg: "Datos incompletos" });

    // Traer nombre del modelo
    const [[um]] = await pool.query(
      `SELECT Nombre FROM uniform_modelo WHERE idUniformModelo=? LIMIT 1`,
      [Number(modeloId)]
    );
    let texto = um?.Nombre ? `Modelo: ${clean(um.Nombre)}` : "";

    if (tallaLetraId) {
      const [[tl]] = await pool.query(`SELECT Medida FROM talla_letra WHERE idTalla_Letra=?`, [Number(tallaLetraId)]);
      if (tl) texto += (texto ? " | " : "") + `Talla: ${clean(tl.Medida || "")}`;
    }
    if (detalle) {
      texto += (texto ? " | " : "") + clean(detalle);
    }

    await pool.query(
      `INSERT INTO pagos_uniforme (Personas_idPersonas, Fecha, Monto, Detalle, Estado)
       VALUES (?,?,?,?,?)`,
      [Number(personaId), fecha, Number(monto), texto || null, Number(estado ?? 1)]
    );
    res.json({ ok: true, msg: "Pago de uniforme registrado" });
  } catch (e) {
    console.error(e);
    res.status(500).json({ ok: false, msg: "Error registrando uniforme" });
  }
});

/* =========================================================
   RESUMEN GENERAL (por sede, rango) + PDF + CSV
========================================================= */
router.get("/resumen", async (req, res) => {
  try {
    const sedeId = Number(req.query.sedeId) || 1;
    const desde = req.query.desde || dayjs().startOf("year").format("YYYY-MM-DD");
    const hasta = req.query.hasta || dayjs().endOf("year").format("YYYY-MM-DD");

    // Alumnos de la sede
    const alumnos = await alumnosPorSede(sedeId);
    if (!alumnos.length) return res.json({ ok: true, data: { alumnos: [], totales: { pagado: 0, pendiente: 0 } } });

    const ids = alumnos.map((a) => a.idPersonas);

    // Mensualidad
    const [mens] = await pool.query(
      `SELECT ppm.Personas_idPersonas personaId, pm.Monto, pm.Estado, pm.Fecha_pago fecha
         FROM personas_pagos_mensualidad ppm
         JOIN pagos_mensualidad pm ON pm.idPagos=ppm.Pagos_mensualidad_idPagos
        WHERE pm.Fecha_pago BETWEEN ? AND ? AND ppm.Personas_idPersonas IN (${ids.map(()=>"?").join(",")})`,
      [desde, hasta, ...ids]
    );
    // Exámenes
    const [ex] = await pool.query(
      `SELECT ppe.Personas_idPersonas personaId, pe.Monto, pe.Estado, pe.Fecha fecha
         FROM personas_pagos_examen ppe
         JOIN pagos_examen pe ON pe.idPagos_examen=ppe.Pagos_examen_idPagos_examen
        WHERE pe.Fecha BETWEEN ? AND ? AND ppe.Personas_idPersonas IN (${ids.map(()=>"?").join(",")})`,
      [desde, hasta, ...ids]
    );
    // Playeras
    const [pl] = await pool.query(
      `SELECT pg.Personas_idPersonas personaId, (pg.Monto*pg.Cantidad) Monto, pg.Estado, pg.Fecha fecha
         FROM pagos_playera pg
        WHERE pg.Fecha BETWEEN ? AND ? AND pg.Personas_idPersonas IN (${ids.map(()=>"?").join(",")})`,
      [desde, hasta, ...ids]
    );
    // Uniformes
    const [un] = await pool.query(
      `SELECT u.Personas_idPersonas personaId, u.Monto, u.Estado, u.Fecha fecha
         FROM pagos_uniforme u
        WHERE u.Fecha BETWEEN ? AND ? AND u.Personas_idPersonas IN (${ids.map(()=>"?").join(",")})`,
      [desde, hasta, ...ids]
    );

    const porAlumno = new Map(alumnos.map((a) => [a.idPersonas, { id: a.idPersonas, alumno: a.alumno, pagado: 0, pendiente: 0 }]));
    const acum = (arr) => arr.forEach((r) => {
      const it = porAlumno.get(r.personaId);
      if (!it) return;
      if (Number(r.Estado) === 1) it.pagado += Number(r.Monto || 0);
      else it.pendiente += Number(r.Monto || 0);
    });

    acum(mens); acum(ex); acum(pl); acum(un);
    const lista = Array.from(porAlumno.values()).map((x) => ({ ...x, total: x.pagado + x.pendiente }));
    const totales = lista.reduce((a, r) => ({ pagado: a.pagado + r.pagado, pendiente: a.pendiente + r.pendiente }), { pagado: 0, pendiente: 0 });

    res.json({ ok: true, data: { alumnos: lista, totales, desde, hasta, sede: await nombreSede(sedeId) } });
  } catch (e) {
    console.error(e);
    res.status(500).json({ ok: false, msg: "Error en resumen" });
  }
});

/* PDF Resumen General */
router.get("/resumen/pdf", async (req, res) => {
  try {
    const sedeId = Number(req.query.sedeId) || 1;
    const desde = req.query.desde || dayjs().startOf("year").format("YYYY-MM-DD");
    const hasta = req.query.hasta || dayjs().endOf("year").format("YYYY-MM-DD");

    const j = await (await fetchLikeResumen(sedeId, desde, hasta)).json();
    if (!j.ok) return res.status(400).send("No hay datos");

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `inline; filename="resumen_general_${sedeId}_${desde}_a_${hasta}.pdf"`);

    const doc = new PDFDocument({ margin: 36 });
    doc.pipe(res);
    pdfHeader(doc, "Resumen General de Pagos", `Sede: ${j.data.sede} — ${dayjs(desde).format("DD/MM/YYYY")} a ${dayjs(hasta).format("DD/MM/YYYY")}`);

    // Cabecera
    let y = doc.y + 10;
    row4(doc, y, "Alumno", "Pagado", "Pendiente", "Total");
    y += 12; doc.moveTo(50, y).lineTo(560, y).strokeColor("#999").stroke(); y += 8;

    j.data.alumnos.forEach((r) => {
      if (y > 760) { doc.addPage(); y = 60; }
      row4(doc, y, clean(r.alumno), money(r.pagado), money(r.pendiente), money(r.total));
      y += 16;
    });

    doc.moveDown(1.0);
    doc.fontSize(12).text(`Total Pagado: ${money(j.data.totales.pagado)}`);
    doc.fontSize(12).text(`Total Pendiente: ${money(j.data.totales.pendiente)}`);

    doc.end();
  } catch (e) {
    console.error(e);
    res.status(500).send("Error PDF resumen general");
  }
});

/* CSV Resumen General */
router.get("/resumen/csv", async (req, res) => {
  try {
    const sedeId = Number(req.query.sedeId) || 1;
    const desde = req.query.desde || dayjs().startOf("year").format("YYYY-MM-DD");
    const hasta = req.query.hasta || dayjs().endOf("year").format("YYYY-MM-DD");

    const j = await (await fetchLikeResumen(sedeId, desde, hasta)).json();
    if (!j.ok) return res.status(400).send("No hay datos");

    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="resumen_${sedeId}_${desde}_a_${hasta}.csv"`);

    const lines = [
      "Alumno,Pagado,Pendiente,Total",
      ...j.data.alumnos.map((r) =>
        `"${r.alumno.replace(/"/g, '""')}",${r.pagado.toFixed(2)},${r.pendiente.toFixed(2)},${r.total.toFixed(2)}`
      ),
      `Totales,${j.data.totales.pagado.toFixed(2)},${j.data.totales.pendiente.toFixed(2)},${(j.data.totales.pagado + j.data.totales.pendiente).toFixed(2)}`
    ];
    res.send(lines.join("\n"));
  } catch (e) {
    console.error(e);
    res.status(500).send("Error CSV");
  }
});

async function fetchLikeResumen(sedeId, desde, hasta) {
  return {
    json: async () => {
      try {
        const alumnos = await alumnosPorSede(sedeId);
        if (!alumnos.length) {
          return { ok: true, data: { alumnos: [], totales: { pagado: 0, pendiente: 0 }, sede: await nombreSede(sedeId), desde, hasta } };
        }
        const ids = alumnos.map((a) => a.idPersonas);

        const [mens] = await pool.query(
          `SELECT ppm.Personas_idPersonas personaId, pm.Monto, pm.Estado
             FROM personas_pagos_mensualidad ppm
             JOIN pagos_mensualidad pm ON pm.idPagos=ppm.Pagos_mensualidad_idPagos
            WHERE pm.Fecha_pago BETWEEN ? AND ? AND ppm.Personas_idPersonas IN (${ids.map(()=>"?").join(",")})`,
          [desde, hasta, ...ids]
        );
        const [ex] = await pool.query(
          `SELECT ppe.Personas_idPersonas personaId, pe.Monto, pe.Estado
             FROM personas_pagos_examen ppe
             JOIN pagos_examen pe ON pe.idPagos_examen=ppe.Pagos_examen_idPagos_examen
            WHERE pe.Fecha BETWEEN ? AND ? AND ppe.Personas_idPersonas IN (${ids.map(()=>"?").join(",")})`,
          [desde, hasta, ...ids]
        );
        const [pl] = await pool.query(
          `SELECT pg.Personas_idPersonas personaId, (pg.Monto*pg.Cantidad) Monto, pg.Estado
             FROM pagos_playera pg
            WHERE pg.Fecha BETWEEN ? AND ? AND pg.Personas_idPersonas IN (${ids.map(()=>"?").join(",")})`,
          [desde, hasta, ...ids]
        );
        const [un] = await pool.query(
          `SELECT u.Personas_idPersonas personaId, u.Monto, u.Estado
             FROM pagos_uniforme u
            WHERE u.Fecha BETWEEN ? AND ? AND u.Personas_idPersonas IN (${ids.map(()=>"?").join(",")})`,
          [desde, hasta, ...ids]
        );

        const porAlumno = new Map(alumnos.map((a) => [a.idPersonas, { id: a.idPersonas, alumno: a.alumno, pagado: 0, pendiente: 0 }]));
        const acum = (arr) => arr.forEach((r) => {
          const it = porAlumno.get(r.personaId);
          if (!it) return;
          if (Number(r.Estado) === 1) it.pagado += Number(r.Monto || 0);
          else it.pendiente += Number(r.Monto || 0);
        });
        acum(mens); acum(ex); acum(pl); acum(un);

        const lista = Array.from(porAlumno.values()).map((x) => ({ ...x, total: x.pagado + x.pendiente }));
        const totales = lista.reduce((a, r) => ({ pagado: a.pagado + r.pagado, pendiente: a.pendiente + r.pendiente }), { pagado: 0, pendiente: 0 });

        return { ok: true, data: { alumnos: lista, totales, sede: await nombreSede(sedeId), desde, hasta } };
      } catch (e) {
        console.error(e);
        return { ok: false, msg: "Error" };
      }
    }
  };
}

export default router;
