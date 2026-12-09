import type { proto } from 'protococktail';
import type { LIDMappingStore } from '../Signal/lid-mapping.js';
import type { ChatMutation, SignalKeyStore, WAMessage, WAMessageKey } from '../Types/index.js';
import type { ILogger } from './logger.js';
import { type MessageAddonParent } from './message-addon.js';
/** Disappearing-message timer of a message in seconds, from its context info */
export declare const getEphemeralExpiration: (message: proto.IMessage | null | undefined) => number | undefined;
/**
 * Key store id of the `message-secret` record for a message: chat, sender and
 * message id, joined with `_`. Chat and sender are user JIDs without device; for
 * messages we sent the sender is our own PN user. Lookups by the LID/PN alternate
 * of the chat or sender produce a different id, so callers try both forms.
 *
 * Returns undefined when the key is incomplete, or when it is ours and `meId` is not known.
 */
export declare const getMessageSecretKeyId: (key: WAMessageKey, meId: string | undefined) => string | undefined;
/**
 * Keeps the `messageSecret` of messages Baileys sends, receives and syncs in the
 * auth key store under the `message-secret` type, so addons to those messages
 * (poll votes, event responses, encrypted reactions and comments, edits, bot
 * replies) decrypt without the app's `getMessage`.
 *
 * Writes are synchronous in memory and batched to the key store on the next
 * tick, outside any key store transaction. Storage errors are logged and never
 * reach message processing.
 *
 * Retention follows WhatsApp Web, which keeps a message's secret on the message
 * itself and loses it when the message goes. A secret is deleted when its
 * message is revoked or deleted for me, and when its chat is cleared or deleted
 * (up to the range the action covers). Secrets of disappearing messages and
 * statuses are deleted on the first lookup after the message would have
 * expired. There is no age limit otherwise. whatsmeow, for comparison, keeps
 * secrets until the device is removed.
 */
export declare class MessageSecretStore {
    private readonly keys;
    private readonly getMeId;
    private readonly logger?;
    /** resolves LID/PN alternates, so deletes also reach records stored under the other form */
    private readonly lidMapping?;
    private readonly recent;
    private pending;
    /** records taken from `pending` by the running flush, readable until their write is done */
    private inFlight;
    /** ids whose key store delete failed; retried with the next flush unless a newer record replaced them */
    private failedDeletes;
    /** bumped on every delete, so a key store read that raced one is neither cached nor returned */
    private deletes;
    private flushScheduled;
    private retryTimer;
    private retryDelayMs;
    private closed;
    /** runs key store writes in the context the store was created in, so a write never joins a caller's transaction */
    private readonly runDetached;
    /** key store writes and deletes run one at a time, so a delete is never overtaken by an older write */
    private writes;
    /** chat id prefixes waiting for deletion, with the range end or undefined for the whole chat */
    private chatDeletes;
    private chatDeleteRun;
    constructor(keys: SignalKeyStore, getMeId: () => string | undefined, logger?: ILogger | undefined, 
    /** resolves LID/PN alternates, so deletes also reach records stored under the other form */
    lidMapping?: Pick<LIDMappingStore, "getLIDForPN" | "getPNForLID"> | undefined);
    /** Store the secret of one message, if it carries one. Never throws */
    remember(key: WAMessageKey, message: proto.IMessage | null | undefined, timestampS?: number, ephemeralS?: number | undefined): void;
    /** Store the secrets of received or synced messages. Never throws */
    rememberMessages(messages: Iterable<WAMessage>): void;
    /** The stored parent for a message key, from memory or the key store. Never throws */
    get(key: WAMessageKey): Promise<MessageAddonParent | undefined>;
    /**
     * Write queued secrets to the key store now, and retry deletes that failed.
     * Secrets whose write failed stay queued, and a retry is scheduled with a
     * growing delay while anything is left. Never throws
     */
    flush(): Promise<void>;
    /** One key store write. Returns false when it failed */
    private write;
    /** Stop retrying failed writes, e.g. when the socket ends. Queued writes still go out with a flush */
    close(): void;
    /**
     * Delete the secrets of these messages, as WhatsApp Web does when a message
     * is revoked or deleted for me. Also deletes records stored under the
     * LID/PN alternate of the chat or sender. A group message key without a
     * participant deletes every sender's record with that id in the chat.
     * Never throws
     */
    forget(keys: WAMessageKey[]): Promise<void>;
    /**
     * Delete the secrets of a chat, as WhatsApp Web does when a chat is cleared
     * or deleted. With `untilS`, only messages sent at or before that time are
     * affected, like the action's message range; records without a send time
     * are deleted too. Needs `listIds` on the key store to reach records that
     * are no longer in memory. Never throws
     */
    forgetChat(jid: string, untilS?: number): Promise<void>;
    /**
     * Apply an app state mutation that deletes messages on WhatsApp: delete for
     * me, clear chat and delete chat. Other mutations are ignored. Never throws
     */
    applySyncAction({ syncAction, index }: ChatMutation): Promise<void>;
    private deleteQueuedChats;
    /** Record ids a message key may be stored under */
    private idsOf;
    /** Every form of a user or chat JID: itself and its LID/PN alternate, without device */
    private forms;
    /** Ids in memory, queued or in the key store that match */
    private findIds;
    private read;
    /** Delete records now. Ids whose delete failed or was not attempted are kept for a retry */
    private deleteNow;
    /** Delete records in the background. Never throws */
    private drop;
    private serial;
    private scheduleRetry;
    private scheduleFlush;
}
