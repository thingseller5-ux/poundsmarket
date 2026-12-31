# PoundsMarket

PoundsMarket is a marketplace built with Next.js App Router, Supabase PostgreSQL or local SQLite, and optional Stripe sandbox checkout. Prices are in GBP and checkout uses UK delivery.

## Run locally

Use Node.js 22.13 or later.

```powershell
npm.cmd ci
npm.cmd run dev -- --port 3010
```

- [Storefront](http://127.0.0.1:3010/)
- [Automotive](http://127.0.0.1:3010/category/automotive)
- [Automotive product and variants](http://127.0.0.1:3010/product/voltstart-1200)
- [Admin console](http://127.0.0.1:3010/admin)

The first visit seeds `data/market.sqlite`. Visiting admin sign-in creates a local key if you haven't set one with `POUNDSMARKET_ADMIN_KEY`.

```powershell
Get-Content -LiteralPath '.\data\admin-key.txt'
```

To run an optimized build:

```powershell
npm.cmd run build
npm.cmd start -- --port 3010
```

## Catalog and orders

- Departments can have nested subcategories. Each store belongs to one category. Each product belongs to one store. Breadcrumbs reflect the product's current category ancestry and store.
- Products appear in the catalog once they have a visible variant. Variants have unique SKUs, prices, original prices, images, and stock. An original price above the current price puts the variant into the deals catalog.
- Admin changes to categories, stores, listings, inventory, and the homepage banner are reflected in the storefront. Products and variants can be hidden from sale while preserving order history.
- Checkout uses server-side prices and stock. Stripe checkout reserves available units before opening the hosted payment page. Confirmed payments become paid orders, and cancelled or expired Stripe sessions release their reservations once. Track an order using its reference and checkout email.
- Use keyboard-accessible search suggestions, department and store filters, price and rating filters, availability and sale filters, and grid or list view. Browsers keep saved products, recent views and a comparison list of up to four products.
- The contact page creates a local support reference and sends the request to the admin Support inbox. Staff can mark it open, in review or resolved.
- Admin Orders has fulfilment queues, tracking search, order activity and private notes. Save a tracked or explicitly untracked shipment before marking an order shipped. Shipping labels accept PDF, PNG and JPEG files up to 2 MB and are available to signed-in admins only. Customers see carrier and tracking details after dispatch.
- Admin Promotions supports fixed and percentage codes with optional minimum subtotal and inclusive UTC start and end dates. Buyers can apply one code in the basket or checkout. Shipping eligibility is based on the merchandise subtotal before the code.

## Local data and integration

Use `POUNDSMARKET_DATA_DIR` to point to a separate database directory. For Vercel admin sign-in, set `POUNDSMARKET_ADMIN_EMAIL` and the private `POUNDSMARKET_ADMIN_PASSWORD_HASH`. Generate the hash with `hashAdminPassword` from `lib/admin-credentials.js`. On other HTTPS hosts, use `POUNDSMARKET_SECURE_COOKIE=1`. The default local admin key is available on loopback when email sign-in is unconfigured.

Copy `.env.example` to `.env.local` to configure the integrations. The app uses Supabase transaction pooling on port 6543 at runtime, including when `DATABASE_URL` points to the shared pooler's session port. Keep the Session pooler connection string for running migrations. On the first migration, stop the running SQLite instance before executing:

```powershell
npm.cmd run db:migrate
```

The first migration creates a private `poundsmarket` schema and copies the current catalog, settings, order history and support requests from a SQLite snapshot. Subsequent runs apply pending schema updates to that project. The source snapshot is saved in the ignored `data` directory. Supabase connections verify TLS using the public Supabase CA in `supabase`. Use `DATABASE_CA_FILE` for another Postgres provider’s CA when needed.

Set `STRIPE_SECRET_KEY` to a Stripe sandbox key. For local webhook forwarding, run the Stripe CLI with:

```powershell
stripe listen --events checkout.session.completed,checkout.session.async_payment_succeeded,checkout.session.expired --forward-to http://127.0.0.1:3010/api/stripe/webhook
```

Set `STRIPE_WEBHOOK_SECRET` to the listener’s signing secret, then restart the app. When local webhook delivery is unavailable, set `POUNDSMARKET_LOCAL_STRIPE_SYNC=1` to reconcile pending sessions against Stripe’s test API in the running development instance. The Checkout return page and order lookup also verify payment status with Stripe. For a hosted staging environment, set `POUNDSMARKET_BASE_URL` to its HTTPS origin and register its webhook endpoint in the Stripe sandbox.

Run the payment and inventory regression test with `npm.cmd test`. The Stripe integration runs in test mode and uses the marketplace’s Stripe account.

Demo product photography and the homepage banner are in `public/market`. They were generated as an espresso-background electronics still life and an ivory-background nine-product contact sheet using built-in image generation. Replace them through the admin image fields or with workspace-owned assets.

<details>
<summary>Demo artwork prompts</summary>

**Homepage banner**

> Generate a premium photorealistic e-commerce homepage hero background, ultra-wide horizontal 3:1 composition. Matte espresso studio background (#191614) with subtle amber spotlights and elegant dark stone plinths. On the RIGHT half only, a still life of premium black wireless over-ear headphones (large hero product), a compact black mirrorless camera, and a small dark smartwatch with a warm amber watch face. Arrange artfully, dramatic lighting and fine textures. The entire LEFT 48 percent must remain plain near-black espresso with no objects or lettering, reserved for real HTML. Warm amber palette, cinematic shopping campaign, sophisticated, no logos, no people, no lettering, no borders. Main items completely visible with breathing room.

**Product contact sheet**

> Create ONE perfectly square premium e-commerce contact sheet with EXACT 3 by 3 equally sized square tiles, each with the same solid warm ivory #f3efea studio background, zero borders, zero dividers, no text, no branding. Each object is entirely inside its tile with generous 19% margin on all sides. Keep the following precisely ordered, row by row: top row black rotating wireless over ear headphones, cream modern lounge chair with wooden legs, white running sneaker with gray accents. Middle row black portable car jump starter with red and black clamps, black mirrorless camera with lens, dark green cast iron Dutch oven with lid. Bottom row tan canvas trail backpack, amber skincare bottle with subtle blank label, black wrist smartwatch with amber watch face. Isolated photorealistic premium product packshots, three-quarter angle, realistic shadows. Tiles are exactly equal and centered at the thirds.

</details>
