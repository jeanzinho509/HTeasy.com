import nodemailer from 'nodemailer';

interface SendPasswordResetEmailParams {
  to: string;
  userName: string;
  resetUrl: string;
}

export function isSmtpConfigured(): boolean {
  return Boolean(
    process.env.SMTP_HOST &&
      process.env.SMTP_USER &&
      process.env.SMTP_PASS
  );
}

export async function sendPasswordResetEmail({
  to,
  userName,
  resetUrl,
}: SendPasswordResetEmailParams): Promise<{ delivered: boolean; previewUrl?: string }> {
  const from =
    process.env.EMAIL_FROM || 'HTEasy Marketplace <no-reply@hteasy.com>';

  const subject = 'HTEasy — Reyinisyalize modpas ou / Redefinir senha';
  const text = [
    `Bonjou ${userName},`,
    '',
    'Nou resevwa yon demann pou chanje modpas kont HTEasy ou a.',
    `Klike sou lyen sa a (valid pandan 1 èdtan): ${resetUrl}`,
    '',
    'Si se pa ou ki fè demann sa a, inyore imèl sa a.',
  ].join('\n');

  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; color: #1f2937;">
      <h2 style="color: #0051c3; margin-bottom: 12px;">HTEasy Marketplace</h2>
      <p>Bonjou <strong>${userName}</strong>,</p>
      <p>Nou resevwa yon demann pou reyinisyalize modpas kont ou a.</p>
      <p style="margin: 24px 0;">
        <a href="${resetUrl}" style="display: inline-block; background: #0051c3; color: #ffffff; text-decoration: none; font-weight: bold; padding: 12px 24px; border-radius: 8px;">
          Chanje modpas mwen
        </a>
      </p>
      <p style="font-size: 13px; color: #6b7280;">
        Lyen sa a ap ekspire nan <strong>1 èdtan</strong>. Si bouton an pa mache, kopye adrès sa a nan navigatè ou:<br/>
        <a href="${resetUrl}" style="color: #0051c3;">${resetUrl}</a>
      </p>
      <hr style="border: none; border-top: 1px solid #e5e7eb; margin: 20px 0;" />
      <p style="font-size: 12px; color: #9ca3af;">
        Si se pa ou ki fè demann sa a, ou ka inyore mesaj sa a an sekirite.
      </p>
    </div>
  `;

  if (!isSmtpConfigured()) {
    console.log('\n========================================');
    console.log('[HTEasy Mailer - Modo Dev sem SMTP]');
    console.log(`Para: ${to}`);
    console.log(`Link de redefinição: ${resetUrl}`);
    console.log('========================================\n');
    return { delivered: false, previewUrl: resetUrl };
  }

  const port = Number(process.env.SMTP_PORT || 587);
  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure: port === 465,
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
  });

  await transporter.sendMail({
    from,
    to,
    subject,
    text,
    html,
  });

  return { delivered: true };
}

interface SendVerificationCodeEmailParams {
  to: string;
  userName: string;
  code: string;
}

export async function sendEmailVerificationCode({
  to,
  userName,
  code,
}: SendVerificationCodeEmailParams): Promise<{ delivered: boolean; previewCode?: string }> {
  const from =
    process.env.EMAIL_FROM || 'HTEasy Marketplace <no-reply@hteasy.com>';

  const subject = 'HTEasy | Kòd verifikasyon kont ou a';
  const text = [
    `Bonjou ${userName},`,
    '',
    'Mèsi paske ou kreye yon kont sou HTEasy Marketplace.',
    `Kòd verifikasyon ou a se: ${code}`,
    '',
    'Kòd sa a valid pandan 15 minit. Si se pa ou ki kreye kont sa a, inyore imèl sa a.',
  ].join('\n');

  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; color: #1f2937;">
      <h2 style="color: #0051c3; margin-bottom: 12px;">HTEasy Marketplace</h2>
      <p>Bonjou <strong>${userName}</strong>,</p>
      <p>Mèsi paske ou enskri sou HTEasy. Antre kòd 6 chif sa a pou konfime adrès imèl ou:</p>
      <div style="margin: 24px 0; padding: 16px; background: #eff6ff; border: 1px solid #bfdbfe; border-radius: 8px; text-align: center;">
        <span style="font-size: 32px; font-weight: 800; letter-spacing: 8px; color: #0051c3;">${code}</span>
      </div>
      <p style="font-size: 13px; color: #6b7280;">
        Kòd sa a ap ekspire nan <strong>15 minit</strong>. Pa pataje kòd sa a ak pèsonn.
      </p>
      <hr style="border: none; border-top: 1px solid #e5e7eb; margin: 20px 0;" />
      <p style="font-size: 12px; color: #9ca3af;">
        Si se pa ou ki kreye kont sa a, ou ka inyore mesaj sa a an sekirite.
      </p>
    </div>
  `;

  if (!isSmtpConfigured()) {
    console.log('\n========================================');
    console.log('[HTEasy Mailer - Modo Dev sem SMTP]');
    console.log(`Para: ${to}`);
    console.log(`Código de verificação: ${code}`);
    console.log('========================================\n');
    return { delivered: false, previewCode: code };
  }

  const port = Number(process.env.SMTP_PORT || 587);
  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure: port === 465,
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
  });

  await transporter.sendMail({
    from,
    to,
    subject,
    text,
    html,
  });

  return { delivered: true };
}