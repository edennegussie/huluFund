const bcrypt = require('bcryptjs');
const crypto = require('crypto');

const OTP_TTL_MS = 10 * 60 * 1000;
const OTP_LENGTH = 6;
const MAX_ATTEMPTS = 5;

function normalizePhone(raw) {
  let p = String(raw || '').replace(/[\s\-()]/g, '');
  if (!p) return '';
  if (p.startsWith('09') && p.length === 10) p = `+251${p.slice(1)}`;
  else if (/^9\d{8}$/.test(p)) p = `+251${p}`;
  else if (p.startsWith('251') && !p.startsWith('+')) p = `+${p}`;
  else if (!p.startsWith('+') && /^\d{9,15}$/.test(p)) p = `+${p}`;
  return p;
}

function normalizeDestination(channel, destination) {
  if (channel === 'phone') return normalizePhone(destination);
  return String(destination || '')
    .trim()
    .toLowerCase();
}

function generateOtpCode() {
  const n = crypto.randomInt(0, 10 ** OTP_LENGTH);
  return String(n).padStart(OTP_LENGTH, '0');
}

async function hashOtp(code) {
  return bcrypt.hash(code, 8);
}

async function compareOtp(code, hash) {
  return bcrypt.compare(code, hash);
}

function otpExpiresAt() {
  return new Date(Date.now() + OTP_TTL_MS);
}

function isDevOtpVisible() {
  return process.env.NODE_ENV !== 'production';
}

module.exports = {
  OTP_TTL_MS,
  MAX_ATTEMPTS,
  normalizePhone,
  normalizeDestination,
  generateOtpCode,
  hashOtp,
  compareOtp,
  otpExpiresAt,
  isDevOtpVisible,
};
