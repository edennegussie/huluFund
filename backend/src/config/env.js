/** Values published in README/.env.example/docker-compose — never acceptable in production. */
const KNOWN_DEV_SECRETS = new Set([
  'hulufund_dev_jwt_secret_change_me',
  'dev_webhook_secret',
  'dev_payment_service_key',
  'hulufund_secret',
]);

function isProduction() {
  return process.env.NODE_ENV === 'production';
}

/** Demo accounts (incl. a super admin with a published password) are dev-only by default. */
function shouldSeedDemoData() {
  const flag = process.env.SEED_DEMO_DATA;
  if (flag === 'true') return true;
  if (flag === 'false') return false;
  return !isProduction();
}

function secretProblem(name, { minLength }) {
  const value = process.env[name];
  if (!value) return `${name} is not set`;
  if (KNOWN_DEV_SECRETS.has(value)) return `${name} uses a published development default`;
  if (value.length < minLength) return `${name} must be at least ${minLength} characters`;
  return null;
}

/** Collect configuration that would make a production deployment unsafe. */
function productionConfigProblems() {
  const problems = [
    secretProblem('JWT_SECRET', { minLength: 32 }),
    secretProblem('PAYMENT_WEBHOOK_SECRET', { minLength: 24 }),
    secretProblem('PAYMENT_SERVICE_API_KEY', { minLength: 24 }),
  ].filter(Boolean);

  if (process.env.SEED_DEMO_DATA === 'true') {
    problems.push('SEED_DEMO_DATA=true would create demo accounts with a published password');
  }
  const cors = String(process.env.CORS_ORIGIN || '*').trim();
  if (!cors || cors === '*') {
    problems.push('CORS_ORIGIN must list the web and admin origins explicitly');
  }
  const dbPassword = (() => {
    try {
      return decodeURIComponent(new URL(process.env.DATABASE_URL || '').password || '');
    } catch {
      return '';
    }
  })();
  if (KNOWN_DEV_SECRETS.has(dbPassword)) {
    problems.push('DATABASE_URL uses the published development database password');
  }
  return problems;
}

function assertProductionConfig() {
  if (!isProduction()) {
    if (!process.env.JWT_SECRET) {
      throw new Error('JWT_SECRET is not set (copy .env.example to .env)');
    }
    return;
  }
  const problems = productionConfigProblems();
  if (problems.length) {
    throw new Error(`Refusing to start in production:\n - ${problems.join('\n - ')}`);
  }
}

module.exports = {
  isProduction,
  shouldSeedDemoData,
  productionConfigProblems,
  assertProductionConfig,
};
