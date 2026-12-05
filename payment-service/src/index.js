const crypto = require('crypto');
const express = require('express');

const app = express();
const PORT = process.env.PORT || 4001;

app.disable('x-powered-by');
app.use(express.json({ limit: '100kb' }));

/** In-memory store — swap for Redis/DB when wiring real rails */
const intents = new Map();
const intentsByIdempotencyKey = new Map();

/** Server-to-server only: the API authenticates with a shared key. */
function requireApiKey(req, res, next) {
  const expected = process.env.PAYMENT_SERVICE_API_KEY;
  if (!expected) return next();
  const presented = Buffer.from(String(req.get('x-api-key') || ''));
  const wanted = Buffer.from(expected);
  if (presented.length !== wanted.length || !crypto.timingSafeEqual(presented, wanted)) {
    return res.status(401).json({ error: 'Invalid API key' });
  }
  return next();
}

app.use('/v1', requireApiKey);

const METHODS = [
  {
    id: 'card',
    name: 'Card',
    category: 'card',
    status: 'active',
    fields: ['number', 'expiry', 'cvc'],
  },
  {
    id: 'telebirr',
    name: 'Telebirr',
    category: 'mobile_money',
    status: 'active',
    fields: ['phone'],
  },
  {
    id: 'mpesa',
    name: 'M-Pesa',
    category: 'mobile_money',
    status: 'active',
    fields: ['phone'],
  },
  {
    id: 'cbe',
    name: 'CBE Birr',
    category: 'bank',
    status: 'active',
    fields: ['accountNumber', 'phone'],
  },
  {
    id: 'boa',
    name: 'Bank of Abyssinia',
    category: 'bank',
    status: 'active',
    fields: ['accountNumber', 'phone'],
  },
  {
    id: 'awash',
    name: 'Awash Bank',
    category: 'bank',
    status: 'active',
    fields: ['accountNumber', 'phone'],
  },
  {
    id: 'chapa',
    name: 'Chapa',
    category: 'aggregator',
    status: 'active',
    fields: ['phone'],
  },
];

const ADDITIONAL_ETHIOPIAN_BANKS = [
  ['dashen', 'Dashen Bank'],
  ['wegagen', 'Wegagen Bank'],
  ['hibret', 'Hibret Bank'],
  ['nib', 'Nib International Bank'],
  ['coop', 'Cooperative Bank of Oromia'],
  ['lion', 'Lion International Bank'],
  ['oromia', 'Oromia Bank'],
  ['zemen', 'Zemen Bank'],
  ['bunna', 'Bunna Bank'],
  ['berhan', 'Berhan Bank'],
  ['abay', 'Abay Bank'],
  ['addis', 'Addis International Bank'],
  ['global', 'Global Bank Ethiopia'],
  ['enat', 'Enat Bank'],
  ['zamzam', 'ZamZam Bank'],
  ['hijra', 'Hijra Bank'],
  ['siinqee', 'Siinqee Bank'],
  ['shabelle', 'Shabelle Bank'],
  ['gadaa', 'Gadaa Bank'],
  ['tsehay', 'Tsehay Bank'],
  ['ahadu', 'Ahadu Bank'],
  ['amhara', 'Amhara Bank'],
  ['sidama', 'Sidama Bank'],
  ['gohbetoch', 'Goh Betoch Bank'],
  ['tsedey', 'Tsedey Bank'],
  ['siket', 'Siket Bank'],
  ['dbe', 'Development Bank of Ethiopia'],
];

METHODS.push(
  ...ADDITIONAL_ETHIOPIAN_BANKS.map(([id, name]) => ({
    id,
    name,
    category: 'bank',
    status: 'active',
    fields: ['accountNumber', 'phone'],
  }))
);

const METHOD_IDS = new Set(METHODS.map((m) => m.id));

app.get('/health', (_req, res) => {
  res.json({ status: 'ok', service: 'hulufund-payments', mode: 'mock_multi_provider' });
});

app.get('/v1/providers', (_req, res) => {
  res.json({
    mode: 'mock',
    available: METHODS,
    note: 'All providers are sandbox mocks. Use phone/account ending in 0000 to simulate decline.',
  });
});

/**
 * Unified payment intent for card + Ethiopian/African rails (mock).
 * Real Telebirr / M-Pesa / CBE / BOA SDKs can plug in behind the same contract later.
 */
