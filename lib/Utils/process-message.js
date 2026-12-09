import { Boom } from '@hapi/boom';
import { proto } from 'protococktail';
import { WAMessageStubType } from '../Types/index.js';
import { getContentType, normalizeMessageContent } from '../Utils/messages.js';
import { areJidsSameUser, isHostedLidUser, isHostedPnUser, isJidBroadcast, isJidStatusBroadcast, jidDecode, jidEncode, jidNormalizedUser } from '../WABinary/index.js';
import { getKeyAuthor, toNumber } from './generics.js';
import { downloadAndProcessHistorySyncNotification } from './history.js';
import { makeLockManager } from './lock-manager.js';
import { decryptMessageAddon, getMessageAddonKind, makeAddonParentLookup } from './message-addon.js';
import { messageSecretCrypto } from './message-secret-crypto.js';
import { buildMergedTcTokenIndexWrite, resolveTcTokenJid } from './tc-token-utils.js';
/**
 * Module-level lock used to atomically serialize the M8 idempotency
 * read-modify-write across concurrent duplicate stanzas. Keyed by the
 * `(msgId, sender)` pair, so different messages don't contend with each
 * other and different sockets sharing this module don't accidentally
 * collide (the key carries the full (msgId, sender) tuple — msgIds are
 * server-assigned + sender-qualified, so cross-socket overlap is
 * implausible in practice).
 *
 * Without this lock, two concurrent duplicates could each `get` the
 * cache, see no entry, both pass the guard, both `set(true)`, and both
 * fully process — the exact failure mode the M8 guard is supposed to
 * prevent.
 */
const processedMessageLocks = makeLockManager();
/**
 * The revoked message's key from our side. The revoke carries it from the
 * revoker's side: an admin revoke names the original sender as participant,
 * otherwise the revoker is the sender.
 */
