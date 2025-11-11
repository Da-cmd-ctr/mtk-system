import { API_BASE } from "./api.js";

const token = localStorage.getItem("mtk_token");
const user  = JSON.parse(localStorage.getItem("mtk_user") || "{}");
if (!token) window.location.href = "./login.html";

// Header (top derecho)
const uinfo = document.getElementById("userInfo");
if (uinfo) uinfo.textContent = `${user.nickname || user.email} | ${user.rol || "-"}`;
const wname = document.getElementById("welcomeName");
if (wname) wname.textContent = user.nickname || user.email;
const btnLogout = document.getElementById("btnLogout");
if (btnLogout) btnLogout.addEventListener("click", () => {
  localStorage.removeItem("mtk_token");
  localStorage.removeItem("mtk_user");
  window.location.href = "./login.html";
});

// Roles
const isAdmin = user.rol === "Administrador";
const isSec   = user.rol === "Secretaria";
const isSensei= !isAdmin && !isSec;

// Menú
const baseMod = [
  { id:"usuarios",  label:"Usuarios",     icon:"bi-people-fill",       section:"menu"       , show:isAdmin },
  { id:"alumnos",   label:"Alumnos",      icon:"bi-person-lines-fill", section:"menu"       , show:isAdmin || isSec || isSensei },
  { id:"asistencia",label:"Asistencia",   icon:"bi-check2-square",     section:"menu"       , show:isAdmin || isSec || isSensei },

  { id:"pagos",     label:"Pagos",        icon:"bi-cash-coin",         section:"pagos"      , show:isAdmin || isSec },
  { id:"calendario",label:"Calendario",   icon:"bi-calendar-event",    section:"actividades", show:isAdmin || isSec || isSensei },
  { id:"notificaciones", label:"Notificaciones", icon:"bi-bell-fill", section:"actividades", show:isAdmin || isSec || isSensei },

  { id:"torneos",   label:"Torneos",      icon:"bi-trophy-fill",       section:"rendimiento", show:isAdmin || isSec || isSensei },
  { id:"spartans",  label:"Spartans",     icon:"bi-shield-fill-check", section:"rendimiento", show:isAdmin || isSec || isSensei },
  { id:"medallero", label:"Medallero",    icon:"bi-graph-up-arrow",    section:"analisis"   , show:isAdmin || isSec },

  { id:"perfil",    label:"Mi Perfil",    icon:"bi-person-circle",     section:"menu"       , show:true }
];

const containers = {
  menu: document.getElementById("menu"),
  pagos: document.getElementById("menu-pagos"),
  actividades: document.getElementById("menu-actividades"),
  rendimiento: document.getElementById("menu-rendimiento"),
  analisis: document.getElementById("menu-analisis")
};

baseMod.filter(m => m.show).forEach(m => {
  const ul = containers[m.section] || containers.menu;
  if (!ul) return;
  const li = document.createElement("li");
  li.className = "nav-item";
  li.innerHTML = `
    <a href="#" class="nav-link d-flex align-items-center gap-2" data-mod="${m.id}">
      <i class="bi ${m.icon}"></i><span>${m.label}</span>
    </a>`;
  ul.appendChild(li);
});

function activateLink(a){
  document.querySelectorAll(".nav .nav-link").forEach(x => x.classList.remove("active"));
  a.classList.add("active");
}

function renderModulo(mod){
  if (mod === "usuarios" && !isAdmin){
    document.getElementById("content").innerHTML = `<div class="alert alert-warning m-0">No autorizado</div>`;
    return;
  }
  if (mod === "asistencia") return renderAsistencia();
  if (mod === "pagos") return renderPagos();
  if (mod === "usuarios") return renderUsuarios();
  if (mod === "alumnos") return renderAlumnos();
  if (mod === "perfil") return renderPerfil();
  if (mod === "calendario") return renderCalendario();
  if (mod === "notificaciones") return renderNotificaciones();
  if (mod === "spartans") return renderSpartans();
  if (mod === "torneos") return renderTorneos();
  if (mod === "medallero") return renderMedallero();



  const desc = {
    alumnos: "Gestión de alumnos con filtros (edad, horario, cinta, programa).",
    asistencia: "Asistencia con switch 3 estados (verde/amarillo/rojo), historial y PDF.",
    pagos: "Mensualidades (no Antigua), uniformes, playeras, exámenes. Reportes en PDF.",
    torneos: "Gestión de torneos y rendimiento.",
    spartans: "Equipo de competencia (asistencia y planificación propios).",
    calendario: "Planificación y actividades.",
    notificaciones: "Envía notificaciones a senseis por sede o general.",
    medallero: "Resultados WKC/WAKO (Spartans y MTK).",
    usuarios: "Creación/roles/permisos (solo Admin).",
    perfil: "Perfil del usuario con foto."
  }[mod] || "Módulo";

  document.getElementById("content").innerHTML = `
    <div class="d-flex justify-content-between align-items-center mb-3">
      <h4 class="mb-0 text-capitalize">${mod}</h4>
    </div>
    <div class="border-bottom mb-3"></div>
    <p>${desc}</p>
    <div class="alert alert-info">Ta pendiente</div>
  `;
}

async function renderAsistencia() {
  // ===== Utils =====
  const byId = (id) => document.getElementById(id);
  const esc = (s = "") =>
    String(s).replace(/[&<>"']/g, (m) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[
        m
      ])
    );
  const headersAuth = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${localStorage.getItem("mtk_token") || ""}`,
  };
  const HOY = new Date().toISOString().slice(0, 10);

  // ===== Estado =====
  let currentHorarioId = null;
  let pending = new Map();
  let modalHist = null;
  let sedesCache = [];

  const ensureModalHist = () =>
    (modalHist ||= new bootstrap.Modal(byId("asHistModal")));

  // ===== Layout principal =====
  document.getElementById("content").innerHTML = `
    <div class="d-flex flex-wrap align-items-end gap-2 mb-3">
      <div>
        <label class="form-label small m-0">Sede</label>
        <select id="asSede" class="form-select form-select-sm" style="min-width:260px"></select>
      </div>
      <div>
        <label class="form-label small m-0">Fecha</label>
        <input id="asFecha" type="date" class="form-control form-control-sm" value="${HOY}">
      </div>
      <div>
        <label class="form-label small m-0">Horario</label>
        <select id="asHorario" class="form-select form-select-sm" style="min-width:260px">
          <option value="">— Sin horarios —</option>
        </select>
      </div>

      <div class="ms-auto d-flex flex-wrap gap-2">
        <button id="btnResumen" class="btn btn-outline-secondary btn-sm">
          <i class="bi bi-percent"></i> Resumen
        </button>
        <button id="btnResumenPdf" class="btn btn-outline-dark btn-sm" disabled>
          <i class="bi bi-filetype-pdf"></i> Resumen PDF
        </button>
        <button id="btnPdf" class="btn btn-danger btn-sm" disabled>
          <i class="bi bi-filetype-pdf"></i> Pase PDF
        </button>
        <button id="btnUndo" class="btn btn-outline-warning btn-sm" disabled>
          <i class="bi bi-arrow-counterclockwise"></i> Deshacer
        </button>
        <button id="btnSave" class="btn btn-success btn-sm" disabled>
          <i class="bi bi-save2-fill"></i> Guardar
        </button>
      </div>
    </div>

    <div class="small text-muted mb-2" id="pendingInfo">Sin cambios pendientes.</div>

    <div class="table-responsive">
      <table class="table table-sm align-middle">
        <thead class="table-light">
          <tr>
            <th style="width:56px;">#</th>
            <th>Alumno</th>
            <th style="width:260px;">Estado</th>
            <th style="width:280px;">Observaciones</th>
            <th style="width:120px;">Historial</th>
          </tr>
        </thead>
        <tbody id="asBody">
          <tr><td colspan="5" class="text-center text-muted">—</td></tr>
        </tbody>
      </table>
    </div>

    <div id="asResumen" class="mt-3"></div>

    <!-- Modal Historial -->
    <div class="modal fade" id="asHistModal" tabindex="-1">
      <div class="modal-dialog modal-lg modal-dialog-scrollable">
        <div class="modal-content">
          <div class="modal-header bg-info text-white py-2">
            <h6 class="modal-title" id="histTitle">Historial del Alumno</h6>
            <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal"></button>
          </div>
          <div class="modal-body">
            <div id="asHistBody" class="small"></div>
          </div>
          <div class="modal-footer py-2">
            <a id="btnHistPdf" class="btn btn-sm btn-outline-dark" target="_blank">
              <i class="bi bi-filetype-pdf"></i> Exportar PDF
            </a>
            <button class="btn btn-outline-secondary btn-sm" data-bs-dismiss="modal">Cerrar</button>
          </div>
        </div>
      </div>
    </div>
  `;

  // ===== Eventos topbar =====
  byId("asSede").onchange = loadHorarios;
  byId("asFecha").onchange = loadHorarios;
  byId("asHorario").onchange = () => {
    currentHorarioId = byId("asHorario").value || null;
    reloadAlumnos();
  };
  byId("btnSave").onclick = onSaveAll;
  byId("btnUndo").onclick = () => reloadAlumnos();
  byId("btnResumen").onclick = onResumenClick;
  byId("btnResumenPdf").onclick = onResumenPdf;
  byId("btnPdf").onclick = onPasePdf;

  // ===== Helpers UI =====
  function setPending(personaId, estado, observaciones) {
    pending.set(String(personaId), {
      estado: Number(estado),
      observaciones: observaciones || "",
    });
    updatePendingUI();
  }
  function clearPending() {
    pending.clear();
    updatePendingUI();
  }
  function updatePendingUI() {
    const q = pending.size;
    byId("pendingInfo").textContent =
      q > 0 ? `${q} cambio(s) sin guardar.` : "Sin cambios pendientes.";
    const hasHorario = !!currentHorarioId;
    byId("btnSave").disabled = q === 0;
    byId("btnUndo").disabled = q === 0;
    byId("btnPdf").disabled = !hasHorario;
    byId("btnResumenPdf").disabled = !hasHorario;
  }

  // ===== Carga de sedes desde catálogos =====
  async function loadSedes() {
    try {
      const j = await fetch(`${API_BASE}/alumnos/catalogos`, {
        headers: headersAuth,
      }).then((r) => r.json());
      sedesCache = j?.data?.sedes || [];
      if (!sedesCache.length) {
        byId("asSede").innerHTML = `<option value="">(sin sedes)</option>`;
        return;
      }
      byId("asSede").innerHTML = sedesCache
        .map((s) => `<option value="${s.idSedes}">${esc(s.Nombre)}</option>`)
        .join("");
      byId("asSede").value = sedesCache[0].idSedes;
      await loadHorarios();
    } catch (err) {
      console.error("Error cargando sedes:", err);
      alert("No se pudieron cargar sedes.");
    }
  }

  // ===== Carga de horarios por sede+fecha =====
  async function loadHorarios() {
    clearPending();
    byId("asBody").innerHTML = `<tr><td colspan="5" class="text-center text-muted">—</td></tr>`;
    byId("asResumen").innerHTML = "";
    const sedeId = byId("asSede").value;
    const fecha = byId("asFecha").value;
    const sel = byId("asHorario");
    sel.innerHTML = `<option value="">Cargando...</option>`;
    try {
      const j = await fetch(
        `${API_BASE}/asistencia/horarios?sedeId=${encodeURIComponent(
          sedeId
        )}&fecha=${encodeURIComponent(fecha)}`,
        { headers: headersAuth }
      ).then((r) => r.json());
      const ops = j.ok ? j.data || [] : [];
      if (!ops.length) {
        sel.innerHTML = `<option value="">— Sin horarios —</option>`;
        currentHorarioId = null;
        updatePendingUI();
        return;
      }
      sel.innerHTML = ops
        .map((o) => `<option value="${o.id}">${esc(o.label)}</option>`)
        .join("");
      currentHorarioId = String(ops[0].id);
      sel.value = currentHorarioId;
      reloadAlumnos();
    } catch (err) {
      console.error("Error cargando horarios:", err);
      sel.innerHTML = `<option value="">— Error —</option>`;
      currentHorarioId = null;
      updatePendingUI();
    }
  }

  // ===== Carga de alumnos asignados al horario =====
  async function reloadAlumnos() {
    clearPending();
    const sedeId = byId("asSede").value;
    const fecha = byId("asFecha").value;
    const horarioId = currentHorarioId;
    const tb = byId("asBody");

    if (!horarioId) {
      tb.innerHTML = `<tr><td colspan="5" class="text-center text-muted">Selecciona un horario</td></tr>`;
      updatePendingUI();
      return;
    }

    try {
      const j = await fetch(
        `${API_BASE}/asistencia/alumnos?sedeId=${encodeURIComponent(
          sedeId
        )}&fecha=${encodeURIComponent(fecha)}&horarioId=${encodeURIComponent(
          horarioId
        )}`,
        { headers: headersAuth }
      ).then((r) => r.json());

      const rows = j.ok && Array.isArray(j.data) ? j.data : [];
      if (!rows.length) {
        tb.innerHTML = `<tr><td colspan="5" class="text-center text-muted">No hay alumnos asignados a este horario en esta sede.</td></tr>`;
        updatePendingUI();
        return;
      }

      tb.innerHTML = rows
        .map((r, i) => {
          const estadoNum = Number(r.estadoId || 3); // default: Faltó
          const obs = r.Observaciones || "";
          return `
            <tr data-persona="${r.idPersonas}">
              <td>${i + 1}</td>
              <td>${esc(r.alumno)}</td>
              <td>
                <div class="btn-group w-100" role="group" aria-label="Estado asistencia">
                  <button class="btn btn-sm btn-outline-success state-opt ${
                    estadoNum === 1 ? "active" : ""
                  }" data-state="1" title="Asistió"><i class="bi bi-check2-circle"></i></button>
                  <button class="btn btn-sm btn-outline-warning state-opt ${
                    estadoNum === 2 ? "active" : ""
                  }" data-state="2" title="Justificado"><i class="bi bi-exclamation-circle"></i></button>
                  <button class="btn btn-sm btn-outline-danger state-opt ${
                    estadoNum === 3 ? "active" : ""
                  }" data-state="3" title="Faltó"><i class="bi bi-x-circle"></i></button>
                </div>
              </td>
              <td>
                <input type="text" class="form-control form-control-sm obs-input" placeholder="Nota / reporte (opcional)" value="${esc(
                  obs
                )}">
              </td>
              <td>
                <button class="btn btn-sm btn-outline-info" data-act="hist" data-id="${
                  r.idPersonas
                }"><i class="bi bi-clock-history"></i> Ver</button>
              </td>
            </tr>`;
        })
        .join("");

      // Eventos por fila
      tb.querySelectorAll(".state-opt").forEach((btn) => {
        btn.addEventListener("click", () => {
          const tr = btn.closest("tr");
          tr.querySelectorAll(".state-opt").forEach((b) =>
            b.classList.remove("active")
          );
          btn.classList.add("active");
          const personaId = tr.getAttribute("data-persona");
          const estado = Number(btn.dataset.state);
          const obs = tr.querySelector(".obs-input").value || "";
          setPending(personaId, estado, obs);
        });
      });
      tb.querySelectorAll(".obs-input").forEach((inp) => {
        inp.addEventListener("input", () => {
          const tr = inp.closest("tr");
          const personaId = tr.getAttribute("data-persona");
          const active = tr.querySelector(".state-opt.active");
          const estado = active ? Number(active.dataset.state) : 3;
          setPending(personaId, estado, inp.value || "");
        });
      });
      tb.querySelectorAll("button[data-act='hist']").forEach((btn) => {
        btn.onclick = () => openHist(Number(btn.dataset.id));
      });

      updatePendingUI();
    } catch (err) {
      console.error("Error cargando alumnos:", err);
      alert("No se pudieron cargar los alumnos.");
      tb.innerHTML = `<tr><td colspan="5" class="text-center text-danger">Error al cargar alumnos</td></tr>`;
      updatePendingUI();
    }
  }

  // ===== Guardar múltiple =====
  async function onSaveAll() {
    const sedeId = Number(byId("asSede").value);
    const fecha = byId("asFecha").value;
    const horarioId = Number(currentHorarioId);
    if (!horarioId || pending.size === 0) return;

    const items = Array.from(pending.entries()).map(([personaId, v]) => ({
      personaId: Number(personaId),
      estado: Number(v.estado),
      observaciones: v.observaciones || "",
    }));

    try {
      const r = await fetch(`${API_BASE}/asistencia/marcar-multiple`, {
        method: "POST",
        headers: headersAuth,
        body: JSON.stringify({ sedeId, fecha, horarioId, items }),
      });
      const j = await r.json();
      if (!j.ok) {
        alert(j.msg || "Error al guardar asistencia");
        return;
      }
      clearPending();
      reloadAlumnos();
    } catch (err) {
      console.error("Error al guardar:", err);
      alert("Error guardando asistencia");
    }
  }

  // ===== Resumen (JSON) =====
  async function onResumenClick() {
    const sedeId = byId("asSede").value;
    const fecha = byId("asFecha").value;
    const horarioId = currentHorarioId || "";

    try {
      const r = await fetch(
        `${API_BASE}/asistencia/resumen?sedeId=${encodeURIComponent(
          sedeId
        )}&desde=${encodeURIComponent(fecha)}&hasta=${encodeURIComponent(
          fecha
        )}&horarioId=${encodeURIComponent(horarioId)}`,
        { headers: headersAuth }
      );
      const j = await r.json();
      if (!j.ok) {
        alert(j.msg || "Error obteniendo resumen");
        return;
      }
      const s = j.data || [];
      const total = j.total || 0;
      const pct = (id) =>
        s.find((x) => Number(x.estadoId) === id)?.porcentaje || 0;

      byId("asResumen").innerHTML = `
        <div class="card p-3">
          <div class="row g-2">
            <div class="col-12 col-md-3"><div class="alert alert-success  m-0">Asistió: ${pct(
              1
            )}%</div></div>
            <div class="col-12 col-md-3"><div class="alert alert-warning  m-0">Justificado: ${pct(
              2
            )}%</div></div>
            <div class="col-12 col-md-3"><div class="alert alert-danger   m-0">Faltó: ${pct(
              3
            )}%</div></div>
            <div class="col-12 col-md-3"><div class="alert alert-secondary m-0">Total marcadas: ${total}</div></div>
          </div>
        </div>`;
    } catch (err) {
      console.error("Error resumen:", err);
      alert("No se pudo generar el resumen.");
    }
  }

  // ===== Resumen PDF =====
  function onResumenPdf() {
    const sedeId = byId("asSede").value;
    const fecha = byId("asFecha").value;
    const horarioId = currentHorarioId;
    if (!horarioId) return;
    const url = `${API_BASE}/asistencia/resumen-pdf?sedeId=${encodeURIComponent(
      sedeId
    )}&fecha=${encodeURIComponent(fecha)}&horarioId=${encodeURIComponent(
      horarioId
    )}`;
    window.open(url, "_blank");
  }

  // ===== Pase PDF =====
  function onPasePdf() {
    const sedeId = byId("asSede").value;
    const fecha = byId("asFecha").value;
    const horarioId = currentHorarioId;
    if (!horarioId) return;
    const url = `${API_BASE}/asistencia/pdf?sedeId=${encodeURIComponent(
      sedeId
    )}&fecha=${encodeURIComponent(fecha)}&horarioId=${encodeURIComponent(
      horarioId
    )}`;
    window.open(url, "_blank");
  }

  // ===== Historial por alumno + PDF =====
  async function openHist(personaId) {
    const sedeId = byId("asSede").value;
    const horarioId = currentHorarioId;

    try {
      const r = await fetch(
        `${API_BASE}/asistencia/historial?personaId=${encodeURIComponent(
          personaId
        )}&sedeId=${encodeURIComponent(
          sedeId
        )}&horarioId=${encodeURIComponent(horarioId)}`,
        { headers: headersAuth }
      );
      const j = await r.json();
      if (!j.ok) return alert(j.msg || "Error cargando historial");

      const rows = j.data || [];
      byId("histTitle").textContent = `Historial del alumno #${personaId}`;

      const div = byId("asHistBody");
      if (!rows.length) {
        div.innerHTML = `<div class="text-muted">Sin asistencias registradas para este horario/sede.</div>`;
      } else {
        div.innerHTML =
          `<ul class="list-group">` +
          rows
            .map(
              (r) => `
                <li class="list-group-item small d-flex justify-content-between align-items-start">
                  <div class="me-2">${esc(
                    `${r.Fecha} — ${r.Dia} ${String(r.Hora_inicio).slice(
                      0,
                      5
                    )}-${String(r.Hora_fin).slice(0, 5)} — ${r.Sede}`
                  )}</div>
                  <div><b>${esc(r.Estado)}</b>${
                    r.Observaciones ? " — " + esc(r.Observaciones) : ""
                  }</div>
                </li>`
            )
            .join("") +
          `</ul>`;
      }

      // Link PDF historial con los mismos filtros
      byId(
        "btnHistPdf"
      ).href = `${API_BASE}/asistencia/historial-pdf?personaId=${encodeURIComponent(
        personaId
      )}&sedeId=${encodeURIComponent(
        sedeId
      )}&horarioId=${encodeURIComponent(horarioId)}`;

      ensureModalHist().show();
    } catch (err) {
      console.error("Error historial:", err);
      alert("No se pudo cargar el historial del alumno.");
    }
  }

  // ===== Init =====
  await loadSedes();
}


