import { Router, type Request, type Response } from 'express';
import { neonService } from '../modules/neon/neon.service.js';

export const neonRouter: Router = Router();

/**
 * GET /api/neon/status
 * Verifies connectivity to all provisioned Neon services:
 * - Postgres (Neon Serverless PostgreSQL)
 * - Object Storage (Neon S3 Buckets)
 * - AI Gateway (Neon Multi-Model Gateway)
 * - Functions (Neon Serverless Functions)
 * - Realtime (Neon Realtime WebSocket Server)
 */
neonRouter.get('/status', async (_req: Request, res: Response) => {
  try {
    const status = await neonService.verifyAll();
    const allHealthy = Object.values(status).every(s => s.status === 'healthy');
    res.status(allHealthy ? 200 : 207).json({
      status: allHealthy ? 'healthy' : 'degraded',
      services: status,
    });
  } catch (err: unknown) {
    res.status(500).json({
      status: 'error',
      error: err instanceof Error ? err.message : String(err),
    });
  }
});

/**
 * GET /api/neon/function/hello
 * Invokes the deployed Neon serverless function
 */
neonRouter.get('/function/hello', async (_req: Request, res: Response) => {
  const result = await neonService.invokeFunction('hello');
  res.status(result.status === 'healthy' ? 200 : 502).json(result);
});

/**
 * POST /api/neon/storage/test
 * Tests S3 write and read back on the Neon uploads bucket
 */
neonRouter.post('/storage/test', async (_req: Request, res: Response) => {
  try {
    const testKey = `healthcheck-${Date.now()}.txt`;
    const content = `Neon Object Storage active: ${new Date().toISOString()}`;
    const readBack = await neonService.uploadAndReadBack(testKey, content);
    res.json({
      success: true,
      key: testKey,
      contentMatch: readBack === content,
      readBack,
    });
  } catch (err: unknown) {
    res.status(500).json({
      success: false,
      error: err instanceof Error ? err.message : String(err),
    });
  }
});
