const jwt = require('jsonwebtoken');
const pool = require('../config/db');

function requireAuth(req, res, next) {
  const authorization = req.get('authorization') || '';
  const [scheme, token] = authorization.split(' ');

  if (scheme !== 'Bearer' || !token) {
    return res.status(401).json({ error: 'Se requiere un token Bearer válido' });
  }

  if (!process.env.JWT_SECRET) {
    return res.status(500).json({ error: 'JWT_SECRET no está configurado' });
  }

  try {
    req.user = jwt.verify(token, process.env.JWT_SECRET);
    return next();
  } catch (_error) {
    return res.status(401).json({ error: 'Token de sesión inválido o vencido' });
  }
}

function requireRole(...allowedRoles) {
  return async (req, res, next) => {
    if (!req.user?.id) {
      return res.status(401).json({ error: 'Sesión no autenticada' });
    }

    try {
      const placeholders = allowedRoles.map(() => '?').join(', ');
      const [rows] = await pool.query(
        `SELECT 1
         FROM cuentas c
         JOIN roles r ON r.id = c.rol_id
         WHERE c.id = ? AND c.estado = 'activa' AND r.nombre IN (${placeholders})
         LIMIT 1`,
        [req.user.id, ...allowedRoles]
      );

      if (rows.length === 0) {
        return res.status(403).json({ error: 'No tienes permisos para realizar esta acción' });
      }

      return next();
    } catch (error) {
      console.error('Error al verificar rol:', error);
      return res.status(500).json({ error: 'Error interno al validar permisos' });
    }
  };
}

module.exports = { requireAuth, requireRole };