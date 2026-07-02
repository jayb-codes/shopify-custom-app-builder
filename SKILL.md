---
name: shopify-custom-app-builder
description: Guides building a single-store Shopify custom app (not a public App Store app), typically on Cloudflare Workers — Dev Dashboard/CLI credentials with the client-credentials grant, project layout (minimal vs shopify.app.toml), storage choice (metafields vs KV vs D1), App Proxy and webhook signature verification, guest vs logged-in customer state, multi-device sync with merge-on-write, and a single-tenant dashboard. Use whenever the user wants a tool, integration, or small app for their own Shopify store rather than an App Store product — "custom app for my store," "internal Shopify tool," "sync X with a metafield," "Shopify app on Cloudflare Workers," "app proxy endpoint," "shopify.app.toml," "theme app extension or theme block," or "don't want OAuth/App Store review" should all trigger this. Also use it when deciding between a custom app and a public app — it explains the tradeoff and defaults to custom unless multi-store distribution is actually needed.
---

# Shopify Custom App Builder

A custom app is scoped to exactly one Shopify store. It skips the multi-tenant OAuth flow, the App Store review, and the ongoing support obligations that come with a public/listed app — in exchange, it can't be installed by anyone else. That trade is right far more often than people assume: most "build a Shopify app" requests are really "I need this store to do something extra," not "I want to sell an app." Default to custom unless the user explicitly needs other merchants to install it through Shopify's app ecosystem.

## Before generating a full plan: ask, don't assume

This skill involves several decisions where guessing produces a plan that's confidently wrong in a way that's expensive to unwind later (wrong app type, wrong storage engine, wrong license). Before writing out the full architecture, check whether the request already answers each of these; if not, ask a short clarifying question rather than picking a default and running with it silently. If a question-asking tool is available (e.g. AskUserQuestion), use it for the ones with a small set of concrete options; otherwise ask directly in your reply and wait for the answer before producing the full plan.

The decisions worth confirming up front, roughly in order of how expensive they are to get wrong:
- **Single store or multiple?** (Step 1) — this determines custom app vs. public app, which reshapes nearly everything downstream. Don't infer this from a passing phrase like "for my store" alone if the user also mentions other merchants, competitors, or "other people using this" anywhere in the request — that's a signal worth surfacing rather than resolving silently.
- **Storage shape** (Step 4) if the request doesn't make it obvious whether the data is per-customer, shop-level settings, or a queue/relational structure — a one-line description of what gets stored and how it's looked up later is usually enough to resolve this without a full question.
- **License**, if the user has mentioned open-sourcing this at all (Step 8) — don't assume MIT or any other license.

It's fine to proceed without asking when the request already makes the answer clear (e.g. "just for my own store" unambiguously answers the first one). The goal is to avoid *silent* assumptions on load-bearing decisions, not to interrogate every request.

**A note on dated facts.** This skill encodes specific limits and platform behaviors as of mid-2026: the 128KB JSON metafield cap, 24-hour access tokens, the 30-block extension limit, the Dev Dashboard creation flow. The *patterns* here age well; the *numbers and flows* are Shopify's to change. When one of these facts is load-bearing for a decision you're about to make, verify it against shopify.dev first (via the Shopify Dev MCP or docs search if available) rather than relying on this file. Trust the patterns; re-check the numbers.

## Step 1 — Confirm custom app is the right call

Ask (or infer from context) whether this needs to run on more than one store. If yes — even "maybe later" — that's a public app with OAuth: read `references/public-app.md` for what changes (managed installation, session tokens + token exchange, per-shop token storage, compliance webhooks) and what carries over. If the answer is "just my store" or "I'll open-source the code and let other people run their own copy," custom app is correct: each user who wants it creates their *own* custom app in their *own* store. There is no shared install flow to build.

## Step 2 — Create the custom app credentials

Custom apps are created via the **Dev Dashboard** (dev.shopify.com) or the **Shopify CLI** (`shopify app config link` / `shopify app dev`), then installed on the store. If the user is following an older tutorial that references the classic Admin flow ("Settings → Apps → Develop apps"), flag that it was retired in January 2026 and point them at the Dev Dashboard — there is no static admin token to copy out of a settings page anymore.

Authentication uses the OAuth **client credentials grant**: the app holds its client ID and client secret, and exchanges them for an Admin API access token by POSTing `grant_type=client_credentials` (with the ID and secret) to `https://{shop}.myshopify.com/admin/oauth/access_token`. Tokens expire after 24 hours, so the app requests a fresh one when needed and caches it (Step 3 shows how). This is still non-interactive and single-store — no user-facing consent redirect the way a public app has — it just means "fetch a token at runtime" rather than "paste a token into a secret once."

