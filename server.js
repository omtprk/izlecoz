import http from "node:http";
import { readFile } from "node:fs/promises";
import { createHash, randomBytes } from "node:crypto";
import { q, one, hashPassword, checkPassword } from "./db.js";

const PORT = process.env.PORT || 3000;
const ADMIN = (process.env.ADMIN_EMAIL || "").trim().toLowerCase();
const CHUNK = 1024 * 1024;
const MAX_VIDEO = Number(process.env.MAX_VIDEO_MB || 60) * CHUNK;   // tek dosya
const MAX_TOTAL = Number(process.env.MAX_USER_MB || 200) * CHUNK;   // üye başına toplam
const MAX_ALL = Number(process.env.MAX_ALL_MB || 100000) * CHUNK;   // sitedeki tüm videolar
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

class Fail extends Error { constructor(code, msg) { super(msg); this.code = code; } }
const fail = (code, msg) => { throw new Fail(code, msg); };
const str = (v, max) => (typeof v === "string" ? v : "").trim().slice(0, max);
const sha = s => createHash("sha256").update(s).digest("hex");

const SITE = process.env.SITE_URL || `http://localhost:${PORT}/`;
const MAIL_URL = process.env.MAIL_URL || "", MAIL_KEY = process.env.MAIL_KEY || "";
const CATEGORIES = ["Türkçe", "Matematik", "Fen", "Sosyal bilgiler", "Yabancı dil", "Sanat ve müzik", "Teknoloji", "Diğer"];
const MODES = ["practice", "first", "exam"];
const ROLES = ["student", "teacher", "personal"];

/* ---------- e-posta ve bildirim ---------- */
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
// Günlük gönderim sınırı var: şifre ve doğrulama mailleri için yer kalsın diye bilgilendirmeler daha erken durur.
async function mail(to, subject, text, link, label, limit = 90) {
  if (!MAIL_URL) return false;
  const { n } = await one("select count(*)::int as n from mails where created>now()-interval '1 day'");
  if (n >= limit) return false;
  const url = link ? SITE + "#" + link : "";
  const html = `<div style="font:16px/1.5 Arial,sans-serif;color:#1c1a17;max-width:520px;margin:auto"><div style="background:#ffcb2e;padding:16px 22px;font-size:22px;font-weight:bold">İzleçöz</div><div style="padding:22px">${text.split("\n").map(p => `<p>${esc(p)}</p>`).join("")}${url ? `<p><a href="${esc(url)}" style="background:#1c1a17;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;display:inline-block">${esc(label)}</a></p>` : ""}</div></div>`;
  try {
    await q("insert into mails default values");
    const r = await fetch(MAIL_URL, { method: "POST", signal: AbortSignal.timeout(15000), body: JSON.stringify({ key: MAIL_KEY, to, subject, text: text + (url ? `\n\n${label}: ${url}` : ""), html }) });
    const d = await r.json();
    if (!d.ok) throw new Error("reddedildi");
    return true;
  } catch (e) { console.error("E-posta gönderilemedi:", e.message); return false; }
}
const notify = (user, text, link = "") => q("insert into notifications(user_id,text,link) values($1,$2,$3)", [user, text, link]);
async function newToken(user, kind, hours) {
  const { n } = await one("select count(*)::int as n from tokens where user_id=$1 and kind=$2 and created>now()-interval '1 hour'", [user, kind]);
  if (n >= 3) return null;
  const t = randomBytes(32).toString("base64url");
  await q("delete from tokens where expires<now()-interval '1 day'");
  await q("insert into tokens(token,user_id,kind,expires) values($1,$2,$3,now()+$4::int*interval '1 hour')", [sha(t), user, kind, hours]);
  return t;
}
async function useToken(t, kind) {
  const row = await one("delete from tokens where token=$1 and kind=$2 returning user_id, expires>now() as ok", [sha(str(t, 100)), kind]);
  return row?.ok ? row.user_id : fail(400, "Bu bağlantının süresi dolmuş ya da daha önce kullanılmış. Yenisini iste.");
}
async function sendVerify(u, first) {
  const t = await newToken(u.id, "verify", 48);
  if (!t) fail(429, "Kısa sürede çok fazla istedin. Bir saat sonra tekrar dene.");
  return mail(u.email, first ? "İzleçöz'e hoş geldin" : "E-postanı doğrula", `Merhaba ${u.name},\n${first ? `Hesabın hazır. ${u.role === "student" ? "Keşfet sayfasındaki etkinlikleri çözebilir, sınıf kodunla ödevlerine ulaşabilirsin." : "Hemen bir video seçip ilk etkinliğini kurabilirsin."}\n` : ""}E-postanın sana ait olduğunu doğrulamak için düğmeye bas. Bağlantı 48 saat geçerli.\nBu hesabı sen açmadıysan bu maili yok sayabilirsin.`, "/dogrula/" + t, "E-postamı doğrula");
}

/* ---------- öğretmen onayı ---------- */
// Okul adresi (…k12.tr) maili doğrulayınca kendiliğinden onaylanır, diğerleri yöneticiye düşer.
const isSchool = email => /@([a-z0-9-]+\.)+k12\.tr$/.test(email);
async function reviewTeacher(id) {
  const u = await one("select id,name,email,school,branch from users where id=$1 and role='teacher' and teacher_status='pending' and verified", [id]);
  if (!u) return;
  if (isSchool(u.email) || u.email === ADMIN) return setTeacher(u, true);
  const admin = ADMIN && (await one("select id,email from users where email=$1", [ADMIN]));
  if (!admin) return;
  await notify(admin.id, `Öğretmen başvurusu: ${u.name} (${u.school}, ${u.branch})`, "/yonetim");
  await mail(admin.email, "İzleçöz: öğretmen başvurusu", `${u.name} öğretmen hesabı için onay bekliyor.\nOkul: ${u.school}\nBranş: ${u.branch}\nE-posta: ${u.email}`, "/yonetim", "Başvuruyu aç", 80);
}
async function setTeacher(u, ok, reason = "") {
  await q("update users set teacher_status=$1,teacher_note=$2 where id=$3", [ok ? "approved" : "rejected", reason, u.id]);
  const text = ok ? "Öğretmen hesabın onaylandı. Artık sınıf kurup ödev verebilirsin." : "Öğretmen hesabın onaylanmadı." + (reason ? " Sebep: " + reason : "");
  await notify(u.id, text, ok ? "/siniflarim" : "/hesap");
  await mail(u.email, ok ? "Öğretmen hesabın onaylandı" : "Öğretmen başvurun hakkında", `Merhaba ${u.name},\n${text}`, ok ? "/siniflarim" : "/hesap", ok ? "Sınıf kur" : "Hesabıma git", 80);
}
function schoolInfo(b) {
  const school = str(b.school, 120), branch = str(b.branch, 60);
  if (!school || !branch) fail(400, "Okulunu ve branşını yaz.");
  return [school, branch];
}

