import { S3Client, PutObjectCommand, GetObjectCommand, ListObjectsV2Command } from '@aws-sdk/client-s3';
import { functionBaseUrl } from '@neon/env';
import { sql } from 'drizzle-orm';
import { db } from '../../db/index.js';

export interface NeonServiceStatus {
  postgres: { status: 'healthy' | 'unhealthy'; database?: string; error?: string };
  objectStorage: { status: 'healthy' | 'unhealthy'; bucket: string; keyCount?: number; error?: string };
  aiGateway: { status: 'healthy' | 'unhealthy'; modelsCount?: number; baseUrl?: string; error?: string };
  functions: { status: 'healthy' | 'unhealthy'; functionUrl?: string; result?: string; error?: string };
  realtime: { status: 'healthy' | 'unhealthy'; realtimeUrl?: string; error?: string };
}

export class NeonService {
  private s3Client: S3Client | null = null;
  private bucketName = process.env.NEON_STORAGE_BUCKET || 'uploads';

  constructor() {
    if (process.env.AWS_ENDPOINT_URL_S3 && process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY) {
      this.s3Client = new S3Client({
        endpoint: process.env.AWS_ENDPOINT_URL_S3,
        region: process.env.AWS_REGION || 'ap-southeast-1',
        credentials: {
          accessKeyId: process.env.AWS_ACCESS_KEY_ID,
          secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
        },
        forcePathStyle: true,
      });
    }
  }

  /**
   * 1. Test Neon Postgres Database
   */
  async checkPostgres(): Promise<{ status: 'healthy' | 'unhealthy'; database?: string; error?: string }> {
    try {
      const res = await db.execute(sql.raw('SELECT current_database() as db_name'));
      const dbName = (res as unknown as Array<{ db_name: string }>)[0]?.db_name || 'neondb';
      return { status: 'healthy', database: dbName };
    } catch (err: unknown) {
      return {
        status: 'unhealthy',
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }

  /**
   * 2. Test Neon Object Storage (S3 API)
   */
  async checkStorage(): Promise<{ status: 'healthy' | 'unhealthy'; bucket: string; keyCount?: number; error?: string }> {
    if (!this.s3Client) {
      return { status: 'unhealthy', bucket: this.bucketName, error: 'S3 credentials not configured' };
    }
    try {
      const res = await this.s3Client.send(new ListObjectsV2Command({ Bucket: this.bucketName }));
      return { status: 'healthy', bucket: this.bucketName, keyCount: res.KeyCount ?? 0 };
    } catch (err: unknown) {
      return {
        status: 'unhealthy',
        bucket: this.bucketName,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }

  /**
   * Put and Get file in Neon Object Storage
   */
  async uploadAndReadBack(key: string, content: string): Promise<string> {
    if (!this.s3Client) throw new Error('S3 client not initialized');
    await this.s3Client.send(
      new PutObjectCommand({
        Bucket: this.bucketName,
        Key: key,
        Body: content,
        ContentType: 'text/plain',
      }),
    );
    const getRes = await this.s3Client.send(
      new GetObjectCommand({
        Bucket: this.bucketName,
        Key: key,
      }),
    );
    return (await getRes.Body?.transformToString()) ?? '';
  }

  /**
   * 3. Test Neon AI Gateway
   */
  async checkAiGateway(): Promise<{ status: 'healthy' | 'unhealthy'; modelsCount?: number; baseUrl?: string; error?: string }> {
    const baseUrl = process.env.NEON_AI_GATEWAY_BASE_URL;
    const token = process.env.NEON_AI_GATEWAY_TOKEN;
    if (!baseUrl || !token) {
      return { status: 'unhealthy', error: 'AI Gateway credentials not configured' };
    }
    try {
      const res = await fetch(`${baseUrl.replace(/\/+$/, '')}/v1/models`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        return { status: 'unhealthy', baseUrl, error: `HTTP ${res.status}: ${res.statusText}` };
      }
      const data = (await res.json()) as { data?: unknown[] };
      return {
        status: 'healthy',
        baseUrl,
        modelsCount: Array.isArray(data.data) ? data.data.length : 0,
      };
    } catch (err: unknown) {
      return {
        status: 'unhealthy',
        baseUrl,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }

  /**
   * 4. Invoke Neon Serverless Function
   */
  async invokeFunction(functionName = 'hello'): Promise<{ status: 'healthy' | 'unhealthy'; functionUrl?: string; result?: string; error?: string }> {
    let url: string;
    try {
      url = functionBaseUrl(functionName);
    } catch {
      // Fallback constructed from host suffix if present
      const suffix = process.env.NEON_FUNCTION_HOST_SUFFIX;
      const branchId = process.env.NEON_BRANCH_ID;
      if (branchId && suffix) {
        url = `https://${branchId}-${functionName}${suffix}`;
      } else {
        return { status: 'unhealthy', error: 'Function environment variables missing' };
      }
    }

    try {
      const res = await fetch(url);
      const text = await res.text();
      return { status: 'healthy', functionUrl: url, result: text.trim() };
    } catch (err: unknown) {
      return {
        status: 'unhealthy',
        functionUrl: url,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }

  /**
   * 5. Test Neon Realtime
   */
  async checkRealtime(): Promise<{ status: 'healthy' | 'unhealthy'; realtimeUrl?: string; error?: string }> {
    const realtimeUrl = process.env.NEON_REALTIME_URL;
    if (!realtimeUrl) {
      return { status: 'unhealthy', error: 'NEON_REALTIME_URL not set' };
    }
    try {
      // Realtime endpoint is HTTPS/WSS. Verify endpoint connectivity via fetch probe.
      const httpUrl = realtimeUrl.replace('wss://', 'https://').replace('ws://', 'http://');
      const res = await fetch(httpUrl, {
        headers: {
          Authorization: `Bearer ${process.env.NEON_REALTIME_SECRET ?? ''}`,
        },
      });
      // A 400 Bad Request ("Connection header did not include 'upgrade'") proves the WebSocket server is active and reachable
      const text = await res.text();
      const isReachable = res.ok || text.includes('upgrade') || res.status === 400 || res.status === 426;
      if (isReachable) {
        return { status: 'healthy', realtimeUrl };
      }
      return { status: 'unhealthy', realtimeUrl, error: `HTTP ${res.status}: ${text.slice(0, 80)}` };
    } catch (err: unknown) {
      return {
        status: 'unhealthy',
        realtimeUrl,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }

  /**
   * Verify all Neon services
   */
  async verifyAll(): Promise<NeonServiceStatus> {
    const [postgres, objectStorage, aiGateway, functions, realtime] = await Promise.all([
      this.checkPostgres(),
      this.checkStorage(),
      this.checkAiGateway(),
      this.invokeFunction('hello'),
      this.checkRealtime(),
    ]);

    return { postgres, objectStorage, aiGateway, functions, realtime };
  }
}

export const neonService = new NeonService();
