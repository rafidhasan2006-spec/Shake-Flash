import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { getIndexStatus, runSemanticSearch } from './server/geminiSearch.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

async function startServer(): Promise<void> {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '15mb' }));

  app.get('/api/search/status', (_req, res) => {
    res.json(getIndexStatus());
  });

  app.post('/api/search', async (req, res) => {
    try {
      const response = await runSemanticSearch(req.body ?? {});
      res.json(response);
    } catch (err) {
      const status = (err as { status?: number })?.status;
      const rawMessage = err instanceof Error ? err.message : 'Search failed.';
      console.error('Search error:', rawMessage);

      if (status === 400 || status === 404 || status === 413 || status === 503) {
        res.status(status).json({ error: rawMessage });
        return;
      }
      if (status === 403 || rawMessage.includes('API_KEY_INVALID') || rawMessage.includes('PERMISSION_DENIED')) {
        res.status(403).json({
          error: 'API key was rejected. Check your Gemini API key in Settings > Secrets.',
        });
        return;
      }
      if (status === 429 || rawMessage.includes('RESOURCE_EXHAUSTED')) {
        res.status(429).json({
          error: 'Search quota limit reached. Wait a moment and tap Retry, or select a billing-enabled key in Settings > Secrets.',
        });
        return;
      }
      res.status(502).json({ error: `Search failed: ${rawMessage}` });
    }
  });

  app.use((err: unknown, req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (req.path.startsWith('/api/')) {
      const status = (err as { status?: number })?.status ?? 500;
      const message =
        status === 413
          ? 'File is too large. Please pick an image or audio clip under 9 MB.'
          : err instanceof Error
            ? err.message
            : 'Internal server error.';
      res.status(status).json({ error: message });
      return;
    }
    next(err);
  });

  if (IS_PROD) {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir, { index: false }));
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Shake Flash listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
