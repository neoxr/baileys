import type { SignalRepositoryWithLIDStore } from '../Types/index.js';
import type { AuthenticationCreds, AuthenticationState, KeyPair, SignalIdentity, SignalKeyStore, SignedKeyPair } from '../Types/Auth.js';
import { type BinaryNode, type FullJid } from '../WABinary/index.js';
import type { USyncQueryResultList } from '../WAUSync/index.js';
export declare const createSignalIdentity: (wid: string, accountSignatureKey: Uint8Array) => SignalIdentity;
export declare const getPreKeys: ({ get }: SignalKeyStore, min: number, limit: number) => Promise<{
    [id: string]: KeyPair;
}>;
export declare const generateOrGetPreKeys: (creds: AuthenticationCreds, range: number) => {
    newPreKeys: {
        [id: number]: KeyPair;
    };
    lastPreKeyId: number;
    preKeysRange: readonly [number, number];
};
export declare const xmppSignedPreKey: (key: SignedKeyPair) => BinaryNode;
export declare const xmppPreKey: (pair: KeyPair, id: number) => BinaryNode;
export declare const extractE2ESessionFromRetryReceipt: (receipt: BinaryNode) => {
    registrationId: number;
    identityKey: Uint8Array<ArrayBufferLike> | Buffer<ArrayBufferLike>;
    signedPreKey: {
        keyId: number;
        publicKey: Uint8Array<ArrayBufferLike> | Buffer<ArrayBufferLike>;
        signature: Uint8Array<ArrayBufferLike> | Buffer<ArrayBufferLike>;
    };
    preKey: {
        keyId: number;
        publicKey: Uint8Array;
    } | undefined;
} | null;
export declare const parseAndInjectE2ESessions: (node: BinaryNode, repository: SignalRepositoryWithLIDStore) => Promise<void>;
export declare const extractDeviceJids: (result: USyncQueryResultList[], myJid: string, myLid: string, excludeZeroDevices: boolean) => FullJid[];
/**
 * get the next N keys for upload or processing
 * @param count number of pre-keys to get or generate
 */
export declare const getNextPreKeys: ({ creds, keys }: AuthenticationState, count: number) => Promise<{
    update: Partial<AuthenticationCreds>;
    preKeys: {
        [id: string]: KeyPair;
    };
}>;
/**
 * Build the IQ node for a pre-key upload and split the creds update into
 * two halves: an "allocation" update that's safe to commit immediately
 * (advances `nextPreKeyId` so a parallel generation never reuses the
 * same id range), and a "commit" update that should only be committed
 * AFTER the server confirms the upload (advances `firstUnuploadedPreKeyId`
 * — applying it before the server actually has the keys means a later
 * upload-failure would leave generated-but-never-uploaded keys orphaned
 * in the local store, since subsequent upload calls would skip past them).
 *
 * Stage 10 (M2 closure): the previous single `update` collapsed both
 * fields and was emitted before the upload completed, so a permanent
 * upload failure permanently lost the generated keys.
 */
export declare const getNextPreKeysNode: (state: AuthenticationState, count: number) => Promise<{
    allocUpdate: Partial<AuthenticationCreds>;
    commitUpdate: Partial<AuthenticationCreds>;
    node: BinaryNode;
    /**
     * @deprecated Both halves merged, as returned before 7.1.0. Committing it
     * before the server confirms the upload can orphan the generated keys;
     * apply `allocUpdate` now and `commitUpdate` after the upload succeeds.
     */
    readonly update: Partial<AuthenticationCreds>;
}>;
