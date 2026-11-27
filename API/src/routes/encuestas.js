const express = require('express');
const router = express.Router();
const pool = require('../config/db');

// GET /api/encuestas — Devuelve encuestas con votos y total real de viviendas de su colonia
router.get('/', async (req, res) => {
  try {
    const [rows] = await pool.query(`
      SELECT
        e.id,
        e.titulo,
        e.descripcion,
        e.fecha_inicio,
        e.fecha_fin,
        e.estado,
        e.presupuesto,
        (SELECT COUNT(*) FROM votos_vivienda vv WHERE vv.encuesta_id = e.id) AS votos,
        GREATEST(1, (SELECT COUNT(DISTINCT m.cuenta_id) FROM membresias m WHERE m.colonia_id = e.colonia_id AND m.estado = 'activa' AND m.rol = 'propietario')) AS total_viviendas
      FROM encuestas e
      ORDER BY e.id DESC
    `);
    res.json(rows);
  } catch (error) {
    console.error('Error al obtener encuestas:', error);
    res.status(500).json({ error: 'Error al obtener encuestas' });
  }
});

// POST /api/encuestas/:id/votar — Guarda el voto en votos_vivienda usando la vivienda real del usuario
router.post('/:id/votar', async (req, res) => {
  const encuestaId = Number(req.params.id);
  const emitidoPor = Number(req.body.emitido_por) || 1;
  let viviendaId = Number(req.body.vivienda_id) || 0;

  try {
    // 1. Buscar la vivienda real del usuario en membresias
    if (!viviendaId) {
      const [memRows] = await pool.query(
        `SELECT vivienda_id FROM membresias WHERE cuenta_id = ? AND estado = 'activa' LIMIT 1`,
        [emitidoPor]
      );
      if (memRows.length > 0) {
        viviendaId = memRows[0].vivienda_id;
      } else {
        const [vivRows] = await pool.query(`SELECT id FROM viviendas ORDER BY id ASC LIMIT 1`);
        viviendaId = vivRows.length > 0 ? vivRows[0].id : 1;
      }
    }

    // 2. Evitar voto duplicado de la misma cuenta en la misma encuesta
    const [yaVoto] = await pool.query(
      `SELECT id FROM votos_vivienda WHERE encuesta_id = ? AND emitido_por = ? LIMIT 1`,
      [encuestaId, emitidoPor]
    );
    if (yaVoto.length > 0) {
      return res.status(409).json({ error: 'Esta cuenta ya emitió su voto en esta encuesta' });
    }

    // 3. Obtener (o crear) una opción válida para cumplir la llave foránea opcion_id
    let [opRows] = await pool.query(
      `SELECT id FROM opciones_voto WHERE encuesta_id = ? ORDER BY id ASC LIMIT 1`, // <--- Línea 59
      [encuestaId]
    );
    let opcionId;
    if (opRows.length > 0) {
      opcionId = opRows[0].id;
    } else {
      const [newOp] = await pool.query(
        `INSERT INTO opciones_voto (encuesta_id, texto) VALUES (?, 'A favor')`, // <--- Línea 65 aprox.
        [encuestaId]
      );
      opcionId = newOp.insertId;
    }

    // 4. Insertar el voto real en votos_vivienda
    await pool.query(
      `INSERT INTO votos_vivienda (encuesta_id, vivienda_id, opcion_id, emitido_por, fecha_voto)
       VALUES (?, ?, ?, ?, NOW())`,
      [encuestaId, viviendaId, opcionId, emitidoPor]
    );

    res.status(201).json({ message: 'Voto registrado correctamente', vivienda_id: viviendaId });
  } catch (error) {
    console.error('Error al registrar voto:', error);
    res.status(500).json({ error: 'No se pudo registrar el voto en MySQL' });
  }
});

// 2. Crear nueva encuesta (Solo Admin)
router.post('/', async (req, res) => {
  const { titulo, descripcion, duracion_horas = 24, colonia_id = 1, creada_por = 7, presupuesto = 'Por definir' } = req.body;
  if (!titulo) return res.status(400).json({ error: 'El título es obligatorio' });

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [result] = await conn.query(
      `INSERT INTO encuestas (colonia_id, creada_por, titulo, descripcion, fecha_inicio, fecha_fin, estado, creado_en, presupuesto)
       VALUES (?, ?, ?, ?, NOW(), DATE_ADD(NOW(), INTERVAL ? HOUR), 'activa', NOW(), ?)`,
      [colonia_id, creada_por, titulo, descripcion || '', duracion_horas, presupuesto]
    );

    const encuestaId = result.insertId;

    // Crea la opción de voto por defecto para poder registrar votos en votos_vivienda
    await conn.query(
      `INSERT INTO opciones_voto (encuesta_id, descripcion) VALUES (?, 'A favor')`,
      [encuestaId]
    );

    await conn.commit();
    res.status(201).json({ id: encuestaId, message: 'Encuesta creada' });
  } catch (error) {
    await conn.rollback();
    console.error('Error al crear encuesta:', error);
    res.status(500).json({ error: 'No se pudo crear la encuesta' });
  } finally {
    conn.release();
  }
});

// DELETE /api/encuestas/:id — Eliminar encuesta de MySQL
router.delete('/:id', async (req, res) => {
  const encuestaId = Number(req.params.id);
  if (!Number.isInteger(encuestaId) || encuestaId < 1) {
    return res.status(400).json({ error: 'ID de encuesta inválido' });
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    await conn.query(`DELETE FROM votos_vivienda WHERE encuesta_id = ?`, [encuestaId]);
    await conn.query(`DELETE FROM opciones_voto WHERE encuesta_id = ?`, [encuestaId]);
    const [result] = await conn.query(`DELETE FROM encuestas WHERE id = ?`, [encuestaId]);

    await conn.commit();

    if (result.affectedRows === 0) {
      return res.status(404).json({ error: 'Encuesta no encontrada' });
    }

    return res.json({ message: 'Encuesta eliminada correctamente', id: encuestaId });
  } catch (error) {
    await conn.rollback();
    console.error('Error al eliminar encuesta:', error);
    return res.status(500).json({ error: 'No se pudo eliminar la encuesta' });
  } finally {
    conn.release();
  }
});

module.exports = router;