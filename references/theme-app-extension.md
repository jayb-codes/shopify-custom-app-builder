# Theme App Extension — build reference

Read this when the storefront-UI fork in Step 3 lands on "theme app extension" — i.e. people other than the app's author will install this, and copy-into-theme blocks would rot in their themes. The server-side patterns in SKILL.md (App Proxy verification, storage, sync) apply unchanged; this file covers only the extension itself.

## What it is

A theme app extension is a bundle of blocks, assets, and snippets that lives in *your app*, not in any theme. Merchants add its blocks through the theme editor; the files never enter their theme, so theme updates can't break them and your `shopify app deploy` updates every store using them.

## Structure

Generate with `shopify app generate extension --template theme_app_extension`:

```
extensions/
└── my-extension/
    ├── shopify.extension.toml   # type = "theme"
    ├── blocks/                  # app blocks + app embed blocks (.liquid)
    ├── snippets/                # shared liquid, referenced from blocks via {% render %}
    ├── assets/                  # JS/CSS/images, served from Shopify's CDN
    └── locales/                 # merchant/customer-facing translations (JSON)
```

## The two block types — pick deliberately

- **App block** (`"target": "section"` in the block's `{% schema %}`): rendered where the merchant places it inside a section via the theme editor. Right for inline UI — a wishlist button on product pages, a widget in a product section.
- **App embed block** (`"target": "body"` or `"head"`): floating/overlay or invisible; toggled on in the theme editor rather than placed. Right for things that don't have a natural "spot" — a floating drawer, script initialization, analytics.

A typical storefront feature needs one of each: an app block for the visible control, an app embed block that loads the shared JS (your custom element + localStorage store + sync module) once per page.

## Rules that shape the code

- Blocks are Liquid + `{% schema %}` with settings, same mental model as OS 2.0 sections. Merchants get your settings UI for free in the theme editor.
- Load assets via the schema's `javascript`/`stylesheet` attributes or the `asset_url` Liquid filter — never inline megabytes of JS in the block.
- Enforced limits at deploy-time validation: 10 MB total, 30 blocks per extension, 100 KB of Liquid across all files, 15 KB per locale file. Suggested: ≤100 KB compressed CSS, ≤10 KB compressed JS referenced from the schema — treat the JS one seriously; it's per-storefront-pageview weight.
- Blocks cannot render on checkout pages (including contact/shipping/payment/order status). Checkout needs checkout UI extensions — a different system, out of scope here.
- Dynamic data still flows through your App Proxy endpoint with full HMAC + `logged_in_customer_id` verification (SKILL.md Step 5). The extension being "official" changes nothing about trusting requests.

## Workflow

`shopify app dev` previews the extension against a dev store with hot reload; `shopify app deploy` publishes a new extension version (it ships with the same deploy that applies `shopify.app.toml` config). Then the merchant — or you, on your own store — adds the block in the theme editor. For an open-sourced custom app, that's the whole install story for storefront UI: no theme file copying instructions in the README at all.

## When NOT to use one

Solo self-hosted app, author owns the theme, nobody else installs it: the copy-in theme block is one file with no deploy pipeline and no CLI dependency for contributors. Don't add the extension until the "strangers install this" moment actually arrives — it's a clean retrofit later because the client JS is the same either way.