Request only the scopes the task actually needs (e.g. `read_customers, write_customers` for customer metafield work, `read_products` for product reads). Over-scoping a custom app is a common unnecessary risk since there's no app review to catch it.

The credentials that come out of this step, and what each is for — one of them does double duty, which trips people up:
- **Client ID + client secret** — exchanged at runtime for short-lived Admin API access tokens. The client secret *also* verifies that inbound requests (App Proxy calls, webhooks) genuinely came from Shopify, via HMAC signature checking (Step 5). Token exchange and signature verification are different concerns that happen to share a secret — keep them mentally separate.
- **Storefront API token** (if needed) — a separate, more limited token for unauthenticated product/catalog reads.

One more piece of Shopify-side setup that's easy to forget because it isn't code: if the storefront will call the app (i.e. you need an App Proxy endpoint), configure the App Proxy now — a subpath like `/apps/your-path` pointing at your server's URL. In the CLI-managed layout from Step 3 this is declared in `shopify.app.toml`; otherwise set it in the app's configuration by hand. Without it, storefront requests never reach your handler.

## Step 3 — Pick a project layout, then scaffold

Two sane layouts exist for a custom app. The choice isn't about runtime — it's about how much of the Shopify-side configuration is managed as code:

**Minimal hand-rolled** — the default for small internal tools nobody else will run:

```
wrangler.toml          # [vars] for non-secret config (shop domain, API version)
src/index.js           # fetch handler / routing
src/shopify.js         # Admin + Storefront GraphQL helpers
.dev.vars.example       # documents required secrets without real values
```

Shopify-side setup (scopes, App Proxy, webhook subscriptions) is done once by hand in the Dev Dashboard or with one-off GraphQL calls. Fastest to stand up; the cost is that the app's Shopify-side config lives in dashboard clicks nobody can review or reproduce later.

**CLI-managed layout** — the standard Shopify app project shape. Prefer this once the repo will be shared or open-sourced, or when the app has storefront UI:

```
shopify.app.toml       # client_id, [access_scopes], [webhooks] subscriptions, app proxy config
wrangler.toml          # runtime config stays separate (or package.json for a Node host)
src/                   # same server code as the minimal layout
extensions/            # optional: theme app extension for storefront UI
```

The payoff is that scopes, webhook subscriptions, and the App Proxy are *declared* in `shopify.app.toml` and applied with `shopify app deploy` — which converts the two easiest-to-forget setup steps in this skill (App Proxy configuration in Step 2, webhook registration below) into versioned, reproducible config. For an open-source repo it's the difference between a README that says "now click through the Dev Dashboard like this" and one that says `shopify app config link && shopify app deploy`. Contributors also get a layout they already recognize from every other Shopify app. One trap when copying toml examples: `compliance_topics` webhook blocks are an App Store requirement — a custom app doesn't need them (Step 8 covers the polite equivalent).

Storefront UI has the same fork. A copy-into-theme block (a snippet plus a vanilla custom element the merchant pastes into their theme — no build step, no deploy pipeline) is right for a self-hosted single store where the author owns the theme. A **theme app extension** in `extensions/` (added through the theme editor, no theme file edits, survives theme updates, deployed by the CLI) is right the moment the answer to "who installs this?" is "strangers" — non-technical users copying files into their theme is where self-hosted tools go to die. When the extension path wins, read `references/theme-app-extension.md` for the build reference (block types, structure, limits, workflow); this skill's server-side patterns (App Proxy verification, storage, sync) apply unchanged either way.

The runtime underneath is an orthogonal choice. Cloudflare Workers is a strong default: no server to manage, generous free tier, and `wrangler secret put` maps cleanly onto the credentials from Step 2.

### Local development

Develop against a **dev store with its own custom app and credentials** — never point local code at the live store's secrets. Wrangler environments (`[env.dev]` / production) keep the two configs separate cleanly. The awkward part of local dev is that Shopify won't proxy storefront requests to localhost, so App Proxy endpoints can't be exercised end-to-end from a theme until deployed. Don't respond by skipping signature verification "just locally" — instead generate correctly signed requests yourself: `scripts/sign-app-proxy-request.mjs` (bundled with this skill) takes a URL, a secret, and an optional customer ID and produces the same signed query string Shopify would send, so `wrangler dev` can be tested with real verification on from day one.

