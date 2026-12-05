/**
 * Manual seed: `npm run seed` (the same idempotent demo data the API applies on boot).
 * `npm run seed -- --reset-demo-passwords` restores the demo accounts' password.
 */
require('dotenv').config();
const bcrypt = require('bcryptjs');
const db = require('./config/db');
const { waitForDb, runMigrations, seedDemoData, DEMO_PASSWORD } = require('./bootstrap');

const DEMO_EMAILS = [
  'admin@hulufund.com',
  'manager@hulufund.com',
  'sara@example.com',
  'dawit@example.com',
  'mekdes@example.com',
  'abel@example.com',
  'hana@example.com',
  'samuel@example.com',
  'rahel@example.com',
];

async function main() {
  await waitForDb();
  await runMigrations();
  await seedDemoData();

  if (process.argv.includes('--reset-demo-passwords')) {
    const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);
    await db.query(`UPDATE users SET password_hash = $1 WHERE email = ANY($2)`, [
      passwordHash,
      DEMO_EMAILS,
    ]);
    console.log('Demo passwords reset.');
  }

  console.log(`Seed complete. Demo login: sara@example.com / ${DEMO_PASSWORD}`);
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
