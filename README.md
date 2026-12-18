# Flatmate Match

Find flatmates who actually live like you. Swipe on real people, see a compatibility score, chat after a match, and finish a safety checklist (chat first, verify IDs, meet first) before the "sign" step unlocks.

Built with Next.js, Tailwind CSS and Supabase. Swiss grid design.

## Features

- Sign up and log in (Supabase Auth)
- Profile with photo upload, budget, area, sleep, cleaning, smoking and pets
- Discover: real profiles ranked by compatibility, Pass and Like
- Automatic match when two people like each other (database trigger)
- Real-time chat
- "Before you sign anything" checklist: 3 messages, both IDs verified, both people marked "we met", then sign unlocks
- Unmatch, block and report
- Row Level Security on every table

## Set up

1. Install: `npm install`
2. Copy `.env.local.example` to `.env.local` and fill in your Supabase project URL and `anon` key.
3. Link the Supabase CLI to your project and apply the migrations:
   ```bash
   supabase init        # answer n to the editor-settings questions
   supabase link --project-ref YOUR-PROJECT-REF
   supabase db push --remote
   ```
   If you already applied `20261215000000_init.sql`, only `20261216000000_phase2.sql` is applied.
4. In the Supabase dashboard, Authentication > Providers > Email, turn off "Confirm email" while developing.
5. Run: `npm run dev` and open http://localhost:3000

## Before real use

- `demo_verify_my_id()` in `20261216000000_phase2.sql` lets anyone mark their own ID verified. It is a demo. Remove it and set `profiles.id_verified` from a verification provider's webhook.
- Turn email confirmation back on, set up a custom SMTP sender, and add moderation for the `reports` table.
- Never commit `.env.local` or the `service_role` key.
