"use strict";

const nodemailer = require("nodemailer");

async function getSmtpConfig(store) {
  const { row, profile } = await store.getSmtpRowAndProfile();

  const host = (row?.host || process.env.SMTP_HOST || "smtp.gmail.com").trim();
  const port = Number(row?.port || process.env.SMTP_PORT || 465);
  const secure =
    row && row.user
      ? Boolean(row.secure)
      : process.env.SMTP_SECURE !== undefined
      ? process.env.SMTP_SECURE === "true"
      : port === 465;
  const user = (row?.user || process.env.SMTP_USER || "").trim();
  const pass = row?.pass || process.env.SMTP_PASS || "";
  const notifyEmail = (row?.notify_email || process.env.NOTIFY_EMAIL || profile?.email || "").trim();

  return {
    configured: Boolean(host && user && pass && notifyEmail),
    host,
    port,
    secure,
    user,
    hasPass: Boolean(pass),
    pass,
    notifyEmail,
    ownerName: profile?.name || "Portfolio Owner"
  };
}

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

async function sendContactNotification(store, { name, email, subject, message }) {
  const cfg = await getSmtpConfig(store);
  if (!cfg.configured) {
    return { sent: false, status: "not_configured" };
  }

  const transporter = nodemailer.createTransport({
    host: cfg.host,
    port: cfg.port,
    secure: cfg.secure,
    auth: {
      user: cfg.user,
      pass: cfg.pass
    }
  });

  const cleanSubject = subject || "Portfolio Inquiry";
  await transporter.sendMail({
    from: `"Portfolio Contact (${cfg.ownerName})" <${cfg.user}>`,
    to: cfg.notifyEmail,
    replyTo: `"${name.replace(/"/g, "")}" <${email}>`,
    subject: `[Portfolio] ${cleanSubject}`,
    text: [
      "New message from your portfolio contact form:",
      "",
      `Name: ${name}`,
      `Email: ${email}`,
      `Subject: ${cleanSubject}`,
      "",
      "Message:",
      message
    ].join("\n"),
    html: `
      <div style="font-family: system-ui, sans-serif; line-height: 1.6; color: #0f172a;">
        <h2 style="margin: 0 0 12px;">New Portfolio Contact Message</h2>
        <p><strong>Name:</strong> ${escapeHtml(name)}</p>
        <p><strong>Email:</strong> <a href="mailto:${escapeHtml(email)}">${escapeHtml(email)}</a></p>
        <p><strong>Subject:</strong> ${escapeHtml(cleanSubject)}</p>
        <hr style="border: none; border-top: 1px solid #cbd5e1; margin: 16px 0;" />
        <p style="white-space: pre-wrap;">${escapeHtml(message)}</p>
      </div>
    `
  });

  return { sent: true, status: "sent", to: cfg.notifyEmail };
}

module.exports = { getSmtpConfig, sendContactNotification };
