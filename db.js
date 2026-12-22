// Veritabanı: DATABASE_URL varsa gerçek Postgres, Neon adresiyse HTTPS üzerinden bağlanır; yoksa ./veri klasöründe yerel Postgres (PGlite).
import { randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const scrypt = promisify(scryptCb);
let client;
const URL_ = process.env.DATABASE_URL || "";
if (URL_.includes(".neon.tech")) client = neonHttp(URL_);
else if (URL_) {
  const { default: pg } = await import("pg");
  client = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 5 });
  client.on("error", e => console.error("Veritabanı bağlantısı:", e.message));
} else {
  const { PGlite } = await import("@electric-sql/pglite");
  client = await PGlite.create(process.env.DATA_DIR || "./veri");
}

// Neon'un HTTPS sorgu ucu: ek paket gerektirmez.
function neonHttp(conn) {
  const host = new URL(conn).hostname.replace(/^[^.]+\./, "api.");
  const send = v => (v === null || v === undefined ? null : Buffer.isBuffer(v) ? "\\x" + v.toString("hex") : String(v));
  const read = (type, v) => {
    if (v === null) return null;
    if (type === 16) return v === "t" || v === true;
    if ([20, 21, 23, 700, 701].includes(type)) return Number(v);
    if (type === 114 || type === 3802) return JSON.parse(v);
    if (type === 17) return Buffer.from(v.slice(2), "hex");
    if (type === 1184) return new Date(v.replace(" ", "T").replace(/([+-]\d\d)$/, "$1:00"));
    return v;
  };
  return {
    async query(query, params = []) {
      const r = await fetch(`https://${host}/sql`, { method: "POST", body: JSON.stringify({ query, params: params.map(send) }),
        headers: { "Content-Type": "application/json", "Neon-Connection-String": conn, "Neon-Raw-Text-Output": "true", "Neon-Array-Mode": "true" } });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error("Veritabanı: " + (d.message || r.status));
      return { rows: d.rows.map(row => Object.fromEntries(row.map((v, i) => [d.fields[i].name, read(d.fields[i].dataTypeID, v)]))) };
    },
    close: async () => {}
  };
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
  `alter table users add column if not exists verified boolean not null default false,
    add column if not exists notify_mail boolean not null default false`,
  `alter table activities add column if not exists category text not null default ''`,
  `create table if not exists tokens(token text primary key, user_id uuid not null references users on delete cascade,
    kind text not null, expires timestamptz not null, created timestamptz not null default now())`,
  `create table if not exists notifications(id uuid primary key default gen_random_uuid(), user_id uuid not null references users on delete cascade,
    text text not null, link text not null default '', seen boolean not null default false, created timestamptz not null default now())`,
  `create table if not exists favorites(user_id uuid not null references users on delete cascade,
    activity_id text not null references activities on delete cascade, primary key(user_id, activity_id))`,
  `create table if not exists messages(id uuid primary key default gen_random_uuid(), user_id uuid references users on delete cascade,
    name text not null, email text not null, activity_id text references activities on delete cascade, text text not null,
    done boolean not null default false, created timestamptz not null default now())`,
  `create table if not exists mails(created timestamptz not null default now())`,
  `alter table users add column if not exists role text not null default 'personal',
    add column if not exists name_key text`,
  `create table if not exists classes(id uuid primary key default gen_random_uuid(), teacher uuid not null references users on delete cascade,
    name text not null, code text not null unique, created timestamptz not null default now())`,
  `create table if not exists class_members(class_id uuid not null references classes on delete cascade,
    user_id uuid not null references users on delete cascade, added timestamptz not null default now(), primary key(class_id, user_id))`,
  `create table if not exists assignments(id uuid primary key default gen_random_uuid(), class_id uuid not null references classes on delete cascade,
    activity_id text not null references activities on delete cascade, due timestamptz, created timestamptz not null default now(), unique(class_id, activity_id))`,
  // teacher_status: '' (öğretmen değil), pending, approved, rejected
  `alter table users add column if not exists teacher_status text not null default '',
    add column if not exists school text not null default '', add column if not exists branch text not null default '',
    add column if not exists teacher_note text not null default '', add column if not exists applied timestamptz`,
  `update users set teacher_status='pending' where role='teacher' and teacher_status=''`,
  // mode: practice (en yüksek puan), first (ilk puan), exam (tek hak). round: sınav yeniden başlatılınca artar.
  `alter table assignments add column if not exists mode text not null default 'practice', add column if not exists round int not null default 1`,
  // exam_of: sınav denemesinin benzersiz anahtarı; void: öğretmen yeniden hak verdi, sayılmaz
  `alter table attempts add column if not exists exam_of text unique, add column if not exists exam boolean not null default false,
    add column if not exists void boolean not null default false, add column if not exists opened jsonb not null default '{}',
    add column if not exists away int not null default 0`,
  `create index if not exists attempts_user on attempts(user_id, activity_id)`,
  `create index if not exists members_user on class_members(user_id)`,
  `create index if not exists assignments_activity on assignments(activity_id)`,
  `create index if not exists users_name on users(name_key)`,
  `create index if not exists notifications_user on notifications(user_id, created)`,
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
