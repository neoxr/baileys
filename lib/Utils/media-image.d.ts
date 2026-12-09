export declare const getImageProcessingLibrary: () => Promise<{
    sharp: typeof import("sharp");
    jimp?: undefined;
} | {
    jimp: typeof import("jimp");
    sharp?: undefined;
}>;