const getRevokedMessageKey = (revokeKey, targetKey, { me }) => {
    const sender = targetKey.participant;
    if (sender && !areJidsSameUser(sender, revokeKey.participant || revokeKey.remoteJid)) {
        const isMe = areJidsSameUser(sender, me?.id) || (!!me?.lid && areJidsSameUser(sender, me.lid));
        return { remoteJid: revokeKey.remoteJid, id: targetKey.id, fromMe: isMe, participant: sender };
    }
    return { ...revokeKey, id: targetKey.id };
};
const REAL_MSG_STUB_TYPES = new Set([
    WAMessageStubType.CALL_MISSED_GROUP_VIDEO,
    WAMessageStubType.CALL_MISSED_GROUP_VOICE,
    WAMessageStubType.CALL_MISSED_VIDEO,
    WAMessageStubType.CALL_MISSED_VOICE
]);
const REAL_MSG_REQ_ME_STUB_TYPES = new Set([WAMessageStubType.GROUP_PARTICIPANT_ADD]);
async function storeTcTokensFromHistorySync(chats, signalRepository, keyStore, logger) {
    const getLIDForPN = signalRepository.lidMapping.getLIDForPN.bind(signalRepository.lidMapping);
    const candidates = [];
    for (const chat of chats) {
        const ts = chat.tcTokenTimestamp ? toNumber(chat.tcTokenTimestamp) : 0;
        if (chat.tcToken?.length && ts > 0) {
            const jid = jidNormalizedUser(chat.id);
            const storageJid = await resolveTcTokenJid(jid, getLIDForPN);
            candidates.push({
                storageJid,
                token: Buffer.from(chat.tcToken),
                ts,
                senderTs: chat.tcTokenSenderTimestamp ? toNumber(chat.tcTokenSenderTimestamp) : undefined
            });
        }
    }
    if (!candidates.length) {
        return;
    }
    const jids = candidates.map(c => c.storageJid);
    const existing = await keyStore.get('tctoken', jids);
    const entries = {};
    for (const c of candidates) {
        const existingEntry = existing[c.storageJid];
        const existingTs = existingEntry?.timestamp ? Number(existingEntry.timestamp) : 0;
        if (existingTs > 0 && existingTs >= c.ts) {
            continue;
        }
        entries[c.storageJid] = {
            ...existingEntry,
            token: c.token,
            timestamp: String(c.ts),
            ...(c.senderTs !== undefined ? { senderTimestamp: c.senderTs } : {})
        };
    }
    if (Object.keys(entries).length) {
        logger?.debug({ count: Object.keys(entries).length }, 'storing tctokens from history sync');
        try {
            // Include updated __index so cross-session pruning picks these JIDs up.
            const indexWrite = await buildMergedTcTokenIndexWrite(keyStore, Object.keys(entries));
            await keyStore.set({ tctoken: { ...entries, ...indexWrite } });
        }
        catch (err) {
            logger?.warn({ err }, 'failed to store tctokens from history sync');
        }
    }
}
/** Cleans a received message to further processing */
export const cleanMessage = (message, meId, meLid) => {
    // ensure remoteJid and participant doesn't have device or agent in it
    if (isHostedPnUser(message.key.remoteJid) || isHostedLidUser(message.key.remoteJid)) {
        message.key.remoteJid = jidEncode(jidDecode(message.key?.remoteJid)?.user, isHostedPnUser(message.key.remoteJid) ? 's.whatsapp.net' : 'lid');
    }
    else {
        message.key.remoteJid = jidNormalizedUser(message.key.remoteJid);
    }
    if (isHostedPnUser(message.key.participant) || isHostedLidUser(message.key.participant)) {
        message.key.participant = jidEncode(jidDecode(message.key.participant)?.user, isHostedPnUser(message.key.participant) ? 's.whatsapp.net' : 'lid');
    }
    else {
        message.key.participant = jidNormalizedUser(message.key.participant);
    }
    const content = normalizeMessageContent(message.message);
    // if the message has a reaction, ensure fromMe & remoteJid are from our perspective
    if (content?.reactionMessage) {
        normaliseKey(content.reactionMessage.key);
    }
    if (content?.pollUpdateMessage) {
        normaliseKey(content.pollUpdateMessage.pollCreationMessageKey);
    }
    // the other message-secret addons carry their parent key from the sender's perspective too
    const addonTargetKey = content?.encReactionMessage?.targetMessageKey ||
        content?.encCommentMessage?.targetMessageKey ||
        content?.encEventResponseMessage?.eventCreationMessageKey ||
        content?.secretEncryptedMessage?.targetMessageKey;
    if (addonTargetKey) {
        normaliseKey(addonTargetKey);
    }
    function normaliseKey(msgKey) {
        // if the reaction is from another user
        // we've to correctly map the key to this user's perspective
        if (!message.key.fromMe) {
            // if the sender believed the message being reacted to is not from them
            // we've to correct the key to be from them, or some other participant
            msgKey.fromMe = !msgKey.fromMe
                ? areJidsSameUser(msgKey.participant || msgKey.remoteJid, meId) ||
                    areJidsSameUser(msgKey.participant || msgKey.remoteJid, meLid)
                : // if the message being reacted to, was from them
                    // fromMe automatically becomes false
                    false;
            // set the remoteJid to being the same as the chat the message came from
            // TODO: investigate inconsistencies
            msgKey.remoteJid = message.key.remoteJid;
            // set participant of the message
            msgKey.participant = msgKey.participant || message.key.participant;
        }
    }
};
// TODO: target:audit AUDIT THIS FUNCTION AGAIN
export const isRealMessage = (message) => {
    const normalizedContent = normalizeMessageContent(message.message);
    const hasSomeContent = !!getContentType(normalizedContent);
    return ((!!normalizedContent ||
        REAL_MSG_STUB_TYPES.has(message.messageStubType) ||
        REAL_MSG_REQ_ME_STUB_TYPES.has(message.messageStubType)) &&
        hasSomeContent &&
        !normalizedContent?.protocolMessage &&
        !normalizedContent?.reactionMessage &&
        !normalizedContent?.pollUpdateMessage);
};
export const shouldIncrementChatUnread = (message) => !message.key.fromMe && !message.messageStubType;
/**
 * Get the ID of the chat from the given key.
 * Typically -- that'll be the remoteJid, but for broadcasts, it'll be the participant
 */
