const crypto = require('crypto');
const express = require('express');
const pool = require('../config/db');

const router = express.Router();
const QR_PREFIX = 'THQR1.';

function hashQrCode(code) {
  return crypto.createHash('sha256').update(code.trim(), 'utf8').digest('hex');
}

// 1. POST /api/qr/crear — El residente crea un QR y se guarda en invitaciones + credenciales_qr
router.post('/crear', async (req, res) => {
  const cuentaId = Number(req.body.cuenta_id) || 1;
  const nombreVisitante = (req.body.nombre_visitante || '').trim();
  const telefonoVisitante = (req.body.telefono_visitante || '').trim() || null;
  const usosMaximos = Math.max(1, Math.min(100, Number(req.body.usos_maximos) || 1));
  const duracionHoras = Math.max(1, Math.min(168, Number(req.body.duracion_horas) || 24));

  if (!nombreVisitante) {
    return res.status(400).json({ error: 'El nombre del visitante es obligatorio' });
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    // Buscar la vivienda del residente (o la primera disponible si es cuenta vieja sin membresía)
    let [vivRows] = await conn.query(
      `SELECT vivienda_id FROM membresias WHERE cuenta_id = ? AND estado = 'activa' LIMIT 1`,
      [cuentaId]
    );
    if (vivRows.length === 0) {
      [vivRows] = await conn.query(`SELECT id AS vivienda_id FROM viviendas ORDER BY id ASC LIMIT 1`);
    }
    if (vivRows.length === 0) {
      await conn.rollback();
      return res.status(400).json({ error: 'No existe ninguna vivienda registrada en la BD' });
    }
    const viviendaId = vivRows[0].vivienda_id;

    // Generar código único y su hash SHA-256
    const qrCode = `${QR_PREFIX}${crypto.randomBytes(16).toString('base64url')}`;
    const tokenHash = hashQrCode(qrCode);

    // Insertar en invitaciones
    const [invRes] = await conn.query(
      `INSERT INTO invitaciones
        (residente_id, vivienda_id, creada_por, nombre_visitante, telefono_visitante,
         vigente_desde, vigente_hasta, token_qr, usos_maximos, estado)
       VALUES (?, ?, ?, ?, ?, NOW(), DATE_ADD(NOW(), INTERVAL ? HOUR), ?, ?, 'activa')`,
      [cuentaId, viviendaId, cuentaId, nombreVisitante, telefonoVisitante, duracionHoras, qrCode, usosMaximos]
    );

    // Insertar en credenciales_qr
    const [credRes] = await conn.query(
      `INSERT INTO credenciales_qr
        (tipo, token_hash, invitacion_id, usos_maximos, usos_realizados,
         vigente_desde, vigente_hasta, estado)
       VALUES ('invitado', ?, ?, ?, 0, NOW(), DATE_ADD(NOW(), INTERVAL ? HOUR), 'activa')`,
      [tokenHash, invRes.insertId, usosMaximos, duracionHoras]
    );

    await conn.commit();
    return res.status(201).json({
      credencial_id: credRes.insertId,
      invitacion_id: invRes.insertId,
      codigo_qr: qrCode,
      usos_maximos: usosMaximos,
      mensaje: 'QR registrado en MySQL'
    });
  } catch (error) {
    await conn.rollback();
    console.error('Error al crear QR:', error);
    return res.status(500).json({ error: 'No se pudo crear el QR en la base de datos' });
  } finally {
    conn.release();
  }
});

