// One-shot: create tables and load the 30 seed listings. Safe to re-run;
// a changed seed row overwrites the stored one.
import { neon } from '@neondatabase/serverless';
import { readFileSync } from 'node:fs';

const url = process.env.DATABASE_URL;
if (!url) {
  console.error('DATABASE_URL is not set. Put it in .env (see .env.example).');
  process.exit(1);
}
const sql = neon(url);

// Strip line comments before splitting on ';' so a semicolon in a comment
// cannot cut a statement in half. Deliberately naive: it would mangle '--' or
// ';' inside string literals or /* */ blocks. schema.sql uses neither; if that
// changes, switch to running the file as one multi-statement query.
export function statements(text) {
  return text
    .replace(/--.*$/gm, '')
    .split(';')
    .map((s) => s.trim())
    .filter(Boolean);
}

const schema = readFileSync(new URL('./schema.sql', import.meta.url), 'utf8');
for (const stmt of statements(schema)) await sql.query(stmt);

const rows = JSON.parse(readFileSync(new URL('../data/properties.json', import.meta.url), 'utf8'));
for (const p of rows) {
  await sql`
    insert into properties values (
      ${p.id}, ${p.address}, ${p.city}, ${p.state}, ${p.zip}, ${p.property_type},
      ${p.beds}, ${p.baths}, ${p.sqft}, ${p.year_built}, ${p.lot_sqft},
      ${p.list_price}, ${p.arv_estimate}, ${p.repair_estimate},
      ${p.rent_estimate_monthly}, ${p.days_listed}, ${p.status}, ${p.source}
    ) on conflict (id) do update set
      address = excluded.address, city = excluded.city, state = excluded.state,
      zip = excluded.zip, property_type = excluded.property_type,
      beds = excluded.beds, baths = excluded.baths, sqft = excluded.sqft,
      year_built = excluded.year_built, lot_sqft = excluded.lot_sqft,
      list_price = excluded.list_price, arv_estimate = excluded.arv_estimate,
      repair_estimate = excluded.repair_estimate,
      rent_estimate_monthly = excluded.rent_estimate_monthly,
      days_listed = excluded.days_listed, status = excluded.status, source = excluded.source`;
}
const [{ count }] = await sql`select count(*)::int as count from properties`;
console.log(`Schema ready. properties table holds ${count} rows.`);
