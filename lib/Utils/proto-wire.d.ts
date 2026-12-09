/**
 * Minimal protobuf wire helpers for messages and fields protococktail does not ship yet
 * (protobufjs drops unknown fields when decoding). Length-delimited and varint fields only;
 * fixed-width fields are skipped.
 */
export declare const encodeVarint: (value: number) => Buffer<ArrayBuffer>;
export declare const stringField: (field: number, value: string) => Buffer<ArrayBuffer>;
export declare const bytesField: (field: number, data: Uint8Array) => Buffer<ArrayBuffer>;
export declare const varintField: (field: number, value: number) => Buffer<ArrayBuffer>;
export type WireField = {
    field: number;
    wireType: number;
    value: number | Uint8Array;
};
export declare function readFields(buf: Uint8Array): Generator<WireField>;
