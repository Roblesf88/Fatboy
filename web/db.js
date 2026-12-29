// Pedidos y sucursales en PostgreSQL (DATABASE_URL).

import pg from 'pg';

const SCHEMA = `
create table if not exists branches (
  slug text primary key,
  name text not null default '',
  address text not null default '',
  files jsonb not null default '{}',
  menu text,
  menu_tag text,
  until timestamptz,
  seen_at timestamptz,
  counter int not null default 0,
  order_reset text
);
create table if not exists orders (
  id text primary key,
  token text not null unique,
  branch text not null references branches(slug),
  status text not null default 'pending',
  items jsonb not null,
  record jsonb not null,
  total int not null,
  pay_url text,
  payment_id text,
  number text,
  created_at timestamptz not null default now(),
  paid_at timestamptz
);
create index if not exists orders_branch on orders (branch, created_at);
create index if not exists orders_pending on orders (created_at) where status = 'pending';
`;

export function createDb(url = process.env.DATABASE_URL, ca = process.env.DATABASE_CA) {
  if (!ca?.includes('BEGIN CERTIFICATE')) ca = undefined;
  const target = new URL(url);
  const local = ['127.0.0.1', 'localhost'].includes(target.hostname);
  // sslmode en la dirección pisa la configuración de abajo.
  target.searchParams.delete('sslmode');
  const pool = new pg.Pool({
    connectionString: target.href,
    ssl: local ? false : ca ? { ca } : { rejectUnauthorized: false },
    max: 5,
    connectionTimeoutMillis: 8000,
  });
  pool.on('error', (err) => console.error('base de datos:', err.message));
  return {
    query: (text, values) => pool.query(text, values),
    one: async (text, values) => (await pool.query(text, values)).rows[0] ?? null,
    async tx(fn) {
      const client = await pool.connect();
      try {
        await client.query('begin');
        const out = await fn(client);
        await client.query('commit');
        return out;
      } catch (err) {
        await client.query('rollback').catch(() => {});
        throw err;
      } finally {
        client.release();
      }
    },
    migrate: () => pool.query(SCHEMA),
    close: () => pool.end(),
  };
}
