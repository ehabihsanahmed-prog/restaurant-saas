# Restaurant SaaS

An Expo and TypeScript restaurant ordering app. The current customer flow is menu -> cart -> order review -> order submission.

## Run locally

1. Install dependencies with `npm install`.
2. Start Expo with `npm start`.
3. Scan the QR code in Expo Go, or open the web option shown in the terminal.

If no `.env` file is present, the app starts in offline demo mode and needs no Supabase account. Open `/?mode=demo` to reach the customer menu, kitchen, restaurant manager, QR manager, and platform controls. Demo changes and orders persist on the device. The customer menu starts with the dark Ember theme; tap the theme control to cycle through Ember, Saffron, and Garden.

- Staff sign-in: `demo@tablemate.local` / `demo1234`
- Platform administrator: `admin@tablemate.local` / `admin1234`

## Demo pages

The customer menu is the default page. Use these hosted links to open each role directly:

- [Customer menu · Table 07](https://ehabihsanahmed-prog.github.io/restaurant-saas/?table=saffron-table-07)
- [Kitchen queue](https://ehabihsanahmed-prog.github.io/restaurant-saas/?mode=kitchen)
- [Restaurant manager](https://ehabihsanahmed-prog.github.io/restaurant-saas/?mode=manage)
- [Table QR manager](https://ehabihsanahmed-prog.github.io/restaurant-saas/?mode=qr-manager)
- [Platform admin · plan controls](https://ehabihsanahmed-prog.github.io/restaurant-saas/?mode=platform-admin)
- [All demo pages](https://ehabihsanahmed-prog.github.io/restaurant-saas/?mode=demo)

Use `demo@tablemate.local` / `demo1234` for restaurant staff and `admin@tablemate.local` / `admin1234` for platform controls. These sample logins work only in the local browser demo; they are not real restaurant accounts.

## Free hosted demo

GitHub Actions builds the web export for the repository path and publishes it with GitHub Pages after each push to `main`. The repository is public and Pages is configured to publish from GitHub Actions. Open the demo hub above to reach the different spaces.

Use the platform demo account to change Saffron House's plan or pause access. Use the staff account for the kitchen, QR manager, and menu manager. Place a customer order in one browser tab, open the kitchen in another, and advance the ticket to see customer status update. These demo accounts are local-only examples and do not authenticate against Supabase.

## Connect Supabase

1. Create a Supabase project.
2. In Supabase SQL Editor, run `supabase/schema.sql`.
3. Copy `.env.example` to `.env` and add your project URL and publishable anon key.
4. Add a restaurant, a dining table, and menu items in Supabase.
5. Apply the migrations in `supabase/migrations` in filename order. The app uses a table-specific QR link to load the matching restaurant menu.
6. Deploy `ai-waiter` and `parse-menu-image` and set the `OPENROUTER_API_KEY` Supabase secret. Deploy the payment functions described below only if the restaurant will accept online payments.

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
- After order confirmation, **Order more items** clears the active cart view so the customer can start another order at the same table.
- Restaurants can import up to six menu page photos at once; extracted drafts are editable and must be reviewed before saving.
- Staff can attach one customer-facing photo or video to each menu item.

## AI waiter

The customer menu uses the `ai-waiter` Supabase Edge Function when Supabase is configured. It sends the customer's question and available menu fields to OpenRouter's free model router; the API key stays in a Supabase server secret. Free model availability and limits are controlled by OpenRouter and can change. Their current free-model allowance is 50 requests per day and 20 per minute for accounts that have purchased under $10 in credits. If the function is not configured or the free service is unavailable, the app falls back to the offline menu matcher. The assistant cannot verify allergens or cross-contact; customers must check with restaurant staff.

The platform administrator connects this once for all restaurants; restaurant staff never enter the AI key. To connect it without putting an API key in the public web app:

1. Open Platform Admin → Platform AI connection to see the setup checklist. Create an OpenRouter account and an API key. The waiter uses the free model router; menu photo import uses a free vision model.
2. In your Supabase project, set the server-side key with `supabase secrets set OPENROUTER_API_KEY=your-key`.
3. Deploy the functions with `supabase functions deploy ai-waiter` and `supabase functions deploy parse-menu-image`.
4. Build the web app with that Supabase project's URL and publishable key in the two `EXPO_PUBLIC_SUPABASE_*` environment variables.

OpenRouter free model limits are documented at [OpenRouter API limits](https://openrouter.ai/docs/api-reference/limits). A public website needs a Supabase project and function deployment for the AI connection; GitHub Pages alone cannot safely hold the provider key.

For the hosted site, add `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` as GitHub Actions repository variables under Settings → Secrets and variables → Actions → Variables. The deploy workflow passes these values into the web build. In Supabase, apply the schema and migrations, deploy the AI functions, and store `OPENROUTER_API_KEY` only in Edge Function Secrets. Never put the OpenRouter key or Supabase service-role key in GitHub variables or the browser app.

## Subscription access

Restaurant plans are assigned by a platform administrator at `?mode=platform-admin`. The controls support Normal, Pro, and Premium plans, account status, and an optional expiry date. Paused, cancelled, and expired accounts lose staff data access and customer ordering access. Normal includes the menu, table QR flow, and menu assistant; Pro and Premium can enable Razorpay. Recurring SaaS subscription billing is not implemented, so this app does not charge a restaurant for its plan.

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

Table QR links use the deployed HTTPS website so they open on phones without installing the app.

## Manage tables and menu items

Staff open `http://localhost:8081/?mode=manage` to see their order summary and recent orders, add tables, add menu items, and edit or hide existing dishes. Adding a table creates a new unique table code automatically; it then appears in the QR manager as its own QR code.

## Payment options

Restaurant owners can enable or disable **Pay at counter** and **UPI / Razorpay** in the manager. The web checkout now creates Razorpay orders server-side, verifies the callback signature and captured amount server-side, and only then marks a paid order visible to the kitchen. Restaurant owners connect their own Razorpay account in the manager using a Key ID and Key Secret. The secret is encrypted with the server-only `PAYMENT_CREDENTIALS_ENCRYPTION_KEY` and never returned to the app. Razorpay transaction fees apply.

To activate checkout, first apply all SQL migrations, including `supabase/migrations/20261224120000_razorpay_checkout.sql`, deploy `configure-razorpay`, `create-razorpay-order`, and `verify-razorpay-payment`, and set `PAYMENT_CREDENTIALS_ENCRYPTION_KEY` as a Supabase secret. Then the restaurant owner opens Restaurant Manager → Payment options → Razorpay, creates Test Mode keys in their Razorpay Dashboard under Account & Settings → API Keys, and pastes the Key ID and Key Secret into the form. The server verifies and encrypts the secret. Enable Razorpay after the account shows Connected. Test payments first; Razorpay says Test Mode is simulated, while Live Mode requires active account approval and live keys. The static GitHub Pages demo has no configured Supabase project or merchant account, so checkout remains unavailable there until you connect those accounts. See [Razorpay's integration steps](https://razorpay.com/docs/payments/payment-gateway/quick-integration/integration-steps?locale=en-IN).

## Multiple restaurants, running bills, and password recovery

The Supabase data model is tenant scoped: every restaurant has its own `restaurants.id`; staff are linked through `restaurant_members`; tables, menu items, orders, and media carry that restaurant ID; and row-level security checks membership. A QR resolves through its globally unique table `public_code`, then loads only that restaurant's menu. Platform subscription controls list restaurants across tenants. The current demo seed contains several sample plan records, but only Saffron House has a customer menu and working restaurant manager data. Restaurant signup/onboarding and staff-to-restaurant assignment are not self-service yet; an operator must create the Supabase Auth users, restaurant row, and membership before a tenant can sign in.

Orders created by the same table session are shown together in the running unpaid bill. Apply `supabase/migrations/20261224143000_customer_session_bill.sql` with the other migrations before using this with Supabase.

The manager, kitchen, and platform login screens include email-based password recovery. Set the Supabase Auth site URL and redirect allowlist to include the deployed Pages URL with `?mode=reset-password`, and configure email delivery. QR customers are guest sessions with no account password. Phone recovery is not enabled and needs a configured SMS provider.
