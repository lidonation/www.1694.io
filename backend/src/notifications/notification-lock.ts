// Adder ingestion, rollback, subscription changes and claiming a Telegram job share one
// advisory lock. Every holder is a short database-only transaction: the Telegram send
// itself runs after the claim commits, with no transaction, lock or pooled connection held.
const key = '1694, 557';

export const NOTIFICATION_LOCK = `SELECT pg_advisory_xact_lock(${key})`;
export const NOTIFICATION_TRY_LOCK = `SELECT pg_try_advisory_xact_lock(${key}) AS acquired`;

// Unsent Telegram jobs park after this many attempts until their owner retries them.
export const TELEGRAM_MAX_ATTEMPTS = 8;
export const TELEGRAM_SEND_TIMEOUT_MS = 5000;
// A claimed job is reclaimable after this lease, so a crashed worker cannot strand it.
// It must stay well above the send timeout so a live send is never claimed twice.
export const TELEGRAM_CLAIM_SECONDS = 30;
