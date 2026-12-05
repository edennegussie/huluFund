export const CURRENCIES = [
  { code: 'ETB', label: 'ETB — Ethiopian Birr', primary: true },
  { code: 'USD', label: 'USD — US Dollar', primary: false },
];

export const DEFAULT_CURRENCY = 'ETB';

export const GOAL_PRESETS = {
  ETB: [5000, 25000, 50000, 100000],
  USD: [100, 500, 1000, 5000],
};

export const DONATE_PRESETS = {
  ETB: [100, 500, 1000, 2500],
  USD: [20, 50, 100, 250],
};

/** Always show currency code (ETB / USD) — never a bare $ symbol. */
export function money(amount, currency = DEFAULT_CURRENCY) {
  const code = (currency || DEFAULT_CURRENCY).toUpperCase();
  const value = Number(amount) || 0;
  const formatted = new Intl.NumberFormat(undefined, {
    maximumFractionDigits: 0,
  }).format(value);
  return `${code} ${formatted}`;
}
