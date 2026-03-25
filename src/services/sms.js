require('dotenv').config();

const DEV_MODE = process.env.SMS_DEV_MODE === 'true' || process.env.NODE_ENV === 'development';

let twilioClient = null;

function getTwilioClient() {
  if (!twilioClient) {
    const sid = process.env.TWILIO_ACCOUNT_SID;
    const token = process.env.TWILIO_AUTH_TOKEN;
    if (!sid || !token || sid.startsWith('your_')) {
      return null;
    }
    const twilio = require('twilio');
    twilioClient = twilio(sid, token);
  }
  return twilioClient;
}

/**
 * Send an SMS message.
 * In dev mode, logs to console instead of sending real SMS.
 */
async function sendSMS(to, message) {
  // Normalize phone number
  const phone = to.startsWith('+') ? to : `+${to}`;

  if (DEV_MODE || !getTwilioClient()) {
    console.log(`\n📱 [SMS DEV MODE] To: ${phone}\n   Message: ${message}\n`);
    return { success: true, dev: true };
  }

  try {
    const result = await getTwilioClient().messages.create({
      body: message,
      from: process.env.TWILIO_PHONE_NUMBER,
      to: phone,
    });
    return { success: true, sid: result.sid };
  } catch (err) {
    console.error('SMS send error:', err.message);
    return { success: false, error: err.message };
  }
}

async function sendOTP(phone, otp, appName = 'Music School') {
  const message = `Your ${appName} verification code is: ${otp}. Valid for ${process.env.OTP_EXPIRES_MINUTES || 10} minutes. Do not share this code.`;
  return sendSMS(phone, message);
}

module.exports = { sendSMS, sendOTP };
