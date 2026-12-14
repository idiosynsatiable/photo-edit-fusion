import Fastify, { type FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import multipart from '@fastify/multipart';
import type { Config } from './config.js';
import { healthRoutes } from './routes/health.js';
import { fontIdRoutes } from './routes/font-id.js';
import { aiCutRoutes } from './routes/ai-cut.js';
import { aiEditRoutes } from './routes/ai-edit.js';
import { projectRoutes } from './routes/project.js';

export async function buildServer(cfg: Config): Promise<FastifyInstance> {
  const app = Fastify({
    logger: {
      level: cfg.PEF_LOG_LEVEL,
      transport:
        process.env.NODE_ENV === 'production'
          ? undefined
          : { target: 'pino/file', options: { destination: 1 } },
    },
    // JSON base64 expands binary images by roughly 4/3; leave room for the envelope too.
    bodyLimit: Math.ceil(cfg.PEF_MAX_UPLOAD_BYTES * 4 / 3) + 1024 * 1024,
  });

  await app.register(cors, {
    origin: [...new Set([...cfg.PEF_CORS_ORIGIN.split(',').map((s) => s.trim()), 'https://localhost', 'capacitor://localhost'])],
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  });

  await app.register(rateLimit, {
    max: cfg.PEF_RATE_LIMIT_MAX,
    timeWindow: cfg.PEF_RATE_LIMIT_WINDOW_MS,
  });

  await app.register(multipart, {
    limits: { fileSize: cfg.PEF_MAX_UPLOAD_BYTES, files: 1 },
  });

  app.decorate('config', cfg);

  await app.register(healthRoutes);
  await app.register(fontIdRoutes);
  await app.register(aiCutRoutes);
  await app.register(aiEditRoutes);
  // The file store has a single local owner and no account-level authorization.
  // Keep it off network-bound servers while retaining the local project API.
  if (['127.0.0.1', '::1', 'localhost'].includes(cfg.PEF_SERVER_HOST)) {
    await app.register(projectRoutes);
  }

  return app;
}

declare module 'fastify' {
  interface FastifyInstance {
    config: Config;
  }
}
