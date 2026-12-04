/** Where the kit's files lie in this package. */
export declare const KIT_DIR: string;
/** The files a repository holds as they are in the kit, by their path in both. */
export declare const KIT_FILES: string[];
/** Starting points a repository changes to its needs: written once, never overwritten, not checked. */
export declare const KIT_EXAMPLES: string[];
/** Copies the kit's files into a repository; the examples only where there is none yet. */
export declare function sync(dir: string): { written: string[]; kept: string[] };
/** The kit's files a repository does not hold, or holds changed. */
export declare function check(dir: string): { file: string; problem: "missing" | "changed" }[];
