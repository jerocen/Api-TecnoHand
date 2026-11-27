mysqltecnohand_bdtecnohand_bdCREATE DATABASE IF NOT EXISTS TecnoHand_BD CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
USE TecnoHand_BD;
CREATE TABLE colonias (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 nombre VARCHAR(150) NOT NULL,
 activa BOOLEAN NOT NULL DEFAULT TRUE
) ENGINE = InnoDB;
CREATE TABLE viviendas (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 colonia_id BIGINT UNSIGNED NOT NULL,
 direccion VARCHAR(255) NOT NULL,
 referencia VARCHAR(255), CONSTRAINT uq_vivienda_direccion UNIQUE (colonia_id, direccion), CONSTRAINT uq_vivienda_id_colonia UNIQUE (id, colonia_id), CONSTRAINT fk_vivienda_colonia FOREIGN KEY (colonia_id) REFERENCES colonias(id)
) ENGINE = InnoDB;
CREATE TABLE personas (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 nombre VARCHAR(150) NOT NULL,
 telefono VARCHAR(40),
 correo VARCHAR(254)
) ENGINE = InnoDB;
CREATE TABLE roles (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 nombre VARCHAR(50) NOT NULL UNIQUE,
 descripcion VARCHAR(255), CONSTRAINT uq_rol_nombre UNIQUE (nombre)
) ENGINE = InnoDB;
CREATE TABLE permisos (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 nombre VARCHAR(100) NOT NULL UNIQUE,
 descripcion VARCHAR(255), CONSTRAINT uq_permiso_nombre UNIQUE (nombre)
) ENGINE = InnoDB;
CREATE TABLE rol_permiso (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 rol_id BIGINT UNSIGNED NOT NULL,
 permiso_id BIGINT UNSIGNED NOT NULL, CONSTRAINT uq_rol_permiso UNIQUE (rol_id, permiso_id), CONSTRAINT fk_rol_permiso_rol FOREIGN KEY (rol_id) REFERENCES roles(id), CONSTRAINT fk_rol_permiso_permiso FOREIGN KEY (permiso_id) REFERENCES permisos(id)
) ENGINE = InnoDB;
CREATE TABLE cuentas (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 persona_id BIGINT UNSIGNED NOT NULL,
 rol_id BIGINT UNSIGNED NOT NULL,
 correo_login VARCHAR(254) NOT NULL,
 estado ENUM('activa', 'suspendida', 'cerrada') NOT NULL DEFAULT 'activa', CONSTRAINT uq_cuenta_persona UNIQUE (persona_id), CONSTRAINT uq_cuenta_correo UNIQUE (correo_login), CONSTRAINT fk_cuenta_persona FOREIGN KEY (persona_id) REFERENCES personas(id), CONSTRAINT fk_cuenta_rol FOREIGN KEY (rol_id) REFERENCES roles(id)
) ENGINE = InnoDB;
CREATE TABLE membresias (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 cuenta_id BIGINT UNSIGNED NOT NULL,
 colonia_id BIGINT UNSIGNED NOT NULL,
 vivienda_id BIGINT UNSIGNED,
 rol ENUM('propietario', 'guardia') NOT NULL,
 estado ENUM('activa', 'inactiva') NOT NULL DEFAULT 'activa', CONSTRAINT chk_membresia_vivienda CHECK (
 (rol = 'propietario' AND vivienda_id IS NOT NULL) OR (rol = 'guardia' AND vivienda_id IS NULL)
), CONSTRAINT uq_membresia UNIQUE (cuenta_id, colonia_id, vivienda_id, rol), CONSTRAINT fk_membresia_cuenta FOREIGN KEY (cuenta_id) REFERENCES cuentas(id), CONSTRAINT fk_membresia_colonia FOREIGN KEY (colonia_id) REFERENCES colonias(id), CONSTRAINT fk_membresia_vivienda_colonia FOREIGN KEY (vivienda_id, colonia_id) REFERENCES viviendas(id, colonia_id)
) ENGINE = InnoDB;
CREATE TABLE invitaciones (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 residente_id BIGINT UNSIGNED NOT NULL,
 vivienda_id BIGINT UNSIGNED NOT NULL,
 creada_por BIGINT UNSIGNED NOT NULL,
 nombre_visitante VARCHAR(150) NOT NULL,
 telefono_visitante VARCHAR(40),
 vigente_desde DATETIME NOT NULL,
 vigente_hasta DATETIME NOT NULL,
 token_qr VARCHAR(255) NOT NULL UNIQUE,
 usos_maximos INT UNSIGNED NOT NULL,
 estado ENUM('activa', 'revocada', 'vencida') NOT NULL DEFAULT 'activa',
 creado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, CONSTRAINT chk_invitacion_usos CHECK (usos_maximos > 0), CONSTRAINT chk_invitacion_fechas CHECK (vigente_hasta > vigente_desde), CONSTRAINT fk_invitacion_residente FOREIGN KEY (residente_id) REFERENCES cuentas(id), CONSTRAINT fk_invitacion_vivienda FOREIGN KEY (vivienda_id) REFERENCES viviendas(id), CONSTRAINT fk_invitacion_creador FOREIGN KEY (creada_por) REFERENCES cuentas(id), INDEX ix_invitaciones_vivienda_estado (vivienda_id, estado), INDEX ix_invitaciones_residente (residente_id, estado)
) ENGINE = InnoDB;
CREATE TABLE credenciales_qr (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 tipo ENUM('registrado', 'invitado') NOT NULL,
 token_hash CHAR(64) CHARACTER SET ASCII COLLATE ascii_bin NOT NULL,
 cuenta_id BIGINT UNSIGNED,
 invitacion_id BIGINT UNSIGNED,
 usos_maximos INT UNSIGNED,
 usos_realizados INT UNSIGNED NOT NULL DEFAULT 0,
 vigente_desde DATETIME NOT NULL,
 vigente_hasta DATETIME,
 estado ENUM('activa', 'revocada', 'vencida') NOT NULL DEFAULT 'activa',
 creada_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

 cuenta_registrada_activa BIGINT UNSIGNED GENERATED ALWAYS AS (
 CASE WHEN tipo = 'registrado' AND estado = 'activa'
 THEN cuenta_id ELSE NULL END
) STORED, CONSTRAINT uq_credencial_token UNIQUE (token_hash), CONSTRAINT uq_credencial_invitacion UNIQUE (invitacion_id), CONSTRAINT uq_credencial_registrada_activa UNIQUE (cuenta_registrada_activa), CONSTRAINT chk_credencial_tipo CHECK (
 (tipo = 'registrado' AND cuenta_id IS NOT NULL AND invitacion_id IS NULL AND usos_maximos IS NULL) OR
 (tipo = 'invitado' AND cuenta_id IS NULL AND invitacion_id IS NOT NULL AND usos_maximos IS NOT NULL AND usos_maximos > 0)
), CONSTRAINT chk_credencial_usos CHECK (usos_realizados <= usos_maximos OR usos_maximos IS NULL), CONSTRAINT chk_credencial_fechas CHECK (
 vigente_hasta IS NULL OR vigente_hasta > vigente_desde
), CONSTRAINT fk_credencial_cuenta FOREIGN KEY (cuenta_id) REFERENCES cuentas(id), CONSTRAINT fk_credencial_invitacion FOREIGN KEY (invitacion_id) REFERENCES invitaciones(id)
) ENGINE = InnoDB;
CREATE TABLE accesos (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 credencial_id BIGINT UNSIGNED NOT NULL,
 colonia_id BIGINT UNSIGNED NOT NULL,
 guardia_cuenta_id BIGINT UNSIGNED NOT NULL,
 tipo ENUM('entrada', 'salida') NOT NULL,
 resultado ENUM('permitido', 'rechazado') NOT NULL,
 motivo VARCHAR(500),
 fecha_hora DATETIME NOT NULL, CONSTRAINT fk_acceso_credencial FOREIGN KEY (credencial_id) REFERENCES credenciales_qr(id), CONSTRAINT fk_acceso_colonia FOREIGN KEY (colonia_id) REFERENCES colonias(id), CONSTRAINT fk_acceso_guardia FOREIGN KEY (guardia_cuenta_id) REFERENCES cuentas(id), INDEX ix_accesos_fecha (fecha_hora)
) ENGINE = InnoDB;
CREATE TABLE incidentes (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 colonia_id BIGINT UNSIGNED NOT NULL,
 vivienda_id BIGINT UNSIGNED,
 reportado_por BIGINT UNSIGNED NOT NULL,
 categoria ENUM('seguridad', 'bienestar', 'infraestructura') NOT NULL,
 descripcion TEXT NOT NULL,
 prioridad ENUM('baja', 'media', 'alta', 'urgente') NOT NULL,
 estado ENUM('abierto', 'en_proceso', 'resuelto') NOT NULL DEFAULT 'abierto',
 creado_en DATETIME NOT NULL,
 resuelto_en DATETIME, CONSTRAINT chk_incidente_fechas CHECK (
 resuelto_en IS NULL OR resuelto_en >= creado_en
), CONSTRAINT fk_incidente_colonia FOREIGN KEY (colonia_id) REFERENCES colonias(id), CONSTRAINT fk_incidente_vivienda_colonia FOREIGN KEY (vivienda_id, colonia_id) REFERENCES viviendas(id, colonia_id), CONSTRAINT fk_incidente_reportador FOREIGN KEY (reportado_por) REFERENCES cuentas(id), INDEX ix_incidentes_estado (colonia_id, estado, prioridad)
) ENGINE = InnoDB;

