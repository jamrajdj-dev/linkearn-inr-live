import nodemailer from 'nodemailer';

export async function testAndOptionallySendEmail(params: {
  providerId: string;
  publicConfig: Record<string, string>;
  secrets: Record<string, string>;
  testRecipient?: string;
  subject?: string;
  textBody?: string;
  fromName?: string;
  fromEmailOverride?: string;
}): Promise<{ ok: boolean; detail: string }> {
  try {
    const senderName = (params.fromName || 'LinkEarn').trim();

    if (params.providerId === 'smtp') {
      const host = (params.publicConfig.host || '').trim();
      const port = Number(params.publicConfig.port || 587);
      const user = (params.publicConfig.username || '').trim();
      const pass = (params.secrets.password || '').trim();
      const fromEmail = (params.fromEmailOverride || params.publicConfig.fromEmail || user).trim();
      if (!host || !user || !pass) {
        return { ok: false, detail: 'SMTP host, username, and password are required.' };
      }
      const transporter = nodemailer.createTransport({
        host,
        port,
        secure: port === 465,
        auth: { user, pass },
      });
      await transporter.verify();
      if (params.testRecipient) {
        await transporter.sendMail({
          from: senderName && fromEmail ? `${senderName} <${fromEmail}>` : fromEmail,
          to: params.testRecipient,
          subject: params.subject || 'LinkEarn SMTP Connection Verified',
          text:
            params.textBody ||
            'Your LinkEarn SMTP configuration verified and delivered this test message.',
        });
        return { ok: true, detail: `SMTP verified and email sent to ${params.testRecipient}.` };
      }
      return { ok: true, detail: `SMTP handshake succeeded with ${host}:${port}.` };
    }

    if (params.providerId === 'resend') {
      const apiKey = (params.secrets.apiKey || '').trim();
      const fromEmail = (params.fromEmailOverride || params.publicConfig.fromEmail || '').trim();
      if (!apiKey) return { ok: false, detail: 'Resend API key is required.' };
      if (!params.testRecipient) {
        const res = await fetch('https://api.resend.com/domains', {
          headers: { Authorization: `Bearer ${apiKey}` },
        });
        if (!res.ok) {
          return { ok: false, detail: `Resend verification failed (HTTP ${res.status}).` };
        }
        return { ok: true, detail: 'Resend API key verified successfully.' };
      }
      if (!fromEmail) return { ok: false, detail: 'Verified From Email is required to send via Resend.' };
      const sendRes = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: senderName ? `${senderName} <${fromEmail}>` : fromEmail,
          to: [params.testRecipient],
          subject: params.subject || 'LinkEarn Resend Test Email',
          text: params.textBody || 'Your LinkEarn Resend integration is active.',
        }),
      });
      if (!sendRes.ok) {
        return { ok: false, detail: `Resend send failed (HTTP ${sendRes.status}).` };
      }
      return { ok: true, detail: `Email sent via Resend to ${params.testRecipient}.` };
    }

    if (params.providerId === 'sendgrid') {
      const apiKey = (params.secrets.apiKey || '').trim();
      const fromEmail = (params.fromEmailOverride || params.publicConfig.fromEmail || '').trim();
      if (!apiKey) return { ok: false, detail: 'SendGrid API key is required.' };
      if (!params.testRecipient) {
        const res = await fetch('https://api.sendgrid.com/v3/user/profile', {
          headers: { Authorization: `Bearer ${apiKey}` },
        });
        if (!res.ok) {
          return { ok: false, detail: `SendGrid verification failed (HTTP ${res.status}).` };
        }
        return { ok: true, detail: 'SendGrid API key verified successfully.' };
      }
      if (!fromEmail) return { ok: false, detail: 'Verified From Email is required to send via SendGrid.' };
      const sendRes = await fetch('https://api.sendgrid.com/v3/mail/send', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          personalizations: [{ to: [{ email: params.testRecipient }] }],
          from: { email: fromEmail, name: senderName },
          subject: params.subject || 'LinkEarn SendGrid Test Email',
          content: [
            {
              type: 'text/plain',
              value: params.textBody || 'Your LinkEarn SendGrid integration is active.',
            },
          ],
        }),
      });
      if (!sendRes.ok) {
        return { ok: false, detail: `SendGrid send failed (HTTP ${sendRes.status}).` };
      }
      return { ok: true, detail: `Email sent via SendGrid to ${params.testRecipient}.` };
    }

    if (params.providerId === 'mailgun') {
      const domain = (params.publicConfig.domain || '').trim();
      const apiKey = (params.secrets.apiKey || '').trim();
      const fromEmail = (params.fromEmailOverride || params.publicConfig.fromEmail || `no-reply@${domain}`).trim();
      if (!domain || !apiKey) return { ok: false, detail: 'Mailgun domain and API key are required.' };
      const auth = Buffer.from(`api:${apiKey}`).toString('base64');
      if (!params.testRecipient) {
        const res = await fetch(`https://api.mailgun.net/v3/domains/${encodeURIComponent(domain)}`, {
          headers: { Authorization: `Basic ${auth}` },
        });
        if (!res.ok) {
          return { ok: false, detail: `Mailgun domain verification failed (HTTP ${res.status}).` };
        }
        return { ok: true, detail: `Mailgun domain "${domain}" verified.` };
      }
      const form = new URLSearchParams();
      form.set('from', `${senderName} <${fromEmail}>`);
      form.set('to', params.testRecipient);
      form.set('subject', params.subject || 'LinkEarn Mailgun Test Email');
      form.set('text', params.textBody || 'Your LinkEarn Mailgun integration is active.');
      const sendRes = await fetch(`https://api.mailgun.net/v3/${encodeURIComponent(domain)}/messages`, {
        method: 'POST',
        headers: {
          Authorization: `Basic ${auth}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: form.toString(),
      });
      if (!sendRes.ok) {
        return { ok: false, detail: `Mailgun send failed (HTTP ${sendRes.status}).` };
      }
      return { ok: true, detail: `Email sent via Mailgun to ${params.testRecipient}.` };
    }

    return { ok: false, detail: `Unsupported email provider "${params.providerId}".` };
  } catch (err) {
    return {
      ok: false,
      detail: err instanceof Error ? err.message : 'Email provider verification failed.',
    };
  }
}
