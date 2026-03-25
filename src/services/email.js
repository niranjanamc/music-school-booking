const nodemailer = require('nodemailer');
require('dotenv').config();

let transporter = null;

function getTransporter() {
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST || 'smtp.gmail.com',
      port: parseInt(process.env.SMTP_PORT) || 587,
      secure: process.env.SMTP_SECURE === 'true',
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS,
      },
    });
  }
  return transporter;
}

async function sendEmail({ to, subject, html, text }) {
  if (!process.env.SMTP_USER || process.env.SMTP_USER.startsWith('your_')) {
    console.log(`\n📧 [EMAIL DEV MODE] To: ${to}\n   Subject: ${subject}\n   Body: ${text || html}\n`);
    return { success: true, dev: true };
  }

  try {
    const info = await getTransporter().sendMail({
      from: process.env.EMAIL_FROM || `"Music School" <${process.env.SMTP_USER}>`,
      to,
      subject,
      html,
      text,
    });
    return { success: true, messageId: info.messageId };
  } catch (err) {
    console.error('Email send error:', err.message);
    return { success: false, error: err.message };
  }
}

async function sendOTPEmail(email, otp, appName = 'Music School') {
  return sendEmail({
    to: email,
    subject: `Your ${appName} verification code`,
    html: `
      <div style="font-family:sans-serif;max-width:480px;margin:0 auto">
        <h2 style="color:#6366f1">${appName}</h2>
        <p>Your verification code is:</p>
        <div style="font-size:36px;font-weight:bold;letter-spacing:8px;color:#1e293b;padding:20px;background:#f1f5f9;border-radius:8px;text-align:center">
          ${otp}
        </div>
        <p style="color:#64748b;font-size:14px">Valid for ${process.env.OTP_EXPIRES_MINUTES || 10} minutes. Do not share this code.</p>
      </div>`,
    text: `Your ${appName} verification code is: ${otp}. Valid for ${process.env.OTP_EXPIRES_MINUTES || 10} minutes.`,
  });
}

async function sendWelcomeEmail(email, name, tempPassword, appUrl, schoolName) {
  return sendEmail({
    to: email,
    subject: `Welcome to ${schoolName} — Your Account Details`,
    html: `
      <div style="font-family:sans-serif;max-width:480px;margin:0 auto">
        <h2 style="color:#6366f1">${schoolName}</h2>
        <p>Hi ${name},</p>
        <p>Your account has been created! Here are your login details:</p>
        <div style="background:#f1f5f9;border-radius:8px;padding:16px;margin:16px 0">
          <p style="margin:4px 0"><strong>Login:</strong> ${email}</p>
          <p style="margin:4px 0"><strong>Temporary Password:</strong> <code>${tempPassword}</code></p>
        </div>
        <p>Please <a href="${appUrl}" style="color:#6366f1">log in</a> and change your password immediately.</p>
        <p style="color:#64748b;font-size:13px">If you did not expect this email, please contact your school admin.</p>
      </div>`,
    text: `Hi ${name}, your account at ${schoolName} is ready. Login: ${email}, Temp Password: ${tempPassword}. Visit ${appUrl} to get started.`,
  });
}

async function sendBookingConfirmationEmail(email, name, booking) {
  return sendEmail({
    to: email,
    subject: `Class Booking Confirmed — ${booking.streamName}`,
    html: `
      <div style="font-family:sans-serif;max-width:480px;margin:0 auto">
        <h2 style="color:#6366f1">Booking Confirmed! 🎵</h2>
        <p>Hi ${name}, your class is booked:</p>
        <div style="background:#f1f5f9;border-radius:8px;padding:16px;margin:16px 0">
          <p style="margin:4px 0"><strong>Stream:</strong> ${booking.streamName}</p>
          <p style="margin:4px 0"><strong>Teacher:</strong> ${booking.teacherName}</p>
          <p style="margin:4px 0"><strong>Date:</strong> ${booking.date}</p>
          <p style="margin:4px 0"><strong>Time:</strong> ${booking.startTime} – ${booking.endTime}</p>
        </div>
        <p style="color:#64748b;font-size:13px">Need to cancel? Please do so at least ${booking.cancellationHours || 2} hours before the class.</p>
      </div>`,
    text: `Booking confirmed for ${booking.streamName} with ${booking.teacherName} on ${booking.date} at ${booking.startTime}.`,
  });
}

module.exports = { sendEmail, sendOTPEmail, sendWelcomeEmail, sendBookingConfirmationEmail };
