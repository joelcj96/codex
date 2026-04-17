/**
 * Email Service
 * =============
 * Provides email sending functionality for the platform.
 *
 * Strategy:
 *   - In development/test: logs the email to the console instead of sending
 *     (avoids needing real SMTP credentials during development)
 *   - In production: sends via SMTP using nodemailer with credentials from
 *     environment variables (SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS)
 *
 * Usage:
 *   import { sendEmail } from '../services/email.service.js';
 *   await sendEmail({
 *     to: 'user@example.com',
 *     subject: 'Password Reset',
 *     html: '<p>Click <a href="...">here</a> to reset your password.</p>',
 *   });
 *
 * Email types used by the platform:
 *   - Password reset link (Req 1.7): sent when user requests a reset
 *   - Account lockout notification (Req 1.6): sent when account is locked
 */

import { logger } from '../lib/logger.js';

// ---------------------------------------------------------------------------
// Email message type
// ---------------------------------------------------------------------------

/**
 * Represents an outbound email message.
 */
export interface EmailMessage {
  /** Recipient email address */
  to: string;
  /** Email subject line */
  subject: string;
  /** HTML body of the email */
  html: string;
  /** Optional plain-text fallback body */
  text?: string;
}

// ---------------------------------------------------------------------------
// Core send function
// ---------------------------------------------------------------------------

/**
 * Sends an email message.
 *
 * In development/test environments, the email is logged to the console
 * rather than actually sent. This allows the full auth flow to be tested
 * without requiring SMTP credentials.
 *
 * In production, the email is sent via SMTP using nodemailer. If SMTP
 * credentials are not configured, the email is logged as a warning.
 *
 * @param message - The email message to send
 */
export async function sendEmail(message: EmailMessage): Promise<void> {
  const env = process.env['NODE_ENV'] ?? 'development';

  if (env !== 'production') {
    // Development/test: log the email instead of sending it
    // This makes the auth flow testable without real SMTP
    logger.info('📧 [EMAIL STUB] Would send email:', {
      to: message.to,
      subject: message.subject,
      // Log a truncated preview of the HTML body
      bodyPreview: message.html.slice(0, 200),
    });
    return;
  }

  // Production: send via SMTP using nodemailer
  // We dynamically import nodemailer to avoid loading it in test/dev environments
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const nodemailer = await import('nodemailer' as any) as any;

    // Build the SMTP transporter from environment variables (Req 11.6)
    const transporter = nodemailer.default.createTransport({
      host: process.env['SMTP_HOST'],
      port: parseInt(process.env['SMTP_PORT'] ?? '587', 10),
      secure: process.env['SMTP_PORT'] === '465', // true for port 465 (SSL)
      auth: {
        user: process.env['SMTP_USER'],
        pass: process.env['SMTP_PASS'],
      },
    });

    // Send the email
    await transporter.sendMail({
      from: process.env['EMAIL_FROM'] ?? 'AI E-Learning <noreply@example.com>',
      to: message.to,
      subject: message.subject,
      html: message.html,
      text: message.text,
    });

    logger.info('Email sent successfully', { to: message.to, subject: message.subject });
  } catch (err) {
    // Log the error but don't throw — email failures should not crash the auth flow
    logger.error('Failed to send email', {
      to: message.to,
      subject: message.subject,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

// ---------------------------------------------------------------------------
// Email template helpers
// ---------------------------------------------------------------------------

/**
 * Builds the HTML email body for a password reset request.
 *
 * @param resetLink - The full URL the user should click to reset their password
 * @param expiryMinutes - How many minutes the link is valid for (default 30)
 * @returns HTML string for the email body
 */
export function buildPasswordResetEmail(resetLink: string, expiryMinutes = 30): string {
  return `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
      <h2 style="color: #333;">Password Reset Request</h2>
      <p>You requested a password reset for your AI E-Learning account.</p>
      <p>Click the button below to reset your password. This link expires in <strong>${expiryMinutes} minutes</strong>.</p>
      <p style="margin: 24px 0;">
        <a href="${resetLink}"
           style="background-color: #6366f1; color: white; padding: 12px 24px;
                  text-decoration: none; border-radius: 6px; display: inline-block;">
          Reset Password
        </a>
      </p>
      <p style="color: #666; font-size: 14px;">
        If you did not request a password reset, you can safely ignore this email.
        Your password will not be changed.
      </p>
      <p style="color: #666; font-size: 14px;">
        Or copy and paste this link into your browser:<br/>
        <a href="${resetLink}" style="color: #6366f1;">${resetLink}</a>
      </p>
    </div>
  `;
}

/**
 * Builds the HTML email body for an account lockout notification.
 *
 * @param unlocksAt - The Date when the account will be automatically unlocked
 * @returns HTML string for the email body
 */
export function buildAccountLockoutEmail(unlocksAt: Date): string {
  const unlocksAtStr = unlocksAt.toUTCString();
  return `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
      <h2 style="color: #e53e3e;">Account Temporarily Locked</h2>
      <p>Your AI E-Learning account has been temporarily locked due to multiple failed login attempts.</p>
      <p>Your account will be automatically unlocked at: <strong>${unlocksAtStr}</strong></p>
      <p style="color: #666; font-size: 14px;">
        If you did not attempt to log in, your account may be under attack.
        We recommend resetting your password once your account is unlocked.
      </p>
      <p style="color: #666; font-size: 14px;">
        If you need immediate assistance, please contact support.
      </p>
    </div>
  `;
}