/* ---------- etkinlik verisi ---------- */
function cleanQuestion(x) {
  x = x && typeof x === "object" ? x : {};
  const type = ["choice", "text", "note"].includes(x.type) ? x.type : "choice";
  const out = {
    id: typeof x.id === "string" && /^[a-z0-9]{4,20}$/.test(x.id) ? x.id : randomBytes(5).toString("hex"),
    type, time: Math.min(86400, Math.max(0, Math.round(Number(x.time) || 0))),
    text: str(x.text, 1000), why: str(x.why, 1000)
  };
  if (type !== "note") out.points = Math.min(100, Math.max(1, Math.round(Number(x.points) || 1)));
  // cevap süresi, saniye; 0 süresiz
  if (type !== "note") { const s = Math.round(Number(x.limit) || 0); out.limit = s > 0 ? Math.min(3600, Math.max(5, s)) : 0; }
  if (type === "choice") {
    out.options = (Array.isArray(x.options) ? x.options : []).slice(0, 8).map(o => str(o, 300));
    out.answer = [...new Set(Array.isArray(x.answer) ? x.answer : [])].filter(i => Number.isInteger(i) && i >= 0 && i < out.options.length).sort((a, b) => a - b);
  }
  if (type === "text") out.accepted = (Array.isArray(x.accepted) ? x.accepted : []).slice(0, 20).map(o => str(o, 200)).filter(Boolean);
  return out;
}
async function cleanActivity(b, userId) {
  const a = {
    title: str(b.title, 150) || "Adsız etkinlik", description: str(b.description, 2000),
    video_type: b.video_type === "file" ? "file" : "youtube", video_ref: str(b.video_ref, 60),
    visibility: ["draft", "class", "link", "public"].includes(b.visibility) ? b.visibility : "draft",
    category: CATEGORIES.includes(b.category) ? b.category : "", allow_download: b.allow_download === true, no_seek: b.no_seek === true,
    questions: (Array.isArray(b.questions) ? b.questions : []).slice(0, 100).map(cleanQuestion).sort((x, y) => x.time - y.time)
  };
  const ids = new Set();
  for (const x of a.questions) { while (ids.has(x.id)) x.id = randomBytes(5).toString("hex"); ids.add(x.id); }
  if (a.video_type === "youtube") { if (!/^[\w-]{11}$/.test(a.video_ref)) a.video_ref = ""; }
  else if (!UUID.test(a.video_ref) || !(await one("select 1 from videos where id=$1 and owner=$2 and ready", [a.video_ref, userId]))) a.video_ref = "";
  if (a.visibility !== "draft") {
    if (!a.video_ref) fail(400, "Yayınlamak için önce video ekle.");
    if (!a.questions.length) fail(400, "Yayınlamak için en az bir soru ekle.");
    a.questions.forEach((x, i) => {
      const at = `${i + 1}. soru: `;
      if (!x.text) fail(400, at + "metin boş.");
      if (x.type === "choice" && (x.options.length < 2 || x.options.some(o => !o))) fail(400, at + "en az iki dolu şık gerekli.");
      if (x.type === "choice" && !x.answer.length) fail(400, at + "doğru şıkkı işaretle.");
      if (x.type === "text" && !x.accepted.length) fail(400, at + "kabul edilen cevabı yaz.");
    });
  }
  return a;
}
// Sınavda ve süreli sorularda metin, soru açılana kadar gönderilmez.
const stub = x => ({ id: x.id, type: x.type, time: x.time, points: x.points, limit: x.limit || 0, hidden: true });
const forSolver = x => ({ id: x.id, limit: x.limit || 0, type: x.type, time: x.time, text: x.text, options: x.options, points: x.points, multi: x.type === "choice" && x.answer.length > 1, ...(x.type === "note" ? { why: x.why } : {}) });
const norm = s => String(s).toLocaleLowerCase("tr").normalize("NFC").replace(/\s+/g, " ").trim().replace(/[.!?,;:]+$/, "");
function isRight(x, v) {
  if (x.type === "note") return true;
  if (x.type === "text") return x.accepted.some(a => norm(a) === norm(v));
  return JSON.stringify(v) === JSON.stringify(x.answer);
}
const reveal = x => (x.type === "choice" ? x.answer.map(i => x.options[i]) : x.type === "text" ? x.accepted : []);
const review = t => t.questions.filter(x => x.type !== "note").map(x => {
  const v = t.answers[x.id]?.v;
  return { id: x.id, text: x.text, points: x.points, right: !!t.answers[x.id]?.ok, correct: reveal(x), why: x.why,
    late: !!t.answers[x.id]?.late, given: v === undefined || v === null ? null : x.type === "choice" ? v.map(i => x.options[i]).join(", ") : v };
});

/* ---------- yardımcılar ---------- */
async function readBody(req) {
  if (!(req.headers["content-type"] || "").startsWith("application/json")) fail(415, "JSON bekleniyor.");
  const parts = []; let size = 0;
  for await (const c of req) { size += c.length; if (size > CHUNK) fail(413, "İstek çok büyük."); parts.push(c); }
  try { const b = JSON.parse(Buffer.concat(parts).toString() || "{}"); return b && typeof b === "object" ? b : {}; }
  catch { fail(400, "Geçersiz veri."); }
}
const tokenOf = req => /^Bearer ([\w-]{20,100})$/.exec(req.headers.authorization || "")?.[1];
async function userOf(req) {
  const t = tokenOf(req);
  if (!t) return null;
  const u = await one("select u.id,u.name,u.email,u.verified,u.notify_mail,u.role,u.teacher_status,u.teacher_note,u.school,u.branch from sessions s join users u on u.id=s.user_id where s.token=$1 and s.expires>now()", [sha(t)]);
  if (!u) return null;
  const admin = !!ADMIN && u.email === ADMIN;
  return { ...u, admin, approved: u.role === "teacher" && (admin || u.teacher_status === "approved"), auto: isSchool(u.email) };
}
async function openSession(id) {
  const t = randomBytes(32).toString("base64url");
  await q("delete from sessions where expires<now()");
  await q("insert into sessions values($1,$2,now()+interval '30 days')", [sha(t), id]);
  return { token: t };
}
const fails = new Map(); // e-posta -> {n, until}
function guard(email) {
  const f = fails.get(email);
  if (f && f.until < Date.now()) fails.delete(email);
  else if (f?.n >= 10) fail(429, "Çok fazla hatalı deneme. 15 dakika sonra tekrar dene.");
}
function missed(email) {
  if (fails.size > 10000) fails.clear();
  fails.set(email, { n: (fails.get(email)?.n || 0) + 1, until: Date.now() + 15 * 60e3 });
}
const password = v => { if (typeof v !== "string" || v.length < 8 || v.length > 200) fail(400, "Şifre en az 8 karakter olmalı."); return v; };
const mustUser = u => u || fail(401, "Önce giriş yapmalısın.");
const mustCreator = u => (mustUser(u).role === "student" ? fail(403, "Öğrenci hesabıyla etkinlik oluşturulamaz.") : u);
const mustTeacher = u => {
  if (mustUser(u).role !== "teacher") fail(403, "Sınıflar yalnızca öğretmen hesapları için.");
  return u.approved ? u : fail(403, "Öğretmen hesabın henüz onaylanmadı.");
};
const assigned = (activity, user) => one("select 1 as x from assignments s join class_members m on m.class_id=s.class_id where s.activity_id=$1 and m.user_id=$2", [activity, user]);
const getActivity = async id => (await one("select a.*, u.name as owner_name, (u.role='teacher' and u.teacher_status='approved') as owner_ok from activities a join users u on u.id=a.owner where a.id=$1", [id])) || fail(404, "Etkinlik bulunamadı.");
async function mine(id, u) { mustUser(u); const a = await getActivity(id); if (a.owner !== u.id) fail(403, "Bu etkinlik sana ait değil."); return a; }
async function visible(id, u) { const a = await getActivity(id); if (a.visibility === "draft" && a.owner !== u?.id) fail(404, "Etkinlik bulunamadı.");
  if (a.owner === u?.id || a.visibility === "public" || u?.admin) return a;
  // Sınıfa özel etkinliği yalnızca ödev verilenler, bağlantıyla açık olanı öğrenci hesapları dışındaki herkes açar.
  if (a.visibility === "class" && !u) fail(401, "Bu etkinlik bir sınıfa özel. Öğrenci hesabınla giriş yap.");
  if ((a.visibility === "class" || u?.role === "student") && !(await assigned(id, u.id))) fail(403, "Bu etkinlik sana ödev olarak verilmemiş.");
  return a;
}
async function getAttempt(id, u) {
  const t = UUID.test(id) && (await one("select * from attempts where id=$1", [id]));
  if (!t || (t.user_id && t.user_id !== u?.id)) fail(404, "Deneme bulunamadı.");
  return t;
}
/* sınav: öğrencinin bu etkinlikteki sınav ödevi ve o ödevdeki tek denemesi */
async function examFor(activity, u) {
  if (u?.role !== "student") return null;
  const e = await one("select s.id,s.round,s.due from assignments s join class_members m on m.class_id=s.class_id where s.activity_id=$1 and m.user_id=$2 and s.mode='exam' order by s.created desc limit 1", [activity, u.id]);
  if (!e) return null;
  const key = `${e.id}:${e.round}:${u.id}`;
  return { key, due: e.due, over: !!e.due && new Date(e.due) < new Date(), attempt: await one("select * from attempts where exam_of=$1", [key]) };
}
const EXAM_KEY = "t.exam_of=s.id::text||':'||s.round||':'||t.user_id::text";
const dropUnusedVideos = owner => q("delete from videos v where owner=$1 and created<now()-interval '1 day' and not exists(select 1 from activities a where a.video_type='file' and a.video_ref=v.id::text)", [owner]);
const fileName = (title, ext) => `attachment; filename="izlecoz.${ext}"; filename*=UTF-8''${encodeURIComponent(title.replace(/[^\p{L}\p{N} _-]/gu, "").trim() || "izlecoz")}.${ext}`;
const cell = v => { let s = String(v ?? ""); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return `"${s.replaceAll('"', '""')}"`; };

