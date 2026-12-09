import { proto } from 'protococktail';
import type { AuthenticationCreds, BaileysEventEmitter, CacheStore, MessageUpsertType, SignalKeyStoreWithTransaction, SignalRepositoryWithLIDStore, SocketConfig, WAMessage, WAMessageKey } from '../Types/index.js';
import type { ILogger } from './logger.js';
import type { MessageSecretStore } from './message-secret-store.js';
type ProcessMessageContext = {
    shouldProcessHistoryMsg: boolean;
    placeholderResendCache?: CacheStore;
    /**
     * Optional cache used to dedupe redelivered messages (M8). When supplied
     * with a (msgId, sender) key set, `processMessage` short-circuits a second
     * processing pass — preventing double `messages.upsert` emission, double
     * history-record append, double `migrateSession`, and double tc-token
     * index writes that the audit flagged as M8.
     *
     * Callers should pre-populate this cache (typically a `NodeCache` with a
     * TTL longer than typical retry windows but shorter than minutes) on the
     * receive pipeline. Pass `undefined` to opt out (legacy behavior).
     */
    processedMessageCache?: CacheStore;
    creds: AuthenticationCreds;
    keyStore: SignalKeyStoreWithTransaction;
    ev: BaileysEventEmitter;
    logger?: ILogger;
    options: RequestInit;
    signalRepository: SignalRepositoryWithLIDStore;
    getMessage: SocketConfig['getMessage'];
    /**
     * Optional getter for the per-socket `media_conn` CDN host. When
     * provided, history-sync downloads route through it; otherwise they
     * fall back to `DEF_MEDIA_HOST` and may 400 in regions WhatsApp
     * shards to a non-default CDN.
     */
    getMediaHost?: () => string;
    /** upsert type of the message being processed; decrypted comments are upserted with it */
    upsertType?: MessageUpsertType;
    /**
     * Where message secrets are stored. When set, the secret of the processed
     * message and of history sync messages is stored, and addons look their
     * parent up here before `getMessage`.
     */
    messageSecretStore?: MessageSecretStore;
};
/** Cleans a received message to further processing */
export declare const cleanMessage: (message: WAMessage, meId: string, meLid: string) => void;
export declare const isRealMessage: (message: WAMessage) => boolean;
export declare const shouldIncrementChatUnread: (message: WAMessage) => boolean;
/**
 * Get the ID of the chat from the given key.
 * Typically -- that'll be the remoteJid, but for broadcasts, it'll be the participant
 */
export declare const getChatId: ({ remoteJid, participant, fromMe }: WAMessageKey) => string;
type PollContext = {
    /** normalised jid of the person that created the poll */
    pollCreatorJid: string;
    /** ID of the poll creation message */
    pollMsgId: string;
    /** poll creation message enc key */
    pollEncKey: Uint8Array;
    /** jid of the person that voted */
    voterJid: string;
};
type EventContext = {
    /** normalised jid of the person that created the event */
    eventCreatorJid: string;
    /** ID of the event creation message */
    eventMsgId: string;
    /** event creation message enc key */
    eventEncKey: Uint8Array;
    /** jid of the person that responded */
    responderJid: string;
};
/**
 * Decrypt a poll vote
 * @param vote encrypted vote
 * @param ctx additional info about the poll required for decryption
 * @returns list of SHA256 options
 * @note votes are decrypted on receive now; `decryptMessageAddon` also tries every LID/PN form
 */
export declare function decryptPollVote({ encPayload, encIv }: proto.Message.IPollEncValue, { pollCreatorJid, pollMsgId, pollEncKey, voterJid }: PollContext): proto.Message.PollVoteMessage;
/**
 * Decrypt an event response
 * @param response encrypted event response
 * @param ctx additional info about the event required for decryption
 * @returns event response message
 * @note responses are decrypted on receive now; `decryptMessageAddon` also tries every LID/PN form
 */
export declare function decryptEventResponse({ encPayload, encIv }: proto.Message.IPollEncValue, { eventCreatorJid, eventMsgId, eventEncKey, responderJid }: EventContext): proto.Message.EventResponseMessage;
declare const processMessage: (message: WAMessage, { shouldProcessHistoryMsg, placeholderResendCache, processedMessageCache, ev, creds, signalRepository, keyStore, logger, options, getMessage, getMediaHost, upsertType, messageSecretStore }: ProcessMessageContext) => Promise<void>;
export default processMessage;
