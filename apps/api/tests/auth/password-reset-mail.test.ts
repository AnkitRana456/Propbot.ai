import { describe, it, expect, afterEach } from 'vitest';
import nodemailer from 'nodemailer';
import { emailStub } from '../../src/modules/auth/email-stub.js';
import { setMailTransport } from '../../src/modules/delivery/mailer.js';

describe('password reset e-mail (mock SMTP transport, nothing leaves the machine)', () => {
  afterEach(() => setMailTransport(null));

  it('sends the reset link to the account e-mail through SMTP', async () => {
    const sent: Array<{ envelope: { to: string[] }; message: string }> = [];
    const transport = nodemailer.createTransport({ jsonTransport: true });
    const original = transport.sendMail.bind(transport);
    transport.sendMail = (async (mail: Parameters<typeof original>[0]) => {
      const info = await original(mail);
      sent.push(info as never);
      return info;
    }) as typeof transport.sendMail;
    setMailTransport(transport);

    await emailStub.sendPasswordResetEmail('buyer.test@example.com', 'tok_abc123');
    expect(sent).toHaveLength(1);
    const msg = JSON.parse(sent[0]!.message as unknown as string);
    expect(msg.to[0].address).toBe('buyer.test@example.com');
    expect(msg.subject).toContain('Reset');
    expect(msg.text).toContain('/reset-password?token=tok_abc123');
  });

  it('does not throw when SMTP is missing (the API answer stays the same for every e-mail)', async () => {
    await expect(emailStub.sendPasswordResetEmail('nobody@example.com', 'tok')).resolves.toBeUndefined();
  });
});