/* ---------- uçlar ---------- */
const routes = [];
const on = (method, path, fn) => routes.push({ method, re: new RegExp("^" + path.replace(/:id/g, "([\\w-]+)") + "$"), fn });

on("GET", "/api/me", async ({ u }) => ({ user: u, maxVideoMb: MAX_VIDEO / CHUNK, mailOn: !!MAIL_URL, categories: CATEGORIES,
  unread: u ? (await one("select count(*)::int as n from notifications where user_id=$1 and not seen", [u.id])).n : 0 }));
on("POST", "/api/signup", async ({ b }) => {
  const name = str(b.name, 60), email = str(b.email, 200).toLowerCase();
  if (!name) fail(400, "Adını yaz.");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail(400, "Geçerli bir e-posta yaz.");
  if (!ROLES.includes(b.role)) fail(400, "Hesap türünü seç: öğrenci, öğretmen ya da bireysel.");
  const [school, branch] = b.role === "teacher" ? schoolInfo(b) : ["", ""];
  const pass = await hashPassword(password(b.password));
  const u = await one("insert into users(name,email,pass,role,name_key,school,branch,teacher_status,applied) values($1,$2,$3,$4,$5,$6,$7,$8,case when $4='teacher' then now() end) on conflict do nothing returning id", [name, email, pass, b.role, norm(name), school, branch, b.role === "teacher" ? "pending" : ""]);
  if (!u) fail(409, "Bu e-postayla zaten bir hesap var.");
  await notify(u.id, ...{ student: ["Hoş geldin! Öğretmenin sınıf kodu verdiyse Ödevlerim sayfasından katıl.", "/odevlerim"], teacher: ["Hoş geldin! Öğretmen hesabının onayı için önce e-postanı doğrula.", "/siniflarim"], personal: ["Hoş geldin! İlk etkinliğini kurmak için Etkinliklerim sayfasından başla.", "/etkinliklerim"] }[b.role]);
  await sendVerify({ id: u.id, name, email, role: b.role }, true);
  return openSession(u.id);
});
on("POST", "/api/login", async ({ b }) => {
  const email = str(b.email, 200).toLowerCase();
  guard(email);
  const u = await one("select id,pass from users where email=$1", [email]);
  if (!u || typeof b.password !== "string" || b.password.length > 200 || !(await checkPassword(b.password, u.pass))) { missed(email); fail(401, "E-posta veya şifre yanlış."); }
  fails.delete(email);
  return openSession(u.id);
});
on("POST", "/api/logout", async ({ req }) => {
  await q("delete from sessions where token=$1", [sha(tokenOf(req) || "")]);
  return {};
});
async function confirmPassword(u, pw) {
  mustUser(u); guard(u.email);
  const row = await one("select pass from users where id=$1", [u.id]);
  if (typeof pw !== "string" || pw.length > 200 || !(await checkPassword(pw, row.pass))) { missed(u.email); fail(403, "Mevcut şifre yanlış."); }
}
on("POST", "/api/password", async ({ u, b }) => {
  await confirmPassword(u, b.current);
  await q("update users set pass=$1 where id=$2", [await hashPassword(password(b.password)), u.id]);
  await q("delete from sessions where user_id=$1", [u.id]);
  return openSession(u.id);
});
on("POST", "/api/forgot", async ({ b }) => {
  if (!MAIL_URL) fail(503, "Şifre yenileme maili henüz açık değil. İletişim sayfasından bize yazabilirsin.");
  const u = await one("select id,name,email from users where email=$1", [str(b.email, 200).toLowerCase()]);
  const t = u && (await newToken(u.id, "reset", 1));
  if (t) await mail(u.email, "Şifreni yenile", `Merhaba ${u.name},\nYeni şifre belirlemek için düğmeye bas. Bağlantı 1 saat geçerli ve bir kez kullanılabilir.\nBunu sen istemediysen bir şey yapmana gerek yok, şifren değişmez.`, "/sifre-yenile/" + t, "Yeni şifre belirle", 100);
  return {};
});
on("POST", "/api/reset", async ({ b }) => {
  const pass = await hashPassword(password(b.password)), id = await useToken(b.token, "reset");
  const u = await one("update users set pass=$1,verified=true where id=$2 returning email", [pass, id]);
  await q("delete from sessions where user_id=$1", [id]);
  await q("delete from tokens where user_id=$1 and kind='reset'", [id]);
  fails.delete(u.email);
  await reviewTeacher(id);
  await notify(id, "Şifren yenilendi. Bunu sen yapmadıysan hemen şifreni tekrar değiştir.", "/hesap");
  return openSession(id);
});
on("POST", "/api/verify", async ({ b }) => { await q("update users set verified=true where id=$1", [(b.id = await useToken(b.token, "verify"))]); await reviewTeacher(b.id); return {}; });
on("POST", "/api/resend", async ({ u }) => {
  mustUser(u);
  if (u.verified) fail(400, "E-postan zaten doğrulanmış.");
  if (!(await sendVerify(u, false))) fail(503, "Mail şu an gönderilemedi. Daha sonra tekrar dene.");
  return {};
});
on("POST", "/api/profile", async ({ u, b }) => {
  const name = str(b.name, 60);
  if (!name) fail(400, "Adını yaz.");
  await q("update users set name=$1,notify_mail=$2,name_key=$4 where id=$3", [name, b.notify_mail === true, mustUser(u).id, norm(name)]);
  return {};
});
on("GET", "/api/notifications", ({ u }) => q("select text,link,seen,created from notifications where user_id=$1 order by created desc limit 30", [mustUser(u).id]));
on("POST", "/api/notifications", async ({ u }) => { await q("update notifications set seen=true where user_id=$1", [mustUser(u).id]); return {}; });

