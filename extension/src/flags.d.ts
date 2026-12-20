/**
 * True only in the private build with the apply queue (see build.mjs). Test it directly
 * where the queue is used: that is what lets the bundler leave the queue out otherwise.
 */
declare const APPLY_QUEUE: boolean
