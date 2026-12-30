# Footzi — Premium Footwear Ecommerce Platform

<div align="center">

![TypeScript](https://img.shields.io/badge/TypeScript-007ACC?style=for-the-badge&logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React_18-20232A?style=for-the-badge&logo=react&logoColor=61DAFB)
![Vite](https://img.shields.io/badge/Vite-646CFF?style=for-the-badge&logo=vite&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-38B2AC?style=for-the-badge&logo=tailwind-css&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-43853D?style=for-the-badge&logo=node.js&logoColor=white)
![Express.js](https://img.shields.io/badge/Express.js-000000?style=for-the-badge&logo=express&logoColor=white)
![MongoDB](https://img.shields.io/badge/MongoDB-4EA94B?style=for-the-badge&logo=mongodb&logoColor=white)
![Razorpay](https://img.shields.io/badge/Razorpay-02042B?style=for-the-badge&logo=razorpay&logoColor=3395FF)
![Vitest](https://img.shields.io/badge/Vitest-525_Tests_Passed-6E9F18?style=for-the-badge&logo=vitest&logoColor=white)
[![CI](https://github.com/zero1cee/footzi/actions/workflows/ci.yml/badge.svg)](https://github.com/zero1cee/footzi/actions/workflows/ci.yml)

<p align="center">
  <strong>Architectural footwear inspired by the generational leathercraft of Agra, engineered for modern Indian luxury.</strong>
</p>

[Key Features](#1-core-platform-features) •
[System Architecture](#2-system-architecture) •
[Engineering Deep Dive](#3-engineering-interview-deep-dive) •
[Quick Demo Accounts](#4-demo-credentials--1-click-access) •
[API Reference](#5-api-reference-summary) •
[Local Setup & Tests](#6-local-setup--verification)

</div>

---

## Executive Overview

**Footzi** is a production-grade, full-stack footwear ecommerce platform featuring a dropshipping fulfillment architecture. Customers browse artisanal footwear, manage carts, and purchase via Razorpay, while the operations control desk manages catalog publishing, size-level inventory, customer orders, size exchanges/returns, and supplier fulfillment simulation from artisan workshops in Agra, Uttar Pradesh.

Built as a portfolio demonstration for **Software Development Engineer (SDE)** interviews, Footzi showcases clean separation of concerns, atomic concurrency control, server-authoritative calculations, and zero tolerance for client-side price tampering.

## What I built

I built Footzi as a full-stack footwear store using **React, TypeScript, Node.js, Express, and MongoDB**. The customer app supports browsing products, managing a guest or signed-in cart, checkout, order tracking, and returns; the admin area supports catalog, inventory, coupon, and order management.

On the backend, I implemented REST APIs for the main store flows, server-side price and coupon calculations, and atomic stock reservations to reduce overselling during concurrent orders. Razorpay checkout, HMAC signature/webhook verification, and refunds are integrated and verified (with an automatic demo fallback when placeholder keys are used locally).

---

## 1. Core Platform Features

**Shopping**
- **Artisanal Footwear Catalog & Curated Filters**: Handcrafted silhouettes across 5 categories (*Sports*, *Sneakers*, *Oxfords*, *Boots* and *Slip-ons*) with reviews, a recently viewed row, keyboard-accessible search suggestions, and a synced Flipkart-style **Filters & Sort** strip + `CuratedFilterSheet` across the homepage and `/shop` (price presets & custom min/max `₹`, UK sizes, dynamic top-5 **Popular Brands**, discount %, customer rating, in-stock toggle, and `sort=discount`), forwarding active filters straight into `/shop`.
- **Per-Colour Galleries & Shareable Shades**: Optional dedicated photo galleries per colour (up to 8 photos each) with `?color=` URL sync, idle-time cover preloading, desktop angle thumbnails, dark checkmarks on light swatches, matching cart/order/SEO `og:image` thumbnails, and one-click copy-to-shade + optional price override in Admin.
- **Responsive Mobile/Tablet Experience**: Curated-first `2×4` grid on mobile/tablet (`< 1024px`) customizable directly from **Admin → Shop Settings → Homepage Shoes** (with localStorage caching, archived-shoe pruning, `2×4` preview, and desktop Hero `#1` sync), `2×3` paginated grids across all `/shop` collections, accidental pinch/input-zoom lock while scrolling, sticky frosted floating navbar capsule, anchored mobile menu drawer, and compact above-the-fold Product Detail layout.
- **Interactive Product Inspection & Brand Identity**: Custom Kinetic Wing `F` monogram (`BrandMark` & multi-size favicons), fully clickable Hero Spotlight cards, a vertical snap-scroll gallery in Quick View, and a horizontal roll-over snap-scroll gallery with cursor hover zoom and a fullscreen `Inspect` lightbox on product pages.
- **Wishlist that follows the account**: hearts are kept in the browser for guests and saved to the account when signed in. On sign-in the two lists are merged (a union, so nothing is lost), the heart reverts if the server refuses a change, and the list is cleared on sign-out.
- **Indian Sizing Matrix**: `UK 6` to `UK 11` variants, each with its own SKU and live stock enforcement.
- **Guest and signed-in bags**: a guest bag lives in the browser (Zustand). On sign-in it is merged into the saved bag in MongoDB (the larger quantity wins, so repeating it is safe), and it is cleared on sign-out so the next person on a shared device never sees it.
- **Server-Authoritative Pricing**: subtotals, coupons and free delivery ($\ge ₹1,999$) are recalculated on the backend; prices sent by the browser are ignored. Coupons live in the database and are managed from the admin panel: percent or flat, minimum order, maximum discount, first-order-only, total and per-customer limits, and an expiry date. A cancelled or expired order gives its coupon use back.

**Guest checkout**
- A customer can buy with just an email. Placing a guest order returns a secret that proves the order is theirs for paying, viewing and cancelling it. The same secret is in the confirmation email's link, after a `#` so it is never sent to the server or written to its logs, and it is remembered on the device that placed the order.
- A guest can find an order again with its number and email (a link is emailed; the reply never says whether an order exists), and can add it to an account later (possession of the link is the proof). Returns and exchanges need an account.
- Safeguards: one email can hold at most three unpaid guest orders, guest ordering is rate limited, and first-order and per-customer coupon limits follow the email address, so a guest order counts toward a later account.

**Payments and orders**
- **Razorpay & Cash on Delivery (COD)**: gateway orders in paise, HMAC-SHA256 signature verification, an authenticated webhook for customers who close the tab before returning, and idempotent confirmation (a payment can only confirm an order once). With placeholder keys the app runs in **demo mode** with a sandbox payment sheet and simulated refunds; with real keys only a genuine signature is accepted. Supports **Cash on Delivery (COD)** controlled in real time from Admin Settings, reflecting live availability across checkout and product pages.
- **Stock safety**: stock is reserved atomically when an order is created, deducted on payment, and released when payment fails, the order is cancelled, or it goes unpaid for 30 minutes.
- **Cancellation and refunds**: customers can cancel before dispatch for a full refund (serialized against concurrent workshop dispatch). Completing a return refunds through Razorpay or records an idempotent COD payout (`refunded` ceiling enforced atomically). A genuine payment that arrives after an order expired is refunded automatically without inflating sales reports, and webhook retries never overwrite refund records. Every refund is idempotent, so retries can never pay twice.
- **Order pages, GST tax invoices and email**: an order detail page with tracking, COD cancellation support, and history; a printable **GST Tax Invoice** (`OrderReceiptPage`) with dynamic Indian fiscal year numbering, all 28 states + 8 Union Territories, proportional order-level discount allocation, shipping GST, dynamic `CGST`/`SGST`/`IGST` headers, dynamic payment mode (*Cash on Delivery* vs *Online*), and real AWB display only; and Bento Atelier–themed email for welcome, order confirmation, shipping, delivery, cancellation, refunds, return updates, and `#token=` password reset (Brevo verified on `customer@support.footzi.in` / Resend fallback).
- **Agra dropshipping simulation**: a paid order queues a supplier order for `SUP-AGR-01` with a Delhivery Express tracking number (`DLV-AGR-XXXXXXXXIN`). The workshop pipeline moves one step at a time (*Accepted → Processing → Shipped → Delivered*); a workshop cancellation refunds the customer.
- **7-Day Size Exchange & Returns**: delivered orders only, priced from the order itself, with stock held for the replacement pair and reverse-pickup tracking.

**Accounts**
- **Back-in-stock alerts**: a sold-out size offers "tell me when it's back". One email is sent, once, when the size returns (a background sweep every five minutes, plus right away when an admin adds stock). Requests are capped per address and deleted automatically after sending or after six months.
- Registration, sign-in, **Google Sign-Up / Sign-In**, forgot and reset password (single-use emailed link), change password (signs out other devices), profile and address management, and scoped role-based access control (`customer`, owner `admin`, scoped staff roles `inventory_operator`, `procurement_manager`, `fulfillment_operator`, `reports_viewer`, and read-only `demo_admin` with customer/supplier contact details masked).

**Operations deck (`/admin`)**
- **Owner Overview & Operational Queues**: Date-preset and custom-range KPIs (Gross Sales, Net Sales after refunds, Paid Orders, Conversion %, AOV, comparison deltas), documentable metric definitions, operational queues (awaiting fulfillment, refund due, pending returns, low/out-of-stock SKUs, open factory POs, transfers in transit), location stock summary, top-selling variants, recent activity feed, and explicit API failure banners that never mask errors with zeros.
- **Location-Aware Inventory, Fulfillment Routing & Immutable Ledger**: Variant-level balances per location (`LOC-AGR-WH` warehouse default + optional `warehouse`/`outlet` locations flagged `fulfillsOnlineOrders` / `isDemo`), intelligent online order allocation across active fulfilling hubs (preferring single-hub city/state matches and falling back to split fulfillment across locations with per-item allocation tracking, release, payment deduction, and cancellation/return restock at the originating hub), atomic concurrency-safe adjustments requiring a reason and idempotency key, safe CLI backfill (`backfill:locations`), and full `InventoryMovement` audit history.
- **Bulk Factory Purchase Orders & Stock Transfers**: Supplier directory (`SUP-AGR-01` etc.), multi-SKU bulk PO drafts with supplier/line cost snapshots, internal-only submission (`draft → submitted → partially_received → received` / `cancelled`), partial & damaged goods receipt with over-receipt prevention, printable non-invoice PO sheet, and multi-location transfers (`draft → approved → dispatched → partially_received → received`) with in-transit isolation and discrepancy reconciliation.
- **Settings & Storefront Appearance**: Free-shipping threshold, shipping fee, unpaid order hold window, return window, announcement bar, live **Cash on Delivery (COD)** toggle, statutory GST billing entity fields, email domain diagnostics (`email-status` / `email-test`), and **Storefront Appearance** switcher (*Bento Atelier*, *Dark Hero Drop*, *Classic*).
- **Catalog, Reports, Customers, Team RBAC & Support**: Style editor with colour-by-size matrix, server-side sales reports, customer directory & profile drilldown (orders + returns), guarded CSV exports, owner-managed **Team & Roles** access control (`inventory_operator`, `procurement_manager`, `fulfillment_operator`, `reports_viewer`) enforced both per-route via `requirePermission` and in the sidebar/tabs, order search/detail/cancel/refund retry, dropship workshop pipeline, size-exchange/returns console, coupons, and audit logs.

**Quality, Performance & Technical SEO**
- **Quality, Performance & Technical SEO**: Fast first load (lazy-loaded screens, HTTP response compression, `ETag` + `Cache-Control` HTTP caching, CDN WebP/AVIF resizing, CSP-safe font loading, single-pass CSV exports, bounded embedded arrays, 7 additional MongoDB indexes, `mockProducts` tree-shaken out of prod bundles, and idle-deferred analytics), rich search & social metadata (`<head>` injection + server-rendered initial semantic HTML inside `#root`, `Organization` with official `@footzi.in` Instagram in `sameAs` + `WebSite` + enriched `Product` merchant JSON-LD (`OfferShippingDetails`, `MerchantReturnPolicy`, `priceValidUntil`) + `BreadcrumbList` + `CollectionPage`, category canonicals, `/sitemap.xml`, `/google-merchant-feed.xml`, `/robots.txt`, and multi-size favicons + `site.webmanifest`), stacked dialog keyboard accessibility (`useDialogA11y`), hardened Nginx/Docker configs, and CI build/test verification on every change.

---

## 2. System Architecture

### 2.1 High-Level Architecture

```mermaid
flowchart TD
    subgraph Client ["Frontend (React 18 + Vite + TypeScript)"]
        UI["Tailwind CSS UI / Editorial Presentation"]
        Router["React Router v7 (Protected & Admin Route Guards)"]
        State["Zustand Stores (Cart, Wishlist, Auth)"]
        Query["TanStack Query (Product Caching & Deduplication)"]
    end

    subgraph Server ["Backend (Node.js + Express REST API)"]
        Middleware["Security Middleware (Helmet, CORS, Rate Limit, Auth JWT)"]
        Controllers["Express Controllers (Auth, Product, Cart, Order, Payment, Coupon, Return, Admin)"]
        Services["Business Services (Order, Payment, Refund, Coupon, Return, Supplier, Email, SEO, Cloudinary)"]
        Validators["Zod Schema Validation Layer"]
    end

    subgraph DataStore ["Database & External Services"]
        Mongo[("MongoDB Database\n(Users, Products, Inventories, Locations, LocationInventories,\nInventoryMovements, Orders, Payments, PurchaseOrders, StockTransfers, AuditLogs)")]
        Razorpay["Razorpay Payment Gateway\n(Orders, Webhooks, Refunds)"]
        AgraSupplier["Agra Artisan Supplier Guild\n(Dropshipping Simulation & Delhivery Express)"]
    end

    UI --> Router
    Router --> State
    State --> Query
    Query -->|HTTPS / REST API| Middleware
    Middleware --> Validators
    Validators --> Controllers
    Controllers --> Services
    Services --> Mongo
    Services -->|HMAC-SHA256| Razorpay
    Services --> AgraSupplier
```

---

### 2.2 Order & Inventory State Machine

```mermaid
stateDiagram-v2
    [*] --> PendingPayment: POST /api/orders (server prices the bag, applies the coupon, reserves stock atomically)

    PendingPayment --> Confirmed: Payment verified (browser call or webhook), stock deducted, supplier order queued
    PendingPayment --> Cancelled: Signature mismatch, customer cancels, or 30 minutes unpaid (stock released once)

    Confirmed --> Processing: Workshop starts lasting
    Confirmed --> Cancelled: Customer or workshop cancels (full refund, stock restocked)
    Processing --> Shipped: Delhivery Express dispatch
    Processing --> Cancelled: Customer or workshop cancels (full refund, stock restocked)
    Shipped --> Delivered
    Delivered --> ReturnWindow: 7 days to request a return or size exchange
    ReturnWindow --> Refunded: Return completed (Razorpay refund, pair restocked)
    ReturnWindow --> Exchanged: Replacement dispatched (original pair restocked)

    Cancelled --> [*]
    Refunded --> [*]
    Exchanged --> [*]
```

Payment verification computes `HMAC_SHA256(order_id + '|' + payment_id, secret)` and compares it in constant time. Every state change above is a single conditional database update, so two racing requests (a customer, the webhook, the expiry job) cannot both win.

---

### 2.3 Authentication & Cart Synchronization Flow

```mermaid
sequenceDiagram
    autonumber
    actor Patron as Customer / Reviewer
    participant Client as React Client (Zustand)
    participant API as Express API (/api)
    participant DB as MongoDB

    Patron->>Client: Browses as Guest & Adds shoe to Bag
    Client->>Client: Stores items in local Zustand state
    Patron->>Client: Clicks "1-Click Patron Sign-In"
    Client->>API: POST /api/auth/login (patron@footzi.in)
    API->>DB: Query User & Verify bcrypt password hash
    DB-->>API: User record verified
    API-->>Client: Sets HttpOnly SameSite=Lax session cookie (footzi_session) + Patron profile
    Client->>API: POST /api/cart/merge (guest bag, larger quantity wins)
    API->>DB: Merge into the saved Cart and return the server's prices
    Note over Client: Signing out revokes the JWT jti server-side, clears cookie & local bag
    Client->>API: POST /api/orders (HttpOnly session cookie + CSRF Origin check)
    API->>DB: Atomically reserve size-level inventory
    API-->>Client: 201 Created (Order FTZ-AGR-XXXXXX)
```

---

## 3. Engineering Interview Deep Dive

### Q1: How does Footzi prevent inventory overselling and race conditions?
> **Answer**: Concurrency bugs occur when two patrons attempt to purchase the last pair of shoe size `UK 9` simultaneously. 
> Footzi prevents this at the database engine level using **atomic document queries** rather than read-then-write loops:
> ```ts
> // Inventory.reserveStock(qty): the check and the decrement are one operation
> const result = await Inventory.updateOne(
>   { _id: this._id, availableStock: { $gte: qty } },
>   { $inc: { availableStock: -qty, reservedStock: qty } }
> );
> return result.modifiedCount === 1; // false = someone else took the last pair
> ```
> If two requests arrive at the same millisecond, MongoDB's document-level locking ensures that only the transaction satisfying `{ availableStock: { $gte: quantity } }` succeeds; the second matches nothing (`modifiedCount === 0`) and is told the pair is unavailable. The same pattern guards releasing stock, confirming a sale, claiming a payment, and moving a return or workshop order to its next status, so each of those happens exactly once however many requests race.

### Q2: How does Footzi handle browser auth sessions, CSRF, and logout revocation?
> **Answer**: Browser sessions authenticate via **`HttpOnly; SameSite=Lax; Path=/` cookies (`footzi_session`, `Secure` in production)** rather than storing raw JWTs in `localStorage`:
> 1. **XSS Protection**: JavaScript can never read the raw session JWT from `localStorage` or memory (only a non-secret client sentinel indicates signed-in UI state).
> 2. **Server-Side Logout Revocation**: Every issued JWT carries a unique `jti` (`crypto.randomUUID()`). Calling `POST /api/auth/logout` clears the cookie and records the `jti` in a TTL-indexed MongoDB `RevokedToken` collection that auto-purges once the token expires. Password changes and resets also invalidate older tokens via `passwordChangedAt`.
> 3. **CSRF Defense-in-Depth**: `SameSite=Lax` prevents cross-site form/fetch credential leaks, and cookie-authenticated mutations (`POST`/`PUT`/`PATCH`/`DELETE`) additionally enforce an allowed-`Origin` check (`403` on mismatches). Non-browser API clients and tests continue to work via `Authorization: Bearer` fallback.

### Q3: How is payment tampering prevented?
> **Answer**: The frontend is treated as completely untrusted:
> - Prices and discounts submitted in client payloads are ignored; the server looks up the product, applies verified coupons, and calculates totals in INR.
> - Razorpay orders are initialized in integer **paise** (`₹1,999` $\to$ `199900` paise).
> - Upon payment completion, the backend cryptographically reconstructs the signature:
>   $$\text{Signature} = \text{HMAC-SHA256}(\text{razorpay\_order\_id} \mathbin{\Vert} \text{razorpay\_payment\_id}, \text{secret})$$
>   The comparison uses `crypto.timingSafeEqual` to safeguard against timing side-channel attacks.
> - The mock signature used by the demo checkout is honoured **only** while the server runs on placeholder Razorpay keys. With real keys nothing but a genuine HMAC is accepted.
> - Webhooks are verified against the raw request bytes and are trusted to confirm an order only when a real webhook secret is configured, and only if the captured amount equals the order total.

### Q4: How is the Agra dropshipping supplier fulfillment simulated?
> **Answer**: In real-world ecommerce, footwear brands rarely warehouse every single variant directly; fulfillment is delegated to regional manufacturing workshops. In Footzi:
> - Verification of payment triggers an automated `SupplierOrder` document mapped to Agra craftsman guild `SUP-AGR-01`.
> - Wholesale cost is calculated dynamically ($55\%$ of retail price).
> - An algorithmic Delhivery Express tracking number is generated (`DLV-AGR-XXXXXXXXIN` via `crypto.randomInt`).
> - Administrators can transition the order through an industrial pipeline: *Accepted $\to$ Lasting $\to$ Shipped $\to$ Delivered*; steps cannot be skipped or reversed, and cancelling before dispatch refunds the customer and restocks the pairs.

---

## 4. Demo Credentials & 1-Click Access

For evaluation, three pre-configured accounts are seeded into MongoDB. The patron and the read-only demo admin can be accessed using the **1-Click Demo Login** buttons on `/login` or `/checkout`:

| Role | Account Email | Password | Access Capabilities |
| :--- | :--- | :--- | :--- |
| **Patron (Customer)** | `patron@footzi.in` | `Footzi@2026` | Full customer shopping, cart sync, Razorpay test checkout, order tracking, 7-day size exchange portal |
| **Demo Admin (read-only)** | `demo-admin@footzi.in` | `Footzi@2026` | Browse the whole operations deck. Every change is refused and customer contact details are masked |
| **Admin (Operations)** | `admin@footzi.in` | `Footzi@2026` locally; the `SEED_ADMIN_PASSWORD` you set on a deployment | Full control: fulfillment pipeline, returns, catalog creator, inventory adjustment |

The two shared demo accounts (`patron@footzi.in`, `demo-admin@footzi.in`) are public, so they are locked down: their password, profile and saved addresses cannot be changed, and every order or return they view has names, emails, phone numbers and street addresses masked. A visitor who places a test order as the demo patron therefore never leaves their details for the next visitor to read. For a real test purchase, check out as a guest or use your own account.

---

## 5. API Reference Summary

### Platform
| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/settings` | Public | The shop's rules the storefront needs: shipping threshold and fee, return window, unpaid-order hold, announcement bar. Cached for a minute |
| `GET` | `/api/health` | Public | Minimal liveness check returning only `{ status, timestamp }` (Render's health check uses this) |
| `GET` | `/api/admin/health` | Admin (`settings:read`) | Detailed internal diagnostics: uptime, worker telemetry/errors, and email provider readiness |
| `GET` | `/api/ready` | Public | Readiness: answers 503 when the database is unreachable. Point your uptime monitor here |
| `POST` | `/api/client-errors` | Public | Browsers report crashes here; written to the server log. Rate limited, 204 always |
| `POST` | `/api/payments/webhook` | Razorpay | Signed webhook (raw-body HMAC) that confirms payments when the customer never returns |
| `GET` | `/robots.txt`, `/sitemap.xml`, `/google-merchant-feed.xml` | Public | Sitemap & Google Merchant Center RSS product feed built from live active catalog |

### Catalog & Reviews
| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/products` | Public | Paginated footwear list with filters (`category`, `brand`, `size`, `color`, `minPrice`, `maxPrice`, `minDiscount`, `minRating`, `inStockOnly`, and `sort` including `discount`) |
| `GET` | `/api/products/suggest?q=` | Public | Up to six type-ahead suggestions (name, slug, image, price, category) for the search box; active styles only, two letters minimum |
| `GET` | `/api/products/:slug` | Public | Retrieve single silhouette by slug with size variants |
| `POST` | `/api/products/:id/reviews` | Authenticated | One review per customer; marked verified only if the customer has a paid order for the shoe |

### Authentication & Cart
| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/auth/register` | Public | Register new customer account |
| `POST` | `/api/auth/login` | Public | Authenticate patron/admin and obtain JWT |
| `POST` | `/api/auth/google` | Public | Verify Google Sign-In ID token and sign in or create patron account |
| `GET` | `/api/auth/me` | Authenticated | Retrieve sanitized profile of logged-in user |
| `PATCH` | `/api/auth/profile` | Authenticated | Edit name and mobile number |
| `POST` | `/api/auth/addresses` | Authenticated | Save a delivery address (the first one becomes the default) |
| `PUT` / `DELETE` | `/api/auth/addresses/:id` | Authenticated | Edit, make default, or remove one of your own addresses |
| `POST` | `/api/auth/change-password` | Authenticated | Needs the current password; signs out every other device and returns a fresh token |
| `POST` | `/api/auth/forgot-password` | Public | Emails a single-use link valid for 60 minutes. Always answers the same, so it never reveals which emails have accounts |
| `POST` | `/api/auth/reset-password` | Public | Sets a new password from the emailed token, signs the user in, and voids older sessions |
| `POST` | `/api/auth/logout` | Public | Revokes the token's `jti` in `RevokedToken` and clears the `footzi_session` `HttpOnly` cookie |
| `GET` | `/api/cart` | Authenticated | Fetch server-persisted shopping bag |
| `POST` | `/api/cart/items` | Authenticated | Add variant to bag with stock check |
| `PATCH` | `/api/cart/items/:id`| Authenticated | Update item quantity in bag |
| `DELETE`| `/api/cart/items/:id`| Authenticated | Remove item from bag (`:id` is the line id or the variant SKU) |
| `DELETE` | `/api/cart` | Authenticated | Empty the saved bag |
| `POST` | `/api/cart/merge` | Authenticated | Fold a guest bag into the saved bag; the larger quantity wins, so it is safe to repeat |

### Wishlist
| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/wishlist` | Authenticated | The customer's saved style ids |
| `PUT` / `DELETE` | `/api/wishlist/:productId` | Authenticated | Add (idempotent, active styles only, 100 at most) or remove a style |
| `POST` | `/api/wishlist/merge` | Authenticated | Union a guest list into the account; invalid or archived ids are dropped, so it is safe to repeat |

### Coupons
| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/coupons/validate` | Public | Check a code against the bag. Guests get the general rules; signed-in customers also get their first-order and per-customer limits. Limited to 40 attempts per 15 minutes |

### Guest orders and alerts
| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/orders/guest` | Public | Place an order without an account; returns the order and its `accessToken`. 15 per hour per connection |
| `POST` | `/api/orders/lookup` | Public | Email a link back to an order for a matching number and email. Always answers the same. 10 per 15 minutes |
| `POST` | `/api/orders/:id/claim` | Authenticated | Add a guest order to the signed-in account, using the order secret |
| `POST` | `/api/stock-alerts` | Public | Ask to be emailed once when a sold-out size returns (refused for sizes in stock; 10 waiting per address; 20 per hour per connection) |
| `POST` | `/api/newsletter/subscribe` | Public | Subscribe to The Footzi Journal newsletter and email the privilege code (idempotent; 15 per 15 minutes per connection) |
| `POST` | `/api/contact` | Public | Persist a concierge inquiry in MongoDB, return an `INQ-` reference, and email confirmation + concierge alert (10 per hour per connection) |

Guest requests about an order (`GET /api/orders/:id`, `POST /api/orders/:id/cancel`, `/api/payments/create-order`, `/api/payments/verify`) send the secret in an `X-Order-Token` header instead of signing in.

### Orders & Payments
| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/orders` | Authenticated | Create customer order with server price calculation & stock hold |
| `GET` | `/api/orders/my-orders` | Authenticated | View logged-in patron order history |
| `GET` | `/api/orders/:id` | Owner / Admin | Order with tracking events. Customers never see supplier costs or payment signatures |
| `POST` | `/api/orders/:id/cancel`| Authenticated | Cancel an unpaid order, or a paid one before it ships (full refund, stock returned, workshop job cancelled) |
| `POST` | `/api/payments/create-order`| Authenticated | Generate Razorpay gateway order in paise |
| `POST` | `/api/payments/verify` | Authenticated | Verify HMAC-SHA256 signature and trigger dropship pipeline |

### Returns & Exchanges
| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/returns` | Authenticated | Open a return or size exchange on a **delivered** order within 7 days; prices and item details come from the order, and an exchange holds the replacement pair |
| `GET` | `/api/returns/my-returns` | Authenticated | The patron's own requests |
| `GET` | `/api/returns/:id` | Owner / Admin | One request |

Requests move one step at a time (`requested → approved → pickup_scheduled → inspected → replacement_dispatched` or `refund_processed`, or `rejected` along the way). Finished pairs are restocked and held replacements are released on rejection. Completing a return (`refund_processed`) refunds the customer through Razorpay before the request is closed. Each refund is tied to its return, so a retry can never pay twice, and a gateway failure leaves the request open for another attempt.

### Admin Operations
All endpoints require `authenticate, requireAdmin` plus fine-grained `requirePermission(...)` checks per staff role (`demo_admin` receives read-only masked customer/supplier PII on `GET` routes and `403` on writes, team endpoints, and CSV exports; scoped staff roles access only their permitted operations):

| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/admin/analytics?days=&from=&to=` | Admin / Demo | Period-filtered KPIs (with comparison deltas & definitions), queues, location summary, low-stock variants, top variants, and recent audit activity |
| `GET` / `GET` | `/api/admin/orders`, `/api/admin/orders/:id` | Admin / Demo | Paginated searchable order history (filterable by status and fulfillment hub `locationCode`) and full order detail (items with hub allocations, payment logs, linked returns, status history) |
| `POST` | `/api/admin/orders/:id/cancel` | Admin Only | Cancel an order before dispatch with reason, restock items atomically, and trigger automatic refund if paid |
| `POST` | `/api/admin/orders/:id/refund` | Admin (`orders:refund`) | Retry the refund of a cancelled paid order whose automatic refund failed (idempotent; split from `orders:manage` so `fulfillment_operator` cannot trigger refunds) |
| `DELETE` | `/api/admin/orders/:id` | Admin Only | Permanently remove an order and linked payment/workshop/return records (releasing unpaid reserved stock first) |
| `GET` / `PUT` | `/api/admin/settings` | Admin / Demo (`GET`) | Read or update shop settings (validated bounds, statutory GST entity, COD toggle, appearance theme) |
| `GET` / `POST` | `/api/admin/email-status`, `/email-test` | Admin / Demo (`GET`) | Inspect email provider/domain readiness (`Brevo`/`Resend`) or send a diagnostic test email |
| `GET` | `/api/admin/reports/sales?days=&from=&to=` | Admin / Demo | Revenue kept (payments minus refunds) per IST day, best sellers, coupon usage, and checkout funnel |
| `GET` / `POST` / `PATCH` | `/api/admin/team`, `/team/:id/role` | Admin Only | List staff members (`GET`), create scoped staff accounts (`POST`), or update/revoke roles (`PATCH`, audit-logged; blocks shared demo edits & self-demotion) |
| `GET` / `GET` | `/api/admin/customers`, `/customers/:email` | Admin / Demo | Paginated customer directory and individual customer profile drilldown (masked for `demo_admin`) |
| `GET` | `/api/admin/export/orders.csv`, `/customers.csv` | Admin Only | CSV exports with formula-injection neutralization (`403` for `demo_admin`) |
| `GET` / `POST` / `PATCH` | `/api/admin/locations`, `/locations/:id` | Admin / Demo (`GET`) | Manage stock locations (`warehouse`/`outlet`), active flags, `fulfillsOnlineOrders`, and `isDemo` tags |
| `GET` / `GET` | `/api/admin/inventory`, `/inventory/movements` | Admin / Demo | Paginated location-aware SKU matrix (with auto-backfill check for unmapped SKUs) and immutable `InventoryMovement` ledger |
| `POST` / `PATCH` | `/api/admin/inventory/:sku/adjustments`, `/inventory/:sku` | Admin Only | Reasoned, idempotent location stock adjustment (`delta`/`set`) or direct stock count update, triggering SKU-scoped back-in-stock alerts |
| `GET` / `POST` / `PATCH` | `/api/admin/suppliers`, `/suppliers/:id` | Admin / Demo (`GET`) | Manage supplier directory with PO stats (contact details masked for `demo_admin`) |
| `GET` / `POST` / `PATCH` | `/api/admin/purchase-orders`, `/purchase-orders/:id` | Admin / Demo (`GET`) | Paginated factory PO list, draft creation/editing, and PO detail with receipt history |
| `POST` | `/api/admin/purchase-orders/:id/submit\|receive\|cancel` | Admin Only | Record internal PO commitment (`submitted`), post idempotent partial/full receipts by location (rejecting over-receipt), or cancel pre-receipt |
| `GET` / `POST` | `/api/admin/stock-transfers`, `/stock-transfers/:id` | Admin / Demo (`GET`) | Paginated inter-location transfer list and detail (rejects identical source/destination) |
| `POST` | `/api/admin/stock-transfers/:id/approve\|dispatch\|receive\|cancel` | Admin Only | Atomic transfer workflow: approve (reserves source), dispatch (deducts to in-transit), partial/full receipt & discrepancy logging, or pre-dispatch cancel |
| `GET` | `/api/admin/audit-logs` | Admin / Demo | Paginated operations audit trail across inventory, locations, suppliers, POs, transfers, and orders |
| `GET` / `POST` | `/api/admin/supplier-orders`, `/:id/fulfill` | Admin / Demo (`GET`) | Per-customer dropship workshop pipeline (`accepted → processing → shipped → delivered` or `cancelled`) |
| `GET` / `POST` / `PUT` / `DELETE` | `/api/admin/products`, `/products/:id` | Admin / Demo (`GET`) | Manage catalog styles, variants, active visibility (`/toggle-active`), Cloudinary upload (`/upload-image`), and review seeding (`/populate-reviews`) |
| `GET` / `POST` / `PUT` | `/api/admin/coupons`, `/coupons/:id` | Admin / Demo (`GET`) | Manage promo codes and toggle active status |
| `GET` / `PATCH` | `/api/admin/returns`, `/returns/:id` | Admin / Demo (`GET`) | Manage return/exchange requests and state transitions |
| `GET` / `PATCH` | `/api/admin/newsletter`, `/inquiries`, `/inquiries/:id/resolve` | Admin / Demo (`GET`) | List newsletter subscribers and concierge inquiries (masked for `demo_admin`) or mark resolved |

---

## 6. Local Setup & Verification

### Prerequisites
- **Node.js**: v22.12 or later (Render and CI use v22; Vite 8 and Vitest 5 need at least 22.12)
- **MongoDB**: Running locally on `mongodb://localhost:27017` (or provide `MONGODB_URI` in `server/.env`)

### 1. Install Dependencies
```bash
# In client/
cd client && npm install

# In server/
cd ../server && npm install
cp .env.example .env   # local settings; the defaults work with a local MongoDB
```

### 2. Seed Database & Location Backfill
```bash
cd server
npm run seed
```
*Seeds 16 handcrafted footwear styles, 76 size-variant inventory records mapped into default warehouse `LOC-AGR-WH`, supplier `SUP-AGR-01`, and the demo patron, demo admin, and admin accounts.*

For existing production databases migrating to location-aware inventory:
```bash
# Preview unmapped SKUs without modifying data
npx --prefix server tsx src/scripts/backfillLocations.ts --dry-run

# Map legacy global Inventory into default warehouse LOC-AGR-WH (idempotent)
npm --prefix server run backfill:locations

# Optional rollback (only before operational movements are recorded at LOC-AGR-WH)
npx --prefix server tsx src/scripts/backfillLocations.ts --rollback
```

### 3. Launch Development Servers
```bash
# Terminal 1: Backend API (port 5001)
cd server
npm run dev

# Terminal 2: Frontend Client (port 5173)
cd client
npm run dev
```
Open **[http://localhost:5173](http://localhost:5173)** in your browser.

---

### 4. Running Automated Tests

Footzi includes **525 automated unit and integration tests** across **63 suites** ensuring test-driven reliability:

```bash
# Client Vitest Suite (246 tests across 33 suites: per-colour galleries & ?color= URL sync, Homepage Shoes customizer & caching, Popular Brands filter, non-blocking fonts & responsive srcSet perf, Cart and server-checked coupons, bag merge on sign-in, password reset and order pages, HttpOnly cookie client storage safety, Phase 2 GST invoice/UT state codes/settings parity, Phase 3 stacked dialog a11y/Noida pincode/clipboard handling, Curated Collection Flipkart-style filter & sort sheet, owner operations dashboard, scoped staff RBAC UI & TeamPanel, location inventory matrix, purchase orders & stock transfers, order fulfillment hub badges & filters, customer profile drilldown, admin panels, storefront themes, statutory billing/GST entity config, email domain diagnostics, page titles/canonicals/JSON-LD meta tags, automated accessibility checks with axe, browser error reporting, wishlist sync, search suggestions, receipts, recently viewed, guest checkout, COD checkout, Google auth, newsletter & contact inquiries, Turnstile bot protection, back-in-stock form, gallery zoom/inspect UI, admin sales and customers, shop settings, product editor, storefront shape, UI components, return service)
cd client
npm test

# Server Integration Suite (279 tests across 30 suites: per-colour image resolution & Zod validation, featuredProductIds dedupe/cap/pruning, Server-Timing perf headers, Auth & Google OAuth, HttpOnly cookie auth / CSRF Origin guard / jti logout revocation, Scoped Staff RBAC & Team Management, Phase 1 security/payment/tx/COD hardening, Phase 3 request limits / orders:refund RBAC / idempotency lease / webhook rawBody / CSV whitespace escaping, Phase 4 single-pass CSV export / schema indexes / bounded arrays / honest rating default, Patch B Webhooks/COD Returns/Races/Sync Integrity, Cart, Orders & COD lifecycle, Razorpay HMAC and webhook, Dropship Pipeline,
# Returns, Reviews, Order expiry, Demo admin, Password reset, Refunds, Email providers & sender domain diagnostics, Newsletter & Contact inquiries, Turnstile verification, Coupons, Product editing, Workshop pipeline, Operations procurement, location-aware inventory, multi-location online order fulfillment routing & split allocation, factory POs, stock transfers, idempotency, audit logs, IST overview KPIs, SEO & official Instagram sameAs, Monitoring, ETag/Cache headers, Wishlist, Search suggestions, Guest checkout, Back-in-stock alerts, Admin reports and exports, Shop settings & statutory GST entity, Product variants, Demo privacy, Cloudinary, Inventory). Needs a seeded MongoDB; point
# MONGODB_URI at a scratch database, because the tests create and delete orders.
cd server
npx vitest run
```

---

Every push and pull request also runs the same build and both test suites on GitHub Actions ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)), using the exact command Render builds with, so a broken build or an out-of-sync lockfile fails there first. Dependabot opens weekly update pull requests.

### 5. Production Build Verification

```bash
# Client production bundle (TypeScript check + Vite bundle)
cd client && npm run build

# Server compilation (tsc)
cd ../server && npm run build
```
Both compile with **0 errors**.

---

## 7. Production Deployment (Render + MongoDB Atlas)

Footzi deploys as **one Render web service**: the build compiles the API and the React client, and Express serves both from the same origin. The repository's [`render.yaml`](render.yaml) describes the service.

> **Database:** Footzi needs MongoDB. Upstash does not offer MongoDB (it provides Redis, Vector and QStash), so use the free **MongoDB Atlas** M0 tier.

### 1. Create the database (MongoDB Atlas)
1. Create a free M0 cluster at <https://www.mongodb.com/atlas>, ideally in the same region as the Render service.
2. **Database Access**: add a database user with a generated password.
3. **Network Access**: allow `0.0.0.0/0` (Render's free tier has no fixed outbound IP).
4. **Connect → Drivers**: copy the connection string and put the database name in it:
   `mongodb+srv://USER:PASSWORD@CLUSTER.mongodb.net/footzi?retryWrites=true&w=majority`

### 2. Seed the catalog (once, from your machine)
```bash
MONGODB_URI="<atlas connection string>" SEED_ADMIN_PASSWORD="<private admin password>" npm run seed
```
The seed **deletes all products, inventory and users** before inserting, so run it only on a fresh database. Without `SEED_ADMIN_PASSWORD`, `admin@footzi.in` gets the public demo password.

To add the read-only demo admin to a database that already has data, without wiping anything:
```bash
MONGODB_URI="<atlas connection string>" npm run seed:demo-admin
```

### 3. Deploy on Render
1. Push the repository to GitHub.
2. In Render: **New → Blueprint**, pick the repository; Render reads `render.yaml`.
3. Enter `MONGODB_URI` when prompted. `JWT_SECRET` is generated automatically.
4. Deploy, then open `https://<service>.onrender.com/api/health`.

| Variable | Required | Purpose |
| :--- | :--- | :--- |
| `NODE_ENV` | yes (`production`) | Enables fail-fast config checks and production logging |
| `MONGODB_URI` | yes | Atlas connection string |
| `JWT_SECRET` | yes | At least 32 random characters; the server refuses to start otherwise |
| `ORDER_LINK_SECRET` | recommended | Dedicated 32+ char secret for guest tracking tokens (falls back to `JWT_SECRET` if unset) |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` | yes (unless `ALLOW_DEMO_PAYMENT=true`) | Real Razorpay keys (use `rzp_test_...` for test payments). Production startup refuses placeholder keys unless `ALLOW_DEMO_PAYMENT=true` |
| `RAZORPAY_WEBHOOK_SECRET` | yes (with live payments) | Webhook URL: `https://<service>.onrender.com/api/payments/webhook` |
| `ALLOW_DEMO_PAYMENT`, `ENABLE_DEMO_ADMIN` | no | Explicit showcase opt-ins (`true`) to allow sandbox payment bypass or auto-provision `demo-admin@footzi.in` in `NODE_ENV=production` |
| `BREVO_API_KEY` | no | Sends order, shipping, refund and password-reset emails through [Brevo](https://www.brevo.com) (free: 300/day). Needs `EMAIL_FROM` set to a sender you verified in Brevo, which can be a plain Gmail address. Used first when both keys are set |
| `RESEND_API_KEY` | no | Same emails through [Resend](https://resend.com). Resend can only mail your own address until you verify a domain |
| `EMAIL_FROM` | with Brevo | Sender, e.g. `Footzi <customer@support.footzi.in>`. Required for Brevo; optional for Resend. With neither key set, emails are only written to the server log, so **password reset cannot reach customers** |
| `SUPPORT_EMAIL` | no | Customer support and reply-to email shown in transactional emails and structured data (defaults to `customer@support.footzi.in`) |
| `APP_URL` | no | Public site URL used in email links, canonical links, the sitemap, Merchant Center feed, and share previews. Set it to your real domain once you have one (defaults to Render's `RENDER_EXTERNAL_URL`) |
| `SOCIAL_LINKS` | no | Comma-separated official brand social URLs merged into `Organization.sameAs` structured data (Footzi's official Instagram `https://www.instagram.com/footzi.in/` is always included by default) |
| `GOOGLE_CLIENT_ID` | no | Google OAuth 2.0 Web Client ID enabling one-click Google Sign-Up / Sign-In |
| `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` | no | Optional Cloudflare Turnstile CAPTCHA site & secret keys guarding `/api/orders/guest`, `/api/orders/lookup`, `/api/contact`, `/api/auth/register`, and `/api/auth/forgot-password`. Unset = disabled (fail-open for local dev) |
| `CLOUDINARY_*` | no | Real image uploads; unset = uploads are simulated |
| `CORS_ORIGIN` | no | Only if a separately hosted frontend calls this API |
| `ORDER_EXPIRY_MINUTES` | no | The starting value for how long an unpaid order holds stock (default 30). Once an admin saves the Settings page, the saved value is used instead |
| `SEED_MISSING_REVIEWS` | no | Automatic startup review seeding runs only in non-production unless `SEED_MISSING_REVIEWS=true` is set |

### Performance, SEO and accessibility
- **Fast first load & HTTP caching:** only the home page and shared code ship up front while secondary screens lazy-load on navigation. Express compresses responses (`compression`), serves HTTP `ETag` + `Cache-Control` headers on public catalog/settings endpoints, transforms Cloudinary/Unsplash imagery to responsive WebP/AVIF (`optimizeImageUrl`), loads Google Fonts cleanly under strict CSP, and defers analytics until idle.
- **Search and sharing:** Express serves every route with unique `<title>`, `<meta name="description">`, `<link rel="canonical">`, Open Graph/Twitter tags, and **initial semantic HTML inside `#root`** (plus `Organization` with optional `SOCIAL_LINKS` `sameAs` + `WebSite` on `/`, `CollectionPage` + category canonicals on `/shop?category=...`, and `Product` + `BreadcrumbList` JSON-LD on `/product/:slug`), alongside multi-size raster favicons (`favicon.ico`, `favicon-48x48.png`, `logo.png`, `og-image.png`, `site.webmanifest`). `/sitemap.xml` lists homepage, shop, active categories, guide/policy routes, and active products; `/google-merchant-feed.xml` serves the live RSS 2.0 catalog feed for Google Merchant Center & Meta Catalog; `/robots.txt` restricts `/api/` and private routes; unknown/retired products return real `404`.
- **Accessibility:** skip-to-content link, focus moves to the new page on navigation, the bag, quick view and size guide are proper dialogs (focus trapped inside, Escape closes, focus returns), form errors are announced, icon buttons have names, and animations stop for visitors who ask for reduced motion. Automated axe checks run in the test suite. They cannot judge colour contrast or screen reader wording, so a manual pass with a screen reader is still worth doing.

### Production behaviour
- The server exits at startup if `MONGODB_URI` is missing, `JWT_SECRET` is weak, or the database is unreachable.
- **Rate limits** (per IP): 600 requests per 15 minutes on `/api`; 20 per 15 minutes on login, register, Google auth, forgot, reset, change password, and `POST /api/orders`; 40 on coupon checks; 30 on crash reports; 15 guest orders per hour; 10 order-link requests per 15 minutes; 20 stock alerts per hour; 15 newsletter subscriptions per 15 minutes; 10 contact inquiries per hour.
- **Request size & raw body:** 100 kB for standard routes; 256 kB `rawBody` buffering strictly on `/api/payments/webhook`; 8 MB JSON parser mounted inside `/api/admin/products/upload-image` *after* auth and `catalog:write` checks.
- **Errors and logs:** every response carries an `X-Request-Id`, the access log prints it, and failures are logged as one JSON line each (`"level":"error"`, the request id, route, message and stack). In production a 500 never shows its internals to the caller; it returns a generic message plus the request id, so a customer can quote the id and you can find the exact lines. Unhandled rejections are logged, and an uncaught exception logs and exits so Render restarts a clean process. Browser crashes arrive in the same log as `"event":"client_error"`.
- Free Render services sleep after 15 minutes idle; the first request afterwards takes up to a minute.

### Monitoring (free)
1. **Uptime:** create a free monitor at [UptimeRobot](https://uptimerobot.com) (HTTP, every 5 minutes) on `https://<service>.onrender.com/api/ready`. It alerts you by email when the site or the database is down, and its pings also keep the free instance from sleeping.
2. **Deploys:** in Render, open the service's **Settings** (or your account's notification settings) and turn on failed-deploy emails.
3. **Errors:** in Render's **Logs** tab, search `"level":"error"` for failures or `client_error` for browser crashes.

### Known limitations
The items below reflect only the remaining architectural and external-service constraints (all previously documented dependency advisories, contact/newsletter persistence, startup review seeding in production, optional guest/contact CAPTCHA, Merchant Center XML feed, social schema configuration, and dynamic GST invoice settings have been resolved):

- **Single default warehouse, internal PO records & standalone DB fallback:** Operations initialize with default warehouse `LOC-AGR-WH` (`Agra Central Atelier & Warehouse`); outlets or secondary hubs are added explicitly via `/admin` (optionally tagged `isDemo`). Online storefront orders route across active `fulfillsOnlineOrders` hubs (recording per-item `allocations` and order-level `fulfillmentLocationCode`, falling back to `LOC-AGR-WH` only for legacy pre-routing orders). Factory PO submissions record an internal commitment (`submissionMode: 'internal_record'`) without dispatching external supplier emails or payments. Multi-document MongoDB ACID transactions execute on replica sets / Atlas clusters (`utils/transaction.ts`) and fall back to conditional atomic updates plus `IdempotencyKey` deduplication on standalone dev databases. Monetary fields across catalog, orders, coupons, settings, and bulk POs are persisted as integer INR rupees and converted `* 100` to paise at Razorpay payment/refund boundaries.
- **Simulated supplier dispatch, COD settlement & e-invoicing:** Workshop dropship execution uses internal supplier records (`SUP-AGR-01`) and algorithmic tracking numbers without live Delhivery booking APIs or automated COD remittance webhooks. Admin Settings lets you configure real statutory legal/GST entity fields for printable Tax Invoices (`OrderReceiptPage`), though automated GSTN/IRP e-invoice filing is not wired. *(Razorpay live/test orders, HMAC verification, webhooks, and refunds are verified when real Razorpay keys are set; placeholder keys still trigger local demo mode.)*
- **MongoDB Atlas M0 has no automated backups:** Before real customer traffic arrives, upgrade the cluster tier or schedule periodic `mongodump` backups.
- **Email delivery requires a configured & verified domain:** Brevo is live and verified on `Footzi <customer@support.footzi.in>` for `footzi.in`. On fresh/local setups without `BREVO_API_KEY` or `RESEND_API_KEY`, outbound emails cannot reach user inboxes (sensitive tokens and guest links are redacted from production logs and only printed in local non-production dev); unverified Resend domains deliver only to the Resend account owner. Startup warnings, authenticated `GET /api/admin/health`, and Admin Settings (**Transactional Email & Domain Readiness** + **Send Test Email**) surface readiness diagnostics.
- **Optional environment-gated Turnstile & pre-seeded reviews:** Cloudflare Turnstile bot verification (`TURNSTILE_SITE_KEY` / `TURNSTILE_SECRET_KEY` on `/api/orders/guest`, `/api/orders/lookup`, `/api/contact`, `/api/auth/register`, and `/api/auth/forgot-password`) stays inactive until those environment variables are set in production. Automatic startup review seeding is disabled when `NODE_ENV=production` unless `SEED_MISSING_REVIEWS=true` is set, though any pre-existing seeded reviews already in MongoDB remain visible until removed.
- **Docker Nginx SPA vs Express SSR `<head>` injection:** `client/nginx.conf` enforces security headers across static assets, revalidates unhashed `/theme-init.js`, and proxies `/api/`, `/images/`, `/robots.txt`, `/sitemap.xml`, and `/google-merchant-feed.xml` to Express, while per-route SSR HTML `<head>` / `#root` injection requires Express serving `client/dist` directly (`npm start`, the Render setup) rather than static Docker Nginx SPA fallback. `docker-compose.yml` keeps MongoDB internal to the bridge network (no public host port `27017`).
- **Pinned major UI framework versions:** React `18` (~22 kB gzip smaller than React 19 for this bundle) and Tailwind `3` are kept intentionally while Dependabot tracks minor and patch updates.

---

<div align="center">
  <sub>Crafted with passion for engineering excellence • Inspired by the timeless heritage of Agra</sub>
</div>