/* iletişim, bildirme, yönetim */
async function toAdmin(row, u) {
  const { n } = await one("select count(*)::int as n from messages where created>now()-interval '1 day'");
  if (n >= 100) fail(429, "Bugün çok fazla mesaj geldi. Yarın tekrar dene.");
  await q("insert into messages(user_id,name,email,activity_id,text) values($1,$2,$3,$4,$5)", [u?.id || null, row.name, row.email, row.activity || null, row.text]);
  const admin = ADMIN && (await one("select id,email from users where email=$1", [ADMIN]));
  if (admin) { await notify(admin.id, row.activity ? "Bir etkinlik bildirildi." : `${row.name} mesaj gönderdi.`, "/yonetim"); await mail(admin.email, "İzleçöz: yeni mesaj", `${row.name} (${row.email || "e-posta yok"}):\n${row.text}`, "/yonetim", "Panele git", 50); }
  return {};
}
on("POST", "/api/contact", ({ u, b }) => {
  const row = { name: u?.name || str(b.name, 60), email: u?.email || str(b.email, 200), text: str(b.text, 2000) };
  if (!row.name || !row.text) fail(400, "Adını ve mesajını yaz.");
  return toAdmin(row, u);
});
on("POST", "/api/activities/:id/flag", async ({ u, b, id }) => {
  const a = await visible(id, u), text = str(b.text, 1000);
  if (!text) fail(400, "Sorunun ne olduğunu yaz.");
  return toAdmin({ name: u?.name || "Misafir", email: u?.email || "", activity: a.id, text }, u);
});
const mustAdmin = u => (u?.admin ? u : fail(403, "Bu sayfa yalnızca yönetici için."));
on("GET", "/api/admin", async ({ u }) => {
  mustAdmin(u);
  return { counts: await one("select (select count(*)::int from users) as users,(select count(*)::int from activities) as activities,(select count(*)::int from attempts where finished is not null) as attempts,(select coalesce(sum(size),0)::float8 from videos) as bytes,(select count(*)::int from mails where created>now()-interval '1 day') as mails"),
    messages: await q("select m.id,m.name,m.email,m.text,m.done,m.created,m.activity_id,a.title from messages m left join activities a on a.id=m.activity_id order by m.done,m.created desc limit 100"),
    activities: await q("select a.id,a.title,a.visibility,a.created,u.name as owner_name from activities a join users u on u.id=a.owner where a.visibility<>'draft' order by a.created desc limit 50"),
    users: await q("select id,name,email,role,teacher_status,created from users order by created desc limit 200"),
    teachers: await q("select id,name,email,school,branch,verified,applied from users where role='teacher' and teacher_status='pending' and email<>$1 order by verified desc,applied limit 100", [ADMIN]) };
});
on("POST", "/api/admin/users/:id", async ({ u, b, id }) => {
  mustAdmin(u);
  if (!UUID.test(id) || !ROLES.includes(b.role)) fail(400, "Geçersiz hesap türü.");
  if (b.role !== "teacher" && (await one("select 1 as x from classes where teacher=$1", [id]))) fail(400, "Bu öğretmenin sınıfları var. Önce onları silmesi gerekir.");
  if (b.role !== "student") await q("delete from class_members where user_id=$1", [id]);
  await q("update users set role=$1,teacher_status=$3 where id=$2", [b.role, id, b.role === "teacher" ? "approved" : ""]);
  return {};
});
on("POST", "/api/admin/teachers/:id", async ({ u, b, id }) => {
  mustAdmin(u);
  const t = UUID.test(id) && (await one("select id,name,email,verified from users where id=$1 and role='teacher'", [id]));
  if (!t || t.id === u.id) fail(404, "Öğretmen bulunamadı.");
  await setTeacher(t, b.ok === true, str(b.reason, 300));
  return {};
});
on("POST", "/api/role", async ({ u, b }) => {
  mustUser(u);
  if (u.role === "student" || !["teacher", "personal"].includes(b.role)) fail(403, "Öğrenci hesabının türünü yalnızca yönetici değiştirebilir.");
  if (b.role === "personal" && (await one("select 1 as x from classes where teacher=$1", [u.id]))) fail(400, "Önce sınıflarını silmelisin.");
  if (b.role === "personal") { await q("update users set role='personal',teacher_status='' where id=$1", [u.id]); return {}; }
  if (u.role === "teacher" && u.teacher_status !== "rejected") fail(400, "Başvurun zaten alındı.");
  const [school, branch] = schoolInfo(b);
  const row = await one("update users set role='teacher',teacher_status='pending',teacher_note='',school=$2,branch=$3,applied=now() where id=$1 and (applied is null or applied<now()-interval '1 day') returning id", [u.id, school, branch]);
  if (!row) fail(429, "Günde bir kez başvurabilirsin. Yarın tekrar dene.");
  if (u.admin) await setTeacher(u, true); else await reviewTeacher(u.id);
  return {};
});

