import express, { Request, Response } from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { createApiApp } from './server/app.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const { app, getReminderService } = createApiApp();
  const httpServer = http.createServer(app);
  const envPort = Number(process.env.PORT);
  const PORT = Number.isFinite(envPort) && envPort > 0 ? envPort : 3000;

  app.get('/healthz', (_req: Request, res: Response) => {
    res.status(200).json({ ok: true });
  });

  // Vite middleware in development, static dist in production
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`TalentGrade HR server running on http://0.0.0.0:${PORT}`);
    try {
      // Start background Smart Attendance Reminders scheduler (runs continuously even when portal tabs are closed)
      getReminderService().startScheduler(30_000);
    } catch (err) {
      console.error('Background Smart Attendance Reminder scheduler failed to start:', err);
    }
  });
}

startServer();
