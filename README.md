# PoundsMarket

PoundsMarket is a local marketplace built with Next.js App Router and SQLite. Prices are in GBP and the seeded checkout uses UK delivery.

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
- Checkout creates a test order with current server-side prices and atomically deducts stock. Cancelling a placed or processing order restores stock. Track an order using its reference and checkout email.
- Use keyboard-accessible search suggestions, department and store filters, price and rating filters, availability and sale filters, and grid or list view. Browsers keep saved products, recent views and a comparison list of up to four products.
- The contact page creates a local support reference and sends the request to the admin Support inbox. Staff can mark it open, in review or resolved.

## Local data and integration

Use `POUNDSMARKET_DATA_DIR` to point to a separate database directory. On an HTTPS deployment, use `POUNDSMARKET_SECURE_COOKIE=1`. The local server binds to loopback.

The SQLite schema and transactions are in `lib/db.js`. Supabase PostgreSQL is a suitable hosted migration target for the relational catalog and inventory constraints. The checkout endpoint is in `app/api/[action]/route.js`. Stripe payments, production authentication, and AWS deployment are separate integrations.

Demo product photography and the homepage banner are in `public/market`. They were generated as an espresso-background electronics still life and an ivory-background nine-product contact sheet using built-in image generation. Replace them through the admin image fields or with workspace-owned assets.

<details>
<summary>Demo artwork prompts</summary>

**Homepage banner**

> Generate a premium photorealistic e-commerce homepage hero background, ultra-wide horizontal 3:1 composition. Matte espresso studio background (#191614) with subtle amber spotlights and elegant dark stone plinths. On the RIGHT half only, a still life of premium black wireless over-ear headphones (large hero product), a compact black mirrorless camera, and a small dark smartwatch with a warm amber watch face. Arrange artfully, dramatic lighting and fine textures. The entire LEFT 48 percent must remain plain near-black espresso with no objects or lettering, reserved for real HTML. Warm amber palette, cinematic shopping campaign, sophisticated, no logos, no people, no lettering, no borders. Main items completely visible with breathing room.

**Product contact sheet**

> Create ONE perfectly square premium e-commerce contact sheet with EXACT 3 by 3 equally sized square tiles, each with the same solid warm ivory #f3efea studio background, zero borders, zero dividers, no text, no branding. Each object is entirely inside its tile with generous 19% margin on all sides. Keep the following precisely ordered, row by row: top row black rotating wireless over ear headphones, cream modern lounge chair with wooden legs, white running sneaker with gray accents. Middle row black portable car jump starter with red and black clamps, black mirrorless camera with lens, dark green cast iron Dutch oven with lid. Bottom row tan canvas trail backpack, amber skincare bottle with subtle blank label, black wrist smartwatch with amber watch face. Isolated photorealistic premium product packshots, three-quarter angle, realistic shadows. Tiles are exactly equal and centered at the thirds.

</details>
