-- MCP OAuth (ChatGPT connector). Additive only. RLS on, no policies => service role only.
create table if not exists mcp_settings (key text primary key, value text not null, updated_at timestamptz default now());
insert into mcp_settings(key,value) values ('oauth_enabled','false') on conflict (key) do nothing;

create table if not exists mcp_clients (
  client_id text primary key, client_name text, redirect_uris text[] not null,
  preset text not null default 'wording-only', revoked_at timestamptz, created_at timestamptz default now());

create table if not exists mcp_connect_codes (
  code_hash text primary key, preset text not null default 'wording-only',
  expires_at timestamptz not null, used_at timestamptz, created_at timestamptz default now());

create table if not exists mcp_auth_codes (
  code_hash text primary key, client_id text not null references mcp_clients(client_id),
  redirect_uri text not null, code_challenge text not null, scopes text[] not null, resource text,
  expires_at timestamptz not null, used_at timestamptz, created_at timestamptz default now());

create table if not exists mcp_tokens (
  token_hash text primary key, kind text not null check (kind in ('access','refresh')),
  family text not null, client_id text not null references mcp_clients(client_id),
  scopes text[] not null, expires_at timestamptz not null, used_at timestamptz,
  revoked_at timestamptz, created_at timestamptz default now());
create index if not exists mcp_tokens_family_idx on mcp_tokens(family);

create table if not exists mcp_audit (
  id bigserial primary key, at timestamptz default now(), client_id text, event text not null, detail text);

alter table mcp_settings enable row level security;
alter table mcp_clients enable row level security;
alter table mcp_connect_codes enable row level security;
alter table mcp_auth_codes enable row level security;
alter table mcp_tokens enable row level security;
alter table mcp_audit enable row level security;
