#!/usr/bin/env node
// Sign a request the way Shopify signs App Proxy requests, for local testing.
//
// Shopify's scheme: take every query param except `signature`, sort keys
// alphabetically, join as key=value with NO separator, HMAC-SHA256 with the
// app's client secret, hex-encode, and append as `signature`.
//
// Usage:
//   node sign-app-proxy-request.mjs <url> <client_secret> [logged_in_customer_id]
//
// Examples:
//   node sign-app-proxy-request.mjs "http://localhost:8787/apps/wishlist?shop=my-store.myshopify.com" shpss_xxx
//   node sign-app-proxy-request.mjs "http://localhost:8787/apps/wishlist?shop=my-store.myshopify.com" shpss_xxx 7434240032
//
// Prints a fully signed URL you can curl against `wrangler dev`.

import { createHmac } from 'node:crypto';

const [urlArg, secret, customerId] = process.argv.slice(2);
if (!urlArg || !secret) {
  console.error('Usage: node sign-app-proxy-request.mjs <url> <client_secret> [logged_in_customer_id]');
  process.exit(1);
}

const url = new URL(urlArg);
url.searchParams.delete('signature');

// Shopify always includes these on real App Proxy requests; add if missing
// so local requests match production shape.
if (!url.searchParams.has('timestamp')) {
  url.searchParams.set('timestamp', String(Math.floor(Date.now() / 1000)));
}
if (!url.searchParams.has('path_prefix')) {
  const prefix = url.pathname.split('/').slice(0, 3).join('/'); // e.g. /apps/wishlist
  url.searchParams.set('path_prefix', prefix);
}
// Empty string when no customer is logged in — matches Shopify's behavior.
url.searchParams.set('logged_in_customer_id', customerId ?? '');

// Sort params, join key=value with no separator. Multi-value params join
// their values with commas, per Shopify's scheme.
const grouped = {};
for (const [k, v] of url.searchParams) (grouped[k] ??= []).push(v);
const message = Object.keys(grouped)
  .sort()
  .map((k) => `${k}=${grouped[k].join(',')}`)
  .join('');

const signature = createHmac('sha256', secret).update(message).digest('hex');
url.searchParams.set('signature', signature);

console.log(url.toString());