function renderPagos() {
  // ==========================================================
  // Utils / Constantes
  // ==========================================================
  const byId = (id) => document.getElementById(id);
  const qs = (sel, ctx = document) => ctx.querySelector(sel);
  const qsa = (sel, ctx = document) => Array.from(ctx.querySelectorAll(sel));
  const esc = (s = "") =>
    String(s).replace(/[&<>"']/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));
  const yearNow = new Date().getFullYear();
  const SEDES_ANTIGUA = new Set([3, 4, 5]);
  const monthNames = [
    "Enero","Febrero","Marzo","Abril","Mayo","Junio",
    "Julio","Agosto","Septiembre","Octubre","Noviembre","Diciembre"
  ];
  const sDate = (d) => d.toISOString().slice(0, 10);

  // Toasts (opcionales)
  function showToast(msg, type = "info") {
    try {
      const cont = byId("toastContainer");
      if (!cont) return console.log(`[${type.toUpperCase()}] ${msg}`);
      const el = document.createElement("div");
      el.className = `toast align-items-center text-bg-${type} border-0`;
      el.role = "alert";
      el.innerHTML = `
        <div class="d-flex">
          <div class="toast-body">${esc(msg)}</div>
          <button type="button" class="btn-close btn-close-white me-2 m-auto" data-bs-dismiss="toast"></button>
        </div>`;
      cont.appendChild(el);
      const t = new bootstrap.Toast(el);
      t.show();
      el.addEventListener("hidden.bs.toast", () => el.remove());
    } catch (_e) {
      console.log(`[${type.toUpperCase()}] ${msg}`);
    }
  }

  // ==========================================================
  // Vista principal
  // ==========================================================
  document.getElementById("content").innerHTML = `
    <div class="d-flex justify-content-between align-items-center mb-3">
      <h4 class="mb-0 fw-semibold"><i class="bi bi-cash-coin text-danger"></i> Pagos</h4>
      <div class="d-flex gap-2">
        <select id="pgSede" class="form-select form-select-sm" style="min-width:260px"></select>
        <input id="pgAnio" type="number" class="form-control form-control-sm" style="width:110px" value="${yearNow}">
        <button id="pgRef" class="btn btn-sm btn-outline-secondary" title="Refrescar"><i class="bi bi-arrow-repeat"></i></button>
      </div>
    </div>

    <ul class="nav nav-tabs" id="pgTabs" role="tablist">
      <li class="nav-item"><button class="nav-link active" data-target="#paneMensualidad" type="button" role="tab">Mensualidad</button></li>
      <li class="nav-item"><button class="nav-link" data-target="#paneExamenes" type="button" role="tab">Exámenes</button></li>
      <li class="nav-item"><button class="nav-link" data-target="#panePlayeras" type="button" role="tab">Playeras</button></li>
      <li class="nav-item"><button class="nav-link" data-target="#paneUniformes" type="button" role="tab">Uniformes</button></li>
      <li class="nav-item"><button class="nav-link" data-target="#paneResumen" type="button" role="tab">Resumen</button></li>
    </ul>

    <div class="tab-content border border-top-0 p-3 bg-white shadow-sm rounded-bottom">
      <!-- =================== MENSUALIDAD =================== -->
      <div class="tab-pane fade show active" id="paneMensualidad" role="tabpanel">
        <div class="row g-3">
          <div class="col-12 col-md-3">
            <div id="mnMeses" class="list-group"></div>
          </div>
          <div class="col-12 col-md-9">
            <div class="table-responsive">
              <table class="table table-sm align-middle table-hover">
                <thead class="table-light">
                  <tr>
                    <th style="width:60px;">Id</th>
                    <th>Nombre Alumno</th>
                    <th style="width:120px;">Monto</th>
                    <th style="width:120px;">Solvente</th>
                    <th style="width:96px;">Cuenta</th>
                  </tr>
                </thead>
                <tbody id="mnBody"><tr><td colspan="5" class="text-center text-muted">Selecciona un mes…</td></tr></tbody>
              </table>
            </div>

            <div class="d-flex justify-content-between align-items-center mt-3 flex-wrap gap-2">
              <div class="small text-muted" id="mnInfoAntigua" style="display:none;">En las sedes de Antigua no se cobra mensualidad.</div>
              <div class="d-flex gap-2">
                <button id="mnPdf" class="btn btn-danger btn-sm" title="Exportar PDF del mes"><i class="bi bi-file-earmark-pdf"></i> PDF Mensual</button>
                <button id="mnUndo" class="btn btn-outline-secondary btn-sm" disabled><i class="bi bi-arrow-counterclockwise"></i> Deshacer</button>
                <button id="mnSave" class="btn btn-primary btn-sm" disabled><i class="bi bi-save2"></i> Guardar</button>
              </div>
            </div>
            <div class="small text-muted mt-2" id="mnPend">Sin cambios pendientes.</div>
          </div>
        </div>
      </div>

      <!-- =================== EXÁMENES =================== -->
      <div class="tab-pane fade" id="paneExamenes" role="tabpanel">
        <div class="row g-2 mb-2">
          <div class="col-auto"><input id="exDesde" type="date" class="form-control form-control-sm"></div>
          <div class="col-auto"><input id="exHasta" type="date" class="form-control form-control-sm"></div>
          <div class="col-auto"><button id="exRef" class="btn btn-sm btn-outline-secondary"><i class="bi bi-search"></i></button></div>
          <div class="col-auto ms-auto">
            <button id="exPdf" class="btn btn-danger btn-sm"><i class="bi bi-file-earmark-pdf"></i> PDF Exámenes</button>
          </div>
        </div>
        <div class="row g-3">
          <div class="col-12 col-lg-7">
            <div class="table-responsive">
              <table class="table table-sm align-middle">
                <thead class="table-light"><tr><th>Fecha</th><th>Alumno</th><th>Monto</th><th>Descripción</th><th>Estado</th></tr></thead>
                <tbody id="exBody"><tr><td colspan="5" class="text-center text-muted">—</td></tr></tbody>
              </table>
            </div>
          </div>
          <div class="col-12 col-lg-5">
            <div class="card border-0 shadow-sm">
              <div class="card-header fw-semibold bg-danger text-white">Registrar examen</div>
              <div class="card-body">
                <div class="row g-2">
                  <div class="col-12">
                    <label class="form-label small mb-1">Alumno</label>
                    <select id="exPersona" class="form-select form-select-sm"></select>
                  </div>
                  <div class="col-6">
                    <label class="form-label small mb-1">Fecha</label>
                    <input id="exFecha" type="date" class="form-control form-control-sm">
                  </div>
                  <div class="col-6">
                    <label class="form-label small mb-1">Monto</label>
                    <input id="exMonto" type="number" step="0.01" class="form-control form-control-sm" placeholder="Monto">
                  </div>
                  <div class="col-12">
                    <label class="form-label small mb-1">Descripción</label>
                    <input id="exDesc" class="form-control form-control-sm" placeholder="Descripción (ej. Examen a Cinta Amarilla)">
                  </div>
                  <div class="col-6">
                    <label class="form-label small mb-1">Cinta a promover (opcional)</label>
                    <select id="exCinta" class="form-select form-select-sm"></select>
                  </div>
                  <div class="col-6">
                    <div class="form-check form-switch mt-4">
                      <input class="form-check-input" type="checkbox" id="exAprobar">
                      <label class="form-check-label" for="exAprobar">Promover a esa cinta</label>
                    </div>
                  </div>
                  <div class="col-12">
                    <div class="form-check form-switch mt-1">
                      <input class="form-check-input" type="checkbox" id="exEstado" checked>
                      <label class="form-check-label" for="exEstado">Pagado</label>
                    </div>
                  </div>
                  <div class="col-12 text-end">
                    <button id="exCrear" class="btn btn-success btn-sm"><i class="bi bi-plus-circle"></i> Registrar</button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- =================== PLAYERAS =================== -->
      <div class="tab-pane fade" id="panePlayeras" role="tabpanel">
        <div class="row g-2 mb-2 align-items-end">
          <div class="col-auto">
            <label class="form-label small mb-1">Desde</label>
            <input id="plDesde" type="date" class="form-control form-control-sm">
          </div>
          <div class="col-auto">
            <label class="form-label small mb-1">Hasta</label>
            <input id="plHasta" type="date" class="form-control form-control-sm">
          </div>
          <div class="col-auto">
            <button id="plRef" class="btn btn-sm btn-outline-secondary mt-3"><i class="bi bi-search"></i></button>
          </div>
          <div class="col-auto ms-auto">
            <button id="plPdf" class="btn btn-danger btn-sm mt-3"><i class="bi bi-file-earmark-pdf"></i> PDF Playeras</button>
          </div>
        </div>

        <div class="row g-3">
          <div class="col-12 col-lg-8">
            <div class="table-responsive">
              <table class="table table-sm align-middle">
                <thead class="table-light"><tr><th>Fecha</th><th>Alumno</th><th>Playera</th><th>Talla</th><th>Cant.</th><th>Monto</th><th>Estado</th></tr></thead>
                <tbody id="plBody"><tr><td colspan="7" class="text-center text-muted">—</td></tr></tbody>
              </table>
            </div>
            <div class="d-flex justify-content-end gap-3 small">
              <div><strong>Total playeras:</strong> <span id="plTotCant">0</span></div>
              <div><strong>Total monto:</strong> <span id="plTotMonto">Q0.00</span></div>
            </div>
          </div>

          <div class="col-12 col-lg-4">
            <div class="card border-0 shadow-sm">
              <div class="card-header fw-semibold bg-danger text-white">Registrar playera</div>
              <div class="card-body">
                <div class="row g-2">
                  <div class="col-12">
                    <label class="form-label small mb-1">Alumno</label>
                    <select id="plPersona" class="form-select form-select-sm"></select>
                  </div>
                  <div class="col-6">
                    <label class="form-label small mb-1">Fecha</label>
                    <input id="plFecha" type="date" class="form-control form-control-sm">
                  </div>
                  <div class="col-6">
                    <label class="form-label small mb-1">Cantidad</label>
                    <input id="plCant" type="number" min="1" class="form-control form-control-sm" placeholder="Cantidad" value="1">
                  </div>
                  <div class="col-12">
                    <label class="form-label small mb-1">Modelo / Talla</label>
                    <select id="plItem" class="form-select form-select-sm"></select>
                  </div>
                  <div class="col-12">
                    <label class="form-label small mb-1">Monto por unidad</label>
                    <input id="plMonto" type="number" step="0.01" class="form-control form-control-sm" placeholder="Ej. 60.00">
                  </div>
                  <div class="col-12">
                    <div class="form-check form-switch mt-1">
                      <input class="form-check-input" type="checkbox" id="plEstado" checked>
                      <label class="form-check-label" for="plEstado">Pagado</label>
                    </div>
                  </div>
                  <div class="col-12 text-end">
                    <button id="plCrear" class="btn btn-success btn-sm"><i class="bi bi-plus-circle"></i> Registrar</button>
                  </div>
                  <div class="col-12 small text-muted">* El monto se guarda por unidad × cantidad.</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- =================== UNIFORMES =================== -->
      <div class="tab-pane fade" id="paneUniformes" role="tabpanel">
        <div class="row g-2 mb-2">
          <div class="col-auto"><input id="unDesde" type="date" class="form-control form-control-sm"></div>
          <div class="col-auto"><input id="unHasta" type="date" class="form-control form-control-sm"></div>
          <div class="col-auto"><button id="unRef" class="btn btn-sm btn-outline-secondary"><i class="bi bi-search"></i></button></div>
        </div>
        <div class="row g-3">
          <div class="col-12 col-lg-7">
            <div class="table-responsive">
              <table class="table table-sm align-middle">
                <thead class="table-light"><tr><th>Fecha</th><th>Alumno</th><th>Detalle</th><th>Monto</th><th>Estado</th></tr></thead>
                <tbody id="unBody"><tr><td colspan="5" class="text-center text-muted">—</td></tr></tbody>
              </table>
            </div>
          </div>
          <div class="col-12 col-lg-5">
            <div class="card border-0 shadow-sm">
              <div class="card-header fw-semibold bg-danger text-white">Registrar uniforme</div>
              <div class="card-body">
                <div class="row g-2">
                  <div class="col-12"><label class="form-label small mb-1">Alumno</label><select id="unPersona" class="form-select form-select-sm"></select></div>
                  <div class="col-6"><label class="form-label small mb-1">Fecha</label><input id="unFecha" type="date" class="form-control form-control-sm"></div>
                  <div class="col-6"><label class="form-label small mb-1">Monto</label><input id="unMonto" type="number" step="0.01" class="form-control form-control-sm" placeholder="Monto"></div>
                  <div class="col-6"><label class="form-label small mb-1">Chaqueta (opcional)</label><select id="unChaqueta" class="form-select form-select-sm"></select></div>
                  <div class="col-6"><label class="form-label small mb-1">Pantalón (opcional)</label><select id="unPantalon" class="form-select form-select-sm"></select></div>
                  <div class="col-6"><label class="form-label small mb-1">Talla (opcional)</label><select id="unTalla" class="form-select form-select-sm"></select></div>
                  <div class="col-12"><label class="form-label small mb-1">Detalle adicional (opcional)</label><input id="unDetalle" class="form-control form-control-sm" placeholder="Descripción / notas"></div>
                  <div class="col-12">
                    <div class="form-check form-switch">
                      <input class="form-check-input" type="checkbox" id="unEstado" checked>
                      <label class="form-check-label" for="unEstado">Pagado</label>
                    </div>
                  </div>
                  <div class="col-12 text-end">
                    <button id="unCrear" class="btn btn-success btn-sm"><i class="bi bi-plus-circle"></i> Registrar</button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>      

      <!-- =================== RESUMEN GENERAL =================== -->
      <div class="tab-pane fade" id="paneResumen" role="tabpanel">
        <div class="row g-2 mb-2 align-items-end">
          <div class="col-auto">
            <label class="form-label small mb-1">Desde</label>
            <input id="rsDesde" type="date" class="form-control form-control-sm">
          </div>
          <div class="col-auto">
            <label class="form-label small mb-1">Hasta</label>
            <input id="rsHasta" type="date" class="form-control form-control-sm">
          </div>
          <div class="col-auto">
            <button id="rsRef" class="btn btn-sm btn-outline-secondary mt-3"><i class="bi bi-search"></i></button>
          </div>
          <div class="col-auto ms-auto">
            <button id="rsPdf" class="btn btn-danger btn-sm mt-3"><i class="bi bi-file-earmark-pdf"></i> PDF</button>
            <a id="rsCsv" class="btn btn-outline-primary btn-sm mt-3" target="_blank"><i class="bi bi-filetype-csv"></i> CSV</a>
          </div>
        </div>
        <div class="table-responsive">
          <table class="table table-sm align-middle">
            <thead class="table-light"><tr><th>Alumno</th><th>Pagado</th><th>Pendiente</th><th>Total</th></tr></thead>
            <tbody id="rsBody"><tr><td colspan="4" class="text-center text-muted">—</td></tr></tbody>
          </table>
        </div>
        <div class="d-flex justify-content-end gap-3 small">
          <div><strong>Total pagado:</strong> <span id="rsTotPagado">Q0.00</span></div>
          <div><strong>Total pendiente:</strong> <span id="rsTotPendiente">Q0.00</span></div>
        </div>
      </div>

      <!-- =================== MODAL ESTADO DE CUENTA =================== -->
      <div class="modal fade" id="modalEstadoCuenta" tabindex="-1" aria-hidden="true">
        <div class="modal-dialog modal-xl modal-dialog-centered">
          <div class="modal-content shadow">
            <div class="modal-header bg-danger text-white">
              <h5 class="modal-title"><i class="bi bi-person-lines-fill"></i> Estado de Cuenta</h5>
              <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal"></button>
            </div>
            <div class="modal-body">
              <div id="ecLoader" class="text-center my-3">
                <div class="spinner-border text-danger" role="status"></div>
                <div class="mt-2 text-muted small">Cargando...</div>
              </div>

              <div id="ecContent" style="display:none;">
                <div class="d-flex flex-wrap align-items-center justify-content-between gap-2">
                  <div>
                    <h6 id="ecAlumno" class="fw-semibold text-danger mb-0"></h6>
                    <div class="small"><strong>Sede:</strong> <span id="ecSede"></span> &nbsp;|&nbsp; <strong>Año:</strong> <span id="ecAnio"></span></div>
                  </div>
                  <div class="d-flex gap-2">
                    <button id="ecPdf" class="btn btn-outline-danger btn-sm"><i class="bi bi-file-earmark-pdf"></i> PDF Mensualidad</button>
                  </div>
                </div>

                <ul class="nav nav-pills mt-3" id="ecTabs" role="tablist">
                  <li class="nav-item"><button class="nav-link active" data-ectarget="#ecMensualidad" type="button">Mensualidad</button></li>
                  <li class="nav-item"><button class="nav-link" data-ectarget="#ecExamenes" type="button">Exámenes</button></li>
                  <li class="nav-item"><button class="nav-link" data-ectarget="#ecPlayeras" type="button">Playeras</button></li>
                  <li class="nav-item"><button class="nav-link" data-ectarget="#ecUniformes" type="button">Uniformes</button></li>
                </ul>

                <div class="border rounded p-3 mt-2">
                  <div class="ec-pane" id="ecMensualidad">
                    <table class="table table-sm align-middle">
                      <thead class="table-light"><tr><th>Mes</th><th>Estado</th><th>Monto</th><th>Fecha</th></tr></thead>
                      <tbody id="ecBody"></tbody>
                    </table>
                    <div class="mt-2 text-end">
                      <strong>Total Pagado:</strong> <span id="ecTotPagado"></span> &nbsp; | &nbsp;
                      <strong>Total Pendiente:</strong> <span id="ecTotPendiente"></span>
                    </div>
                  </div>

                  <div class="ec-pane d-none" id="ecExamenes">
                    <div class="table-responsive">
                      <table class="table table-sm align-middle">
                        <thead class="table-light"><tr><th>Fecha</th><th>Monto</th><th>Descripción</th><th>Estado</th></tr></thead>
                        <tbody id="ecExBody"><tr><td colspan="4" class="text-center text-muted">—</td></tr></tbody>
                      </table>
                    </div>
                  </div>

                  <div class="ec-pane d-none" id="ecPlayeras">
                    <div class="table-responsive">
                      <table class="table table-sm align-middle">
                        <thead class="table-light"><tr><th>Fecha</th><th>Descripción</th><th>Talla</th><th>Cant.</th><th>Monto</th><th>Estado</th></tr></thead>
                        <tbody id="ecPlBody"><tr><td colspan="6" class="text-center text-muted">—</td></tr></tbody>
                      </table>
                    </div>
                  </div>

                  <div class="ec-pane d-none" id="ecUniformes">
                    <div class="table-responsive">
                      <table class="table table-sm align-middle">
                        <thead class="table-light"><tr><th>Fecha</th><th>Detalle</th><th>Monto</th><th>Estado</th></tr></thead>
                        <tbody id="ecUnBody"><tr><td colspan="4" class="text-center text-muted">—</td></tr></tbody>
                      </table>
                    </div>
                  </div>

                </div>
              </div> <!-- /ecContent -->
            </div>
            <div class="modal-footer">
              <button type="button" class="btn btn-secondary btn-sm" data-bs-dismiss="modal">Cerrar</button>
            </div>
          </div>
        </div>
      </div> <!-- /Modal -->
    </div>
  `;

  // ==========================================================
  // Tabs (sin Bootstrap JS)
  // ==========================================================
  const tabs = document.querySelectorAll("#pgTabs .nav-link");
  const panes = document.querySelectorAll(".tab-pane");
  tabs.forEach((btn) => {
    btn.addEventListener("click", () => {
      tabs.forEach((b) => b.classList.remove("active"));
      panes.forEach((p) => p.classList.remove("show", "active"));
      btn.classList.add("active");
      const pane = document.querySelector(btn.dataset.target);
      if (pane) pane.classList.add("show", "active");
    });
  });

  // ==========================================================
  // Estado interno
  // ==========================================================
  let mesesCache = [];
  let mesActivo = null;
  let pending = new Map(); // `${mes}:${personaId}` -> { mes, personaId, pagado, monto }
  let alumnosCache = [];   // para formularios
  let playerasCat = [];
  let tallasLetra = [];
  let cintasCat = [];
  let chaquetasCat = [];
  let pantalonesCat = [];

  const getModal = (id) => new bootstrap.Modal(byId(id));

  // ==========================================================
  // Init
  // ==========================================================
  (async () => {
    await loadCatalogos();         // sedes + playeras + tallas + cintas + chaquetas + pantalones
    initDefaultDates();
    bindEvents();
    await loadMensualidad();       // también llena alumnos via derive
    await loadAlumnosForForms();   // deriva alumnos de mensualidad
    await loadExamenes();
    await loadPlayeras();
    await loadUniformes();
    await loadResumen();
  })();

  // ==========================================================
  // Eventos
  // ==========================================================
  function bindEvents() {
    byId("pgRef").addEventListener("click", refreshAll);
    byId("pgSede").addEventListener("change", refreshAll);
    byId("pgAnio").addEventListener("change", async () => {
      await loadMensualidad();
      await loadAlumnosForForms();
      await loadExamenes();
      await loadPlayeras();
      await loadUniformes();
      await loadResumen();
    });

    byId("mnSave").addEventListener("click", onSaveMensualidad);
    byId("mnUndo").addEventListener("click", () => {
      pending.clear();
      updatePend();
      renderMes(mesActivo);
    });
    byId("mnPdf").addEventListener("click", onExportMensualidadPdf);

    // Exámenes
    byId("exRef").addEventListener("click", loadExamenes);
    byId("exCrear").addEventListener("click", crearExamen);
    byId("exPdf").addEventListener("click", onExportExamenesPdf);

    // Playeras
    byId("plRef").addEventListener("click", loadPlayeras);
    byId("plCrear").addEventListener("click", crearPlayera);
    byId("plPdf").addEventListener("click", onExportPlayerasPdf);

    // Uniformes
    byId("unRef").addEventListener("click", loadUniformes);
    byId("unCrear").addEventListener("click", crearUniforme);

    // Resumen
    byId("rsRef").addEventListener("click", loadResumen);
    byId("rsPdf").addEventListener("click", onExportResumenPdf);
  }

  async function refreshAll() {
    await loadMensualidad();
    await loadAlumnosForForms();
    await loadExamenes();
    await loadPlayeras();
    await loadUniformes();
    await loadResumen();
  }

  function initDefaultDates() {
    const d1 = new Date(); d1.setDate(1);
    const d2 = new Date(); d2.setMonth(d2.getMonth() + 1, 0);
    byId("exDesde").value = byId("plDesde").value = byId("unDesde").value = byId("rsDesde").value = sDate(d1);
    byId("exHasta").value = byId("plHasta").value = byId("unHasta").value = byId("rsHasta").value = sDate(d2);
  }

  // ==========================================================
  // Catálogos
  // ==========================================================
  async function loadCatalogos() {
    try {
      const j = await fetch(`${API_BASE}/pagos/catalogos`).then((r) => r.json());
      if (!j.ok) throw new Error("Catálogos no disponibles");

      const sedes = j.data.sedes || [];
      playerasCat = j.data.playeras || [];
      tallasLetra = j.data.tallasLetra || [];
      cintasCat = j.data.cintas || [];
      chaquetasCat = j.data.chaquetas || [];
      pantalonesCat = j.data.pantalones || [];

      // Sedes
      byId("pgSede").innerHTML = sedes.map((s) => `<option value="${s.idSedes}">${esc(s.Nombre)}</option>`).join("");

      // Playeras (modelo/talla)
      byId("plItem").innerHTML = playerasCat
        .map((p) => `<option value="${p.idPlayeras}">${esc(p.Descripcion)} — Talla ${esc(p.Medida)}</option>`)
        .join("");

      // Exámenes: cintas
      byId("exCinta").innerHTML = `<option value="">(Sin promoción)</option>` + (cintasCat || [])
        .map(c => `<option value="${c.id}">${esc(c.Color)}</option>`).join("");

      // Uniformes: chaqueta/pantalón/talla (opcionales)
      byId("unChaqueta").innerHTML = `<option value="">(Ninguna)</option>` + (chaquetasCat || []).map(c => {
        const txt = [c.Color, c.Descripcion].filter(Boolean).map(esc).join(" – ");
        return `<option value="${c.id}">${txt || ("Chaqueta #" + c.id)}</option>`;
      }).join("");
      byId("unPantalon").innerHTML = `<option value="">(Ninguno)</option>` + (pantalonesCat || []).map(p => {
        const txt = [p.Color, p.Descripcion].filter(Boolean).map(esc).join(" – ");
        return `<option value="${p.id}">${txt || ("Pantalón #" + p.id)}</option>`;
      }).join("");
      byId("unTalla").innerHTML = `<option value="">(Sin talla)</option>` + (tallasLetra || [])
        .map(t => `<option value="${t.id}">${esc(t.Medida)}</option>`).join("");

    } catch (e) {
      console.error(e);
      showToast("No se pudieron cargar los catálogos", "warning");
    }
  }

  // ==========================================================
  // MENSUALIDAD
  // ==========================================================
  function updatePend() {
    const q = pending.size;
    byId("mnPend").textContent = q ? `${q} cambio(s) sin guardar.` : "Sin cambios pendientes.";
    byId("mnSave").disabled = q === 0;
    byId("mnUndo").disabled = q === 0;
  }

  async function loadMensualidad() {
    pending.clear();
    updatePend();
    const sedeId = Number(byId("pgSede").value || 1);
    const anio = Number(byId("pgAnio").value) || yearNow;

    const j = await fetch(`${API_BASE}/pagos/mensualidad?sedeId=${sedeId}&anio=${anio}`).then((r) => r.json()).catch(()=>({}));
    mesesCache = j?.ok ? j.meses || [] : [];
    byId("mnInfoAntigua").style.display = j?.isAntigua ? "block" : "none";

    renderMesesList();

    const m = new Date().getMonth() + 1;
    const pick = mesesCache.find((x) => x.mes === m) ? m : mesesCache[0]?.mes || null;
    if (pick) selectMes(pick);

    if (SEDES_ANTIGUA.has(sedeId)) {
      byId("mnBody").innerHTML = `<tr><td colspan="5" class="text-center text-muted">En las sedes de Antigua no se cobra mensualidad.</td></tr>`;
    }
  }

  function renderMesesList() {
    const ul = byId("mnMeses");
    if (!mesesCache.length) {
      ul.innerHTML = `<div class="list-group-item text-muted">Sin meses</div>`;
      return;
    }
    ul.innerHTML = mesesCache
      .map(
        (x) => `
        <button type="button" class="list-group-item list-group-item-action ${x.mes === mesActivo ? "active" : ""}" data-mes="${x.mes}">
          ${esc(x.label)}
        </button>`
      )
      .join("");
    ul.querySelectorAll(".list-group-item").forEach((b) => {
      b.addEventListener("click", () => selectMes(Number(b.dataset.mes)));
    });
  }

  function selectMes(m) {
    mesActivo = m;
    renderMes(m);
    renderMesesList();
  }

  function renderMes(m) {
    const sedeId = Number(byId("pgSede").value || 1);
    const isAntigua = SEDES_ANTIGUA.has(sedeId);
    const data = mesesCache.find((x) => x.mes === m);
    const tb = byId("mnBody");
    if (!data || !data.alumnos.length) {
      tb.innerHTML = `<tr><td colspan="5" class="text-center text-muted">No hay alumnos.</td></tr>`;
      return;
    }

    tb.innerHTML = data.alumnos
      .map((a) => {
        const k = `${m}:${a.idPersonas}`;
        const pend = pending.get(k);
        const pagado = pend ? pend.pagado : !!a.pagado;
        const monto = pend ? pend.monto : (a.monto ?? 200);
        return `
          <tr data-persona="${a.idPersonas}">
            <td>${a.idPersonas}</td>
            <td>${esc(a.alumno)}</td>
            <td><input type="number" min="0" step="0.01" class="form-control form-control-sm mnMonto" value="${Number(monto).toFixed(2)}" ${isAntigua ? "disabled" : ""}></td>
            <td>
              <div class="form-check form-switch m-0">
                <input class="form-check-input mnChk" type="checkbox" ${pagado ? "checked" : ""} ${isAntigua ? "disabled" : ""}>
              </div>
            </td>
            <td><button class="btn btn-sm btn-outline-danger verEstadoBtn" title="Ver estado de cuenta"><i class="bi bi-person-vcard"></i></button></td>
          </tr>
        `;
      })
      .join("");

    if (!isAntigua) {
      tb.querySelectorAll(".mnMonto").forEach((inp) => inp.addEventListener("input", () => onRowChange(inp.closest("tr"))));
      tb.querySelectorAll(".mnChk").forEach((ch) => ch.addEventListener("change", () => onRowChange(ch.closest("tr"))));
    }
    tb.querySelectorAll(".verEstadoBtn").forEach((btn) =>
      btn.addEventListener("click", () => onVerEstadoCuenta(btn.closest("tr").dataset.persona))
    );
  }

  function onRowChange(tr) {
    const personaId = Number(tr.getAttribute("data-persona"));
    const monto = Number(tr.querySelector(".mnMonto").value) || 0;
    const pagado = tr.querySelector(".mnChk").checked;
    const k = `${mesActivo}:${personaId}`;
    pending.set(k, { mes: mesActivo, personaId, pagado, monto });
    updatePend();
  }

  async function onSaveMensualidad() {
    if (!mesActivo || pending.size === 0) return;
    const sedeId = Number(byId("pgSede").value || 1);
    if (SEDES_ANTIGUA.has(sedeId)) return;
    const anio = Number(byId("pgAnio").value) || yearNow;
    const cambios = Array.from(pending.values());
    const r = await fetch(`${API_BASE}/pagos/mensualidad/guardar`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ anio, sedeId, cambios })
    }).then((r) => r.json()).catch(()=>({ ok:false, msg:"Error de red"}));
    if (!r.ok) {
      showToast(r.msg || "Error guardando mensualidad", "danger");
      return;
    }
    showToast("Mensualidad guardada", "success");
    pending.clear();
    updatePend();
    await loadMensualidad();
    selectMes(mesActivo);
  }

  function onExportMensualidadPdf() {
    if (!mesActivo) return alert("Selecciona un mes.");
    const sedeId = Number(byId("pgSede").value || 1);
    const anio = Number(byId("pgAnio").value) || yearNow;
    if (SEDES_ANTIGUA.has(sedeId)) return alert("En Antigua no se cobra mensualidad.");
    const url = `${API_BASE}/pagos/mensualidad/pdf?sedeId=${encodeURIComponent(sedeId)}&anio=${encodeURIComponent(anio)}&mes=${encodeURIComponent(mesActivo)}`;
    window.open(url, "_blank");
  }

  // ==========================================================
  // Formularios (alumnos por sede para selects)
  // (Derivado de /pagos/mensualidad para eliminar dependencia de /asistencia/alumnos)
  // ==========================================================
  async function loadAlumnosForForms() {
    const sedeId = Number(byId("pgSede").value || 1);
    const anio = Number(byId("pgAnio").value) || yearNow;
    const j = await fetch(`${API_BASE}/pagos/mensualidad?sedeId=${sedeId}&anio=${anio}`).then((r) => r.json()).catch(()=>({}));
    const meses = j?.meses || [];
    // Unificar alumnos (solo rol 6 ya viene filtrado por backend)
    const map = new Map();
    meses.forEach(m => (m.alumnos || []).forEach(a => { map.set(a.idPersonas, a.alumno); }));
    alumnosCache = Array.from(map, ([id, nombre]) => ({ idPersonas: id, alumno: nombre }));

    const opts = alumnosCache.map((a) => `<option value="${a.idPersonas}">${esc(a.alumno)}</option>`).join("");
    byId("exPersona").innerHTML = opts;
    byId("plPersona").innerHTML = opts;
    byId("unPersona").innerHTML = opts;
  }

  // ==========================================================
  // MODAL: Estado de cuenta (Mensualidad + Exámenes + Playeras + Uniformes)
  // ==========================================================
  async function onVerEstadoCuenta(personaId) {
    const modal = getModal("modalEstadoCuenta");
    // Reset loaders/contents
    byId("ecLoader").style.display = "block";
    byId("ecContent").style.display = "none";
    // Reset tabs inside modal
    const ecTabs = document.querySelectorAll("#ecTabs .nav-link");
    const ecPanes = document.querySelectorAll(".ec-pane");
    ecTabs.forEach((b) => b.classList.remove("active"));
    ecPanes.forEach((p) => p.classList.add("d-none"));
    ecTabs[0].classList.add("active");
    ecPanes[0].classList.remove("d-none");

    // Bind tab switching
    ecTabs.forEach((btn) => {
      btn.onclick = () => {
        ecTabs.forEach((b) => b.classList.remove("active"));
        ecPanes.forEach((p) => p.classList.add("d-none"));
        btn.classList.add("active");
        const pane = document.querySelector(btn.getAttribute("data-ectarget"));
        if (pane) pane.classList.remove("d-none");
      };
    });

    modal.show();

    const anio = Number(byId("pgAnio").value) || yearNow;
    const sedeId = Number(byId("pgSede").value) || 1;

    try {
      // 1) Mensualidad (JSON especializado)
      const j = await fetch(`${API_BASE}/pagos/mensualidad/estado-cuenta?personaId=${personaId}&anio=${anio}`).then((r) => r.json());
      if (!j.ok) {
        byId("ecLoader").innerHTML = `<div class="text-danger">Error: ${esc(j.msg || "No se pudo obtener el estado de cuenta.")}</div>`;
        return;
      }

      // Header
      byId("ecAlumno").textContent = j.data.alumno;
      byId("ecSede").textContent = j.data.sede;
      byId("ecAnio").textContent = j.data.anio;

      // Mensualidad tabla
      byId("ecBody").innerHTML = j.data.detalles
        .map(
          (x) => `
        <tr>
          <td>${esc(x.label)}</td>
          <td>${x.estado === "Pagado" ? '<span class="badge bg-success">Pagado</span>' : '<span class="badge bg-secondary">Pendiente</span>'}</td>
          <td>Q${Number(x.monto).toFixed(2)}</td>
          <td>${x.fecha ? esc(String(x.fecha).slice(0,10)) : "-"}</td>
        </tr>`
        )
        .join("");
      byId("ecTotPagado").textContent = `Q${Number(j.data.totalPagado).toFixed(2)}`;
      byId("ecTotPendiente").textContent = `Q${Number(j.data.totalPendiente).toFixed(2)}`;

      // PDF individual mensualidad
      byId("ecPdf").onclick = () => {
        const url = `${API_BASE}/pagos/mensualidad/estado-cuenta/pdf?personaId=${personaId}&anio=${anio}`;
        window.open(url, "_blank");
      };

      // 2) Exámenes del alumno en el año actual
      await loadExtrasAlumno_Examenes(personaId, sedeId, anio);

      // 3) Playeras del alumno en el año actual
      await loadExtrasAlumno_Playeras(personaId, sedeId, anio);

      // 4) Uniformes del alumno en el año actual
      await loadExtrasAlumno_Uniformes(personaId, sedeId, anio);

      // Mostrar contenido
      byId("ecLoader").style.display = "none";
      byId("ecContent").style.display = "block";
    } catch (e) {
      console.error(e);
      byId("ecLoader").innerHTML = `<div class="text-danger">Error cargando estado de cuenta.</div>`;
    }
  }

  async function loadExtrasAlumno_Examenes(personaId, sedeId, anio) {
    const desde = `${anio}-01-01`;
    const hasta = `${anio}-12-31`;
    const j = await fetch(`${API_BASE}/pagos/examenes?sedeId=${sedeId}&desde=${desde}&hasta=${hasta}`).then((r) => r.json()).catch(()=>({}));
    const rows = Array.isArray(j.data) ? j.data.filter((r) => Number(r.idPersonas) === Number(personaId)) : [];
    byId("ecExBody").innerHTML = rows.length
      ? rows
          .map(
            (r) => `
        <tr>
          <td>${esc(r.Fecha)}</td>
          <td>Q${Number(r.Monto).toFixed(2)}</td>
          <td>${esc(r.Descripcion || "-")}</td>
          <td>${r.Estado ? '<span class="badge bg-success">Pagado</span>' : '<span class="badge bg-secondary">Pendiente</span>'}</td>
        </tr>`
          )
          .join("")
      : `<tr><td colspan="4" class="text-center text-muted">Sin registros</td></tr>`;
  }

  async function loadExtrasAlumno_Playeras(personaId, sedeId, anio) {
    const desde = `${anio}-01-01`;
    const hasta = `${anio}-12-31`;
    const j = await fetch(`${API_BASE}/pagos/playeras?sedeId=${sedeId}&desde=${desde}&hasta=${hasta}`).then((r) => r.json()).catch(()=>({}));
    const rows = Array.isArray(j.data) ? j.data.filter((r) => Number(r.idPersonas) === Number(personaId)) : [];
    byId("ecPlBody").innerHTML = rows.length
      ? rows
          .map(
            (r) => `
        <tr>
          <td>${esc(r.Fecha)}</td>
          <td>${esc(r.Descripcion || "-")}</td>
          <td>${esc(r.Medida || "-")}</td>
          <td>${Number(r.Cantidad || 1)}</td>
          <td>Q${Number(r.Monto).toFixed(2)}</td>
          <td>${r.Estado ? '<span class="badge bg-success">Pagado</span>' : '<span class="badge bg-secondary">Pendiente</span>'}</td>
        </tr>`
          )
          .join("")
      : `<tr><td colspan="6" class="text-center text-muted">Sin registros</td></tr>`;
  }

  async function loadExtrasAlumno_Uniformes(personaId, sedeId, anio) {
    const desde = `${anio}-01-01`;
    const hasta = `${anio}-12-31`;
    const j = await fetch(`${API_BASE}/pagos/uniformes?sedeId=${sedeId}&desde=${desde}&hasta=${hasta}`).then((r) => r.json()).catch(()=>({}));
    const rows = Array.isArray(j.data) ? j.data.filter((r) => Number(r.idPersonas) === Number(personaId)) : [];
    byId("ecUnBody").innerHTML = rows.length
      ? rows
          .map(
            (r) => `
        <tr>
          <td>${esc(r.Fecha)}</td>
          <td>${esc(r.Detalle || "-")}</td>
          <td>Q${Number(r.Monto).toFixed(2)}</td>
          <td>${r.Estado ? '<span class="badge bg-success">Pagado</span>' : '<span class="badge bg-secondary">Pendiente</span>'}</td>
        </tr>`
          )
          .join("")
      : `<tr><td colspan="4" class="text-center text-muted">Sin registros</td></tr>`;
  }

  // ==========================================================
  // EXÁMENES (listar + registrar + PDF)
  // ==========================================================
  async function loadExamenes() {
    const sedeId = Number(byId("pgSede").value || 1);
    const desde = byId("exDesde").value;
    const hasta = byId("exHasta").value;
    const j = await fetch(`${API_BASE}/pagos/examenes?sedeId=${sedeId}&desde=${desde}&hasta=${hasta}`).then((r) => r.json()).catch(()=>({}));
    const tb = byId("exBody");
    const rows = j?.data || [];
    if (!rows.length) { tb.innerHTML = `<tr><td colspan="5" class="text-center text-muted">Sin registros</td></tr>`; return; }
    tb.innerHTML = rows
      .map(
        (r) => `
      <tr>
        <td>${esc(r.Fecha)}</td>
        <td>${esc(r.alumno)}</td>
        <td>Q${Number(r.Monto).toFixed(2)}</td>
        <td>${esc(r.Descripcion || "")}</td>
        <td>${r.Estado ? '<span class="badge bg-success">Pagado</span>' : '<span class="badge bg-secondary">Pendiente</span>'}</td>
      </tr>`
      )
      .join("");
  }

  async function crearExamen() {
    const payload = {
      personaId: Number(byId("exPersona").value),
      fecha: byId("exFecha").value,
      monto: Number(byId("exMonto").value || 0),
      descripcion: byId("exDesc").value,
      estado: byId("exEstado").checked ? 1 : 0,
      cintaId: byId("exCinta").value ? Number(byId("exCinta").value) : null,
      aprobar: byId("exAprobar").checked
    };
    if (!payload.personaId || !payload.fecha || !payload.monto) return alert("Completa persona, fecha y monto.");
    const r = await fetch(`${API_BASE}/pagos/examenes/registrar`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload)
    }).then((r) => r.json()).catch(()=>({ ok:false, msg:"Error de red"}));
    if (!r.ok) {
      showToast(r.msg || "Error registrando examen", "danger");
      return;
    }
    showToast("Examen registrado", "success");
    await loadExamenes();
  }

  function onExportExamenesPdf() {
    const sedeId = Number(byId("pgSede").value || 1);
    const desde = byId("exDesde").value;
    const hasta = byId("exHasta").value;
    const url = `${API_BASE}/pagos/examenes/pdf?sedeId=${encodeURIComponent(sedeId)}&desde=${encodeURIComponent(desde)}&hasta=${encodeURIComponent(hasta)}`;
    window.open(url, "_blank");
  }

  // ==========================================================
  // PLAYERAS (listar + registrar + totales + PDF)
  // ==========================================================
  async function loadPlayeras() {
    const sedeId = Number(byId("pgSede").value || 1);
    const desde = byId("plDesde").value;
    const hasta = byId("plHasta").value;
    const j = await fetch(`${API_BASE}/pagos/playeras?sedeId=${sedeId}&desde=${desde}&hasta=${hasta}`).then((r) => r.json()).catch(()=>({}));
    const tb = byId("plBody");
    const rows = j?.data || [];
    if (!rows.length) {
      tb.innerHTML = `<tr><td colspan="7" class="text-center text-muted">Sin registros</td></tr>`;
      byId("plTotCant").textContent = "0";
      byId("plTotMonto").textContent = "Q0.00";
      return;
    }
    tb.innerHTML = rows
      .map(
        (r) => `
      <tr>
        <td>${esc(r.Fecha)}</td>
        <td>${esc(r.alumno)}</td>
        <td>${esc(r.Descripcion || "-")}</td>
        <td>${esc(r.Medida || "-")}</td>
        <td>${Number(r.Cantidad || 1)}</td>
        <td>Q${Number(r.Monto).toFixed(2)}</td>
        <td>${r.Estado ? '<span class="badge bg-success">Pagado</span>' : '<span class="badge bg-secondary">Pendiente</span>'}</td>
      </tr>`
      )
      .join("");

    const totCant = rows.reduce((acc, r) => acc + Number(r.Cantidad || 1), 0);
    const totMonto = rows.reduce((acc, r) => acc + Number(r.Monto || 0) * Number(r.Cantidad || 1), 0);
    byId("plTotCant").textContent = String(totCant);
    byId("plTotMonto").textContent = `Q${totMonto.toFixed(2)}`;
  }

  async function crearPlayera() {
    const payload = {
      personaId: Number(byId("plPersona").value),
      fecha: byId("plFecha").value,
      idPlayera: Number(byId("plItem").value),
      cantidad: Number(byId("plCant").value || 1),
      monto: Number(byId("plMonto").value || 0),
      estado: byId("plEstado").checked ? 1 : 0
    };
    if (!payload.personaId || !payload.fecha || !payload.idPlayera || !payload.monto) return alert("Completa persona, fecha, playera y monto.");
    const r = await fetch(`${API_BASE}/pagos/playeras/registrar`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload)
    }).then((r) => r.json()).catch(()=>({ ok:false, msg:"Error de red"}));
    if (!r.ok) {
      showToast(r.msg || "Error registrando playera", "danger");
      return;
    }
    showToast("Playera registrada", "success");
    await loadPlayeras();
  }

  function onExportPlayerasPdf() {
    const sedeId = Number(byId("pgSede").value || 1);
    const desde = byId("plDesde").value;
    const hasta = byId("plHasta").value;
    const url = `${API_BASE}/pagos/playeras/pdf?sedeId=${encodeURIComponent(sedeId)}&desde=${encodeURIComponent(desde)}&hasta=${encodeURIComponent(hasta)}`;
    window.open(url, "_blank");
  }

  // ==========================================================
  // UNIFORMES (listar + registrar)
  // ==========================================================
  async function loadUniformes() {
    const sedeId = Number(byId("pgSede").value || 1);
    const desde = byId("unDesde").value;
    const hasta = byId("unHasta").value;
    const j = await fetch(`${API_BASE}/pagos/uniformes?sedeId=${sedeId}&desde=${desde}&hasta=${hasta}`).then((r) => r.json()).catch(()=>({}));
    const tb = byId("unBody");
    const rows = j?.data || [];
    if (!rows.length) { tb.innerHTML = `<tr><td colspan="5" class="text-center text-muted">Sin registros</td></tr>`; return; }
    tb.innerHTML = rows
      .map(
        (r) => `
      <tr>
        <td>${esc(r.Fecha)}</td>
        <td>${esc(r.alumno)}</td>
        <td>${esc(r.Detalle || "-")}</td>
        <td>Q${Number(r.Monto).toFixed(2)}</td>
        <td>${r.Estado ? '<span class="badge bg-success">Pagado</span>' : '<span class="badge bg-secondary">Pendiente</span>'}</td>
      </tr>`
      )
      .join("");
  }

  async function crearUniforme() {
    const payload = {
      personaId: Number(byId("unPersona").value),
      fecha: byId("unFecha").value,
      monto: Number(byId("unMonto").value || 0),
      detalle: byId("unDetalle").value,
      estado: byId("unEstado").checked ? 1 : 0,
      chaquetaId: byId("unChaqueta").value ? Number(byId("unChaqueta").value) : null,
      pantalonId: byId("unPantalon").value ? Number(byId("unPantalon").value) : null,
      tallaLetraId: byId("unTalla").value ? Number(byId("unTalla").value) : null
    };
    if (!payload.personaId || !payload.fecha || !payload.monto) return alert("Completa persona, fecha y monto.");
    const r = await fetch(`${API_BASE}/pagos/uniformes/registrar`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload)
    }).then((r) => r.json()).catch(()=>({ ok:false, msg:"Error de red"}));
    if (!r.ok) {
      showToast(r.msg || "Error registrando uniforme", "danger");
      return;
    }
    showToast("Uniforme registrado", "success");
    await loadUniformes();
  }

  // ==========================================================
  // RESUMEN GENERAL (por sede / rango) + PDF/CSV
  // ==========================================================
  async function loadResumen() {
    const sedeId = Number(byId("pgSede").value || 1);
    const desde = byId("rsDesde").value;
    const hasta = byId("rsHasta").value;
    const j = await fetch(`${API_BASE}/pagos/resumen?sedeId=${sedeId}&desde=${desde}&hasta=${hasta}`).then(r=>r.json()).catch(()=>({}));
    const tb = byId("rsBody");
    if (!j.ok || !j.data) { tb.innerHTML = `<tr><td colspan="4" class="text-center text-muted">Sin datos</td></tr>`; return; }
    const rows = j.data.alumnos || [];
    if (!rows.length) { tb.innerHTML = `<tr><td colspan="4" class="text-center text-muted">Sin datos</td></tr>`; }
    else {
      tb.innerHTML = rows.map(r => `
        <tr>
          <td>${esc(r.alumno)}</td>
          <td>Q${Number(r.pagado).toFixed(2)}</td>
          <td>Q${Number(r.pendiente).toFixed(2)}</td>
          <td>Q${Number(r.total).toFixed(2)}</td>
        </tr>
      `).join("");
    }
    byId("rsTotPagado").textContent = `Q${Number(j.data.totales?.pagado || 0).toFixed(2)}`;
    byId("rsTotPendiente").textContent = `Q${Number(j.data.totales?.pendiente || 0).toFixed(2)}`;

    // CSV link
    const csvUrl = `${API_BASE}/pagos/resumen/csv?sedeId=${encodeURIComponent(sedeId)}&desde=${encodeURIComponent(desde)}&hasta=${encodeURIComponent(hasta)}`;
    byId("rsCsv").href = csvUrl;
  }

  function onExportResumenPdf() {
    const sedeId = Number(byId("pgSede").value || 1);
    const desde = byId("rsDesde").value;
    const hasta = byId("rsHasta").value;
    const url = `${API_BASE}/pagos/resumen/pdf?sedeId=${encodeURIComponent(sedeId)}&desde=${encodeURIComponent(desde)}&hasta=${encodeURIComponent(hasta)}`;
    window.open(url, "_blank");
  }
}



// frontend/js/uijs.js
// ================================================================
// Módulo: Usuarios + Gestor de Sedes (completo)
// Requiere: API_BASE, user, bootstrap, token/localStorage
// ================================================================