app.post('/v1/payment-intents', (req, res) => {
  const {
    amount,
    currency = 'ETB',
    donationId,
    campaignId,
    campaignTitle,
    paymentMethod = {},
    destination = null,
    metadata = {},
  } = req.body;

  if (!amount || amount <= 0 || !donationId) {
    return res.status(400).json({ error: 'amount and donationId are required' });
  }

  const methodType = String(paymentMethod.type || 'card').toLowerCase();
  if (!METHOD_IDS.has(methodType)) {
    return res.status(400).json({
      error: `Unsupported payment method: ${methodType}`,
      supported: [...METHOD_IDS],
    });
  }

  const idempotencyKey = req.get('idempotency-key');
  if (idempotencyKey && intentsByIdempotencyKey.has(idempotencyKey)) {
    const previous = intents.get(intentsByIdempotencyKey.get(idempotencyKey));
    return res.status(previous.status === 'failed' ? 402 : 200).json(previous);
  }

  const id = `pi_${crypto.randomUUID().replace(/-/g, '')}`;
  if (idempotencyKey) intentsByIdempotencyKey.set(idempotencyKey, id);
  const methodMeta = METHODS.find((m) => m.id === methodType);

  // Non-card rails deposit to the organizer's receiving account (server-supplied).
  let destinationMeta = null;
  if (methodType !== 'card') {
    const destPlatform = String(destination?.platform || '').toLowerCase();
    const destAccount = String(destination?.accountNumber || '').replace(/\s/g, '');
    if (!destination || destPlatform !== methodType || destAccount.length < 4) {
      return res.status(400).json({
        error: `${methodMeta.name} requires a destination receiving account from the fundraiser`,
      });
    }
    destinationMeta = {
      platform: destPlatform,
      accountLast4: destAccount.slice(-4),
    };
  }

  // Shared sandbox decline rule: donor identifier ending in 0000 (never the destination).
  const declineToken = String(
    paymentMethod.number || paymentMethod.phone || paymentMethod.accountNumber || ''
  ).replace(/\s/g, '');

  if (declineToken && declineToken.endsWith('0000')) {
    const failed = {
      id,
      object: 'payment_intent',
      status: 'failed',
      amount: Number(amount),
      currency: currency.toUpperCase(),
      provider: methodType,
      failure_code: 'payment_declined',
      failure_message: `${methodMeta.name} payment declined (sandbox test: value ending in 0000).`,
      donationId,
      campaignId,
      payment_method: { type: methodType },
      destination: destinationMeta
        ? { platform: destinationMeta.platform, accountLast4: destinationMeta.accountLast4 }
        : undefined,
    };
    intents.set(id, failed);
    return res.status(402).json(failed);
  }

  // Light mock validation per method (donor source fields)
  if (methodType === 'card') {
    const number = String(paymentMethod.number || '').replace(/\s/g, '');
    if (number && number.length < 12) {
      return res.status(400).json({ error: 'Card number looks too short' });
    }
  } else if (methodMeta.category === 'mobile_money' || methodType === 'chapa') {
    const phone = String(paymentMethod.phone || '').replace(/\s/g, '');
    if (!phone || phone.length < 9) {
      return res.status(400).json({ error: `${methodMeta.name} requires a valid phone number` });
    }
  } else if (methodMeta.category === 'bank') {
    const account = String(paymentMethod.accountNumber || '').replace(/\s/g, '');
    if (!account || account.length < 6) {
      return res.status(400).json({
        error: `${methodMeta.name} requires your account number to authorize the transfer`,
      });
    }
  }

  const intent = {
    id,
    object: 'payment_intent',
    status: 'succeeded',
    amount: Number(amount),
    currency: currency.toUpperCase(),
    provider: methodType,
    payment_method: {
      type: methodType,
      brand: paymentMethod.brand || methodMeta.name,
      last4: declineToken ? declineToken.slice(-4) : '****',
      phone: paymentMethod.phone
        ? `***${String(paymentMethod.phone).slice(-4)}`
        : undefined,
      accountLast4: paymentMethod.accountNumber
        ? String(paymentMethod.accountNumber).replace(/\s/g, '').slice(-4)
        : undefined,
    },
    destination: destinationMeta,
    donationId,
    campaignId,
    campaignTitle,
    metadata: {
      ...metadata,
      mock: true,
      providerName: methodMeta.name,
    },
    created: Math.floor(Date.now() / 1000),
  };

  intents.set(id, intent);
  return res.status(201).json(intent);
});

app.get('/v1/payment-intents/:id', (req, res) => {
  const intent = intents.get(req.params.id);
  if (!intent) return res.status(404).json({ error: 'Not found' });
  return res.json(intent);
});

/**
 * Every rail here is a sandbox mock that approves any card. Running it in production would
 * record donations that were never charged, so it must be an explicit staging decision.
 */
function assertSafeToStart() {
  if (process.env.NODE_ENV !== 'production') return;
  if (process.env.ALLOW_SANDBOX_PAYMENTS !== 'true') {
    throw new Error(
      'Refusing to start in production: only sandbox payment providers are implemented. ' +
        'Integrate a live provider, or set ALLOW_SANDBOX_PAYMENTS=true for a staging environment.'
    );
  }
  if (!process.env.PAYMENT_SERVICE_API_KEY) {
    throw new Error('Refusing to start in production: PAYMENT_SERVICE_API_KEY is not set');
  }
}

if (require.main === module) {
  assertSafeToStart();
  app.listen(PORT, () => {
    console.log(`huluFund payment service on :${PORT} (mock multi-provider)`);
  });
}

module.exports = { app, assertSafeToStart };
