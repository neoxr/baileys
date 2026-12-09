export declare const makeMutex: () => {
    mutex<T>(code: () => Promise<T> | T): Promise<T>;
};
export type Mutex = ReturnType<typeof makeMutex>;
export type KeyedMutex = {
    /** Run `task` after earlier tasks with the same key, and after any earlier unkeyed call. */
    mutex<T>(key: string, task: () => Promise<T> | T): Promise<T>;
    /**
     * @deprecated Pass a key. Without one the task runs exclusively against
     * every key, the single-lock behavior these mutexes had before 7.1.0.
     */
    mutex<T>(task: () => Promise<T> | T): Promise<T>;
};
export declare const makeKeyedMutex: () => KeyedMutex;
