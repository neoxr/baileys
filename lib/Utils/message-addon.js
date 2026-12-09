import { proto } from 'protococktail';
import { areJidsSameUser, isHostedLidUser, isHostedPnUser, isJidGroup, isJidMetaAI, isLidUser, isPnUser, jidDecode, jidEncode, jidNormalizedUser } from '../WABinary/index.js';
import { toNumber } from './generics.js';
import { messageSecretCrypto } from './message-secret-crypto.js';
import { normalizeMessageContent } from './messages.js';
/** `SecretEncryptedMessage.SecretEncType` (WAWebProtobufsE2E); 4 and 5 are newer than the bundled proto */
export const SECRET_ENC_TYPE = {
    EVENT_EDIT: 1,
    MESSAGE_EDIT: 2,
    MESSAGE_SCHEDULE: 3,
    POLL_EDIT: 4,
    POLL_ADD_OPTION: 5
};
const USE_CASE = {
    pollVote: 'Poll Vote',
    encReaction: 'Enc Reaction',
    encComment: 'Enc Comment',
    eventResponse: 'Event Response',
    eventEdit: 'Event Edit',
    messageEdit: 'Message Edit',
    pollEdit: 'Poll Edit',
    pollAddOption: 'Poll Add Option'
};
const EDIT_KINDS = new Set(['eventEdit', 'messageEdit', 'pollEdit']);
/** Default `message_edit_window_duration_seconds` WA AB prop */
export const MESSAGE_EDIT_WINDOW_SECONDS = 20 * 60;
const BOT_EDIT_TYPES_TARGET_FIRST = new Set(['inner', 'last']);
/** Find the addon in a message, if it has one. Unknown `secretEncType` values return undefined */
export const getMessageAddonEnvelope = (message) => {
    const content = normalizeMessageContent(message);
    if (!content) {
        return undefined;
    }
    if (content.pollUpdateMessage) {
        const { pollCreationMessageKey, vote } = content.pollUpdateMessage;
        return { kind: 'pollVote', targetKey: pollCreationMessageKey, encPayload: vote?.encPayload, encIv: vote?.encIv };
    }
    if (content.encReactionMessage) {
        const { targetMessageKey, encPayload, encIv } = content.encReactionMessage;
        return { kind: 'encReaction', targetKey: targetMessageKey, encPayload, encIv };
    }
    if (content.encCommentMessage) {
        const { targetMessageKey, encPayload, encIv } = content.encCommentMessage;
        return { kind: 'encComment', targetKey: targetMessageKey, encPayload, encIv };
    }
    if (content.encEventResponseMessage) {
        const { eventCreationMessageKey, encPayload, encIv } = content.encEventResponseMessage;
        return { kind: 'eventResponse', targetKey: eventCreationMessageKey, encPayload, encIv };
    }
    if (content.secretEncryptedMessage) {
        const { targetMessageKey, encPayload, encIv, secretEncType } = content.secretEncryptedMessage;
        const kind = {
            [SECRET_ENC_TYPE.EVENT_EDIT]: 'eventEdit',
            [SECRET_ENC_TYPE.MESSAGE_EDIT]: 'messageEdit',
            [SECRET_ENC_TYPE.POLL_EDIT]: 'pollEdit',
            [SECRET_ENC_TYPE.POLL_ADD_OPTION]: 'pollAddOption'
        }[Number(secretEncType)];
        return kind ? { kind, targetKey: targetMessageKey, encPayload, encIv } : undefined;
    }
    return undefined;
};
export const getMessageAddonKind = (message) => getMessageAddonEnvelope(message)?.kind;
export const toMessageSecretBytes = (secret) => {
    if (!secret)
        return undefined;
    if (secret instanceof Uint8Array)
        return secret;
    if (typeof secret === 'string')
        return Buffer.from(secret, 'base64');
    if (secret.type === 'Buffer' && Array.isArray(secret.data))
        return Uint8Array.from(secret.data);
    return undefined;
};
/** `messageContextInfo.messageSecret` of a stored message, looking through futureproof wrappers */
export const getMessageSecret = (message) => toMessageSecretBytes(message?.messageContextInfo?.messageSecret ?? normalizeMessageContent(message)?.messageContextInfo?.messageSecret);
/** Adapt the socket's `getMessage` config hook to `MessageAddonDeps.getParent` */
export const makeAddonParentLookup = (getMessage) => async (key) => {
    const message = await getMessage(key);
    return message ? { messageSecret: getMessageSecret(message) } : undefined;
};
/**
 * JID pairs to try, in WA Web's order (`WAWebAddonEncryption.decryptAddOn`):
 * LID/LID, PN/PN, the forms as stored, then the mixed pairs WA logs as
 * `addon-asymmetric-decryption-*`. Remaining combinations follow so bot and
 * hosted JIDs still get a chance.
 */
