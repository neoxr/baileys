import { proto } from 'protococktail';
import type { InteractiveMessageOptions, InteractiveResponse, ListOptions, ListSection, NativeFlowButton, NativeFlowResponseOptions, ReplyButton, ReplyButtonsOptions, TemplateButton, TemplateOptions, WAMediaUpload, WAMessage, WAMessageContent } from '../Types/index.js';
import type { BinaryNode } from '../WABinary/index.js';
import type { ILogger } from './logger.js';
/** Uploads one media item and returns the message content holding it */
export type InteractiveMediaPreparer = (media: {
    image: WAMediaUpload;
} | {
    video: WAMediaUpload;
} | {
    document: WAMediaUpload;
    mimetype: string;
    fileName?: string;
}) => Promise<WAMessageContent>;
/** Builds the proto of one native flow button */
export declare const buildNativeFlowButton: (button: NativeFlowButton) => proto.Message.InteractiveMessage.NativeFlowMessage.INativeFlowButton;
/** Builds an `interactiveMessage` the way WA Web expects to render it */
export declare const buildInteractiveMessage: (options: InteractiveMessageOptions, prepareMedia: InteractiveMediaPreparer, logger?: ILogger) => Promise<proto.Message.IInteractiveMessage>;
/** Builds a `buttonsMessage` with reply buttons */
export declare const buildButtonsMessage: (options: ReplyButtonsOptions, prepareMedia: InteractiveMediaPreparer) => Promise<proto.Message.IButtonsMessage>;
/** Builds a `templateMessage` with a hydrated four-row template */
export declare const buildTemplateMessage: (options: TemplateOptions, prepareMedia: InteractiveMediaPreparer) => Promise<proto.Message.ITemplateMessage>;
/** Builds a single-select `listMessage` */
export declare const buildListMessage: (options: ListOptions) => proto.Message.IListMessage;
/** Builds `buttonsMessage.buttons` from reply buttons */
export declare const buildReplyButtons: (buttons: ReplyButton[]) => proto.Message.ButtonsMessage.IButton[];
/** Builds `hydratedButtons` from template buttons */
export declare const buildTemplateButtons: (buttons: TemplateButton[]) => proto.IHydratedTemplateButton[];
/** Builds `listMessage.sections` from list sections */
export declare const buildListSections: (sections: ListSection[]) => proto.Message.ListMessage.ISection[];
/** Builds an `interactiveResponseMessage` answering a native flow */
export declare const buildNativeFlowResponse: (options: NativeFlowResponseOptions) => proto.Message.IInteractiveResponseMessage;
/**
 * Native flow name WA Web derives from a message (WAWebE2EProtoUtils.getBizNativeFlowName):
 * the flow of the first native flow button, or `mixed` for an interactive message without buttons.
 * Buttons WA Web does not know (such as `single_select`) map to `mixed`, which receivers accept
 * for any button.
 */
export declare const getNativeFlowName: (content: WAMessageContent | null | undefined) => string | undefined;
/**
 * The `<biz>` child WhatsApp requires on an outgoing buttons, list or interactive message.
 * Receivers drop a list or buttons message without it, and ignore native flow buttons whose
 * flow name does not match it. Returns `undefined` for every other message.
 */
export declare const getBizNodeForMessage: (message: WAMessageContent | null | undefined) => BinaryNode | undefined;
/**
 * Reads the choice a user made on buttons, a list, a template, a carousel or a native flow.
 * Accepts a full message from `messages.upsert` or its `message` content.
 * Returns `undefined` when the message is not such a reply.
 */
export declare const getInteractiveResponse: (message: WAMessage | proto.IWebMessageInfo | WAMessageContent | null | undefined) => InteractiveResponse | undefined;