DELIMITER $$
CREATE TRIGGER validar_acceso_antes_insertar BEFORE
INSERT ON accesos FOR EACH ROW BEGIN
 IF NEW.resultado = 'permitido' AND NOT EXISTS (
SELECT 1
FROM membresias m
WHERE m.cuenta_id = NEW.guardia_cuenta_id AND m.colonia_id = NEW.colonia_id AND m.rol = 'guardia' AND m.estado = 'activa'
) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'La cuenta no es guardia activo de esta colonia'; END IF;

 IF NEW.tipo = 'entrada' AND NEW.resultado = 'permitido' AND NOT EXISTS (
SELECT 1
FROM credenciales_qr c
LEFT JOIN invitaciones i ON i.id = c.invitacion_id
WHERE c.id = NEW.credencial_id AND c.estado = 'activa' AND NEW.fecha_hora >= c.vigente_desde AND (c.vigente_hasta IS NULL OR NEW.fecha_hora <= c.vigente_hasta) AND (
 (c.tipo = 'registrado') OR (
 c.tipo = 'invitado' AND i.estado = 'activa' AND NEW.fecha_hora >= i.vigente_desde AND NEW.fecha_hora <= i.vigente_hasta AND c.usos_realizados < c.usos_maximos
)
)
) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'QR no vigente, revocado o sin usos disponibles'; END IF; END$$
CREATE TRIGGER contar_uso_qr_despues_de_acceso AFTER
INSERT ON accesos FOR EACH ROW BEGIN
 IF NEW.tipo = 'entrada' AND NEW.resultado = 'permitido' THEN
