const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const { requireAuth, requireRole } = require('../middleware/auth');

router.get('/', requireAuth, requireRole('administrador', 'guardia'), async (req, res) => {
  try {
    const [rows] = await pool.query(`
      SELECT v.*, c.nombre AS colonia
      FROM viviendas v
      JOIN colonias c ON c.id = v.colonia_id
    `);
    return res.json(rows);
  } catch (error) {
    console.error('Error al consultar viviendas:', error);
    return res.status(500).json({ error: 'No se pudieron consultar las viviendas' });
  }
});

router.post('/', requireAuth, requireRole('administrador'), async (req, res) => {
  const coloniaId = Number(req.body.colonia_id);
  const direccion = typeof req.body.direccion === 'string' ? req.body.direccion.trim() : '';
  const referencia = typeof req.body.referencia === 'string'
    ? req.body.referencia.trim() || null
    : null;

  if (!Number.isInteger(coloniaId) || coloniaId < 1 || !direccion) {
    return res.status(400).json({ error: 'colonia_id válido y direccion son obligatorios' });
  }

  try {
    const [result] = await pool.query(
      'INSERT INTO viviendas (colonia_id, direccion, referencia) VALUES (?, ?, ?)',
      [coloniaId, direccion, referencia]
    );

    return res.status(201).json({
      message: 'Vivienda creada',
      id: result.insertId
    });
  } catch (error) {
    if (error.code === 'ER_NO_REFERENCED_ROW_2') {
      return res.status(400).json({ error: 'La colonia especificada no existe' });
    }
    console.error('Error al crear vivienda:', error);
    return res.status(500).json({ error: 'No se pudo crear la vivienda' });
  }
});

module.exports = router;