/** Platforms organizers can enable as donation destinations (not card). */
const RECEIVING_PLATFORMS = Object.freeze([
  'telebirr',
  'mpesa',
  'chapa',
  'cbe',
  'awash',
  'boa',
  'dashen',
  'wegagen',
  'hibret',
  'nib',
  'coop',
  'lion',
  'oromia',
  'zemen',
  'bunna',
  'berhan',
  'abay',
  'addis',
  'global',
  'enat',
  'zamzam',
  'hijra',
  'siinqee',
  'shabelle',
  'gadaa',
  'tsehay',
  'ahadu',
  'amhara',
  'sidama',
  'gohbetoch',
  'tsedey',
  'siket',
  'dbe',
]);

const RECEIVING_PLATFORM_SET = new Set(RECEIVING_PLATFORMS);

function isReceivingPlatform(platform) {
  return RECEIVING_PLATFORM_SET.has(String(platform || '').toLowerCase());
}

function maskAccountNumber(accountNumber) {
  const raw = String(accountNumber || '').replace(/\s/g, '');
  if (!raw) return null;
  if (raw.length <= 4) return `****${raw}`;
  return `****${raw.slice(-4)}`;
}

function normalizeAccountNumber(accountNumber) {
  return String(accountNumber || '').replace(/\s/g, '').trim();
}

/**
 * Validate and normalize receivingAccounts payload from create/update.
 * @returns {{ ok: true, accounts: Array } | { ok: false, error: string, field?: string }}
 */
function parseReceivingAccountsInput(input, { required = false } = {}) {
  if (input === undefined || input === null) {
    if (required) {
      return {
        ok: false,
        error: 'Add at least one receiving account so supporters can donate',
        field: 'receivingAccounts',
      };
    }
    return { ok: true, accounts: null };
  }
  if (!Array.isArray(input)) {
    return {
      ok: false,
      error: 'Receiving accounts must be a list',
      field: 'receivingAccounts',
    };
  }
  if (required && input.length === 0) {
    return {
      ok: false,
      error: 'Add at least one receiving account so supporters can donate',
      field: 'receivingAccounts',
    };
  }

  const seen = new Set();
  const accounts = [];
  for (const item of input) {
    const platform = String(item?.platform || '').toLowerCase().trim();
    if (!isReceivingPlatform(platform)) {
      return {
        ok: false,
        error: `Unsupported receiving platform: ${item?.platform || '(empty)'}`,
        field: 'receivingAccounts',
      };
    }
    if (seen.has(platform)) {
      return {
        ok: false,
        error: `Duplicate receiving platform: ${platform}`,
        field: 'receivingAccounts',
      };
    }
    seen.add(platform);
    const accountNumber = normalizeAccountNumber(item?.accountNumber);
    const userReceivingAccountId = item?.userReceivingAccountId || null;
    // Full number required unless selecting a saved wallet row (server copies it).
    if (
      !userReceivingAccountId &&
      (!accountNumber || accountNumber.length < 4 || accountNumber.length > 100)
    ) {
      return {
        ok: false,
        error: `Enter a valid account number for ${platform}`,
        field: 'receivingAccounts',
      };
    }
    if (accountNumber && (accountNumber.length < 4 || accountNumber.length > 100)) {
      return {
        ok: false,
        error: `Enter a valid account number for ${platform}`,
        field: 'receivingAccounts',
      };
    }
    accounts.push({
      platform,
      accountNumber: accountNumber || null,
      saveToAccount: Boolean(item?.saveToAccount),
      userReceivingAccountId,
    });
  }

  if (required && accounts.length === 0) {
    return {
      ok: false,
      error: 'Add at least one receiving account so supporters can donate',
      field: 'receivingAccounts',
    };
  }

  return { ok: true, accounts };
}

function mapUserReceivingAccount(row, { includeFull = false } = {}) {
  const mapped = {
    id: row.id,
    platform: row.platform,
    accountNumberMasked: maskAccountNumber(row.account_number),
    accountLast4: String(row.account_number || '').slice(-4),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
  // Owner wallet: full number so Settings/create can select without re-typing.
  if (includeFull) mapped.accountNumber = row.account_number;
  return mapped;
}

function mapFundraiserReceivingAccountOwner(row, { includeFull = true } = {}) {
  const mapped = {
    id: row.id,
    platform: row.platform,
    accountNumberMasked: maskAccountNumber(row.account_number),
    accountLast4: String(row.account_number || '').slice(-4),
    userReceivingAccountId: row.user_receiving_account_id || null,
  };
  // Organizer manage/create: full number so they can edit without re-typing.
  if (includeFull) mapped.accountNumber = row.account_number;
  return mapped;
}

module.exports = {
  RECEIVING_PLATFORMS,
  isReceivingPlatform,
  maskAccountNumber,
  normalizeAccountNumber,
  parseReceivingAccountsInput,
  mapUserReceivingAccount,
  mapFundraiserReceivingAccountOwner,
};
