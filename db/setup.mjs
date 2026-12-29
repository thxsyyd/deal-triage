// One-shot: create tables and load the 30 seed listings. Safe to re-run.
import { neon } from '@neondatabase/serverless';
import { readFileSync } from 'node:fs';

const url = process.env.DATABASE_URL;
if (!url) {
  console.error('DATABASE_URL is not set. Put it in .env (see .env.example).');
  process.exit(1);
}
const sql = neon(url);

const schema = readFileSync(new URL('./schema.sql', import.meta.url), 'utf8');
for (const stmt of schema.split(';').map((s) => s.trim()).filter(Boolean)) {
  await sql.query(stmt);
}

const rows = JSON.parse(readFileSync(new URL('../data/properties.json', import.meta.url), 'utf8'));
for (const p of rows) {
  await sql`
    insert into properties values (
      ${p.id}, ${p.address}, ${p.city}, ${p.state}, ${p.zip}, ${p.property_type},
      ${p.beds}, ${p.baths}, ${p.sqft}, ${p.year_built}, ${p.lot_sqft},
      ${p.list_price}, ${p.arv_estimate}, ${p.repair_estimate},
      ${p.rent_estimate_monthly}, ${p.days_listed}, ${p.status}, ${p.source}
    ) on conflict (id) do nothing`;
}
const [{ count }] = await sql`select count(*)::int as count from properties`;
console.log(`Schema ready. properties table holds ${count} rows.`);
