const PAYMENT_URL = process.env.PAYMENT_SERVICE_URL || 'http://localhost:4001';
const TIMEOUT_MS = Number(process.env.PAYMENT_SERVICE_TIMEOUT_MS) || 15_000;

function serviceHeaders(extra = {}) {
  const headers = { ...extra };
  if (process.env.PAYMENT_SERVICE_API_KEY) headers['x-api-key'] = process.env.PAYMENT_SERVICE_API_KEY;
  return headers;
}

async function createPaymentIntent(payload) {
  const res = await fetch(`${PAYMENT_URL}/v1/payment-intents`, {
    method: 'POST',
    headers: serviceHeaders({
      'Content-Type': 'application/json',
      // Lets the provider de-duplicate retries of the same donation.
      'Idempotency-Key': String(payload.donationId),
    }),
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message =
      data.failure_message || data.error || `Payment service responded ${res.status}`;
    const err = new Error(message);
    err.status = res.status;
    err.data = data;
    throw err;
  }

  return data;
}

async function getPaymentIntent(id) {
  const res = await fetch(`${PAYMENT_URL}/v1/payment-intents/${encodeURIComponent(id)}`, {
    headers: serviceHeaders(),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error('Payment intent not found');
  return res.json();
}

async function listProviders() {
  const res = await fetch(`${PAYMENT_URL}/v1/providers`, {
    headers: serviceHeaders(),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error('Could not load payment providers');
  return res.json();
}

module.exports = { createPaymentIntent, getPaymentIntent, listProviders };
