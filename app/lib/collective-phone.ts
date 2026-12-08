import {isSupportedCountry, parsePhoneNumberFromString, type CountryCode} from 'libphonenumber-js/min';

export const collectiveSmsConsentVersion = 'collective-application-v2-2026-12-08';

export const marketingConsentVersion = 'formal-promotional-v1-2026-12-08';

function parseInternationalPhone(value: unknown) {
  if (typeof value !== 'string' || value.length > 48 || !/^\+[\d\s().-]+$/.test(value.trim())) return null;
  const parsed = parsePhoneNumberFromString(value.trim(), {extract: false});
  return parsed?.isValid() && /^\+[1-9]\d{6,14}$/.test(parsed.number) ? parsed : null;
}

export function normalizeCollectivePhone(value: unknown): string | null {
  return parseInternationalPhone(value)?.number ?? null;
}

export function acceptsNorthAmericanFormat(countries: readonly string[]) {
  return countries.length > 0 && countries.every(country => country === 'US' || country === 'CA');
}

export function normalizeMemberInputPhone(value: unknown, countries: readonly string[]): string | null {
  if (typeof value !== 'string' || value.length > 48) return null;
  const raw = value.trim();
  if (!raw.startsWith('+') && acceptsNorthAmericanFormat(countries) && /^[\d\s().-]+$/.test(raw)) {
    const digits = raw.replace(/\D/g, '');
    if (digits.length === 10) return normalizeCollectivePhone('+1' + digits);
    if (digits.length === 11 && digits.startsWith('1')) return normalizeCollectivePhone('+' + digits);
    return null;
  }
  return normalizeCollectivePhone(raw);
}

declare global {
  interface Env {
    FORMAL_SMS_SENDING_COUNTRIES?: string;
  }
}

// The account's registered sender IDs. An explicit setting replaces the defaults, including an empty setting.
export function smsSendingCountries(env: {FORMAL_SMS_SENDING_COUNTRIES?: string}): CountryCode[] {
  return (env.FORMAL_SMS_SENDING_COUNTRIES ?? 'US,CA').split(',')
    .map(code => code.trim().toUpperCase()).filter((code): code is CountryCode => isSupportedCountry(code));
}

export function supportsCollectiveSms(phone: string, countries: readonly string[]): boolean {
  const country = parseInternationalPhone(phone)?.country;
  return Boolean(country && countries.includes(country));
}
