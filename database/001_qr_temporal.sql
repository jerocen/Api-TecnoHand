-- Ejecuta este archivo UNA vez, después de importar TecnoHand_BD.sql.
-- Los QR creados por la API solo guardan su hash; token_qr queda como campo
-- heredado y puede ser NULL para no almacenar el secreto del QR en texto plano.

USE TecnoHand_BD;

ALTER TABLE invitaciones
  MODIFY token_qr VARCHAR(255) NULL;

-- El consumo ahora se realiza de manera atómica por la transacción de la API.
-- Estos triggers anteriores incrementarían el contador una segunda vez.
DROP TRIGGER IF EXISTS validar_acceso_antes_insertar;
DROP TRIGGER IF EXISTS contar_uso_qr_despues_de_acceso;
