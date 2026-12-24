# Project status

Updated: 2026-12-24

## Implemented

- Expo and TypeScript customer menu with table-specific QR links, cart, order notes, order confirmation, and order status refresh.
- Offline demo mode with persistent local sample data, customer ordering, staff kitchen flow, restaurant tools, table QR links, and platform subscription controls; it works without Supabase credentials.
- Three customer menu themes, with a dark Ember palette as the default and Saffron and Garden alternatives.
- Demo hub linking the customer, kitchen, restaurant manager, QR manager, and platform admin views.
- Page switcher available across the role-specific demo screens; each table QR still points directly to that table's customer menu.
- Supabase-backed multi-tenant restaurant, menu, dining table, and order data protected with Row Level Security.
- Staff sign-in, a live kitchen queue, order status updates, and restaurant menu/table management.
- Menu item editing and availability controls for restaurant staff.
- Platform-level OpenRouter free-model AI waiter Edge Function with strict menu-only recommendations, input limits, allergy safety fallback, server-only API key, and a local offline fallback. The platform operator configures one shared key; restaurant accounts do not.
- Restaurant menu-photo import using a free vision model; returns editable drafts and requires staff review before menu insert. Dish photo/video upload is tenant-scoped and customer previews are supported. The platform operator configures the shared AI service once.
- Platform administrator subscription dashboard with Normal, Pro, and Premium assignment, active/past-due/paused/cancelled status, and an optional expiry date.
- Database and order-function checks that block expired or inactive restaurants and prevent restaurant users from changing their own subscription tier.
- Pro/Premium gating for Razorpay setup; payment credentials continue to be stored server-side through the existing Edge Function.
- Web Razorpay Checkout flow with server-side gateway order creation, signature and amount verification, and kitchen filtering until payment is captured. It requires the new migration, deployed functions, and restaurant merchant keys before it can run.
- After a successful online payment, the customer cart resets to the menu while keeping the active order available for status tracking.
- Pro/Premium order estimates based on menu preparation times and the current queue size.

## Still to build

- Premium restaurant-managed game/reward offers and redemption rules.
- Restaurant review collection, historical customer-driven suggestions, and fuller sales analytics.
- Production multilingual translation and localization of the menu and assistant responses.
- Restaurant onboarding and subscription purchase/renewal automation.
- Real AI, photo-import, upload, and payment features are coded but need a Supabase project and server deployment. The Pages site is local demo mode until the GitHub Actions Supabase variables are configured.

## Cost choices

- The AI function uses OpenRouter's free model router; provider availability and free quotas can change. Without Supabase configuration the static demo uses its local menu matcher.
- Subscription changes are managed manually by a platform administrator; the app does not charge subscription payments.
- GitHub Pages hosts the public demo. A Supabase project is needed for live backend and AI functions. OpenRouter currently documents a 50-request/day free-model allowance for accounts that have purchased under $10 in credits; free provider capacity can vary.
- Razorpay charges transaction fees. No live payment test has been run because no Supabase project or merchant keys are connected.
- Menu photo import accepts JPG, PNG, and WebP photos (up to 6 pages, 4 MB each); PDF import is not included yet.

## Validation

- `npx tsc --noEmit` passed.
- `npx expo export --platform web` completed.
- Local demo sign-ins: `demo@tablemate.local` / `demo1234` for staff and `admin@tablemate.local` / `admin1234` for platform controls.
- `npm ci` installed the locked dependency tree. `npm audit fix` applied non-forced compatible updates and removed the two critical advisories. Three moderate Expo/minimatch advisories remain; npm's only suggested fix is a breaking Expo downgrade, which was not applied.
- The new Supabase SQL must be applied in the user's Supabase project before the subscription UI and access controls can operate.
- Apply the new checkout migration and deploy the required Edge Functions before enabling Razorpay; the public static demo has no backend or merchant keys configured.
- Customer sessions and active orders are now scoped by table QR. The customer sees a combined unpaid bill for orders added during the same table visit. A migration adds the tenant/table/session-scoped bill query.
- Restaurant managers can enable/disable or remove menu items. Items already referenced by order history cannot be deleted; staff should mark those unavailable instead.
- Kitchen, restaurant manager, and platform logins have email password recovery UI. Live recovery requires Supabase Auth email delivery and Pages redirect allowlist configuration; QR customers are guests, and SMS recovery is not configured.
- Tenant tables and row-level security support separate restaurant data, but the demo manager currently operates only the Saffron House tenant. Restaurant onboarding, staff membership provisioning, and restaurant switching are not self-service yet.
