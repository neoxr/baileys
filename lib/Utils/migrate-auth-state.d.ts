import type { AuthenticationState, SignalDataTypeMap } from '../Types/index.js';
import type { ILogger } from './logger.js';
/**
 * Result of a {@link migrateAuthState} run.
 *
 * `counts` maps each `SignalDataType` to the number of records copied. The
 * `verified` flag is `true` when post-migration id sets match between source
 * and destination.
 */
export type MigrateAuthStateResult = {
    creds: {
        copied: boolean;
    };
    counts: Partial<Record<keyof SignalDataTypeMap, number>>;
    verified: boolean;
    warnings: string[];
};
export type MigrateAuthStateOptions = {
    from: AuthenticationState;
    to: AuthenticationState;
    /** Maximum records buffered between a `list` pull and a `set` push. Defaults to 100. */
    batchSize?: number;
    /**
     * Skip existing records when the destination can list their IDs. If
     * `listIds` is absent or fails for a type, records of that type may be
     * overwritten. Defaults to true.
     */
    skipExisting?: boolean;
    logger?: ILogger;
    /**
     * When `true`, after copying every type the migrator enumerates the source
     * AND the destination to verify the id sets match. Adds a full extra pass
     * over the source. Defaults to true. The result's `verified` flag reflects
     * the outcome — set this to `false` for very large stores where the verify
     * pass is too expensive.
     */
    verify?: boolean;
};
/**
 * Copy Signal records to the destination and credentials in memory only.
 * Await the destination adapter’s `saveCreds()` before reopening the store.
 * Otherwise, you may need to pair the device again.
 *
 * Requirements:
 * - The source store must implement `list(type)` to enumerate records.
 * - The destination's `set(data)` must apply each batch atomically. A crash
 *   between batches can leave the destination partially populated. On retry,
 *   the default `skipExisting: true` skips records the destination enumerates
 *   through `listIds`. If enumeration is unavailable or fails for a type, the
 *   retry can overwrite existing records of that type.
 *
 * Operational notes:
 * - The source is never mutated.
 * - Listing reads bypass the cache layer (see
 *   `makeCacheableSignalKeyStore.list`) so we always observe the durable
 *   content of the source.
 * - When you supply a logger, it reports per-type counts at `info` level.
 *   Verification mismatches appear in the returned `warnings` array.
 */
export declare function migrateAuthState({ from, to, batchSize, skipExisting, logger, verify }: MigrateAuthStateOptions): Promise<MigrateAuthStateResult>;
