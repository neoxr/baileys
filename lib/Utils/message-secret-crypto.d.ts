/**
 * Byte-level message-secret ("addon") crypto: HKDF-SHA256 key derivation and
 * AES-256-GCM, for every `WAUseCaseSecret` addon and for Meta AI bot replies.
 *
 * The work is done by `baileys-core` (Rust, vendored from wacore) when
 * the installed bridge exports it. Older bridges (<= 0.5.5) do not, so the same
 * algorithm is kept here on `node:crypto`. Both paths are checked against the
 * shared known-answer vectors in `packages/core/test/fixtures`.
 */
/** The literal WA Web feeds into the HKDF info for each addon kind */
export type AddonUseCase = 'Poll Vote' | 'Enc Reaction' | 'Enc Comment' | 'Event Response' | 'Event Edit' | 'Poll Edit' | 'Poll Add Option' | 'Message Edit';
export type AddonJidPair = {
    originalSender: string;
    addonSender: string;
};
export type BotMessageCandidate = {
    msgId: string;
    targetSender: string;
    botJid: string;
};
export type CandidateDecryptResult = {
    plaintext: Uint8Array;
    index: number;
};
export interface MessageSecretCrypto {
    deriveAddonKey(messageSecret: Uint8Array, stanzaId: string, originalSender: string, addonSender: string, useCase: AddonUseCase): Uint8Array;
    encryptAddon(plaintext: Uint8Array, messageSecret: Uint8Array, iv: Uint8Array, stanzaId: string, pair: AddonJidPair, useCase: AddonUseCase): Uint8Array;
    /** Tries each pair in order, returns the first that authenticates; throws if none does */
    decryptAddon(encPayload: Uint8Array, iv: Uint8Array, messageSecret: Uint8Array, stanzaId: string, candidates: AddonJidPair[], useCase: AddonUseCase): CandidateDecryptResult;
    deriveBotMessageKey(messageSecret: Uint8Array, candidate: BotMessageCandidate): Uint8Array;
    encryptBotMessage(plaintext: Uint8Array, messageSecret: Uint8Array, iv: Uint8Array, candidate: BotMessageCandidate): Uint8Array;
    /** Tries each candidate in order, returns the first that authenticates; throws if none does */
    decryptBotMessage(encPayload: Uint8Array, iv: Uint8Array, messageSecret: Uint8Array, candidates: BotMessageCandidate[]): CandidateDecryptResult;
}
/** Pure node:crypto implementation, used when the bridge lacks the WASM functions */
export declare const nodeMessageSecretCrypto: MessageSecretCrypto;
/** The Rust implementation, or undefined when the installed bridge predates it */
export declare const wasmMessageSecretCrypto: MessageSecretCrypto | undefined;
export declare const messageSecretCrypto: MessageSecretCrypto;