A minimal Admin GraphQL helper, including the client-credentials token exchange from Step 2:

```js
let tokenCache = { token: null, expiresAt: 0 };

export async function getAccessToken(env) {
  // Module-scope state persists per Workers isolate — fine as a cache
  // (worst case a cold isolate re-fetches). Refresh a minute early.
  if (tokenCache.token && Date.now() < tokenCache.expiresAt - 60_000) return tokenCache.token;
  const res = await fetch(`https://${env.SHOPIFY_STORE}/admin/oauth/access_token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      grant_type: 'client_credentials',
      client_id: env.SHOPIFY_CLIENT_ID,
      client_secret: env.SHOPIFY_CLIENT_SECRET,
    }),
  });
  if (!res.ok) throw new Error(`Token exchange failed: ${res.status}`);
  const { access_token, expires_in } = await res.json(); // expires_in: 86399 (24h)
  tokenCache = { token: access_token, expiresAt: Date.now() + expires_in * 1000 };
  return access_token;
}

export async function graphql(env, query, variables = {}) {
  const url = `https://${env.SHOPIFY_STORE}/admin/api/${env.SHOPIFY_API_VERSION}/graphql.json`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Shopify-Access-Token': await getAccessToken(env),
    },
    body: JSON.stringify({ query, variables }),
  });
  if (!res.ok) throw new Error(`Admin API error: ${res.status}`);
  const json = await res.json();
  if (json.errors?.length) throw new Error(json.errors.map(e => e.message).join(', '));
  return json.data;
}
```

Two Admin API behaviors that bite people who only check top-level `errors`:
- **Mutations report validation failures in `userErrors`** on the mutation payload, not in top-level `errors`. A mutation can "succeed" at the GraphQL level while doing nothing. Check `userErrors` on every mutation result — either in the helper's callers or by convention in a `mutate()` wrapper.
- **Throttling is cost-based**, and a throttled request comes back as a top-level error with a `THROTTLED` code. For anything that loops over many records, catch that case and retry after a short wait instead of failing the whole job.

Don't reach for Shopify's official Node/Remix app template here — it assumes a traditional server and doesn't map cleanly onto Workers. Hand-rolling the handful of fetch calls a custom app needs is simpler than adapting that template.

**Not deploying to Cloudflare?** Workers is a default, not a requirement — everything else in this skill (credentials, storage decision, signature verification, merge-on-write, tenancy, packaging) is runtime-agnostic. If the user prefers a traditional Node server, Deno, Bun, or a container host, keep the same structure and swap the Workers-specific parts: env vars or a secrets manager instead of `wrangler secret put`, any always-on process instead of a fetch handler, and the storage ladder in Step 4 still applies except KV/D1 become "whatever key-value store / SQL database the host provides" (metafields work identically everywhere). The token cache in `getAccessToken` becomes a plain module variable — simpler, since there's no isolate lifecycle to think about.

If the app needs to react to store events (a product restocking, an order being placed) rather than just responding to requests, register a webhook subscription as part of this setup step. In the CLI-managed layout, declare it under `[[webhooks.subscriptions]]` in `shopify.app.toml` and run `shopify app deploy`; in the minimal layout, make a one-time `webhookSubscriptionCreate` call in the Admin GraphQL API, pointing at a route on this server. Either way this is easy to forget because it isn't a route you write — but without it the webhook handler in Step 5 never receives anything.

## Step 4 — Pick the right storage, don't default to a database

This is the decision most likely to be over-engineered. Walk through it in this order before reaching for a database:

1. **Does the data belong to a specific customer, and should the merchant own it in their own Shopify data?** Use a **customer metafield** (JSON type). No separate database, no data-residency question, and it shows up in the merchant's own Admin if they go looking. This is the right default for anything like "remember this customer's preferences/saved items/settings." Size sanity check: JSON metafields are capped at **128KB** on API 2026-04+ — plenty for lists of saved items or settings, but design in a growth bound (item caps, the tombstone expiry in Step 6) rather than assuming unbounded appends.

   Store *references* (product/variant IDs or handles), not denormalized copies of product data — prices, titles, and availability go stale the moment you write them. Enrich on read: fetch the live data for the whole stored list in **one batched query** (`nodes(ids: [...])`, or aliased `product(handle:)` fields), not a request per item, and handle deleted/archived products gracefully (drop or flag them, don't error). This enrich-on-read step is the single most repeated piece of code in reference-storage apps — expect to write it, and mind the Storefront API's per-query cost budget by chunking large lists.
2. **Does the data belong to the shop as a whole (app-level settings, not per-customer)?** Use a **shop metafield**, or if it needs fast reads across many keys, **Workers KV**. KV is the right call for simple key-value settings (feature flags, style options) — not for anything relational.
3. **Only reach for D1 (or another real database) if the data is genuinely relational** — multiple related tables, need for complex queries, or aggregate reporting across many records that KV/metafields can't do efficiently. Justify this explicitly rather than defaulting to it; it's the heaviest option and adds a real dependency a self-hosted open-source user has to provision.

A useful test for "genuinely relational": will you ever need to look up records by something other than a single known key? Metafields and KV are both fundamentally key-to-value lookups. Data that's naturally a *queue* or *inbox* — signups waiting on a product restock, pending notifications, anything where an incoming event ("this product is back in stock") needs to fan out to "everyone waiting on it" — needs a query by a field that isn't the primary key, which is exactly what KV is bad at and D1 is built for. That shape shows up often enough to call out separately from "shop-level settings."

If the app *notifies* people, plan the delivery channel explicitly — Workers (and most serverless hosts) can't send email natively. Options in rough order of fit: the store's existing marketing platform via API (Klaviyo, Mailchimp — keeps unsubscribe handling where the merchant already manages it), a transactional provider (Resend, SES, Postmark), or for the merchant themselves, no email at all — a dashboard list or Slack webhook is often enough. Notification recipients are queue-shaped data (see above), and the send must be idempotent because it's usually triggered from a webhook (Step 5).

## Step 5 — Verify every inbound Shopify signature

Two different HMAC schemes show up in Shopify apps and get confused for each other (both use the client secret from Step 2 as the key):

- **App Proxy requests** (storefront calls routed through `/apps/your-path`): Shopify signs by taking all query params except `signature`, sorting them alphabetically, joining as `key=value` with **no separator**, and HMAC-SHA256 signing. Compare against the `signature` query param.
- **Webhooks**: Shopify signs the **raw request body** (not query params) and sends the base64 signature in the `X-Shopify-Hmac-Sha256` header.

Compare signatures with a timing-safe comparison (`crypto.subtle.verify`, or a constant-time byte compare) — not `===` on strings.

The signature *is* your access control — not CORS. App Proxy calls reach your Worker server-to-server through the shop's own domain, so they're same-origin and need no CORS headers at all. Don't reflexively add `Access-Control-Allow-Origin: *` to an endpoint that returns customer data: it grants nothing here (a browser on another origin still can't forge the signature) but it reads as a red flag to anyone reviewing the code, and it *would* matter if the endpoint ever stopped requiring a signature. Add CORS only for a specific cross-origin caller you actually have, scoped to that origin.

App Proxy requests also carry **identity**, and this is where the most common security hole in Shopify apps lives: Shopify appends `logged_in_customer_id` to the signed query params (empty when no customer is logged in). That signed param is the *only* trustworthy source of customer identity. Never accept a customer ID from the request body, a cookie, or any unsigned param — an endpoint that does lets any visitor read or write any customer's data by changing an ID. If the endpoint requires a logged-in customer, reject requests where `logged_in_customer_id` is empty.

"Empty" doesn't have to mean "turned away," though. The usual pattern for storefront features (saved items, preferences): guests get a fully working **localStorage-only** experience with no server calls, and on first login the client pushes its accumulated local state through the same sync endpoint — Step 6's merge absorbs it into the customer's server state with no special-case code. What you must never do is try to give guests server-side storage keyed by something client-supplied; that's the same hole as trusting a body customer ID.

**Webhook handlers have two extra obligations** beyond the signature check. First, return 200 fast: Shopify times out slow handlers and retries, so verify the signature, persist or enqueue the minimal fact, and do slow work (sending email, fan-out) after responding — `ctx.waitUntil()` on Workers, or a proper queue for anything that must survive a crash. Second, be idempotent: retries mean duplicate deliveries are normal, not a bug. Dedupe on the `X-Shopify-Webhook-Id` header, or design the handler so processing the same event twice is harmless. A back-in-stock handler that emails everyone on every delivery will double-send the moment Shopify retries.

Never skip verification "for now" even in a custom app with no public listing — if the endpoint is reachable on the internet, it needs to check the signature. The only safe place to skip it is local dev, and only when the secret is deliberately left empty.

## Step 6 — Handle multi-device / concurrent writes with merge-on-write

Any time client-side state (localStorage, a mobile app cache) syncs to server-side storage, a naive "last write wins" overwrite loses data: device A adds something, device B — unaware of A's change — pushes its own stale state and silently erases A's addition.

The fix that generalizes well beyond any one use case: store **tombstones** alongside the live data. When something is removed, record `{ id, removedAt }` instead of just deleting it. On every write:
1. Read the current server state.
2. Union the incoming and server-side items, keeping the newer version of any conflict (by timestamp).
3. Union tombstones the same way.
4. Drop any item that has an active tombstone, regardless of which side re-added it.
5. Expire old tombstones (e.g. after 30 days) so storage doesn't grow forever.

One robustness detail: the timestamps usually come from client devices, and client clocks skew. A device with a clock set in the future can "win" every merge indefinitely. Cheap fix: on write, clamp any incoming timestamp to the server's current time. That keeps ordinary skew harmless without needing vector clocks or anything heavier.

And one honesty detail: read-merge-write is itself a race. Two devices syncing at the same moment can both read, both merge, and the second write silently drops the first's changes — merge-on-write narrows the window dramatically but doesn't close it. Close it with optimistic concurrency: `metafieldsSet` accepts a `compareDigest` (query the `compareDigest` field when you read the metafield); the write fails with a `STALE_OBJECT` userError if the value changed since your read, and you re-read, re-merge, retry. For a metafield that doesn't exist yet, pass `compareDigest: null` to make first-write safe too. A couple of retries is plenty for human-speed traffic. If writes are genuinely hot (many concurrent devices per key), a Durable Object serializing writes per customer is the Workers-native heavier option — but reach for `compareDigest` first; it's one field, not new infrastructure.

This same merge also gives you guest-to-customer migration for free: when a guest logs in for the first time, the client pushes its localStorage state through the ordinary sync endpoint, and the merge folds it into whatever the customer already had from other devices (see Step 5 for the guest pattern).

This is the single most valuable pattern in this skill — it turns "sync is flaky sometimes" into a correctness guarantee, and it's the same shape whether you're syncing a wishlist, a settings object, or a to-do list.

## Step 7 — Scope the dashboard to actual tenancy

A single-store custom app doesn't need the full embedded-admin machinery (App Bridge session tokens, iframe embedding, Polaris) unless the user specifically wants that native-Shopify-admin look and feel. A server-rendered page behind HTTP basic auth (credentials set via `wrangler secret put`) is a proportionate amount of engineering for "a page only the store owner needs to reach." Avoid the tempting shortcut of a shared-secret query param — query strings persist in access logs, browser history, and shared links. Reach for App Bridge + Polaris only when the app might become multi-tenant later, or when the user explicitly wants it to look native inside Shopify admin.

Watch the cost of dashboard aggregates. "Top 10 most-saved products" sounds like a read, but if the data lives in per-customer metafields it's a scan over every customer — O(customers) Admin API calls on each dashboard load, which throttling will punish. Maintain aggregates at **write time** instead: when a customer's state changes, bump per-product counters in a single KV JSON blob or a small D1 table, and the dashboard reads one key. If a scan is truly unavoidable (one-off backfills), use the Bulk Operations API rather than paginating the live API.

## Step 8 — Open-source packaging checklist (if the user plans to share the code)

Because a custom app has no shared install flow, "giving it away" means giving away the *code*, and each recipient stands up their own instance. Before publishing:

- **LICENSE** file with the license the user specified (confirm which — don't assume MIT).
- **README** covering: what it does, the architecture, and setup steps for someone self-hosting it — including the Dev Dashboard custom-app creation flow from Step 2, since that's the part most likely to trip someone up if they're following stale tutorials.
- State explicitly that this is a self-hosted, single-tenant tool — not a shared service — so nobody expects to "install" it the way they'd install an App Store app.
- **Secret-scan the repo before making it public.** Search for anything that looks like a real access token, client ID/secret, Storefront token, or a specific store's `.myshopify.com` domain hardcoded outside of example/config files. This is the one non-negotiable step — treat it as a hard gate, not a nice-to-have.
- `.dev.vars.example` / `wrangler.toml.example` showing every required secret/var name with no real values.
- **Document data deletion.** Custom apps skip the App Store's mandatory compliance webhooks, not the underlying obligation: if a customer asks for their data to be deleted, the store owner needs to be able to comply. Usually that's a one-line Admin API call (delete the customer's metafield) — put the exact command in the README rather than building webhook infrastructure for it.
