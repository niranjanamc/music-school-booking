const { OtpToken } = require('../models');
const { Op } = require('sequelize');
require('dotenv').config();

const OTP_EXPIRES_MINUTES = parseInt(process.env.OTP_EXPIRES_MINUTES) || 10;

function generateOTP(length = 6) {
  let otp = '';
  for (let i = 0; i < length; i++) {
    otp += Math.floor(Math.random() * 10);
  }
  return otp;
}

async function createOTP(identifier, type = 'login') {
  // Invalidate any existing unused OTPs for this identifier + type
  await OtpToken.update(
    { used: true },
    {
      where: {
        identifier,
        type,
        used: false,
        expires_at: { [Op.gt]: new Date() },
      },
    }
  );

  const token = generateOTP(6);
  const expires_at = new Date(Date.now() + OTP_EXPIRES_MINUTES * 60 * 1000);

  await OtpToken.create({ identifier, token, type, expires_at });
  return token;
}

async function verifyOTP(identifier, token, type = 'login') {
  const otp = await OtpToken.findOne({
    where: {
      identifier,
      type,
      used: false,
      expires_at: { [Op.gt]: new Date() },
    },
    order: [['created_at', 'DESC']],
  });

  if (!otp) return { valid: false, reason: 'OTP not found or expired' };
  if (otp.attempts >= 5) return { valid: false, reason: 'Too many attempts' };

  if (otp.token !== token) {
    await otp.increment('attempts');
    return { valid: false, reason: 'Invalid OTP' };
  }

  await otp.update({ used: true });
  return { valid: true };
}

module.exports = { createOTP, verifyOTP, generateOTP };
