'use strict';

function createWebhookRateLimiter({
  windowMs = 60_000,
  maxRequests = 120,
  maxKeys = 10_000,
  now = Date.now
} = {}) {
  if (!Number.isSafeInteger(windowMs) || windowMs <= 0 ||
      !Number.isSafeInteger(maxRequests) || maxRequests <= 0 ||
      !Number.isSafeInteger(maxKeys) || maxKeys <= 0 ||
      typeof now !== 'function') {
    throw new TypeError('Invalid webhook rate limiter configuration');
  }
  const buckets = new Map();
  let calls = 0;

  function prune(timestamp) {
    for (const [key, bucket] of buckets) {
      if (timestamp - bucket.startedAt >= windowMs) buckets.delete(key);
    }
  }

  function allow(identity) {
    const key = String(identity || '').slice(0, 256);
    if (!key) return false;
    const timestamp = now();
    calls += 1;
    if ((calls % 64) === 0 || buckets.size >= maxKeys) prune(timestamp);

    const current = buckets.get(key);
    if (current && timestamp - current.startedAt < windowMs) {
      if (current.count >= maxRequests) return false;
      current.count += 1;
      return true;
    }
    if (!current && buckets.size >= maxKeys) return false;
    buckets.set(key, { startedAt: timestamp, count: 1 });
    return true;
  }

  return Object.freeze({ allow, size: () => buckets.size });
}

module.exports = { createWebhookRateLimiter };
