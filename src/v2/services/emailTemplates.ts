export interface EmailContent {
  subject: string;
  text: string;
  html: string;
}

// Builds the sign-in code email (English)
export function buildSignInEmail(appName: string, code: string, ttlMinutes: number): EmailContent {
  const subject = `${code} is your ${appName} sign-in code`;
  const text = [
    `Your ${appName} sign-in code is ${code}.`,
    `It expires in ${ttlMinutes} minutes and can only be used once.`,
    `If you did not request it, you can ignore this email.`,
  ].join('\n\n');
  const html = `<div style="font-family:Arial,sans-serif;max-width:480px;margin:0 auto;padding:24px">
  <p>Your ${appName} sign-in code is:</p>
  <p style="font-size:32px;font-weight:bold;letter-spacing:6px;margin:16px 0">${code}</p>
  <p>It expires in ${ttlMinutes} minutes and can only be used once.</p>
  <p style="color:#666">If you did not request it, you can ignore this email.</p>
</div>`;
  return { subject, text, html };
}
