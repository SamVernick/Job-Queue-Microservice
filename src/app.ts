import express from 'express';
import cors, { CorsOptions } from 'cors';
import jobsRouter from './routes/jobs';

type CorsOriginCallback = (error: Error | null, allow?: boolean) => void;

const DEFAULT_ALLOWED_ORIGINS = ['http://localhost:5173', 'http://127.0.0.1:5173'];

function getAllowedOrigins(): string[] {
  const rawOrigins = process.env.CORS_ORIGINS;
  if (!rawOrigins) {
    return DEFAULT_ALLOWED_ORIGINS;
  }

  return rawOrigins
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);
}

export function createApp() {
  const app = express();
  const allowedOrigins = new Set(getAllowedOrigins());

  const corsOptions: CorsOptions = {
    origin(origin: string | undefined, callback: CorsOriginCallback) {
      if (!origin || allowedOrigins.has(origin)) {
        callback(null, true);
        return;
      }

      callback(null, false);
    },
  };

  app.use(cors(corsOptions));
  app.use(express.json());

  app.use('/api', jobsRouter);

  const healthHandler = (_req: express.Request, res: express.Response) => {
    res.json({ status: 'healthy', timestamp: new Date().toISOString() });
  };

  app.get('/health', healthHandler);
  app.get('/api/health', healthHandler);

  return app;
}
