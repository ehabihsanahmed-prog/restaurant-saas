# Project status

Updated: 2026-12-24

## Implemented

- Expo and TypeScript customer menu with table-specific QR links, cart, order notes, order confirmation, and order status refresh.
- Offline demo mode with persistent local sample data, customer ordering, staff kitchen flow, restaurant tools, table QR links, and platform subscription controls; it works without Supabase credentials.
- Three customer menu themes, with a dark Ember palette as the default and Saffron and Garden alternatives.
- Supabase-backed multi-tenant restaurant, menu, dining table, and order data protected with Row Level Security.
- Staff sign-in, a live kitchen queue, order status updates, and restaurant menu/table management.
- Menu item editing and availability controls for restaurant staff.
- Offline menu assistant that recommends from the restaurant's menu without a paid AI API.
- Platform administrator subscription dashboard with Normal, Pro, and Premium assignment, active/past-due/paused/cancelled status, and an optional expiry date.
- Database and order-function checks that block expired or inactive restaurants and prevent restaurant users from changing their own subscription tier.
- Pro/Premium gating for Razorpay setup; payment credentials continue to be stored server-side through the existing Edge Function.
- Pro/Premium order estimates based on menu preparation times and the current queue size.

## Still to build

- Actual online payment checkout and server-side payment confirmation.
- Premium restaurant-managed game/reward offers and redemption rules.
- Restaurant review collection, historical customer-driven suggestions, and fuller sales analytics.
- Real multilingual translation and localized menu/assistant responses.
- Restaurant onboarding and subscription purchase/renewal automation.
- Production hosting and deployment-specific QR links. Current QR links use the development app scheme.

## Cost choices

- The menu assistant is local and does not call a paid model API.
- Subscription changes are managed manually by a platform administrator; the app does not charge subscription payments.
- Supabase and Expo are external services. The repository has no configured paid plan, and this code adds no paid service requirement. Online payment providers can charge transaction fees if enabled.

## Validation

- `npx tsc --noEmit` passed.
- `npx expo export --platform web` completed.
- Local demo sign-ins: `demo@tablemate.local` / `demo1234` for staff and `admin@tablemate.local` / `admin1234` for platform controls.
- `npm ci` installed the locked dependency tree. `npm audit fix` applied non-forced compatible updates and removed the two critical advisories. Three moderate Expo/minimatch advisories remain; npm's only suggested fix is a breaking Expo downgrade, which was not applied.
- The new Supabase SQL must be applied in the user's Supabase project before the subscription UI and access controls can operate.
