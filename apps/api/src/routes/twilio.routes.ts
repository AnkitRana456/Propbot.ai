import { Router } from 'express';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import crypto from 'node:crypto';
import { twilioWhatsAppController } from '../modules/twilio/twilio-whatsapp.controller.js';

export const twilioRouter: Router = Router();

// Twilio sends form-encoded bodies — parse them here before our global JSON parser interferes
twilioRouter.use(express.urlencoded({ extended: false }));

/**
 * Twilio's request signature (https://www.twilio.com/docs/usage/security#validating-requests):
 * base64(HMAC-SHA1(authToken, url + each POST param name+value, sorted by name)).
 */
export function twilioSignature(authToken: string, url: string, params: Record<string, unknown>): string {
  const data = Object.keys(params)
    .sort()
    .reduce((acc, key) => acc + key + String(params[key] ?? ''), url);
  return crypto.createHmac('sha1', authToken).update(data, 'utf8').digest('base64');
}

/** Rejects webhook calls that were not signed by Twilio with this account's auth token. */
export function verifyTwilioSignature(req: Request, res: Response, next: NextFunction): void {
  const token = process.env.TWILIO_AUTH_TOKEN;
  if (!token) {
    if (process.env.NODE_ENV === 'production') {
      res.status(403).send('Twilio webhook is not configured');
      return;
    }
    return next(); // development without Twilio credentials: nothing to verify against
  }
  const got = req.get('x-twilio-signature') ?? '';
  // Twilio signs the public URL it called; behind ngrok/a proxy that is API_URL, not the local address
  const apiUrl = (process.env.API_URL ?? '').replace(/\/$/, '');
  const urls = [`${apiUrl}${req.originalUrl}`, `https://${req.get('host')}${req.originalUrl}`];
  const params = (req.body ?? {}) as Record<string, unknown>;
  const ok = urls.some(url => {
    const expected = Buffer.from(twilioSignature(token, url, params));
    const actual = Buffer.from(got);
    return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
  });
  if (!ok) {
    res.status(403).send('Invalid Twilio signature');
    return;
  }
  next();
}

// Public endpoint — Twilio calls this when a WhatsApp message arrives
twilioRouter.post('/whatsapp/webhook', verifyTwilioSignature, (req, res, next) =>
  twilioWhatsAppController.inbound(req, res, next),
);