/* sınıflar ve ödevler */
const mask = e => e.replace(/^(.{1,2})[^@]*/, "$1***");
async function myClass(id, u) {
  mustTeacher(u);
  return (UUID.test(id) && (await one("select * from classes where id=$1 and teacher=$2", [id, u.id]))) || fail(404, "Sınıf bulunamadı.");
}
const className = b => str(b.name, 60) || fail(400, "Sınıfa bir ad ver.");
async function join(c, student, byTeacher) {
  const { n } = await one("select count(*)::int as n from class_members where class_id=$1", [c.id]);
  if (n >= 200) fail(400, "Bir sınıfta en fazla 200 öğrenci olabilir.");
  const row = await one("insert into class_members(class_id,user_id) values($1,$2) on conflict do nothing returning 1 as x", [c.id, student.id]);
  if (row) await (byTeacher ? notify(student.id, `${byTeacher}, seni “${c.name}” sınıfına ekledi.`, "/odevlerim") : notify(c.teacher, `${student.name}, “${c.name}” sınıfına katıldı.`, "/sinif/" + c.id));
  return !!row;
}
on("GET", "/api/classes", ({ u }) => q("select c.id,c.name,c.code,(select count(*)::int from class_members m where m.class_id=c.id) as students,(select count(*)::int from assignments s where s.class_id=c.id) as homework from classes c where teacher=$1 order by c.name", [mustTeacher(u).id]));
on("POST", "/api/classes", async ({ u, b }) => {
  mustTeacher(u);
  const name = className(b), { n } = await one("select count(*)::int as n from classes where teacher=$1", [u.id]);
  if (n >= 50) fail(400, "En fazla 50 sınıf kurabilirsin.");
  const letters = "ABCDEFGHJKMNPQRSTUVWXYZ23456789", code = [...randomBytes(7)].map(x => letters[x % letters.length]).join("");
  return one("insert into classes(teacher,name,code) values($1,$2,$3) returning id", [u.id, name, code]);
});
on("GET", "/api/classes/:id", async ({ u, id }) => {
  const c = await myClass(id, u);
  await closeExams("class_id", id);
  return { id: c.id, name: c.name, code: c.code,
    members: (await q("select u.id,u.name,u.email from class_members m join users u on u.id=m.user_id where m.class_id=$1 order by u.name", [id])).map(m => ({ ...m, email: mask(m.email) })),
    homework: await q("select s.id,s.activity_id,s.due,s.mode,a.title,a.visibility from assignments s join activities a on a.id=s.activity_id where s.class_id=$1 order by s.created", [id]),
    scores: await q("select t.user_id,t.activity_id,count(t.finished)::int as tries,max(t.score)::int as best,(array_agg(t.score order by t.finished) filter (where t.finished is not null))[1] as first,min(t.finished) as finished,sum(t.away)::int as away from attempts t join assignments s on s.activity_id=t.activity_id and s.class_id=$1 join class_members m on m.user_id=t.user_id and m.class_id=$1 where not t.void and case when s.mode='exam' then t.exam_of=s.id::text||':'||s.round||':'||t.user_id::text else t.finished is not null end group by 1,2", [id]),
    available: await q("select id,title,visibility from activities a where owner=$1 and visibility<>'draft' and not exists(select 1 from assignments s where s.class_id=$2 and s.activity_id=a.id) order by updated desc", [u.id, id]) };
});
on("PUT", "/api/classes/:id", async ({ u, b, id }) => { await myClass(id, u); await q("update classes set name=$1 where id=$2", [className(b), id]); return {}; });
on("DELETE", "/api/classes/:id", async ({ u, id }) => { await myClass(id, u); await q("delete from classes where id=$1", [id]); return {}; });
// Her satır bir ad ya da e-posta. Aynı adda birden çok öğrenci varsa öğretmen seçer.
on("POST", "/api/classes/:id/members", async ({ u, b, id }) => {
  const c = await myClass(id, u), out = { added: [], already: [], missing: [], choose: [] };
  const put = async s => out[(await join(c, s, u.name)) ? "added" : "already"].push(s.name);
  if (b.pick) {
    const s = UUID.test(b.pick) && (await one("select id,name from users where id=$1 and role='student'", [b.pick]));
    if (!s) fail(404, "Öğrenci bulunamadı.");
    await put(s); return out;
  }
  for (const x of await q("select id,name from users where name_key is null")) await q("update users set name_key=$1 where id=$2", [norm(x.name), x.id]);
  const lines = [...new Set((typeof b.lines === "string" ? b.lines : "").split(/[\n,;]+/).map(x => x.trim()).filter(Boolean))].slice(0, 60);
  if (!lines.length) fail(400, "En az bir ad ya da e-posta yaz.");
  for (const line of lines) {
    const found = line.includes("@") ? await q("select id,name,email from users where role='student' and email=$1", [line.toLowerCase()]) : await q("select id,name,email from users where role='student' and name_key=$1 order by created limit 20", [norm(line)]);
    if (!found.length) out.missing.push(line.slice(0, 80));
    else if (found.length === 1) await put(found[0]);
    else out.choose.push({ name: line.slice(0, 80), options: found.map(s => ({ id: s.id, email: mask(s.email) })) });
  }
  return out;
});
on("DELETE", "/api/classes/:id/members/:id", async ({ u, id, id2 }) => { await myClass(id, u); if (UUID.test(id2)) await q("delete from class_members where class_id=$1 and user_id=$2", [id, id2]); return {}; });
on("POST", "/api/classes/:id/homework", async ({ u, b, id }) => {
  const c = await myClass(id, u), a = await mine(str(b.activity, 40), u), mode = MODES.includes(b.mode) ? b.mode : "practice";
  if (a.visibility === "draft") fail(400, "Taslak etkinlik ödev verilemez. Önce yayınla.");
  const due = /^\d{4}-\d\d-\d\d$/.test(b.due) ? new Date(b.due + "T23:59:59+03:00") : null;
  if (due && isNaN(due)) fail(400, "Geçerli bir tarih seç.");
  if (mode === "exam") await examOnly(a, b.restrict);
  const row = await one("insert into assignments(class_id,activity_id,due,mode) values($1,$2,$3,$4) on conflict do nothing returning id", [id, a.id, due ? due.toISOString() : null, mode]);
  if (!row) fail(409, "Bu etkinlik bu sınıfa zaten verilmiş.");
  await q("insert into notifications(user_id,text,link) select user_id,$2,$3 from class_members where class_id=$1", [id, `${mode === "exam" ? "Yeni sınav" : "Yeni ödev"} (${c.name}): ${a.title}`, "/odevlerim"]);
  return row;
});
// Sınavın soruları önceden görülmesin diye etkinlik yalnızca ödev verilen sınıflara açık olmalı.
async function examOnly(a, restrict) {
  if (a.visibility === "class") return;
  if (restrict !== true) fail(409, "Sınav olabilmesi için etkinlik yalnızca ödev verdiğin sınıflara açık olmalı.");
  await q("update activities set visibility='class' where id=$1", [a.id]);
}
on("PUT", "/api/classes/:id/homework/:id", async ({ u, b, id, id2 }) => {
  await myClass(id, u);
  const s = UUID.test(id2) && (await one("select * from assignments where id=$1 and class_id=$2", [id2, id]));
  if (!s || !MODES.includes(b.mode)) fail(404, "Ödev bulunamadı.");
  if (s.mode === b.mode) return {};
  if (b.mode === "exam") await examOnly(await mine(s.activity_id, u), b.restrict);
  await q("update assignments set mode=$1,round=round+$2 where id=$3", [b.mode, b.mode === "exam" ? 1 : 0, id2]);
  return {};
});
on("POST", "/api/classes/:id/again", async ({ u, b, id }) => {
  const c = await myClass(id, u);
  if (!UUID.test(b.user) || !UUID.test(b.homework)) fail(400, "Geçersiz istek.");
  const row = await one(`update attempts t set void=true,exam_of=null from assignments s join activities a on a.id=s.activity_id where s.id=$1 and s.class_id=$2 and t.user_id=$3 and ${EXAM_KEY} returning a.title`, [b.homework, id, b.user]);
  if (!row) fail(404, "Bu öğrencinin sınav denemesi yok.");
  await notify(b.user, `“${row.title}” sınavı için yeniden hak verildi (${c.name}).`, "/odevlerim");
  return {};
});
on("DELETE", "/api/classes/:id/homework/:id", async ({ u, id, id2 }) => { await myClass(id, u); if (UUID.test(id2)) await q("delete from assignments where id=$1 and class_id=$2", [id2, id]); return {}; });
async function closeMine(u) {
  for (const t of await q(`select t.* from attempts t join assignments s on ${EXAM_KEY} where t.user_id=$1 and s.mode='exam' and s.due<now() and t.finished is null and not t.void`, [mustUser(u).id])) await finishAttempt(t, true);
}
on("POST", "/api/join", async ({ u, b }) => {
  if (mustUser(u).role !== "student") fail(403, "Sınıfa yalnızca öğrenci hesapları katılabilir.");
  guard("kod:" + u.id);
  const c = await one("select * from classes where code=$1", [str(b.code, 20).toUpperCase().replace(/\s/g, "")]);
  if (!c) { missed("kod:" + u.id); fail(404, "Bu kodla bir sınıf bulunamadı."); }
  return { name: c.name, joined: await join(c, u) };
});
on("POST", "/api/classes/:id/leave", async ({ u, id }) => { mustUser(u); if (UUID.test(id)) await q("delete from class_members where class_id=$1 and user_id=$2", [id, u.id]); return {}; });
on("GET", "/api/homework", async ({ u }) => (await closeMine(u), {
  classes: await q("select c.id,c.name,t.name as teacher from class_members m join classes c on c.id=m.class_id join users t on t.id=c.teacher where m.user_id=$1 order by c.name", [mustUser(u).id]),
  items: await q(`select s.id,s.activity_id,s.due,s.mode,a.title,jsonb_array_length(a.questions) as question_count,c.name as class_name,
    exists(select 1 from jsonb_array_elements(a.questions) x where coalesce((x->>'limit')::int,0)>0) as timed,r.*
    from assignments s join class_members m on m.class_id=s.class_id and m.user_id=$1 join classes c on c.id=s.class_id join activities a on a.id=s.activity_id
    cross join lateral (select count(t.finished)::int as tries,count(*)::int as started,max(t.score)::int as best,(array_agg(t.score order by t.finished) filter (where t.finished is not null))[1] as first,min(t.finished) as finished
      from attempts t where t.activity_id=a.id and t.user_id=$1 and not t.void and case when s.mode='exam' then t.exam_of=s.id::text||':'||s.round||':'||t.user_id::text else true end) r
    where a.visibility<>'draft' order by s.due nulls last,s.created desc`, [u.id])
}));
on("POST", "/api/admin/messages/:id", async ({ u, id }) => { mustAdmin(u); if (UUID.test(id)) await q("update messages set done=not done where id=$1", [id]); return {}; });

