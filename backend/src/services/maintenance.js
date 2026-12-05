const db = require('../config/db');

const SIX_HOURS_MS = 6 * 60 * 60 * 1000;

function retentionDays() {
  const days = Number(process.env.API_LOG_RETENTION_DAYS);
  return Number.isFinite(days) && days > 0 ? Math.floor(days) : 90;
}

/** Purge rows that only grow: request logs (contain PII), used/expired OTPs, dead refresh tokens. */
async function runMaintenance() {
  const logs = await db.query(
    `DELETE FROM api_request_logs WHERE created_at < NOW() - make_interval(days => $1)`,
    [retentionDays()]
  );
  const otps = await db.query(
    `DELETE FROM auth_otps WHERE created_at < NOW() - INTERVAL '1 day'`
  );
  const tokens = await db.query(
    `DELETE FROM refresh_tokens
     WHERE expires_at < NOW() - INTERVAL '30 days'
        OR revoked_at < NOW() - INTERVAL '30 days'`
  );
  return { requestLogs: logs.rowCount, otps: otps.rowCount, refreshTokens: tokens.rowCount };
}

function startMaintenance() {
  const tick = () =>
    runMaintenance().catch((err) => console.error('Maintenance run failed:', err.message));
  tick();
  const timer = setInterval(tick, SIX_HOURS_MS);
  timer.unref();
  return () => clearInterval(timer);
}

module.exports = { runMaintenance, startMaintenance };