UPDATE credenciales_qr SET usos_realizados = usos_realizados + 1
WHERE id = NEW.credencial_id AND tipo = 'invitado' AND usos_realizados < usos_maximos;

 -- El UPDATE bloquea la fila en InnoDB: si dos escaneos simultaneos
 -- intentan consumir el ultimo uso, solo uno puede incrementarlo.
 IF
ROW_COUNT() <> 1 AND EXISTS (
SELECT 1
FROM credenciales_qr
WHERE id = NEW.credencial_id AND tipo = 'invitado'
) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'La invitacion ya no tiene usos disponibles'; END IF; END IF; END$$

DELIMITER ; START TRANSACTION;

-- Insertar Roles
INSERT INTO roles (id, nombre, descripcion) VALUES
 (1, 'residente_titular', 'Propietario principal de una vivienda, puede crear invitaciones'),
 (2, 'residente_secundario', 'Residente adicional de una vivienda, permisos limitados'),
 (3, 'guardia', 'Personal de seguridad de la colonia'),
 (4, 'administrador', 'Administrador del sistema con permisos totales');

-- Insertar Permisos
INSERT INTO permisos (id, nombre, descripcion) VALUES
 (1, 'crear_invitacion', 'Crear nuevas invitaciones para visitantes'),
 (2, 'cancelar_invitacion', 'Revocar o cancelar invitaciones'),
 (3, 'autorizar_invitacion', 'Autorizar invitaciones de otros residentes'),
 (4, 'generar_qr', 'Generar códigos QR para acceso'),
 (5, 'registrar_acceso', 'Registrar entrada y salida de personas'),
 (6, 'ver_accesos', 'Ver historial de accesos'),
 (7, 'reportar_incidente', 'Crear reportes de incidentes'),
 (8, 'resolver_incidente', 'Resolver incidentes reportados'),
 (9, 'gestionar_colonias', 'Crear y modificar colonias'),
 (10, 'gestionar_viviendas', 'Crear y modificar viviendas'),
 (11, 'gestionar_usuarios', 'Crear y modificar usuarios del sistema');

