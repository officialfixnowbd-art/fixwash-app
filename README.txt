FIXWASH WEB APP — FIRST MVP SOURCE

Files:
- index.html: app shell
- styles.css: responsive dark/yellow styling
- app.js: Supabase login and first operational screens
- config.js: Supabase Project URL and Publishable Key

IMPORTANT SECURITY:
- The publishable key is intended for browser use.
- NEVER put the Supabase secret/service_role key in this app.
- Keep Row Level Security enabled.
- Create staff accounts in Supabase Authentication and matching profiles rows.
- This app is not deployed/live yet.

SETUP:
1. Open config.js.
2. Confirm SUPABASE_URL is https://ctwhfejbcdbfcvmotuwz.supabase.co
3. The supplied publishable key has been placed in config.js for convenience. Confirm it matches the key shown in your Supabase project.
4. Upload the four files to a static host (Netlify, Cloudflare Pages, or Vercel static deployment).
5. In Supabase Authentication > URL Configuration, add the deployed site URL to Site URL and Redirect URLs.

CURRENT MVP FEATURES:
- Email/password login
- Role-aware navigation
- Owner/operator dashboard
- Customer list and create
- Order create with garment items, standard/priority timing, delivery charge and initial payment
- Delivery assignment and status updates
- Owner expense entry/list
- Read-only current pricing

KNOWN LIMITATIONS / NEXT BUILD:
- Verify and harden RLS policies before entering real customer data.
- Add payment history and receipt view.
- Add rider settlement workflow.
- Add order detail/search, edit/cancel, refunds, reporting exports.
- Add price editing and business settings screen.
- Test all role-specific permissions with separate test accounts.
- Add audit log and stronger validation.
- Current dashboard loads recent records (not a complete accounting ledger).
