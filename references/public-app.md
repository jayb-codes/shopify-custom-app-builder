# Public / multi-store app — what changes

Read this when Step 1 resolves to "this needs to run on more than one store" — even "maybe later, for my two friends' shops." It maps what carries over from the custom-app patterns and what gets replaced. This is a map, not a full build guide: for a public app, start from Shopify's CLI starter template rather than hand-rolling, which is the *opposite* of the custom-app advice — the template exists precisely to handle the multi-tenant auth machinery below.

## The mental shift

A custom app has one store, one secret, one token path. A public app is a service that many shops install, so every request must answer "which shop is this, and do I have a token for it?" That means: an install flow, per-shop token storage, and Shopify's review process standing between you and distribution.

## Distribution — three tiers, pick the smallest that works

1. **Everyone runs their own custom app** (the SKILL.md model): still valid for open-source code! Two friends can each create their own custom app and self-host. Zero OAuth, zero review. This is the escape hatch to check before building any of the below.
2. **Custom distribution**: a single install link for stores you name, without an App Store listing or review. The middle tier for "me and a few known shops" — but the app still needs real multi-tenant auth.
3. **Public App Store listing**: full review, compliance webhooks, and support obligations — the price of strangers finding and installing it.

## Auth — what replaces the client-credentials grant

Modern recommended stack for an app rendered in the Shopify admin:

- **Shopify managed installation**: declare scopes in `shopify.app.toml`; Shopify handles the install/consent screen. Avoid the legacy redirect-based authorization code grant unless building a standalone (non-embedded) app.
- **Session tokens** (App Bridge): every request from your embedded frontend carries a short-lived JWT; the backend verifies it to know which shop and user is calling. This is the public-app analogue of App Proxy signature checking — same principle (verify every inbound request cryptographically), different mechanism.
- **Token exchange**: the backend swaps a session token for an Admin API access token. Use the Shopify API library's `tokenExchange` rather than implementing it.
- **Online vs offline tokens**: offline tokens (long-lived, per shop) for background work like webhooks and syncs; online tokens (per user, expiring) when actions should respect individual staff permissions.

Per-shop tokens have to live somewhere: a `shops` table in D1 (or the template's session storage) keyed by shop domain. This is the multi-tenant storage the custom-app model let you skip.

## What carries over from SKILL.md unchanged

- Webhook HMAC verification (raw body, `X-Shopify-Hmac-Sha256`) and idempotency/fast-200 handling — identical, now multiplied across shops.
- App Proxy signature + `logged_in_customer_id` rules for storefront-facing endpoints — identical.
- The storage ladder (Step 4) — but every key gains a shop dimension: customer metafields are already shop-scoped, while KV/D1 keys must include the shop domain.
- Merge-on-write sync (Step 6), the aggregate-counters pattern (Step 7), theme app extensions (references/theme-app-extension.md — they're the standard storefront UI for public apps).

## New obligations that have no custom-app equivalent

- **Mandatory compliance webhooks**: `customers/data_request`, `customers/redact`, `shop/redact` — declared in `shopify.app.toml` under `compliance_topics`, and they must actually delete/report data, not just return 200.
- **Billing API** if charging — App Store apps must bill through Shopify, not Stripe.
- **App review** for a public listing: expect scrutiny of scopes (request the minimum), performance, and UX (embedded apps are expected to use App Bridge + Polaris — the machinery Step 7 told a custom app to skip).
- **Operational reality**: uninstall webhooks to clean up shop data, rate limits budgeted per shop, and support for merchants you've never met. This is the "ongoing support obligation" the custom-app tradeoff avoids — going public un-avoids it.