export const getChatId = ({ remoteJid, participant, fromMe }) => {
    if (!remoteJid) {
        throw new Boom('Cannot derive chat id: message key is missing remoteJid', {
            data: { remoteJid, participant, fromMe }
        });
    }
    if (isJidBroadcast(remoteJid) && !isJidStatusBroadcast(remoteJid) && !fromMe) {
        if (!participant) {
            throw new Boom('Cannot derive chat id: broadcast message key is missing participant', {
                data: { remoteJid, fromMe }
            });
        }
        return participant;
    }
    return remoteJid;
};
/**
 * Decrypt a poll vote
 * @param vote encrypted vote
 * @param ctx additional info about the poll required for decryption
 * @returns list of SHA256 options
 * @note votes are decrypted on receive now; `decryptMessageAddon` also tries every LID/PN form
 */
export function decryptPollVote({ encPayload, encIv }, { pollCreatorJid, pollMsgId, pollEncKey, voterJid }) {
    const { plaintext } = messageSecretCrypto.decryptAddon(encPayload, encIv, pollEncKey, pollMsgId, [{ originalSender: pollCreatorJid, addonSender: voterJid }], 'Poll Vote');
    return proto.Message.PollVoteMessage.decode(plaintext);
}
/**
 * Decrypt an event response
 * @param response encrypted event response
 * @param ctx additional info about the event required for decryption
 * @returns event response message
 * @note responses are decrypted on receive now; `decryptMessageAddon` also tries every LID/PN form
 */
