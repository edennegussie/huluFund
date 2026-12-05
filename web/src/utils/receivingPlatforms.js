/** Platforms organizers can enable as donation destinations (excludes card). */
export const RECEIVING_PLATFORMS = [
  { id: 'telebirr', labelKey: 'donate.methodTelebirr', kind: 'mobile', mark: 't', color: '#f59e0b' },
  { id: 'mpesa', labelKey: 'donate.methodMpesa', kind: 'mobile', mark: 'M', color: '#43b02a' },
  { id: 'chapa', labelKey: 'donate.methodChapa', kind: 'mobile', mark: 'C', color: '#6f2cff' },
  { id: 'cbe', labelKey: 'donate.methodCbe', kind: 'bank', mark: 'CBE', color: '#6b2d84' },
  { id: 'awash', labelKey: 'donate.methodAwash', kind: 'bank', mark: 'A', color: '#f58220' },
  { id: 'boa', labelKey: 'donate.methodBoa', kind: 'bank', mark: 'BOA', color: '#7b1f3a' },
  { id: 'dashen', labelKey: 'donate.methodDashen', kind: 'bank', mark: 'D', color: '#ed1c24' },
  { id: 'wegagen', labelKey: 'donate.methodWegagen', kind: 'bank', mark: 'W', color: '#1e4d8f' },
  { id: 'hibret', labelKey: 'donate.methodHibret', kind: 'bank', mark: 'H', color: '#265b3f' },
  { id: 'nib', labelKey: 'donate.methodNib', kind: 'bank', mark: 'NIB', color: '#146c94' },
  { id: 'coop', labelKey: 'donate.methodCoop', kind: 'bank', mark: 'CO', color: '#008b5b' },
  { id: 'lion', labelKey: 'donate.methodLion', kind: 'bank', mark: 'L', color: '#c79422' },
  { id: 'oromia', labelKey: 'donate.methodOromia', kind: 'bank', mark: 'OB', color: '#007f4e' },
  { id: 'zemen', labelKey: 'donate.methodZemen', kind: 'bank', mark: 'Z', color: '#6c2b85' },
  { id: 'bunna', labelKey: 'donate.methodBunna', kind: 'bank', mark: 'B', color: '#6b3f21' },
  { id: 'berhan', labelKey: 'donate.methodBerhan', kind: 'bank', mark: 'BB', color: '#ef7f1a' },
  { id: 'abay', labelKey: 'donate.methodAbay', kind: 'bank', mark: 'AB', color: '#1d5e9f' },
  { id: 'addis', labelKey: 'donate.methodAddis', kind: 'bank', mark: 'AD', color: '#8b2332' },
  { id: 'global', labelKey: 'donate.methodGlobal', kind: 'bank', mark: 'G', color: '#155e75' },
  { id: 'enat', labelKey: 'donate.methodEnat', kind: 'bank', mark: 'E', color: '#b51f67' },
  { id: 'zamzam', labelKey: 'donate.methodZamzam', kind: 'bank', mark: 'ZZ', color: '#16834b' },
  { id: 'hijra', labelKey: 'donate.methodHijra', kind: 'bank', mark: 'HJ', color: '#136f63' },
  { id: 'siinqee', labelKey: 'donate.methodSiinqee', kind: 'bank', mark: 'S', color: '#218c4a' },
  { id: 'shabelle', labelKey: 'donate.methodShabelle', kind: 'bank', mark: 'SH', color: '#1769aa' },
  { id: 'gadaa', labelKey: 'donate.methodGadaa', kind: 'bank', mark: 'G', color: '#2d7a3e' },
  { id: 'tsehay', labelKey: 'donate.methodTsehay', kind: 'bank', mark: 'T', color: '#e49b0f' },
  { id: 'ahadu', labelKey: 'donate.methodAhadu', kind: 'bank', mark: 'AH', color: '#0b6d84' },
  { id: 'amhara', labelKey: 'donate.methodAmhara', kind: 'bank', mark: 'AM', color: '#26734d' },
  { id: 'sidama', labelKey: 'donate.methodSidama', kind: 'bank', mark: 'SI', color: '#1e7196' },
  { id: 'gohbetoch', labelKey: 'donate.methodGohBetoch', kind: 'bank', mark: 'GB', color: '#334c7d' },
  { id: 'tsedey', labelKey: 'donate.methodTsedey', kind: 'bank', mark: 'TS', color: '#28854c' },
  { id: 'siket', labelKey: 'donate.methodSiket', kind: 'bank', mark: 'SK', color: '#7452a3' },
  { id: 'dbe', labelKey: 'donate.methodDbe', kind: 'bank', mark: 'DBE', color: '#315f42' },
];

export function platformLabelKey(id) {
  return RECEIVING_PLATFORMS.find((p) => p.id === id)?.labelKey || id;
}

export function receivingPlatform(id) {
  return RECEIVING_PLATFORMS.find((p) => p.id === id);
}

export function maskAccount(accountNumber) {
  const raw = String(accountNumber || '').replace(/\s/g, '');
  if (!raw) return '';
  if (raw.length <= 4) return `****${raw}`;
  return `****${raw.slice(-4)}`;
}
