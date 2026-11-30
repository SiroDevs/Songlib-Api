import nodemailer, { Transporter } from 'nodemailer';
import { getAppName, requireEnv } from '../config/authConfig';
import { buildSignInEmail } from './emailTemplates';

let cachedTransporter: Transporter | null = null;

// Creates the Gmail SMTP transporter once per server instance
function getTransporter(): Transporter {
  if (!cachedTransporter) {
    cachedTransporter = nodemailer.createTransport({
      service: 'gmail',
      connectionTimeout: 10000,
      socketTimeout: 15000,
      auth: {
        user: requireEnv('GMAIL_USER'),
        pass: requireEnv('GMAIL_APP_PASSWORD').replace(/\s+/g, ''),
      },
    });
  }
  return cachedTransporter;
}

// Sends the one-time sign-in code to the given address
export async function sendSignInCode(recipient: string, code: string, ttlMinutes: number): Promise<void> {
  const appName = getAppName();
  const content = buildSignInEmail(appName, code, ttlMinutes);
  await getTransporter().sendMail({
    from: `"${appName}" <${requireEnv('GMAIL_USER')}>`,
    to: recipient,
    subject: content.subject,
    text: content.text,
    html: content.html,
  });
}
