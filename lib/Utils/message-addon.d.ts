import type Long from 'long';
import { proto } from 'protococktail';
import type { LIDMappingStore } from '../Signal/lid-mapping.js';
import type { WAMessageKey } from '../Types/index.js';
import type { ILogger } from './logger.js';
import { type AddonJidPair } from './message-secret-crypto.js';
/**
 * One decryption core for every message that piggybacks on a parent's
 * `messageContextInfo.messageSecret` (WA Web `WAWebAddonEncryption`,
 * `WAWebBotMessageSecret`).
 */
export type MessageAddonKind = 'pollVote' | 'encReaction' | 'encComment' | 'eventResponse' | 'eventEdit' | 'messageEdit' | 'pollEdit' | 'pollAddOption' | 'botMessage';
export type MessageAddonFailureReason = 
/** the message carries no addon this module understands */
'not-addon'
/** missing target key, IV not 12 bytes, payload shorter than the GCM tag, or a bad msmsg envelope */
 | 'invalid-envelope'
/** `getParent` did not find the parent under its key or its LID/PN alternate */
 | 'parent-missing' | 'secret-missing' | 'secret-bad-length'
/** no JID candidate pair authenticated */
 | 'decrypt-failed'
/** decrypted, but the plaintext is not the expected protobuf */
 | 'decode-failed'
/** decoded, but the payload breaks a WA rule (missing reaction timestamp, bad option hash, edit key mismatch) */
 | 'invalid-payload'
/** an edit whose author is not the parent's author */
 | 'sender-mismatch'
/** a message edit authored more than 20 minutes after its parent */
 | 'outside-edit-window';
