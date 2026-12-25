// The 6-digit code to a new account's own address through EmailJS, as v1 verify.html sends
// it. The parent's code is the server's (data/functions.ts). The ids and public key are v1's, already public in v1's code: an EmailJS
// public key only lets this site send through that one template.
const SEND_URL = 'https://api.emailjs.com/api/v1.0/email/send';
const SERVICE_ID = 'service_417sg11';
const TEMPLATE_ID = 'template_f2b4jeo';
const PUBLIC_KEY = '1vFk29QDNKopU0RnJ';

/** Rejects when EmailJS does not take it (v1: !res.ok → "emailSendError"). */
async function sendCodeEmail(to: string, userName: string, code: string): Promise<void> {
  const res = await fetch(SEND_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      service_id: SERVICE_ID,
      template_id: TEMPLATE_ID,
      user_id: PUBLIC_KEY,
      template_params: { to_email: to, user_name: userName, code },
    }),
  });
  if (!res.ok) throw new Error(`EmailJS ${res.status}`);
}

/** The account's own address after sign-up (v1 verify.html sendCode). */
export function sendVerifyCodeEmail(to: string, userName: string, code: string): Promise<void> {
  return sendCodeEmail(to, userName, code);
}
