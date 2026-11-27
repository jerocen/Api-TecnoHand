const express = require('express');
const cors = require('cors');
const dotenv = require('dotenv');
dotenv.config();

const app = express();

app.use(cors());
app.use(express.json({ limit: '20mb' }));


// Middleware de registro de auditoría
app.use((req, res, next) => {
  const start = Date.now();
  res.on('finish', () => {
    if (req.method !== 'GET' || res.statusCode >= 400) {
      const userId = req.user?.id || 'anonimo';
      console.log(
        `[AUDIT] ${new Date().toISOString()} | IP: ${req.ip} | User: ${userId} | ${req.method} ${req.originalUrl} -> ${res.statusCode} (${Date.now() - start}ms)`
      );
    }
  });
  next();
});

const coloniasRoutes = require('./routes/colonias');
const viviendasRoutes = require('./routes/viviendas');
const authRoutes = require('./routes/auth');
const qrRoutes = require('./routes/qr');

app.get('/', (req, res) => {
  res.json({ message: 'API TecnoHand funcionando' });
});

app.use('/api/colonias', coloniasRoutes);
app.use('/api/viviendas', viviendasRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/qr', qrRoutes);
const encuestasRoutes = require('./routes/encuestas');
app.use('/api/encuestas', encuestasRoutes);

const incidentesRoutes = require('./routes/incidentes');
app.use('/api/incidentes', incidentesRoutes);

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Servidor corriendo en http://localhost:${PORT}`);
});

app.listen(3000, '0.0.0.0', () => {
  console.log('Servidor corriendo en http://localhost:3000');
});