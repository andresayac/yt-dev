import { createHash, randomBytes } from 'crypto';

/**
 * Generate SHA1 hash of a string
 * Used for SAPISIDHASH authentication
 */
export function sha1(str) {
    return createHash('sha1').update(str).digest('hex');
}

/**
 * Parse a cookie string into a Map of key-value pairs
 * @param {string} cookieStr - Raw cookie string (e.g., "key1=val1; key2=val2")
 * @returns {Map<string, string>}
 */
export function parseCookieString(cookieStr) {
    const map = new Map();
    if (!cookieStr) return map;

    cookieStr.split(';').forEach(pair => {
        const [key, ...valueParts] = pair.trim().split('=');
        if (key) {
            map.set(key.trim(), valueParts.join('=').trim());
        }
    });

    return map;
}

/**
 * Generate a random Content Playback Nonce (CPN)
 * 16-character alphanumeric string used by YouTube player
 */
export function generateCPN() {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
    const bytes = randomBytes(16);
    let result = '';
    for (let i = 0; i < 16; i++) {
        result += chars[bytes[i] % chars.length];
    }
    return result;
}

/**
 * Get current Unix timestamp in seconds
 */
export function nowSeconds() {
    return Math.floor(Date.now() / 1000);
}