export const buildAddonJidCandidates = (original, addon) => {
    const ordered = [
        [original.lid, addon.lid],
        [original.pn, addon.pn],
        [original.stored, addon.stored],
        [original.lid, addon.pn],
        [original.pn, addon.lid]
    ];
    for (const o of [original.lid, original.pn, original.stored]) {
        for (const a of [addon.lid, addon.pn, addon.stored]) {
            ordered.push([o, a]);
        }
    }
    const seen = new Set();
    const pairs = [];
    for (const [originalSender, addonSender] of ordered) {
        if (!originalSender || !addonSender)
            continue;
        const id = `${originalSender}\u0000${addonSender}`;
        if (seen.has(id))
            continue;
        seen.add(id);
        pairs.push({ originalSender, addonSender });
    }
    return pairs;
};
/** `widToUserJid`: drop device and agent; hosted domains map onto their plain LID/PN server */
const toPlainUserJid = (jid) => {
    const decoded = jidDecode(jid);
    if (!decoded)
        return '';
    if (isHostedLidUser(jid))
        return jidEncode(decoded.user, 'lid');
    if (isHostedPnUser(jid))
        return jidEncode(decoded.user, 's.whatsapp.net');
    return jidNormalizedUser(jid);
};
/** Resolves users into all their forms, caching lookups and seeding from known pairs */
class JidFormResolver {
    constructor(deps, knownPairs) {
        this.deps = deps;
        this.alternates = new Map();
        for (const [a, b] of knownPairs) {
            if (!a || !b)
                continue;
            const plainA = toPlainUserJid(a);
            const plainB = toPlainUserJid(b);
            if (plainA && plainB && plainA !== plainB) {
                this.alternates.set(plainA, plainB);
                this.alternates.set(plainB, plainA);
            }
        }
    }
    me() {
        const pn = toPlainUserJid(this.deps.me.id);
        const lid = this.deps.me.lid ? toPlainUserJid(this.deps.me.lid) : undefined;
        return { stored: pn, pn, lid };
    }
    isMe(jid) {
        return areJidsSameUser(jid, this.deps.me.id) || (!!this.deps.me.lid && areJidsSameUser(jid, this.deps.me.lid));
    }
    async alternate(plain) {
        const known = this.alternates.get(plain);
        if (known)
            return known;
        let found;
        try {
            if (isLidUser(plain)) {
                found = await this.deps.lidMapping?.getPNForLID(plain);
            }
            else if (isPnUser(plain)) {
                found = await this.deps.lidMapping?.getLIDForPN(plain);
            }
        }
        catch (err) {
            this.deps.logger?.debug({ err, jid: plain }, 'addon: LID/PN lookup failed');
        }
        const alt = found ? toPlainUserJid(found) : undefined;
        if (alt) {
            this.alternates.set(plain, alt);
            this.alternates.set(alt, plain);
        }
        return alt;
    }
    async forms(jid) {
        if (this.isMe(jid)) {
            return this.me();
        }
        const stored = jidNormalizedUser(jid);
        const plain = toPlainUserJid(jid);
        if (isLidUser(plain)) {
            return { stored, lid: plain, pn: await this.alternate(plain) };
        }
        if (isPnUser(plain)) {
            return { stored, pn: plain, lid: await this.alternate(plain) };
        }
        return { stored };
    }
}
/** Proves two forms belong to one user; unresolvable mixed forms do not count as the same */
const isSameUser = (a, b) => (!!a.lid && a.lid === b.lid) || (!!a.pn && a.pn === b.pn) || a.stored === b.stored;
const fail = (reason, kind, targetKey, error) => ({ ok: false, reason, kind, targetKey, error });
async function lookupParent(targetKey, deps, resolver) {
    const get = async (lookup, key) => {
        try {
            return await lookup(key);
        }
        catch (err) {
            deps.logger?.warn({ err, key }, 'addon: parent lookup failed');
            return undefined;
        }
    };
    // WA looks the parent up by key and by its LID/PN alternate key (WAWebDBProcessOrphansForNewMsg)
    let altKey;
    const getAltKey = async () => {
        if (altKey === undefined) {
            const field = isJidGroup(targetKey.remoteJid) ? 'participant' : 'remoteJid';
            const jid = targetKey[field];
            const plain = jid ? toPlainUserJid(jid) : '';
            const alt = plain ? await resolver.alternate(plain) : undefined;
            altKey = alt ? { ...targetKey, [field]: alt } : null;
        }
        return altKey;
    };
    if (deps.getStoredParent) {
        const stored = await get(deps.getStoredParent, targetKey);
        if (stored?.messageSecret) {
            return stored;
        }
        const alt = await getAltKey();
        const storedAlt = alt ? await get(deps.getStoredParent, alt) : undefined;
        if (storedAlt?.messageSecret) {
            return storedAlt;
        }
    }
    const primary = await get(deps.getParent, targetKey);
    if (primary?.messageSecret) {
        return primary;
    }
    const alt = await getAltKey();
    const secondary = alt ? await get(deps.getParent, alt) : undefined;
    return secondary?.messageSecret ? secondary : (primary ?? secondary);
}
function decodeAddonPlaintext(kind, plaintext) {
    switch (kind) {
        case 'pollVote':
            return { kind, message: proto.Message.PollVoteMessage.decode(plaintext) };
        case 'encReaction':
            return { kind, message: proto.Message.ReactionMessage.decode(plaintext) };
        case 'eventResponse':
            return { kind, message: proto.Message.EventResponseMessage.decode(plaintext) };
        default:
            return { kind, message: proto.Message.decode(plaintext) };
    }
}
/**
 * Decrypt an addon that uses a message secret.
 *
 * Supports poll votes, encrypted reactions and comments, event responses,
 * secret-encrypted event, message and poll edits, poll option additions,
 * and Meta AI `msmsg` replies. Returned failures include a reason.
 */
