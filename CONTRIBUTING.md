# Contributing

Issues and PRs welcome. No support SLA — this is maintained as time allows.

Useful contributions, in rough order of value:

- **Corrections with receipts.** If Shopify changed a limit, a flow, or an API behavior the skill states as fact, a PR with a link to the current shopify.dev page is the most valuable thing you can send.
- **New failure patterns.** If Claude using this skill produced a plan with a real flaw, open an issue with the prompt and the flawed output — that's how the adversarial eval set grows.
- **Reference files.** Additional `references/*.md` for adjacent domains (checkout UI extensions, Shopify Functions) are welcome if they follow the existing shape: decision guidance first, build mechanics second, honest about scope.
- **Runtime portability.** The skill targets Cloudflare Workers today; the patterns are runtime-neutral but the code samples and local-dev workflow aren't. Guidance (or a `references/runtimes.md`) mapping the Workers-specific parts — secrets, server shape, storage bindings, local dev — onto Node/Deno/container hosts is a wanted contribution. Keep Workers as the default; add the others as an explicit fork, don't rewrite around them.

Keep SKILL.md lean. If an addition doesn't change what Claude *does*, it probably belongs in a reference file or nowhere.
