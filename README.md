# shopify-custom-app-builder

A [Claude skill](https://docs.claude.com/en/docs/agents-and-tools/agent-skills) for building single-store Shopify custom apps — the kind you run for your own store instead of publishing to the App Store.

Give it to Claude and it knows how to: set up custom app credentials via the Dev Dashboard/CLI (client-credentials grant, short-lived tokens), pick a project layout (minimal vs CLI-managed with `shopify.app.toml`), choose storage without over-engineering (metafields vs KV vs D1, with a test for when you actually need a database), verify App Proxy and webhook signatures correctly (including the customer-identity mistake that lets one visitor read another's data), sync state across devices with merge-on-write + tombstones + optimistic concurrency, and package the result for open-source release without leaking secrets.

## What's in the box

```
SKILL.md                              # the skill
scripts/sign-app-proxy-request.mjs    # generate Shopify-identical signed URLs for local testing
references/theme-app-extension.md     # storefront UI via theme app extensions, when you need it
references/public-app.md              # what changes if you ever go multi-store
benchmarks/                           # the adversarial evals + result reports (see below)
```

## Scope & roadmap

This skill targets **single-store custom apps on Cloudflare Workers** — that's the sharp, tested focus, and it's what the concrete guidance and code samples assume. Two boundaries are deliberate, not oversights:

- **Runtime:** Workers is the default. The load-bearing patterns — credential model, storage decision, signature verification, merge-on-write sync, packaging — are runtime-neutral, but the code samples and local-dev workflow are Workers-flavored. First-class Node/Deno/container guidance is a planned improvement — **PRs welcome.**
- **App type:** this builds *custom* (single-store) apps. It knows where the public / App-Store boundary is and maps what changes across it ([`references/public-app.md`](./references/public-app.md), including that billing must go through Shopify's Billing API), but it deliberately doesn't try to be an App-Store-app-with-billing generator — for that it points you at Shopify's CLI starter template. A dedicated public-app skill is a reasonable future companion, not a section bolted onto this one.

## Install

**Claude Code:** copy this directory to `~/.claude/skills/shopify-custom-app-builder/`.

**Claude / Cowork:** zip the directory as `shopify-custom-app-builder.skill` (or grab the one from Releases) and add it under Settings → Capabilities.

## How it was built

Extracted from building a real wishlist app for a real store (Cloudflare Worker + customer metafields + theme block), then reviewed against current Shopify docs and tested with five adversarial evals designed to trip it up — an insecure-by-request design, a stale-tutorial auth trap, a queue-shaped storage bait, a multi-store ambiguity, and a clock-skew sync bug (see [`benchmarks/`](./benchmarks)). In the headline three-way run on Claude Sonnet 5, the hardened skill scored 20/20, its own previous revision 18/20, and no skill at all 18/20 — the same two assertions failing without the current skill both times (timing-safe signature comparison, token expiry). The assertion-count gap understates it: the no-skill baseline confidently told a user the retired admin custom-app flow was "still fully supported" and to go looking for a button that no longer exists, and compared HMAC signatures with plain string equality. Those are precisely the failure modes this skill encodes against. This is single-run evals graded against written assertions, not a rigorous study — read it as "the sharp edges were checked," nothing more.

Facts like API limits and token lifetimes were verified against shopify.dev in July 2026. The skill itself tells Claude to re-verify load-bearing numbers before relying on them, because Shopify's numbers change and patterns don't.

**"Isn't this covered by Shopify's Dev MCP?"** No — they're complements. The Dev MCP returns accurate current docs *when Claude knows what to ask*; this skill supplies the judgment layer the docs don't: which questions matter, which defaults to reach for, which traps to refuse (in benchmarking, the failures without the skill weren't retrieval failures — the model didn't know its priors were stale, so it never looked). With the Dev MCP connected, the skill uses it to verify its own dated facts. Best setup is both.

## License

MIT. No strings, no support SLA — see CONTRIBUTING.md.