(function () {
  "use strict";

  // Exponer función global
  window.renderUsuarios = renderUsuarios;

  // Utilidades generales
  const esc = (s = "") =>
    String(s).replace(/[&<>"']/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));
  const byId = (id) => document.getElementById(id);
  const getToken = () =>
    typeof token !== "undefined" ? token : (localStorage.getItem("mtk_token") || "");
  const authHeaders = () => ({
    "Content-Type": "application/json",
    "Authorization": `Bearer ${getToken()}`
  });

  // ================================================================
  // Render principal
  // ================================================================
  function renderUsuarios() {
    // Acceso: Administrador o Secretaria
    if (user?.rol !== "Administrador" && user?.rol !== "Secretaria") {
      byId("content").innerHTML = `<div class="alert alert-warning m-0">No autorizado</div>`;
      return;
    }

    // Estado de módulo
    let cache = {
      roles: [],
      sedes: [],
      generos: []
    };

    // Instancias de modales (protegidas)
    let modUser = null;
    let modView = null;
    let modSedes = null;

    const ensureUserModal  = () => (modUser  ??= new bootstrap.Modal(byId("usModal")));
    const ensureViewModal  = () => (modView  ??= new bootstrap.Modal(byId("viewModal")));
    const ensureSedesModal = () => (modSedes ??= new bootstrap.Modal(byId("sedesModal")));

    // Plantilla UI
    byId("content").innerHTML = `
      <div class="d-flex justify-content-between align-items-center mb-3">
        <h4 class="mb-0">Usuarios</h4>
        <div class="d-flex flex-wrap gap-2">
          <input id="usSearch" class="form-control form-control-sm" placeholder="Buscar (email, nickname, nombre)">
          <select id="usSede" class="form-select form-select-sm" style="min-width:220px"></select>
          <select id="usRol" class="form-select form-select-sm" style="min-width:220px"></select>
          <select id="usAct" class="form-select form-select-sm" style="width:120px">
            <option value="">Todos</option>
            <option value="1" selected>Activos</option>
            <option value="0">Inactivos</option>
          </select>
          <button id="usRef" class="btn btn-sm btn-outline-secondary" title="Buscar"><i class="bi bi-search"></i></button>
          <button id="btnSedes" class="btn btn-sm btn-outline-dark"><i class="bi bi-building"></i> Sedes</button>
          <button id="usNew" class="btn btn-sm btn-primary"><i class="bi bi-person-plus-fill"></i> Nuevo</button>
        </div>
      </div>

      <div class="table-responsive">
        <table class="table table-sm align-middle">
          <thead class="table-light">
            <tr>
              <th>ID</th><th>Email</th><th>Nickname</th><th>Rol</th><th>Sede</th><th>Estado</th><th style="width:260px;">Acciones</th>
            </tr>
          </thead>
          <tbody id="usBody"><tr><td colspan="7" class="text-center text-muted">—</td></tr></tbody>
        </table>
      </div>

      <!-- Modal Crear/Editar Usuario -->
      <div class="modal fade" id="usModal" tabindex="-1">
        <div class="modal-dialog modal-lg modal-dialog-scrollable">
          <div class="modal-content">
            <div class="modal-header bg-primary text-white py-2">
              <h5 class="modal-title" id="usTitle">Nuevo usuario</h5>
              <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal"></button>
            </div>
            <div class="modal-body">
              <div class="row g-2">
                <div class="col-12"><div class="fw-semibold small text-muted">Datos de Persona</div></div>
                <div class="col-md-6"><input id="pPrimerNombre" class="form-control form-control-sm" placeholder="Primer nombre *"></div>
                <div class="col-md-6"><input id="pSegundoNombre" class="form-control form-control-sm" placeholder="Segundo nombre"></div>
                <div class="col-md-6"><input id="pPrimerApellido" class="form-control form-control-sm" placeholder="Primer apellido *"></div>
                <div class="col-md-6"><input id="pSegundoApellido" class="form-control form-control-sm" placeholder="Segundo apellido"></div>
                <div class="col-md-6"><input id="pTelefono" class="form-control form-control-sm" placeholder="Teléfono"></div>
                <div class="col-md-6"><input id="pEmergencia" class="form-control form-control-sm" placeholder="Persona emergencia"></div>
                <div class="col-md-6"><input id="pContacto" class="form-control form-control-sm" placeholder="Contacto emergencia"></div>
                <div class="col-md-3"><input id="pEdad" type="number" min="0" class="form-control form-control-sm" placeholder="Edad"></div>
                <div class="col-md-3"><input id="pFechaNac" type="date" class="form-control form-control-sm"></div>
                <div class="col-md-3"><input id="pAnioInicio" type="number" class="form-control form-control-sm" placeholder="Año inicio"></div>
                <div class="col-md-3"><select id="pGenero" class="form-select form-select-sm"></select></div>

                <div class="col-md-6">
                  <div class="input-group input-group-sm">
                    <select id="pSede" class="form-select form-select-sm"></select>
                    <button class="btn btn-outline-success" id="btnNuevaSede" type="button" title="Gestor de Sedes"><i class="bi bi-plus-circle"></i></button>
                  </div>
                </div>

                <div class="col-12 mt-2"><div class="fw-semibold small text-muted">Usuario y Rol</div></div>
                <div class="col-md-6"><input id="uEmail" class="form-control form-control-sm" placeholder="Email *"></div>
                <div class="col-md-6"><input id="uNick" class="form-control form-control-sm" placeholder="Nickname *"></div>
                <div class="col-md-6"><input id="uPass" class="form-control form-control-sm" placeholder="Contraseña *" type="password"></div>
                <div class="col-md-6">
                  <div class="input-group input-group-sm">
                    <select id="uRol" class="form-select form-select-sm"></select>
                    <button class="btn btn-outline-success" id="btnNuevoRol" type="button" title="Crear rol rápido"><i class="bi bi-plus-circle"></i></button>
                  </div>
                </div>

                <div class="col-12">
                  <div class="form-check form-switch mt-1">
                    <input class="form-check-input" type="checkbox" id="uActivo" checked>
                    <label class="form-check-label" for="uActivo">Activo</label>
                  </div>
                </div>

                <input type="hidden" id="hidIdUsuario">
              </div>
            </div>
            <div class="modal-footer py-2">
              <button class="btn btn-outline-secondary btn-sm" data-bs-dismiss="modal">Cerrar</button>
              <button id="btnGuardarUsuario" class="btn btn-success btn-sm"><i class="bi bi-save2"></i> Guardar</button>
            </div>
          </div>
        </div>
      </div>

      <!-- Modal Vista de Usuario -->
      <div class="modal fade" id="viewModal" tabindex="-1">
        <div class="modal-dialog modal-lg modal-dialog-scrollable">
          <div class="modal-content">
            <div class="modal-header bg-dark text-white py-2">
              <h5 class="modal-title">Información del usuario</h5>
              <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal"></button>
            </div>
            <div class="modal-body">
              <div id="viewBody" class="small"></div>
            </div>
            <div class="modal-footer py-2">
              <button class="btn btn-outline-secondary btn-sm" data-bs-dismiss="modal">Cerrar</button>
            </div>
          </div>
        </div>
      </div>

      <!-- Modal Gestor de Sedes -->
      <div class="modal fade" id="sedesModal" tabindex="-1">
        <div class="modal-dialog modal-xl modal-dialog-scrollable">
          <div class="modal-content">
            <div class="modal-header bg-secondary text-white py-2">
              <h5 class="modal-title">Gestor de Sedes</h5>
              <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal"></button>
            </div>
            <div class="modal-body">
              <form id="sedForm" class="row g-2 border rounded p-2 mb-3">
                <input type="hidden" id="sedId">
                <div class="col-md-4"><input id="sedNombre" class="form-control form-control-sm" placeholder="Nombre de la sede *"></div>
                <div class="col-md-3">
                  <select id="sedTipo" class="form-select form-select-sm">
                    <option value="MTK">MTK</option>
                    <option value="Escuela Municipal">Escuela Municipal</option>
                  </select>
                </div>
                <div class="col-md-3"><input id="sedDepto" class="form-control form-control-sm" placeholder="Departamento"></div>
                <div class="col-md-2"><input id="sedMuni" class="form-control form-control-sm" placeholder="Municipio"></div>
                <div class="col-md-6"><input id="sedDir" class="form-control form-control-sm" placeholder="Dirección exacta"></div>
                <div class="col-md-4">
                  <select id="sedPrincipal" class="form-select form-select-sm">
                    <option value="">— Sede principal (opcional) —</option>
                  </select>
                </div>
                <div class="col-md-2 d-grid">
                  <button id="sedGuardar" type="button" class="btn btn-success btn-sm"><i class="bi bi-save2"></i> Guardar</button>
                </div>
              </form>

              <div class="table-responsive">
                <table class="table table-sm align-middle">
                  <thead class="table-light">
                    <tr>
                      <th>ID</th><th>Nombre</th><th>Tipo</th><th>Departamento</th><th>Municipio</th><th>Dirección</th><th>Principal</th><th style="width:150px;">Acciones</th>
                    </tr>
                  </thead>
                  <tbody id="sedBody"><tr><td colspan="8" class="text-center text-muted">—</td></tr></tbody>
                </table>
              </div>
            </div>
            <div class="modal-footer py-2">
              <button class="btn btn-outline-secondary btn-sm" data-bs-dismiss="modal">Cerrar</button>
            </div>
          </div>
        </div>
      </div>
    `;

    // ========= Eventos top =========
    byId("usRef").addEventListener("click", loadUsuarios);
    byId("usNew").addEventListener("click", openModalNuevo);
    byId("btnGuardarUsuario").addEventListener("click", onGuardarUsuario);
    byId("usSearch").addEventListener("keydown", (e) => { if (e.key === "Enter") loadUsuarios(); });
    byId("btnSedes").addEventListener("click", openSedesModal);
    byId("btnNuevaSede").addEventListener("click", openSedesModal);
    byId("btnNuevoRol").addEventListener("click", crearRolRapido);
    byId("sedGuardar").addEventListener("click", onGuardarSede);

    // Init
    (async () => {
      await loadCatalogos();
      fillFiltros();
      await loadUsuarios();
    })();

    // ================================================================
    // Catálogos
    // ================================================================
    async function loadCatalogos() {
      const r = await fetch(`${API_BASE}/usuarios/catalogos`, { headers: authHeaders() });
      const j = await r.json();
      cache.roles = j?.data?.roles || [];
      cache.sedes = j?.data?.sedes || [];
      cache.generos = j?.data?.generos || [];

      byId("uRol").innerHTML = cache.roles.map((r) => `<option value="${r.idRoles}">${esc(r.Tipo_usuario)}</option>`).join("");
      byId("pSede").innerHTML = cache.sedes.map((s) => `<option value="${s.idSedes}">${esc(s.Nombre)}</option>`).join("");
      byId("pGenero").innerHTML = cache.generos.map((g) => `<option value="${g.idGeneros}">${esc(g.Descripcion)}</option>`).join("");
    }

    function fillFiltros() {
      byId("usSede").innerHTML =
        `<option value="">Todas las sedes</option>` +
        cache.sedes.map((s) => `<option value="${s.idSedes}">${esc(s.Nombre)}</option>`).join("");
      byId("usRol").innerHTML =
        `<option value="">Todos los roles</option>` +
        cache.roles.map((r) => `<option value="${r.idRoles}">${esc(r.Tipo_usuario)}</option>`).join("");
    }

    // ================================================================
    // Listado
    // ================================================================
    async function loadUsuarios() {
      const q = new URLSearchParams();
      const s = byId("usSearch").value.trim();
      const sedeId = byId("usSede").value;
      const rolId = byId("usRol").value;
      const act = byId("usAct").value;
      if (s) q.set("search", s);
      if (sedeId) q.set("sedeId", sedeId);
      if (rolId) q.set("rolId", rolId);
      if (act !== "") q.set("activos", act);

      const r = await fetch(`${API_BASE}/usuarios/listar?${q.toString()}`, { headers: authHeaders() });
      const j = await r.json();

      const tb = byId("usBody");
      const rows = j.ok ? (j.data || []) : [];
      if (!rows.length) {
        tb.innerHTML = `<tr><td colspan="7" class="text-center text-muted">Sin resultados</td></tr>`;
        return;
      }

      tb.innerHTML = rows.map((row) => {
        const estado = Number(row.Activo) === 1
          ? `<span class="badge bg-success">Activo</span>`
          : `<span class="badge bg-secondary">Inactivo</span>`;
        return `
          <tr>
            <td>${row.idUsuarios}</td>
            <td>${esc(row.email)}</td>
            <td>${esc(row.nickname)}</td>
            <td>${esc(row.rol?.Tipo_usuario || "")}</td>
            <td>${esc(row.persona?.SedeNombre || "")}</td>
            <td>${estado}</td>
            <td class="d-flex gap-1">
              <button class="btn btn-sm btn-outline-dark" data-act="view" data-id="${row.idUsuarios}" title="Ver"><i class="bi bi-person-vcard"></i></button>
              <button class="btn btn-sm btn-outline-primary" data-act="edit" data-id="${row.idUsuarios}" title="Editar"><i class="bi bi-pencil-square"></i></button>
              <button class="btn btn-sm btn-outline-warning" data-act="pass" data-id="${row.idUsuarios}" title="Cambiar contraseña"><i class="bi bi-key"></i></button>
              ${
                Number(row.Activo) === 1
                  ? `<button class="btn btn-sm btn-outline-secondary" data-act="toggle" data-id="${row.idUsuarios}" data-v="0" title="Inactivar"><i class="bi bi-person-dash"></i></button>`
                  : `<button class="btn btn-sm btn-outline-success" data-act="toggle" data-id="${row.idUsuarios}" data-v="1" title="Activar"><i class="bi bi-person-check"></i></button>`
              }
            </td>
          </tr>
        `;
      }).join("");

      // Bind acciones
      tb.querySelectorAll("button[data-act='view']").forEach((b) => b.addEventListener("click", () => openView(Number(b.dataset.id))));
      tb.querySelectorAll("button[data-act='edit']").forEach((b) => b.addEventListener("click", () => openModalEditar(Number(b.dataset.id))));
      tb.querySelectorAll("button[data-act='pass']").forEach((b) => b.addEventListener("click", () => cambiarPassword(Number(b.dataset.id))));
      tb.querySelectorAll("button[data-act='toggle']").forEach((b) => b.addEventListener("click", () => toggleActivo(Number(b.dataset.id), Number(b.dataset.v))));
    }

    // ================================================================
    // Crear/Editar Usuario
    // ================================================================
    function openModalNuevo() {
      byId("usTitle").textContent = "Nuevo usuario";
      byId("hidIdUsuario").value = "";
      [
        "pPrimerNombre","pSegundoNombre","pPrimerApellido","pSegundoApellido",
        "pTelefono","pEmergencia","pContacto","pEdad","pFechaNac",
        "pAnioInicio","uEmail","uNick","uPass"
      ].forEach((id) => (byId(id).value = ""));
      byId("uActivo").checked = true;
      // defaults selects
      if (byId("pGenero").options.length) byId("pGenero").selectedIndex = 0;
      if (byId("pSede").options.length)   byId("pSede").selectedIndex   = 0;
      if (byId("uRol").options.length)    byId("uRol").selectedIndex    = 0;
      ensureUserModal().show();
    }

    async function openModalEditar(idUsuario) {
      const r = await fetch(`${API_BASE}/usuarios/${idUsuario}`, { headers: authHeaders() });
      const j = await r.json();
      if (!j.ok) return alert(j.msg || "Error");
      const u = j.data;

      byId("usTitle").textContent = `Editar usuario #${u.idUsuarios}`;
      byId("hidIdUsuario").value = u.idUsuarios;

      byId("pPrimerNombre").value = u.persona.Primer_nombre || "";
      byId("pSegundoNombre").value = u.persona.Segundo_nombre || "";
      byId("pPrimerApellido").value = u.persona.Primer_apellido || "";
      byId("pSegundoApellido").value = u.persona.Segundo_apellido || "";
      byId("pTelefono").value = u.persona.Telefono || "";
      byId("pEmergencia").value = u.persona.Persona_emergencia || "";
      byId("pContacto").value = u.persona.Contacto_emergencia || "";
      byId("pEdad").value = u.persona.Edad || "";
      // Formato YYYY-MM-DD (si viene con T)
      byId("pFechaNac").value = (u.persona.Fecha_nac || "").split("T")[0] || (u.persona.Fecha_nac || "");
      byId("pAnioInicio").value = u.persona.Año_inicio || "";
      byId("pGenero").value = u.persona.Generos_idGeneros || "";
      byId("pSede").value = u.persona.Sedes_idSedes || "";
      byId("uEmail").value = u.email || "";
      byId("uNick").value = u.nickname || "";
      byId("uPass").value = "";
      byId("uRol").value = u.rol?.idRoles || "";
      byId("uActivo").checked = Number(u.Activo) === 1;

      ensureUserModal().show();
    }

    async function onGuardarUsuario() {
      const payload = {
        persona: {
          Primer_nombre: byId("pPrimerNombre").value.trim(),
          Segundo_nombre: byId("pSegundoNombre").value.trim(),
          Primer_apellido: byId("pPrimerApellido").value.trim(),
          Segundo_apellido: byId("pSegundoApellido").value.trim(),
          Telefono: byId("pTelefono").value.trim(),
          Persona_emergencia: byId("pEmergencia").value.trim(),
          Contacto_emergencia: byId("pContacto").value.trim(),
          Edad: Number(byId("pEdad").value || 0),
          Fecha_nac: byId("pFechaNac").value || null,
          Año_inicio: Number(byId("pAnioInicio").value || 0),
          Sedes_idSedes: Number(byId("pSede").value),
          Generos_idGeneros: Number(byId("pGenero").value),
        },
        usuario: {
          email: byId("uEmail").value.trim(),
          nickname: byId("uNick").value.trim(),
          pasword: byId("uPass").value.trim(), // solo en crear
          Activo: byId("uActivo").checked ? 1 : 0,
        },
        rolId: Number(byId("uRol").value),
      };

      const idUsuario = byId("hidIdUsuario").value;

      if (!payload.persona.Primer_nombre || !payload.persona.Primer_apellido || !payload.persona.Sedes_idSedes || !payload.persona.Generos_idGeneros) {
        return alert("Completa los campos obligatorios de Persona (Primer nombre, Primer apellido, Sede, Género).");
      }

      if (!idUsuario) {
        if (!payload.usuario.email || !payload.usuario.nickname || !payload.usuario.pasword) {
          return alert("Completa email, nickname y contraseña.");
        }
        const r = await fetch(`${API_BASE}/usuarios/crear`, {
          method: "POST", headers: authHeaders(), body: JSON.stringify(payload)
        });
        const j = await r.json();
        if (!j.ok) return alert(j.msg || "Error creando usuario");
        ensureUserModal().hide();
        await loadUsuarios(); // mantiene filtros actuales
      } else {
        const putPayload = {
          persona: { ...payload.persona },
          usuario: { email: payload.usuario.email, nickname: payload.usuario.nickname, Activo: payload.usuario.Activo },
          rolId: payload.rolId,
        };
        const r = await fetch(`${API_BASE}/usuarios/${idUsuario}`, {
          method: "PUT", headers: authHeaders(), body: JSON.stringify(putPayload)
        });
        const j = await r.json();
        if (!j.ok) return alert(j.msg || "Error actualizando usuario");
        ensureUserModal().hide();
        await loadUsuarios();
      }
    }

    // ================================================================
    // Acciones rápidas
    // ================================================================
    async function cambiarPassword(idUsuario) {
      const p = prompt("Nueva contraseña:");
      if (p === null) return;
      const pass = p.trim();
      if (!pass) return alert("Contraseña vacía.");
      const r = await fetch(`${API_BASE}/usuarios/${idUsuario}/password`, {
        method: "PUT", headers: authHeaders(), body: JSON.stringify({ pasword: pass })
      });
      const j = await r.json();
      if (!j.ok) return alert(j.msg || "Error cambiando contraseña");
      alert("Contraseña actualizada.");
    }

    async function toggleActivo(idUsuario, v) {
      const r = await fetch(`${API_BASE}/usuarios/${idUsuario}/activar`, {
        method: "PUT", headers: authHeaders(), body: JSON.stringify({ Activo: v })
      });
      const j = await r.json();
      if (!j.ok) return alert(j.msg || "Error");
      await loadUsuarios();
    }

    async function openView(idUsuario) {
      const r = await fetch(`${API_BASE}/usuarios/${idUsuario}`, { headers: authHeaders() });
      const j = await r.json();
      if (!j.ok) return alert(j.msg || "Error");
      const u = j.data;

      const fecha = (u.persona.Fecha_nac || "").split("T")[0] || (u.persona.Fecha_nac || "");
      const html = `
        <div class="row g-2">
          <div class="col-md-6"><strong>Nombre:</strong> ${esc([u.persona.Primer_nombre, u.persona.Segundo_nombre].filter(Boolean).join(" "))}</div>
          <div class="col-md-6"><strong>Apellidos:</strong> ${esc([u.persona.Primer_apellido, u.persona.Segundo_apellido].filter(Boolean).join(" "))}</div>
          <div class="col-md-6"><strong>Email:</strong> ${esc(u.email)}</div>
          <div class="col-md-6"><strong>Nickname:</strong> ${esc(u.nickname)}</div>
          <div class="col-md-6"><strong>Teléfono:</strong> ${esc(u.persona.Telefono || "")}</div>
          <div class="col-md-6"><strong>Estado:</strong> ${Number(u.Activo)===1 ? "Activo" : "Inactivo"}</div>
          <div class="col-md-6"><strong>Rol:</strong> ${esc(u.rol?.Tipo_usuario || "")}</div>
          <div class="col-md-6"><strong>Género (id):</strong> ${esc(String(u.persona.Generos_idGeneros || ""))}</div>
          <div class="col-md-6"><strong>Sede (id):</strong> ${esc(String(u.persona.Sedes_idSedes || ""))}</div>
          <div class="col-md-6"><strong>Edad:</strong> ${esc(String(u.persona.Edad || ""))}</div>
          <div class="col-md-6"><strong>Fecha de nacimiento:</strong> ${esc(fecha || "")}</div>
          <div class="col-md-6"><strong>Año inicio:</strong> ${esc(String(u.persona.Año_inicio || ""))}</div>
          <div class="col-md-6"><strong>Emergencia:</strong> ${esc(u.persona.Persona_emergencia || "")}</div>
          <div class="col-md-6"><strong>Contacto emergencia:</strong> ${esc(u.persona.Contacto_emergencia || "")}</div>
        </div>
      `;
      byId("viewBody").innerHTML = html;
      ensureViewModal().show();
    }

    // ================================================================
    // Roles: creación rápida
    // ================================================================
    async function crearRolRapido() {
      const tipo = prompt("Nombre del nuevo rol (ej: 'Secretaria', 'Sensei Antigua Guatemala'):");
      if (!tipo || !tipo.trim()) return;
      const r = await fetch(`${API_BASE}/usuarios/roles`, {
        method: "POST", headers: authHeaders(), body: JSON.stringify({ Tipo_usuario: tipo.trim() })
      });
      const j = await r.json();
      if (!j.ok) return alert(j.msg || "Error creando rol");
      await loadCatalogos();
      fillFiltros();
      const creado = cache.roles.find((rr) => rr.idRoles === j.idRoles) ||
                     cache.roles.find((rr) => rr.Tipo_usuario.toLowerCase() === tipo.trim().toLowerCase());
      if (creado) byId("uRol").value = creado.idRoles;
      alert("Rol creado correctamente.");
    }

    // ================================================================
    // Gestor de Sedes (CRUD)
    // ================================================================
    async function openSedesModal() {
      await loadSedesList(); // llena tabla y refresh catálogos
      // llenar select sede principal
      const opts = [`<option value="">— Sede principal (opcional) —</option>`]
        .concat(cache.sedes.map(s => `<option value="${s.idSedes}">${esc(s.Nombre)}</option>`));
      byId("sedPrincipal").innerHTML = opts.join("");

      // limpiar form
      byId("sedId").value = "";
      byId("sedNombre").value = "";
      byId("sedTipo").value = "MTK";
      byId("sedDepto").value = "";
      byId("sedMuni").value = "";
      byId("sedDir").value = "";
      byId("sedPrincipal").value = "";

      ensureSedesModal().show();
    }

    async function loadSedesList() {
      // Obtener desde backend
      let sedes = [];
      try {
        const r = await fetch(`${API_BASE}/usuarios/sedes`, { headers: authHeaders() });
        const j = await r.json();
        if (j.ok) sedes = j.data || [];
      } catch {
        sedes = [];
      }

      // Refrescar cache + selects globales
      await loadCatalogos();
      fillFiltros();

      const body = byId("sedBody");
      if (!sedes.length) {
        body.innerHTML = `<tr><td colspan="8" class="text-center text-muted">Sin sedes</td></tr>`;
        return;
      }

      const mapPrincipal = Object.fromEntries(sedes.map(s => [s.idSedes, s.Nombre]));
      body.innerHTML = sedes.map(s => `
        <tr>
          <td>${s.idSedes}</td>
          <td>${esc(s.Nombre)}</td>
          <td>${esc(s.Tipo_sede || "")}</td>
          <td>${esc(s.Departamento || "")}</td>
          <td>${esc(s.Municipio || "")}</td>
          <td>${esc(s.Direccion_exacta || "")}</td>
          <td>${esc(s.sede_principal_id ? (mapPrincipal[s.sede_principal_id] || s.sede_principal_id) : "")}</td>
          <td class="d-flex gap-1">
            <button class="btn btn-sm btn-outline-primary" data-act="sedit" data-id="${s.idSedes}" title="Editar"><i class="bi bi-pencil"></i></button>
            <button class="btn btn-sm btn-outline-danger"  data-act="sdel"  data-id="${s.idSedes}" title="Eliminar"><i class="bi bi-trash"></i></button>
          </td>
        </tr>
      `).join("");

      body.querySelectorAll("button[data-act='sedit']").forEach(b => b.addEventListener("click", () => editSedeFromRow(Number(b.dataset.id), sedes)));
      body.querySelectorAll("button[data-act='sdel']").forEach(b => b.addEventListener("click", () => deleteSede(Number(b.dataset.id))));
    }

    function editSedeFromRow(id, sedesList) {
      const s = sedesList.find(x => x.idSedes === id);
      if (!s) return;
      byId("sedId").value = s.idSedes;
      byId("sedNombre").value = s.Nombre || "";
      byId("sedTipo").value = s.Tipo_sede || "MTK";
      byId("sedDepto").value = s.Departamento || "";
      byId("sedMuni").value = s.Municipio || "";
      byId("sedDir").value = s.Direccion_exacta || "";
      byId("sedPrincipal").value = s.sede_principal_id || "";
    }

    async function onGuardarSede() {
      const id  = byId("sedId").value;
      const body = {
        Nombre: (byId("sedNombre").value || "").trim(),
        Tipo_sede: byId("sedTipo").value || "MTK",
        Departamento: byId("sedDepto").value || null,
        Municipio: byId("sedMuni").value || null,
        Direccion_exacta: byId("sedDir").value || null,
        sede_principal_id: byId("sedPrincipal").value ? Number(byId("sedPrincipal").value) : null,
      };
      if (!body.Nombre) return alert("El nombre de sede es obligatorio.");

      let r, j;
      if (!id) {
        r = await fetch(`${API_BASE}/usuarios/sedes`, { method: "POST", headers: authHeaders(), body: JSON.stringify(body) });
        j = await r.json();
        if (!j.ok) return alert(j.msg || "Error creando sede");
        alert("Sede creada correctamente.");
      } else {
        r = await fetch(`${API_BASE}/usuarios/sedes/${id}`, { method: "PUT", headers: authHeaders(), body: JSON.stringify(body) });
        j = await r.json();
        if (!j.ok) return alert(j.msg || "Error actualizando sede");
        alert("Sede actualizada.");
      }

      // Refrescar catálogos y selects del modal usuario + tabla sedes
      await loadSedesList();
      await loadCatalogos();
      byId("pSede").innerHTML = cache.sedes.map((s) => `<option value="${s.idSedes}">${esc(s.Nombre)}</option>`).join("");
      fillFiltros();
    }

    async function deleteSede(id) {
      if (!confirm("¿Eliminar esta sede? Esta acción no se puede deshacer.")) return;
      const r = await fetch(`${API_BASE}/usuarios/sedes/${id}`, { method: "DELETE", headers: authHeaders() });
      const j = await r.json();
      if (!j.ok) return alert(j.msg || "Error eliminando sede");
      await loadSedesList();
      await loadCatalogos();
      byId("pSede").innerHTML = cache.sedes.map((s) => `<option value="${s.idSedes}">${esc(s.Nombre)}</option>`).join("");
      fillFiltros();
    }
  }
})();



async function renderAlumnos(){
  const byId = (id)=>document.getElementById(id);
  const esc = (s="") => String(s).replace(/[&<>"']/g, m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
  const headersAuth = { "Content-Type":"application/json", "Authorization": `Bearer ${localStorage.getItem("mtk_token")||""}` };
  const HOY = new Date().toISOString().slice(0,10);

  function getSession(){
    const role  = (localStorage.getItem("mtk_role")||"").toLowerCase();
    const sedeId= Number(localStorage.getItem("mtk_sedeId")||0);
    const isAdmin  = role === "admin" || role === "secretaria";
    const isSensei = role.includes("sensei");
    const canManageHorariosSede = true;
    return { role, sedeId, isAdmin, isSensei, canManageHorariosSede };
  }
  const SESSION = getSession();

  const fmtDate = (d)=>{
    if (!d) return "";
    if (typeof d === "string") return d.split("T")[0].slice(0,10);
    try { return new Date(d).toISOString().slice(0,10); } catch { return ""; }
  };

  const DAY_MAP = {
    'lunes': 1,'martes': 2,'miércoles': 3,'miercoles': 3,
    'jueves': 4,'viernes': 5,'sábado': 6,'sabado': 6,'domingo': 7
  };
  function inferDiaNumFromLabel(label=""){
    const low = String(label).toLowerCase().trim();
    const m = low.match(/^(lunes|martes|miércoles|miercoles|jueves|viernes|sábado|sabado|domingo)\b/);
    if (!m) return undefined;
    return DAY_MAP[m[1]];
  }
  function filterHorariosForSede(sedeId, ops){
    const s = Number(sedeId);
    if (![1].includes(s)) return ops;
    const ALLOWED = new Set([1,3,5,6]);
    return (ops||[]).filter(o => {
      const dn = (o && (o.diaNum || o.DiaNum)) ? Number(o.diaNum || o.DiaNum) : inferDiaNumFromLabel(o?.label || o?.Dia);
      if (!dn) return true;
      return ALLOWED.has(dn);
    });
  }

  document.getElementById("content").innerHTML = `
    <div class="d-flex justify-content-between align-items-center mb-3">
      <h4 class="mb-0">Alumnos</h4>
      <div class="d-flex flex-wrap gap-2">
        <input id="alSearch" class="form-control form-control-sm" placeholder="Buscar (nombre, apellido)">
        <select id="alSede" class="form-select form-select-sm" style="min-width:220px"></select>
        <select id="alProg" class="form-select form-select-sm" style="min-width:220px"></select>
        <select id="alCinta" class="form-select form-select-sm" style="min-width:220px"></select>
        <input id="alEdadMin" type="number" class="form-control form-control-sm" style="width:110px" placeholder="Edad min">
        <input id="alEdadMax" type="number" class="form-control form-control-sm" style="width:110px" placeholder="Edad max">
        <button id="alRef" class="btn btn-sm btn-outline-secondary"><i class="bi bi-search"></i></button>
        <button id="alNew" class="btn btn-sm btn-primary"><i class="bi bi-person-plus-fill"></i> Nuevo</button>
        <button id="btnHorariosSede" class="btn btn-sm btn-outline-primary"><i class="bi bi-calendar3"></i> Horarios por sede</button>
      </div>
    </div>

    <div class="table-responsive">
      <table class="table table-sm align-middle">
        <thead class="table-light">
          <tr>
            <th>ID</th><th>Nombre</th><th>Edad</th><th>Sede</th><th>Programa</th><th>Cinta</th><th style="width:480px;">Acciones</th>
          </tr>
        </thead>
        <tbody id="alBody"><tr><td colspan="7" class="text-center text-muted">—</td></tr></tbody>
      </table>
    </div>

    <div class="modal fade" id="alModal" tabindex="-1">
      <div class="modal-dialog modal-lg modal-dialog-scrollable">
        <div class="modal-content">
          <div class="modal-header bg-primary text-white py-2">
            <h5 class="modal-title" id="alTitle">Nuevo alumno</h5>
            <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal"></button>
          </div>
          <div class="modal-body">
            <div class="row g-2">
              <div class="col-12"><div class="fw-semibold small text-muted">Datos de Persona</div></div>
              <div class="col-md-6">
                <label for="aPrimerNombre" class="form-label small">Primer nombre <span class="text-danger">*</span></label>
                <input id="aPrimerNombre" class="form-control form-control-sm" placeholder="Ej. Luis">
              </div>
              <div class="col-md-6">
                <label for="aSegundoNombre" class="form-label small">Segundo nombre</label>
                <input id="aSegundoNombre" class="form-control form-control-sm" placeholder="(opcional)">
              </div>
              <div class="col-md-6">
                <label for="aPrimerApellido" class="form-label small">Primer apellido <span class="text-danger">*</span></label>
                <input id="aPrimerApellido" class="form-control form-control-sm" placeholder="Ej. Gómez">
              </div>
              <div class="col-md-6">
                <label for="aSegundoApellido" class="form-label small">Segundo apellido</label>
                <input id="aSegundoApellido" class="form-control form-control-sm" placeholder="(opcional)">
              </div>
              <div class="col-md-6">
                <label for="aTelefono" class="form-label small">Teléfono</label>
                <input id="aTelefono" class="form-control form-control-sm" placeholder="Ej. 5555-5555">
              </div>
              <div class="col-md-6">
                <label for="aEmergencia" class="form-label small">Persona de emergencia</label>
                <input id="aEmergencia" class="form-control form-control-sm" placeholder="Ej. Carmen Gómez">
              </div>
              <div class="col-md-6">
                <label for="aContacto" class="form-label small">Contacto de emergencia</label>
                <input id="aContacto" class="form-control form-control-sm" placeholder="Ej. 5555-6666">
              </div>
              <div class="col-md-3">
                <label for="aEdad" class="form-label small">Edad</label>
                <input id="aEdad" type="number" min="0" class="form-control form-control-sm" placeholder="Ej. 17">
              </div>
              <div class="col-md-3">
                <label for="aFechaNac" class="form-label small">Fecha de nacimiento</label>
                <input id="aFechaNac" type="date" class="form-control form-control-sm">
              </div>
              <div class="col-md-3">
                <label for="aAnioInicio" class="form-label small">Año de inicio</label>
                <input id="aAnioInicio" type="number" class="form-control form-control-sm" placeholder="Ej. 2020">
              </div>
              <div class="col-md-3">
                <label for="aGenero" class="form-label small">Género <span class="text-danger">*</span></label>
                <select id="aGenero" class="form-select form-select-sm"></select>
              </div>
              <div class="col-md-6">
                <label for="aSede" class="form-label small">Sede <span class="text-danger">*</span></label>
                <select id="aSede" class="form-select form-select-sm"></select>
                <div class="form-text">Selecciona la sede primero para ver horarios.</div>
              </div>
              <div class="col-12 small text-muted">
                * Campos obligatorios: Primer nombre, Primer apellido, Sede, Género.
              </div>
              <input type="hidden" id="aIdPersona">
            </div>

            <div id="asigInicialBox">
              <hr class="my-3">
              <div class="row g-2">
                <div class="col-12"><div class="fw-semibold small text-muted">Asignación inicial</div></div>
                <div class="col-md-4">
                  <label for="aPrograma" class="form-label small">Programa</label>
                  <select id="aPrograma" class="form-select form-select-sm"></select>
                </div>
                <div class="col-md-4">
                  <label for="aCintaIni" class="form-label small">Cinta (opcional)</label>
                  <select id="aCintaIni" class="form-select form-select-sm"></select>
                  <div class="form-text">Si no eliges, asigno la primera del programa (Blanca).</div>
                </div>
                <div class="col-md-4">
                  <label for="aHorario" class="form-label small">Día/Hora inicial <span class="text-danger">*</span></label>
                  <select id="aHorario" class="form-select form-select-sm" required></select>
                  <div id="aHorarioHelp" class="text-danger small d-none mt-1">
                    <i class="bi bi-exclamation-triangle"></i> Debes seleccionar un horario.
                  </div>
                </div>
              </div>
            </div>

            <div id="editHorariosBox" class="d-none">
              <hr class="my-3">
              <div class="fw-semibold small text-muted mb-2">Horarios del alumno</div>
              <div class="row g-2 align-items-end">
                <div class="col-md-8">
                  <label for="hAddSel" class="form-label small">Selecciona un día/hora para agregar</label>
                  <select id="hAddSel" class="form-select form-select-sm"></select>
                </div>
                <div class="col-md-4">
                  <button id="hAddBtn" class="btn btn-sm btn-outline-primary w-100">
                    <i class="bi bi-plus-circle"></i> Agregar horario
                  </button>
                </div>
              </div>
              <ul id="hList" class="list-group list-group-sm mt-2"></ul>
              <div class="form-text">Puedes agregar o quitar horarios del alumno.</div>
            </div>
          </div>
          <div class="modal-footer py-2">
            <button class="btn btn-outline-secondary btn-sm" data-bs-dismiss="modal">Cerrar</button>
            <button id="btnGuardarAlumno" class="btn btn-success btn-sm"><i class="bi bi-save2"></i> Guardar</button>
          </div>
        </div>
      </div>
    </div>

    <div class="modal fade" id="cintaModal" tabindex="-1">
      <div class="modal-dialog">
        <div class="modal-content">
          <div class="modal-header bg-dark text-white py-2">
            <h6 class="modal-title">Asignar/Actualizar Cinta</h6>
            <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal"></button>
          </div>
          <div class="modal-body">
            <input type="hidden" id="cintaPersonaId">
            <div class="mb-2">
              <label class="form-label small">Programa</label>
              <select id="cintaProg" class="form-select form-select-sm"></select>
            </div>
            <div>
              <label class="form-label small">Cinta</label>
              <select id="cintaSel" class="form-select form-select-sm"></select>
            </div>
          </div>
          <div class="modal-footer py-2">
            <button class="btn btn-outline-secondary btn-sm" data-bs-dismiss="modal">Cancelar</button>
            <button id="btnGuardarCinta" class="btn btn-success btn-sm"><i class="bi bi-check2-circle"></i> Guardar</button>
          </div>
        </div>
      </div>
    </div>

    <div class="modal fade" id="alDetalleModal" tabindex="-1">
      <div class="modal-dialog modal-lg modal-dialog-scrollable">
        <div class="modal-content">
          <div class="modal-header bg-info text-white py-2">
            <h6 class="modal-title">Detalle del Alumno</h6>
            <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal"></button>
          </div>
          <div class="modal-body">
            <div id="alDetalleBody" class="small"></div>
          </div>
          <div class="modal-footer py-2">
            <button class="btn btn-outline-secondary btn-sm" data-bs-dismiss="modal">Cerrar</button>
          </div>
        </div>
      </div>
    </div>

    <div class="modal fade" id="horariosSedeModal" tabindex="-1">
      <div class="modal-dialog modal-lg modal-dialog-scrollable">
        <div class="modal-content">
          <div class="modal-header bg-secondary text-white py-2">
            <h6 class="modal-title"><i class="bi bi-calendar3"></i> Horarios por sede</h6>
            <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal"></button>
          </div>
          <div class="modal-body">
            <div class="row g-2 align-items-end">
              <div class="col-md-6">
                <label class="form-label small">Sede</label>
                <select id="hSedeSel" class="form-select form-select-sm"></select>
              </div>
              <div class="col-md-6 text-end">
                <button id="hNuevoBtn" class="btn btn-sm btn-outline-primary"><i class="bi bi-plus-circle"></i> Nuevo horario</button>
              </div>
            </div>
            <hr class="my-3">
            <div class="table-responsive">
              <table class="table table-sm align-middle">
                <thead class="table-light">
                  <tr>
                    <th>ID</th>
                    <th>Día</th>
                    <th>Inicio</th>
                    <th>Fin</th>
                    <th style="width:220px;">Acciones</th>
                  </tr>
                </thead>
                <tbody id="hSedeTableBody">
                  <tr><td colspan="5" class="text-center text-muted">—</td></tr>
                </tbody>
              </table>
            </div>
            <hr class="my-3">
            <div class="row g-2">
              <div class="col-12"><div class="fw-semibold small text-muted">Formulario</div></div>
              <input type="hidden" id="hId">
              <div class="col-md-4">
                <label class="form-label small">Día</label>
                <select id="hDia" class="form-select form-select-sm"></select>
              </div>
              <div class="col-md-4">
                <label class="form-label small">Hora inicio</label>
                <input id="hHoraInicio" type="time" class="form-control form-control-sm">
              </div>
              <div class="col-md-4">
                <label class="form-label small">Hora fin</label>
                <input id="hHoraFin" type="time" class="form-control form-control-sm">
              </div>
            </div>
          </div>
          <div class="modal-footer py-2">
            <button class="btn btn-outline-secondary btn-sm" data-bs-dismiss="modal">Cerrar</button>
            <button id="hGuardarBtn" class="btn btn-success btn-sm"><i class="bi bi-save2"></i> Guardar</button>
          </div>
        </div>
      </div>
    </div>

    <div class="modal fade" id="nuevoHorarioModal" tabindex="-1">
      <div class="modal-dialog">
        <div class="modal-content">
          <div class="modal-header bg-primary text-white py-2">
            <h6 class="modal-title"><i class="bi bi-plus-circle"></i> Nuevo horario</h6>
            <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal"></button>
          </div>
          <div class="modal-body">
            <div class="mb-2">
              <label class="form-label small">Sede</label>
              <select id="nhSede" class="form-select form-select-sm"></select>
            </div>
            <div class="mb-2">
              <label class="form-label small">Día</label>
              <select id="nhDia" class="form-select form-select-sm"></select>
            </div>
            <div class="mb-2">
              <label class="form-label small">Hora inicio</label>
              <input id="nhHi" type="time" class="form-control form-control-sm">
            </div>
            <div>
              <label class="form-label small">Hora fin</label>
              <input id="nhHf" type="time" class="form-control form-control-sm">
            </div>
          </div>
          <div class="modal-footer py-2">
            <button class="btn btn-outline-secondary btn-sm" data-bs-dismiss="modal">Cancelar</button>
            <button id="nhGuardar" class="btn btn-success btn-sm"><i class="bi bi-check2-circle"></i> Guardar</button>
          </div>
        </div>
      </div>
    </div>
  `;

  let cache = { sedes:[], generos:[], programas:[], cintas:[], dias:[] };
  let modalAlumno, modalCinta, modalDetalle, modalHorariosSede, modalNuevoHorario;
  let editHorarios = { personaId:null, sedeId:null, horariosDisponibles:[], horariosAsignados:[] };

  const ensureModalAlumno = ()=> (modalAlumno ||= new bootstrap.Modal(byId("alModal")));
  const ensureModalCinta  = ()=> (modalCinta  ||= new bootstrap.Modal(byId("cintaModal")));
  const ensureModalDetalle= ()=> (modalDetalle||= new bootstrap.Modal(byId("alDetalleModal")));
  const ensureModalHorSede= ()=> (modalHorariosSede||= new bootstrap.Modal(byId("horariosSedeModal")));
  const ensureModalNuevoH = ()=> (modalNuevoHorario||= new bootstrap.Modal(byId("nuevoHorarioModal")));

  byId("alRef").onclick = loadAlumnos;
  byId("alNew").onclick = ()=> openNuevo();
  byId("alSearch").addEventListener("keydown", (e)=>{ if (e.key==="Enter") loadAlumnos(); });
  byId("btnGuardarAlumno").onclick = onGuardarAlumno;
  byId("btnGuardarCinta").onclick  = onGuardarCinta;

  byId("btnHorariosSede").onclick = openHorariosSedeModal;

  await loadCatalogos();
  fillFiltros();
  await loadAlumnos();

  function fillFiltros(){
    byId("alSede").innerHTML = `<option value="">Todas las sedes</option>` + cache.sedes.map(s=>`<option value="${s.idSedes}">${esc(s.Nombre)}</option>`).join("");
    byId("alProg").innerHTML = `<option value="">Todos los programas</option>` + cache.programas.map(p=>`<option value="${p.idPrograma}">${esc(p.Descripcion)}</option>`).join("");
    byId("alCinta").innerHTML = `<option value="">Todas las cintas</option>` + cache.cintas.map(c=>`<option value="${c.idCinta}" data-prog="${c.Programa_idPrograma}">${esc(c.Color)}</option>`).join("");
    byId("alProg").onchange = ()=>{
      const progId = Number(byId("alProg").value||0);
      const opts = cache.cintas.filter(c => !progId || Number(c.Programa_idPrograma)===progId);
      byId("alCinta").innerHTML = `<option value="">Todas las cintas</option>` + opts.map(c=>`<option value="${c.idCinta}">${esc(c.Color)}</option>`).join("");
    };
  }

  async function loadCatalogos(){
    const j = await fetch(`${API_BASE}/alumnos/catalogos`, { headers: headersAuth }).then(r=>r.json());
    cache.sedes     = j?.data?.sedes     || [];
    cache.generos   = j?.data?.generos   || [];
    cache.programas = j?.data?.programas || [];
    cache.cintas    = j?.data?.cintas    || [];
    const jd = await fetch(`${API_BASE}/alumnos/dias`, { headers: headersAuth }).then(r=>r.json()).catch(()=>({}));
    cache.dias = jd?.ok ? (jd.data||[]) : [
      {idDias:1, Descripcion:"Lunes"},
      {idDias:2, Descripcion:"Martes"},
      {idDias:3, Descripcion:"Miércoles"},
      {idDias:4, Descripcion:"Jueves"},
      {idDias:5, Descripcion:"Viernes"},
      {idDias:6, Descripcion:"Sábado"},
      {idDias:7, Descripcion:"Domingo"},
    ];
  }

  function filtrosQuery(){
    const s = new URLSearchParams();
    const txt = byId("alSearch").value.trim();
    const sedeId = byId("alSede").value;
    const progId = byId("alProg").value;
    const cintaId = byId("alCinta").value;
    const eMin = byId("alEdadMin").value;
    const eMax = byId("alEdadMax").value;
    if (txt) s.set("q", txt);
    if (sedeId) s.set("sedeId", sedeId);
    if (progId) s.set("programaId", progId);
    if (cintaId) s.set("cintaId", cintaId);
    if (eMin) s.set("edadMin", eMin);
    if (eMax) s.set("edadMax", eMax);
    return s.toString();
  }

  async function loadAlumnos(){
    const q = filtrosQuery();
    const j = await fetch(`${API_BASE}/alumnos?${q}`, { headers: headersAuth }).then(r=>r.json());
    const rows = j.ok ? (j.data||[]) : [];
    const tb = byId("alBody");
    if (!rows.length){
      tb.innerHTML = `<tr><td colspan="7" class="text-center text-muted">Sin resultados</td></tr>`;
      return;
    }
    tb.innerHTML = rows.map(r=>{
      const nombre = `${r.Primer_nombre} ${r.Segundo_nombre||""} ${r.Primer_apellido} ${r.Segundo_apellido||""}`.replace(/\s+/g,' ').trim();
      const prog = r.Programa || "-";
      const cinta = r.CintaColor || "-";
      return `
        <tr>
          <td>${r.idPersonas}</td>
          <td>${esc(nombre)}</td>
          <td>${Number(r.Edad||0)}</td>
          <td>${esc(r.Sede||"-")}</td>
          <td>${esc(prog)}</td>
          <td>${esc(cinta)}</td>
          <td class="d-flex flex-wrap gap-1">
            <button class="btn btn-sm btn-outline-secondary" data-act="ver"   data-id="${r.idPersonas}"><i class="bi bi-eye"></i> Ver</button>
            <button class="btn btn-sm btn-outline-primary"   data-act="edit"  data-id="${r.idPersonas}"><i class="bi bi-pencil-square"></i> Editar</button>
            <button class="btn btn-sm btn-outline-dark"      data-act="cinta" data-id="${r.idPersonas}"><i class="bi bi-award-fill"></i> Cinta</button>
            <button class="btn btn-sm btn-outline-danger"    data-act="del"   data-id="${r.idPersonas}"><i class="bi bi-trash"></i> Eliminar</button>
          </td>
        </tr>
      `;
    }).join("");

    tb.querySelectorAll("button[data-act='ver']").forEach(b=> b.onclick = ()=> openVer(Number(b.dataset.id)));
    tb.querySelectorAll("button[data-act='edit']").forEach(b=> b.onclick = ()=> openEditar(Number(b.dataset.id)));
    tb.querySelectorAll("button[data-act='cinta']").forEach(b=> b.onclick = ()=> openCinta(Number(b.dataset.id)));
    tb.querySelectorAll("button[data-act='del']").forEach(b=> b.onclick = ()=> eliminarAlumno(Number(b.dataset.id)));
  }

  async function eliminarAlumno(id){
    if(!confirm("¿Seguro de eliminar este alumno? Se borrarán también sus horarios y cinta asociados.")) return;
    const r = await fetch(`${API_BASE}/alumnos/${id}`, { method:"DELETE", headers: headersAuth });
    const j = await r.json();
    if (!j.ok) return alert(j.msg || "Error eliminando alumno");
    await loadAlumnos();
  }

  function openNuevo(){
    byId("alTitle").textContent = "Nuevo alumno";
    byId("aIdPersona").value = "";
    ["aPrimerNombre","aSegundoNombre","aPrimerApellido","aSegundoApellido","aTelefono","aEmergencia","aContacto","aEdad","aFechaNac","aAnioInicio"].forEach(id=> byId(id).value = "");
    byId("aGenero").innerHTML = cache.generos.map(g=>`<option value="${g.idGeneros}">${esc(g.Descripcion)}</option>`).join("");
    byId("aSede").innerHTML   = cache.sedes.map(s=>`<option value="${s.idSedes}">${esc(s.Nombre)}</option>`).join("");
    byId("asigInicialBox").classList.remove("d-none");
    byId("aHorario").required = true;
    byId("aPrograma").innerHTML = `<option value="">— elegir —</option>` + cache.programas.map(p=>`<option value="${p.idPrograma}">${esc(p.Descripcion)}</option>`).join("");
    byId("aCintaIni").innerHTML = `<option value="">(auto Blanca)</option>`;
    byId("aHorario").innerHTML  = `<option value="">(elige un horario)</option>`;
    byId("aHorarioHelp").classList.add("d-none");
    byId("aSede").onchange = fillHorariosIniciales;
    byId("aPrograma").onchange = ()=>{
      const pid = Number(byId("aPrograma").value||0);
      const opts = cache.cintas.filter(c => Number(c.Programa_idPrograma)===pid);
      byId("aCintaIni").innerHTML = `<option value="">(auto Blanca)</option>` + opts.map(c=>`<option value="${c.idCinta}">${esc(c.Color)}</option>`).join("");
    };
    fillHorariosIniciales();
    byId("editHorariosBox").classList.add("d-none");
    ensureModalAlumno().show();
  }

  async function fetchHorariosSede(sedeId){
    try {
      const r = await fetch(`${API_BASE}/alumnos/horarios?sedeId=${encodeURIComponent(sedeId)}`, { headers: headersAuth });
      if (!r.ok) return [];
      const j = await r.json();
      return j.ok ? (j.data||[]) : [];
    } catch { return []; }
  }
  async function fetchHorariosSedeFallbackAsistencia(sedeId){
    try {
      const r = await fetch(`${API_BASE}/asistencia/horarios?sedeId=${encodeURIComponent(sedeId)}&fecha=${encodeURIComponent(HOY)}`, { headers: headersAuth });
      if (!r.ok) return [];
      const j = await r.json();
      return j.ok ? (j.data||[]) : [];
    } catch { return []; }
  }

  async function fillHorariosIniciales(){
    const sedeId = Number(byId("aSede").value||0);
    const sel = byId("aHorario");
    sel.disabled = true;
    if (!sedeId){ sel.innerHTML = `<option value="">(elige sede)</option>`; return; }
    sel.innerHTML = `<option value="">Cargando...</option>`;
    let ops = await fetchHorariosSede(sedeId);
    if (!ops.length) ops = await fetchHorariosSedeFallbackAsistencia(sedeId);
    ops = filterHorariosForSede(sedeId, ops);
    if (!ops.length){
      sel.innerHTML = `<option value="">(sin horarios para esta sede)</option>`;
      sel.disabled = true;
    } else {
      sel.innerHTML = `<option value="">(elige un horario)</option>` + ops.map(o=>`<option value="${o.id}">${esc(o.label)}</option>`).join("");
      sel.disabled = false;
    }
  }

  async function openEditar(idPersona){
    const j = await fetch(`${API_BASE}/alumnos/${idPersona}`, { headers: headersAuth }).then(r=>r.json());
    if (!j.ok) return alert(j.msg||"Error");
    const p = j.data.persona;
    const horariosAsignados = j.data.horarios || [];
    byId("alTitle").textContent = `Editar alumno #${p.idPersonas}`;
    byId("aIdPersona").value = p.idPersonas;
    byId("aPrimerNombre").value = p.Primer_nombre || "";
    byId("aSegundoNombre").value = p.Segundo_nombre || "";
    byId("aPrimerApellido").value = p.Primer_apellido || "";
    byId("aSegundoApellido").value = p.Segundo_apellido || "";
    byId("aTelefono").value = p.Telefono || "";
    byId("aEmergencia").value = p.Persona_emergencia || "";
    byId("aContacto").value = p.Contacto_emergencia || "";
    byId("aEdad").value = p.Edad || "";
    byId("aFechaNac").value = fmtDate(p.Fecha_nac);
    byId("aAnioInicio").value = p.Año_inicio || "";
    byId("aGenero").innerHTML = cache.generos.map(g=>`<option value="${g.idGeneros}">${esc(g.Descripcion)}</option>`).join("");
    byId("aGenero").value = p.Generos_idGeneros || "";
    byId("aSede").innerHTML   = cache.sedes.map(s=>`<option value="${s.idSedes}">${esc(s.Nombre)}</option>`).join("");
    byId("aSede").value = p.Sedes_idSedes || "";
    byId("aSede").onchange = ()=> refreshHorariosDisponibles(p.idPersonas);
    byId("asigInicialBox").classList.add("d-none");
    byId("aHorario").required = false;
    byId("aPrograma").innerHTML = `<option value="">(sin cambio)</option>`;
    byId("aCintaIni").innerHTML = `<option value="">(sin cambio)</option>`;
    byId("aHorario").innerHTML  = `<option value="">(sin cambio)</option>`;
    byId("aHorarioHelp").classList.add("d-none");
    byId("editHorariosBox").classList.remove("d-none");
    editHorarios.personaId = p.idPersonas;
    editHorarios.sedeId = p.Sedes_idSedes;
    editHorarios.horariosAsignados = horariosAsignados;
    await refreshHorariosDisponibles(p.idPersonas);
    ensureModalAlumno().show();
  }

  async function refreshHorariosDisponibles(personaId){
    const sedeId = Number(byId("aSede").value||0);
    let disponibles = await fetchHorariosSede(sedeId);
    if (!disponibles.length) disponibles = await fetchHorariosSedeFallbackAsistencia(sedeId);
    disponibles = filterHorariosForSede(sedeId, disponibles);
    editHorarios.horariosDisponibles = disponibles;
    const selAdd = byId("hAddSel");
    const btnAdd = byId("hAddBtn");
    if (!disponibles.length){
      selAdd.innerHTML = `<option value="">(sin horarios en esta sede)</option>`;
      selAdd.disabled = true;
      btnAdd.disabled = true;
    } else {
      selAdd.innerHTML = disponibles.map(o=>`<option value="${o.id}">${esc(o.label)}</option>`).join("");
      selAdd.disabled = false;
      btnAdd.disabled = false;
    }
    const ul = byId("hList");
    if (!editHorarios.horariosAsignados.length) {
      ul.innerHTML = `<li class="list-group-item small text-muted">Sin horarios asignados</li>`;
    } else {
      ul.innerHTML = editHorarios.horariosAsignados.map(h=>{
        const label = h.Dia
          ? `${h.Dia} ${String(h.Hora_inicio).slice(0,5)} - ${String(h.Hora_fin).slice(0,5)}`
          : `${String(h.Hora_inicio).slice(0,5)} - ${String(h.Hora_fin).slice(0,5)}`;
        return `
          <li class="list-group-item d-flex justify-content-between align-items-center">
            <span class="small">${esc(label)}</span>
            <button class="btn btn-xs btn-outline-danger" data-del="${h.horarioId}">
              <i class="bi bi-trash"></i>
            </button>
          </li>`;
      }).join("");
      ul.querySelectorAll("button[data-del]").forEach(btn=>{
        btn.onclick = async ()=>{
          const horarioId = Number(btn.getAttribute("data-del"));
          if (!confirm("Quitar este horario del alumno?")) return;
          const rr = await fetch(`${API_BASE}/alumnos/${personaId}/horarios/${horarioId}`, { method:"DELETE", headers: headersAuth });
          const jj = await rr.json();
          if (!jj.ok) return alert(jj.msg||"Error eliminando horario");
          editHorarios.horariosAsignados = editHorarios.horariosAsignados.filter(x=> Number(x.horarioId)!==horarioId );
          await refreshHorariosDisponibles(personaId);
        };
      });
    }
    btnAdd.onclick = async ()=>{
      const horarioId = Number(selAdd.value||0);
      if (!horarioId) return;
      const rr = await fetch(`${API_BASE}/alumnos/${personaId}/horarios`, { method:"POST", headers: headersAuth, body: JSON.stringify({ horarioId }) });
      const jj = await rr.json();
      if (!jj.ok) return alert(jj.msg||"Error agregando horario");
      const j2 = await fetch(`${API_BASE}/alumnos/${personaId}`, { headers: headersAuth }).then(r=>r.json());
      editHorarios.horariosAsignados = (j2.ok ? (j2.data?.horarios || []) : []);
      await refreshHorariosDisponibles(personaId);
    };
  }

  async function onGuardarAlumno(){
    const persona = {
      Primer_nombre: byId("aPrimerNombre").value.trim(),
      Segundo_nombre: byId("aSegundoNombre").value.trim(),
      Primer_apellido: byId("aPrimerApellido").value.trim(),
      Segundo_apellido: byId("aSegundoApellido").value.trim(),
      Telefono: byId("aTelefono").value.trim(),
      Persona_emergencia: byId("aEmergencia").value.trim(),
      Contacto_emergencia: byId("aContacto").value.trim(),
      Edad: Number(byId("aEdad").value || 0),
      Fecha_nac: byId("aFechaNac").value ? byId("aFechaNac").value : null,
      Año_inicio: Number(byId("aAnioInicio").value || 0),
      Sedes_idSedes: Number(byId("aSede").value),
      Generos_idGeneros: Number(byId("aGenero").value),
      Ropa_personas_idRopa_personas: 1
    };
    if (!persona.Primer_nombre || !persona.Primer_apellido || !persona.Sedes_idSedes || !persona.Generos_idGeneros) {
      return alert("Completa: Primer nombre, Primer apellido, Sede, Género.");
    }
    const idPersona = byId("aIdPersona").value;
    if (!idPersona){
      const horarioIdVal = byId("aHorario").value;
      if (!horarioIdVal) {
        byId("aHorarioHelp").classList.remove("d-none");
        return;
      } else {
        byId("aHorarioHelp").classList.add("d-none");
      }
      const programaId = Number(byId("aPrograma").value || 0) || null;
      const cintaId    = Number(byId("aCintaIni").value || 0) || null;
      const horarioId  = Number(horarioIdVal);
      const payload = { persona, asignacion: { programaId, cintaId, horarioId } };
      const r = await fetch(`${API_BASE}/alumnos`, { method:"POST", headers: headersAuth, body: JSON.stringify(payload) });
      const j = await r.json();
      if (!j.ok) return alert(j.msg || "Error creando alumno con asignaciones");
      ensureModalAlumno().hide();
      await loadAlumnos();
    } else {
      const payload = { persona };
      const r = await fetch(`${API_BASE}/alumnos/${idPersona}`, { method:"PUT", headers: headersAuth, body: JSON.stringify(payload) });
      const j = await r.json();
      if (!j.ok) return alert(j.msg || "Error actualizando alumno");
      ensureModalAlumno().hide();
      await loadAlumnos();
    }
  }

  function openCinta(idPersona){
    byId("cintaPersonaId").value = idPersona;
    byId("cintaProg").innerHTML = cache.programas.map(p=>`<option value="${p.idPrograma}">${esc(p.Descripcion)}</option>`).join("");
    const fillCintas = ()=>{
      const progId = Number(byId("cintaProg").value||0);
      const opts = cache.cintas.filter(c => Number(c.Programa_idPrograma)===progId);
      byId("cintaSel").innerHTML = opts.map(c=>`<option value="${c.idCinta}">${esc(c.Color)}</option>`).join("");
    };
    byId("cintaProg").onchange = fillCintas;
    fillCintas();
    ensureModalCinta().show();
  }

  async function onGuardarCinta(){
    const idPersona = Number(byId("cintaPersonaId").value);
    const cintaId = Number(byId("cintaSel").value);
    if (!idPersona || !cintaId) return alert("Selecciona programa y cinta.");
    const r = await fetch(`${API_BASE}/alumnos/${idPersona}/cinta`, {
      method:"PUT",
      headers: headersAuth,
      body: JSON.stringify({ cintaId })
    });
    const j = await r.json();
    if (!j.ok) return alert(j.msg || "Error guardando cinta");
    ensureModalCinta().hide();
    await loadAlumnos();
  }

  async function openVer(idPersona){
    const j = await fetch(`${API_BASE}/alumnos/${idPersona}`, { headers: headersAuth }).then(r=>r.json());
    if (!j.ok) return alert(j.msg||"Error cargando alumno");
    const p = j.data.persona;
    const belt = j.data.cinta;
    const horarios = j.data.horarios || [];
    const sedeName = (cache.sedes.find(s=> Number(s.idSedes)===Number(p.Sedes_idSedes))?.Nombre) || String(p.Sedes_idSedes||"-");
    const generoNombre = cache.generos.find(g => Number(g.idGeneros) === Number(p.Generos_idGeneros))?.Descripcion || "-";
    const nombre = `${p.Primer_nombre} ${p.Segundo_nombre||""} ${p.Primer_apellido} ${p.Segundo_apellido||""}`.replace(/\s+/g,' ').trim();
    const horariosHTML = horarios.length
      ? `<ul class="mb-0">${horarios.map(h=>{
          const label = h.Dia
            ? `${h.Dia} ${String(h.Hora_inicio).slice(0,5)} - ${String(h.Hora_fin).slice(0,5)}`
            : `${String(h.Hora_inicio).slice(0,5)} - ${String(h.Hora_fin).slice(0,5)}`;
          return `<li>${esc(label)}</li>`;
        }).join("")}</ul>`
      : `<span class="text-muted">Sin horarios asignados</span>`;
    byId("alDetalleBody").innerHTML = `
      <div class="row g-2">
        <div class="col-12"><div class="fw-semibold text-muted">Información general</div></div>
        <div class="col-md-6">
          <div><b>Nombre:</b> ${esc(nombre)}</div>
          <div><b>Edad:</b> ${esc(p.Edad ?? "-")}</div>
          <div><b>Fecha de nacimiento:</b> ${esc(fmtDate(p.Fecha_nac) || "-")}</div>
          <div><b>Año inicio:</b> ${esc(p.Año_inicio || "-")}</div>
        </div>
        <div class="col-md-6">
          <div><b>Teléfono:</b> ${esc(p.Telefono || "-")}</div>
          <div><b>Emergencia:</b> ${esc(p.Persona_emergencia || "-")} (${esc(p.Contacto_emergencia || "-")})</div>
          <div><b>Sede:</b> ${esc(sedeName)}</div>
          <div><b>Género:</b> ${esc(generoNombre)}</div>
        </div>
        <div class="col-12 mt-3"><div class="fw-semibold text-muted">Programa/Cinta</div></div>
        <div class="col-12">
          ${belt ? `<b>Programa:</b> ${esc(belt.Programa)} &nbsp; | &nbsp; <b>Cinta:</b> ${esc(belt.Color)} (id ${belt.idCinta})` : `<span class="text-muted">Sin cinta asignada</span>`}
        </div>
        <div class="col-12 mt-3"><div class="fw-semibold text-muted">Horarios</div></div>
        <div class="col-12">
          ${horariosHTML}
        </div>
      </div>
    `;
    ensureModalDetalle().show();
  }

  function resetFormHorSede(){
    byId("hId").value = "";
    byId("hDia").value = "";
    byId("hHoraInicio").value = "";
    byId("hHoraFin").value = "";
  }

  function fillSedesSelectForModal(){
    const sel = byId("hSedeSel");
    sel.innerHTML = cache.sedes.map(s=>`<option value="${s.idSedes}">${esc(s.Nombre)}</option>`).join("");
    sel.disabled = false;
  }

  function fillDiasSelects(){
    const dayOpts = cache.dias.map(d=>`<option value="${d.idDias}">${esc(d.Descripcion)}</option>`).join("");
    byId("hDia").innerHTML = `<option value="">— elegir —</option>` + dayOpts;
    byId("nhDia").innerHTML = `<option value="">— elegir —</option>` + dayOpts;
  }

  async function loadHorariosDeSede(){
    const sedeId = Number(byId("hSedeSel").value||0);
    const tb = byId("hSedeTableBody");
    tb.innerHTML = `<tr><td colspan="5" class="text-center text-muted">Cargando...</td></tr>`;
    try {
      const r = await fetch(`${API_BASE}/alumnos/gestor-horarios?sedeId=${encodeURIComponent(sedeId)}`, { headers: headersAuth });
      const j = await r.json();
      const rows = j.ok ? (j.data||[]) : [];
      if (!rows.length){
        tb.innerHTML = `<tr><td colspan="5" class="text-center text-muted">Sin horarios</td></tr>`;
        return;
      }
      tb.innerHTML = rows.map(h=>`
        <tr>
          <td>${h.idHorarioDia}</td>
          <td>${esc(h.dia || "")}</td>
          <td>${esc(String(h.horaInicio||"").slice(0,5))}</td>
          <td>${esc(String(h.horaFin||"").slice(0,5))}</td>
          <td class="d-flex gap-1">
            <button class="btn btn-sm btn-outline-primary" data-edit="${h.idHorarioDia}"><i class="bi bi-pencil-square"></i> Editar</button>
            <button class="btn btn-sm btn-outline-danger"  data-del="${h.idHorarioDia}"><i class="bi bi-trash"></i> Eliminar</button>
          </td>
        </tr>
      `).join("");
      tb.querySelectorAll("button[data-edit]").forEach(b=>{
        b.onclick = ()=>{
          const tr = b.closest("tr");
          const id = Number(b.getAttribute("data-edit"));
          const diaName = tr.children[1].textContent.trim();
          const inicio  = tr.children[2].textContent.trim();
          const fin     = tr.children[3].textContent.trim();
          const diaObj  = cache.dias.find(d=> String(d.Descripcion).toLowerCase() === diaName.toLowerCase());
          byId("hId").value = id;
          byId("hDia").value = diaObj ? String(diaObj.idDias) : "";
          byId("hHoraInicio").value = inicio;
          byId("hHoraFin").value = fin;
        };
      });
      tb.querySelectorAll("button[data-del]").forEach(b=>{
        b.onclick = async ()=>{
          const id = Number(b.getAttribute("data-del"));
          if (!confirm("¿Eliminar este horario de la sede?")) return;
          const r = await fetch(`${API_BASE}/alumnos/gestor-horarios/${encodeURIComponent(id)}`, { method:"DELETE", headers: headersAuth });
          const j = await r.json();
          if (!j.ok) return alert(j.msg || "Error eliminando horario");
          resetFormHorSede();
          await loadHorariosDeSede();
        };
      });
    } catch (e) {
      tb.innerHTML = `<tr><td colspan="5" class="text-center text-danger">Error cargando horarios</td></tr>`;
    }
  }

  function openHorariosSedeModal(){
    fillSedesSelectForModal();
    fillDiasSelects();
    resetFormHorSede();
    loadHorariosDeSede();
    byId("hSedeSel").onchange = ()=>{
      resetFormHorSede();
      loadHorariosDeSede();
    };
    byId("hNuevoBtn").onclick = ()=>{
      openNuevoHorarioModal();
    };
    byId("hGuardarBtn").onclick = onGuardarHorarioSede;
    ensureModalHorSede().show();
  }

  async function onGuardarHorarioSede(){
    const sedeId = Number(byId("hSedeSel").value||0);
    const id     = Number(byId("hId").value||0);
    const diaId  = Number(byId("hDia").value||0);
    const horaInicio = (byId("hHoraInicio").value||"").trim() ? `${byId("hHoraInicio").value.trim()}:00`.replace(/:(\d{2}):00$/,":$1:00") : "";
    const horaFin    = (byId("hHoraFin").value||"").trim() ? `${byId("hHoraFin").value.trim()}:00`.replace(/:(\d{2}):00$/,":$1:00") : "";
    if (!sedeId)  return alert("Selecciona la sede.");
    if (!diaId)   return alert("Selecciona el día.");
    if (!horaInicio || !horaFin) return alert("Completa hora inicio y fin.");
    if (horaFin <= horaInicio) return alert("La hora fin debe ser mayor a la de inicio.");
    if (!id){
      const r = await fetch(`${API_BASE}/alumnos/gestor-horarios`, { method:"POST", headers: headersAuth, body: JSON.stringify({ sedeId, diaId, horaInicio, horaFin }) });
      const j = await r.json();
      if (!j.ok) return alert(j.msg || "Error creando horario");
    } else {
      const r = await fetch(`${API_BASE}/alumnos/gestor-horarios/${encodeURIComponent(id)}`, { method:"PUT", headers: headersAuth, body: JSON.stringify({ sedeId, diaId, horaInicio, horaFin }) });
      const j = await r.json();
      if (!j.ok) return alert(j.msg || "Error actualizando horario");
    }
    resetFormHorSede();
    await loadHorariosDeSede();
  }

  function openNuevoHorarioModal(){
    const selS = byId("nhSede");
    const selD = byId("nhDia");
    selS.innerHTML = cache.sedes.map(s=>`<option value="${s.idSedes}">${esc(s.Nombre)}</option>`).join("");
    selD.innerHTML = `<option value="">— elegir —</option>` + cache.dias.map(d=>`<option value="${d.idDias}">${esc(d.Descripcion)}</option>`).join("");
    selS.disabled = false;
    byId("nhHi").value = "";
    byId("nhHf").value = "";
    byId("nhGuardar").onclick = onGuardarNuevoHorario;
    ensureModalNuevoH().show();
  }

  async function onGuardarNuevoHorario(){
    const sedeId = Number(byId("nhSede").value||0);
    const diaId = Number(byId("nhDia").value||0);
    const hi = (byId("nhHi").value||"").trim();
    const hf = (byId("nhHf").value||"").trim();
    if (!sedeId) return alert("Selecciona la sede.");
    if (!diaId) return alert("Selecciona el día.");
    if (!hi || !hf) return alert("Completa horas.");
    if (hf <= hi) return alert("La hora fin debe ser mayor a la de inicio.");
    const horaInicio = `${hi}:00`.replace(/:(\d{2}):00$/,":$1:00");
    const horaFin = `${hf}:00`.replace(/:(\d{2}):00$/,":$1:00");
    const r = await fetch(`${API_BASE}/alumnos/gestor-horarios`, {
      method:"POST",
      headers: headersAuth,
      body: JSON.stringify({ sedeId, diaId, horaInicio, horaFin })
    });
    const j = await r.json();
    if (!j.ok) return alert(j.msg || "Error creando horario");
    ensureModalNuevoH().hide();
    if (byId("horariosSedeModal").classList.contains("show")) {
      await loadHorariosDeSede();
    }
    if (byId("aSede") && Number(byId("aSede").value||0) === sedeId) {
      await fillHorariosIniciales();
    }
  }
}








// ============================================================
// 🔹 Render Calendario - MTK Dashboard COMPLETO
// ============================================================
function renderCalendario() {
  const byId = (id) => document.getElementById(id);
  const esc = (s = "") =>
    String(s).replace(/[&<>"']/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));
  const sDate = (d) => d.toISOString().slice(0, 10);

  // ------------------------------------------------------------
  // HTML PRINCIPAL
  // ------------------------------------------------------------
  byId("content").innerHTML = `
    <div class="d-flex justify-content-between align-items-center mb-3">
      <h4 class="fw-semibold"><i class="bi bi-calendar3 text-danger"></i> Calendario de Actividades</h4>
      <div class="d-flex gap-2">
        <select id="calSede" class="form-select form-select-sm" style="min-width:220px"></select>
        <input id="calDesde" type="date" class="form-control form-control-sm" style="width:140px">
        <input id="calHasta" type="date" class="form-control form-control-sm" style="width:140px">
        <button id="calRef" class="btn btn-sm btn-outline-secondary"><i class="bi bi-arrow-repeat"></i></button>
        <button id="calMes" class="btn btn-sm btn-outline-info"><i class="bi bi-list-ul"></i> Actividades del mes</button>
        <button id="calPdf" class="btn btn-sm btn-danger"><i class="bi bi-file-earmark-pdf"></i> PDF</button>
        <button id="calAdd" class="btn btn-sm btn-primary"><i class="bi bi-plus-circle"></i> Nuevo</button>
      </div>
    </div>

    <div id="calendar" class="bg-white p-3 rounded shadow-sm"></div>

    <!-- Modal Evento -->
    <div class="modal fade" id="modalEvento" tabindex="-1" aria-hidden="true">
      <div class="modal-dialog modal-lg modal-dialog-centered">
        <div class="modal-content shadow">
          <div class="modal-header bg-danger text-white">
            <h5 class="modal-title"><i class="bi bi-calendar-plus"></i> Evento</h5>
            <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal"></button>
          </div>
          <div class="modal-body">
            <div class="row g-2">
              <div class="col-md-6">
                <label class="form-label small">Título</label>
                <input id="evTitulo" class="form-control form-control-sm">
              </div>
              <div class="col-md-6">
                <label class="form-label small">Tipo</label>
                <select id="evTipo" class="form-select form-select-sm">
                  <option value="entrenamiento">Entrenamiento</option>
                  <option value="promocion_cinta">Promoción de Cinta</option>
                  <option value="seminario_combate">Seminario de Combate</option>
                  <option value="seminario_defensa">Seminario de Defensa</option>
                  <option value="torneo">Torneo</option>
                  <option value="reunion">Reunión</option>
                  <option value="otro">Otro</option>
                </select>
              </div>
              <div class="col-12">
                <label class="form-label small">Descripción</label>
                <textarea id="evDescripcion" class="form-control form-control-sm" rows="2"></textarea>
              </div>
              <div class="col-md-6">
                <label class="form-label small">Inicio</label>
                <input id="evInicio" type="datetime-local" class="form-control form-control-sm">
              </div>
              <div class="col-md-6">
                <label class="form-label small">Fin</label>
                <input id="evFin" type="datetime-local" class="form-control form-control-sm">
              </div>
              <div class="col-md-6">
                <label class="form-label small">Color</label>
                <input id="evColor" type="color" class="form-control form-control-sm" value="#0d6efd">
              </div>
              <div class="col-md-6">
                <label class="form-label small">Visibilidad</label>
                <select id="evVisibilidad" class="form-select form-select-sm">
                  <option value="sede">Solo sede</option>
                  <option value="todas">Todas las sedes</option>
                  <option value="sensei">Sensei</option>
                  <option value="alumnos">Alumnos</option>
                </select>
              </div>
            </div>
          </div>
          <div class="modal-footer">
            <button id="evEliminar" class="btn btn-outline-danger btn-sm me-auto d-none"><i class="bi bi-trash"></i> Eliminar</button>
            <button id="evGuardar" class="btn btn-primary btn-sm"><i class="bi bi-save2"></i> Guardar</button>
            <button class="btn btn-secondary btn-sm" data-bs-dismiss="modal">Cancelar</button>
          </div>
        </div>
      </div>
    </div>

    <!-- Modal Actividades del Mes -->
    <div class="modal fade" id="modalMes" tabindex="-1" aria-hidden="true">
      <div class="modal-dialog modal-lg modal-dialog-centered">
        <div class="modal-content shadow">
          <div class="modal-header bg-info text-white">
            <h5 class="modal-title"><i class="bi bi-list-ul"></i> Actividades del Mes</h5>
            <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal"></button>
          </div>
          <div class="modal-body">
            <table class="table table-sm align-middle">
              <thead class="table-light"><tr><th>#</th><th>Título</th><th>Tipo</th><th>Inicio</th><th>Fin</th><th>Sede</th></tr></thead>
              <tbody id="mesBody"><tr><td colspan="6" class="text-center text-muted">Cargando...</td></tr></tbody>
            </table>
          </div>
          <div class="modal-footer">
            <button id="mesPdf" class="btn btn-danger btn-sm"><i class="bi bi-file-earmark-pdf"></i> PDF</button>
            <button class="btn btn-secondary btn-sm" data-bs-dismiss="modal">Cerrar</button>
          </div>
        </div>
      </div>
    </div>
  `;

  // ------------------------------------------------------------
  // VARIABLES GLOBALES
  // ------------------------------------------------------------
  let calendar = null;
  let modal = new bootstrap.Modal(byId("modalEvento"));
  let modalMes = new bootstrap.Modal(byId("modalMes"));
  let eventoActual = null;

  // ------------------------------------------------------------
  // INICIALIZACIÓN
  // ------------------------------------------------------------
  (async () => {
    await loadSedes();
    initFechas();
    initCalendar();
    loadEventos();
    bindEventos();
  })();

  // ------------------------------------------------------------
  // CARGAR SEDES
  // ------------------------------------------------------------
  async function loadSedes() {
    try {
      const r = await fetch(`${API_BASE}/pagos/catalogos`).then((r) => r.json());
      const sedes = r?.data?.sedes || [];
      byId("calSede").innerHTML = sedes.map((s) => `<option value="${s.idSedes}">${esc(s.Nombre)}</option>`).join("");
    } catch {
      alert("Error cargando sedes");
    }
  }

  // ------------------------------------------------------------
  // FECHAS PREDETERMINADAS
  // ------------------------------------------------------------
  function initFechas() {
    const d1 = new Date(); d1.setDate(1);
    const d2 = new Date(); d2.setMonth(d2.getMonth() + 1, 0);
    byId("calDesde").value = sDate(d1);
    byId("calHasta").value = sDate(d2);
  }

  // ------------------------------------------------------------
  // FULLCALENDAR
  // ------------------------------------------------------------
  function initCalendar() {
    const el = byId("calendar");
    calendar = new FullCalendar.Calendar(el, {
      initialView: "dayGridMonth",
      locale: "es",
      height: "auto",
      selectable: true,
      headerToolbar: {
        left: "prev,next today",
        center: "title",
        right: "dayGridMonth,timeGridWeek,listMonth"
      },
      dateClick: (info) => onNuevo(info.dateStr),
      eventClick: (info) => onEditar(info.event),
    });
    calendar.render();
  }

  // ------------------------------------------------------------
  // CARGAR EVENTOS
  // ------------------------------------------------------------
  async function loadEventos() {
    const sedeId = byId("calSede").value;
    const desde = byId("calDesde").value;
    const hasta = byId("calHasta").value;
    const r = await fetch(`${API_BASE}/calendario?sedeId=${sedeId}&desde=${desde}&hasta=${hasta}`).then((r) => r.json());
    calendar.removeAllEvents();
    if (r.ok && r.data.length) {
      r.data.forEach((ev) => {
        calendar.addEvent({
          id: ev.idCalendario,
          title: ev.titulo,
          start: ev.fecha_inicio,
          end: ev.fecha_fin,
          color: ev.color || "#0d6efd",
          extendedProps: { tipo: ev.tipo, descripcion: ev.descripcion, sede: ev.sede }
        });
      });
    }
  }

  // ------------------------------------------------------------
  // EVENTOS DE BOTONES
  // ------------------------------------------------------------
  function bindEventos() {
    byId("calRef").onclick = loadEventos;
    byId("calPdf").onclick = onExportPdf;
    byId("calAdd").onclick = () => onNuevo();
    byId("evGuardar").onclick = onGuardar;
    byId("evEliminar").onclick = onEliminar;
    byId("calMes").onclick = onVerMes;
  }

  // ------------------------------------------------------------
  // CREAR NUEVO EVENTO
  // ------------------------------------------------------------
  function onNuevo(fecha = null) {
    eventoActual = null;
    byId("evTitulo").value = "";
    byId("evDescripcion").value = "";
    byId("evTipo").value = "otro";
    byId("evInicio").value = fecha ? `${fecha}T09:00` : "";
    byId("evFin").value = fecha ? `${fecha}T10:00` : "";
    byId("evColor").value = "#0d6efd";
    byId("evVisibilidad").value = "sede";
    byId("evEliminar").classList.add("d-none");
    modal.show();
  }

  // ------------------------------------------------------------
  // EDITAR EVENTO
  // ------------------------------------------------------------
  function onEditar(ev) {
    eventoActual = ev;
    byId("evTitulo").value = ev.title;
    byId("evDescripcion").value = ev.extendedProps.descripcion || "";
    byId("evTipo").value = ev.extendedProps.tipo || "otro";
    byId("evInicio").value = ev.startStr?.slice(0, 16) || "";
    byId("evFin").value = ev.endStr?.slice(0, 16) || "";
    byId("evColor").value = ev.backgroundColor || "#0d6efd";
    byId("evVisibilidad").value = "sede";
    byId("evEliminar").classList.remove("d-none");
    modal.show();
  }

  // ------------------------------------------------------------
  // GUARDAR EVENTO (CREAR / EDITAR)
  // ------------------------------------------------------------
  async function onGuardar() {
    const payload = {
      titulo: byId("evTitulo").value.trim(),
      descripcion: byId("evDescripcion").value.trim(),
      tipo: byId("evTipo").value,
      fecha_inicio: byId("evInicio").value,
      fecha_fin: byId("evFin").value,
      color: byId("evColor").value,
      sede_id: Number(byId("calSede").value),
      visibilidad: byId("evVisibilidad").value
    };
    if (!payload.titulo || !payload.fecha_inicio) return alert("Completa título y fecha inicio.");

    const url = eventoActual
      ? `${API_BASE}/calendario/${eventoActual.id}`
      : `${API_BASE}/calendario`;
    const method = eventoActual ? "PUT" : "POST";

    const r = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    }).then((r) => r.json());
    if (!r.ok) return alert(r.msg || "Error guardando evento");

    modal.hide();
    loadEventos();
  }

  // ------------------------------------------------------------
  // ELIMINAR EVENTO
  // ------------------------------------------------------------
  async function onEliminar() {
    if (!eventoActual) return;
    if (!confirm("¿Eliminar este evento?")) return;
    const r = await fetch(`${API_BASE}/calendario/${eventoActual.id}`, { method: "DELETE" }).then((r) => r.json());
    if (!r.ok) return alert(r.msg || "Error eliminando evento");
    modal.hide();
    loadEventos();
  }

  // ------------------------------------------------------------
  // EXPORTAR PDF
  // ------------------------------------------------------------
  function onExportPdf() {
    const sedeId = byId("calSede").value;
    const desde = byId("calDesde").value;
    const hasta = byId("calHasta").value;
    const url = `${API_BASE}/calendario/pdf?sedeId=${sedeId}&desde=${desde}&hasta=${hasta}`;
    window.open(url, "_blank");
  }

  // ------------------------------------------------------------
  // MODAL: ACTIVIDADES DEL MES
  // ------------------------------------------------------------
  async function onVerMes() {
    const sedeId = byId("calSede").value;
    const r = await fetch(`${API_BASE}/calendario/mes?sedeId=${sedeId}`).then((r) => r.json());
    const tb = byId("mesBody");
    if (!r.ok || !r.data.length) {
      tb.innerHTML = `<tr><td colspan="6" class="text-center text-muted">No hay actividades este mes</td></tr>`;
    } else {
      tb.innerHTML = r.data
        .map(
          (x, i) => `
        <tr>
          <td>${i + 1}</td>
          <td>${esc(x.titulo)}</td>
          <td>${esc(x.tipo)}</td>
          <td>${esc(x.fecha_inicio?.replace("T", " ").slice(0, 16))}</td>
          <td>${esc(x.fecha_fin?.replace("T", " ").slice(0, 16))}</td>
          <td>${esc(x.sede)}</td>
        </tr>`
        )
        .join("");
    }
    byId("mesPdf").onclick = () => onExportPdf();
    modalMes.show();
  }
}


function renderPerfil() {
  if (!user || !token) {
    document.getElementById("content").innerHTML = `<div class="alert alert-warning m-0">Sesión no iniciada</div>`;
    return;
  }

  const byId = id => document.getElementById(id);

  document.getElementById("content").innerHTML = `
    <style>
      .profile-card {
        animation: fadeInUp 0.6s ease;
        border-radius: 1rem;
        transition: .3s;
      }
      .profile-card:hover {
        transform: translateY(-3px);
        box-shadow: 0 6px 16px rgba(0,0,0,0.1);
      }
      @keyframes fadeInUp {
        from { opacity: 0; transform: translateY(20px); }
        to { opacity: 1; transform: translateY(0); }
      }
    </style>

    <div class="d-flex justify-content-between align-items-center mb-3">
      <h4 class="fw-bold text-primary mb-0"><i class="bi bi-person-circle"></i> Mi Perfil</h4>
      <button id="pfRef" class="btn btn-sm btn-outline-primary">
        <i class="bi bi-arrow-clockwise"></i> Recargar
      </button>
    </div>

    <div class="card shadow-sm profile-card">
      <div class="card-header bg-primary text-white py-2">
        <strong>Datos personales y cuenta</strong>
      </div>
      <div class="card-body small row g-2">
        <div class="col-md-6">
          <label>Nombre</label>
          <input id="pfPrimerNombre" class="form-control form-control-sm" readonly>
        </div>
        <div class="col-md-6">
          <label>Apellido</label>
          <input id="pfPrimerApellido" class="form-control form-control-sm" readonly>
        </div>
        <div class="col-md-6">
          <label>Teléfono</label>
          <input id="pfTelefono" class="form-control form-control-sm">
        </div>
        <div class="col-md-6">
          <label>Edad</label>
          <input id="pfEdad" type="number" class="form-control form-control-sm">
        </div>
        <div class="col-md-6">
          <label>Nacimiento</label>
          <input id="pfFechaNac" type="date" class="form-control form-control-sm">
        </div>
        <div class="col-md-6">
          <label>Email</label>
          <input id="pfEmail" class="form-control form-control-sm" readonly>
        </div>
        <div class="col-md-6">
          <label>Nickname</label>
          <input id="pfNick" class="form-control form-control-sm">
        </div>
        <div class="col-md-6">
          <label>Rol</label>
          <input id="pfRol" class="form-control form-control-sm" readonly>
        </div>
        <div class="col-md-6">
          <label>Sede</label>
          <input id="pfSede" class="form-control form-control-sm" readonly>
        </div>
        <div class="col-md-6">
          <button id="btnCambiarPass" class="btn btn-sm btn-outline-warning w-100 mt-2">
            <i class="bi bi-key"></i> Cambiar contraseña
          </button>
        </div>
      </div>
    </div>

    <div class="text-end mt-4">
      <button id="btnGuardarPerfil" class="btn btn-success btn-lg shadow-sm">
        <i class="bi bi-check2-circle"></i> Guardar cambios
      </button>
    </div>

    <div class="toast align-items-center text-bg-success border-0 position-fixed bottom-0 end-0 m-3" id="perfilToast" role="alert">
      <div class="d-flex">
        <div class="toast-body" id="perfilToastMsg"></div>
        <button type="button" class="btn-close btn-close-white me-2 m-auto" data-bs-dismiss="toast"></button>
      </div>
    </div>
  `;

  // ===== Helpers =====
  const authHeaders = () => ({ "Authorization": `Bearer ${token}` });
  const showToast = (msg, tipo="success") => {
    const el = byId("perfilToast");
    byId("perfilToastMsg").textContent = msg;
    el.className = `toast align-items-center text-bg-${tipo} border-0 position-fixed bottom-0 end-0 m-3`;
    new bootstrap.Toast(el).show();
  };

  // ===== Cargar perfil =====
  async function loadPerfil() {
    const r = await fetch(`${API_BASE}/perfil`, { headers: authHeaders() });
    const j = await r.json();
    if (!j.ok) return alert(j.msg || "Error cargando perfil");
    const { usuario, persona } = j.data;
    byId("pfPrimerNombre").value = persona.Primer_nombre || "";
    byId("pfPrimerApellido").value = persona.Primer_apellido || "";
    byId("pfTelefono").value = persona.Telefono || "";
    byId("pfEdad").value = persona.Edad || "";
    byId("pfFechaNac").value = persona.Fecha_nac ? persona.Fecha_nac.substring(0,10) : "";
    byId("pfEmail").value = usuario.email || "";
    byId("pfNick").value = usuario.nickname || "";
    byId("pfRol").value = usuario.RolNombre || "";
    byId("pfSede").value = persona.SedeNombre || "";
  }

  // ===== Guardar =====
  async function onGuardar() {
    const persona = {
      Telefono: byId("pfTelefono").value.trim(),
      Edad: Number(byId("pfEdad").value || 0),
      Fecha_nac: byId("pfFechaNac").value || null
    };
    const usuario = { nickname: byId("pfNick").value.trim() };
    const r = await fetch(`${API_BASE}/perfil`, {
      method: "PUT",
      headers: { ...authHeaders(), "Content-Type": "application/json" },
      body: JSON.stringify({ persona, usuario })
    });
    const j = await r.json();
    if (!j.ok) return alert(j.msg || "Error guardando");
    showToast("Perfil actualizado correctamente.");
    loadPerfil();
  }

  // ===== Cambiar contraseña =====
  async function cambiarPassword() {
    const p = prompt("Ingrese nueva contraseña:");
    if (p === null) return;
    const pass = p.trim();
    if (!pass) return alert("Contraseña vacía");
    const r = await fetch(`${API_BASE}/perfil/password`, {
      method: "PUT",
      headers: { ...authHeaders(), "Content-Type": "application/json" },
      body: JSON.stringify({ pasword: pass })
    });
    const j = await r.json();
    if (!j.ok) return alert(j.msg || "Error cambiando contraseña");
    showToast("Contraseña actualizada correctamente.");
  }

  // ===== Eventos =====
  byId("pfRef").addEventListener("click", loadPerfil);
  byId("btnGuardarPerfil").addEventListener("click", onGuardar);
  byId("btnCambiarPass").addEventListener("click", cambiarPassword);

  loadPerfil();
}




function renderNotificaciones() {
  if (!user || !token) {
    document.getElementById("content").innerHTML = `<div class="alert alert-warning m-0">Sesión no iniciada</div>`;
    return;
  }

  const rol = user.rol;
  const byId = id => document.getElementById(id);
  const authHeaders = () => ({ "Authorization": `Bearer ${token}` });

  document.getElementById("content").innerHTML = `
    <style>
      .notif-card { transition: all 0.3s ease; border-left: 5px solid #0d6efd; }
      .notif-card:hover { transform: translateY(-3px); box-shadow: 0 4px 10px rgba(0,0,0,0.15); }
      .notif-header { background: linear-gradient(90deg, #0d6efd 0%, #007bff 100%); color: #fff; border-radius: .5rem .5rem 0 0; }
      .notif-empty { background: #f8f9fa; border-radius: .5rem; padding: 2rem; text-align: center; color: #6c757d; animation: fadeIn .3s ease; }
      @keyframes fadeIn { from{opacity:0; transform: translateY(5px);} to{opacity:1; transform: translateY(0);} }
    </style>

    <div class="d-flex justify-content-between align-items-center mb-3">
      <h4 class="text-primary mb-0 d-flex align-items-center gap-2">
        <i class="bi bi-bell-fill fs-4"></i> Notificaciones
      </h4>
      ${(rol === "Administrador" || rol === "Secretaria")
        ? `<button id="btnNuevaNotif" class="btn btn-sm btn-primary shadow-sm">
             <i class="bi bi-plus-circle"></i> Nueva
           </button>` : ""}
    </div>

    <div id="notifContainer">
      <div class="text-center text-muted py-3">
        <div class="spinner-border spinner-border-sm text-primary"></div>
        <span class="ms-2">Cargando notificaciones...</span>
      </div>
    </div>

    <!-- Modal Ver Detalle -->
    <div class="modal fade" id="modalVerNotif" tabindex="-1">
      <div class="modal-dialog modal-dialog-centered">
        <div class="modal-content shadow-lg border-0">
          <div class="modal-header notif-header py-2">
            <h5 id="notifTituloModal" class="modal-title fw-bold"></h5>
            <button class="btn-close btn-close-white" data-bs-dismiss="modal"></button>
          </div>
          <div class="modal-body">
            <p id="notifMensajeModal" class="mb-3 text-secondary small"></p>
            <div id="notifFechaModal" class="text-end text-muted small"></div>
          </div>
          <div class="modal-footer py-2">
            <button class="btn btn-outline-secondary btn-sm" data-bs-dismiss="modal">
              <i class="bi bi-x-lg"></i> Cerrar
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- Modal Nueva Notificación -->
    <div class="modal fade" id="modalNuevaNotif" tabindex="-1">
      <div class="modal-dialog modal-lg modal-dialog-scrollable">
        <div class="modal-content shadow border-0">
          <div class="modal-header notif-header py-2">
            <h5 class="modal-title fw-semibold"><i class="bi bi-megaphone"></i> Nueva Notificación</h5>
            <button class="btn-close btn-close-white" data-bs-dismiss="modal"></button>
          </div>
          <div class="modal-body">
            <div class="row g-3">
              <div class="col-md-6"><input id="notifTitulo" class="form-control form-control-sm" placeholder="Título *"></div>
              <div class="col-md-12"><textarea id="notifMensaje" class="form-control form-control-sm" rows="4" placeholder="Mensaje *"></textarea></div>
              <div class="col-md-6">
                <label class="small fw-semibold">Destino</label>
                <select id="notifDestino" class="form-select form-select-sm">
                  <option value="">Seleccione...</option>
                  <option value="todos_usuarios">Todos los usuarios</option>
                  <option value="todos_admins">Todos los administradores</option>
                  <option value="todas_secretarias">Todas las secretarias</option>
                  <option value="todos_senseis">Todos los senseis</option>
                  <option value="senseis_sede">Senseis de sede específica</option>
                  <option value="usuario_especifico">Usuario específico</option>
                </select>
              </div>
              <div class="col-md-6 d-none" id="notifSedeGroup">
                <label class="small fw-semibold">Seleccione sede</label>
                <select id="notifSede" class="form-select form-select-sm"></select>
              </div>
              <div class="col-md-6 d-none" id="notifUsuarioGroup">
                <label class="small fw-semibold">Seleccione usuario</label>
                <select id="notifUsuario" class="form-select form-select-sm"></select>
              </div>
            </div>
          </div>
          <div class="modal-footer py-2">
            <button class="btn btn-outline-secondary btn-sm" data-bs-dismiss="modal"><i class="bi bi-x-circle"></i> Cancelar</button>
            <button id="btnEnviarNotif" class="btn btn-success btn-sm"><i class="bi bi-send"></i> Enviar</button>
          </div>
        </div>
      </div>
    </div>
  `;

  const modalVer = new bootstrap.Modal(byId("modalVerNotif"));
  const modalNueva = new bootstrap.Modal(byId("modalNuevaNotif"));

  // --- Carga por rol ---
  if (rol === "Administrador" || rol === "Secretaria") {
    loadEnviadas();
    byId("btnNuevaNotif").addEventListener("click", async () => {
      await cargarCatalogos();
      modalNueva.show();
    });
    byId("notifDestino").addEventListener("change", e => toggleDestino(e.target.value));
    byId("btnEnviarNotif").addEventListener("click", enviarNotificacion);
  } else {
    loadRecibidas();
  }

  // ===== RECIBIDAS (Sensei / cualquier rol) =====
  async function loadRecibidas() {
    const r = await fetch(`${API_BASE}/notificaciones/recibidas`, { headers: authHeaders() });
    const j = await r.json();
    if (!j.ok) return alert(j.msg || "Error cargando notificaciones.");
    renderRecibidas(j.data);
    // refrescar badge
    if (window.refreshNotifBadge) window.refreshNotifBadge();
  }

  function renderRecibidas(data) {
    if (!data.length) {
      byId("notifContainer").innerHTML = `<div class="notif-empty">No tienes notificaciones.</div>`;
      return;
    }
    byId("notifContainer").innerHTML = data.map(n => `
      <div class="card notif-card mb-2 shadow-sm ${n.leido ? '' : 'border-primary border-2'}">
        <div class="card-body py-2 d-flex justify-content-between align-items-center">
          <div>
            <div class="fw-semibold text-dark">${n.titulo}</div>
            <div class="small text-muted">${new Date(n.fecha_envio).toLocaleString()} · ${n.enviadoPorNombre}</div>
          </div>
          <div class="d-flex align-items-center gap-2">
            ${n.leido ? `<span class="badge bg-secondary">Leída</span>` : `<span class="badge bg-primary">Nueva</span>`}
            <button class="btn btn-sm btn-outline-primary" data-id="${n.idNotificacion}"><i class="bi bi-eye"></i></button>
          </div>
        </div>
      </div>
    `).join("");

    byId("notifContainer").querySelectorAll("button[data-id]").forEach(btn =>
      btn.addEventListener("click", () => verDetalle(btn.dataset.id))
    );
  }

  // ===== ENVIADAS (Admin / Sec) =====
  async function loadEnviadas() {
    const r = await fetch(`${API_BASE}/notificaciones/enviadas`, { headers: authHeaders() });
    const j = await r.json();
    if (!j.ok) return alert(j.msg || "Error cargando notificaciones enviadas.");
    if (!j.data.length) {
      byId("notifContainer").innerHTML = `<div class="notif-empty">No has enviado notificaciones.</div>`;
      return;
    }

    byId("notifContainer").innerHTML = `
      <div class="table-responsive shadow-sm rounded">
        <table class="table table-hover align-middle mb-0">
          <thead class="table-primary text-center">
            <tr><th>Título</th><th>Destino</th><th>Fecha</th><th>Acciones</th></tr>
          </thead>
          <tbody>
            ${j.data.map(n => `
              <tr>
                <td class="fw-semibold">${n.titulo}</td>
                <td><span class="badge bg-light text-dark">${n.tipo_destino}</span></td>
                <td>${new Date(n.fecha_envio).toLocaleString()}</td>
                <td class="text-center">
                  <button class="btn btn-sm btn-outline-primary" data-act="ver" data-id="${n.idNotificacion}">
                    <i class="bi bi-eye"></i>
                  </button>
                  <button class="btn btn-sm btn-outline-danger" data-act="del" data-id="${n.idNotificacion}">
                    <i class="bi bi-trash"></i>
                  </button>
                </td>
              </tr>
            `).join("")}
          </tbody>
        </table>
      </div>
    `;

    byId("notifContainer").querySelectorAll("button[data-act='ver']").forEach(b =>
      b.addEventListener("click", () => verDetalle(b.dataset.id))
    );
    byId("notifContainer").querySelectorAll("button[data-act='del']").forEach(b =>
      b.addEventListener("click", () => eliminarNotif(b.dataset.id))
    );
  }

  // ===== Ver detalle (Admin/Sec usa /:id, otros usan /recibidas) =====
  async function verDetalle(id) {
    let notif = null;

    if (rol === "Administrador" || rol === "Secretaria") {
      const r = await fetch(`${API_BASE}/notificaciones/${id}`, { headers: authHeaders() });
      const j = await r.json();
      if (!j.ok) return alert(j.msg || "Error al obtener detalle.");
      notif = j.data;
    } else {
      const r = await fetch(`${API_BASE}/notificaciones/recibidas`, { headers: authHeaders() });
      const j = await r.json();
      notif = j.data.find(n => n.idNotificacion == id);
    }
    if (!notif) return alert("Notificación no encontrada.");

    byId("notifTituloModal").textContent = notif.titulo;
    byId("notifMensajeModal").textContent = notif.mensaje;
    byId("notifFechaModal").textContent = `Enviado el ${new Date(notif.fecha_envio).toLocaleString()} por ${notif.enviadoPorNombre}`;
    modalVer.show();

    // marcar como leída (solo receptores)
    if (rol !== "Administrador" && rol !== "Secretaria" && !notif.leido) {
      await fetch(`${API_BASE}/notificaciones/${id}/leer`, { method: "PUT", headers: authHeaders() });
      // actualizar lista + badge
      loadRecibidas();
    }
  }

  // ===== Eliminar (solo remitente) =====
  async function eliminarNotif(id) {
    if (!confirm("¿Eliminar esta notificación?")) return;
    const r = await fetch(`${API_BASE}/notificaciones/${id}/eliminar`, { method: "DELETE", headers: authHeaders() });
    const j = await r.json();
    if (!j.ok) return alert(j.msg || "Error eliminando notificación");
    alert("Notificación eliminada correctamente.");
    loadEnviadas();
  }

  // ===== Nueva notificación =====
  async function cargarCatalogos() {
    // sedes
    let sedes = [];
    try {
      // si tienes un endpoint /sedes
      const rs = await fetch(`${API_BASE}/sedes`, { headers: authHeaders() });
      const js = await rs.json();
      sedes = js?.data || [];
    } catch(_) { /* fallback abajo */ }

    if (!sedes.length) {
      // fallback desde /usuarios/catalogos
      const rc = await fetch(`${API_BASE}/usuarios/catalogos`, { headers: authHeaders() });
      const jc = await rc.json();
      sedes = jc?.data?.sedes || [];
    }

    // usuarios (para "usuario_especifico")
    const ru = await fetch(`${API_BASE}/usuarios/listar`, { headers: authHeaders() });
    const ju = await ru.json();
    const usuarios = ju?.data || [];

    byId("notifSede").innerHTML = sedes.map(s => `<option value="${s.idSedes}">${s.Nombre}</option>`).join("");
    byId("notifUsuario").innerHTML = usuarios.map(u => `<option value="${u.idUsuarios}">${u.email} - ${u.nickname}</option>`).join("");
  }

  function toggleDestino(valor) {
    byId("notifSedeGroup").classList.toggle("d-none", valor !== "senseis_sede");
    byId("notifUsuarioGroup").classList.toggle("d-none", valor !== "usuario_especifico");
  }

  async function enviarNotificacion() {
    const titulo = byId("notifTitulo").value.trim();
    const mensaje = byId("notifMensaje").value.trim();
    const tipo_destino = byId("notifDestino").value;
    const sede_id = byId("notifSede").value || null;
    const usuario_id = byId("notifUsuario").value || null;

    if (!titulo || !mensaje || !tipo_destino) return alert("Completa todos los campos obligatorios.");

    const r = await fetch(`${API_BASE}/notificaciones/enviar`, {
      method: "POST",
      headers: { ...authHeaders(), "Content-Type": "application/json" },
      body: JSON.stringify({ titulo, mensaje, tipo_destino, sede_id, usuario_id })
    });
    const j = await r.json();
    if (!j.ok) return alert(j.msg || "Error enviando notificación");
    modalNueva.hide();
    alert("✅ Notificación enviada correctamente.");
    loadEnviadas();

    // refrescar badge por si el remitente también es destinatario (p.ej. todos_usuarios)
    if (window.refreshNotifBadge) window.refreshNotifBadge();
  }
}


// ============================= RENDER SPARTANS (Miembros, Entrenos, Asistencia, Categorías, Reportes) =============================
// ============================= RENDER SPARTANS (Miembros · Entrenamientos · Asistencia · Categorías) =============================
// Requisitos del backend activos (prefijo /spartans):
//   GET    /miembros
//   GET    /miembros/:id
//   POST   /miembros                { persona_id, rol_equipo, observaciones? }
//   DELETE /miembros/:id            (inactiva o elimina según implementación de backend; aquí lo tratamos como INACTIVAR)
//   GET    /candidatos              (alumnos de Gym Central)
//   GET    /entrenos
//   POST   /entrenos                { fecha: "YYYY-MM-DD HH:mm:ss", descripcion? }   ← DB actual sin tipo/sede_id
//   GET    /asistencia/:entrenoId   → { miembros:[{idMiembro,nombre}], asistencia:[{miembro_id,estado,observaciones}] }
//   POST   /asistencia/:entrenoId   { lista:[{miembro_id,estado,observacion}] }
//   GET    /categorias
//   POST   /categorias              { descripcion }
//   GET    /miembros/:id/categorias → [{ idCategoria, Descripcion }]
//   POST   /miembros/:id/categorias { categorias: [idCategoria_torneos,...] }
//
// IMPORTANTE: Se excluyen Dashboard y Reportes como solicitaste.
// Nota: Este archivo no incluye etiquetas <script> ni </script>.

async function renderSpartans() {
  // ============================= CONFIG BÁSICA =============================
  const API = `${API_BASE}/spartans`;
  const byId = (id) => document.getElementById(id);
  const sel = (q, r = document) => r.querySelector(q);
  const selAll = (q, r = document) => Array.from(r.querySelectorAll(q));
  const esc = (s = "") =>
    String(s).replace(/[&<>"']/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));
  const token = localStorage.getItem("mtk_token") || "";
  const headersAuth = { "Content-Type": "application/json", Authorization: `Bearer ${token}` };

  // Formateadores y utils
  const isValidDate = (v) => !isNaN(new Date(v).getTime());
  const fmtDT = (v) => { try { const d = new Date(v); return isValidDate(d) ? d.toLocaleString() : String(v); } catch { return v; } };
  const fmtDate = (v) => { try { const d = new Date(v); if (!isValidDate(d)) return v; const mm = String(d.getMonth()+1).padStart(2,'0'); const dd = String(d.getDate()).padStart(2,'0'); return `${d.getFullYear()}-${mm}-${dd}`; } catch { return v; } };
  const todayYMD = () => { const d = new Date(); const mm = String(d.getMonth()+1).padStart(2,'0'); const dd = String(d.getDate()).padStart(2,'0'); return `${d.getFullYear()}-${mm}-${dd}`; };
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  function debounce(fn, wait=250){ let t; return (...a)=>{ clearTimeout(t); t = setTimeout(()=>fn(...a), wait); }; }

  // Roles y acceso
  let userRol = null;
  try {
    if (typeof user !== "undefined" && user && user.rol) userRol = user.rol;
    else userRol = JSON.parse(localStorage.getItem("mtk_user") || "null")?.rol || null;
  } catch { userRol = null; }
  if (!token) { byId("content").innerHTML = `<div class="alert alert-warning m-0">Sesión no iniciada</div>`; return; }
  if (!["Administrador", "Secretaria"].includes(userRol)) {
    byId("content").innerHTML = `<div class="alert alert-danger m-0">No tienes permiso para acceder a este módulo.</div>`;
    return;
  }

  // ============================= ESTADO GLOBAL UI =============================
  const state = {
    // Miembros
    miembros: [],
    miembrosFiltrados: [],
    miembrosSearch: "",
    miembrosSort: { field: "nombre", dir: "asc" },
    miembrosPage: 1,
    miembrosPageSize: 10,
    miembroActivoDetalle: null,

    // Entrenos y asistencia
    entrenos: [],
    entrenoSel: null,

    // Categorías
    catsCache: null,

    // Cargas y flags
    loading: { miembros:false, entrenos:false, asistencia:false, categorias:false }
  };

  // ============================= UTIL UI =============================
  function createModal(html) {
    const el = document.createElement("div");
    el.className = "modal fade";
    el.innerHTML = html.trim();
    document.body.appendChild(el);
    const bs = new bootstrap.Modal(el);
    el.addEventListener("hidden.bs.modal", () => el.remove());
    return { el, bs };
  }

  function toast(msg, type = "info", delay = 2600) {
    const id = `t_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const wrap = sel("#toastWrap") || (() => {
      const w = document.createElement("div");
      w.id = "toastWrap";
      w.style.position = "fixed";
      w.style.top = "12px";
      w.style.right = "12px";
      w.style.zIndex = "20000";
      document.body.appendChild(w);
      return w;
    })();
    const el = document.createElement("div");
    el.id = id;
    el.className = `toast align-items-center text-bg-${type} border-0 show`;
    el.setAttribute("role", "alert"); el.setAttribute("aria-live", "assertive"); el.setAttribute("aria-atomic", "true");
    el.innerHTML = `<div class="d-flex"><div class="toast-body">${esc(msg)}</div><button type="button" class="btn-close btn-close-white me-2 m-auto" data-bs-dismiss="toast"></button></div>`;
    wrap.appendChild(el);
    setTimeout(() => { try { el.remove(); } catch {} }, delay);
  }

  async function confirmBox(opts = {}) {
    const title = esc(opts.title || "Confirmar");
    const msg = esc(opts.msg || "¿Deseas continuar?");
    const yes = esc(opts.okText || "Sí");
    const no = esc(opts.cancelText || "Cancelar");
    return new Promise((resolve) => {
      const { el, bs } = createModal(`
        <div class="modal-dialog modal-dialog-centered">
          <div class="modal-content">
            <div class="modal-header bg-primary text-white py-2">
              <h6 class="modal-title">${title}</h6>
              <button class="btn-close btn-close-white" data-bs-dismiss="modal"></button>
            </div>
            <div class="modal-body">${msg}</div>
            <div class="modal-footer py-2">
              <button class="btn btn-secondary btn-sm" data-bs-dismiss="modal">${no}</button>
              <button id="ok" class="btn btn-primary btn-sm">${yes}</button>
            </div>
          </div>
        </div>
      `);
      bs.show();
      sel("#ok", el).onclick = () => { resolve(true); bs.hide(); };
      el.addEventListener("hidden.bs.modal", () => resolve(false), { once: true });
    });
  }

  function buildPager(total, page, pageSize) {
    const pages = Math.max(1, Math.ceil(total / pageSize));
    const items = [];
    const mk = (p) => `<li class="page-item ${p === page ? "active" : ""}"><a class="page-link" href="#" data-p="${p}">${p}</a></li>`;
    const range = (from, to) => { for (let i = from; i <= to; i++) items.push(mk(i)); };
    if (pages <= 7) range(1, pages);
    else {
      items.push(mk(1)); if (page > 4) items.push(`<li class="page-item disabled"><span class="page-link">…</span></li>`);
      const start = Math.max(2, page - 1); const end = Math.min(pages - 1, page + 1); range(start, end);
      if (page < pages - 3) items.push(`<li class="page-item disabled"><span class="page-link">…</span></li>`); items.push(mk(pages));
    }
    return `<nav><ul class="pagination pagination-sm m-0">${items.join("")}</ul></nav>`;
  }

  function sortArray(arr, field, dir) {
    const d = dir === "desc" ? -1 : 1;
    return [...arr].sort((a, b) => {
      const va = (a[field] ?? "").toString().toLowerCase();
      const vb = (b[field] ?? "").toString().toLowerCase();
      if (va < vb) return -1 * d; if (va > vb) return 1 * d; return 0;
    });
  }

  function csvFromArray(headers, rows) {
    const line = (a) => a.map((x) => `"${String(x ?? "").replace(/"/g, '""')}"`).join(",");
    return [line(headers)].concat(rows.map((r) => line(r))).join("\n");
  }

  // ============================= API HELPERS =============================
  async function apiGet(url, opts = {}) {
    const r = await fetch(url, { headers: headersAuth, ...opts });
    if (!r.ok) {
      let msg = "Error de red";
      try { const j = await r.json(); msg = j.msg || msg; } catch {}
      return { ok:false, msg };
    }
    if (r.headers.get("content-type")?.includes("text/html"))
      return { ok:false, msg: "Respuesta HTML inesperada (¿ruta incorrecta?)" };
    try { return await r.json(); } catch { return { ok:false, msg:"JSON inválido" }; }
  }
  async function apiPost(url, body) {
    const r = await fetch(url, { method: "POST", headers: headersAuth, body: JSON.stringify(body||{}) });
    if (!r.ok) {
      let msg = "Error de red";
      try { const j = await r.json(); msg = j.msg || msg; } catch {}
      return { ok:false, msg };
    }
    try { return await r.json(); } catch { return { ok:false, msg:"JSON inválido" }; }
  }
  async function apiDel(url) {
    const r = await fetch(url, { method: "DELETE", headers: headersAuth });
    if (!r.ok) {
      let msg = "Error de red";
      try { const j = await r.json(); msg = j.msg || msg; } catch {}
      return { ok:false, msg };
    }
    try { return await r.json(); } catch { return { ok:false, msg:"JSON inválido" }; }
  }

  // ============================= LOADERS =============================
  async function loadMiembros() {
    state.loading.miembros = true;
    const j = await apiGet(`${API}/miembros`);
    state.loading.miembros = false;
    if (!j.ok) { toast(j.msg || "Error miembros", "danger"); state.miembros = []; state.miembrosFiltrados = []; return; }
    state.miembros = (j.data||[]).map((m)=>({ ...m, nombre:`${m.Primer_nombre} ${m.Primer_apellido}` }));
    filterMiembros();
  }

  function filterMiembros() {
    const q = state.miembrosSearch.trim().toLowerCase();
    const rows = q
      ? state.miembros.filter((m) =>
          (`${m.Primer_nombre} ${m.Primer_apellido}`.toLowerCase().includes(q) ||
          (m.sede_nombre || "").toLowerCase().includes(q) ||
          (m.rol_equipo || "").toLowerCase().includes(q) ||
          (m.estado || "").toLowerCase().includes(q)))
      : [...state.miembros];
    const sorted = sortArray(rows, state.miembrosSort.field, state.miembrosSort.dir);
    state.miembrosFiltrados = sorted;
  }

  async function loadEntrenos() {
    state.loading.entrenos = true;
    const j = await apiGet(`${API}/entrenos`);
    state.loading.entrenos = false;
    if (!j.ok) { toast(j.msg || "Error entrenos","danger"); state.entrenos = []; return; }
    // DB actual: { idEntreno, fecha (datetime), descripcion (text) }
    state.entrenos = j.data || [];
  }

  async function loadCategorias(force = false) {
    if (state.catsCache && !force) return state.catsCache;
    state.loading.categorias = true;
    const j = await apiGet(`${API}/categorias`);
    state.loading.categorias = false;
    if (!j.ok) { toast(j.msg || "Error categorías","danger"); state.catsCache = []; return []; }
    state.catsCache = j.data || [];
    return state.catsCache;
  }

  // ============================= MARCO DE LA VISTA =============================
  byId("content").innerHTML = `
    <style>
      .hero-spartans{background:linear-gradient(90deg,#d63384,#dc3545);border-radius:.75rem}
      .hero-spartans img{max-height:120px;object-fit:contain}
      .tab-btn{border:none;border-bottom:3px solid transparent;font-weight:500}
      .tab-btn.active{border-color:#dc3545;color:#dc3545}
      .card-ghost{transition:.25s;border-left:5px solid #dc3545}
      .card-ghost:hover{transform:translateY(-2px);box-shadow:0 6px 12px rgba(0,0,0,.1)}
      .estado-chip{display:inline-block;padding:.15rem .5rem;border-radius:999px;border:1px solid #dee2e6;margin-right:.35rem;cursor:pointer}
      .estado-chip.active{background:#dc3545;color:#fff;border-color:#dc3545}
      .spinner-inline{display:inline-block;width:1rem;height:1rem;border:.15em solid rgba(220,53,69,.15);border-top-color:#dc3545;border-radius:50%;animation:spin .7s linear infinite;vertical-align:middle}
      @keyframes spin{to{transform:rotate(360deg)}}
      .toolbar-slim .form-control,.toolbar-slim .form-select{height:32px;padding:2px 8px}
      .toolbar-slim .btn{height:32px;display:flex;align-items:center}
      .table-sticky thead th{position:sticky;top:0;background:#fff;z-index:1}
      .w-36{width:36px}
      .minw-300{min-width:300px}
      .pointer{cursor:pointer}
      .text-clip{max-width:480px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    </style>
    <div class="hero-spartans p-4 mb-3 d-flex align-items-center justify-content-between text-white shadow-sm">
      <div>
        <h3 class="mb-1 fw-bold">Equipo de Competencia <span class="text-warning">SPARTANS</span></h3>
        <div class="small">Miembros · Entrenamientos · Asistencia · Categorías</div>
      </div>
      <img src="Logospartans.jpg" alt="Spartans" class="bg-white rounded shadow p-2">
    </div>

    <div class="d-flex gap-2 mb-3 flex-wrap">
      <button class="btn btn-light tab-btn active" id="tabMiembros"><i class="bi bi-people"></i> Miembros</button>
      <button class="btn btn-light tab-btn" id="tabEntrenos"><i class="bi bi-calendar2-week"></i> Entrenamientos</button>
      <button class="btn btn-light tab-btn" id="tabAsistencia"><i class="bi bi-check2-square"></i> Asistencia</button>
      <button class="btn btn-light tab-btn" id="tabCategorias"><i class="bi bi-tags"></i> Categorías</button>
    </div>

    <div id="spartansView"></div>
  `;

  const tabs = ["Miembros","Entrenos","Asistencia","Categorias"];
  tabs.forEach((t) => byId(`tab${t}`).addEventListener("click", () => setTab(t.toLowerCase())));
  setTab("miembros");

  function activateTab(name) {
    selAll(".tab-btn").forEach((b) => b.classList.remove("active"));
    const el = byId(`tab${name.charAt(0).toUpperCase() + name.slice(1)}`); if (el) el.classList.add("active");
  }
  async function setTab(tab) {
    activateTab(tab);
    if (tab === "miembros") await viewMiembros();
    if (tab === "entrenos") await viewEntrenos();
    if (tab === "asistencia") await viewAsistencia();
    if (tab === "categorias") await viewCategorias();
  }

  // ============================= SECCIÓN: MIEMBROS =============================
  async function viewMiembros() {
    await loadMiembros();
    byId("spartansView").innerHTML = `
      <div class="card card-ghost p-3 mb-2 toolbar-slim">
        <div class="row g-2 align-items-end">
          <div class="col-12 col-md-3">
            <label class="small m-0">Buscar</label>
            <input id="mSearch" class="form-control form-control-sm" placeholder="Nombre, sede, rol o estado">
          </div>
          <div class="col-6 col-md-2">
            <label class="small m-0">Ordenar</label>
            <select id="mSortField" class="form-select form-select-sm">
              <option value="nombre">Nombre</option>
              <option value="sede_nombre">Sede</option>
              <option value="rol_equipo">Rol</option>
              <option value="estado">Estado</option>
            </select>
          </div>
          <div class="col-6 col-md-2">
            <label class="small m-0">Dirección</label>
            <select id="mSortDir" class="form-select form-select-sm">
              <option value="asc">Asc</option>
              <option value="desc">Desc</option>
            </select>
          </div>
          <div class="col-6 col-md-2">
            <label class="small m-0">Tamaño</label>
            <select id="mPageSize" class="form-select form-select-sm">
              <option>10</option><option>20</option><option>50</option>
            </select>
          </div>
          <div class="col-6 col-md-3 text-end">
            <div class="d-flex justify-content-end gap-2">
              <button id="btnAddMiembro" class="btn btn-primary btn-sm"><i class="bi bi-person-plus"></i> Agregar</button>
              <button id="btnCSV" class="btn btn-outline-secondary btn-sm" title="Exportar filtrados"><i class="bi bi-filetype-csv"></i></button>
            </div>
          </div>
        </div>
      </div>
      <div class="table-responsive card card-ghost p-0 table-sticky">
        <table class="table table-hover align-middle mb-0">
          <thead class="table-light">
            <tr>
              <th>Nombre</th><th>Sede</th><th>Rol</th><th>Estado</th>
              <th class="text-center">Acciones</th>
            </tr>
          </thead>
          <tbody id="tbodyMiembros">
            <tr><td colspan="5" class="text-center text-muted py-3">Cargando...</td></tr>
          </tbody>
        </table>
      </div>
      <div class="d-flex justify-content-between align-items-center mt-2">
        <div class="small text-muted" id="mInfo"></div>
        <div id="mPager"></div>
      </div>
    `;

    // Set UI defaults
    byId("mPageSize").value = String(state.miembrosPageSize);
    byId("mSortField").value = state.miembrosSort.field;
    byId("mSortDir").value = state.miembrosSort.dir;
    byId("mSearch").value = state.miembrosSearch;

    const applyFilters = () => {
      state.miembrosSearch = byId("mSearch").value;
      state.miembrosSort.field = byId("mSortField").value;
      state.miembrosSort.dir = byId("mSortDir").value;
      state.miembrosPageSize = Number(byId("mPageSize").value);
      state.miembrosPage = 1;
      filterMiembros();
      paintMiembros();
    };
    byId("mSearch").oninput = debounce(applyFilters, 200);
    byId("mSortField").onchange = applyFilters;
    byId("mSortDir").onchange = applyFilters;
    byId("mPageSize").onchange = applyFilters;

    byId("btnCSV").onclick = () => {
      const headers = ["Nombre","Sede","Rol","Estado","Ingreso"];
      const rows = state.miembrosFiltrados.map((m)=>[
        `${m.Primer_nombre} ${m.Primer_apellido}`,
        m.sede_nombre||"",
        m.rol_equipo||"",
        m.estado||"",
        m.fecha_ingreso||""
      ]);
      const data = csvFromArray(headers, rows);
      const blob = new Blob([data], {type:"text/csv;charset=utf-8;"});
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = "spartans_miembros.csv"; a.click(); URL.revokeObjectURL(url);
    };

    byId("btnAddMiembro").onclick = () => openModalAgregarMiembro();

    function paintMiembros() {
      const tbody = byId("tbodyMiembros");
      const total = state.miembrosFiltrados.length;
      const size = state.miembrosPageSize;
      const pages = Math.max(1, Math.ceil(total / size));
      if (state.miembrosPage > pages) state.miembrosPage = pages;
      const start = (state.miembrosPage - 1) * size;
      const rows = state.miembrosFiltrados.slice(start, start + size);

      if (!rows.length) {
        tbody.innerHTML = `<tr><td colspan="5" class="text-center text-muted py-3">Sin resultados.</td></tr>`;
      } else {
        tbody.innerHTML = rows.map((m)=>`
          <tr>
            <td class="text-clip">${esc(m.Primer_nombre)} ${esc(m.Primer_apellido)}</td>
            <td>${esc(m.sede_nombre || "Sin sede")}</td>
            <td>${esc(m.rol_equipo || "")}</td>
            <td><span class="badge ${m.estado==="Activo"?"bg-success":"bg-secondary"}">${esc(m.estado||"")}</span></td>
            <td class="text-center">
              <div class="btn-group btn-group-sm">
                <button class="btn btn-outline-secondary" data-act="detail" data-id="${m.idMiembro}" title="Detalle"><i class="bi bi-eye"></i></button>
                <button class="btn btn-outline-primary" data-act="cats" data-id="${m.idMiembro}" title="Categorías"><i class="bi bi-tags"></i></button>
                <button class="btn btn-outline-warning" data-act="edit" data-id="${m.idMiembro}" title="Editar"><i class="bi bi-pencil-square"></i></button>
                <button class="btn btn-outline-danger" data-act="inact" data-id="${m.idMiembro}" title="Inactivar"><i class="bi bi-person-dash"></i></button>
              </div>
            </td>
          </tr>
        `).join("");

        selAll("button[data-act='detail']", tbody).forEach((b)=> b.onclick = ()=> openModalMiembroDetalle(Number(b.dataset.id)));
        selAll("button[data-act='cats']", tbody).forEach((b)=> b.onclick = ()=> openModalCategoriasMiembro(Number(b.dataset.id)));
        selAll("button[data-act='edit']", tbody).forEach((b)=> b.onclick = ()=> openModalEditarMiembro(Number(b.dataset.id)));
        selAll("button[data-act='inact']", tbody).forEach((b)=> b.onclick = ()=> inactivarMiembro(Number(b.dataset.id)));
      }

      byId("mInfo").textContent = `Mostrando ${rows.length} de ${total}`;
      byId("mPager").innerHTML = buildPager(total, state.miembrosPage, size);
      selAll("#mPager a.page-link").forEach((a)=>a.onclick = (ev)=>{ ev.preventDefault(); state.miembrosPage = Number(a.dataset.p); paintMiembros(); });
    }
    paintMiembros();
  }

  // ---- Acciones de miembros (inactivar) ----
  async function inactivarMiembro(idMiembro) {
    const ok = await confirmBox({ title:"Inactivar miembro", msg:"¿Deseas inactivar este miembro?" });
    if (!ok) return;
    const r = await apiDel(`${API}/miembros/${idMiembro}`);
    if (!r.ok) { toast(r.msg || "No se pudo inactivar","danger"); return; }
    toast("Miembro inactivado","success");
    await loadMiembros();
    setTab("miembros");
  }

  // ---- Modal: Agregar miembro ----
  async function openModalAgregarMiembro() {
    const cand = await apiGet(`${API}/candidatos`);
    if (!cand.ok) { toast(cand.msg || "Error cargando candidatos","danger"); return; }
    const { el, bs } = createModal(`
      <div class="modal-dialog modal-dialog-centered modal-lg">
        <div class="modal-content">
          <div class="modal-header bg-danger text-white py-2">
            <h6 class="modal-title">Agregar miembro al equipo</h6>
            <button class="btn-close btn-close-white" data-bs-dismiss="modal"></button>
          </div>
          <div class="modal-body">
            <div class="row g-3">
              <div class="col-md-7">
                <label class="small">Alumno (Gym Central)</label>
                <select id="selAlumno" class="form-select form-select-sm">
                  <option value="">Seleccione...</option>
                  ${(cand.data||[]).map(p=>`<option value="${p.idPersonas}">${esc(p.Primer_nombre)} ${esc(p.Primer_apellido)}</option>`).join("")}
                </select>
              </div>
              <div class="col-md-5">
                <label class="small">Rol en el equipo</label>
                <select id="selRol" class="form-select form-select-sm">
                  <option>Competidor</option>
                  <option>Coach</option>
                  <option>Asistente</option>
                </select>
              </div>
              <div class="col-12">
                <label class="small">Observaciones</label>
                <input id="txtObs" class="form-control form-control-sm" placeholder="Opcional">
              </div>
            </div>
          </div>
          <div class="modal-footer py-2">
            <button class="btn btn-secondary btn-sm" data-bs-dismiss="modal">Cancelar</button>
            <button id="btnGuardarMiembro" class="btn btn-success btn-sm">Guardar</button>
          </div>
        </div>
      </div>
    `);
    bs.show();
    sel("#btnGuardarMiembro", el).onclick = async () => {
      const persona_id = sel("#selAlumno", el).value;
      const rol_equipo = sel("#selRol", el).value;
      const observaciones = sel("#txtObs", el).value || null;
      if (!persona_id) { toast("Seleccione un alumno","warning"); return; }
      const r = await apiPost(`${API}/miembros`, { persona_id, rol_equipo, observaciones });
      if (!r.ok) { toast(r.msg || "No se pudo agregar","danger"); return; }
      toast("Miembro agregado","success"); bs.hide();
      await loadMiembros(); setTab("miembros");
    };
  }

  // ---- Modal: Detalle miembro (solo lectura) ----
  async function openModalMiembroDetalle(idMiembro) {
    // Busca en cache, si no existe intenta recargar
    let m = state.miembros.find(x=>Number(x.idMiembro)===Number(idMiembro));
    if (!m) { await loadMiembros(); m = state.miembros.find(x=>Number(x.idMiembro)===Number(idMiembro)); }
    const cats = await apiGet(`${API}/miembros/${idMiembro}/categorias`);
    const chips = cats.ok ? (cats.data||[]).map(c=>`<span class="badge bg-light text-dark me-1">${esc(c.Descripcion)}</span>`).join("") : "";
    const { el, bs } = createModal(`
      <div class="modal-dialog modal-sm">
        <div class="modal-content">
          <div class="modal-header bg-danger text-white py-2">
            <h6 class="modal-title">Miembro #${idMiembro}</h6>
            <button class="btn-close btn-close-white" data-bs-dismiss="modal"></button>
          </div>
          <div class="modal-body">
            <div><b>Nombre:</b> ${esc(m?.Primer_nombre||"")} ${esc(m?.Primer_apellido||"")}</div>
            <div><b>Sede:</b> ${esc(m?.sede_nombre||"")}</div>
            <div><b>Rol:</b> ${esc(m?.rol_equipo||"")}</div>
            <div><b>Estado:</b> ${esc(m?.estado||"")}</div>
            <div><b>Ingreso:</b> ${esc(m?.fecha_ingreso||"")}</div>
            <div class="mt-2"><b>Categorías:</b> ${chips||"<span class='text-muted'>—</span>"}</div>
          </div>
          <div class="modal-footer py-2">
            <button class="btn btn-secondary btn-sm" data-bs-dismiss="modal">Cerrar</button>
          </div>
        </div>
      </div>
    `);
    bs.show();
  }

  // ---- Modal: Editar miembro (rol/estado/observaciones) ----
  async function openModalEditarMiembro(idMiembro) {
    let m = state.miembros.find(x=>Number(x.idMiembro)===Number(idMiembro));
    if (!m) { await loadMiembros(); m = state.miembros.find(x=>Number(x.idMiembro)===Number(idMiembro)); }
    // Nota: aquí se asume que tu backend soporta PATCH /miembros/:id con { rol_equipo?, estado?, observaciones? }
    // Si tu backend solo soporta DELETE (inactivar) y POST (crear), puedes omitir este modal y manejarlo en backend cuando lo tengas listo.
    const { el, bs } = createModal(`
      <div class="modal-dialog">
        <div class="modal-content">
          <div class="modal-header bg-danger text-white py-2">
            <h6 class="modal-title">Editar miembro #${idMiembro}</h6>
            <button class="btn-close btn-close-white" data-bs-dismiss="modal"></button>
          </div>
          <div class="modal-body">
            <div class="mb-2"><b>${esc(m?.Primer_nombre||"")} ${esc(m?.Primer_apellido||"")}</b></div>
            <div class="row g-2">
              <div class="col-6">
                <label class="small">Rol</label>
                <select id="emRol" class="form-select form-select-sm">
                  <option ${m.rol_equipo==="Competidor"?"selected":""}>Competidor</option>
                  <option ${m.rol_equipo==="Coach"?"selected":""}>Coach</option>
                  <option ${m.rol_equipo==="Asistente"?"selected":""}>Asistente</option>
                </select>
              </div>
              <div class="col-6">
                <label class="small">Estado</label>
                <select id="emEstado" class="form-select form-select-sm">
                  <option ${m.estado==="Activo"?"selected":""}>Activo</option>
                  <option ${m.estado==="Inactivo"?"selected":""}>Inactivo</option>
                </select>
              </div>
              <div class="col-12">
                <label class="small">Observaciones</label>
                <input id="emObs" class="form-control form-control-sm" value="${esc(m.observaciones||"")}">
              </div>
            </div>
          </div>
          <div class="modal-footer py-2">
            <button class="btn btn-secondary btn-sm" data-bs-dismiss="modal">Cancelar</button>
            <button id="emSave" class="btn btn-success btn-sm">Guardar</button>
          </div>
        </div>
      </div>
    `);
    bs.show();
    sel("#emSave", el).onclick = async () => {
      const payload = {
        rol_equipo: sel("#emRol", el).value,
        estado: sel("#emEstado", el).value,
        observaciones: sel("#emObs", el).value || null
      };
      // Intentar PATCH (si no existe en tu backend, puedes comentar esto y dejar solo el toast)
      const r = await fetch(`${API}/miembros/${idMiembro}`, {
        method: "PATCH",
        headers: headersAuth,
        body: JSON.stringify(payload)
      }).then(async resp => {
        if (!resp.ok) {
          let msg = "Error de red";
          try { const j = await resp.json(); msg = j.msg || msg; } catch {}
          return { ok:false, msg };
        }
        try { return await resp.json(); } catch { return { ok:false, msg:"JSON inválido" }; }
      }).catch(()=>({ok:false,msg:"Error de red"}));

      if (!r.ok) { toast(r.msg || "No se pudo actualizar (si tu backend no tiene PATCH /miembros/:id, agrega ese endpoint)","danger"); return; }
      toast("Miembro actualizado","success"); bs.hide();
      await loadMiembros(); setTab("miembros");
    };
  }

  // ---- Modal: Categorías por miembro (asignar) + crear nueva categoría ----
  async function openModalCategoriasMiembro(idMiembro) {
    const actuales = await apiGet(`${API}/miembros/${idMiembro}/categorias`);
    const actualesIds = actuales.ok ? actuales.data.map((c)=>Number(c.idCategoria)) : [];
    const cats = await loadCategorias(true);
    const { el, bs } = createModal(`
      <div class="modal-dialog">
        <div class="modal-content">
          <div class="modal-header bg-danger text-white py-2">
            <h6 class="modal-title">Categorías del miembro #${idMiembro}</h6>
            <button class="btn-close btn-close-white" data-bs-dismiss="modal"></button>
          </div>
          <div class="modal-body">
            <div class="vstack gap-2" id="catsList">
              ${cats.length ? cats.map(c=>`
                <div class="form-check">
                  <input class="form-check-input catcb" type="checkbox" value="${c.idCategoria_torneos}" id="c_${c.idCategoria_torneos}">
                  <label class="form-check-label" for="c_${c.idCategoria_torneos}">${esc(c.Descripcion)}</label>
                </div>`).join("")
              : `<div class="text-muted">No hay categorías registradas.</div>`}
            </div>
            <hr>
            <div class="input-group input-group-sm">
              <input id="nuevaCatDesc" class="form-control" placeholder="Nueva categoría (Descripción)" />
              <button id="btnCrearCat" class="btn btn-outline-primary">Crear</button>
            </div>
          </div>
          <div class="modal-footer py-2">
            <button class="btn btn-secondary btn-sm" data-bs-dismiss="modal">Cerrar</button>
            <button id="saveCats" class="btn btn-success btn-sm">Guardar</button>
          </div>
        </div>
      </div>
    `);
    bs.show();

    // Pre-check actuales
    cats.forEach(c=>{ const cb = sel(`#c_${c.idCategoria_torneos}`, el); if (cb) cb.checked = actualesIds.includes(Number(c.idCategoria_torneos)); });

    // Crear categoría
    sel("#btnCrearCat", el).onclick = async () => {
      const descripcion = sel("#nuevaCatDesc", el).value.trim();
      if (!descripcion) { toast("Ingresa una descripción","warning"); return; }
      const r = await apiPost(`${API}/categorias`, { descripcion });
      if (!r.ok) { toast(r.msg || "No se pudo crear","danger"); return; }
      toast("Categoría creada","success");
      const rec = await loadCategorias(true);
      const list = sel("#catsList", el);
      list.innerHTML = rec.map(c=>`
        <div class="form-check">
          <input class="form-check-input catcb" type="checkbox" value="${c.idCategoria_torneos}" id="c_${c.idCategoria_torneos}">
          <label class="form-check-label" for="c_${c.idCategoria_torneos}">${esc(c.Descripcion)}</label>
        </div>`).join("");
    };

    // Guardar asignación
    sel("#saveCats", el).onclick = async () => {
      const ids = selAll(".catcb", el).filter(x=>x.checked).map(x=>Number(x.value));
      const r = await apiPost(`${API}/miembros/${idMiembro}/categorias`, { categorias: ids });
      if (!r.ok) { toast(r.msg || "No se pudo guardar","danger"); return; }
      toast("Categorías actualizadas","success"); bs.hide();
    };
  }

  // ============================= SECCIÓN: ENTRENAMIENTOS =============================
  async function viewEntrenos() {
    await loadEntrenos();
    byId("spartansView").innerHTML = `
      <div class="card card-ghost p-3 mb-2 toolbar-slim">
        <div class="d-flex flex-wrap gap-2 align-items-end">
          <div>
            <label class="small m-0">Nuevo entreno</label><br>
            <button id="btnNuevoEntreno" class="btn btn-primary btn-sm"><i class="bi bi-plus"></i> Crear</button>
          </div>
        </div>
      </div>
      <div class="table-responsive card card-ghost p-0">
        <table class="table table-hover align-middle mb-0">
          <thead class="table-light">
            <tr><th>Fecha</th><th>Descripción</th><th class="text-center">Asistencia</th></tr>
          </thead>
          <tbody id="tbodyEntrenos">
            ${!state.entrenos.length ? `<tr><td colspan="3" class="text-center text-muted py-3">No hay entrenamientos.</td></tr>` : state.entrenos.map(e=>`
              <tr>
                <td>${esc(fmtDT(e.fecha))}</td>
                <td class="text-clip">${esc(e.descripcion || "")}</td>
                <td class="text-center">
                  <button class="btn btn-sm btn-outline-primary" data-id="${e.idEntreno}"><i class="bi bi-check2-square"></i> Tomar</button>
                </td>
              </tr>
            `).join("")}
          </tbody>
        </table>
      </div>
    `;
    selAll("#tbodyEntrenos button[data-id]").forEach((b)=> b.onclick = ()=> {
      setTab("asistencia");
      setTimeout(()=> openAsistenciaFor(Number(b.dataset.id)), 100);
    });
    byId("btnNuevoEntreno").onclick = () => openModalNuevoEntreno();
  }

  // ---- Modal: Nuevo entreno (fecha + descripción) ----
  async function openModalNuevoEntreno() {
    const { el, bs } = createModal(`
      <div class="modal-dialog modal-lg modal-dialog-centered">
        <div class="modal-content">
          <div class="modal-header bg-danger text-white py-2">
            <h6 class="modal-title">Nuevo entrenamiento</h6>
            <button class="btn-close btn-close-white" data-bs-dismiss="modal"></button>
          </div>
          <div class="modal-body">
            <div class="row g-3">
              <div class="col-md-4">
                <label class="small">Fecha *</label>
                <input id="entFecha" type="date" class="form-control form-control-sm" value="${todayYMD()}">
              </div>
              <div class="col-12">
                <label class="small">Descripción</label>
                <textarea id="entDesc" rows="2" class="form-control form-control-sm" placeholder="Opcional"></textarea>
              </div>
            </div>
          </div>
          <div class="modal-footer py-2">
            <button class="btn btn-secondary btn-sm" data-bs-dismiss="modal">Cancelar</button>
            <button id="btnGuardarEntreno" class="btn btn-success btn-sm">Guardar</button>
          </div>
        </div>
      </div>
    `);
    bs.show();
    sel("#btnGuardarEntreno", el).onclick = async () => {
      const fechaSel = sel("#entFecha", el).value;
      if (!fechaSel) { toast("Selecciona la fecha","warning"); return; }
      const payload = {
        fecha: `${fechaSel} 00:00:00`,
        descripcion: sel("#entDesc", el).value || null
      };
      const r = await apiPost(`${API}/entrenos`, payload);
      if (!r.ok) { toast(r.msg || "No se pudo crear","danger"); return; }
      toast("Entrenamiento creado","success"); bs.hide();
      await loadEntrenos(); await viewEntrenos();
    };
  }

  // ============================= SECCIÓN: ASISTENCIA =============================
  async function viewAsistencia() {
    await loadEntrenos();
    byId("spartansView").innerHTML = `
      <div class="d-flex align-items-center gap-2 mb-3 flex-wrap">
        <label class="small fw-semibold">Entrenamiento</label>
        <select id="selEntreno" class="form-select form-select-sm minw-300">
          ${!state.entrenos.length ? `<option value="">— No hay entrenamientos —</option>` : state.entrenos.map((e,i)=>`
            <option value="${e.idEntreno}" ${i===0?"selected":""}>
              ${esc(fmtDT(e.fecha))} — ${esc(e.descripcion || "Sin descripción")}
            </option>
          `).join("")}
        </select>
        <button id="btnRefAsis" class="btn btn-outline-secondary btn-sm"><i class="bi bi-arrow-repeat"></i></button>
      </div>
      <div id="asisContainer" class="card card-ghost p-0"></div>
    `;
    const selEl = byId("selEntreno");
    byId("btnRefAsis").onclick = () => { if (state.entrenoSel) openAsistenciaFor(state.entrenoSel); };
    if (!state.entrenos.length) { byId("asisContainer").innerHTML = `<div class="alert alert-info m-2">No hay entrenamientos registrados.</div>`; return; }
    state.entrenoSel = Number(selEl.value);
    await openAsistenciaFor(state.entrenoSel);
    selEl.onchange = async (e)=> { state.entrenoSel = Number(e.target.value); await openAsistenciaFor(state.entrenoSel); };
  }

  async function openAsistenciaFor(entrenoId) {
    const cont = byId("asisContainer");
    cont.innerHTML = `<div class="text-center text-muted py-3"><span class="spinner-inline"></span> Cargando miembros...</div>`;
    const j = await apiGet(`${API}/asistencia/${entrenoId}`);
    if (!j.ok) { cont.innerHTML = `<div class="alert alert-danger m-2">${esc(j.msg||"Error obteniendo asistencia")}</div>`; return; }
    const { miembros, asistencia } = j.data || { miembros: [], asistencia: [] };
    const map = new Map(asistencia.map(a=>[a.miembro_id, { estado: a.estado, obs: a.observaciones }]));
    const estados = ["Presente","Tarde","Ausente"];
    if (!miembros.length) { cont.innerHTML = `<div class="alert alert-warning m-2">No hay miembros activos.</div>`; return; }

    cont.innerHTML = `
      <div class="table-responsive">
        <table class="table table-hover align-middle mb-0">
          <thead class="table-light">
            <tr><th>Miembro</th><th class="text-center">Estado</th><th>Observaciones</th></tr>
          </thead>
          <tbody id="tbodyAsis"></tbody>
        </table>
      </div>
      <div class="d-flex justify-content-end gap-2 p-2">
        <button id="btnTodosP" class="btn btn-outline-secondary btn-sm"><i class="bi bi-check2-all"></i> Todos Presente</button>
        <button id="btnGuardarAsis" class="btn btn-success btn-sm"><i class="bi bi-save"></i> Guardar asistencia</button>
      </div>
    `;
    const tbody = byId("tbodyAsis");
    tbody.innerHTML = miembros.map((m)=> {
      const actual = map.get(m.idMiembro)?.estado || "Ausente";
      const obs = map.get(m.idMiembro)?.obs || "";
      return `
        <tr>
          <td class="text-clip">${esc(m.nombre)}</td>
          <td class="text-center">
            ${estados.map(e=>`
              <label class="estado-chip ${actual===e?"active":""}">
                <input type="radio" class="d-none estadoRadio" name="e_${m.idMiembro}" data-id="${m.idMiembro}" value="${e}" ${actual===e?"checked":""}>
                ${e}
              </label>
            `).join("")}
          </td>
          <td><input class="form-control form-control-sm obsInput" data-id="${m.idMiembro}" value="${esc(obs)}"></td>
        </tr>
      `;
    }).join("");

    selAll(".estadoRadio", tbody).forEach(r => {
      r.addEventListener("change", (ev) => {
        const td = ev.target.closest("td");
        td.querySelectorAll(".estado-chip").forEach(c=>c.classList.remove("active"));
        ev.target.closest(".estado-chip").classList.add("active");
      });
    });
    byId("btnTodosP").onclick = () => {
      miembros.forEach(m => {
        const r = tbody.querySelector(`input.estadoRadio[name="e_${m.idMiembro}"][value="Presente"]`);
        if (r) { r.checked = true; const td = r.closest("td"); td.querySelectorAll(".estado-chip").forEach(c=>c.classList.remove("active")); r.closest(".estado-chip").classList.add("active"); }
      });
    };
    byId("btnGuardarAsis").onclick = async () => {
      const lista = miembros.map((m)=> {
        const estado = tbody.querySelector(`input.estadoRadio[name="e_${m.idMiembro}"]:checked`)?.value || "Ausente";
        const observacion = tbody.querySelector(`.obsInput[data-id="${m.idMiembro}"]`)?.value || null;
        return { miembro_id: m.idMiembro, estado, observacion };
      });
      const rr = await apiPost(`${API}/asistencia/${entrenoId}`, { lista });
      if (!rr.ok) { toast(rr.msg || "Error guardando asistencia","danger"); return; }
      toast("Asistencia registrada","success");
    };
  }

  // ============================= SECCIÓN: CATEGORÍAS =============================
  async function viewCategorias() {
    await loadMiembros();
    await loadCategorias(true);
    byId("spartansView").innerHTML = `
      <div class="d-flex justify-content-between align-items-center mb-2">
        <h5 class="m-0"><i class="bi bi-tags"></i> Categorías por miembro</h5>
        <div class="d-flex gap-2">
          <button id="btnNuevaCatGlobal" class="btn btn-outline-primary btn-sm"><i class="bi bi-plus"></i> Nueva categoría</button>
        </div>
      </div>
      <div class="table-responsive card card-ghost p-0">
        <table class="table table-hover align-middle mb-0">
          <thead class="table-light">
            <tr><th>Miembro</th><th>Categorías</th><th class="text-center">Editar</th></tr>
          </thead>
          <tbody id="tbodyCats">
            ${!state.miembros.length?`<tr><td colspan="3" class="text-center text-muted py-3">Sin miembros.</td></tr>`: state.miembros.map(m=>`
              <tr>
                <td class="text-clip">${esc(m.Primer_nombre)} ${esc(m.Primer_apellido)}</td>
                <td data-slot="${m.idMiembro}"><span class="text-muted">Cargando...</span></td>
                <td class="text-center">
                  <button class="btn btn-sm btn-outline-secondary" data-id="${m.idMiembro}" title="Asignar categorías">
                    <i class="bi bi-pencil"></i>
                  </button>
                </td>
              </tr>
            `).join("")}
          </tbody>
        </table>
      </div>
    `;
    // Cargar chips por miembro
    for (const m of state.miembros) {
      const cell = sel(`td[data-slot="${m.idMiembro}"]`);
      if (!cell) continue;
      const cats = await apiGet(`${API}/miembros/${m.idMiembro}/categorias`);
      const chips = cats.ok ? (cats.data||[]).map(c=>`<span class="badge bg-light text-dark me-1">${esc(c.Descripcion)}</span>`).join("") : "";
      cell.innerHTML = chips || `<span class="text-muted">Sin categorías</span>`;
    }
    // Abrir modal de asignación
    selAll("button[data-id]", byId("tbodyCats")).forEach((b)=> b.onclick = ()=> openModalCategoriasMiembro(Number(b.dataset.id)));

    // Crear categoría global
    byId("btnNuevaCatGlobal").onclick = async () => {
      const { el, bs } = createModal(`
        <div class="modal-dialog">
          <div class="modal-content">
            <div class="modal-header bg-danger text-white py-2">
              <h6 class="modal-title">Nueva categoría</h6>
              <button class="btn-close btn-close-white" data-bs-dismiss="modal"></button>
            </div>
            <div class="modal-body">
              <input id="ncDesc" class="form-control form-control-sm" placeholder="Descripción">
            </div>
            <div class="modal-footer py-2">
              <button class="btn btn-secondary btn-sm" data-bs-dismiss="modal">Cancelar</button>
              <button id="ncSave" class="btn btn-success btn-sm">Guardar</button>
            </div>
          </div>
        </div>
      `);
      bs.show();
      sel("#ncSave", el).onclick = async () => {
        const descripcion = sel("#ncDesc", el).value.trim();
        if (!descripcion) { toast("Ingresa una descripción","warning"); return; }
        const r = await apiPost(`${API}/categorias`, { descripcion });
        if (!r.ok) { toast(r.msg || "No se pudo crear","danger"); return; }
        toast("Categoría creada","success"); bs.hide(); await viewCategorias();
      };
    };
  }
}







// ===============================
// UI Torneos MTK — renderTorneos
// Compatible con routes/torneos.js (Node/Express)
// ===============================
async function renderTorneos() {
  // =========================
  // Helpers base
  // =========================
  const API = `${API_BASE}/torneos`;
  const byId = (id) => document.getElementById(id);
  const sel = (q, r = document) => r.querySelector(q);
  const selAll = (q, r = document) => Array.from(r.querySelectorAll(q));
  const esc = (s = "") =>
    String(s).replace(/[&<>"']/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));
  const token = localStorage.getItem("mtk_token") || "";
  const headersAuth = { "Content-Type": "application/json", Authorization: `Bearer ${token}` };

  if (!token) {
    byId("content").innerHTML = `<div class="alert alert-warning m-0">Sesión no iniciada</div>`;
    return;
  }

  // Estado local
  const state = {
    torneos: [],
    participantes: [],
    torneoSel: null, // idTorneos seleccionado para pestañas Participantes/Pagos/Reportes
    dash: { resumen: [], pagos: [], spartans: [] },
    cache: { candidatos: null, spartansActivos: null },
  };

  // =========================
  // UI scaffolding
  // =========================
  byId("content").innerHTML = `
    <style>
      .hero-torneos { background: linear-gradient(90deg,#0d6efd,#6610f2); color:#fff; border-radius:.75rem; padding:1.25rem 1.5rem; display:flex; justify-content:space-between; align-items:center; animation:fadeIn .5s ease-in; }
      @keyframes fadeIn {from{opacity:0;transform:translateY(-8px)}to{opacity:1;transform:translateY(0)}}
      .card-ghost{transition:.25s;border-left:4px solid #0d6efd;}
      .card-ghost:hover{transform:translateY(-2px);box-shadow:0 8px 18px rgba(0,0,0,.08);}
      .tab-btn{border:none;border-bottom:3px solid transparent;font-weight:600}
      .tab-btn.active{border-color:#0d6efd;color:#0d6efd}
      .spinner-inline{display:inline-block;width:1rem;height:1rem;border:.15em solid rgba(13,110,253,.15); border-top-color:#0d6efd;border-radius:50%;animation:spin .7s linear infinite;vertical-align:middle}
      @keyframes spin{to{transform:rotate(360deg)}}
      .toolbar-slim .form-control,.toolbar-slim .form-select{height:32px;padding:2px 8px}
      .toolbar-slim .btn{height:32px;display:flex;align-items:center}
      .table-sticky thead th{position:sticky;top:0;background:#fff;z-index:1}
      .kbd{background:#f1f3f5;border:1px solid #dee2e6;border-bottom-width:2px;border-radius:6px;padding:2px 6px;font-weight:600}
    </style>

    <div class="hero-torneos shadow-sm mb-3">
      <div>
        <h3 class="mb-1 fw-bold">Módulo de <span class="text-warning">Torneos</span></h3>
        <div class="small">Registro de torneos · Participantes · Pagos · Dashboard · Reportes</div>
      </div>
      <img src="Logotorneo.png" alt="Torneos" class="bg-white rounded shadow p-2" style="max-height:90px">
    </div>

    <div class="d-flex gap-2 mb-3 flex-wrap">
      <button class="btn btn-light tab-btn active" id="tabTorneos"><i class="bi bi-trophy"></i> Torneos</button>
      <button class="btn btn-light tab-btn" id="tabParticipantes"><i class="bi bi-people"></i> Participantes</button>
      <button class="btn btn-light tab-btn" id="tabPagos"><i class="bi bi-cash-stack"></i> Pagos</button>
      <button class="btn btn-light tab-btn" id="tabDash"><i class="bi bi-bar-chart"></i> Dashboard</button>
      <button class="btn btn-light tab-btn" id="tabReportes"><i class="bi bi-file-earmark-text"></i> Reportes</button>
    </div>

    <div id="torneosView"></div>
  `;

  // =========================
  // Infraestructura UI: modal & toast
  // =========================
  function createModal(html) {
    const el = document.createElement("div");
    el.className = "modal fade";
    el.innerHTML = html.trim();
    document.body.appendChild(el);
    const bs = new bootstrap.Modal(el);
    el.addEventListener("hidden.bs.modal", () => el.remove());
    return { el, bs };
  }

  function toast(msg, type = "info", delay = 2800) {
    const id = `t_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const wrap =
      sel("#toastWrap") ||
      (() => {
        const w = document.createElement("div");
        w.id = "toastWrap";
        w.style.position = "fixed";
        w.style.top = "12px";
        w.style.right = "12px";
        w.style.zIndex = "20000";
        document.body.appendChild(w);
        return w;
      })();
    const el = document.createElement("div");
    el.id = id;
    el.className = `toast align-items-center text-bg-${type} border-0 show`;
    el.setAttribute("role", "alert");
    el.setAttribute("aria-live", "assertive");
    el.setAttribute("aria-atomic", "true");
    el.innerHTML = `
      <div class="d-flex">
        <div class="toast-body">${esc(msg)}</div>
        <button type="button" class="btn-close btn-close-white me-2 m-auto" data-bs-dismiss="toast"></button>
      </div>`;
    wrap.appendChild(el);
    setTimeout(() => {
      try { el.remove(); } catch {}
    }, delay);
  }

  async function confirmBox(opts = {}) {
    const title = esc(opts.title || "Confirmar");
    const msg = esc(opts.msg || "¿Deseas continuar?");
    const yes = esc(opts.okText || "Sí");
    const no = esc(opts.cancelText || "Cancelar");
    return new Promise((resolve) => {
      const { el, bs } = createModal(`
        <div class="modal-dialog modal-dialog-centered">
          <div class="modal-content">
            <div class="modal-header bg-primary text-white py-2">
              <h6 class="modal-title">${title}</h6>
              <button class="btn-close btn-close-white" data-bs-dismiss="modal"></button>
            </div>
            <div class="modal-body">${msg}</div>
            <div class="modal-footer py-2">
              <button class="btn btn-secondary btn-sm" data-bs-dismiss="modal">${no}</button>
              <button id="ok" class="btn btn-primary btn-sm">${yes}</button>
            </div>
          </div>
        </div>`);
      bs.show();
      sel("#ok", el).onclick = () => { resolve(true); bs.hide(); };
      el.addEventListener("hidden.bs.modal", () => resolve(false), { once: true });
    });
  }

  // =========================
  // HTTP helpers
  // =========================
  async function apiGet(url) {
    const r = await fetch(url, { headers: headersAuth });
    const ct = r.headers.get("content-type") || "";
    if (ct.includes("text/html")) throw new Error("Respuesta HTML inesperada (ruta incorrecta)");
    return r.json();
  }
  async function apiPost(url, body) {
    const r = await fetch(url, { method: "POST", headers: headersAuth, body: JSON.stringify(body || {}) });
    return r.json();
  }
  async function apiPut(url, body) {
    const r = await fetch(url, { method: "PUT", headers: headersAuth, body: JSON.stringify(body || {}) });
    return r.json();
  }
  async function apiDel(url) {
    const r = await fetch(url, { method: "DELETE", headers: headersAuth });
    return r.json();
  }

  // =========================
  // Utilidades de dominio
  // =========================
  function calcularMontoPorCategorias(numCat, torneo) {
    const precio = Number(torneo?.precio_categoria || 0);
    const promoN = Number(torneo?.promo_categorias || 0);
    const promoQ = Number(torneo?.promo_precio || 0);
    const tienePromo = Number(torneo?.tiene_promocion || 0) === 1 || torneo?.tiene_promocion === true;
    if (tienePromo && promoN && promoQ && numCat >= promoN) {
      const promos = Math.floor(numCat / promoN);
      const resto = numCat % promoN;
      return promos * promoQ + resto * precio;
    }
    return numCat * precio;
  }
  function pesoAStringParaAPI(n, unidad) {
    const num = Number(n || 0);
    if (!isFinite(num) || num <= 0) return "";
    // Backend acepta "70", "70 kg", "150 lb"
    if (unidad === "lb" || unidad === "lbs") return `${num} lb`;
    return `${num}`; // por defecto kg
  }
  function normalizeDateInput(v) { return v ? String(v).slice(0, 10) : ""; }

  // =========================
  // Cargas iniciales / cache
  // =========================
  // --- helper: normaliza cualquier forma de "persona" a lo que usa el modal ---
function normalizeAlumno(a) {
  if (!a) return null;
  const id = a.idPersonas ?? a.persona_id ?? a.id ?? a.ID ?? null;
  const pn = a.Primer_nombre ?? a.nombre ?? a.first_name ?? "";
  const pa = a.Primer_apellido ?? a.apellido ?? a.last_name ?? "";
  const sede = a.sede_nombre ?? a.sede ?? a.Sede ?? a.sedeNombre ?? "";
  if (!id) return null;
  return { idPersonas: Number(id), Primer_nombre: String(pn), Primer_apellido: String(pa), sede_nombre: String(sede) };
}

// --- reemplaza tu ensureCaches por esta ---
async function ensureCaches() {
  // 1) Cargar candidatos/alumnos con múltiples rutas de respaldo
  if (!state.cache.candidatos) {
    async function tryFetch(url) {
      try {
        const r = await apiGet(url);
        if (!r) return [];
        // Soporta payloads: {ok:true,data:[...]}, {items:[...]}, o array directo
        const raw = Array.isArray(r) ? r : (r.data || r.items || r.rows || []);
        const norm = raw.map(normalizeAlumno).filter(Boolean);
        return norm;
      } catch { return []; }
    }

    // Orden de intento de endpoints (usa los que tengas disponibles)
    const urls = [
      `${API}/candidatos`,                 // /torneos/candidatos (si existe)
      `${API_BASE}/personas/alumnos`,      // /personas/alumnos (si existe)
      `${API_BASE}/personas?tipo=alumno`,  // /personas?tipo=alumno (si existe)
      `${API_BASE}/personas`               // /personas (lista general)
    ];

    let found = [];
    for (const u of urls) {
      found = await tryFetch(u);
      if (found.length) break;
    }

    state.cache.candidatos = found;

    // Mensaje amigable si sigue vacío
    if (!found.length) {
      toast("No se encontraron alumnos para listar. Verifica el endpoint de personas o registra alumnos primero.", "warning", 3800);
    }
  }

  // 2) Cargar miembros Spartans activos (para marcar patrocinados) con fallback
  if (!state.cache.spartansActivos) {
    async function trySp(url) {
      try {
        const r = await apiGet(url);
        const raw = Array.isArray(r) ? r : (r.data || r.items || r.rows || []);
        // intentar mapear a {persona_id}
        const list = raw.map(x => ({
          persona_id: Number(x.persona_id ?? x.idPersonas ?? x.id ?? 0)
        })).filter(x => x.persona_id > 0);
        return list;
      } catch { return []; }
    }
    const spUrls = [
      `${API_BASE}/spartans/miembros/activos`,
      `${API_BASE}/spartans_miembros?estado=Activo`,
      `${API_BASE}/spartans_miembros`
    ];
    let sp = [];
    for (const u of spUrls) {
      sp = await trySp(u);
      if (sp.length) break;
    }
    state.cache.spartansActivos = sp;
  }
}


  // =========================
  // Tabs
  // =========================
  const tabs = ["Torneos", "Participantes", "Pagos", "Dash", "Reportes"];
  tabs.forEach((t) => byId(`tab${t}`).addEventListener("click", () => setTab(t.toLowerCase())));
  setTab("torneos");

  function activateTab(name) {
    selAll(".tab-btn").forEach((b) => b.classList.remove("active"));
    const el = byId(`tab${name.charAt(0).toUpperCase() + name.slice(1)}`);
    if (el) el.classList.add("active");
  }

  async function setTab(tab) {
    activateTab(tab);
    if (tab === "torneos") await viewTorneos();
    if (tab === "participantes") await viewParticipantes();
    if (tab === "pagos") await viewPagos();
    if (tab === "dash") await viewDashboard();
    if (tab === "reportes") await viewReportes();
  }

  // =========================
  // Torneos (CRUD)
  // =========================
  async function loadTorneos() {
    const j = await apiGet(API);
    state.torneos = j.ok ? (j.data || []) : [];
  }

  function rowTorneo(t) {
    const promoTxt =
      Number(t.tiene_promocion || 0) === 1
        ? `<span class="badge bg-primary">Promo: ${t.promo_categorias} x Q${Number(t.promo_precio || 0).toFixed(2)}</span>`
        : `<span class="badge bg-secondary">Sin promoción</span>`;
    const precioCat = Number(t.precio_categoria || 0);
    return `
      <tr>
        <td class="fw-semibold">${esc(t.Nombre || "")}<div class="small text-muted">${esc(t.Lugar || "")}</div></td>
        <td>${esc(t.liga || "")}</td>
        <td>${esc(t.Fecha_inicio || "")}</td>
        <td>${esc(t.Fecha_fin || "")}</td>
        <td>Q${precioCat.toFixed(2)}<div class="small mt-1">${promoTxt}</div></td>
        <td class="text-center">
          <div class="btn-group btn-group-sm">
            <button class="btn btn-outline-primary" data-act="edit" data-id="${t.idTorneos}" title="Editar"><i class="bi bi-pencil-square"></i></button>
            <button class="btn btn-outline-danger" data-act="del" data-id="${t.idTorneos}" title="Eliminar"><i class="bi bi-trash"></i></button>
            <button class="btn btn-outline-dark" data-act="open" data-id="${t.idTorneos}" title="Participantes"><i class="bi bi-people"></i></button>
          </div>
        </td>
      </tr>`;
  }

  function torneoFormHTML(t = {}) {
    const precio = Number(t.precio_categoria || 0).toFixed(2);
    const promo = Number(t.promo_precio || 0).toFixed(2);
    return `
      <div class="row g-3">
        <div class="col-md-6">
          <label class="small">Nombre *</label>
          <input id="torNombre" class="form-control form-control-sm" value="${esc(t.Nombre||"")}" placeholder="Ej. Copa Nacional">
        </div>
        <div class="col-md-6">
          <label class="small">Lugar *</label>
          <input id="torLugar" class="form-control form-control-sm" value="${esc(t.Lugar||"")}" placeholder="Ciudad, país">
        </div>
        <div class="col-md-3">
          <label class="small">Liga *</label>
          <select id="torLiga" class="form-select form-select-sm">
            ${["WKC","WAKO","NASKA"].map(x => `<option ${t.liga===x?"selected":""}>${x}</option>`).join("")}
          </select>
        </div>
        <div class="col-md-3">
          <label class="small">Fecha inicio *</label>
          <input id="torInicio" type="date" class="form-control form-control-sm" value="${normalizeDateInput(t.Fecha_inicio)}">
        </div>
        <div class="col-md-3">
          <label class="small">Fecha fin *</label>
          <input id="torFin" type="date" class="form-control form-control-sm" value="${normalizeDateInput(t.Fecha_fin)}">
        </div>
        <div class="col-md-3">
          <label class="small">Costo base (opcional)</label>
          <input id="torCosto" type="number" step="0.01" class="form-control form-control-sm" value="${Number(t.costo||0).toFixed(2)}">
        </div>
        <div class="col-md-3">
          <label class="small">Precio por categoría *</label>
          <input id="torPrecioCat" type="number" step="0.01" class="form-control form-control-sm" value="${precio}">
        </div>
        <div class="col-md-3">
          <label class="small">¿Tiene promoción?</label>
          <div class="form-check form-switch">
            <input id="torTienePromo" class="form-check-input" type="checkbox" ${Number(t.tiene_promocion||0)===1? "checked": ""}>
            <label class="form-check-label small" for="torTienePromo">Activar</label>
          </div>
        </div>
        <div class="col-md-3">
          <label class="small"># categorías en promo</label>
          <input id="torPromoN" type="number" min="0" class="form-control form-control-sm" value="${t.promo_categorias||""}">
        </div>
        <div class="col-md-3">
          <label class="small">Precio promo (Q)</label>
          <input id="torPromoQ" type="number" step="0.01" min="0" class="form-control form-control-sm" value="${promo}">
        </div>
      </div>`;
  }

  function readTorneoForm(root) {
    const get = (q) => sel(q, root)?.value?.trim() ?? "";
    // ⬇⬇⬇ el backend espera campos en MINÚSCULA (routes/torneos.js)
    return {
      nombre: get("#torNombre"),
      lugar:  get("#torLugar"),
      liga:   get("#torLiga"),
      fecha_inicio: get("#torInicio"), // yyyy-mm-dd (input date)
      fecha_fin:    get("#torFin"),
      costo: Number(get("#torCosto") || 0),
      precio_categoria: Number(get("#torPrecioCat") || 0),
      tiene_promocion: sel("#torTienePromo", root)?.checked ? 1 : 0,
      promo_categorias: Number(get("#torPromoN") || 0) || null,
      promo_precio: Number(get("#torPromoQ") || 0) || null,
      Asociacion_torneo_idAsociacion_torneo: 1,
    };
  }

  function validateTorneoPayload(p) {
    if (!p.nombre) return "Ingrese el nombre del torneo";
    if (!p.lugar) return "Ingrese el lugar del torneo";
    if (!p.liga) return "Seleccione la liga";
    if (!p.fecha_inicio) return "Ingrese la fecha de inicio";
    if (!p.fecha_fin) return "Ingrese la fecha de fin";
    if (!Number.isFinite(p.precio_categoria) || p.precio_categoria <= 0) return "Ingrese precio por categoría > 0";
    if (p.tiene_promocion) {
      if (!p.promo_categorias || p.promo_categorias < 1) return "Indique el # de categorías de la promoción";
      if (!p.promo_precio || p.promo_precio <= 0) return "Indique el precio de la promoción";
    }
    return null;
  }

  async function viewTorneos() {
    byId("torneosView").innerHTML = `
      <div class="card card-ghost p-3 mb-2">
        <div class="d-flex flex-wrap gap-2 align-items-end">
          <div class="me-auto">
            <label class="small m-0">Acciones</label><br>
            <button id="btnNuevoTorneo" class="btn btn-primary btn-sm"><i class="bi bi-plus"></i> Nuevo torneo</button>
          </div>
          <div class="d-flex gap-2">
            <button id="btnRefrescar" class="btn btn-outline-secondary btn-sm" title="Refrescar"><i class="bi bi-arrow-repeat"></i></button>
            <button id="btnCSV" class="btn btn-outline-secondary btn-sm" title="Exportar CSV"><i class="bi bi-filetype-csv"></i></button>
            <button id="btnPDFGeneral" class="btn btn-outline-danger btn-sm" title="Imprimir / PDF"><i class="bi bi-file-earmark-pdf"></i> PDF</button>
          </div>
        </div>
      </div>
      <div class="table-responsive card card-ghost p-0 table-sticky">
        <table class="table table-hover align-middle mb-0">
          <thead class="table-light">
            <tr>
              <th style="min-width:200px">Torneo</th>
              <th>Liga</th>
              <th>Inicio</th>
              <th>Fin</th>
              <th>Precio/Categoría</th>
              <th class="text-center">Acciones</th>
            </tr>
          </thead>
          <tbody id="tbodyTorneos">
            <tr><td colspan="6" class="text-center text-muted py-3"><span class="spinner-inline"></span> Cargando torneos...</td></tr>
          </tbody>
        </table>
      </div>
    `;

    await loadTorneos();
    paintTorneos();

    function paintTorneos() {
      const tb = byId("tbodyTorneos");
      if (!state.torneos.length) {
        tb.innerHTML = `<tr><td colspan="6" class="text-center text-muted py-3">Sin torneos registrados.</td></tr>`;
        return;
      }
      tb.innerHTML = state.torneos.map(rowTorneo).join("");
      selAll("button[data-act='del']", tb).forEach((b) => (b.onclick = () => onDeleteTorneo(Number(b.dataset.id))));
      selAll("button[data-act='edit']", tb).forEach((b) => (b.onclick = () => openModalTorneoEdit(Number(b.dataset.id))));
      selAll("button[data-act='open']", tb).forEach((b) => (b.onclick = async () => {
        state.torneoSel = Number(b.dataset.id);
        activateTab("participantes");
        await viewParticipantes();
      }));
    }

    byId("btnRefrescar").onclick = async () => { await loadTorneos(); paintTorneos(); };

    byId("btnCSV").onclick = () => {
      const headers = ["Nombre","Lugar","Liga","Inicio","Fin","PrecioCat","TienePromo","PromoN","PromoQ"];
      const lines = [headers.join(",")].concat(
        state.torneos.map(t => [
          `"${(t.Nombre||"").replace(/"/g,'""')}"`,
          `"${(t.Lugar||"").replace(/"/g,'""')}"`,
          t.liga||"",
          t.Fecha_inicio||"",
          t.Fecha_fin||"",
          Number(t.precio_categoria||0).toFixed(2),
          Number(t.tiene_promocion||0) ? 1 : 0,
          t.promo_categorias||"",
          Number(t.promo_precio||0).toFixed(2)
        ].join(","))
      ).join("\n");
      const blob = new Blob([lines], {type:"text/csv;charset=utf-8;"}); const url = URL.createObjectURL(blob);
      const a = document.createElement("a"); a.href = url; a.download = "torneos.csv"; a.click(); URL.revokeObjectURL(url);
    };

    byId("btnPDFGeneral").onclick = () => openPrintGeneral();

    byId("btnNuevoTorneo").onclick = () => openModalTorneoCreate();
  }

  function openPrintGeneral() {
    const rows = state.torneos;
    const html = `
      <table style="width:100%;border-collapse:collapse;font-size:12px">
        <thead><tr>
          <th style="border:1px solid #ddd;padding:6px 8px;background:#f8f9fa">Torneo</th>
          <th style="border:1px solid #ddd;padding:6px 8px;background:#f8f9fa">Liga</th>
          <th style="border:1px solid #ddd;padding:6px 8px;background:#f8f9fa">Inicio</th>
          <th style="border:1px solid #ddd;padding:6px 8px;background:#f8f9fa">Fin</th>
          <th style="border:1px solid #ddd;padding:6px 8px;background:#f8f9fa">Precio/Categoría</th>
          <th style="border:1px solid #ddd;padding:6px 8px;background:#f8f9fa">Promoción</th>
        </tr></thead>
        <tbody>
          ${rows.map(t => `
            <tr>
              <td style="border:1px solid #ddd;padding:6px 8px">${esc(t.Nombre||"")}</td>
              <td style="border:1px solid #ddd;padding:6px 8px">${esc(t.liga||"")}</td>
              <td style="border:1px solid #ddd;padding:6px 8px">${esc(t.Fecha_inicio||"")}</td>
              <td style="border:1px solid #ddd;padding:6px 8px">${esc(t.Fecha_fin||"")}</td>
              <td style="border:1px solid #ddd;padding:6px 8px">Q${Number(t.precio_categoria||0).toFixed(2)}</td>
              <td style="border:1px solid #ddd;padding:6px 8px">${Number(t.tiene_promocion||0)? `${t.promo_categorias} por Q${Number(t.promo_precio||0).toFixed(2)}` : "-"}</td>
            </tr>`).join("")}
        </tbody>
      </table>`;
    const w = window.open("about:blank","_blank");
    w.document.write(`<!doctype html><meta charset="utf-8"><title>Reporte de Torneos</title>
      <style>body{font-family:system-ui,-apple-system,Segoe UI,Roboto,Inter,Arial,sans-serif;margin:24px;color:#222}h1{font-size:20px;margin:0}h2{font-size:14px;margin:4px 0 16px;color:#555;font-weight:500}.meta{margin:8px 0 16px;color:#666;font-size:12px}</style>
      <h1>Reporte de Torneos</h1><h2>Listado general</h2>
      <div class="meta">Generado: ${new Date().toLocaleString()}</div>${html}
      <script>window.onload=()=>{window.print();}</script>`);
    w.document.close();
  }

  function openModalTorneoCreate() {
    const { el, bs } = createModal(`
      <div class="modal-dialog modal-lg modal-dialog-centered"><div class="modal-content">
        <div class="modal-header bg-primary text-white py-2">
          <h6 class="modal-title">Nuevo torneo</h6>
          <button class="btn-close btn-close-white" data-bs-dismiss="modal"></button>
        </div>
        <div class="modal-body">
          ${torneoFormHTML({ liga:"WKC", precio_categoria: 200, tiene_promocion: 0 })}
          <div class="small text-muted mt-2">Tip: si activas la promoción, se aplicará al calcular pagos por participante.</div>
        </div>
        <div class="modal-footer py-2">
          <button class="btn btn-secondary btn-sm" data-bs-dismiss="modal">Cancelar</button>
          <button id="btnSaveTorneo" class="btn btn-success btn-sm"><i class="bi bi-save"></i> Guardar</button>
        </div>
      </div></div>`);
    bs.show();

    sel("#btnSaveTorneo", el).onclick = async () => {
      const payload = readTorneoForm(el);
      const err = validateTorneoPayload(payload);
      if (err) { toast(err, "warning"); return; }
      const r = await apiPost(API, payload);
      if (!r.ok) { toast(r.msg || "No se pudo crear", "danger"); return; }
      toast("Torneo creado", "success");
      bs.hide();
      await loadTorneos(); await viewTorneos();
    };
  }

  function openModalTorneoEdit(id) {
    const t = state.torneos.find((x) => Number(x.idTorneos) === Number(id));
    if (!t) { toast("Torneo no encontrado", "danger"); return; }

    const { el, bs } = createModal(`
      <div class="modal-dialog modal-lg modal-dialog-centered"><div class="modal-content">
        <div class="modal-header bg-primary text-white py-2">
          <h6 class="modal-title">Editar torneo #${id}</h6>
          <button class="btn-close btn-close-white" data-bs-dismiss="modal"></button>
        </div>
        <div class="modal-body">
          ${torneoFormHTML({
            Nombre: t.Nombre, Lugar: t.Lugar, liga: t.liga,
            Fecha_inicio: t.Fecha_inicio, Fecha_fin: t.Fecha_fin,
            costo: t.costo, precio_categoria: t.precio_categoria,
            tiene_promocion: t.tiene_promocion, promo_categorias: t.promo_categorias,
            promo_precio: t.promo_precio
          })}
        </div>
        <div class="modal-footer py-2">
          <button class="btn btn-secondary btn-sm" data-bs-dismiss="modal">Cerrar</button>
          <button id="btnUpdTorneo" class="btn btn-success btn-sm"><i class="bi bi-save"></i> Guardar cambios</button>
        </div>
      </div></div>`);
    bs.show();

    sel("#btnUpdTorneo", el).onclick = async () => {
      const payload = readTorneoForm(el);
      const err = validateTorneoPayload(payload);
      if (err) { toast(err, "warning"); return; }
      const r = await apiPut(`${API}/${id}`, payload);
      if (!r.ok) { toast(r.msg || "No se pudo actualizar", "danger"); return; }
      toast("Torneo actualizado", "success");
      bs.hide();
      await loadTorneos(); await viewTorneos();
    };
  }

  async function onDeleteTorneo(id) {
    const ok = await confirmBox({ title: "Eliminar", msg: "¿Eliminar este torneo? Esta acción es irreversible." });
    if (!ok) return;
    const r = await apiDel(`${API}/${id}`);
    if (!r.ok) { toast(r.msg || "No se pudo eliminar", "danger"); return; }
    toast("Torneo eliminado", "success");
    await loadTorneos(); await viewTorneos();
  }

  // =========================
  // Participantes
  // =========================
  async function loadParticipantes(idTorneo) {
    const j = await apiGet(`${API}/${idTorneo}/participantes`);
    state.participantes = j.ok ? (j.data || []) : [];
  }

  function rowPart(p) {
    const pagado = p.estado_pago === "Pagado";
    const parcial = p.estado_pago === "Parcial";
    const bg = pagado ? "success" : (parcial ? "warning" : "secondary");
    const esSp = (p.es_patrocinado == 1) || (p.patrocinado == 1);
    const badgeSp = esSp ? `<span class="badge bg-primary">Spartans</span>` : "";
    return `
      <tr>
        <td>${esc(p.nombre || `${p.Primer_nombre||""} ${p.Primer_apellido||""}`)} ${badgeSp}</td>
        <td>${esc(p.sede || p.sede_nombre || "-")}</td>
        <td>${Number(p.peso_kg || 0).toFixed(2)} kg</td>
        <td>${esc(p.categorias_texto || "-")}</td>
        <td><span class="badge bg-${bg}">${esc(p.estado_pago || "")}</span><div class="small">Q${Number(p.monto_pagado||0).toFixed(2)}</div></td>
        <td>${esc(p.competicion || "-")}</td>
        <td>${esc(p.lugar_obtenido || "-")}</td>
        <td class="text-center">
          <div class="btn-group btn-group-sm">
            <button class="btn btn-outline-info" data-act="edit" data-id="${p.idParticipante}" title="Editar campos permitidos"><i class="bi bi-pencil"></i></button>
            <button class="btn btn-outline-success" data-act="pago" data-id="${p.idParticipante}" title="Actualizar pago"><i class="bi bi-cash-coin"></i></button>
            <button class="btn btn-outline-danger" data-act="del" data-id="${p.idParticipante}" title="Eliminar participante"><i class="bi bi-trash"></i></button>
          </div>
        </td>
      </tr>`;
  }

  async function viewParticipantes() {
    const idT = state.torneoSel;
    if (!idT) {
      byId("torneosView").innerHTML = `<div class="alert alert-info">Selecciona un torneo en la pestaña Torneos para gestionar participantes.</div>`;
      return;
    }
    await ensureCaches();
    await loadParticipantes(idT);
    const tor = state.torneos.find((t) => Number(t.idTorneos) === Number(idT)) || {};
    const nombreTor = `${tor.Nombre || "Torneo"} (${tor.liga || ""})`;

    byId("torneosView").innerHTML = `
      <div class="card card-ghost p-3 mb-2 toolbar-slim">
        <div class="d-flex flex-wrap align-items-end gap-2">
          <div>
            <label class="small m-0">Torneo</label>
            <div class="fw-semibold text-primary">${esc(nombreTor)}</div>
          </div>
          <div class="ms-auto d-flex gap-2">
            <button id="btnAddPart" class="btn btn-primary btn-sm"><i class="bi bi-person-plus"></i> Agregar participante</button>
            <button id="btnCsvPart" class="btn btn-outline-secondary btn-sm" title="Exportar CSV"><i class="bi bi-filetype-csv"></i></button>
            <button id="btnPdfPart" class="btn btn-outline-danger btn-sm" title="Imprimir / PDF"><i class="bi bi-file-earmark-pdf"></i> PDF</button>
          </div>
        </div>
      </div>
      <div class="table-responsive card card-ghost p-0 table-sticky">
        <table class="table table-hover align-middle mb-0">
          <thead class="table-light">
            <tr>
              <th>Nombre</th>
              <th>Sede</th>
              <th>Peso</th>
              <th>Categorías</th>
              <th>Pago</th>
              <th>Competición</th>
              <th>Lugar</th>
              <th class="text-center" style="min-width:160px">Acciones</th>
            </tr>
          </thead>
          <tbody id="tbodyPart">
            ${!state.participantes.length ? `<tr><td colspan="8" class="text-center text-muted py-3">Sin participantes.</td></tr>` : state.participantes.map(rowPart).join("")}
          </tbody>
        </table>
      </div>
    `;

    sel("#btnAddPart").onclick = () => openModalAddParticipante(idT, tor);
    sel("#btnCsvPart").onclick = () => exportCsvParticipantes();
    sel("#btnPdfPart").onclick = () => openPrintParticipantes(tor, state.participantes);

    const tb = byId("tbodyPart");
    selAll("button[data-act='del']", tb).forEach((b) => (b.onclick = () => onDeleteParticipante(Number(b.dataset.id), idT)));
    selAll("button[data-act='edit']", tb).forEach((b) => (b.onclick = () => openModalEditParticipante(Number(b.dataset.id), idT, tor)));
    selAll("button[data-act='pago']", tb).forEach((b) => (b.onclick = () => openModalPagoParticipante(Number(b.dataset.id), idT, tor)));
  }

  function exportCsvParticipantes() {
    const headers = ["Nombre","Sede","Peso_kg","Categorias","Estado_pago","Competicion","Lugar","Patrocinado","Pago(Q)"];
    const rows = state.participantes.map(p => [
      `"${(p.nombre || `${p.Primer_nombre||""} ${p.Primer_apellido||""}`).replace(/"/g,'""')}"`,
      `"${(p.sede || p.sede_nombre || "").replace(/"/g,'""')}"`,
      Number(p.peso_kg||0).toFixed(2),
      `"${(p.categorias_texto||"").replace(/"/g,'""')}"`,
      p.estado_pago||"",
      p.competicion||"",
      p.lugar_obtenido||"",
      (p.es_patrocinado==1 || p.patrocinado==1)?1:0,
      Number(p.monto_pagado||0).toFixed(2)
    ]);
    const csv = [headers.join(",")].concat(rows.map(r=>r.join(","))).join("\n");
    const blob = new Blob([csv], {type:"text/csv;charset=utf-8;"}); const url = URL.createObjectURL(blob);
    const a = document.createElement("a"); a.href = url; a.download = "participantes.csv"; a.click(); URL.revokeObjectURL(url);
  }

  async function onDeleteParticipante(idPart, idTorneo) {
    const ok = await confirmBox({ title:"Eliminar", msg:"¿Eliminar este participante?" });
    if (!ok) return;
    const r = await apiDel(`${API}/participantes/${idPart}`);
    if (!r.ok) { toast(r.msg || "No se pudo eliminar", "danger"); return; }
    toast("Participante eliminado", "success");
    await loadParticipantes(idTorneo);
    await viewParticipantes();
  }

  async function openModalAddParticipante(idTorneo, torneo) {
    const lista = state.cache.candidatos || [];
    const spartans = state.cache.spartansActivos || [];
    const spPersonaIds = new Set(spartans.map(s => Number(s.persona_id)));

    const { el, bs } = createModal(`
      <div class="modal-dialog modal-lg modal-dialog-centered"><div class="modal-content">
        <div class="modal-header bg-primary text-white py-2">
          <h6 class="modal-title">Agregar participante</h6>
          <button class="btn-close btn-close-white" data-bs-dismiss="modal"></button>
        </div>
        <div class="modal-body">
          <div class="row g-3">
            <div class="col-md-6">
              <label class="small">Alumno</label>
              <select id="partAlumno" class="form-select form-select-sm">
                <option value="">Seleccione...</option>
                ${lista.map(a => `
                  <option value="${a.idPersonas}" data-sede="${esc(a.sede_nombre||"")}">
                    ${esc(a.Primer_nombre)} ${esc(a.Primer_apellido)} — ${esc(a.sede_nombre||"")}
                  </option>`).join("")}
              </select>
            </div>
            <div class="col-md-3">
              <label class="small">Peso</label>
              <div class="input-group input-group-sm">
                <input id="partPeso" type="number" step="0.01" class="form-control" placeholder="Ej. 70">
                <select id="partUnidad" class="form-select">
                  <option value="kg">kg</option>
                  <option value="lb">lb</option>
                </select>
              </div>
              <div class="small text-muted mt-1">Si pones libras, el backend convierte automáticamente a kg.</div>
            </div>
            <div class="col-md-3">
              <label class="small">Competición</label>
              <select id="partComp" class="form-select form-select-sm">
                <option>WKC</option><option>WAKO</option><option>NASKA</option><option selected>LIGA</option>
              </select>
            </div>
            <div class="col-md-12">
              <label class="small">Categorías</label>
              <input id="partCats" class="form-control form-control-sm" placeholder="Ej. Combate - Kata - Armas">
            </div>
            <div class="col-md-4">
              <label class="small"># categorías</label>
              <input id="partNumCat" type="number" min="0" class="form-control form-control-sm" placeholder="Ej. 3">
            </div>
            <div class="col-md-4">
              <label class="small">Monto calculado (Q)</label>
              <div class="input-group input-group-sm">
                <input id="partMontoCalc" type="number" step="0.01" class="form-control" disabled>
                <button id="btnRecalc" class="btn btn-outline-secondary" type="button" title="Recalcular"><i class="bi bi-calculator"></i></button>
              </div>
            </div>
            <div class="col-md-4">
              <label class="small">¿Pagado?</label>
              <div class="form-check form-switch mt-1">
                <input id="partPagado" type="checkbox" class="form-check-input">
                <label class="form-check-label small">Confirmar pago</label>
              </div>
            </div>
            <div class="col-md-6">
              <label class="small">Lugar obtenido</label>
              <input id="partLugar" class="form-control form-control-sm" placeholder="Ej. 1er lugar">
            </div>
            <div class="col-md-6">
              <label class="small">Observaciones</label>
              <input id="partObs" class="form-control form-control-sm" placeholder="Notas">
            </div>
          </div>
          <div class="alert alert-info mt-3 mb-0">
            <div class="d-flex align-items-center gap-2">
              <div class="kbd">Smart</div>
              <div class="small m-0">
                Si el alumno pertenece a <b>Spartans</b>, se marcará como <b>Patrocinado</b> (sin cobro).<br>
                Si no es Spartans, puedes calcular el monto según <b>promoción</b> y confirmar el pago.
              </div>
            </div>
          </div>
        </div>
        <div class="modal-footer py-2">
          <button class="btn btn-secondary btn-sm" data-bs-dismiss="modal">Cancelar</button>
          <button id="btnGuardarPart" class="btn btn-success btn-sm"><i class="bi bi-save"></i> Guardar</button>
        </div>
      </div></div>`);
    bs.show();

    const $numCat = sel("#partNumCat", el);
    const $monto  = sel("#partMontoCalc", el);
    const $recalc = sel("#btnRecalc", el);

    const recalc = () => {
      const n = Number($numCat.value || 0);
      $monto.value = Number.isFinite(n) && n > 0 ? calcularMontoPorCategorias(n, torneo).toFixed(2) : "0.00";
    };
    $recalc.onclick = recalc;
    $numCat.oninput = recalc;

    sel("#btnGuardarPart", el).onclick = async () => {
      const opt = sel("#partAlumno option:checked", el);
      const persona_id = Number(opt?.value || 0);
      if (!persona_id) { toast("Seleccione un alumno", "warning"); return; }

      const pesoVal = Number(sel("#partPeso", el).value || 0);
      const unidad  = sel("#partUnidad", el).value;
      const pesoStr = pesoAStringParaAPI(pesoVal, unidad);

      const nCat = Number(sel("#partNumCat", el).value || 0);
      const pagado = sel("#partPagado", el).checked;

      // El backend decide patrocinio automáticamente si es Spartans (ruta detectarSpartans)
      // Pero podemos sugerir estado_pago inicial:
      const estadoBase = pagado ? "Pagado" : (nCat > 0 ? "Parcial" : "Pendiente");

      const payload = {
        persona_id,
        categorias_texto: sel("#partCats", el).value || "",
        pago_categorias: nCat,
        peso: pesoStr, // ⬅ el backend convierte a kg
        es_patrocinado: 0, // el backend lo elevará a 1 si está en Spartans
        estado_pago: estadoBase,
        lugar_obtenido: sel("#partLugar", el).value || null,
        competicion: sel("#partComp", el).value || "LIGA",
        observaciones: sel("#partObs", el).value || null,
      };

      const r = await apiPost(`${API}/${idTorneo}/participantes`, payload);
      if (!r.ok) { toast(r.msg || "No se pudo agregar", "danger"); return; }
      toast("Participante agregado", "success");
      bs.hide();
      await loadParticipantes(idTorneo);
      await viewParticipantes();
    };
  }

  async function openModalEditParticipante(idPart, idTorneo, torneo) {
    // El backend SOLO permite editar: estado_pago, monto_pagado, lugar_obtenido, observaciones, competicion
    const p = state.participantes.find(x => Number(x.idParticipante) === Number(idPart));
    if (!p) { toast("Participante no encontrado", "danger"); return; }

    const { el, bs } = createModal(`
      <div class="modal-dialog modal-lg modal-dialog-centered"><div class="modal-content">
        <div class="modal-header bg-info text-white py-2">
          <h6 class="modal-title">Editar participante #${idPart}</h6>
          <button class="btn-close btn-close-white" data-bs-dismiss="modal"></button>
        </div>
        <div class="modal-body">
          <div class="row g-3">
            <div class="col-md-6">
              <label class="small">Nombre</label>
              <input class="form-control form-control-sm" value="${esc(p.nombre || `${p.Primer_nombre||""} ${p.Primer_apellido||""}`)}" disabled>
            </div>
            <div class="col-md-3">
              <label class="small">Peso (kg)</label>
              <input class="form-control form-control-sm" value="${Number(p.peso_kg||0).toFixed(2)}" disabled>
            </div>
            <div class="col-md-3">
              <label class="small">Competición</label>
              <select id="epComp" class="form-select form-select-sm">
                ${["WKC","WAKO","NASKA","LIGA"].map(x => `<option ${ (p.competicion||"")===x?"selected":"" }>${x}</option>`).join("")}
              </select>
            </div>
            <div class="col-md-12">
              <label class="small">Categorías</label>
              <input class="form-control form-control-sm" value="${esc(p.categorias_texto||"")}" disabled>
            </div>
            <div class="col-md-6">
              <label class="small">Lugar obtenido</label>
              <input id="epLugar" class="form-control form-control-sm" value="${esc(p.lugar_obtenido||"")}" placeholder="Ej. 1er lugar">
            </div>
            <div class="col-md-6">
              <label class="small">Observaciones</label>
              <input id="epObs" class="form-control form-control-sm" value="${esc(p.observaciones||"")}" placeholder="Notas">
            </div>
          </div>
          <div class="alert alert-warning mt-3 mb-0 small">
            Nota: Por políticas de BD, el peso y las categorías no se editan en esta ventana.
          </div>
        </div>
        <div class="modal-footer py-2">
          <button class="btn btn-secondary btn-sm" data-bs-dismiss="modal">Cancelar</button>
          <button id="btnSaveEditPart" class="btn btn-success btn-sm"><i class="bi bi-save"></i> Guardar</button>
        </div>
      </div></div>`);
    bs.show();

    sel("#btnSaveEditPart", el).onclick = async () => {
      const r = await apiPut(`${API}/participantes/${idPart}`, {
        competicion: sel("#epComp", el).value || "LIGA",
        lugar_obtenido: sel("#epLugar", el).value || null,
        observaciones: sel("#epObs", el).value || null,
        estado_pago: p.estado_pago, // no modificamos aquí
        monto_pagado: p.monto_pagado, // no modificamos aquí
      });
      if (!r.ok) { toast(r.msg || "No se pudo actualizar", "danger"); return; }
      toast("Participante actualizado", "success");
      bs.hide();
      await loadParticipantes(idTorneo);
      await viewParticipantes();
    };
  }

  async function openModalPagoParticipante(idPart, idTorneo, torneo) {
    const p = state.participantes.find(x => Number(x.idParticipante) === Number(idPart));
    if (!p) { toast("Participante no encontrado", "danger"); return; }

    const { el, bs } = createModal(`
      <div class="modal-dialog modal-md modal-dialog-centered"><div class="modal-content">
        <div class="modal-header bg-success text-white py-2">
          <h6 class="modal-title">Pago participante #${idPart}</h6>
          <button class="btn-close btn-close-white" data-bs-dismiss="modal"></button>
        </div>
        <div class="modal-body">
          <div class="mb-2"><b>Nombre:</b> ${esc(p.nombre || `${p.Primer_nombre||""} ${p.Primer_apellido||""}`)}</div>
          <div class="mb-2"><b>Estado actual:</b> <span class="badge ${p.estado_pago==="Pagado"?"bg-success":(p.estado_pago==="Parcial"?"bg-warning":"bg-secondary")}">${esc(p.estado_pago||"")}</span></div>
          <div class="row g-3">
            <div class="col-12">
              <label class="small">Monto pagado (Q)</label>
              <input id="ppMonto" type="number" step="0.01" class="form-control form-control-sm" value="${Number(p.monto_pagado||0).toFixed(2)}">
            </div>
            <div class="col-12">
              <label class="small">Estado</label>
              <select id="ppEstado" class="form-select form-select-sm">
                ${["Pendiente","Parcial","Pagado"].map(x => `<option ${ (p.estado_pago||"")===x?"selected":"" }>${x}</option>`).join("")}
              </select>
            </div>
            <div class="col-12">
              <div class="form-check">
                <input id="ppSp" class="form-check-input" type="checkbox" ${ (p.es_patrocinado==1 || p.patrocinado==1) ? "checked":"" }>
                <label for="ppSp" class="form-check-label small">Marcar como patrocinado (Spartans)</label>
              </div>
            </div>
          </div>
          <div class="alert alert-info mt-3 mb-0 small">
            Si marcas como <b>patrocinado</b>, el monto quedará en 0 y el estado como <b>Pagado</b>.
          </div>
        </div>
        <div class="modal-footer py-2">
          <button class="btn btn-secondary btn-sm" data-bs-dismiss="modal">Cancelar</button>
          <button id="btnSavePago" class="btn btn-success btn-sm"><i class="bi bi-cash"></i> Guardar pago</button>
        </div>
      </div></div>`);
    bs.show();

    sel("#btnSavePago", el).onclick = async () => {
      const isSp = sel("#ppSp", el).checked;
      let monto = Number(sel("#ppMonto", el).value || 0);
      let estado = sel("#ppEstado", el).value || "Pendiente";
      if (isSp) { monto = 0; estado = "Pagado"; }

      const r = await apiPut(`${API}/participantes/${idPart}`, {
        estado_pago: estado,
        monto_pagado: monto,
        competicion: p.competicion || "LIGA",
        lugar_obtenido: p.lugar_obtenido || null,
        observaciones: p.observaciones || null
      });
      if (!r.ok) { toast(r.msg || "No se pudo actualizar el pago", "danger"); return; }
      toast("Pago actualizado", "success");
      bs.hide();
      await loadParticipantes(idTorneo);
      await viewParticipantes();
    };
  }

  // =========================
  // Pagos (resumen)
  // =========================
  async function viewPagos() {
    const idT = state.torneoSel;
    if (!idT) {
      byId("torneosView").innerHTML = `<div class="alert alert-info">Selecciona primero un torneo para ver los pagos.</div>`;
      return;
    }
    await loadParticipantes(idT);

    const tot = state.participantes.length;
    const sum = state.participantes.reduce((a,p)=>a+Number(p.monto_pagado||0),0);
    const pagados = state.participantes.filter(p=>p.estado_pago==="Pagado").length;

    byId("torneosView").innerHTML = `
      <div class="card card-ghost p-3 mb-2">
        <div class="d-flex justify-content-between">
          <div>
            <h6 class="mb-1 fw-bold text-primary">Pagos del Torneo</h6>
            <div class="small text-muted">Total participantes: ${tot} | Pagados: ${pagados}</div>
          </div>
          <div class="text-end">
            <h5 class="m-0 text-success">Total recibido: Q${sum.toFixed(2)}</h5>
          </div>
        </div>
      </div>
      <div class="table-responsive card card-ghost p-0 table-sticky">
        <table class="table table-hover align-middle mb-0">
          <thead class="table-light"><tr>
            <th>Nombre</th>
            <th>Pago categorías (qty)</th>
            <th>Monto pagado</th>
            <th>Estado</th>
            <th>Acciones</th>
          </tr></thead>
          <tbody id="tbodyPagos"></tbody>
        </table>
      </div>
    `;

    const tb = byId("tbodyPagos");
    if (!state.participantes.length) {
      tb.innerHTML = `<tr><td colspan="5" class="text-center text-muted py-3">Sin participantes.</td></tr>`;
      return;
    }
    tb.innerHTML = state.participantes.map(p => {
      const bg = p.estado_pago==="Pagado"?"success":(p.estado_pago==="Parcial"?"warning":"secondary");
      return `
        <tr>
          <td>${esc(p.nombre || `${p.Primer_nombre||""} ${p.Primer_apellido||""}`)}</td>
          <td>${Number(p.pago_categorias||0)}</td>
          <td>Q${Number(p.monto_pagado||0).toFixed(2)}</td>
          <td><span class="badge bg-${bg}">${esc(p.estado_pago||"")}</span></td>
          <td>
            <button class="btn btn-sm btn-outline-primary" data-act="pago" data-id="${p.idParticipante}">
              <i class="bi bi-cash"></i>
            </button>
          </td>
        </tr>`;
    }).join("");

    selAll("button[data-act='pago']", tb).forEach(b => b.onclick = () => openModalPagoParticipante(Number(b.dataset.id), idT, state.torneos.find(t=>t.idTorneos===idT)));
  }

  // =========================
  // Dashboard (reportes rápidos)
  // =========================
  async function loadDashboard() {
    const [general, pagos, spartans] = await Promise.all([
      apiGet(`${API}/reportes/general`),
      apiGet(`${API}/reportes/pagos`),
      apiGet(`${API}/reportes/spartans`)
    ]);
    state.dash.resumen = general.ok ? (general.data || []) : [];
    state.dash.pagos = pagos.ok ? (pagos.data || []) : [];
    state.dash.spartans = spartans.ok ? (spartans.data || []) : [];
  }

  async function viewDashboard() {
    byId("torneosView").innerHTML = `<div class="text-center py-3"><span class="spinner-inline"></span> Cargando estadísticas...</div>`;
    await loadDashboard();

    const totalTorneos = state.dash.resumen.length;
    const totalParticipantes = state.dash.resumen.reduce((a, t) => a + (t.total_participantes || 0), 0);
    const totalPatrocinados = state.dash.resumen.reduce((a, t) => a + (t.total_patrocinados || 0), 0);
    const totalRecaudado = state.dash.resumen.reduce((a, t) => a + (t.total_recaudado || 0), 0);

    byId("torneosView").innerHTML = `
      <div class="row g-3 mb-3">
        <div class="col-md-3"><div class="card text-center card-ghost p-3 bg-primary bg-opacity-10 border-primary">
          <div class="fw-bold fs-5 text-primary">${totalTorneos}</div><div class="small text-muted">Torneos registrados</div>
        </div></div>
        <div class="col-md-3"><div class="card text-center card-ghost p-3 bg-success bg-opacity-10 border-success">
          <div class="fw-bold fs-5 text-success">${totalParticipantes}</div><div class="small text-muted">Total participantes</div>
        </div></div>
        <div class="col-md-3"><div class="card text-center card-ghost p-3 bg-info bg-opacity-10 border-info">
          <div class="fw-bold fs-5 text-info">${totalPatrocinados}</div><div class="small text-muted">Miembros Spartans</div>
        </div></div>
        <div class="col-md-3"><div class="card text-center card-ghost p-3 bg-warning bg-opacity-10 border-warning">
          <div class="fw-bold fs-5 text-warning">Q${Number(totalRecaudado).toFixed(2)}</div><div class="small text-muted">Total recaudado</div>
        </div></div>
      </div>

      <div class="row g-3">
        <div class="col-md-6">
          <div class="card card-ghost p-3">
            <h6 class="fw-bold text-primary mb-2"><i class="bi bi-pie-chart"></i> Distribución de pagos</h6>
            <canvas id="chartPagos" height="220"></canvas>
          </div>
        </div>
        <div class="col-md-6">
          <div class="card card-ghost p-3">
            <h6 class="fw-bold text-primary mb-2"><i class="bi bi-bar-chart"></i> Participantes por torneo</h6>
            <canvas id="chartTorneos" height="220"></canvas>
          </div>
        </div>
      </div>

      <div class="card card-ghost p-3 mt-3">
        <h6 class="fw-bold text-danger mb-2"><i class="bi bi-file-earmark-pdf"></i> Reportes</h6>
        <div class="d-flex gap-2 flex-wrap">
          <button id="btnPrintGeneral" class="btn btn-outline-primary btn-sm"><i class="bi bi-graph-up"></i> General</button>
          <button id="btnPrintPagos" class="btn btn-outline-success btn-sm"><i class="bi bi-cash-stack"></i> Pagos</button>
          <button id="btnPrintSpartans" class="btn btn-outline-danger btn-sm"><i class="bi bi-person-badge"></i> Spartans</button>
        </div>
      </div>
    `;

    drawChartPagos();
    drawChartTorneos();

    sel("#btnPrintGeneral").onclick = () => openPrintGeneral();
    sel("#btnPrintPagos").onclick = () => openPrintPagos();
    sel("#btnPrintSpartans").onclick = () => openPrintSpartans();
  }

  function drawChartPagos() {
    const c = byId("chartPagos"); if (!c) return;
    const ctx = c.getContext("2d");
    const pagos = state.dash.pagos.reduce((acc, p) => {
      const e = p.estado_pago || "Pendiente";
      const v = Number(p.total_q || 0);
      acc[e] = (acc[e] || 0) + v;
      return acc;
    }, {});
    const data = Object.entries(pagos);
    const total = data.reduce((a, [_, v]) => a + v, 0);
    let start = 0;
    const colors = { Pagado: "#198754", Parcial: "#ffc107", Pendiente: "#6c757d" };
    const cx = c.width / 2, cy = c.height / 2, r = Math.min(cx, cy) - 10;
    ctx.clearRect(0, 0, c.width, c.height);
    data.forEach(([k, v]) => {
      const ang = total > 0 ? (v / total) * Math.PI * 2 : 0;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.fillStyle = colors[k] || "#0d6efd";
      ctx.arc(cx, cy, r, start, start + ang);
      ctx.closePath();
      ctx.fill();
      start += ang;
    });
    ctx.font = "14px system-ui, -apple-system, Segoe UI, Roboto";
    ctx.textAlign = "center";
    ctx.fillStyle = "#333";
    ctx.fillText("Distribución de pagos", cx, cy * 2 - 10);
  }

  function drawChartTorneos() {
    const c = byId("chartTorneos"); if (!c) return;
    const ctx = c.getContext("2d");
    const torneos = state.dash.resumen;
    const max = Math.max(...torneos.map(t => Number(t.total_participantes||0)), 5);
    const barW = Math.max(30, (c.width - 60) / Math.max(1, torneos.length));
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.fillStyle = "#0d6efd";
    torneos.forEach((t, i) => {
      const val = Number(t.total_participantes||0);
      const h = (val / max) * (c.height - 60);
      ctx.fillRect(40 + i * barW, c.height - h - 30, barW * 0.7, h);
      ctx.fillStyle = "#333";
      ctx.font = "12px system-ui, -apple-system, Segoe UI, Roboto";
      ctx.textAlign = "center";
      ctx.fillText((t.torneo||t.Nombre||"").slice(0, 8), 40 + i * barW + barW * 0.35, c.height - 10);
      ctx.fillStyle = "#0d6efd";
    });
    ctx.fillStyle = "#333";
    ctx.font = "14px system-ui, -apple-system, Segoe UI, Roboto";
    ctx.textAlign = "left";
    ctx.fillText("Participantes por torneo", 10, 20);
  }

  function openPrintPagos() {
    const html = `
      <table style="width:100%;border-collapse:collapse;font-size:12px">
        <thead><tr><th style="border:1px solid #ddd;padding:6px 8px;background:#f8f9fa">Estado</th><th style="border:1px solid #ddd;padding:6px 8px;background:#f8f9fa">Total Q</th></tr></thead>
        <tbody>
          ${state.dash.pagos.map(r => `
            <tr>
              <td style="border:1px solid #ddd;padding:6px 8px">${esc(r.estado_pago||"")}</td>
              <td style="border:1px solid #ddd;padding:6px 8px">Q${Number(r.total_q||0).toFixed(2)}</td>
            </tr>`).join("")}
        </tbody>
      </table>`;
    const w = window.open("about:blank","_blank");
    w.document.write(`<!doctype html><meta charset="utf-8"><title>Pagos — Torneos</title>
      <style>body{font-family:system-ui,-apple-system,Segoe UI,Roboto,Inter,Arial,sans-serif;margin:24px;color:#222}h1{font-size:20px;margin:0}h2{font-size:14px;margin:4px 0 16px;color:#555;font-weight:500}.meta{margin:8px 0 16px;color:#666;font-size:12px}</style>
      <h1>Pagos — Torneos</h1><h2>Resumen por estado de pago</h2><div class="meta">Generado: ${new Date().toLocaleString()}</div>${html}
      <script>window.onload=()=>{window.print();}</script>`);
    w.document.close();
  }

  function openPrintSpartans() {
    const rows = state.dash.spartans;
    const html = `
      <table style="width:100%;border-collapse:collapse;font-size:12px">
        <thead><tr>
          <th style="border:1px solid #ddd;padding:6px 8px;background:#f8f9fa">Nombre</th>
          <th style="border:1px solid #ddd;padding:6px 8px;background:#f8f9fa">Sede</th>
          <th style="border:1px solid #ddd;padding:6px 8px;background:#f8f9fa">Torneo</th>
          <th style="border:1px solid #ddd;padding:6px 8px;background:#f8f9fa">Estado pago</th>
          <th style="border:1px solid #ddd;padding:6px 8px;background:#f8f9fa">Lugar</th>
        </tr></thead>
        <tbody>
          ${rows.map(r => `
            <tr>
              <td style="border:1px solid #ddd;padding:6px 8px">${esc(r.Primer_nombre||"")} ${esc(r.Primer_apellido||"")}</td>
              <td style="border:1px solid #ddd;padding:6px 8px">${esc(r.sede||"-")}</td>
              <td style="border:1px solid #ddd;padding:6px 8px">${esc(r.torneo||"-")}</td>
              <td style="border:1px solid #ddd;padding:6px 8px">${esc(r.estado_pago||"-")}</td>
              <td style="border:1px solid #ddd;padding:6px 8px">${esc(r.lugar_obtenido||"-")}</td>
            </tr>`).join("")}
        </tbody>
      </table>`;
    const w = window.open("about:blank","_blank");
    w.document.write(`<!doctype html><meta charset="utf-8"><title>Miembros Spartans — Participación</title>
      <style>body{font-family:system-ui,-apple-system,Segoe UI,Roboto,Inter,Arial,sans-serif;margin:24px;color:#222}h1{font-size:20px;margin:0}h2{font-size:14px;margin:4px 0 16px;color:#555;font-weight:500}.meta{margin:8px 0 16px;color:#666;font-size:12px}</style>
      <h1>Miembros Spartans — Participación</h1><h2>Listado de miembros patrocinados</h2><div class="meta">Generado: ${new Date().toLocaleString()}</div>${html}
      <script>window.onload=()=>{window.print();}</script>`);
    w.document.close();
  }

  // =========================
  // Pestaña Reportes + Modal (General e Individual)
  // =========================
  async function viewReportes() {
    const idT = state.torneoSel;
    await loadTorneos();
    byId("torneosView").innerHTML = `
      <div class="card card-ghost p-3 mb-2">
        <div class="d-flex flex-wrap gap-2 align-items-end">
          <div class="me-auto">
            <h6 class="mb-0 fw-bold text-primary"><i class="bi bi-file-earmark-text"></i> Reportes</h6>
            <small class="text-muted">General e individual por participante</small>
          </div>
          <div class="d-flex gap-2">
            <button id="btnAbrirModalReportes" class="btn btn-danger btn-sm"><i class="bi bi-file-earmark-pdf"></i> Abrir modal de reportes</button>
          </div>
        </div>
      </div>
      <div class="alert alert-info mb-0">Tip: selecciona un torneo en <b>Torneos</b> y regresa aquí para que la vista "Individual" lo precargue.</div>
    `;
    byId("btnAbrirModalReportes").onclick = () => openModalReportes(idT);
  }

  function openModalReportes(idTorneoPre) {
    const { el, bs } = createModal(`
      <div class="modal-dialog modal-xl modal-dialog-centered"><div class="modal-content">
        <div class="modal-header bg-dark text-white py-2">
          <h6 class="modal-title"><i class="bi bi-file-earmark-text"></i> Reportes</h6>
          <button class="btn-close btn-close-white" data-bs-dismiss="modal"></button>
        </div>
        <div class="modal-body">
          <ul class="nav nav-tabs mb-3" role="tablist">
            <li class="nav-item" role="presentation">
              <button class="nav-link active" data-bs-toggle="tab" data-bs-target="#repGeneral" type="button" role="tab">General</button>
            </li>
            <li class="nav-item" role="presentation">
              <button class="nav-link" data-bs-toggle="tab" data-bs-target="#repIndividual" type="button" role="tab">Individual por participante</button>
            </li>
          </ul>
          <div class="tab-content">
            <div class="tab-pane fade show active" id="repGeneral" role="tabpanel">
              <div class="d-flex justify-content-end mb-2">
                <button id="btnPrintGeneralModal" class="btn btn-outline-danger btn-sm"><i class="bi bi-file-earmark-pdf"></i> Imprimir / PDF</button>
              </div>
              <div id="wrapGeneralTabla" class="table-responsive">
                <!-- Se renderiza al abrir -->
              </div>
            </div>
            <div class="tab-pane fade" id="repIndividual" role="tabpanel">
              <div class="row g-3">
                <div class="col-md-5">
                  <label class="small">Torneo</label>
                  <select id="riTorneo" class="form-select form-select-sm">
                    <option value="">Seleccione...</option>
                    ${state.torneos.map(t => `<option value="${t.idTorneos}" ${Number(idTorneoPre||0)===Number(t.idTorneos)?"selected":""}>${esc(t.Nombre)} — ${esc(t.liga)}</option>`).join("")}
                  </select>
                </div>
                <div class="col-md-5">
                  <label class="small">Participante</label>
                  <select id="riPart" class="form-select form-select-sm" disabled>
                    <option value="">Seleccione torneo primero...</option>
                  </select>
                </div>
                <div class="col-md-2 d-flex align-items-end">
                  <button id="btnRiPdf" class="btn btn-outline-danger btn-sm w-100"><i class="bi bi-file-earmark-pdf"></i> Imprimir / PDF</button>
                </div>
              </div>
              <div id="riPreview" class="mt-3"></div>
            </div>
          </div>
        </div>
        <div class="modal-footer py-2">
          <button class="btn btn-secondary btn-sm" data-bs-dismiss="modal">Cerrar</button>
        </div>
      </div></div>`);
    bs.show();

    // Render General al abrir
    renderReporteGeneralTabla(sel("#wrapGeneralTabla", el));
    sel("#btnPrintGeneralModal", el).onclick = () => openPrintGeneral();

    // Lógica Individual
    const $tor = sel("#riTorneo", el);
    const $par = sel("#riPart", el);
    const $prev = sel("#riPreview", el);

    $tor.onchange = async () => {
      const idT = Number($tor.value || 0);
      $par.innerHTML = `<option value="">Cargando...</option>`;
      $par.disabled = true;
      if (!idT) { $par.innerHTML = `<option value="">Seleccione torneo primero...</option>`; return; }
      const j = await apiGet(`${API}/${idT}/participantes`);
      const items = j.ok ? (j.data || []) : [];
      if (!items.length) {
        $par.innerHTML = `<option value="">Sin participantes</option>`;
        $par.disabled = true;
        $prev.innerHTML = "";
        return;
      }
      $par.disabled = false;
      $par.innerHTML = `<option value="">Seleccione...</option>` + items.map(p => {
        const nm = p.nombre || `${p.Primer_nombre||""} ${p.Primer_apellido||""}`;
        return `<option value="${p.idParticipante}">${esc(nm)} — ${esc(p.sede_nombre||"-")}</option>`;
      }).join("");

      $par.onchange = () => {
        const idP = Number($par.value || 0);
        const p = items.find(x => Number(x.idParticipante)===idP);
        if (!idP || !p) { $prev.innerHTML = ""; return; }
        $prev.innerHTML = buildIndividualPreview(p);
      };

      // Si ya venía pre-seleccionado el torneoSel, intenta select 1er participante
      if (Number(idTorneoPre||0) === idT && items.length) {
        $par.value = String(items[0].idParticipante);
        $par.dispatchEvent(new Event("change"));
      }
    };

    sel("#btnRiPdf", el).onclick = () => {
      const html = $prev.innerHTML || "<div>No hay vista para imprimir.</div>";
      if (!html.trim()) { toast("Seleccione un participante", "warning"); return; }
      const w = window.open("about:blank","_blank");
      w.document.write(`<!doctype html><meta charset="utf-8"><title>Reporte Individual</title>
        <style>body{font-family:system-ui,-apple-system,Segoe UI,Roboto,Inter,Arial,sans-serif;margin:24px;color:#222}h1{font-size:20px;margin:0}h2{font-size:14px;margin:4px 0 16px;color:#555;font-weight:500}.meta{margin:8px 0 16px;color:#666;font-size:12px}</style>
        <h1>Reporte Individual</h1><div class="meta">Generado: ${new Date().toLocaleString()}</div>${html}
        <script>window.onload=()=>{window.print();}</script>`);
      w.document.close();
    };

    // Disparar carga initial del select si venía con torneo
    if (idTorneoPre) $tor.dispatchEvent(new Event("change"));
  }

  function renderReporteGeneralTabla(container) {
    const rows = state.torneos;
    if (!rows.length) { container.innerHTML = `<div class="alert alert-light m-0">No hay torneos registrados.</div>`; return; }
    container.innerHTML = `
      <table class="table table-sm table-hover align-middle">
        <thead class="table-light"><tr>
          <th>Torneo</th><th>Liga</th><th>Inicio</th><th>Fin</th><th>Precio/Categoría</th><th>Promoción</th>
        </tr></thead>
        <tbody>
          ${rows.map(t => `
            <tr>
              <td>${esc(t.Nombre||"")}</td>
              <td>${esc(t.liga||"")}</td>
              <td>${esc(t.Fecha_inicio||"")}</td>
              <td>${esc(t.Fecha_fin||"")}</td>
              <td>Q${Number(t.precio_categoria||0).toFixed(2)}</td>
              <td>${Number(t.tiene_promocion||0)? `${t.promo_categorias} por Q${Number(t.promo_precio||0).toFixed(2)}` : "-"}</td>
            </tr>`).join("")}
        </tbody>
      </table>`;
  }

  function buildIndividualPreview(p) {
    const nm = p.nombre || `${p.Primer_nombre||""} ${p.Primer_apellido||""}`;
    return `
      <div style="border:1px solid #dee2e6;border-radius:8px;padding:16px">
        <h5 class="mb-2">${esc(nm)}</h5>
        <div class="small text-muted mb-3">${esc(p.sede_nombre||"-")}</div>
        <div class="row g-3">
          <div class="col-md-4"><b>Peso</b><br>${Number(p.peso_kg||0).toFixed(2)} kg</div>
          <div class="col-md-4"><b>Competición</b><br>${esc(p.competicion||"-")}</div>
          <div class="col-md-4"><b>Patrocinado</b><br>${(p.es_patrocinado==1||p.patrocinado==1)?"Sí":"No"}</div>
          <div class="col-md-12"><b>Categorías</b><br>${esc(p.categorias_texto||"-")}</div>
          <div class="col-md-6"><b>Estado de pago</b><br>${esc(p.estado_pago||"-")} — Q${Number(p.monto_pagado||0).toFixed(2)}</div>
          <div class="col-md-6"><b>Lugar obtenido</b><br>${esc(p.lugar_obtenido||"-")}</div>
          <div class="col-md-12"><b>Observaciones</b><br>${esc(p.observaciones||"-")}</div>
        </div>
      </div>`;
  }

  // =========================
  // API Print desde pestaña Dashboard
  // =========================
  // (Reutilizamos openPrintGeneral, openPrintPagos, openPrintSpartans)

  // =========================
  // Exponer un refresco público (opcional)
  // =========================
  return {
    refresh: async () => {
      if (state.torneoSel) {
        await loadParticipantes(state.torneoSel);
        await viewParticipantes();
      } else {
        await loadTorneos();
        await viewTorneos();
      }
    },
  };
}









