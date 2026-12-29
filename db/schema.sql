-- Listings are seed data. Everything a user creates hangs off client_id.
-- There is no login: each browser gets a random id, so a reviewer's shortlist
-- never mixes with anyone else's.

create table if not exists properties (
  id                    text primary key,
  address               text not null,
  city                  text not null,
  state                 text not null,
  zip                   text not null,
  property_type         text not null,
  beds                  int  not null,
  baths                 numeric not null,
  sqft                  int  not null,
  year_built            int  not null,
  lot_sqft              int  not null,
  list_price            numeric not null,
  arv_estimate          numeric not null,
  repair_estimate       numeric not null,
  rent_estimate_monthly numeric not null,
  days_listed           int  not null,
  status                text not null,
  source                text not null
);

create table if not exists shortlist (
  client_id   text not null,
  property_id text not null references properties(id) on delete cascade,
  strategy    text not null check (strategy in ('flip', 'rental')),
  note        text not null default '' check (char_length(note) <= 500),
  created_at  timestamptz not null default now(),
  primary key (client_id, property_id)
);

create table if not exists assumptions (
  client_id  text primary key,
  data       jsonb not null,
  updated_at timestamptz not null default now()
);

-- Listings the investor ruled out by hand ("not for me"), whatever the math says.
create table if not exists dismissed (
  client_id   text not null,
  property_id text not null references properties(id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (client_id, property_id)
);
