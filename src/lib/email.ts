import "server-only";

type Email = { to: string; subject: string; text: string };

/**
 * Sends a transactional email.
 * TODO(deploy): plug in a provider (Resend/SMTP) before going live on Railway.
 * Until then emails are printed to the server console so links can be opened locally.
 */
export async function sendEmail({ to, subject, text }: Email) {
  console.info(`\n[email] to=${to}\n[email] subject=${subject}\n${text}\n`);
}
