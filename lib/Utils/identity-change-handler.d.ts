import NodeCache from '@cacheable/node-cache';
import { type BinaryNode } from '../WABinary/index.js';
import type { ILogger } from './logger.js';
export type IdentityChangeResult = {
    action: 'no_identity_node';
} | {
    action: 'invalid_notification';
} | {
    action: 'skipped_companion_device';
    device: number;
} | {
    action: 'skipped_self_primary';
} | {
    action: 'debounced';
} | {
    action: 'skipped_offline';
} | {
    action: 'skipped_no_session';
} | {
    action: 'session_refreshed';
} | {
    action: 'session_refresh_failed';
    error: unknown;
};
export type IdentityChangeContext = {
    meId: string | undefined;
    meLid: string | undefined;
    validateSession: (jid: string) => Promise<{
        exists: boolean;
        reason?: string;
    }>;
    assertSessions: (jids: string[], force?: boolean) => Promise<boolean>;
    debounceCache: NodeCache<boolean>;
    logger: ILogger;
    /**
     * Tracks identity-change refreshes currently in flight, keyed by jid (M11
     * fix). A long-running `assertSessions` previously outlived the debounce
     * TTL, letting a second identity change for the same jid race a parallel
     * refresh and overwrite each other. The set MUST be the same instance for
     * every invocation in a socket lifetime — otherwise the guard is moot.
     * Optional for callers written against 7.0.x: when omitted, one set is kept
     * per `debounceCache` instance, which is already per socket.
     */
    inFlightRefreshes?: Set<string>;
    /**
     * Invoked right before `assertSessions` is called for an existing-session identity change.
     * Used to kick off fire-and-forget side effects (e.g. tctoken re-issuance) in the same
     * order WA Web does — i.e. before the E2E session is re-established.
     * Must not throw; implementations are responsible for their own error handling.
     */
    onBeforeSessionRefresh?: (jid: string) => void;
};
export declare function handleIdentityChange(node: BinaryNode, ctx: IdentityChangeContext): Promise<IdentityChangeResult>;
