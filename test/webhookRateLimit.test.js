'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createWebhookRateLimiter } = require('../src/webhookRateLimit');

test('rate limiter allows a bounded burst then rejects until the window expires', () => {
  let now = 1000;
  const limiter = createWebhookRateLimiter({ windowMs: 1000, maxRequests: 2, maxKeys: 4, now: () => now });
  assert.equal(limiter.allow('provider-ip'), true);
  assert.equal(limiter.allow('provider-ip'), true);
  assert.equal(limiter.allow('provider-ip'), false);
  now += 1000;
  assert.equal(limiter.allow('provider-ip'), true);
});

test('rate limiter bounds identities and prunes expired buckets', () => {
  let now = 0;
  const limiter = createWebhookRateLimiter({ windowMs: 100, maxRequests: 5, maxKeys: 2, now: () => now });
  assert.equal(limiter.allow('one'), true);
  assert.equal(limiter.allow('two'), true);
  assert.equal(limiter.allow('three'), false);
  now = 100;
  assert.equal(limiter.allow('three'), true);
  assert.equal(limiter.size(), 1);
});

test('rate limiter rejects empty identities and invalid configuration', () => {
  const limiter = createWebhookRateLimiter();
  assert.equal(limiter.allow(''), false);
  assert.throws(() => createWebhookRateLimiter({ maxRequests: 0 }), /configuration/i);
});
