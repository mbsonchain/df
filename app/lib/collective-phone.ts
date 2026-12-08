import {isSupportedCountry, parsePhoneNumberFromString, type CountryCode} from 'libphonenumber-js/min';

export const collectiveSmsConsentVersion = 'collective-application-sms-2026-12-08';

function parseInternationalPhone(value: unknown) {
  if (typeof value !== 'string' || value.length > 48 || !/^\+[\d\s().-]+$/.test(value.trim())) return null;
  const parsed = parsePhoneNumberFromString(value.trim(), {extract: false});
  return parsed?.isValid() && /^\+[1-9]\d{6,14}$/.test(parsed.number) ? parsed : null;
}

export function normalizeCollectivePhone(value: unknown): string | null {
  return parseInternationalPhone(value)?.number ?? null;
}

declare global {
  interface Env {
    FORMAL_SMS_SENDING_COUNTRIES?: string;
  }
}

// The account's registered sender IDs. An explicit setting replaces the defaults, including an empty setting.
export function smsSendingCountries(env: {FORMAL_SMS_SENDING_COUNTRIES?: string}): CountryCode[] {
  return (env.FORMAL_SMS_SENDING_COUNTRIES ?? 'GB,FR,DE,DK,IT').split(',')
    .map(code => code.trim().toUpperCase()).filter((code): code is CountryCode => isSupportedCountry(code));
}

export function supportsCollectiveSms(phone: string, countries: readonly string[]): boolean {
  const country = parseInternationalPhone(phone)?.country;
  return Boolean(country && countries.includes(country));
}
