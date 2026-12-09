import type { SignalDataSet, SignalDataTypeMap, SignalKeyStore } from '../Types/index.js';
import type { ILogger } from './logger.js';
/**
 * Pre-key validation + transactional-cache projection.
 *
 * Stage 1 dropped the per-instance `PQueue` map that used to live here. All
 * serialization now happens through the {@link LockManager} held by the
 * caller (`auth-utils.addTransactionCapability`), so the validation read and
 * the durable write share one critical section (closes the H2 race).
 *
 * Methods here are pure data-mutation helpers — they assume the caller is
 * already holding any locks required by the store contract.
 */
export declare class PreKeyManager {
    private readonly store;
    private readonly logger;
    constructor(store: SignalKeyStore, logger: ILogger);
    /**
     * In-transaction processing: apply updates to the in-memory cache &
     * mutation set, and route deletions through {@link processDeletions}.
     * Caller holds the outer transaction lock.
     */
    processOperations<T extends keyof SignalDataTypeMap>(data: SignalDataSet, keyType: T, transactionCache: SignalDataSet, mutations: SignalDataSet, isInTransaction: boolean): Promise<void>;
    /**
     * Non-transactional pre-deletion validation: drop deletions from `data`
     * whose targets don't exist in the store. Mutates `data` in place. The
     * caller is expected to hold a lock that spans this validation read *and*
     * the subsequent durable write — otherwise a concurrent writer can flip
     * the existence state between our read and the caller's write (H2).
     */
    validateDeletions<T extends keyof SignalDataTypeMap>(data: SignalDataSet, keyType: T): Promise<void>;
    private processDeletions;
}