-- Asociar Permisos a Roles
INSERT INTO rol_permiso (rol_id, permiso_id) VALUES
 -- Residente Titular
 (1, 1), (1, 2), (1, 4), (1, 6), (1, 7),
 -- Residente Secundario
 (2, 6), (2, 7),
 -- Guardia
 (3, 5), (3, 6), (3, 7),
 -- Administrador (todos los permisos)
 (4, 1), (4, 2), (4, 3), (4, 4), (4, 5), (4, 6), (4, 7), (4, 8), (4, 9), (4, 10), (4, 11);
INSERT INTO colonias (id, nombre) VALUES
 (1, 'Colonia Los Pinos');
INSERT INTO viviendas (id, colonia_id, direccion, referencia) VALUES
 (1, 1, 'Calle Roble 101', 'Casa azul'),
 (2, 1, 'Calle Roble 102', 'Frente al parque'),
 (3, 1, 'Calle Cedro 210', 'Esquina norte'),
 (4, 1, 'Calle Cedro 212', 'Casa con porton gris');
INSERT INTO personas (id, nombre, telefono, correo) VALUES
 (1, 'Ana Torres', '555-0101', 'ana@example.test'),
 (2, 'Luis Mendoza', '555-0102', 'luis@example.test'),
 (3, 'Sofia Ramirez', '555-0103', 'sofia@example.test'),
 (4, 'Carlos Vega', '555-0104', 'carlos@example.test'),
 (5, 'Miguel Soto', '555-0201', 'miguel.guard@example.test'),
 (6, 'Elena Cruz', '555-0202', 'elena.guard@example.test');
INSERT INTO cuentas (id, persona_id, rol_id, correo_login) VALUES
 (1, 1, 1, 'ana@example.test'),
 (2, 2, 1, 'luis@example.test'),
 (3, 3, 1, 'sofia@example.test'),
 (4, 4, 1, 'carlos@example.test'),
 (5, 5, 3, 'miguel.guard@example.test'),
 (6, 6, 3, 'elena.guard@example.test');
INSERT INTO membresias (id, cuenta_id, colonia_id, vivienda_id, rol) VALUES
 (1, 1, 1, 1, 'propietario'),
 (2, 2, 1, 2, 'propietario'),
 (3, 3, 1, 3, 'propietario'),
 (4, 4, 1, 4, 'propietario'),
 (5, 5, 1, NULL, 'guardia'),
 (6, 6, 1, NULL, 'guardia');
INSERT INTO invitaciones
 (id, residente_id, vivienda_id, creada_por, nombre_visitante, telefono_visitante,
 vigente_desde, vigente_hasta, token_qr, usos_maximos, estado) VALUES
 (1, 1, 1, 1, 'Pedro Visitante', '555-1001',
 '2026-10-01 08:00:00', '2026-10-01 20:00:00', 'QR_PEDRO_001', 2, 'activa'),
 (2, 2, 2, 2, 'Maria Repartidora', '555-1002',
 '2026-10-01 09:00:00', '2026-10-01 12:00:00', 'QR_MARIA_001', 1, 'activa'),
 (3, 3, 3, 3, 'Jorge Familiar', '555-1003',
 '2026-10-02 10:00:00', '2026-10-05 22:00:00', 'QR_JORGE_001', 4, 'activa'),
 (4, 4, 4, 4, 'Paula Tecnica', '555-1004',
 '2026-10-01 13:00:00', '2026-10-01 17:00:00', 'QR_PAULA_001', 1, 'activa');

