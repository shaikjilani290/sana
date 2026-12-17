import { Injectable, Logger } from '@nestjs/common';
import { createTransport, Transporter } from 'nodemailer';
import { env } from '../config/env';

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
}

/**
 * Sends transactional email over SMTP (nodemailer).
 *
 * Configure `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD` and
 * `MAIL_FROM` to enable real delivery. When SMTP is not configured the email is
 * logged instead of sent, so local development still surfaces reset links
 * without a mail server.
 */
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private transporter: Transporter | null = null;

  private getTransport(): Transporter | null {
    if (!env.mail.enabled) return null;
    if (this.transporter) return this.transporter;
    const { host, port, secure, user, password } = env.mail;
    this.transporter = createTransport({
      host,
      port,
      secure,
      auth: user ? { user, pass: password } : undefined,
    });
    return this.transporter;
  }

  async send(message: MailMessage): Promise<{ delivered: boolean }> {
    const transporter = this.getTransport();
    if (!transporter) {
      this.logger.warn(
        `SMTP not configured — email to ${message.to} was not sent. Subject: ${message.subject}\n${message.text}`,
      );
      return { delivered: false };
    }
    try {
      await transporter.sendMail({
        from: env.mail.from,
        to: message.to,
        subject: message.subject,
        text: message.text,
        html: message.html,
      });
      return { delivered: true };
    } catch (error) {
      this.logger.error(
        `Failed to send email to ${message.to}: ${error instanceof Error ? error.message : String(error)}`,
      );
      return { delivered: false };
    }
  }

  /** Builds the password-reset email for a member. */
  passwordReset(to: string, fullName: string, resetUrl: string, ttlMinutes: number): MailMessage {
    const safeName = fullName || 'there';
    const text = [
      `Hi ${safeName},`,
      '',
      `We received a request to reset the password for your ${env.appName} account.`,
      `Open this link to choose a new password (valid for ${ttlMinutes} minutes):`,
      resetUrl,
      '',
      'If you did not request this, you can safely ignore this email — your password will not change.',
      '',
      `— ${env.appName}`,
    ].join('\n');

    const html = `<!doctype html>
<html>
  <body style="margin:0;background:#f8fafc;padding:24px;font-family:Inter,Segoe UI,Arial,sans-serif;color:#0f172a;">
    <div style="max-width:520px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden;">
      <div style="background:#312e81;padding:20px 24px;color:#ffffff;">
        <div style="font-size:14px;font-weight:700;letter-spacing:-0.01em;">${env.appName}</div>
        <div style="font-size:11px;color:#c7d2fe;text-transform:uppercase;letter-spacing:0.12em;">Management Platform</div>
      </div>
      <div style="padding:24px;">
        <h1 style="margin:0 0 8px;font-size:18px;font-weight:600;">Reset your password</h1>
        <p style="margin:0 0 16px;font-size:13px;line-height:1.6;color:#475569;">
          Hi ${safeName}, we received a request to reset the password for your account.
          This link is valid for <strong>${ttlMinutes} minutes</strong> and can be used once.
        </p>
        <a href="${resetUrl}"
           style="display:inline-block;background:#4f46e5;color:#ffffff;text-decoration:none;font-size:13px;font-weight:600;
                  padding:10px 18px;border-radius:10px;">Choose a new password</a>
        <p style="margin:16px 0 0;font-size:11px;line-height:1.6;color:#94a3b8;word-break:break-all;">
          If the button does not work, copy this link into your browser:<br />${resetUrl}
        </p>
        <p style="margin:16px 0 0;font-size:12px;line-height:1.6;color:#64748b;">
          Did not request this? You can safely ignore this email — your password stays unchanged.
        </p>
      </div>
      <div style="border-top:1px solid #f1f5f9;padding:14px 24px;font-size:11px;color:#94a3b8;">
        ${env.appName} · This is an automated message, please do not reply.
      </div>
    </div>
  </body>
</html>`;

    return { to, subject: `Reset your ${env.appName} password`, text, html };
  }
}
