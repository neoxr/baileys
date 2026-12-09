/** Emitted once per process, the first time any `Signal/Group` module is loaded. */
export declare const warnDeprecatedGroupModules: () => void;
/** AES-256-CBC, as libsignal's `crypto.encrypt(key, data, iv)`. */
export declare function encrypt(key: Uint8Array, data: Uint8Array, iv: Uint8Array): Buffer;
/** AES-256-CBC, as libsignal's `crypto.decrypt(key, data, iv)`. */
export declare function decrypt(key: Uint8Array, data: Uint8Array, iv: Uint8Array): Buffer;
/** HMAC-SHA256, as libsignal's `crypto.calculateMAC(key, data)`. */
export declare function calculateMAC(key: Uint8Array, data: Uint8Array): Buffer;
/** HKDF-SHA256 split into 32-byte chunks, as libsignal's `crypto.deriveSecrets`. */
export declare function deriveSecrets(input: Uint8Array, salt: Uint8Array, info: Uint8Array, chunks?: number): Buffer[];
/** As libsignal's `curve.generateKeyPair()`: `pubKey` carries the 0x05 type byte. */
export declare function generateKeyPair(): {
    pubKey: Buffer;
    privKey: Buffer;
};
export declare function calculateSignature(privKey: Uint8Array, message: Uint8Array): Buffer;
/** True for a valid signature, as libsignal's `curve.verifySignature`. */
export declare function verifySignature(pubKey: Uint8Array, message: Uint8Array, signature: Uint8Array): boolean;
