import { proto } from 'protococktail';
import type { WAMessage, WAMessageContent, WAMessageKey } from '../Types/index.js';
import { type BinaryNode } from '../WABinary/index.js';
/**
 * Most targets WA accepts in one status `<mentioned_users>` list
 * (WASmaxStatusPublishPostBroadcastStatusRPC, `REPEATED_CHILD(..., 1, 5)`)
 */
export declare const MAX_STATUS_MENTIONS = 5;
/**
 * True when the message is an addon or protocol message that must not be wrapped as a group status
 * post. Looks inside future-proof wrappers, so `ephemeralMessage { protocolMessage }` counts as an addon.
 */
export declare const isGroupStatusAddon: (message: WAMessageContent) => boolean;
/**
 * Wrap content as a group status post: `Message.groupStatusMessageV2 { message }`
 * (WAE2E field 103, unwrapped by WAWebE2EProtoParser). `messageContextInfo` stays on the outer
 * message, as WA Web does for `deviceSentMessage`. The inner content's `contextInfo.isGroupStatus`
 * (ContextInfo field 66) is set when the content carries a context info.
 *
 * Addons and protocol messages are returned unchanged.
 */
export declare const wrapGroupStatusMessage: (message: WAMessageContent) => WAMessageContent;
/** True when the proto carries a group status post wrapper */
export declare const hasGroupStatusWrapper: (message: WAMessageContent | null | undefined) => boolean;
/**
 * True when the stanza itself marks a group status: a `<status>` stanza from a group
 * (WAWebCommsHandleMessagingStanza) or `<meta is_group_status="true">` (WAWebHandleMsgParser).
 * WA Web uses this stanza-level flag to pick the `status` delivery receipt class.
 */
export declare const isGroupStatusStanza: (node: BinaryNode) => boolean;
/** True for a group status post, or for an addon that arrived flagged as a group status */
export declare const isGroupStatusMessage: (msg: Pick<WAMessage, "isGroupStatus" | "message">) => boolean;
/**
 * Build the notice sent to a target mentioned in a personal status. Groups get
 * `groupStatusMentionMessage` (WAE2E field 92), users `statusMentionMessage` (field 87), both
 * wrapping `protocolMessage { key, type: STATUS_MENTION_MESSAGE }`.
 */
export declare const generateStatusMentionMessage: (statusKey: WAMessageKey, target: string) => WAMessageContent;
/** `<meta>` attributes for a status mention notice (WASmaxMessageDeliverRegularRPC, WASmaxMessagePublishIndividualRPC) */
export declare const getStatusMentionMetaAttrs: (target: string) => Record<string, string>;
/**
 * Read a status mention notice. Returns the mentioned status ID and whether the notice
 * points a group at the status, or undefined when the message is not a mention notice.
 */
export declare const getStatusMention: (message: WAMessageContent | null | undefined) => {
    statusId: string | undefined;
    statusKey: proto.IMessageKey | undefined;
    isGroupMention: boolean;
} | undefined;