/** `SecretEncryptedMessage.SecretEncType` (WAWebProtobufsE2E); 4 and 5 are newer than the bundled proto */
export declare const SECRET_ENC_TYPE: {
    readonly EVENT_EDIT: 1;
    readonly MESSAGE_EDIT: 2;
    readonly MESSAGE_SCHEDULE: 3;
    readonly POLL_EDIT: 4;
    readonly POLL_ADD_OPTION: 5;
};
/** Default `message_edit_window_duration_seconds` WA AB prop */
export declare const MESSAGE_EDIT_WINDOW_SECONDS: number;
export type MessageAddonEnvelope = {
    kind: Exclude<MessageAddonKind, 'botMessage'>;
    targetKey?: proto.IMessageKey | null;
    encPayload?: Uint8Array | null;
    encIv?: Uint8Array | null;
};
/** Find the addon in a message, if it has one. Unknown `secretEncType` values return undefined */
export declare const getMessageAddonEnvelope: (message: proto.IMessage | null | undefined) => MessageAddonEnvelope | undefined;
export declare const getMessageAddonKind: (message: proto.IMessage | null | undefined) => "pollAddOption" | "pollVote" | "encReaction" | "encComment" | "eventResponse" | "eventEdit" | "messageEdit" | "pollEdit" | undefined;
/** A messageSecret as stores hand it back: bytes, base64 text, or a JSON-serialised Buffer */
export type StoredMessageSecret = Uint8Array | string | {
    type: 'Buffer';
    data: number[];
} | null | undefined;
export declare const toMessageSecretBytes: (secret: StoredMessageSecret) => Uint8Array | undefined;
/** `messageContextInfo.messageSecret` of a stored message, looking through futureproof wrappers */
export declare const getMessageSecret: (message: proto.IMessage | null | undefined) => Uint8Array | undefined;
export interface MessageAddonParent {
    messageSecret?: StoredMessageSecret;
    /** the parent's send time in seconds; enables the message-edit window check */
    timestampS?: number;
}
export interface MessageAddonDeps {
    /** our account, as in `creds.me` */
    me: {
        id: string;
        lid?: string | null;
    };
    /** called with the parent key as received and, on a miss, with its LID/PN alternate */
    getParent: (key: WAMessageKey) => Promise<MessageAddonParent | undefined>;
    /**
     * Parents Baileys stored itself (see `MessageSecretStore`). Tried with the key and
     * its LID/PN alternate before `getParent`, which stays the fallback.
     */
    getStoredParent?: (key: WAMessageKey) => Promise<MessageAddonParent | undefined>;
    lidMapping?: Pick<LIDMappingStore, 'getLIDForPN' | 'getPNForLID'>;
    logger?: ILogger;
}
/** Adapt the socket's `getMessage` config hook to `MessageAddonDeps.getParent` */
export declare const makeAddonParentLookup: (getMessage: (key: WAMessageKey) => Promise<proto.IMessage | undefined>) => (key: WAMessageKey) => Promise<MessageAddonParent | undefined>;
/** Parsed `<message>` children for a `<enc type="msmsg">` bot reply */
export interface BotMessageInput {
    /** content of `<enc type="msmsg">`: a `MessageSecretMessage` protobuf */
    ciphertext: Uint8Array;
    /** the bot that wrote the reply (stanza `participant` or `from`) */
    author: string;
    /** `<meta target_id>`: our message the bot is answering */
    targetId: string;
    /** `<meta target_sender_jid>` */
    targetSenderJid?: string;
    /** `<meta target_chat_jid>` */
    targetChatJid?: string;
    /** `<bot edit_target_id>` */
    editTargetId?: string;
    /** `<bot edit>`: first, full, inner or last */
    editType?: string;
}
export interface DecryptMessageAddonInput {
    /** the addon's own key, from our perspective (as Baileys emits it after `cleanMessage`) */
    key: WAMessageKey;
    /** the addon content: pollUpdateMessage, encReactionMessage, secretEncryptedMessage, ... */
    message?: proto.IMessage | null;
    /** the addon's timestamp in seconds, for the message-edit window */
    messageTimestamp?: number | Long | null;
    /** set instead of `message` for a Meta AI `<enc type="msmsg">` reply */
    bot?: BotMessageInput;
}
export type DecryptedMessageAddon = {
    kind: 'pollVote';
    message: proto.Message.IPollVoteMessage;
} | {
    kind: 'encReaction';
    message: proto.Message.IReactionMessage;
} | {
    kind: 'eventResponse';
    message: proto.Message.IEventResponseMessage;
} | {
    kind: 'encComment' | 'eventEdit' | 'messageEdit' | 'pollEdit' | 'pollAddOption' | 'botMessage';
    message: proto.IMessage;
};
export type MessageAddonResult = (DecryptedMessageAddon & {
    ok: true;
    /** the parent's key, from our perspective */
    targetKey: WAMessageKey;
    /** the JIDs that authenticated: parent author / addon author (bot: target sender / bot) */
    usedJids: {
        original: string;
        addon: string;
    };
    plaintext: Uint8Array;
}) | {
    ok: false;
    kind?: MessageAddonKind;
    targetKey?: WAMessageKey;
    reason: MessageAddonFailureReason;
    error?: unknown;
};
/** One user in every form we know: LID, PN and the form it was given in. All without device */
export type AddonJidForms = {
    stored: string;
    lid?: string;
    pn?: string;
};
/**
 * JID pairs to try, in WA Web's order (`WAWebAddonEncryption.decryptAddOn`):
 * LID/LID, PN/PN, the forms as stored, then the mixed pairs WA logs as
 * `addon-asymmetric-decryption-*`. Remaining combinations follow so bot and
 * hosted JIDs still get a chance.
 */
export declare const buildAddonJidCandidates: (original: AddonJidForms, addon: AddonJidForms) => AddonJidPair[];
/**
 * Decrypt an addon that uses a message secret.
 *
 * Supports poll votes, encrypted reactions and comments, event responses,
 * secret-encrypted event, message and poll edits, poll option additions,
 * and Meta AI `msmsg` replies. Returned failures include a reason.
 */
export declare function decryptMessageAddon(input: DecryptMessageAddonInput, deps: MessageAddonDeps): Promise<MessageAddonResult>;
