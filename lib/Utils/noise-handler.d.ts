import { proto } from 'protococktail';
import type { KeyPair, NoiseCertificateRoot } from '../Types/index.js';
import type { BinaryNode } from '../WABinary/index.js';
import type { ILogger } from './logger.js';
/** Retained for consumers of the existing test helper export. */
export declare const __testOnly_ivForCounter: (counter: number) => Uint8Array;
/**
 * Verifies the certificate chain the server sends in its Noise hello, the same way
 * WhatsApp Web does (WAVerifyChainCertificateWA6):
 * - the intermediate is issued (issuer serial) and signed by the pinned WhatsApp root,
 * - the leaf is issued (issuer serial) and signed by the intermediate,
 * - the leaf key is the server static key from this handshake.
 * Without the last check a valid chain could be replayed next to any other static key.
 * Throws a Boom with status 400 when any check fails.
 */
export declare const verifyNoiseCertificateChain: (certChain: Uint8Array, serverStaticKey: Uint8Array, root?: NoiseCertificateRoot) => void;
type OnNoiseFrame = (frame: Uint8Array | BinaryNode) => void;
export declare const makeNoiseHandler: ({ keyPair: { private: privateKey, public: publicKey }, NOISE_HEADER, logger, routingInfo, certificateRoot }: {
    keyPair: KeyPair;
    NOISE_HEADER: Uint8Array;
    logger: ILogger;
    routingInfo?: Buffer | undefined;
    /** overrides WhatsApp's root for the server certificate check; only for test servers */
    certificateRoot?: NoiseCertificateRoot;
}) => {
    encrypt: (data: Uint8Array) => Uint8Array<ArrayBufferLike>;
    decrypt: (data: Uint8Array) => Uint8Array<ArrayBufferLike>;
    authenticate: (data: Uint8Array) => void;
    mixIntoKey: (data: Uint8Array) => void;
    finishInit: () => Promise<void>;
    processHandshake: ({ serverHello }: proto.HandshakeMessage, noiseKey: KeyPair) => Uint8Array<ArrayBufferLike>;
    encodeFrame: (data: Buffer | Uint8Array) => Buffer<ArrayBuffer>;
    /**
     * @param onFrame - Callback with the signature `(frame: Uint8Array | BinaryNode) => void`.
     * It receives raw bytes during the handshake and a decoded {@link BinaryNode} in transport mode.
     */
    decodeFrame: (data: Buffer | Uint8Array, onFrame: OnNoiseFrame) => Promise<void>;
};
export {};