-- Hashes aleatorios de demostracion. No hay tokens QR en texto plano en este archivo.
INSERT INTO credenciales_qr
 (id, tipo, token_hash, cuenta_id, usos_maximos, vigente_desde, vigente_hasta) VALUES
 (1, 'registrado', LOWER(SHA2(RANDOM_BYTES(32), 256)), 1, NULL, '2026-01-01 00:00:00', NULL),
 (2, 'registrado', LOWER(SHA2(RANDOM_BYTES(32), 256)), 2, NULL, '2026-01-01 00:00:00', NULL),
 (3, 'registrado', LOWER(SHA2(RANDOM_BYTES(32), 256)), 3, NULL, '2026-01-01 00:00:00', NULL),
 (4, 'registrado', LOWER(SHA2(RANDOM_BYTES(32), 256)), 4, NULL, '2026-01-01 00:00:00', NULL),
 (5, 'registrado', LOWER(SHA2(RANDOM_BYTES(32), 256)), 5, NULL, '2026-01-01 00:00:00', NULL),
 (6, 'registrado', LOWER(SHA2(RANDOM_BYTES(32), 256)), 6, NULL, '2026-01-01 00:00:00', NULL);
INSERT INTO credenciales_qr
 (id, tipo, token_hash, invitacion_id, usos_maximos, usos_realizados,
 vigente_desde, vigente_hasta) VALUES
 (7, 'invitado', LOWER(SHA2(RANDOM_BYTES(32), 256)), 1, 2, 0,
 '2026-10-01 08:00:00', '2026-10-01 20:00:00'),
 (8, 'invitado', LOWER(SHA2(RANDOM_BYTES(32), 256)), 2, 1, 0,
 '2026-10-01 09:00:00', '2026-10-01 12:00:00'),
 (9, 'invitado', LOWER(SHA2(RANDOM_BYTES(32), 256)), 3, 4, 0,
 '2026-10-02 10:00:00', '2026-10-05 22:00:00'),
 (10, 'invitado', LOWER(SHA2(RANDOM_BYTES(32), 256)), 4, 1, 0,
 '2026-10-01 13:00:00', '2026-10-01 17:00:00');
INSERT INTO accesos
 (id, credencial_id, colonia_id, guardia_cuenta_id, tipo, resultado, motivo, fecha_hora) VALUES
 (1, 7, 1, 5, 'entrada', 'permitido', 'Invitacion vigente', '2026-10-01 09:10:00'),
 (2, 7, 1, 5, 'salida', 'permitido', 'Salida registrada', '2026-10-01 11:30:00'),
 (3, 8, 1, 6, 'entrada', 'permitido', 'Entrega autorizada', '2026-10-01 10:15:00'),
 (4, 9, 1, 5, 'entrada', 'permitido', 'Visita familiar', '2026-10-02 12:05:00'),
 (5, 2, 1, 6, 'entrada', 'permitido', 'QR de usuario registrado', '2026-10-02 18:20:00'),
 (6, 10, 1, 5, 'entrada', 'rechazado', 'Invitacion aun no vigente', '2026-10-01 12:45:00');
INSERT INTO incidentes
 (id, colonia_id, vivienda_id, reportado_por, categoria, descripcion,
 prioridad, estado, creado_en, resuelto_en) VALUES
 (1, 1, 2, 2, 'infraestructura', 'Luminaria fundida frente a la vivienda.',
 'media', 'en_proceso', '2026-10-02 19:00:00', NULL),
 (2, 1, NULL, 5, 'seguridad', 'Puerta peatonal quedo abierta durante una ronda.',
 'alta', 'resuelto', '2026-10-02 21:00:00', '2026-10-02 21:20:00'); COMMIT;
