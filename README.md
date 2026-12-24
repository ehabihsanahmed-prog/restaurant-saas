# Restaurant SaaS

An Expo and TypeScript restaurant ordering app. The current customer flow is menu -> cart -> order review -> order submission.

## Run locally

1. Install dependencies with `npm install`.
2. Start Expo with `npm start`.
3. Scan the QR code in Expo Go, or open the web option shown in the terminal.

If no `.env` file is present, the app starts in offline demo mode and needs no Supabase account or paid API. Open the customer menu at `/?table=saffron-table-07`, the kitchen at `/?mode=kitchen`, restaurant tools at `/?mode=manage`, the QR manager at `/?mode=qr-manager`, and platform controls at `/?mode=platform-admin`. Demo changes and orders persist on the device. The customer menu starts with the dark Ember theme; tap the theme control to cycle through Ember, Saffron, and Garden.

- Staff sign-in: `demo@tablemate.local` / `demo1234`
- Platform administrator: `admin@tablemate.local` / `admin1234`

## Free hosted demo

GitHub Actions builds the web export for the repository path and publishes it with GitHub Pages after each push to `main`. The customer menu link is `https://ehabihsanahmed-prog.github.io/restaurant-saas/?table=saffron-table-07`. The repository is currently private, and GitHub's Pages settings require an upgrade or making the repository public. Making it public exposes the source code to everyone. After Pages is available, set its publishing source to GitHub Actions.

Use the platform demo account to change Saffron House's plan or pause access. Use the staff account for the kitchen, QR manager, and menu manager. Place a customer order in one browser tab, open the kitchen in another, and advance the ticket to see customer status update. These demo accounts are local-only examples and do not authenticate against Supabase.

## Connect Supabase

1. Create a Supabase project.
2. In Supabase SQL Editor, run `supabase/schema.sql`.
3. Copy `.env.example` to `.env` and add your project URL and publishable anon key.
4. Add a restaurant, a dining table, and menu items in Supabase.
5. Apply the migrations in `supabase/migrations` in filename order. The app uses a table-specific QR link to load the matching restaurant menu.

The app falls back to sample menu data until the environment values and database records are ready.

## What works today

- A QR/table link selects the restaurant menu.
- The scanned table code also supplies the restaurant name and table number shown to the customer.
- Customers can add items, edit quantities, and review their order.
- Customers can add an optional kitchen note, which appears on the staff order ticket.
- **Place order** validates menu prices on Supabase and saves the order plus its items.
- The app shows a confirmation number after Supabase accepts the order.
- The confirmation screen refreshes the order status while it is open.
- A customer’s current order is remembered on the device after an app refresh.

## AI waiter

The customer menu includes a local menu assistant. It recommends dishes by price and menu text, and runs without an external AI provider or usage fees. It does not verify allergens, translate menu content, or use kitchen availability and customer history yet. Customers are told to check dietary needs with restaurant staff.

## Subscription access

Restaurant plans are assigned by a platform administrator at `?mode=platform-admin`. The controls support Normal, Pro, and Premium plans, account status, and an optional expiry date. Paused, cancelled, and expired accounts lose staff data access and customer ordering access. Normal includes the menu, table QR flow, and menu assistant; Pro and Premium can enable the Razorpay option. Actual online checkout and recurring SaaS subscription billing are not implemented, so this app does not charge a restaurant for its plan.

To provision the first platform administrator, create a password-based Supabase Auth account, then run this once in the Supabase SQL Editor using that account's Auth user ID:

```sql
insert into public.platform_admins (user_id)
values ('00000000-0000-0000-0000-000000000000');
```

Replace the UUID with the new admin's `auth.users.id`. The app cannot promote users to platform admin. All cross-restaurant list and plan writes go through administrator-checked database functions; restaurant membership cannot grant those permissions.

## Kitchen dashboard (staff)

Open `http://localhost:8081/?mode=kitchen` in the browser preview, or add `?mode=kitchen` to the Expo link. It has a basic secure staff sign-in screen and an order queue. Staff records are protected by Supabase Row Level Security, so a customer cannot open another restaurant's orders.

New orders appear automatically in the queue once the real-time migration has been applied.

Before a real staff member can use the queue:

1. Run [`supabase/migrations/20260920_order_updates.sql`](supabase/migrations/20260920_order_updates.sql) in the Supabase SQL Editor.
2. Create their password-based Supabase Auth account during restaurant onboarding.
3. In Supabase SQL Editor, add their account to the restaurant. Replace the email below with the staff email:

```sql
insert into public.restaurant_members (restaurant_id, user_id, role)
select restaurants.id, users.id, 'owner'
from public.restaurants as restaurants
join auth.users as users on users.email = 'staff@restaurant.com'
where restaurants.name = 'Saffron House';
```

That is a one-time setup. Afterwards, the staff member can see and update only Saffron House orders.

Kitchen and QR-manager sign-ins use email and password. They do not send a magic-link email every time a restaurant employee logs in.

## Generate a table QR code

Staff open `http://localhost:8081/?mode=qr-manager` to see their active tables and generate a different QR for each one. For a single known table, `http://localhost:8081/?mode=qr&table=saffron-table-07` opens that QR directly. A customer’s phone camera scans the code and opens the menu link; the app then uses the encoded table code to load the correct restaurant, table, and menu.

The current development QR uses the app’s `restaurant-saas://` link. Before public launch, we will change the QR destination to the deployed HTTPS website so it opens on every phone without installing the app.

## Manage tables and menu items

Staff open `http://localhost:8081/?mode=manage` to see their order summary and recent orders, add tables, add menu items, and edit or hide existing dishes. Adding a table creates a new unique table code automatically; it then appears in the QR manager as its own QR code.

## Payment options

Restaurant owners can enable or disable **Pay at counter** and **UPI / Razorpay** independently in the manager. Customers see only the enabled methods. Razorpay checkout itself must use a secure server-side order creation endpoint and each restaurant’s Razorpay account keys; never add a Razorpay secret to the mobile app.

Restaurant owners connect their own Razorpay account in the manager using a Key ID and Key Secret. The secret is sent only to a server-side Edge Function, verified with Razorpay, encrypted with the server-only `PAYMENT_CREDENTIALS_ENCRYPTION_KEY`, and never returned to the app.
