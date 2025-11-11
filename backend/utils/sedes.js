// backend/utils/sedes.js
import { pool } from "../db.js";

/**
 * Devuelve la lista de IDs de sedes que el usuario puede ver según su rol y sede asignada
 * @param {Object} user - Objeto con rol y sede asignada (desde el token o consulta previa)
 */
export async function getSedesPermitidas(user) {
  if (!user) return [];

  const rol = user.rol || "";
  const sedeId = Number(user.sedeId);

  // ADMIN y SECRETARIA: acceso total
  if (rol === "Administrador" || rol === "Secretaria") {
    const [rows] = await pool.query("SELECT idSedes FROM Sedes");
    return rows.map(r => r.idSedes);
  }

  // SENSEI GYM CENTRAL → solo su sede
  if (rol === "Sensei Gym Central") {
    return [1];
  }

  // SENSEI JOYABAJ → solo su sede
  if (rol === "Sensei Joyabaj") {
    return [2];
  }

  // SENSEI ANTIGUA GUATEMALA → sede principal (3) + subsedes
  if (rol === "Sensei Antigua Guatemala") {
    const [rows] = await pool.query(`
      SELECT idSedes FROM Sedes WHERE idSedes = 3 OR sede_principal_id = 3
    `);
    return rows.map(r => r.idSedes);
  }

  // Cualquier otro rol → su sede específica
  return [sedeId];
}