// 2. POST /api/qr/validar — El guardia escanea, valida usos/vigencia y guarda en accesos
router.post('/validar', async (req, res) => {
  const token = (req.body.token || req.body.codigo_qr || '').trim();
  const tipo = req.body.tipo === 'salida' ? 'salida' : 'entrada';
  const guardiaCuentaId = Number(req.body.guardia_cuenta_id || req.body.guardiaCuentaId) || 5;

  if (!token) {
    return res.status(400).json({ valido: false, resultado: 'rechazado', mensaje: 'Código QR vacío' });
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [rows] = await conn.query(
      `SELECT c.id, c.tipo, c.estado, c.usos_maximos, c.usos_realizados,
              c.vigente_desde, c.vigente_hasta,
              i.estado AS invitacion_estado, i.nombre_visitante,
              v.colonia_id, v.direccion,
              col.nombre AS colonia_nombre,
              p_res.nombre AS residente_nombre,
              NOW() >= c.vigente_desde AND NOW() <= c.vigente_hasta AS en_horario
       FROM credenciales_qr c
       JOIN invitaciones i ON i.id = c.invitacion_id
       JOIN viviendas v ON v.id = i.vivienda_id
       JOIN colonias col ON col.id = v.colonia_id
       LEFT JOIN cuentas c_res ON c_res.id = i.residente_id
       LEFT JOIN personas p_res ON p_res.id = c_res.persona_id
       WHERE c.token_hash = ?
       FOR UPDATE`,
      [hashQrCode(token)]
    );

    if (rows.length === 0) {
      await conn.rollback();
      return res.status(404).json({
        valido: false,
        resultado: 'rechazado',
        mensaje: 'Código QR No Registrado',
        motivo: 'El código escaneado no existe en la base de datos.'
      });
    }

    const cred = rows[0];
    let motivoRechazo = null;

    if (cred.usos_realizados >= cred.usos_maximos) {
      motivoRechazo = `Sin usos disponibles (${cred.usos_realizados}/${cred.usos_maximos}).`;
    } else if (cred.estado !== 'activa' || cred.invitacion_estado !== 'activa') {
      motivoRechazo = 'El pase QR fue revocado o desactivado.';
    } else if (!cred.en_horario) {
      motivoRechazo = 'El pase QR está vencido.';
    }

    if (motivoRechazo) {
      // Guardar intento rechazado en accesos
      await conn.query(
        `INSERT INTO accesos (credencial_id, colonia_id, guardia_cuenta_id, tipo, resultado, motivo, fecha_hora)
         VALUES (?, ?, ?, ?, 'rechazado', ?, NOW())`,
        [cred.id, cred.colonia_id, guardiaCuentaId, tipo, motivoRechazo]
      );
      await conn.commit();

      return res.json({
        valido: false,
        resultado: 'rechazado',
        mensaje: 'Acceso RECHAZADO',
        motivo: motivoRechazo,
        detalles: {
          nombre: cred.nombre_visitante,
          tipo: cred.tipo,
          direccion: cred.direccion,
          residente: cred.residente_nombre || 'Residente',
          colonia: cred.colonia_nombre,
          usos_maximos: cred.usos_maximos,
          usos_realizados: cred.usos_realizados,
          usos_restantes: Math.max(0, cred.usos_maximos - cred.usos_realizados)
        }
      });
    }

    // Consumir 1 uso
    const nuevosUsos = cred.usos_realizados + 1;
    const nuevoEstado = nuevosUsos >= cred.usos_maximos ? 'vencida' : 'activa';

    await conn.query(
      `UPDATE credenciales_qr SET usos_realizados = ?, estado = ? WHERE id = ?`,
      [nuevosUsos, nuevoEstado, cred.id]
    );

    // Registrar acceso permitido en accesos
    await conn.query(
      `INSERT INTO accesos (credencial_id, colonia_id, guardia_cuenta_id, tipo, resultado, motivo, fecha_hora)
       VALUES (?, ?, ?, ?, 'permitido', 'QR temporal validado', NOW())`,
      [cred.id, cred.colonia_id, guardiaCuentaId, tipo]
    );

    await conn.commit();

    return res.json({
      valido: true,
      resultado: 'permitido',
      mensaje: `¡Acceso PERMITIDO! Bienvenid@ ${cred.nombre_visitante}`,
      motivo: 'Validado correctamente en MySQL',
      detalles: {
        nombre: cred.nombre_visitante,
        tipo: cred.tipo,
        direccion: cred.direccion,
        residente: cred.residente_nombre || 'Residente',
        colonia: cred.colonia_nombre,
        usos_maximos: cred.usos_maximos,
        usos_realizados: nuevosUsos,
        usos_restantes: Math.max(0, cred.usos_maximos - nuevosUsos)
      }
    });
  } catch (error) {
    await conn.rollback();
    console.error('Error al validar QR:', error);
    return res.status(500).json({ valido: false, resultado: 'error', mensaje: 'Error interno al validar QR' });
  } finally {
    conn.release();
  }
});

// 3. GET /api/qr/accesos — Historial de accesos validados para el guardia
router.get('/accesos', async (req, res) => {
  try {
    const [accesses] = await pool.query(`
      SELECT a.id, a.tipo, a.resultado, a.motivo,
             DATE_FORMAT(a.fecha_hora, '%Y-%m-%d %H:%i:%s') AS fecha_hora,
             co.nombre AS colonia,
             COALESCE(guardia.nombre, 'Guardia') AS guardia,
             COALESCE(invitacion.nombre_visitante, titular.nombre, 'Visitante') AS persona_nombre,
             COALESCE(vivienda.direccion, 'N/A') AS vivienda_direccion
      FROM accesos a
      JOIN colonias co ON co.id = a.colonia_id
      LEFT JOIN cuentas c_guardia ON c_guardia.id = a.guardia_cuenta_id
      LEFT JOIN personas guardia ON guardia.id = c_guardia.persona_id
      JOIN credenciales_qr credencial ON credencial.id = a.credencial_id
      LEFT JOIN invitaciones invitacion ON invitacion.id = credencial.invitacion_id
      LEFT JOIN viviendas vivienda ON vivienda.id = invitacion.vivienda_id
      LEFT JOIN cuentas cuenta_titular ON cuenta_titular.id = credencial.cuenta_id
      LEFT JOIN personas titular ON titular.id = cuenta_titular.persona_id
      ORDER BY a.fecha_hora DESC, a.id DESC
      LIMIT 100
    `);
    return res.json(accesses);
  } catch (error) {
    console.error('Error al consultar accesos:', error);
    return res.status(500).json({ error: 'No se pudo consultar el historial de accesos' });
  }
});

module.exports = router;