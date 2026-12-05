/** Platforms organizers can enable as donation destinations (excludes card). */
export const RECEIVING_PLATFORMS = [
  { id: 'telebirr', labelKey: 'donate.methodTelebirr', kind: 'mobile' },
  { id: 'mpesa', labelKey: 'donate.methodMpesa', kind: 'mobile' },
  { id: 'cbe', labelKey: 'donate.methodCbe', kind: 'bank' },
  { id: 'boa', labelKey: 'donate.methodBoa', kind: 'bank' },
  { id: 'awash', labelKey: 'donate.methodAwash', kind: 'bank' },
  { id: 'chapa', labelKey: 'donate.methodChapa', kind: 'mobile' },
];

export function platformLabelKey(id) {
  return RECEIVING_PLATFORMS.find((p) => p.id === id)?.labelKey || id;
}

export function maskAccount(accountNumber) {
  const raw = String(accountNumber || '').replace(/\s/g, '');
  if (!raw) return '';
  if (raw.length <= 4) return `****${raw}`;
  return `****${raw.slice(-4)}`;
}