on("POST", "/api/activities/:id/favorite", async ({ u, id }) => {
  mustUser(u); await visible(id, u);
  const off = await one("delete from favorites where user_id=$1 and activity_id=$2 returning 1 as x", [u.id, id]);
  if (!off) await q("insert into favorites values($1,$2) on conflict do nothing", [u.id, id]);
  return { fav: !off };
});
on("POST", "/api/delete-account", async ({ u, b }) => {
  await confirmPassword(u, b.current);
  await q("delete from attempts where user_id=$1", [u.id]);
  await q("delete from users where id=$1", [u.id]);
  return {};
});

const CARD = "a.category,a.id,a.title,a.description,a.video_type,a.video_ref,a.visibility,a.updated,jsonb_array_length(a.questions) as question_count,u.name as owner_name,(u.role='teacher' and u.teacher_status='approved') as owner_ok";
on("GET", "/api/explore", ({ u }) => q(`select ${CARD},(select count(*)::int from attempts t where t.activity_id=a.id and finished is not null) as attempt_count,
  exists(select 1 from favorites f where f.activity_id=a.id and f.user_id=$1::uuid) as fav,
  (select max(score)::int from attempts t where t.activity_id=a.id and t.user_id=$1::uuid and finished is not null and not void) as my_score
  from activities a join users u on u.id=a.owner where visibility='public' order by a.updated desc limit 300`, [u?.id || null]));
on("GET", "/api/mine", ({ u }) => q(`select ${CARD},(select count(*)::int from attempts t where t.activity_id=a.id and finished is not null) as attempt_count from activities a join users u on u.id=a.owner where a.owner=$1 order by a.updated desc`, [mustUser(u).id]));
on("GET", "/api/my-results", ({ u }) => q("select t.id,t.activity_id,t.score,t.points,t.max_points,t.finished,a.title from attempts t join activities a on a.id=t.activity_id where t.user_id=$1 and finished is not null order by finished desc limit 300", [mustUser(u).id]));

const COLS = ["title", "description", "category", "video_type", "video_ref", "visibility", "allow_download", "no_seek", "questions"];
const vals = a => COLS.map(c => (c === "questions" ? JSON.stringify(a[c]) : a[c]));
on("POST", "/api/activities", async ({ u, b }) => {
  const a = await cleanActivity(b, mustCreator(u).id), id = randomBytes(6).toString("base64url");
  await q(`insert into activities(id,owner,${COLS}) values($1,$2,${COLS.map((_, i) => "$" + (i + 3))})`, [id, u.id, ...vals(a)]);
  return { id };
});
on("GET", "/api/activities/:id", async ({ u, id }) => {
  const a = await visible(id, u), owner = a.owner === u?.id, e = owner ? null : await examFor(id, u);
  const my = u && (await one("select count(*)::int as tries,max(score)::int as best from attempts where activity_id=$1 and user_id=$2 and finished is not null and not void", [id, u.id]));
  return { my: my || { tries: 0, best: null }, timed: a.questions.some(x => x.limit), exam: e && { due: e.due, over: e.over, started: !!e.attempt, finished: !!e.attempt?.finished, score: e.attempt?.score ?? null }, id: a.id, title: a.title, description: a.description, category: a.category, owner_name: a.owner_name, owner_ok: a.owner_ok, video_type: a.video_type, video_ref: a.video_ref, visibility: a.visibility,
    allow_download: a.allow_download && !e, no_seek: a.no_seek, question_count: a.questions.length, owner, admin: !!u?.admin, questions: owner ? a.questions : undefined };
});
on("PUT", "/api/activities/:id", async ({ u, b, id }) => {
  mustCreator(u); await mine(id, u);
  const a = await cleanActivity(b, u.id);
  if (a.visibility !== "class" && (await one("select 1 as x from assignments where activity_id=$1 and mode='exam'", [id]))) fail(400, "Bu etkinlik sınav olarak verildi. “Yalnızca ödev verdiğim sınıflar” olarak kalmalı.");
  await q(`update activities set updated=now(),${COLS.map((c, i) => `${c}=$${i + 2}`)} where id=$1`, [id, ...vals(a)]);
  await dropUnusedVideos(u.id);
  return a;
});
on("DELETE", "/api/activities/:id", async ({ u, id }) => {
  const a = await getActivity(id);
  if (a.owner !== mustUser(u).id && !u.admin) fail(403, "Bu etkinlik sana ait değil.");
  await q("delete from activities where id=$1", [id]);
  await dropUnusedVideos(a.owner);
  return {};
});

