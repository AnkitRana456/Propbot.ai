import { logger } from '../../server.js';
import { escapeHtml, sendMail } from '../delivery/mailer.js';

export interface EmailStub {
  sendPasswordResetEmail(email: string, resetToken: string): Promise<void>;
  getLastDispatchedToken?(email: string): string | undefined;
}

/**
 * Password-reset mail. Sent through SMTP when it is configured. Without SMTP, development logs the link so
 * a developer can still finish the flow; production never logs the link (it is a login credential).
 */
class PasswordResetMailer implements EmailStub {
  // Test seam only: lets API tests complete the reset flow without a mailbox
  private lastTokens = new Map<string, string>();

  async sendPasswordResetEmail(email: string, resetToken: string): Promise<void> {
    if (process.env.NODE_ENV === 'test') this.lastTokens.set(email, resetToken);
    const resetUrl = `${process.env.WEB_URL || 'http://localhost:5173'}/reset-password?token=${encodeURIComponent(resetToken)}`;
    try {
      const result = await sendMail({
        to: [email],
        subject: 'Reset your PropBot Pro password',
        text: `Someone asked to reset the password for this account.\n\nOpen this link within one hour to choose a new password:\n${resetUrl}\n\nIf it was not you, ignore this e-mail; your password stays the same.`,
        html: `<p>Someone asked to reset the password for this account.</p><p><a href="${escapeHtml(resetUrl)}">Choose a new password</a> (the link works once and expires in one hour).</p><p>If it was not you, ignore this e-mail; your password stays the same.</p>`,
      });
      if (result.sent) {
        logger.info({ messageId: result.messageId }, 'Password reset e-mail sent');
        return;
      }
    } catch (err) {
      // The API answer is the same either way (no account enumeration); the failure is logged for the team
      logger.error({ err: err instanceof Error ? err.message : err }, 'Password reset e-mail could not be sent');
      return;
    }
    if (process.env.NODE_ENV === 'production') {
      logger.error('Password reset requested but SMTP is not configured: set SMTP_HOST so users can reset passwords.');
    } else {
      logger.info({ resetUrl }, '[DEV] SMTP not configured: password reset link (development only)');
    }
  }

  getLastDispatchedToken(email: string): string | undefined {
    return this.lastTokens.get(email);
  }
}

export const emailStub = new PasswordResetMailer();
