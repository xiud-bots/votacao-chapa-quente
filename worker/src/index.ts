import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { loadAsset } from './lib/assets';
import { adminRoutes } from './routes/admin';
import { voterRoutes } from './routes/voter';
import type { AppEnv } from './types';

const app = new Hono<{ Bindings: AppEnv }>();

app.use(
  '/api/*',
  cors({
    origin: (origin, c) => {
      if (!origin) return '*';
      const configured = (c.env.CORS_ORIGIN ?? '')
        .split(',')
        .map((s: string) => s.trim())
        .filter(Boolean);
      if (configured.includes('*') || configured.includes(origin)) {
        return origin;
      }
      // Permite previews da Vercel do mesmo projeto e localhost em desenvolvimento
      if (
        /^https:\/\/votacao-chapa-quente(-[a-z0-9-]+)?\.vercel\.app$/i.test(origin) ||
        /^http:\/\/localhost:\d+$/.test(origin)
      ) {
        return origin;
      }
      return '';
    },
    allowMethods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    allowHeaders: ['Content-Type', 'Authorization', 'X-Vote-Unlock-Token'],
    maxAge: 86400,
  }),
);

app.onError((err, c) => {
  console.error(
    JSON.stringify({
      event: 'unhandled_worker_error',
      path: c.req.path,
      message: err.message,
    }),
  );
  return c.json({ error: 'Erro interno no servidor de votação.' }, 500);
});

app.get('/api/health', async (c) => {
  await c.env.DB.prepare('SELECT 1 AS ok').first();
  return c.json({
    ok: true,
    service: 'votacao-chapa-quente-api',
    timestamp: Date.now(),
    textbeeConfigured: Boolean(c.env.TEXTBEE_API_URL && c.env.TEXTBEE_API_KEY),
  });
});

app.get('/api/assets/:id', async (c) => {
  const assetId = c.req.param('id');
  const loaded = await loadAsset(c.env.DB, assetId);
  if (!loaded) {
    return c.json({ error: 'Arquivo não encontrado.' }, 404);
  }

  return new Response(loaded.data.buffer as ArrayBuffer, {
    status: 200,
    headers: {
      'Content-Type': loaded.meta.mime_type,
      'Content-Length': String(loaded.data.byteLength),
      'Content-Disposition': `inline; filename="${loaded.meta.filename}"`,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'public, max-age=31536000, immutable',
    },
  });
});

app.route('/api/admin', adminRoutes);
app.route('/api', voterRoutes);

export default app;