export function decryptEventResponse({ encPayload, encIv }, { eventCreatorJid, eventMsgId, eventEncKey, responderJid }) {
    const { plaintext } = messageSecretCrypto.decryptAddon(encPayload, encIv, eventEncKey, eventMsgId, [{ originalSender: eventCreatorJid, addonSender: responderJid }], 'Event Response');
    return proto.Message.EventResponseMessage.decode(plaintext);
}
/** Decrypt a received addon and surface it through the events apps already handle */
async function processMessageAddon(message, { ev, creds, signalRepository, getMessage, logger, upsertType, messageSecretStore }) {
    const result = await decryptMessageAddon({ key: message.key, message: message.message, messageTimestamp: message.messageTimestamp }, {
        me: { id: creds.me.id, lid: creds.me.lid },
        getParent: makeAddonParentLookup(getMessage),
        getStoredParent: messageSecretStore && (key => messageSecretStore.get(key)),
        lidMapping: signalRepository.lidMapping,
        logger
    });
    if (!result.ok) {
        const quiet = result.reason === 'parent-missing' || result.reason === 'secret-missing';
        logger?.[quiet ? 'debug' : 'warn']({ key: message.key, kind: result.kind, reason: result.reason, targetKey: result.targetKey, err: result.error }, 'could not decrypt message addon');
        return;
    }
    const content = normalizeMessageContent(message.message);
    switch (result.kind) {
        case 'pollVote':
            ev.emit('messages.update', [
                {
                    key: result.targetKey,
                    update: {
                        pollUpdates: [
                            {
                                pollUpdateMessageKey: message.key,
                                vote: result.message,
                                senderTimestampMs: toNumber(content?.pollUpdateMessage?.senderTimestampMs)
                            }
                        ]
                    }
                }
            ]);
            break;
        case 'eventResponse': {
            // same shape this event has always carried
            const eventResponse = {
                eventResponseMessageKey: message.key,
                senderTimestampMs: result.message.timestampMs,
                response: result.message
            };
            ev.emit('messages.update', [{ key: result.targetKey, update: { eventResponses: [eventResponse] } }]);
            break;
        }
        case 'encReaction':
            ev.emit('messages.reaction', [{ key: result.targetKey, reaction: { ...result.message, key: message.key } }]);
            break;
        case 'eventEdit':
        case 'messageEdit':
        case 'pollEdit': {
            const edit = result.message.protocolMessage;
            if (!edit?.editedMessage) {
                logger?.warn({ key: message.key, kind: result.kind }, 'decrypted edit carries no edited message');
                break;
            }
            ev.emit('messages.update', [
                {
                    key: { ...message.key, id: result.targetKey.id },
                    update: {
                        message: { editedMessage: { message: edit.editedMessage } },
                        messageTimestamp: edit.timestampMs
                            ? Math.floor(toNumber(edit.timestampMs) / 1000)
                            : message.messageTimestamp
                    }
                }
            ]);
            break;
        }
        case 'encComment': {
            const comment = { ...message, message: result.message, commentMetadata: { commentParentKey: result.targetKey } };
            // a comment's own secret is inside the encrypted payload, so the envelope did not carry it
            messageSecretStore?.rememberMessages([comment]);
            ev.emit('messages.upsert', { messages: [comment], type: upsertType ?? 'notify' });
            break;
        }
        default:
            // poll add-option payloads have no field in the bundled WAProto yet; callers can
            // still decrypt them with decryptMessageAddon
            logger?.debug({ key: message.key, kind: result.kind }, 'decrypted message addon has no event mapping');
    }
}
const processMessage = async (message, { shouldProcessHistoryMsg, placeholderResendCache, processedMessageCache, ev, creds, signalRepository, keyStore, logger, options, getMessage, getMediaHost, upsertType, messageSecretStore }) => {
    // M8: idempotency guard. Redelivered messages (from a retry-receipt
    // loop, or a duplicate stanza) previously fully re-processed — duplicate
    // `messages.upsert` events, doubled history appends, repeated session
    // migrations, clobbered tc-token state. Skip if we've seen the
    // `(msgId, sender)` pair recently.
    //
    // We mark the key as in-flight BEFORE the rest of the work so a second
    // stanza arriving concurrently finds the flag and skips. If the work
    // below throws, the `catch` at the end of the function rolls the flag
    // back — otherwise a transient failure (e.g. a key-store error during
    // session save) would permanently mark the message processed and the
    // retry/redelivery path would silently drop it.
    let idempotencyKey;
    if (processedMessageCache && message.key?.id) {
        const sender = getKeyAuthor(message.key, creds.me.id);
        const key = `${message.key.id}:${sender}`;
        // Atomic check-and-set under a per-(msgId, sender) lock so two
        // concurrent duplicates can't both observe an empty cache between
        // their own `get` and `set`, both pass the guard, and both fully
        // process. The lock is held ONLY across the RMW — the body runs
        // outside it, so non-duplicate work still proceeds in parallel.
        const alreadyProcessed = await processedMessageLocks.withLock({ namespace: 'process-msg', id: key }, async () => {
            const already = await processedMessageCache.get(key);
            if (already)
                return true;
            // a decrypt-failure stub is not the message: the sender resends it under the
            // same id after our retry receipt, and that copy must still be processed.
            // Not marking it also means a failure below has no marker to roll back.
            if (message.messageStubType !== WAMessageStubType.CIPHERTEXT) {
                await processedMessageCache.set(key, true);
                idempotencyKey = key;
            }
            return false;
        });
        if (alreadyProcessed) {
            logger?.debug?.({ msgId: message.key.id, sender }, 'processMessage: skipping redelivered message (M8 guard)');
            return;
        }
    }
    // Body wrapped in an IIFE rather than a bare `try { ... }` so eslint's
    // max-depth counter resets inside the inner function — the body already
    // reaches depth 4 in several places and a plain try-block would push
    // those over the limit. The catch on the IIFE's promise still rolls
    // back the idempotency marker on any failure.
    return (async () => {
        const meId = creds.me.id;
        const { accountSettings } = creds;
        messageSecretStore?.rememberMessages([message]);
        const chat = { id: jidNormalizedUser(getChatId(message.key)) };
        const isRealMsg = isRealMessage(message);
        if (isRealMsg) {
            chat.messages = [{ message }];
            chat.conversationTimestamp = toNumber(message.messageTimestamp);
            // only increment unread count if not CIPHERTEXT and from another person
            if (shouldIncrementChatUnread(message)) {
                chat.unreadCount = (chat.unreadCount || 0) + 1;
            }
        }
        const content = normalizeMessageContent(message.message);
        // unarchive chat if it's a real message, or someone reacted to our message
        // and we've the unarchive chats setting on
        if ((isRealMsg || content?.reactionMessage?.key?.fromMe) && accountSettings?.unarchiveChats) {
            chat.archived = false;
            chat.readOnly = false;
        }
        const protocolMsg = content?.protocolMessage;
        if (protocolMsg) {
            // Mirror whatsmeow's `handleProtocolMessage` guard, but applied only to
            // the protocol message types that originate from our own device — an
            // attacker could otherwise spoof any of these to manipulate local state.
            //
            // Self-only types (drop if `!fromMe`):
            //   - HISTORY_SYNC_NOTIFICATION                 (our phone driving history sync)
            //   - APP_STATE_SYNC_KEY_SHARE                  (key share between our devices)
            //   - LID_MIGRATION_MAPPING_SYNC                (server-initiated via our phone)
            //   - PEER_DATA_OPERATION_REQUEST_RESPONSE_MESSAGE (response from our phone to our PDO request)
            //
            // Cross-user types (must NOT be dropped — legitimately arrive from others):
            //   - REVOKE
            //   - MESSAGE_EDIT
            //   - EPHEMERAL_SETTING
            //   - GROUP_MEMBER_LABEL_CHANGE
            //
            // See https://github.com/tulir/whatsmeow/blob/8d3700152a/message.go#L842-L845
            // for the reference architecture — whatsmeow's `handleProtocolMessage`
            // only contains self-only types because edits are unwrapped from
            // `EditedMessage` BEFORE this dispatch and revokes aren't routed here.
            const SELF_ONLY_TYPES = new Set([
                proto.Message.ProtocolMessage.Type.HISTORY_SYNC_NOTIFICATION,
                proto.Message.ProtocolMessage.Type.APP_STATE_SYNC_KEY_SHARE,
                proto.Message.ProtocolMessage.Type.LID_MIGRATION_MAPPING_SYNC,
                proto.Message.ProtocolMessage.Type.PEER_DATA_OPERATION_REQUEST_RESPONSE_MESSAGE
            ]);
            if (protocolMsg.type !== null &&
                protocolMsg.type !== undefined &&
                SELF_ONLY_TYPES.has(protocolMsg.type) &&
                !message.key.fromMe) {
                logger?.warn({ msgId: message.key.id, type: protocolMsg.type, from: message.key.participant || message.key.remoteJid }, 'dropping spoofed self-only protocolMessage from non-self origin');
                return;
            }
            switch (protocolMsg.type) {
                case proto.Message.ProtocolMessage.Type.HISTORY_SYNC_NOTIFICATION:
                    const histNotification = protocolMsg.historySyncNotification;
                    const process = shouldProcessHistoryMsg;
                    const isLatest = !creds.processedHistoryMessages?.length;
                    logger?.info({
                        histNotification,
                        process,
                        id: message.key.id,
                        isLatest
                    }, 'got history notification');
                    if (process) {
                        // TODO: investigate
                        if (histNotification.syncType !== proto.HistorySync.HistorySyncType.ON_DEMAND) {
                            ev.emit('creds.update', {
                                processedHistoryMessages: [
                                    ...(creds.processedHistoryMessages || []),
                                    { key: message.key, messageTimestamp: message.messageTimestamp }
                                ]
                            });
                        }
                        const data = await downloadAndProcessHistorySyncNotification(histNotification, options, logger, getMediaHost?.());
                        if (data.lidPnMappings?.length) {
                            logger?.debug({ count: data.lidPnMappings.length }, 'processing LID-PN mappings from history sync');
                            await signalRepository.lidMapping
                                .storeLIDPNMappings(data.lidPnMappings)
                                .catch(err => logger?.warn({ err }, 'failed to store LID-PN mappings from history sync'));
                        }
                        await storeTcTokensFromHistorySync(data.chats, signalRepository, keyStore, logger);
                        messageSecretStore?.rememberMessages(data.messages);
                        ev.emit('messaging-history.set', {
                            ...data,
                            isLatest: histNotification.syncType !== proto.HistorySync.HistorySyncType.ON_DEMAND ? isLatest : undefined,
                            chunkOrder: histNotification.chunkOrder,
                            peerDataRequestSessionId: histNotification.peerDataRequestSessionId
                        });
                    }
                    break;
                case proto.Message.ProtocolMessage.Type.APP_STATE_SYNC_KEY_SHARE:
                    const keys = protocolMsg.appStateSyncKeyShare.keys;
                    if (keys?.length) {
                        let newAppStateSyncKeyId = '';
                        await keyStore.transaction(async () => {
                            const newKeys = [];
                            for (const { keyData, keyId } of keys) {
                                const strKeyId = Buffer.from(keyId.keyId).toString('base64');
                                newKeys.push(strKeyId);
                                await keyStore.set({ 'app-state-sync-key': { [strKeyId]: keyData } });
                                newAppStateSyncKeyId = strKeyId;
                            }
                            logger?.info({ newAppStateSyncKeyId, newKeys }, 'injecting new app state sync keys');
                        }, meId);
                        ev.emit('creds.update', { myAppStateKeyId: newAppStateSyncKeyId });
                    }
                    else {
                        logger?.info({ protocolMsg }, 'recv app state sync with 0 keys');
                    }
                    break;
                case proto.Message.ProtocolMessage.Type.REVOKE:
                    // WhatsApp Web drops the secret of a revoked message (WAWebDBProcessRevokeMsgs)
                    if (messageSecretStore && protocolMsg.key?.id) {
                        void messageSecretStore.forget([getRevokedMessageKey(message.key, protocolMsg.key, creds)]);
                    }
                    ev.emit('messages.update', [
                        {
                            key: {
                                ...message.key,
                                id: protocolMsg.key.id
                            },
                            update: { message: null, messageStubType: WAMessageStubType.REVOKE, key: message.key }
                        }
                    ]);
                    break;
                case proto.Message.ProtocolMessage.Type.EPHEMERAL_SETTING:
                    Object.assign(chat, {
                        ephemeralSettingTimestamp: toNumber(message.messageTimestamp),
                        ephemeralExpiration: protocolMsg.ephemeralExpiration || null
                    });
                    break;
                case proto.Message.ProtocolMessage.Type.PEER_DATA_OPERATION_REQUEST_RESPONSE_MESSAGE:
                    const response = protocolMsg.peerDataOperationRequestResponseMessage;
                    if (response) {
                        // TODO: IMPLEMENT HISTORY SYNC ETC (sticker uploads etc.).
                        const peerDataOperationResult = response.peerDataOperationResult || [];
                        for (const result of peerDataOperationResult) {
                            const retryResponse = result?.placeholderMessageResendResponse;
                            //eslint-disable-next-line max-depth
                            if (!retryResponse?.webMessageInfoBytes) {
                                continue;
                            }
                            //eslint-disable-next-line max-depth
                            try {
                                const webMessageInfo = proto.WebMessageInfo.decode(retryResponse.webMessageInfoBytes);
                                const msgId = webMessageInfo.key?.id;
                                // Retrieve cached original message data (preserves LID details,
                                // timestamps, etc. that the phone may omit in its PDO response)
                                const cachedData = msgId
                                    ? await placeholderResendCache?.get(msgId)
                                    : undefined;
                                //eslint-disable-next-line max-depth
                                if (msgId) {
                                    await placeholderResendCache?.del(msgId);
                                }
                                let finalMsg;
                                //eslint-disable-next-line max-depth
                                if (cachedData && typeof cachedData === 'object') {
                                    // Apply decoded message content onto cached metadata (preserves LID etc.)
                                    cachedData.message = webMessageInfo.message;
                                    //eslint-disable-next-line max-depth
                                    if (webMessageInfo.messageTimestamp) {
                                        cachedData.messageTimestamp = webMessageInfo.messageTimestamp;
                                    }
                                    finalMsg = cachedData;
                                }
                                else {
                                    finalMsg = webMessageInfo;
                                }
                                logger?.debug({ msgId, requestId: response.stanzaId }, 'received placeholder resend');
                                messageSecretStore?.rememberMessages([finalMsg]);
                                ev.emit('messages.upsert', {
                                    messages: [finalMsg],
                                    type: 'notify',
                                    requestId: response.stanzaId
                                });
                            }
                            catch (err) {
                                logger?.warn({ err, stanzaId: response.stanzaId }, 'failed to decode placeholder resend response');
                            }
                        }
                    }
                    break;
                case proto.Message.ProtocolMessage.Type.MESSAGE_EDIT:
                    ev.emit('messages.update', [
                        {
                            // flip the sender / fromMe properties because they're in the perspective of the sender
                            key: { ...message.key, id: protocolMsg.key?.id },
                            update: {
                                message: {
                                    editedMessage: {
                                        message: protocolMsg.editedMessage
                                    }
                                },
                                messageTimestamp: protocolMsg.timestampMs
                                    ? Math.floor(toNumber(protocolMsg.timestampMs) / 1000)
                                    : message.messageTimestamp
                            }
                        }
                    ]);
                    break;
                case proto.Message.ProtocolMessage.Type.GROUP_MEMBER_LABEL_CHANGE:
                    const labelAssociationMsg = protocolMsg.memberLabel;
                    // an empty label means the member removed their tag (WA Web handles any memberLabel)
                    if (labelAssociationMsg) {
                        ev.emit('group.member-tag.update', {
                            groupId: chat.id,
                            label: labelAssociationMsg.label ?? '',
                            participant: message.key.participant,
                            participantAlt: message.key.participantAlt,
                            messageTimestamp: Number(message.messageTimestamp)
                        });
                    }
                    break;
                case proto.Message.ProtocolMessage.Type.LID_MIGRATION_MAPPING_SYNC:
                    const encodedPayload = protocolMsg.lidMigrationMappingSyncMessage?.encodedMappingPayload;
                    const { pnToLidMappings, chatDbMigrationTimestamp } = proto.LIDMigrationMappingSyncPayload.decode(encodedPayload);
                    logger?.debug({ pnToLidMappings, chatDbMigrationTimestamp }, 'got lid mappings and chat db migration timestamp');
                    const pairs = [];
                    for (const { pn, latestLid, assignedLid } of pnToLidMappings) {
                        const lid = latestLid || assignedLid;
                        pairs.push({ lid: `${lid}@lid`, pn: `${pn}@s.whatsapp.net` });
                    }
                    await signalRepository.lidMapping.storeLIDPNMappings(pairs);
                    if (pairs.length) {
                        for (const { pn, lid } of pairs) {
                            await signalRepository.migrateSession(pn, lid);
                        }
                    }
            }
        }
        else if (content?.reactionMessage) {
            const reaction = {
                ...content.reactionMessage,
                key: message.key
            };
            ev.emit('messages.reaction', [
                {
                    reaction,
                    key: content.reactionMessage?.key
                }
            ]);
        }
        else if (getMessageAddonKind(content)) {
            await processMessageAddon(message, {
                ev,
                creds,
                signalRepository,
                getMessage,
                logger,
                upsertType,
                messageSecretStore
            });
        }
        else if (message.messageStubType) {
            const jid = message.key?.remoteJid;
            //let actor = whatsappID (message.participant)
            let participants;
            const emitParticipantsUpdate = (action) => ev.emit('group-participants.update', {
                id: jid,
                author: message.key.participant,
                authorPn: message.key.participantAlt,
                authorUsername: message.key.participantUsername,
                participants,
                action
            });
            const emitGroupUpdate = (update) => {
                ev.emit('groups.update', [
                    {
                        id: jid,
                        ...update,
                        author: message.key.participant ?? undefined,
                        authorPn: message.key.participantAlt,
                        authorUsername: message.key.participantUsername
                    }
                ]);
            };
            const emitGroupRequestJoin = (participant, action, method) => {
                ev.emit('group.join-request', {
                    id: jid,
                    author: message.key.participant,
                    authorPn: message.key.participantAlt,
                    authorUsername: message.key.participantUsername,
                    participant: participant.lid,
                    participantPn: participant.pn,
                    action,
                    method: method
                });
            };
            const participantsIncludesMe = () => participants.find(jid => areJidsSameUser(meId, jid.phoneNumber)); // ADD SUPPORT FOR LID
            switch (message.messageStubType) {
                case WAMessageStubType.GROUP_PARTICIPANT_CHANGE_NUMBER:
                    participants = message.messageStubParameters.map((a) => JSON.parse(a)) || [];
                    emitParticipantsUpdate('modify');
                    break;
                case WAMessageStubType.GROUP_PARTICIPANT_LEAVE:
                case WAMessageStubType.GROUP_PARTICIPANT_REMOVE:
                    participants = message.messageStubParameters.map((a) => JSON.parse(a)) || [];
                    emitParticipantsUpdate('remove');
                    // mark the chat read only if you left the group
                    if (participantsIncludesMe()) {
                        chat.readOnly = true;
                    }
                    break;
                case WAMessageStubType.GROUP_PARTICIPANT_ADD:
                case WAMessageStubType.GROUP_PARTICIPANT_INVITE:
                case WAMessageStubType.GROUP_PARTICIPANT_ADD_REQUEST_JOIN:
                    participants = message.messageStubParameters.map((a) => JSON.parse(a)) || [];
                    if (participantsIncludesMe()) {
                        chat.readOnly = false;
                    }
                    emitParticipantsUpdate('add');
                    break;
                case WAMessageStubType.GROUP_PARTICIPANT_DEMOTE:
                    participants = message.messageStubParameters.map((a) => JSON.parse(a)) || [];
                    emitParticipantsUpdate('demote');
                    break;
                case WAMessageStubType.GROUP_PARTICIPANT_PROMOTE:
                    participants = message.messageStubParameters.map((a) => JSON.parse(a)) || [];
                    emitParticipantsUpdate('promote');
                    break;
                case WAMessageStubType.GROUP_CHANGE_ANNOUNCE:
                    const announceValue = message.messageStubParameters?.[0];
                    emitGroupUpdate({ announce: announceValue === 'true' || announceValue === 'on' });
                    break;
                case WAMessageStubType.GROUP_CHANGE_RESTRICT:
                    const restrictValue = message.messageStubParameters?.[0];
                    emitGroupUpdate({ restrict: restrictValue === 'true' || restrictValue === 'on' });
                    break;
                case WAMessageStubType.GROUP_CHANGE_SUBJECT:
                    const name = message.messageStubParameters?.[0];
                    chat.name = name;
                    emitGroupUpdate({ subject: name });
                    break;
                case WAMessageStubType.GROUP_CHANGE_DESCRIPTION:
                    const description = message.messageStubParameters?.[0];
                    chat.description = description;
                    emitGroupUpdate({ desc: description });
                    break;
                case WAMessageStubType.GROUP_CHANGE_INVITE_LINK:
                    const code = message.messageStubParameters?.[0];
                    emitGroupUpdate({ inviteCode: code });
                    break;
                case WAMessageStubType.GROUP_MEMBER_ADD_MODE:
                    const memberAddValue = message.messageStubParameters?.[0];
                    emitGroupUpdate({ memberAddMode: memberAddValue === 'all_member_add' });
                    break;
                case WAMessageStubType.GROUP_MEMBERSHIP_JOIN_APPROVAL_MODE:
                    const approvalMode = message.messageStubParameters?.[0];
                    emitGroupUpdate({ joinApprovalMode: approvalMode === 'on' });
                    break;
                case WAMessageStubType.GROUP_MEMBERSHIP_JOIN_APPROVAL_REQUEST_NON_ADMIN_ADD: // TODO: Add other events
                    const participant = JSON.parse(message.messageStubParameters?.[0]);
                    const action = message.messageStubParameters?.[1];
                    const method = message.messageStubParameters?.[2];
                    emitGroupRequestJoin(participant, action, method);
                    break;
            }
        }
        if (Object.keys(chat).length > 1) {
            ev.emit('chats.update', [chat]);
        }
    })().catch(async (err) => {
        // Rollback the in-flight idempotency marker so a redelivery /
        // retry of THIS message can re-enter and complete. Without this,
        // any throw from the body permanently locks the (msgId, sender)
        // pair into the "already processed" branch above and we'd
        // silently drop the next attempt — exactly what the retry /
        // redelivery path is designed to recover from.
        if (processedMessageCache && idempotencyKey) {
            try {
                await processedMessageCache.del(idempotencyKey);
            }
            catch (delErr) {
                logger?.warn?.({ err: delErr }, 'processMessage: failed to roll back idempotency key after error');
            }
        }
        throw err;
    });
};
export default processMessage;
