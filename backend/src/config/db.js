const { Pool, types } = require('pg');

// Keep SQL DATE values (e.g. date_of_birth) as 'YYYY-MM-DD' — no timezone shift.
types.setTypeParser(1082, (value) => value);

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 20,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
});

pool.on('error', (err) => {
  console.error('Unexpected Postgres error', err);
});

module.exports = {
  query: (text, params) => pool.query(text, params),
  pool,
};
