// Veritabanı: DATABASE_URL varsa gerçek Postgres, yoksa ./veri klasöründe yerel Postgres (PGlite).
import { randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const scrypt = promisify(scryptCb);
let client;
if (process.env.DATABASE_URL) {
  const { default: pg } = await import("pg");
  client = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 5 });
  client.on("error", e => console.error("Veritabanı bağlantısı:", e.message));
} else {
  const { PGlite } = await import("@electric-sql/pglite");
  client = await PGlite.create(process.env.DATA_DIR || "./veri");
}

export const q = async (sql, params = []) => (await client.query(sql, params)).rows;
export const one = async (sql, params) => (await q(sql, params))[0];

const SCHEMA = [
  `create table if not exists users(
    id uuid primary key default gen_random_uuid(), name text not null, email text not null unique,
    pass text not null, created timestamptz not null default now())`,
  `create table if not exists sessions(
    token text primary key, user_id uuid not null references users on delete cascade, expires timestamptz not null)`,
  `create table if not exists videos(
    id uuid primary key default gen_random_uuid(), owner uuid not null references users on delete cascade,
    name text not null, mime text not null, size int not null default 0, ready boolean not null default false,
    created timestamptz not null default now())`,
  `create table if not exists video_chunks(
    video_id uuid not null references videos on delete cascade, n int not null, data bytea not null, primary key(video_id, n))`,
  `create table if not exists activities(
    id text primary key, owner uuid not null references users on delete cascade,
    title text not null, description text not null, video_type text not null, video_ref text not null,
    visibility text not null, allow_download boolean not null, no_seek boolean not null, questions jsonb not null,
    created timestamptz not null default now(), updated timestamptz not null default now())`,
  `create table if not exists attempts(
    id uuid primary key default gen_random_uuid(), activity_id text not null references activities on delete cascade,
    user_id uuid references users on delete set null, name text not null, questions jsonb not null,
    answers jsonb not null default '{}', points real, max_points real, score int,
    started timestamptz not null default now(), finished timestamptz)`,
  `create index if not exists attempts_activity on attempts(activity_id)`,
  `create index if not exists activities_owner on activities(owner)`
];
for (const s of SCHEMA) await client.query(s);

export async function hashPassword(pw) {
  const salt = randomBytes(16);
  return salt.toString("hex") + ":" + (await scrypt(pw, salt, 64)).toString("hex");
}
export async function checkPassword(pw, stored) {
  const [salt, hash] = stored.split(":").map(x => Buffer.from(x, "hex"));
  return timingSafeEqual(hash, await scrypt(pw, salt, 64));
}
export const close = () => (client.end ? client.end() : client.close());
