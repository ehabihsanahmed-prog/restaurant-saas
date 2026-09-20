# Restaurant SaaS

An Expo and TypeScript restaurant ordering app. The current customer flow is menu -> cart -> order review -> order submission.

## Run locally

1. Install dependencies with `npm install`.
2. Start Expo with `npm start`.
3. Scan the QR code in Expo Go, or open the web option shown in the terminal.

## Connect Supabase

1. Create a Supabase project.
2. In Supabase SQL Editor, run `supabase/schema.sql`.
3. Copy `.env.example` to `.env` and add your project URL and publishable anon key.
4. Add a restaurant, a dining table, and menu items in Supabase.
5. Create a QR code containing `restaurant-saas://menu?table=<public_code>`. The app reads the table code from that link automatically.

The app falls back to sample menu data until the environment values and database records are ready.

## What works today

- A QR/table link selects the restaurant menu.
- Customers can add items, edit quantities, and review their order.
- **Place order** validates menu prices on Supabase and saves the order plus its items.
- The app shows a confirmation number after Supabase accepts the order.

Payment and the staff kitchen dashboard are the next MVP features.
