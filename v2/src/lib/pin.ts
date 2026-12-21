// The optional 4-digit PIN of an account on this device (ac-1). It keeps someone holding
// the unlocked phone from opening the account inside LifeXP; it does not encrypt the
// data. Stored as a salted, slow hash, so the digits themselves are nowhere.

export const PIN_LENGTH = 4;
export const isPin = (value: string): boolean => /^\d{4}$/.test(value);

export interface StoredPin {
  /** Hex. */
  salt: string;
  hash: string;
}

const ROUNDS = 150_000;
const toHex = (bytes: Uint8Array) => [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
const fromHex = (hex: string) => Uint8Array.from(hex.match(/../g) ?? [], (b) => parseInt(b, 16));

async function hashOf(pin: string, salt: Uint8Array): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations: ROUNDS }, key, 256);
  return toHex(new Uint8Array(bits));
}

export async function storePin(pin: string): Promise<StoredPin> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return { salt: toHex(salt), hash: await hashOf(pin, salt) };
}

export async function pinMatches(pin: string, stored: StoredPin): Promise<boolean> {
  return (await hashOf(pin, fromHex(stored.salt))) === stored.hash;
}

/** Wrong tries allowed before a wait, and the wait: 30 s, then a minute, two… up to a quarter of an hour. */
export const FREE_TRIES = 5;
export function waitAfter(wrongTries: number): number {
  return wrongTries < FREE_TRIES ? 0 : Math.min(15 * 60_000, 30_000 * 2 ** (wrongTries - FREE_TRIES));
}
