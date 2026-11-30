-- Pizarra de Pronósticos · estructura de la base de datos (Supabase)
-- Pegar entero en Supabase → SQL Editor → New query → Run.
-- Cada persona solo puede leer y modificar sus propios datos (Row Level Security).

-- 1. Perfil y ajustes de cada persona
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text check (char_length(display_name) <= 40),
  settings jsonb not null default '{}'::jsonb,      -- perfil de riesgo, colchón, tema...
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Equipos y competiciones favoritos
create table if not exists public.favorites (
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  kind text not null check (kind in ('team','league')),
  sport text not null,                               -- futbol / americano / baloncesto
  item_key text not null,                            -- nombre del equipo o clave de la competición
  label text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, kind, sport, item_key)
);

-- 3. Combos guardados
create table if not exists public.combos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  name text check (char_length(name) <= 60),
  legs jsonb not null,                               -- selecciones (con sustituciones)
  stake numeric, payout numeric,
  prob numeric,                                      -- probabilidad real al guardarlo
  created_at timestamptz not null default now()
);

-- 4. Pronósticos guardados (para el historial de aciertos de cada persona)
create table if not exists public.saved_picks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  match_key text not null,                           -- deporte|id de ESPN
  market jsonb not null,                             -- [familia, lado, línea]
  label text not null,
  match_label text not null,
  kickoff timestamptz,
  prob numeric not null,
  outcome text check (outcome in ('won','lost','void')),
  created_at timestamptz not null default now(),
  unique (user_id, match_key, market)
);

-- Seguridad: cada persona solo ve y toca lo suyo
alter table public.profiles    enable row level security;
alter table public.favorites   enable row level security;
alter table public.combos      enable row level security;
alter table public.saved_picks enable row level security;

drop policy if exists "perfil propio" on public.profiles;
create policy "perfil propio" on public.profiles for all
  using (auth.uid() = id) with check (auth.uid() = id);

drop policy if exists "favoritos propios" on public.favorites;
create policy "favoritos propios" on public.favorites for all
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "combos propios" on public.combos;
create policy "combos propios" on public.combos for all
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "pronosticos propios" on public.saved_picks;
create policy "pronosticos propios" on public.saved_picks for all
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Crear el perfil automáticamente al registrarse
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, split_part(new.email, '@', 1))
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Borrar la propia cuenta (botón "Eliminar mi cuenta" en la app)
create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from auth.users where id = auth.uid();
end $$;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

-- Permisos de la API: solo las personas con sesión iniciada pueden usar estas tablas
-- (y, por las reglas de arriba, solo sobre sus propios datos). Los visitantes sin sesión, nada.
grant usage on schema public to anon, authenticated;
revoke all on public.profiles, public.favorites, public.combos, public.saved_picks from anon;
grant select, insert, update, delete on public.profiles, public.favorites, public.combos, public.saved_picks to authenticated;
