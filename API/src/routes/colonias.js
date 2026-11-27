const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const { requireAuth, requireRole } = require('../middleware/auth');

router.get('/', requireAuth, async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT * FROM colonias');
    return res.json(rows);
  } catch (error) {
    console.error('Error al consultar colonias:', error);
    return res.status(500).json({ error: 'No se pudieron consultar las colonias' });
  }
});

router.post('/', requireAuth, requireRole('administrador'), async (req, res) => {
  const nombre = typeof req.body.nombre === 'string' ? req.body.nombre.trim() : '';
  const activa = req.body.activa === undefined ? true : Boolean(req.body.activa);

  if (!nombre || nombre.length > 150) {
    return res.status(400).json({ error: 'El nombre es obligatorio y debe ser válido' });
  }

  try {
    const [result] = await pool.query(
      'INSERT INTO colonias (nombre, activa) VALUES (?, ?)',
      [nombre, activa]
    );

    return res.status(201).json({
      message: 'Colonia creada',
      id: result.insertId
    });
  } catch (error) {
    console.error('Error al crear colonia:', error);
    return res.status(500).json({ error: 'No se pudo crear la colonia' });
  }
});

module.exports = router;