export async function decryptMessageAddon(input, deps) {
    if (input.bot) {
        return decryptBotMessageAddon(input, input.bot, deps);
    }
    const envelope = getMessageAddonEnvelope(input.message);
    if (!envelope) {
        return fail('not-addon');
    }
    const { kind, encPayload, encIv } = envelope;
    const targetKey = envelope.targetKey;
    if (!targetKey?.id || !targetKey.remoteJid) {
        return fail('invalid-envelope', kind);
    }
    if (encIv?.length !== 12 || !encPayload || encPayload.length < 16) {
        return fail('invalid-envelope', kind, targetKey);
    }
    const { key } = input;
    const resolver = new JidFormResolver(deps, [
        [key.participant, key.participantAlt],
        [key.remoteJid, key.remoteJidAlt],
        [deps.me.id, deps.me.lid]
    ]);
    const addonAuthor = key.fromMe ? deps.me.id : key.participant || key.remoteJid;
    const originalAuthor = targetKey.fromMe ? deps.me.id : targetKey.participant || targetKey.remoteJid;
    if (!addonAuthor || !originalAuthor) {
        return fail('invalid-envelope', kind, targetKey);
    }
    const [addonForms, originalForms] = await Promise.all([resolver.forms(addonAuthor), resolver.forms(originalAuthor)]);
    // WAWebProcessEncryptedMessageEditMsgs rejects an editor who is not the parent's author
    if (EDIT_KINDS.has(kind) && !isSameUser(originalForms, addonForms)) {
        return fail('sender-mismatch', kind, targetKey);
    }
    const parent = await lookupParent(targetKey, deps, resolver);
    if (!parent) {
        return fail('parent-missing', kind, targetKey);
    }
    const secret = toMessageSecretBytes(parent.messageSecret);
    if (!secret?.length) {
        return fail('secret-missing', kind, targetKey);
    }
    if (secret.length !== 32) {
        return fail('secret-bad-length', kind, targetKey);
    }
    const candidates = buildAddonJidCandidates(originalForms, addonForms);
    let decrypted;
    try {
        decrypted = messageSecretCrypto.decryptAddon(encPayload, encIv, secret, targetKey.id, candidates, USE_CASE[kind]);
    }
    catch (error) {
        return fail('decrypt-failed', kind, targetKey, error);
    }
    const used = candidates[decrypted.index];
    let decoded;
    try {
        decoded = decodeAddonPlaintext(kind, decrypted.plaintext);
    }
    catch (error) {
        return fail('decode-failed', kind, targetKey, error);
    }
    const invalid = validateDecodedAddon(decoded, targetKey);
    if (invalid) {
        return fail(invalid, kind, targetKey);
    }
    if (kind === 'messageEdit' && parent.timestampS && input.messageTimestamp) {
        if (toNumber(input.messageTimestamp) >= parent.timestampS + MESSAGE_EDIT_WINDOW_SECONDS) {
            return fail('outside-edit-window', kind, targetKey);
        }
    }
    if (decoded.kind === 'encComment' && !decoded.message.messageContextInfo?.messageSecret) {
        // WAWebProcessCommentMsg: a comment without its own secret inherits the envelope's
        const outerSecret = input.message?.messageContextInfo?.messageSecret ??
            normalizeMessageContent(input.message)?.messageContextInfo?.messageSecret;
        if (outerSecret) {
            decoded.message.messageContextInfo = { ...decoded.message.messageContextInfo, messageSecret: outerSecret };
        }
    }
    return {
        ok: true,
        ...decoded,
        targetKey,
        usedJids: { original: used.originalSender, addon: used.addonSender },
        plaintext: decrypted.plaintext
    };
}
function validateDecodedAddon(decoded, targetKey) {
    switch (decoded.kind) {
        case 'pollVote':
            return decoded.message.selectedOptions?.every(hash => hash.length === 32) === false
                ? 'invalid-payload'
                : undefined;
        case 'encReaction':
            // WAWebReactionsEncryption rejects reactions without senderTimestampMs
            return decoded.message.senderTimestampMs === null || decoded.message.senderTimestampMs === undefined
                ? 'invalid-payload'
                : undefined;
        case 'eventEdit':
        case 'messageEdit':
        case 'pollEdit': {
            const editedId = decoded.message.protocolMessage?.key?.id;
            return editedId && editedId !== targetKey.id ? 'invalid-payload' : undefined;
        }
        default:
            return undefined;
    }
}
async function decryptBotMessageAddon(input, bot, deps) {
    const kind = 'botMessage';
    const { key } = input;
    let envelope;
    try {
        envelope = proto.MessageSecretMessage.decode(bot.ciphertext);
    }
    catch (error) {
        return fail('invalid-envelope', kind, undefined, error);
    }
    const { encIv, encPayload } = envelope;
    const chat = bot.targetChatJid || key.remoteJid;
    if (!bot.targetId || !chat || !encIv || !encPayload || encIv.length !== 12 || encPayload.length < 16) {
        return fail('invalid-envelope', kind);
    }
    const resolver = new JidFormResolver(deps, [[deps.me.id, deps.me.lid]]);
    const targetSender = bot.targetSenderJid;
    // WAWebBotMessageSecret: the target defaults to us; group targets carry the sender as participant
    const targetKey = {
        remoteJid: jidNormalizedUser(chat),
        id: bot.targetId,
        fromMe: targetSender ? resolver.isMe(targetSender) : true,
        ...(isJidGroup(chat) && targetSender ? { participant: jidNormalizedUser(targetSender) } : {})
    };
    const parent = await lookupParent(targetKey, deps, resolver);
    if (!parent) {
        return fail('parent-missing', kind, targetKey);
    }
    const secret = toMessageSecretBytes(parent.messageSecret);
    if (!secret?.length) {
        return fail('secret-missing', kind, targetKey);
    }
    if (secret.length !== 32) {
        return fail('secret-bad-length', kind, targetKey);
    }
    // Without <meta target_sender_jid>, fbid (@bot) bots key on our LID and the rest on our PN
    // (WAWebBotMessageSecret, getMeLidUserOrThrow vs getMeUserOrThrow); try the other form second.
    const senderForms = targetSender ? await resolver.forms(targetSender) : resolver.me();
    const preferLid = targetSender ? isLidUser(toPlainUserJid(targetSender)) : isJidMetaAI(bot.author);
    const targetSenders = [
        ...new Set((preferLid ? [senderForms.lid, senderForms.pn] : [senderForms.pn, senderForms.lid]).concat(targetSender ? [senderForms.stored] : []))
    ].filter((jid) => !!jid);
    const editFirst = !!bot.editTargetId && BOT_EDIT_TYPES_TARGET_FIRST.has(bot.editType ?? '');
    const msgIds = [
        ...new Set((editFirst ? [bot.editTargetId, key.id] : [key.id, bot.editTargetId]).filter(id => !!id))
    ];
    const botJid = jidNormalizedUser(bot.author);
    if (!targetSenders.length || !msgIds.length || !botJid) {
        return fail('invalid-envelope', kind, targetKey);
    }
    const candidates = [];
    for (const sender of targetSenders) {
        for (const msgId of msgIds) {
            candidates.push({ msgId, targetSender: sender, botJid });
        }
    }
    let decrypted;
    try {
        decrypted = messageSecretCrypto.decryptBotMessage(encPayload, encIv, secret, candidates);
    }
    catch (error) {
        return fail('decrypt-failed', kind, targetKey, error);
    }
    let message;
    try {
        // msmsg plaintext carries no PKCS7 padding (WAWebHandleMsgProcess)
        message = proto.Message.decode(decrypted.plaintext);
    }
    catch (error) {
        return fail('decode-failed', kind, targetKey, error);
    }
    const used = candidates[decrypted.index];
    return {
        ok: true,
        kind,
        message,
        targetKey,
        usedJids: { original: used.targetSender, addon: used.botJid },
        plaintext: decrypted.plaintext
    };
}
