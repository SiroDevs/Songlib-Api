import { Router, Request, Response } from 'express';
import { getAppName } from '../config/authConfig';

const router = Router();

const pageScript = `
const authBase = location.pathname.replace(/\\/delete-account\\/?$/, '');
const show = (id) => { document.querySelectorAll('section').forEach((s) => s.hidden = s.id !== id); };
const setMessage = (text) => { document.getElementById('message').textContent = text; };
const post = (path, body) => fetch(authBase + path, {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
}).then(async (r) => ({ ok: r.ok, data: await r.json().catch(() => ({})) }));
let accessToken = '';
document.getElementById('send').onclick = async () => {
  const email = document.getElementById('email').value;
  const result = await post('/request-code', { email });
  if (!result.ok) return setMessage(result.data.error || 'Something went wrong');
  setMessage(''); show('verify');
};
document.getElementById('check').onclick = async () => {
  const email = document.getElementById('email').value;
  const code = document.getElementById('code').value;
  const result = await post('/verify-code', { email, code });
  if (!result.ok) return setMessage(result.data.error || 'Something went wrong');
  accessToken = result.data.accessToken; setMessage(''); show('confirm');
};
document.getElementById('delete').onclick = async () => {
  const response = await fetch(authBase + '/account', { method: 'DELETE', headers: { Authorization: 'Bearer ' + accessToken } });
  if (!response.ok) return setMessage('Something went wrong');
  setMessage(''); show('done');
};
`;

// Builds the public account deletion page required by Google Play
function buildPage(appName: string): string {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Delete your ${appName} account</title>
<style>body{font-family:Arial,sans-serif;max-width:480px;margin:40px auto;padding:0 16px}
input,button{display:block;width:100%;box-sizing:border-box;padding:10px;margin:8px 0;font-size:16px}
#message{color:#b00020}</style></head><body>
<h1>Delete your ${appName} account</h1>
<p id="message"></p>
<section id="start">
  <p>Enter the email you use to sign in. We will send you a code to confirm it is you.</p>
  <input id="email" type="email" placeholder="Email address" autocomplete="email">
  <button id="send">Send code</button>
</section>
<section id="verify" hidden>
  <p>Enter the 6-digit code we emailed you.</p>
  <input id="code" inputmode="numeric" maxlength="6" placeholder="123456">
  <button id="check">Continue</button>
</section>
<section id="confirm" hidden>
  <p>This permanently deletes your account, drafts, edits and likes. It cannot be undone.</p>
  <button id="delete">Permanently delete my account</button>
</section>
<section id="done" hidden><p>Your account and its data have been deleted.</p></section>
<script>${pageScript}</script></body></html>`;
}

router.get('/delete-account', (_req: Request, res: Response) => {
  res.type('html').send(buildPage(getAppName()));
});

export default router;
