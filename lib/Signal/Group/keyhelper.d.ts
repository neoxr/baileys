type KeyPairType = {
    pubKey: Uint8Array;
    privKey: Uint8Array;
};
export declare function generateSenderKey(): Buffer;
export declare function generateSenderKeyId(): number;
export interface SigningKeyPair {
    public: Buffer;
    private: Buffer;
}
export declare function generateSenderSigningKey(key?: KeyPairType): SigningKeyPair;
export {};