//Medallero-------------------------------------

// ===============================================
// renderMedallero() — Módulo Medallero MTK 2025
// ===============================================
async function renderMedallero() {
  const API = `${API_BASE}/medallero`;
  const token = localStorage.getItem("mtk_token") || "";
  const headers = { "Content-Type": "application/json", Authorization: `Bearer ${token}` };
  const byId = (id) => document.getElementById(id);
  const esc = (s = "") => String(s).replace(/[&<>"']/g, (m) => ({"&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;","'":"&#39;"}[m]));

  // ------------------------------
  // Pantalla de carga
  // ------------------------------
  const content = byId("content");
  content.innerHTML = `
    <div class="text-center py-4 text-muted">
      <div class="spinner-border text-primary spinner-border-sm me-2"></div>
      Cargando módulo de Medallero...
    </div>
  `;

  // ------------------------------
  // Obtener datos principales
  // ------------------------------
  const [resMed, resRankGen, resRankSp, resTorneos, resCand] = await Promise.all([
    fetch(API).then(r => r.json()),
    fetch(`${API}/ranking/general`).then(r => r.json()),
    fetch(`${API}/ranking/spartans`).then(r => r.json()),
    fetch(`${API}/torneos`).then(r => r.json()),
    fetch(`${API}/candidatos`).then(r => r.json())
  ]);

  const medallero = resMed.data || [];
  const rankGen = resRankGen.data || [];
  const rankSp = resRankSp.data || [];
  const torneos = resTorneos.data || [];
  const candidatos = resCand.data || [];

  // ------------------------------
  // Render principal
  // ------------------------------
  content.innerHTML = `
    <style>
      .hero-medallero {
        background: linear-gradient(90deg,#0d6efd,#6610f2);
        color: #fff;
        border-radius: .75rem;
        padding: 1rem 1.25rem;
        display: flex; justify-content: space-between; align-items: center;
        margin-bottom: 1rem;
      }
      .card-ghost{transition:.25s;border-left:4px solid #6610f2;}
      .card-ghost:hover{transform:translateY(-2px);box-shadow:0 8px 18px rgba(0,0,0,.08);}
      .badge-lugar-1{background:#f9d923;color:#000}
      .badge-lugar-2{background:#a0a0a0;color:#fff}
      .badge-lugar-3{background:#c47b3f;color:#fff}
    </style>

    <div class="hero-medallero shadow-sm">
      <div>
        <h4 class="fw-bold m-0">🏅 Medallero MTK</h4>
        <small class="text-light">Registro, Rankings y Reportes</small>
      </div>
      <button class="btn btn-light btn-sm" id="btnNuevo"><i class="bi bi-plus-lg"></i> Registrar</button>
    </div>

    <div class="row g-3 mb-3">
      <div class="col-md-6">
        <div class="card card-ghost">
          <div class="card-header fw-bold bg-light">📊 Ranking General</div>
          <div class="table-responsive">
            <table class="table table-bordered table-sm mb-0">
              <thead class="table-light">
                <tr><th>#</th><th>Club</th><th>Oro</th><th>Plata</th><th>Bronce</th><th>Total</th></tr>
              </thead>
              <tbody>
                ${rankGen.length ? rankGen.map((r,i)=>`
                  <tr><td>${i+1}</td><td>${esc(r.club)}</td><td>${r.Oro}</td><td>${r.Plata}</td><td>${r.Bronce}</td><td>${r.Total}</td></tr>
                `).join(""):`<tr><td colspan="6" class="text-center text-muted">Sin datos</td></tr>`}
              </tbody>
            </table>
          </div>
        </div>
      </div>
      <div class="col-md-6">
        <div class="card card-ghost">
          <div class="card-header fw-bold bg-light">🔥 Ranking Spartans</div>
          <div class="table-responsive">
            <table class="table table-bordered table-sm mb-0">
              <thead class="table-light">
                <tr><th>#</th><th>Club</th><th>Oro</th><th>Plata</th><th>Bronce</th><th>Total</th></tr>
              </thead>
              <tbody>
                ${rankSp.length ? rankSp.map((r,i)=>`
                  <tr><td>${i+1}</td><td>${esc(r.club)}</td><td>${r.Oro}</td><td>${r.Plata}</td><td>${r.Bronce}</td><td>${r.Total}</td></tr>
                `).join(""):`<tr><td colspan="6" class="text-center text-muted">Sin datos</td></tr>`}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>

    <div class="card card-ghost">
      <div class="card-header fw-bold bg-light d-flex justify-content-between align-items-center">
        <span>🏆 Registros Individuales</span>
        <button id="btnPdfMed" class="btn btn-outline-danger btn-sm"><i class="bi bi-file-earmark-pdf"></i> PDF</button>
      </div>
      <div class="table-responsive" style="max-height:480px;overflow:auto">
        <table class="table table-hover table-sm align-middle mb-0">
          <thead class="table-light">
            <tr><th>#</th><th>Alumno</th><th>Sede</th><th>Torneo</th><th>Categoría</th><th>Lugar</th><th></th></tr>
          </thead>
          <tbody id="tbodyMed">
            ${!medallero.length?`<tr><td colspan="7" class="text-center text-muted">Sin registros</td></tr>`:
              medallero.map((m,i)=>`
                <tr>
                  <td>${i+1}</td>
                  <td>${esc(m.Primer_nombre)} ${esc(m.Primer_apellido)}</td>
                  <td>${esc(m.sede||"-")}</td>
                  <td>${esc(m.torneo||"-")}</td>
                  <td>${esc(m.Categoria||"-")}</td>
                  <td>${m.Lugar==1?'<span class="badge badge-lugar-1">1° Oro</span>':m.Lugar==2?'<span class="badge badge-lugar-2">2° Plata</span>':'<span class="badge badge-lugar-3">3° Bronce</span>'}</td>
                  <td class="text-center">
                    <button class="btn btn-sm btn-outline-primary" data-act="edit" data-id="${m.idMedallero}"><i class="bi bi-pencil"></i></button>
                    <button class="btn btn-sm btn-outline-danger" data-act="del" data-id="${m.idMedallero}"><i class="bi bi-trash"></i></button>
                  </td>
                </tr>`).join("")}
          </tbody>
        </table>
      </div>
    </div>
  `;

  // ------------------------------
  // Eventos
  // ------------------------------
  byId("btnNuevo").onclick = () => openModalNuevaMedalla();
  byId("btnPdfMed").onclick = () => exportPdfMedallero();
  document.querySelectorAll("button[data-act='edit']").forEach(b => b.onclick = () => openModalEditar(b.dataset.id));
  document.querySelectorAll("button[data-act='del']").forEach(b => b.onclick = () => eliminarMedalla(b.dataset.id));

  // =====================================================
  // === FUNCIONES INTERNAS ===
  // =====================================================

  function toast(msg, type="info") {
    const el=document.createElement("div");
    el.className=`alert alert-${type} position-fixed top-0 end-0 m-3 shadow`;
    el.style.zIndex="99999"; el.innerHTML=msg;
    document.body.appendChild(el); setTimeout(()=>el.remove(),2500);
  }

  // ----------------------------------------------------
  // Modal: Nueva Medalla
  // ----------------------------------------------------
  function openModalNuevaMedalla(){
    const el=document.createElement("div");
    el.className="modal fade";
    el.innerHTML=`
    <div class="modal-dialog modal-lg modal-dialog-centered">
      <div class="modal-content">
        <div class="modal-header bg-primary text-white py-2">
          <h6 class="modal-title">Registrar medalla</h6>
          <button class="btn-close btn-close-white" data-bs-dismiss="modal"></button>
        </div>
        <div class="modal-body">
          <div class="row g-3">
            <div class="col-md-6">
              <label class="small">Torneo</label>
              <select id="mTorneo" class="form-select form-select-sm">
                <option value="">Seleccione...</option>
                ${torneos.map(t=>`<option value="${t.idTorneos}">${esc(t.Nombre)} (${t.liga})</option>`).join("")}
              </select>
            </div>
            <div class="col-md-6">
              <label class="small">Alumno</label>
              <select id="mPersona" class="form-select form-select-sm">
                <option value="">Seleccione...</option>
                ${candidatos.map(c=>`<option value="${c.idPersonas}">${esc(c.Primer_nombre)} ${esc(c.Primer_apellido)} - ${esc(c.sede_nombre||"-")}</option>`).join("")}
              </select>
            </div>
            <div class="col-md-4">
              <label class="small">Lugar</label>
              <select id="mLugar" class="form-select form-select-sm">
                <option value="1">🥇 1er Lugar</option>
                <option value="2">🥈 2do Lugar</option>
                <option value="3">🥉 3er Lugar</option>
              </select>
            </div>
            <div class="col-md-8">
              <label class="small">Categoría</label>
              <input id="mCat" class="form-control form-control-sm" placeholder="Ej. Kata, Kumite, Armas">
            </div>
          </div>
        </div>
        <div class="modal-footer py-2">
          <button class="btn btn-secondary btn-sm" data-bs-dismiss="modal">Cancelar</button>
          <button id="btnSaveMed" class="btn btn-success btn-sm"><i class="bi bi-save"></i> Guardar</button>
        </div>
      </div>
    </div>`;
    document.body.appendChild(el);
    const bs=new bootstrap.Modal(el); bs.show();
    el.addEventListener("hidden.bs.modal",()=>el.remove());
    el.querySelector("#btnSaveMed").onclick=async()=>{
      const Torneos_idTorneos=Number(el.querySelector("#mTorneo").value||0);
      const Personas_idPersonas=Number(el.querySelector("#mPersona").value||0);
      const Lugar=Number(el.querySelector("#mLugar").value||0);
      const Categoria=el.querySelector("#mCat").value.trim();
      if(!Torneos_idTorneos||!Personas_idPersonas){toast("Complete todos los campos","warning");return;}
      const r=await fetch(API,{method:"POST",headers,body:JSON.stringify({Torneos_idTorneos,Personas_idPersonas,Lugar,Categoria})}).then(r=>r.json());
      if(r.ok){toast("Registrado correctamente","success");bs.hide();renderMedallero();}else toast(r.msg,"danger");
    };
  }

  // ----------------------------------------------------
  // Editar
  // ----------------------------------------------------
  function openModalEditar(id){
    const item=medallero.find(x=>x.idMedallero==id);
    if(!item)return;
    const el=document.createElement("div");
    el.className="modal fade";
    el.innerHTML=`
    <div class="modal-dialog modal-lg modal-dialog-centered"><div class="modal-content">
      <div class="modal-header bg-info text-white py-2"><h6 class="modal-title">Editar medalla</h6>
        <button class="btn-close btn-close-white" data-bs-dismiss="modal"></button></div>
      <div class="modal-body">
        <div class="row g-3">
          <div class="col-md-6"><label class="small">Torneo</label>
            <select id="eTorneo" class="form-select form-select-sm">
              ${torneos.map(t=>`<option value="${t.idTorneos}" ${t.idTorneos==item.idTorneos?"selected":""}>${esc(t.Nombre)} (${t.liga})</option>`).join("")}
            </select>
          </div>
          <div class="col-md-6"><label class="small">Alumno</label>
            <select id="ePersona" class="form-select form-select-sm">
              ${candidatos.map(c=>`<option value="${c.idPersonas}" ${c.idPersonas==item.idPersonas?"selected":""}>${esc(c.Primer_nombre)} ${esc(c.Primer_apellido)}</option>`).join("")}
            </select>
          </div>
          <div class="col-md-4"><label class="small">Lugar</label>
            <select id="eLugar" class="form-select form-select-sm">
              <option value="1" ${item.Lugar==1?"selected":""}>🥇 1er Lugar</option>
              <option value="2" ${item.Lugar==2?"selected":""}>🥈 2do Lugar</option>
              <option value="3" ${item.Lugar==3?"selected":""}>🥉 3er Lugar</option>
            </select>
          </div>
          <div class="col-md-8"><label class="small">Categoría</label>
            <input id="eCat" class="form-control form-control-sm" value="${esc(item.Categoria||"")}">
          </div>
        </div>
      </div>
      <div class="modal-footer py-2">
        <button class="btn btn-secondary btn-sm" data-bs-dismiss="modal">Cerrar</button>
        <button id="btnUpdMed" class="btn btn-success btn-sm"><i class="bi bi-save"></i> Guardar</button>
      </div></div></div>`;
    document.body.appendChild(el);
    const bs=new bootstrap.Modal(el); bs.show();
    el.addEventListener("hidden.bs.modal",()=>el.remove());
    el.querySelector("#btnUpdMed").onclick=async()=>{
      const payload={
        Torneos_idTorneos:Number(el.querySelector("#eTorneo").value),
        Personas_idPersonas:Number(el.querySelector("#ePersona").value),
        Lugar:Number(el.querySelector("#eLugar").value),
        Categoria:el.querySelector("#eCat").value.trim()
      };
      const r=await fetch(`${API}/${id}`,{method:"PUT",headers,body:JSON.stringify(payload)}).then(r=>r.json());
      if(r.ok){toast("Actualizado","success");bs.hide();renderMedallero();}else toast(r.msg,"danger");
    };
  }

  // ----------------------------------------------------
  // Eliminar
  // ----------------------------------------------------
  async function eliminarMedalla(id){
    if(!confirm("¿Eliminar registro?"))return;
    const r=await fetch(`${API}/${id}`,{method:"DELETE",headers}).then(r=>r.json());
    if(r.ok){toast("Eliminado","success");renderMedallero();}else toast(r.msg,"danger");
  }

  // ----------------------------------------------------
  // PDF
  // ----------------------------------------------------
  function exportPdfMedallero(){
    const tblGen=rankGen.map((r,i)=>`<tr><td>${i+1}</td><td>${esc(r.club)}</td><td>${r.Oro}</td><td>${r.Plata}</td><td>${r.Bronce}</td><td>${r.Total}</td></tr>`).join("");
    const tblSp=rankSp.map((r,i)=>`<tr><td>${i+1}</td><td>${esc(r.club)}</td><td>${r.Oro}</td><td>${r.Plata}</td><td>${r.Bronce}</td><td>${r.Total}</td></tr>`).join("");
    const tblInd=medallero.map((m,i)=>`<tr><td>${i+1}</td><td>${esc(m.Primer_nombre)} ${esc(m.Primer_apellido)}</td><td>${esc(m.sede||"-")}</td><td>${esc(m.torneo||"-")}</td><td>${esc(m.Categoria||"-")}</td><td>${m.Lugar==1?"Oro":m.Lugar==2?"Plata":"Bronce"}</td></tr>`).join("");
    const w=window.open("about:blank","_blank");
    w.document.write(`
      <html><head><title>Medallero MTK</title>
      <style>body{font-family:Arial;padding:20px}h2{margin-top:1em;color:#dc3545}table{width:100%;border-collapse:collapse}td,th{border:1px solid #ccc;padding:4px 6px;font-size:13px}thead{background:#f8f9fa}</style>
      </head><body>
      <h1>🏅 Medallero MTK</h1>
      <h2>Ranking General</h2><table><thead><tr><th>#</th><th>Club</th><th>Oro</th><th>Plata</th><th>Bronce</th><th>Total</th></tr></thead><tbody>${tblGen||"<tr><td colspan=6>Sin datos</td></tr>"}</tbody></table>
      <h2>Ranking Spartans</h2><table><thead><tr><th>#</th><th>Club</th><th>Oro</th><th>Plata</th><th>Bronce</th><th>Total</th></tr></thead><tbody>${tblSp||"<tr><td colspan=6>Sin datos</td></tr>"}</tbody></table>
      <h2>Registros individuales</h2><table><thead><tr><th>#</th><th>Alumno</th><th>Sede</th><th>Torneo</th><th>Categoría</th><th>Lugar</th></tr></thead><tbody>${tblInd||"<tr><td colspan=6>Sin datos</td></tr>"}</tbody></table>
      <script>window.print()</script></body></html>
    `);
    w.document.close();
  }
}








// navegación
document.querySelectorAll(".nav .nav-link").forEach(a => {
  a.addEventListener("click", (e) => {
    e.preventDefault();
    activateLink(a);
    renderModulo(a.dataset.mod);
  });
});

// ==========================
//   MINI PERFIL EN NAVBAR
// ==========================
async function loadUserMiniInfo(){
  try {
    const r = await fetch(`${API_BASE}/perfil`, {
      headers: { "Authorization": `Bearer ${token}` }
    });
    const j = await r.json();
    if (!j.ok) return;

    const p = j.data;
    const foto = p.foto_url || "https://via.placeholder.com/40";
    const nombre = `${p.Primer_nombre || ""} ${p.Primer_apellido || ""}`.trim();
    const rol = `${p.Tipo_usuario || ""} - ${p.SedeNombre || ""}`;

    document.getElementById("userMiniFoto").src = foto;
    document.getElementById("userMiniNombre").textContent = nombre || "Usuario";
    document.getElementById("userMiniRol").textContent = rol || "";

    // Click directo para abrir el perfil
    document.getElementById("userInfo").addEventListener("click", () => {
      renderPerfil();
    });
  } catch (err) {
    console.error("Error cargando mini info:", err);
  }
}

// Cargar al entrar al dashboard
loadUserMiniInfo();


