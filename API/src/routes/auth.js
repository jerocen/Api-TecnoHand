const express = require('express');
const bcrypt = require('bcryptjs');
const router = express.Router();
const pool = require('../config/db');

const rolIdToString = (rolId) => {
  if (rolId === 3) return 'GUARD';
  if (rolId === 4) return 'ADMIN';
  return 'RESIDENT';
};

const rolStringToId = (rol) => {
  if (rol === 'GUARD') return 3;
  if (rol === 'ADMIN') return 4;
  return 1;
};

// 1. POST /api/auth/register
router.post('/register', async (req, res) => {
  const {
    nombre,
    telefono = '',
    email,
    password,
    rol = 'RESIDENT',
    direccion = 'Sin dirección',
    referencia = 'S/N',
    colonia = 'Colonia Los Pinos'
  } = req.body;

  if (!nombre || !email || !password) {
    return res.status(400).json({ error: 'Nombre, correo y contraseña son obligatorios' });
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    // 1) Insertar en personas
    const [personaRes] = await conn.query(
      `INSERT INTO personas (nombre, telefono, correo) VALUES (?, ?, ?)`,
      [nombre, telefono, email]
    );
    const personaId = personaRes.insertId;

    // 2) Insertar en cuentas
    const hashedPass = await bcrypt.hash(password, 10);
    const rolId = rolStringToId(rol);
    const [cuentaRes] = await conn.query(
      `INSERT INTO cuentas (persona_id, rol_id, correo_login, password, estado)
       VALUES (?, ?, ?, ?, 'activa')`,
      [personaId, rolId, email, hashedPass]
    );
    const cuentaId = cuentaRes.insertId;

    // 3) Buscar o crear la colonia
    let coloniaId;
    const [colRows] = await conn.query(
      `SELECT id FROM colonias WHERE nombre = ? LIMIT 1`,
      [colonia]
    );
    if (colRows.length > 0) {
      coloniaId = colRows[0].id;
    } else {
      const [colRes] = await conn.query(
        `INSERT INTO colonias (nombre, activa) VALUES (?, 1)`,
        [colonia]
      );
      coloniaId = colRes.insertId;
    }

    // 4) Insertar en viviendas SOLO si NO es guardia
    let viviendaId = null;
    const rolMembresia = rol === 'GUARD' ? 'guardia' : 'propietario';

    if (rolMembresia !== 'guardia') {
      const [vivRes] = await conn.query(
        `INSERT INTO viviendas (colonia_id, direccion, referencia) VALUES (?, ?, ?)`,
        [coloniaId, direccion, referencia]
      );
      viviendaId = vivRes.insertId;
    }

    // 5) Insertar en membresias (vivienda_id será NULL para guardias)
    await conn.query(
      `INSERT INTO membresias (cuenta_id, colonia_id, vivienda_id, rol, estado)
       VALUES (?, ?, ?, ?, 'activa')`,
      [cuentaId, coloniaId, viviendaId, rolMembresia]
    );

    await conn.commit();

    res.status(201).json({
      id: cuentaId,
      persona_id: personaId,
      vivienda_id: viviendaId,
      colonia_id: coloniaId,
      nombre,
      telefono,
      email,
      rol: rolIdToString(rolId),
      direccion: rolMembresia === 'guardia' ? '' : direccion,
      referencia: rolMembresia === 'guardia' ? '' : referencia,
      colonia
    });
  } catch (error) {
    await conn.rollback();
    console.error('Error en registro:', error);
    res.status(500).json({ error: 'No se pudo registrar el usuario (el correo ya podría existir)' });
  } finally {
    conn.release();
  }
});

