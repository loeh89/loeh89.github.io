-- תיבת הדואר של האתר הציבורי: מה שגולשים שולחים (דיווחים והצעות תזמון).
-- הכול נמשך למחשב (node tools/cloud-pull.js) ונמחק מכאן, כך שבענן נשמר רק מה שעוד לא טופל.
-- הגישה רק דרך פונקציית api עם service role: RLS פעיל ואין שום policy, ולכן מפתח anon לא רואה כלום.

create table public.inbox (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('report', 'timing')),
  created timestamptz not null default now(),
  doc jsonb not null
);
alter table public.inbox enable row level security;

-- הגבלת קצב: רק טביעה מומלחת (לא IP), נמחקת אחרי יום
create table public.hits (
  key text not null,
  at timestamptz not null default now()
);
create index hits_key_at on public.hits (key, at);
alter table public.hits enable row level security;

revoke all on public.inbox, public.hits from anon, authenticated;
