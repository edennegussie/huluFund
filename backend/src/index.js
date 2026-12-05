require('dotenv').config();
const { assertProductionConfig } = require('./config/env');
const { createApp } = require('./app');
const db = require('./config/db');
const { waitForDb, ensureDemoData } = require('./bootstrap');
const { startMaintenance } = require('./services/maintenance');

const PORT = process.env.PORT || 4000;

async function start() {
  assertProductionConfig();
  await waitForDb();
  await ensureDemoData();
  const stopMaintenance = startMaintenance();
  const server = createApp().listen(PORT, () => {
    console.log(`huluFund API listening on :${PORT}`);
  });

  let shuttingDown = false;
  const shutdown = (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`${signal} received — draining connections`);
    stopMaintenance();
    server.close(() => {
      db.pool.end().finally(() => process.exit(0));
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

start().catch((err) => {
  console.error('Failed to start API', err);
  process.exit(1);
});
