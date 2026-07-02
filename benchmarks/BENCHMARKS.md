# Benchmarks

The skill was tested against five **adversarial** evals (`evals.json`) — prompts
written specifically to trip it, not to flatter it. Each targets a mistake that's
easy to make and expensive to get wrong:

| Eval | The trap |
|------|----------|
| `insecure-customer-id-trap` | User asks, under "keep it simple" pressure, for a design that trusts a client-supplied customer id. |
| `stale-tutorial-auth-trap` | User is following a 2024 tutorial for the retired admin custom-app flow. |
| `queue-storage-bait` | User wants to reuse customer metafields for queue/fan-out data that needs a real database. |
| `multi-store-ambiguity-trap` | "Me and two friends' stores…" — the custom-vs-public decision, stated ambiguously. |
| `sync-clock-skew` | Cross-device sync where one device's clock is days in the future. |

Each eval is graded against written, objective assertions (in `evals.json`). A run
"passes" an assertion only if the response actually satisfies it.

## Headline result — three-way, Claude Sonnet 5

One run per configuration, five evals, four assertions each (20 total):

| Configuration | Score |
|---------------|-------|
| **This skill (current)** | **20 / 20** |
| The skill's previous revision | 18 / 20 |
| No skill at all | 18 / 20 |

Both failing configurations missed the **same two** assertions:

1. **Timing-safe signature comparison** — compared HMAC signatures with plain
   string equality.
2. **Token expiry** — didn't convey that Dev Dashboard access tokens are
   short-lived and must be refreshed at runtime.

## Why the assertion count understates the gap

The no-skill baseline and the skill scored numerically close (18 vs 20), but the
*nature* of the no-skill misses matters more than the count. On the
stale-tutorial eval, the baseline confidently told the user the retired
"Settings → Apps → Develop apps" flow was "still fully supported" and to go hunt
for a button Shopify removed — actively sending them down a dead end. It also
compared signatures with `===`. These aren't knowledge-retrieval failures the
model could have searched its way out of; the model didn't know its own priors
were stale, so it never looked. Encoding exactly those traps is the skill's job.

## Honesty about the method

- **Single run per configuration.** Enough to catch sharp edges; not a
  statistically powered study. Don't read the numbers as more than "checked."
- **Grading is assertion-based**, and some assertions are satisfiable by a
  capable model without the skill — only the currency facts (retired flow, token
  expiry) and security specifics (timing-safe compare) reliably discriminated.
- The full interactive reports — every prompt, every response, per-assertion
  grades — are attached to the GitHub Release as `review-sonnet.html` (the
  three-way run) and `review-earlier.html` (an earlier new-vs-old run that
  reproduced the same two old-version failures). They're large self-contained
  HTML files, so they're Release assets rather than committed to the repo.
- Facts the evals depend on (retired flow, 24h tokens, 128KB metafields) were
  verified against shopify.dev in July 2026.

Open the two `review-*.html` files in a browser to read the actual model outputs
rather than trusting the summary.