/* çözme */
on("POST", "/api/activities/:id/start", async ({ u, b, id }) => {
  const a = await visible(id, u), name = u?.name || str(b.name, 60);
  if (!name) fail(400, "Adını yaz.");
  if (!a.questions.length || !a.video_ref) fail(400, "Bu etkinlik henüz hazır değil.");
  const e = a.owner === u?.id ? null : await examFor(id, u);
  if (e?.attempt?.finished) fail(403, "Bu sınavı tamamladın. Tek hakkın vardı.");
  if (e?.over) fail(403, "Bu sınavın süresi doldu.");
  let t = e?.attempt || (await one("insert into attempts(activity_id,user_id,name,questions,exam,exam_of) values($1,$2,$3,$4,$5,$6) on conflict do nothing returning *", [id, u?.id || null, name, JSON.stringify(a.questions), !!e, e?.key || null]));
  t ||= await one("select * from attempts where exam_of=$1", [e.key]);
  return { attempt: t.id, exam: t.exam, done: Object.keys(t.answers), questions: t.questions.map(x => ((t.exam || x.limit) && x.type !== "note" ? stub(x) : forSolver(x))) };
});
const openCheck = t => { if (t.void || t.finished) fail(409, "Bu deneme kapanmış."); };
// Soruyu açar ve süresini başlatır. Yeniden açmak süreyi sıfırlamaz.
on("POST", "/api/attempts/:id/open", async ({ u, b, id }) => {
  const t = await getAttempt(id, u), i = t.questions.findIndex(y => y.id === b.question), x = t.questions[i] || fail(404, "Soru bulunamadı.");
  openCheck(t);
  if (t.exam && t.questions.slice(0, i).some(y => !t.answers[y.id])) fail(409, "Önce önceki soruyu cevapla.");
  const row = await one("update attempts set opened=jsonb_build_object($2::text,$3::float8)||opened where id=$1 returning opened", [id, x.id, Date.now()]);
  return { ...forSolver(x), left: x.limit ? Math.max(0, x.limit - (Date.now() - row.opened[x.id]) / 1000) : null };
});
on("POST", "/api/attempts/:id/away", async ({ u, id }) => { const t = await getAttempt(id, u); if (t.exam && !t.finished) await q("update attempts set away=away+1 where id=$1", [id]); return {}; });
on("POST", "/api/attempts/:id/answer", async ({ u, b, id }) => {
  const t = await getAttempt(id, u), x = t.questions.find(y => y.id === b.question) || fail(404, "Soru bulunamadı.");
  openCheck(t);
  if ((x.limit || t.exam) && x.type !== "note" && !t.opened[x.id]) fail(400, "Önce soruyu aç.");
  // İnternet gecikmesi için 3 saniye pay
  const late = !!x.limit && Date.now() > t.opened[x.id] + (x.limit + 3) * 1000, empty = late || (!!x.limit && b.timeout === true);
  let v = null;
  if (x.type === "text") { v = str(b.value, 500); if (!v && !empty) fail(400, "Bir cevap yaz."); }
  if (x.type === "choice") {
    v = [...new Set(Array.isArray(b.value) ? b.value : [])].filter(i => Number.isInteger(i) && x.options[i] !== undefined).sort((m, n) => m - n);
    if (!v.length && !empty) fail(400, "Bir şık seç.");
  }
  if (late || (x.type !== "note" && !v.length)) v = null;
  const ok = v === null && x.type !== "note" ? false : isRight(x, v);
  const done = await one("update attempts set answers=answers||$2::jsonb where id=$1 and finished is null and not jsonb_exists(answers,$3) returning id", [id, JSON.stringify({ [x.id]: { v, ok, ...(v === null && x.type !== "note" ? { late: true } : {}) } }), x.id]);
  if (!done) fail(409, "Bu soru zaten cevaplandı.");
  if (t.exam) return { exam: true, late: v === null && x.type !== "note" };
  return { ok, late: v === null && x.type !== "note", answer: x.answer || [], correct: reveal(x), why: x.why };
});
on("POST", "/api/attempts/:id/finish", async ({ u, id }) => {
  const t = await getAttempt(id, u);
  if (t.void) fail(409, "Bu deneme kapanmış.");
  if (t.exam && !t.finished && t.questions.some(x => !t.answers[x.id])) fail(400, "Önce bütün soruları cevapla.");
  return finishAttempt(t);
});
async function finishAttempt(t, quiet) {
  const id = t.id, graded = t.questions.filter(x => x.type !== "note");
  const max = graded.reduce((s, x) => s + x.points, 0), pts = graded.reduce((s, x) => s + (t.answers[x.id]?.ok ? x.points : 0), 0);
  const score = max ? Math.round((100 * pts) / max) : 100;
  const first = await one("update attempts set finished=now(),points=$2,max_points=$3,score=$4 where id=$1 and finished is null returning 1 as x", [id, pts, max, score]);
  const o = first && (await one("select u.id,u.email,u.verified,u.notify_mail,a.title from activities a join users u on u.id=a.owner where a.id=$1", [t.activity_id]));
  if (o && !quiet && o.id !== t.user_id) {
    const cls = t.user_id ? await q("select c.name from class_members m join classes c on c.id=m.class_id where m.user_id=$1 and c.teacher=$2 order by c.name", [t.user_id, o.id]) : [];
    const text = `${t.name}${cls.length ? ` (${cls.map(c => c.name).join(", ")})` : ""}, “${o.title}” etkinliğini bitirdi: ${score} puan.`, link = "/rapor/" + t.activity_id;
    await notify(o.id, text, link);
    if (o.verified && o.notify_mail) await mail(o.email, "Yeni sonuç geldi", text, link, "Raporu aç", 50);
  }
  return { score, points: pts, max_points: max, exam: t.exam, review: t.exam ? [] : review(t) };
}
// Son günü geçen sınavlarda yarım kalanları cevaplandığı kadarıyla kapatır.
async function closeExams(column, value) {
  for (const t of await q(`select t.* from assignments s join attempts t on ${EXAM_KEY} where s.${column}=$1 and s.mode='exam' and s.due<now() and t.finished is null and not t.void`, [value])) await finishAttempt(t, true);
}
on("DELETE", "/api/attempts/:id", async ({ u, id }) => {
  const t = UUID.test(id) && (await one("select activity_id from attempts where id=$1", [id]));
  if (!t) fail(404, "Deneme bulunamadı.");
  await mine(t.activity_id, u);
  await q("delete from attempts where id=$1", [id]);
  return {};
});

