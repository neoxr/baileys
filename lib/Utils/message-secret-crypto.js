import * as bridge from 'baileys-core';
import { createCipheriv, createDecipheriv, hkdfSync } from 'crypto';
const GCM_IV_LENGTH = 12;
const GCM_TAG_LENGTH = 16;
const MESSAGE_SECRET_LENGTH = 32;
const BOT_MESSAGE_INFO = 'Bot Message';
/** Only these two bind `stanzaId \0 addonSender` as AAD (WAWebAddonEncryption) */
const AAD_USE_CASES = new Set(['Poll Vote', 'Event Response']);
const assertSecret = (secret) => {
    if (secret.length !== MESSAGE_SECRET_LENGTH) {
        throw new Error(`invalid messageSecret size: expected ${MESSAGE_SECRET_LENGTH}, got ${secret.length}`);
    }
};
const assertEnvelope = (iv, payload) => {
    if (iv.length !== GCM_IV_LENGTH) {
        throw new Error(`invalid IV size: expected ${GCM_IV_LENGTH}, got ${iv.length}`);
    }
    if (payload.length < GCM_TAG_LENGTH) {
        throw new Error(`encrypted payload too short: need at least ${GCM_TAG_LENGTH} bytes, got ${payload.length}`);
    }
};
const hkdf32 = (ikm, info) => new Uint8Array(hkdfSync('sha256', ikm, Buffer.alloc(32), Buffer.from(info), 32));
const gcmSeal = (key, iv, aad, plaintext) => {
    const cipher = createCipheriv('aes-256-gcm', key, iv);
    if (aad)
        cipher.setAAD(Buffer.from(aad));
    return new Uint8Array(Buffer.concat([cipher.update(plaintext), cipher.final(), cipher.getAuthTag()]));
};
const gcmOpen = (key, iv, aad, payload) => {
    const decipher = createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(payload.subarray(payload.length - GCM_TAG_LENGTH));
    if (aad)
        decipher.setAAD(Buffer.from(aad));
    return new Uint8Array(Buffer.concat([decipher.update(payload.subarray(0, payload.length - GCM_TAG_LENGTH)), decipher.final()]));
};
const addonAad = (useCase, stanzaId, addonSender) => AAD_USE_CASES.has(useCase) ? `${stanzaId}\u0000${addonSender}` : '';
/** Pure node:crypto implementation, used when the bridge lacks the WASM functions */
export const nodeMessageSecretCrypto = {
    deriveAddonKey(messageSecret, stanzaId, originalSender, addonSender, useCase) {
        assertSecret(messageSecret);
        return hkdf32(messageSecret, stanzaId + originalSender + addonSender + useCase);
    },
    encryptAddon(plaintext, messageSecret, iv, stanzaId, { originalSender, addonSender }, useCase) {
        if (iv.length !== GCM_IV_LENGTH) {
            throw new Error(`invalid IV size: expected ${GCM_IV_LENGTH}, got ${iv.length}`);
        }
        const key = this.deriveAddonKey(messageSecret, stanzaId, originalSender, addonSender, useCase);
        return gcmSeal(key, iv, addonAad(useCase, stanzaId, addonSender), plaintext);
    },
    decryptAddon(encPayload, iv, messageSecret, stanzaId, candidates, useCase) {
        assertEnvelope(iv, encPayload);
        assertSecret(messageSecret);
        if (!candidates.length)
            throw new Error('no JID candidates supplied');
        for (const [index, { originalSender, addonSender }] of candidates.entries()) {
            const key = this.deriveAddonKey(messageSecret, stanzaId, originalSender, addonSender, useCase);
            try {
                return { plaintext: gcmOpen(key, iv, addonAad(useCase, stanzaId, addonSender), encPayload), index };
            }
            catch {
                // wrong JID pair for this payload, try the next one
            }
        }
        throw new Error('GCM tag verification failed');
    },
    deriveBotMessageKey(messageSecret, { msgId, targetSender, botJid }) {
        assertSecret(messageSecret);
        return hkdf32(hkdf32(messageSecret, BOT_MESSAGE_INFO), msgId + targetSender + botJid);
    },
    encryptBotMessage(plaintext, messageSecret, iv, candidate) {
        if (iv.length !== GCM_IV_LENGTH) {
            throw new Error(`invalid IV size: expected ${GCM_IV_LENGTH}, got ${iv.length}`);
        }
        const key = this.deriveBotMessageKey(messageSecret, candidate);
        return gcmSeal(key, iv, `${candidate.msgId}\u0000${candidate.botJid}`, plaintext);
    },
    decryptBotMessage(encPayload, iv, messageSecret, candidates) {
        assertEnvelope(iv, encPayload);
        assertSecret(messageSecret);
        if (!candidates.length)
            throw new Error('no JID candidates supplied');
        for (const [index, candidate] of candidates.entries()) {
            const key = this.deriveBotMessageKey(messageSecret, candidate);
            try {
                return { plaintext: gcmOpen(key, iv, `${candidate.msgId}\u0000${candidate.botJid}`, encPayload), index };
            }
            catch {
                // wrong id or JID for this payload, try the next one
            }
        }
        throw new Error('GCM tag verification failed');
    }
};
const takeResult = (result) => {
    try {
        return { plaintext: result.plaintext, index: result.index };
    }
    finally {
        result.free?.();
    }
};
const makeWasmMessageSecretCrypto = (wasm) => ({
    deriveAddonKey: (messageSecret, stanzaId, originalSender, addonSender, useCase) => wasm.deriveAddonKey(messageSecret, stanzaId, originalSender, addonSender, useCase),
    encryptAddon: (plaintext, messageSecret, iv, stanzaId, { originalSender, addonSender }, useCase) => wasm.encryptAddon(plaintext, messageSecret, iv, stanzaId, originalSender, addonSender, useCase),
    decryptAddon: (encPayload, iv, messageSecret, stanzaId, candidates, useCase) => takeResult(wasm.decryptAddonWithCandidates(encPayload, iv, messageSecret, stanzaId, useCase, candidates.map(c => c.originalSender), candidates.map(c => c.addonSender))),
    deriveBotMessageKey: (messageSecret, { msgId, targetSender, botJid }) => wasm.deriveBotMessageKey(messageSecret, msgId, targetSender, botJid),
    encryptBotMessage: (plaintext, messageSecret, iv, { msgId, targetSender, botJid }) => wasm.encryptBotMessage(plaintext, messageSecret, iv, msgId, targetSender, botJid),
    decryptBotMessage: (encPayload, iv, messageSecret, candidates) => takeResult(wasm.decryptBotMessageWithCandidates(encPayload, iv, messageSecret, candidates.map(c => c.msgId), candidates.map(c => c.targetSender), candidates.map(c => c.botJid)))
});
const bridgeExports = bridge;
const hasBridgeMessageSecret = (exports) => typeof exports.deriveAddonKey === 'function' &&
    typeof exports.encryptAddon === 'function' &&
    typeof exports.decryptAddonWithCandidates === 'function' &&
    typeof exports.deriveBotMessageKey === 'function' &&
    typeof exports.encryptBotMessage === 'function' &&
    typeof exports.decryptBotMessageWithCandidates === 'function';
/** The Rust implementation, or undefined when the installed bridge predates it */
export const wasmMessageSecretCrypto = hasBridgeMessageSecret(bridgeExports)
    ? makeWasmMessageSecretCrypto(bridgeExports)
    : undefined;
export const messageSecretCrypto = wasmMessageSecretCrypto ?? nodeMessageSecretCrypto;
