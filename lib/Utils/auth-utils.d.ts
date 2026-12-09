import type { AuthenticationCreds, CacheStore, SignalKeyStore, SignalKeyStoreWithRecordTransaction, TransactionCapabilityOptions } from '../Types/index.js';
import type { ILogger } from './logger.js';
/**
 * Add a write-through cache to a Signal key store.
 *
 * Writes update the cache after the backing store succeeds. Per-record locks
 * let cache operations on different records proceed concurrently. Enumeration
 * with `list` and `listIds` uses the backing store directly when supported.
 *
 * @param store the store to add caching to
 * @param logger to log trace events
 * @param _cache cache store to use
 */
export declare function makeCacheableSignalKeyStore(store: SignalKeyStore, logger?: ILogger, _cache?: CacheStore): SignalKeyStore;
/**
 * Adds DB-like transaction capability to the SignalKeyStore
 * Uses AsyncLocalStorage for automatic context management.
 *
 * Stage 1: replaced the bespoke txMutexes/refCount pair (M3) and the dual
 * PreKeyManager.queues vs auth-utils.keyQueues map (H2) with a single
 * {@link LockManager} instance. The legacy `transaction(work, key: string)`
 * signature is preserved by locking under the `'__legacy__'` namespace; Stage 2
 * adds the typed record-scoped `transactWith` API alongside it.
 */
export declare const addTransactionCapability: (state: SignalKeyStore, logger: ILogger, { maxCommitRetries, delayBetweenTriesMs }: TransactionCapabilityOptions) => SignalKeyStoreWithRecordTransaction;
/**
 * Returns the authenticated user's JID, or throws a Boom-401 if creds are not yet authenticated.
 * Use this anywhere we'd otherwise reach for `creds.me!.id` to fail fast with a descriptive error.
 */
export declare const assertMeId: (creds: AuthenticationCreds) => string;
export declare const initAuthCreds: () => AuthenticationCreds;
