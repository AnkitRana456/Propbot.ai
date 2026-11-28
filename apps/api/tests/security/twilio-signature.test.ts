/** The Twilio WhatsApp webhook accepts only requests signed with the account's auth token. */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../../src/server.js';
import { twilioSignature } from '../../src/routes/twilio.routes.js';

const app = createApp();
const PATH = '/api/twilio/whatsapp/webhook';
// No From/Body: once past the signature check the controller answers an empty TwiML (no DB or AI work)
const params = { AccountSid: 'AC123', MessageSid: 'SM1' };

describe('Twilio webhook signature', () => {
  const saved = { token: process.env.TWILIO_AUTH_TOKEN, url: process.env.API_URL };
  beforeAll(() => {
    process.env.TWILIO_AUTH_TOKEN = 'test-twilio-token';
    process.env.API_URL = 'https://example.ngrok-free.dev';
  });
  afterAll(() => {
    for (const [k, v] of [['TWILIO_AUTH_TOKEN', saved.token], ['API_URL', saved.url]] as const) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });

  it("matches Twilio's documented example", () => {
    const sig = twilioSignature('12345', 'https://mycompany.com/myapp.php?foo=1&bar=2', {
      CallSid: 'CA1234567890ABCDE',
      Caller: '+12349013030',
      Digits: '1234',
      From: '+12349013030',
      To: '+18005551212',
    });
    expect(sig).toBe('0/KCTR6DLpKmkAf8muzZqo1nDgQ=');
  });

  it('rejects a request without a signature', async () => {
    expect((await request(app).post(PATH).type('form').send(params)).status).toBe(403);
  });

  it('rejects a wrong signature and a tampered body', async () => {
    const good = twilioSignature('test-twilio-token', `https://example.ngrok-free.dev${PATH}`, params);
    expect((await request(app).post(PATH).type('form').set('X-Twilio-Signature', 'AAAA').send(params)).status).toBe(403);
    const tampered = await request(app).post(PATH).type('form').set('X-Twilio-Signature', good).send({ ...params, Body: 'injected' });
    expect(tampered.status).toBe(403);
  });

  it('accepts a correctly signed request', async () => {
    const sig = twilioSignature('test-twilio-token', `https://example.ngrok-free.dev${PATH}`, params);
    const res = await request(app).post(PATH).type('form').set('X-Twilio-Signature', sig).send(params);
    expect(res.status).toBe(200);
    expect(res.text).toContain('<Response>');
  });
});
