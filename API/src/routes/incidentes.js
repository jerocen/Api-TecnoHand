const express = require('express');
const router = express.Router();
const pool = require('../config/db'); // <-- usa la misma ruta de pool que en encuestas.js

// 1. GET /api/incidentes/alertas (DEBE ir antes de rutas con /:id)
router.get('/alertas', async (req, res) => {
  try {
    const [rows] = await pool.query(`
      SELECT
        i.id,
        CASE
          WHEN i.prioridad = 'urgente' THEN '🚨 ALERTA DE PÁNICO / URGENTE'
          ELSE CONCAT('Alerta de ', UPPER(i.categoria))
        END AS titulo,
        i.descripcion AS mensaje,
        i.prioridad,
        CASE i.estado
          WHEN 'abierto' THEN 'Iniciado'
          WHEN 'en_proceso' THEN 'En Proceso'
          WHEN 'resuelto' THEN 'Terminado'
          ELSE 'Iniciado'
        END AS estado_ui,
        i.estado AS db_estado,
        i.categoria AS tipo_alerta,
        CASE
          WHEN i.estado = 'resuelto' THEN 'verde'
          WHEN i.prioridad IN ('urgente', 'alta') THEN 'rojo'
          ELSE 'amarillo'
        END AS color_nivel,
        COALESCE(p.nombre, 'Residente') AS reportado_por,
        DATE_FORMAT(i.creado_en, '%Y-%m-%d %H:%i') AS fecha
      FROM incidentes i
      LEFT JOIN cuentas c ON i.reportado_por = c.id
      LEFT JOIN personas p ON c.persona_id = p.id
      WHERE i.prioridad IN ('urgente', 'alta')
      ORDER BY i.creado_en DESC
      LIMIT 30
    `);
    res.json(rows);
  } catch (error) {
    console.error('Error al obtener alertas:', error);
    res.status(500).json({ error: 'Error al obtener alertas' });
  }
});

// 2. POST /api/incidentes/alertas/panico
router.post('/alertas/panico', async (req, res) => {
  const descripcion = req.body.descripcion || '¡BOTÓN DE PÁNICO ACTIVADO EN APP!';
  const colonia_id = req.body.colonia_id || 1;
  const vivienda_id = req.body.vivienda_id || null;
  const reportado_por = req.body.reportado_por || req.body.reportadoPor || req.body.reportadoPorId || 1;

  try {
    const [result] = await pool.query(
      `INSERT INTO incidentes (colonia_id, vivienda_id, reportado_por, categoria, descripcion, prioridad, estado, creado_en)
       VALUES (?, ?, ?, 'seguridad', ?, 'urgente', 'abierto', NOW())`,
      [colonia_id, vivienda_id, reportado_por, descripcion]
    );
    res.status(201).json({ message: 'Alerta de pánico registrada', id: result.insertId });
  } catch (error) {
    console.error('Error al activar pánico:', error);
    res.status(500).json({ error: 'No se pudo registrar la alerta de pánico' });
  }
});

// 3. GET /api/incidentes (Reportes)
router.get('/', async (req, res) => {
  const { estado, colonia_id = 1 } = req.query;
  try {
    let sql = `
      SELECT
        i.id,
        col.nombre AS colonia_nombre,
        v.direccion AS vivienda_direccion,
        COALESCE(p.nombre, 'Residente') AS reportado_por_nombre,
        i.categoria,
        i.descripcion,
        i.evidencia_base64,
        i.prioridad,
        i.estado AS db_estado,
        CASE i.estado
          WHEN 'abierto' THEN 'Iniciado'
          WHEN 'en_proceso' THEN 'En Proceso'
          WHEN 'resuelto' THEN 'Terminado'
          ELSE 'Iniciado'
        END AS estado_ui,
        DATE_FORMAT(i.creado_en, '%Y-%m-%d %H:%i') AS creado_en,
        DATE_FORMAT(i.resuelto_en, '%Y-%m-%d %H:%i') AS resuelto_en
      FROM incidentes i
      LEFT JOIN colonias col ON i.colonia_id = col.id
      LEFT JOIN viviendas v ON i.vivienda_id = v.id
      LEFT JOIN cuentas c ON i.reportado_por = c.id
      LEFT JOIN personas p ON c.persona_id = p.id
      WHERE i.colonia_id = ? AND i.prioridad != 'urgente'
    `;
    const params = [colonia_id];

    //if (estado) {
//      sql += ` AND i.estado = ?`;
      //params.push(estado);
    //}
     if (estado) {
  const mapaFiltro = {
    'Iniciado': 'abierto',
    'Initiated': 'abierto',
    'En Proceso': 'en_proceso',
    'In Progress': 'en_proceso',
    'Terminado': 'resuelto',
    'Completed': 'resuelto',
    'abierto': 'abierto',
    'en_proceso': 'en_proceso',
    'resuelto': 'resuelto'
  };
  const dbEstado = mapaFiltro[estado];
  if (dbEstado) {
    sql += ` AND i.estado = ?`;
    params.push(dbEstado);
  }
}
    sql += ` ORDER BY i.creado_en DESC`;

    const [rows] = await pool.query(sql, params);
    res.json(rows);
  } catch (error) {
    console.error('Error al obtener incidentes:', error);
    res.status(500).json({ error: 'Error al obtener incidentes' });
  }
});

// 4. POST /api/incidentes
router.post('/', async (req, res) => {
  const {
    colonia_id = 1,
    vivienda_id = null,
    categoria = 'seguridad',
    descripcion,
    prioridad = 'media'
  } = req.body;

  const reportado_por = req.body.reportado_por || req.body.reportadoPor || req.body.reportadoPorId || 1;
  const evidencia_base64 = req.body.evidencia_base64 || req.body.evidenciaBase64 || null;

  console.log('Campos recibidos en req.body:', Object.keys(req.body));
  console.log('Longitud de imagen recibida:', evidencia_base64 ? evidencia_base64.length : 'NULL');

  if (!descripcion) return res.status(400).json({ error: 'La descripción es obligatoria' });

  try {
    const [result] = await pool.query(
      `INSERT INTO incidentes (colonia_id, vivienda_id, reportado_por, categoria, descripcion, prioridad, evidencia_base64, estado, creado_en)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'abierto', NOW())`,
      [colonia_id, vivienda_id, reportado_por, categoria, descripcion, prioridad, evidencia_base64]
    );
    res.status(201).json({ message: 'Incidente creado', id: result.insertId });
  } catch (error) {
    console.error('Error al crear incidente:', error);
    res.status(500).json({ error: 'No se pudo crear el incidente' });
  }
});

// 5. PUT /api/incidentes/:id/estado
router.put('/:id/estado', async (req, res) => {
  const { estado } = req.body;
  const mapaEstado = {
    'Iniciado': 'abierto',
    'En Proceso': 'en_proceso',
    'Terminado': 'resuelto',
    'abierto': 'abierto',
    'en_proceso': 'en_proceso',
    'resuelto': 'resuelto'
  };
  const dbEstado = mapaEstado[estado] || 'abierto';

  try {
    const resueltoSql = dbEstado === 'resuelto' ? ', resuelto_en = NOW()' : ', resuelto_en = NULL';
    await pool.query(
      `UPDATE incidentes SET estado = ? ${resueltoSql} WHERE id = ?`,
      [dbEstado, req.params.id]
    );
    res.json({ message: 'Estado actualizado', id: Number(req.params.id) });
  } catch (error) {
    console.error('Error al actualizar estado:', error);
    res.status(500).json({ error: 'No se pudo actualizar el estado' });
  }
});

module.exports = router;