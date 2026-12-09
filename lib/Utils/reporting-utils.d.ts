import { proto } from 'protococktail';
import type { WAMessageContent, WAMessageKey } from '../Types/index.js';
import type { BinaryNode } from '../WABinary/index.js';
export type ReportingField = {
    f: number;
    m?: boolean;
    s?: ReportingField[];
};
export declare const shouldIncludeReportingToken: (message: proto.IMessage) => boolean;
/** reporting token content of an encoded `Message`, or null when it has none (version 2 fields) */
export declare const getReportingTokenContent: (messageBytes: Uint8Array) => Buffer<ArrayBufferLike> | null;
/** HKDF(messageSecret, stanzaId + senderJid + remoteJid + "Report Token"), WAWebReportingTokenUtils.genReportingTokenKeyFromMessageSecret */
export declare const getReportingTokenKey: (messageSecret: Uint8Array, stanzaId: string, senderJid: string, remoteJid: string) => Uint8Array<ArrayBufferLike>;
export declare const getMessageReportingToken: (msgProtobuf: Buffer, message: WAMessageContent, key: WAMessageKey) => Promise<BinaryNode | null>;