/* rapor ve indirmeler */
// classes: çözen kişi etkinlik sahibinin hangi sınıflarındaysa onların adları
const finishedOf = id => q("select t.*,coalesce((select jsonb_agg(c.name order by c.name) from class_members m join classes c on c.id=m.class_id where m.user_id=t.user_id and c.teacher=a.owner),'[]'::jsonb) as classes from attempts t join activities a on a.id=t.activity_id where t.activity_id=$1 and t.finished is not null order by t.finished desc", [id]);
on("GET", "/api/activities/:id/report", async ({ u, id }) => {
  await mine(id, u); await closeExams("activity_id", id);
  const a = await mine(id, u), all = await finishedOf(id);
  const stats = a.questions.filter(x => x.type !== "note").map(x => {
    const got = all.filter(t => t.answers[x.id]);
    return { text: x.text, answered: got.length, right: got.filter(t => t.answers[x.id].ok).length };
  });
  return { title: a.title, stats, attempts: all.map(t => ({ id: t.id, name: t.name, classes: t.classes, exam: t.exam, void: t.void, away: t.away, guest: !t.user_id, score: t.score, points: t.points, max_points: t.max_points, started: t.started, finished: t.finished, review: review(t) })) };
});
on("GET", "/api/activities/:id/results.csv", async ({ res, u, id }) => {
  const a = await mine(id, u), all = await finishedOf(id), qs = a.questions.filter(x => x.type !== "note");
  const rows = [["Ad", "Sınıf", "Üye mi", "Puan (100)", "Alınan", "Toplam", "Bitiş", ...qs.map((x, i) => `${i + 1}. ${x.text}`)]];
  for (const t of all) rows.push([t.name, t.classes.join(", "), t.user_id ? "Evet" : "Misafir", t.score, t.points, t.max_points, new Date(t.finished).toLocaleString("tr-TR", { timeZone: "Europe/Istanbul" }), ...qs.map(x => (t.answers[x.id] ? (t.answers[x.id].ok ? "Doğru" : "Yanlış") : "-"))]);
  res.writeHead(200, { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": fileName(a.title + " sonuçlar", "csv") });
  res.end("\uFEFF" + rows.map(r => r.map(cell).join(";")).join("\r\n"));
});
on("GET", "/api/activities/:id/export.json", async ({ res, u, id }) => {
  const a = await mine(id, u);
  res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Content-Disposition": fileName(a.title, "json") });
  res.end(JSON.stringify({ izlecoz: 1, ...Object.fromEntries(COLS.map(c => [c, a[c]])) }, null, 2));
});
on("GET", "/api/activities/:id/paper", async ({ u, id }) => {
  const a = await visible(id, u), owner = a.owner === u?.id;
  if (!owner && (!a.allow_download || (await examFor(id, u)))) fail(403, "Bu etkinlikte indirme kapalı.");
  return { title: a.title, description: a.description, owner, questions: a.questions.filter(x => x.type !== "note").map(x => ({ ...forSolver(x), correct: owner ? reveal(x) : undefined })) };
});

/* video dosyaları */
on("PUT", "/api/videos", async ({ req, u }) => {
  mustCreator(u);
  let name; try { name = str(decodeURIComponent(req.headers["x-file-name"] || ""), 150); } catch { name = ""; }
  const size = Number(req.headers["x-size"] || req.headers["content-length"]) || 0;
  if (size > MAX_VIDEO) fail(413, `Video en fazla ${MAX_VIDEO / CHUNK} MB olabilir.`);
  await dropUnusedVideos(u.id);
  const { used } = await one("select coalesce(sum(size),0)::int as used from videos where owner=$1", [u.id]);
  if (used + size > MAX_TOTAL) fail(413, `Toplam ${MAX_TOTAL / CHUNK} MB video sınırın doldu.`);
  const { all } = await one("select coalesce(sum(size),0)::float8 as all from videos");
  if (all + size > MAX_ALL) fail(413, "Sitenin video alanı doldu. YouTube bağlantısı kullanabilirsin.");
  let id, n = 0, total = 0, buf = Buffer.alloc(0);
  const push = async part => { await q("insert into video_chunks values($1,$2,$3)", [id, n++, part]); };
  try {
    for await (const c of req) {
      total += c.length;
      if (total > MAX_VIDEO || used + total > MAX_TOTAL) fail(413, "Video çok büyük.");
      buf = Buffer.concat([buf, c]);
      if (!id && buf.length >= 12) {
        const mime = buf.toString("latin1", 4, 8) === "ftyp" ? "video/mp4" : buf.readUInt32BE(0) === 0x1a45dfa3 ? "video/webm" : fail(415, "Yalnızca MP4 veya WebM video yüklenebilir.");
        id = (await one("insert into videos(owner,name,mime) values($1,$2,$3) returning id", [u.id, name || "video", mime])).id;
      }
      while (id && buf.length >= CHUNK) { await push(buf.subarray(0, CHUNK)); buf = buf.subarray(CHUNK); }
    }
    if (!id) fail(400, "Dosya boş.");
    if (buf.length) await push(buf);
    await q("update videos set size=$2,ready=true where id=$1", [id, total]);
    return { id, name };
  } catch (e) { if (id) await q("delete from videos where id=$1", [id]); throw e; }
});
on("GET", "/video/:id", async ({ req, res, u, id, url }) => {
  const v = UUID.test(id) && (await one("select * from videos where id=$1 and ready", [id]));
  if (!v) fail(404, "Video bulunamadı.");
  const save = url.searchParams.has("indir");
  // Adres tahmin edilemez ve <video> etiketi oturum gönderemez; oynatmak için adres yeterli, indirmek için izin gerekir.
  if (save && v.owner !== u?.id && !(await one("select 1 from activities where video_type='file' and video_ref=$1 and visibility<>'draft' and allow_download", [id]))) fail(403, "Bu videoyu indirme iznin yok.");
  const head = { "Content-Type": v.mime, "Accept-Ranges": "bytes", "Cache-Control": "private, max-age=3600" };
  if (save) head["Content-Disposition"] = fileName(v.name.replace(/\.\w+$/, ""), v.mime.slice(6));
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || "");
  let from = 0, to = v.size - 1;
  if (m && (m[1] || m[2])) {
    if (m[1]) { from = +m[1]; if (m[2]) to = Math.min(to, +m[2]); } else from = Math.max(0, v.size - +m[2]);
    if (from > to) { res.writeHead(416, { "Content-Range": `bytes */${v.size}` }); return res.end(); }
    head["Content-Range"] = `bytes ${from}-${to}/${v.size}`;
  }
  res.writeHead(m ? 206 : 200, { ...head, "Content-Length": to - from + 1 });
  for (let n = Math.floor(from / CHUNK); n * CHUNK <= to && !res.destroyed; n++) {
    const row = await one("select data from video_chunks where video_id=$1 and n=$2", [id, n]);
    if (!row) return res.destroy();
    const part = Buffer.from(row.data).subarray(Math.max(0, from - n * CHUNK), to - n * CHUNK + 1);
    if (!res.write(part)) await new Promise(r => { const go = () => { res.off("drain", go); res.off("close", go); r(); }; res.on("drain", go); res.on("close", go); });
  }
  res.end();
});

if (ADMIN) await q("update users set teacher_status='approved' where email=$1 and role='teacher'", [ADMIN]);

/* ---------- sunucu ---------- */
const FILES = { "/": ["index.html", "text/html"], "/app.js": ["app.js", "text/javascript"], "/style.css": ["style.css", "text/css"], "/ornek-karagoz.json": ["ornek-karagoz.json", "application/json"] };
const CSP = "default-src 'self'; script-src 'self' https://www.youtube.com; frame-src https://www.youtube.com; img-src 'self' data: https://i.ytimg.com; style-src 'self' 'unsafe-inline'; base-uri 'none'; form-action 'self'; frame-ancestors 'self'";

export const server = http.createServer(async (req, res) => {
  res.setHeader("Content-Security-Policy", CSP);
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  // Oturum çerezle değil Authorization başlığıyla taşınır; bu yüzden her kaynağa açık olması güvenlidir.
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Expose-Headers", "Content-Disposition");
  if (req.method === "OPTIONS") {
    res.writeHead(204, { "Access-Control-Allow-Methods": "GET,POST,PUT,DELETE", "Access-Control-Allow-Headers": "Authorization,Content-Type,X-File-Name", "Access-Control-Max-Age": "86400" });
    return res.end();
  }
  const json = (code, data) => { res.writeHead(code, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }); res.end(JSON.stringify(data)); };
  try {
    const url = new URL(req.url, "http://x");
    const file = !process.env.NEON_BRANCH_ID && req.method === "GET" && Object.hasOwn(FILES, url.pathname) && FILES[url.pathname];
    if (file) {
      const body = await readFile(new URL("./docs/" + file[0], import.meta.url));
      res.writeHead(200, { "Content-Type": file[1] + "; charset=utf-8", "Cache-Control": "no-cache" });
      return res.end(body);
    }
    for (const r of routes) {
      const m = r.method === req.method && r.re.exec(url.pathname);
      if (!m) continue;
      const b = req.method === "POST" || (req.method === "PUT" && url.pathname !== "/api/videos") ? await readBody(req) : {};
      const out = await r.fn({ req, res, url, b, id: m[1], id2: m[2], u: await userOf(req) });
      if (!res.headersSent) json(200, out);
      return;
    }
    fail(404, "Sayfa bulunamadı.");
  } catch (e) {
    if (!(e instanceof Fail)) console.error(e);
    if (res.headersSent) return res.destroy();
    if (!req.complete) res.setHeader("Connection", "close");
    json(e.code >= 400 && e instanceof Fail ? e.code : 500, { error: e instanceof Fail ? e.message : "Sunucuda bir hata oldu. Tekrar dene." });
  }
});
if (!process.env.NEON_BRANCH_ID) server.listen(PORT, () => console.log(`İzleçöz hazır: http://localhost:${PORT}`));
