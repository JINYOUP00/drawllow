-- Drawllow 구독 (2026-12-09) — 수파베이스 SQL Editor 에서 한 번 실행
-- 구독 상태는 subscriptions 표 한 줄 (사용자당 1줄). 쓰기는 서버 함수(service role)만, 읽기는 본인만.

create table if not exists public.subscriptions (
  user_id uuid primary key references auth.users on delete cascade,
  source text not null check (source in ('toss', 'apple')),
  plan text not null check (plan in ('month', 'year')),
  status text not null check (status in ('trialing', 'active', 'past_due', 'expired')),
  period_end timestamptz not null,                 -- 체험 끝 / 다음 결제일 / 이용 끝
  cancel_at_period_end boolean not null default false,
  trial_used boolean not null default true,        -- 무료 체험은 계정당 한 번
  apple_original_tx text unique,                   -- 애플 구독 묶음 번호
  fail_count int not null default 0,
  last_try_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.subscriptions enable row level security;
drop policy if exists "sub_read_own" on public.subscriptions;
create policy "sub_read_own" on public.subscriptions for select using (auth.uid() = user_id);

-- 카드 빌링키: 정책 없음 = 브라우저에서는 아무도 못 읽음 (서버 함수만)
create table if not exists public.billing_keys (
  user_id uuid primary key references auth.users on delete cascade,
  customer_key text not null,
  billing_key text not null,
  card text,
  created_at timestamptz not null default now()
);
alter table public.billing_keys enable row level security;

-- 결제 기록 (본인 것만 읽기)
create table if not exists public.payments (
  id bigserial primary key,
  user_id uuid references auth.users on delete set null,
  source text not null,
  order_id text unique,
  amount int,
  status text not null,
  detail jsonb,
  created_at timestamptz not null default now()
);
alter table public.payments enable row level security;
drop policy if exists "pay_read_own" on public.payments;
create policy "pay_read_own" on public.payments for select using (auth.uid() = user_id);

-- 매시간 자동결제 함수 부르기 (체험 끝·결제일이 된 카드 구독을 결제)
-- ※ 아래 두 곳의 CRON_SECRET_여기에 를 Edge Function 비밀값 CRON_SECRET 과 같은 값으로 바꿔서 실행
create extension if not exists pg_cron;
create extension if not exists pg_net;
select cron.unschedule('drawllow-toss-renew') where exists (select 1 from cron.job where jobname = 'drawllow-toss-renew');
select cron.schedule('drawllow-toss-renew', '7 * * * *', $$
  select net.http_post(
    url := 'https://ikzrhcibnbcknqkqpwzm.supabase.co/functions/v1/toss-renew',
    headers := '{"Content-Type":"application/json","x-cron-secret":"CRON_SECRET_여기에"}'::jsonb,
    body := '{}'::jsonb)
$$);