// 2. POST /api/auth/login
router.post('/login', async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) {
    return res.status(400).json({ error: 'Ingresa correo y contraseña' });
  }

  try {
    const [rows] = await pool.query(
      `SELECT c.id, c.persona_id, c.rol_id, c.correo_login, c.password, c.estado,
              p.nombre, p.telefono,
              m.vivienda_id, m.colonia_id,
              v.direccion, v.referencia,
              col.nombre AS colonia
       FROM cuentas c
       JOIN personas p ON c.persona_id = p.id
       LEFT JOIN membresias m ON m.cuenta_id = c.id AND m.estado = 'activa'
       LEFT JOIN viviendas v ON m.vivienda_id = v.id
       LEFT JOIN colonias col ON m.colonia_id = col.id
       WHERE c.correo_login = ? LIMIT 1`,
      [email]
    );

    if (rows.length === 0) {
      return res.status(401).json({ error: 'Usuario no encontrado' });
    }

    const user = rows[0];
    if (user.estado !== 'activa') {
      return res.status(403).json({ error: 'Cuenta suspendida o cerrada' });
    }

    if (!user.password) {
      return res.status(401).json({ error: 'Esta cuenta no tiene contraseña configurada' });
    }

    const validPass = await bcrypt.compare(password, user.password);
    if (!validPass) {
      return res.status(401).json({ error: 'Contraseña incorrecta' });
    }

    res.json({
      id: user.id,
      persona_id: user.persona_id,
      vivienda_id: user.vivienda_id || null,
      colonia_id: user.colonia_id || null,
      nombre: user.nombre,
      telefono: user.telefono || '',
      email: user.correo_login,
      rol: rolIdToString(user.rol_id),
      direccion: user.direccion || '',
      referencia: user.referencia || '',
      colonia: user.colonia || 'Colonia Los Pinos'
    });
  } catch (error) {
    console.error('Error en login:', error);
    res.status(500).json({ error: 'Error interno al iniciar sesión' });
  }
});

// 3. PUT /api/auth/profile/:id
router.put('/profile/:id', async (req, res) => {
  const cuentaId = req.params.id;
  const { nombre, telefono } = req.body;

  try {
    await pool.query(
      `UPDATE personas p
       JOIN cuentas c ON c.persona_id = p.id
       SET p.nombre = COALESCE(?, p.nombre),
           p.telefono = COALESCE(?, p.telefono)
       WHERE c.id = ?`,
      [nombre || null, telefono || null, cuentaId]
    );
    res.json({ message: 'Perfil actualizado en MySQL', id: Number(cuentaId) });
  } catch (error) {
    console.error('Error al actualizar perfil:', error);
    res.status(500).json({ error: 'No se pudo actualizar el perfil' });
  }
});

// 4. GET /api/auth/usuarios
router.get('/usuarios', async (req, res) => {
  try {
    const [rows] = await pool.query(`
      SELECT
        c.id,
        c.persona_id,
        p.nombre,
        COALESCE(p.telefono, '') AS telefono,
        c.correo_login AS email,
        c.rol_id,
        c.estado
      FROM cuentas c
      JOIN personas p ON c.persona_id = p.id
      ORDER BY c.id DESC
    `);

    const usuarios = rows.map(u => ({
      id: u.id,
      persona_id: u.persona_id,
      nombre: u.nombre,
      telefono: u.telefono,
      email: u.email,
      rol: rolIdToString(u.rol_id),
      estado: u.estado
    }));

    res.json(usuarios);
  } catch (error) {
    console.error('Error al obtener usuarios:', error);
    res.status(500).json({ error: 'Error al obtener usuarios registrados' });
  }
});

// 5. POST /api/auth/reset-password — Cambiar contraseña por correo
router.post('/reset-password', async (req, res) => {
  const email = (req.body.email || '').trim();
  const newPassword = (req.body.newPassword || '').trim();

  if (!email || !newPassword) {
    return res.status(400).json({ error: 'Correo y nueva contraseña son obligatorios' });
  }
  if (/\s/.test(email) || /\s/.test(newPassword)) {
    return res.status(400).json({ error: 'El correo y la contraseña no pueden contener espacios' });
  }

  try {
    const [rows] = await pool.query(
      `SELECT id FROM cuentas WHERE correo_login = ? LIMIT 1`,
      [email]
    );
    if (rows.length === 0) {
      return res.status(404).json({ error: 'No existe ninguna cuenta con ese correo' });
    }

    const hashedPass = await bcrypt.hash(newPassword, 10);
    await pool.query(
      `UPDATE cuentas SET password = ? WHERE id = ?`,
      [hashedPass, rows[0].id]
    );

    return res.json({ message: 'Contraseña actualizada correctamente' });
  } catch (error) {
    console.error('Error al cambiar contraseña:', error);
    return res.status(500).json({ error: 'No se pudo actualizar la contraseña' });
  }
});

module.exports = router;