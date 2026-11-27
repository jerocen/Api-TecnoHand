# TecnoHand API

API REST para gestión de colonias, viviendas, accesos, invitaciones y QR.

## Instalación

```bash
npm install
```

## QR temporales para pruebas

1. Inicia MySQL desde Laragon e importa `../TecnoHand_BD.sql` si la base aún no existe.
2. Ejecuta una sola vez `../database/001_qr_temporal.sql` desde HeidiSQL o la terminal de Laragon.
3. Inicia la API con `npm run dev`.

Obtén sesión con `POST /api/auth/login`. En la base de ejemplo, usa
`ana@example.test` o `miguel.guard@example.test` con la contraseña `123456`.
Envía el JWT recibido como `Authorization: Bearer <token>`.

Para probar el escáner, el JWT debe ser el de un guardia (por ejemplo,
`miguel.guard@example.test`).

### Crear QR de un minuto

`POST /api/qr/temporales` (sesión de residente):

```json
{
  "vivienda_id": 1,
  "nombre_visitante": "Prueba QR",
  "duracion_segundos": 60,
  "usos_maximos": 1
}
```

La respuesta devuelve `codigo_qr`; ese texto es el que se debe convertir en una
imagen QR en la app. El servidor solo guarda un SHA-256 del valor.

### Escanear/validar

`POST /api/qr/escanear` (sesión de guardia):

```json
{ "codigo_qr": "THQR1.valor-devuelto-al-crear" }
```

La respuesta será `permitido`, `ya_usado`, `vencido`, `revocado` o `invalido`.
La hora de MySQL es la autoridad y el uso se consume dentro de una transacción.
