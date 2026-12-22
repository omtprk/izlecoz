/* ---------- temel ---------- */
const $ = id => document.getElementById(id);
const app = $("app");
const API = location.hostname.endsWith("github.io") ? "https://br-late-tooth-bhf2p12s-durak.compute.c-10.eu-central-1.aws.neon.tech" : ""; // canlı sitede sunucu adresi
let token = null;
try { token = localStorage.getItem("izlecoz"); } catch {}
function setToken(t) { token = t; try { t ? localStorage.setItem("izlecoz", t) : localStorage.removeItem("izlecoz"); } catch {} }
const auth_ = () => (token ? { Authorization: "Bearer " + token } : {});
let me = null, unread = 0, mailOn = false, categories = [], lastMe = 0, maxMb = 60, leave = null, dirty = false, view = 0;

function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k in el && k !== "list" && k !== "style") el[k] = v;
    else el.setAttribute(k, v === true ? "" : v);
  }
  el.append(...kids.flat(9).filter(x => x !== null && x !== undefined && x !== false));
  return el;
}
async function api(method, path, body) {
  const asked = view;
  let r;
  try { r = await fetch(API + "/api" + path, { method, headers: { ...auth_(), ...(body ? { "Content-Type": "application/json" } : {}) }, body: body && JSON.stringify(body) }); }
  catch { throw new Error("Sunucuya ulaşılamadı. Bağlantını kontrol et."); }
  const d = await r.json().catch(() => ({}));
  if (method === "GET" && path !== "/me" && asked !== view) return new Promise(() => {}); // sayfa değişti: eski cevabı çizme
  if (!r.ok) throw new Error(d.error || "Bir hata oldu.");
  return d;
}
async function save(path) {
  const r = await fetch(API + path, { headers: auth_() });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || "İndirilemedi.");
  const name = /filename\*=UTF-8''(.+)$/.exec(r.headers.get("Content-Disposition") || "")?.[1], url = URL.createObjectURL(await r.blob());
  const a = h("a", { href: url, download: name ? decodeURIComponent(name) : "izlecoz" });
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000);
}
const saver = (path, text, cls = "") => h("button", { type: "button", className: cls, onclick: run(() => save(path)) }, text);
let toastTimer;
function toast(t) { $("toast").textContent = t; $("toast").className = "on"; clearTimeout(toastTimer); toastTimer = setTimeout(() => ($("toast").className = ""), 3500); }
const run = fn => async e => { e?.preventDefault?.(); const b = e?.submitter || (e?.currentTarget?.tagName === "BUTTON" ? e.currentTarget : null); if (b) b.disabled = true; try { await fn(e); } catch (x) { toast(x.message); } finally { if (b) b.disabled = false; } };
const go = p => { if (location.hash === "#" + p) route(); else location.hash = p; };
const mmss = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const date = d => new Date(d).toLocaleString("tr-TR", { dateStyle: "medium", timeStyle: "short" });
const link = (href, text, cls = "btn") => h("a", { href, className: cls }, text);
const field = (text, input) => h("label", null, text, input);
const check = (text, checked, set) => h("label", { className: "check" }, h("input", { type: "checkbox", checked, onchange: e => set(e.target.checked) }), h("span", null, text));
const shareUrl = id => `${location.origin}${location.pathname}#/e/${id}`;
async function copy(text) { try { await navigator.clipboard.writeText(text); toast("Bağlantı kopyalandı."); } catch { modal("Bağlantıyı kopyala", h("input", { value: text, readOnly: true, onfocus: e => e.target.select() })); } }
/* açılır pencere: basılan düğmenin değerini verir, kapatılırsa undefined */
function modal(title, body, actions = [["Tamam", true, "main"]]) {
  return new Promise(ok => {
    const d = h("dialog", { "aria-label": title }, h("h2", null, title), body, h("div", { className: "row" }, actions.map(([text, value, cls]) => h("button", { type: "button", className: cls || "", onclick: () => { ok(value); d.close(); } }, text))));
    d.addEventListener("close", () => { ok(undefined); d.remove(); });
    d.addEventListener("click", e => { if (e.target === d) d.close(); });
    document.body.append(d); d.showModal();
  });
}
const sure = (title, text, yes = "Sil") => modal(title, h("p", null, text), [["Vazgeç", false], [yes, true, "danger"]]);
async function askText(title, label, send = "Gönder") {
  const t = h("textarea", { maxLength: 1000 });
  return (await modal(title, field(label, t), [["Vazgeç", false], [send, true, "main"]])) ? t.value.trim() : "";
}
async function bell() {
  const l = await api("GET", "/notifications");
  const d = modal("Bildirimler", l.length ? h("div", null, l.map(n => h(n.link ? "a" : "div", { className: "note" + (n.seen ? "" : " new"), href: n.link ? "#" + n.link : null, onclick: e => e.currentTarget.closest("dialog").close() }, n.text, h("div", { className: "soft" }, date(n.created))))) : h("p", null, "Henüz bildirimin yok. Biri etkinliğini bitirince burada görürsün."), [["Kapat", true]]);
  if (unread) { await api("POST", "/notifications", {}); unread = 0; nav(); }
  await d;
}
const HOME = () => (me?.role === "student" ? "/odevlerim" : "/etkinliklerim");
const ROLE = { student: "Öğrenci", teacher: "Öğretmen", personal: "Bireysel" };
const MODE = { practice: ["Alıştırma", "Sınırsız çözer, en yüksek puan geçerli"], first: ["İlk puan geçerli", "Sınırsız çözer, ilk puanı sayılır"], exam: ["Sınav", "Tek hak, doğru cevaplar gösterilmez"] };
const modePick = (value, onchange, short) => h("select", { name: "mode", onchange }, Object.entries(MODE).map(([v, [t, d]]) => h("option", { value: v, selected: v === value }, short ? t : `${t}: ${d}`)));
const solved = score => h("span", { className: "tag on" }, `✓ Çözüldü · ${score} puan`);
const askRestrict = () => sure("Etkinlik sınıfa özel olsun mu?", "Sınav sorularını kimse önceden görmesin diye bu etkinlik yalnızca ödev verdiğin sınıflara açık olacak. Keşfet'ten kalkar, bağlantıyla açılmaz.", "Sınıfa özel yap");
const VIS = { draft: "Taslak", class: "Sınıfa özel", link: "Bağlantıyla açık", public: "Herkese açık" };

function nav() {
  const now = location.hash.slice(1) || "/", a = (p, t) => h("a", { href: "#" + p, "aria-current": now === p ? "page" : null }, t);
  $("bar").replaceChildren(h("div", null, h("a", { className: "brand", href: "#/" }, "İzleçöz"), a("/kesfet", "Keşfet"),
    me ? [me.role === "student" ? a("/odevlerim", "Ödevlerim") : a("/etkinliklerim", "Etkinliklerim"), me.role === "teacher" && a("/siniflarim", "Sınıflarım"), a("/sonuclarim", "Sonuçlarım"), h("button", { type: "button", className: "bell", onclick: run(bell) }, "Bildirimler", unread > 0 && h("i", null, unread)), a("/hesap", "Hesabım")] : [a("/giris", "Giriş yap"), a("/kayit", "Üye ol")]));
}

/* ---------- oynatıcı ---------- */
let ytReady;
function loadYT() {
  return (ytReady ||= new Promise((ok, no) => {
    window.onYouTubeIframeAPIReady = () => ok();
    document.head.append(h("script", { src: "https://www.youtube.com/iframe_api", onerror: () => { ytReady = null; no(new Error("yt")); } }));
  }));
}
/* YouTube ile yüklenen dosyayı aynı arayüzde toplar */
async function makePlayer(box, type, ref, { onEnd = () => {}, onPlay = () => {} } = {}) {
  if (type === "file") {
    const v = h("video", { src: API + "/video/" + ref, controls: true, playsInline: true, preload: "metadata", controlsList: "nofullscreen nodownload", onended: onEnd, onplay: onPlay });
    box.replaceChildren(v);
    await new Promise((ok, no) => { v.onloadedmetadata = ok; v.onerror = () => no(new Error("video")); });
    return { time: () => v.currentTime, length: () => (isFinite(v.duration) ? v.duration : 0), play: () => v.play().catch(() => {}), pause: () => v.pause(), seek: t => (v.currentTime = t), ended: () => v.ended, playing: () => !v.paused, destroy: () => { v.pause(); v.removeAttribute("src"); v.load(); } };
  }
  await loadYT();
  const slot = h("div"); box.replaceChildren(slot);
  return new Promise((ok, no) => {
    const p = new YT.Player(slot, {
      videoId: ref, playerVars: { playsinline: 1, rel: 0, fs: 0 },
      events: {
        onReady: () => ok({ time: () => p.getCurrentTime() || 0, length: () => p.getDuration() || 0, play: () => p.playVideo(), pause: () => p.pauseVideo(), seek: t => p.seekTo(t, true), ended: () => p.getPlayerState() === 0, playing: () => p.getPlayerState() === 1, destroy: () => p.destroy() }),
        onError: () => { no(new Error("yt")); box.dispatchEvent(new Event("videoerror")); },
        onStateChange: e => { if (e.data === 0) onEnd(); if (e.data === 1) onPlay(); }
      }
    });
  });
}
function ytId(s) {
  s = s.trim();
  if (/^[\w-]{11}$/.test(s)) return s;
  try {
    const u = new URL(s.includes("://") ? s : "https://" + s), host = u.hostname.replace(/^(www|m|music)\./, "");
    const id = host === "youtu.be" ? u.pathname.slice(1, 12) : host === "youtube.com" || host === "youtube-nocookie.com" ? u.searchParams.get("v") || u.pathname.split("/")[2] : "";
    return /^[\w-]{11}$/.test(id || "") ? id : "";
  } catch { return ""; }
}

/* ---------- sayfalar ---------- */
const by = a => [a.owner_name, a.owner_ok && h("span", { className: "tag on", style: "margin-left:6px" }, "Onaylı öğretmen")];
function cards(list, extra) {
  return h("div", { className: "grid" }, list.map(a => h("article", { className: "card" },
    h("a", { href: "#/e/" + a.id, className: "thumb", "aria-label": a.title }, a.video_type === "youtube" && a.video_ref ? h("img", { src: `https://i.ytimg.com/vi/${a.video_ref}/mqdefault.jpg`, alt: "", loading: "lazy" }) : a.video_ref ? "Video" : "Video yok"),
    h("div", { className: "pad" }, h("h3", null, a.title), h("p", { className: "soft" }, `${a.category ? a.category + " · " : ""}${a.question_count} soru · `, by(a)), extra?.(a)))));
}
function home() {
  if (me) return go(HOME());
  const latest = h("section");
  app.replaceChildren(
    h("section", { className: "hero" }, h("div", null,
      h("h1", null, "Video dursun, soru başlasın"),
      h("p", null, "Bir video seç, istediğin saniyeye soru koy, bağlantıyı paylaş. Cevaplar anında kontrol edilir, puanlar sende toplanır."),
      h("div", { className: "row" }, link("#/kayit", "Ücretsiz üye ol", "btn main"), link("#/kesfet", "Etkinliklere bak")),
      h("div", { className: "demo", "aria-hidden": "true" }, h("div", { className: "track" }, h("i", { style: "width:62%" }), [["12", "ok"], ["35", "no"], ["62", "now"], ["86", ""]].map(([l, c]) => h("b", { className: c, style: `left:${l}%` })))))),
    h("h2", null, "Üç adımda hazır"),
    h("ol", { className: "steps" }, [["Videonu seç", "YouTube bağlantısı ekle ya da kendi videonu yükle."], ["Sorularını koy", "Çoktan seçmeli, doğru/yanlış, kısa cevap ya da bilgi notu."], ["Bağlantıyı paylaş", "Çözen üye olmak zorunda değil. Puanlar raporunda toplanır."]].map(([t, d], i) => h("li", null, h("b", { "aria-hidden": "true" }, i + 1), h("h3", null, t), h("p", null, d)))),
    latest);
  api("GET", "/explore").then(l => { if (l.length) latest.replaceChildren(h("h2", null, "Yeni etkinlikler"), cards(l.slice(0, 4))); }, () => {});
}
const schoolFields = () => [field("Okulun", h("input", { name: "school", required: true, maxLength: 120, value: me?.school || "" })), field("Branşın", h("input", { name: "branch", required: true, maxLength: 60, value: me?.branch || "" }))];
const RULE = "Okul e-postan k12.tr ile bitiyorsa, mailini doğrulayınca hesabın otomatik onaylanır. Diğer adreslerde başvurunu yönetici onaylar. Onaya kadar etkinlik hazırlayabilirsin ama sınıf kuramazsın.";
function applyForm(done) {
  const f = h("form", { onsubmit: run(async () => { await api("POST", "/role", { role: "teacher", ...Object.fromEntries(new FormData(f)) }); await whoami(); toast(me.approved ? "Öğretmen hesabın onaylandı." : "Başvurun alındı."); done(); }) }, h("p", null, RULE), schoolFields(), h("button", { className: "main" }, "Başvur"));
  return f;
}
/* onaylanmamış öğretmene durumunu anlatır */
function teacherState() {
  if (me.teacher_status === "rejected") return h("div", { className: "box" }, h("h2", null, "Başvurun onaylanmadı"), me.teacher_note && h("p", null, "Sebep: " + me.teacher_note), h("p", null, "Bilgilerini düzeltip bir gün sonra yeniden başvurabilirsin."), applyForm(route));
  return h("div", { className: "box" }, h("h2", null, "Onay bekleniyor"),
    h("p", null, !me.verified ? "Önce e-postanı doğrula. " + (me.auto ? "Okul adresi kullandığın için hesabın ardından otomatik onaylanacak." : "Ardından başvurun yöneticiye iletilecek.") : "Başvurun yöneticiye iletildi. Sonuç bildirim ve mail olarak gelecek."),
    h("p", null, "Bu sırada etkinliklerini hazırlayabilirsin."), link("#/etkinliklerim", "Etkinliklerime git"));
}
function auth(signup) {
  const extra = h("fieldset", { className: "roles", hidden: true, disabled: true }, h("p", { className: "soft" }, RULE), schoolFields());
  const f = h("form", { className: "narrow", onsubmit: run(async () => {
    const d = Object.fromEntries(new FormData(f));
    setToken((await api("POST", signup ? "/signup" : "/login", d)).token);
    await whoami();
    if (signup) setTimeout(welcome, 400);
    const back = sessionStorage.getItem("back"); sessionStorage.removeItem("back");
    go(back || HOME());
  }) },
    h("h1", null, signup ? "Üye ol" : "Giriş yap"),
    signup && h("fieldset", { className: "roles" }, h("legend", null, "Hesap türün"), [["student", "Öğrenci", "Ödevlerini ve Keşfet'teki etkinlikleri çöz."], ["teacher", "Öğretmen", "Etkinlik hazırla, sınıf kur, ödev ver."], ["personal", "Bireysel", "Kendin için hazırla ve çöz."]].map(([v, t, d]) => h("label", { className: "opt" }, h("input", { type: "radio", name: "role", value: v, required: true, onchange: () => { extra.hidden = v !== "teacher"; extra.disabled = extra.hidden; } }), h("span", null, h("b", null, t), h("br"), d)))),
    signup && extra,
    signup && field("Adın ve soyadın", h("input", { name: "name", required: true, maxLength: 60, autocomplete: "name" })),
    field("E-posta", h("input", { name: "email", type: "email", required: true, autocomplete: "email" })),
    field(signup ? "Şifre (en az 8 karakter)" : "Şifre", h("input", { name: "password", type: "password", required: true, minLength: signup ? 8 : 1, autocomplete: signup ? "new-password" : "current-password" })),
    check("Şifreyi göster", false, v => (f.password.type = v ? "text" : "password")),
    signup ? h("p", { className: "soft" }, "Üye olarak ", link("#/kosullar", "kullanım koşullarını", ""), " ve ", link("#/gizlilik", "gizlilik metnini", ""), " kabul edersin.") : h("p", null, link("#/unuttum", "Şifremi unuttum", "")),
    h("div", { className: "row" }, h("button", { className: "main" }, signup ? "Hesap aç" : "Giriş yap"), signup ? link("#/giris", "Zaten hesabım var", "btn plain") : link("#/kayit", "Üye ol", "btn plain")));
  app.replaceChildren(f);
}
const sampleActivity = async () => go("/duzenle/" + (await api("POST", "/activities", await (await fetch("ornek-karagoz.json")).json())).id);
async function welcome() {
  const mailed = mailOn ? " E-postana bir doğrulama bağlantısı da gönderdik." : "";
  if (me.role === "student") return modal(`Hoş geldin, ${me.name}!`, h("p", null, "Öğretmenin sana bir sınıf kodu verdiyse bu sayfadan katıl. Vermediyse Keşfet'teki etkinlikleri çözebilirsin." + mailed));
  if (me.role === "teacher") {
    if (await modal(`Hoş geldin, ${me.name}!`, h("p", null, (me.auto ? "Mailini doğrulayınca öğretmen hesabın otomatik onaylanacak." : "Mailini doğrulayınca başvurun yöneticiye gidecek. Onaylanınca sınıf kurabilirsin.") + " Bu sırada ilk etkinliğini hazırlayabilirsin." + mailed), [["Örnek etkinliği incele", true, "main"], ["Sonra", false]])) await run(sampleActivity)();
    return;
  }
  const v = await modal(`Hoş geldin, ${me.name}!`, h("p", null, "Hesabın hazır. Nereden başlamak istersin?" + mailed), [["Hazır örneği incele", "ornek", "main"], ["Boş etkinlik kur", "yeni"], ["Sonra", ""]]);
  if (v) await run(async () => (v === "ornek" ? sampleActivity() : go("/duzenle/" + (await api("POST", "/activities", { title: "Yeni etkinlik" })).id)))();
}
function forgot() {
  const f = h("form", { className: "narrow", onsubmit: run(async () => {
    await api("POST", "/forgot", Object.fromEntries(new FormData(f)));
    f.replaceWith(h("div", { className: "narrow" }, h("h1", null, "Mailini kontrol et"), h("p", null, "Bu adresle bir hesap varsa şifre yenileme bağlantısı gönderdik. Birkaç dakikada gelmezse spam klasörüne bak."), link("#/giris", "Girişe dön")));
  }) }, h("h1", null, "Şifremi unuttum"), h("p", null, "Üye olduğun e-postayı yaz, sana yeni şifre belirleyeceğin bir bağlantı gönderelim."), field("E-posta", h("input", { name: "email", type: "email", required: true, autocomplete: "email" })), h("button", { className: "main" }, "Bağlantı gönder"));
  app.replaceChildren(f);
}
function reset(t) {
  const f = h("form", { className: "narrow", onsubmit: run(async () => { setToken((await api("POST", "/reset", { token: t, password: f.password.value })).token); await whoami(); toast("Şifren yenilendi."); go(HOME()); }) },
    h("h1", null, "Yeni şifre belirle"), field("Yeni şifre (en az 8 karakter)", h("input", { name: "password", type: "password", required: true, minLength: 8, autocomplete: "new-password" })), check("Şifreyi göster", false, v => (f.password.type = v ? "text" : "password")), h("button", { className: "main" }, "Kaydet ve giriş yap"));
  app.replaceChildren(f);
}
async function verify(t) {
  await api("POST", "/verify", { token: t }); await whoami(); nav();
  app.replaceChildren(h("div", { className: "narrow" }, h("h1", null, "E-postan doğrulandı"), h("p", null, me?.role === "teacher" ? (me.approved ? "Öğretmen hesabın da onaylandı, sınıfını kurabilirsin." : "Öğretmen başvurun yöneticiye iletildi. Sonucu sana bildireceğiz.") : "Teşekkürler, artık her şey hazır."), link(me ? "#" + HOME() : "#/giris", me ? "Devam et" : "Giriş yap", "btn main")));
}
async function explore() {
  const all = await api("GET", "/explore"), out = h("div"), low = s => s.toLocaleLowerCase("tr");
  const draw = () => { const v = find.value, l = all.filter(a => (!cat.value || a.category === cat.value) && (order.value !== "fav" || a.fav) && (order.value !== "todo" || a.my_score === null) && low(a.title + " " + a.description + " " + a.owner_name).includes(low(v.trim()))).sort((a, b) => (order.value === "top" ? b.attempt_count - a.attempt_count : 0)); out.replaceChildren(l.length ? cards(l, a => [me && a.my_score !== null && a.my_score !== undefined && h("p", null, solved(a.my_score)), h("p", { className: "soft" }, `${a.attempt_count} kez çözüldü`), me && h("div", { className: "row" }, h("button", { className: "plain", "aria-pressed": String(a.fav), onclick: run(async () => { a.fav = (await api("POST", `/activities/${a.id}/favorite`, {})).fav; toast(a.fav ? "Kaydedilenlere eklendi." : "Kaydedilenlerden çıkarıldı."); draw(); }) }, a.fav ? "Kaydedildi ✓" : "Kaydet"))]) : h("p", null, all.length ? "Aramana uyan etkinlik yok." : "Henüz herkese açık etkinlik yok.")); };
  const pick = (...o) => h("select", { onchange: () => draw() }, o.map(([v, t]) => h("option", { value: v }, t)));
  const find = h("input", { type: "search", id: "search", oninput: () => draw() }), cat = pick(["", "Hepsi"], ...categories.map(c => [c, c])), order = pick(["new", "En yeni"], ["top", "En çok çözülen"], ...(me ? [["todo", "Çözmediklerim"], ["fav", "Kaydettiklerim"]] : []));
  app.replaceChildren(h("h1", null, "Keşfet"), h("div", { className: "filters" }, field("Etkinlik ara", find), field("Kategori", cat), field("Göster", order)), out);
  draw();
}
const verifyBanner = () => (mailOn && !me.verified ? [h("div", { className: "banner" }, `${me.email} adresini henüz doğrulamadın.`, h("button", { onclick: run(async () => { await api("POST", "/resend", {}); toast("Doğrulama maili gönderildi."); }) }, "Maili tekrar gönder"))] : []);

/* ---------- sınıflar ve ödevler ---------- */
const day = d => new Date(d).toLocaleDateString("tr-TR", { day: "numeric", month: "long", year: "numeric" });
async function homework() {
  const d = await api("GET", "/homework"), now = Date.now();
  const todo = d.items.filter(x => !x.finished), done = d.items.filter(x => x.finished);
  const row = x => h("article", { className: "task" }, h("div", null, h("h3", null, x.title), h("p", { className: "soft" }, `${x.class_name} · ${MODE[x.mode][0]}${x.timed ? " · Süreli sorular" : ""} · ${x.question_count} soru${x.due ? " · Son gün: " + day(x.due) : ""}`)),
    x.finished ? h("span", { className: "tag on" }, `✓ Çözüldü · ${x.mode === "practice" ? x.best : x.first} puan${x.due && new Date(x.finished) > new Date(x.due) && x.mode !== "exam" ? " · geç" : ""}`) : x.due && new Date(x.due) < now && h("span", { className: "tag late" }, "Süresi geçti"),
    !(x.mode === "exam" && (x.finished || (x.due && new Date(x.due) < now))) && link("#/e/" + x.activity_id, x.finished ? "Tekrar çöz" : x.mode === "exam" ? (x.started ? "Sınava devam et" : "Sınava gir") : "Çöz", x.finished ? "btn" : "btn main"));
  const f = h("form", { className: "box", onsubmit: run(async () => { const r = await api("POST", "/join", { code: f.elements.code.value }); toast(r.joined ? `${r.name} sınıfına katıldın.` : `Zaten ${r.name} sınıfındasın.`); route(); }) },
    h("h2", null, "Sınıfa katıl"), field("Öğretmeninin verdiği kod", h("input", { name: "code", required: true, maxLength: 20, autocomplete: "off", style: "text-transform:uppercase" })), h("button", null, "Katıl"));
  app.replaceChildren(...verifyBanner(), h("h1", null, "Ödevlerim"), h("div", { className: "stage" },
    h("div", null, ...(todo.length ? todo.map(row) : [h("p", null, d.classes.length ? "Bekleyen ödevin yok. " : "Henüz bir sınıfta değilsin. Kodunla katıl ya da öğretmeninin seni eklemesini iste. ", link("#/kesfet", "Keşfet'e bak", ""))]), done.length > 0 && h("h2", { style: "margin-top:28px" }, "Bitirdiklerin"), ...done.map(row)),
    h("div", null, f, d.classes.length > 0 && h("div", { className: "box" }, h("h2", null, "Sınıflarım"), d.classes.map(c => h("div", { className: "row between" }, h("span", null, h("b", null, c.name), h("br"), c.teacher), h("button", { className: "plain", onclick: run(async () => { if (!(await sure("Sınıftan çıkılsın mı?", `${c.name} sınıfının ödevlerini artık göremezsin.`, "Çık"))) return; await api("POST", `/classes/${c.id}/leave`, {}); route(); }) }, "Çık")))))));
}
async function classes() {
  if (me.role === "teacher" && !me.approved) { await whoami(); if (!me.approved) return app.replaceChildren(...verifyBanner(), h("h1", null, "Sınıflarım"), teacherState()); }
  const l = await api("GET", "/classes");
  const f = h("form", { className: "row", onsubmit: run(async () => go("/sinif/" + (await api("POST", "/classes", { name: f.elements.name.value })).id)) }, h("label", { style: "margin:0;flex:1 1 220px;max-width:360px" }, "Yeni sınıf adı", h("input", { name: "name", required: true, maxLength: 60, placeholder: "5-A Türkçe" })), h("button", { className: "main", style: "align-self:end" }, "Sınıf kur"));
  app.replaceChildren(h("h1", null, "Sınıflarım"), f, h("div", { className: "grid", style: "margin-top:20px" }, l.map(c => h("article", { className: "card" }, h("div", { className: "pad" }, h("h2", null, link("#/sinif/" + c.id, c.name, "")), h("p", null, `${c.students} öğrenci · ${c.homework} ödev`), h("p", { className: "soft" }, "Katılma kodu: ", h("b", null, c.code)))))), l.length ? "" : h("p", null, "Henüz sınıfın yok. Bir ad yazıp kur, sonra öğrencilerini ekle."));
}
async function classroom(id) {
  const c = await api("GET", "/classes/" + id), url = "/classes/" + id;
  const score = {}; c.scores.forEach(s => (score[s.user_id + s.activity_id] = s));
  const addForm = h("form", { className: "box", onsubmit: run(async () => {
    const r = await api("POST", url + "/members", { lines: addForm.elements.lines.value });
    for (const x of r.choose) {
      const pick = await modal(`Hangi ${x.name}?`, h("p", null, "Bu adla birden çok öğrenci hesabı var. E-postasına göre seç."), [...x.options.map(o => [o.email, o.id]), ["Atla", ""]]);
      if (pick) r.added.push(...(await api("POST", url + "/members", { pick })).added);
    }
    if (r.missing.length || r.already.length) await modal("Eklenenler", h("div", null, h("p", null, r.added.length ? "Eklendi: " + r.added.join(", ") : "Yeni öğrenci eklenmedi."), r.already.length > 0 && h("p", null, "Zaten sınıfta: " + r.already.join(", ")), r.missing.length > 0 && h("p", null, "Öğrenci hesabı bulunamadı: " + r.missing.join(", ") + ". Önce “Öğrenci” olarak üye olmaları gerekir. Adı hesaptaki gibi yaz ya da e-postasını dene.")));
    else if (r.added.length) toast(`${r.added.length} öğrenci eklendi.`);
    route();
  }) }, h("h2", null, "Öğrenci ekle"), field("Ad soyad ya da e-posta (her satıra bir kişi)", h("textarea", { name: "lines", required: true })), h("button", null, "Ekle"),
    h("p", { style: "margin-top:16px" }, "Ya da bu kodu ver, kendileri katılsın: ", h("b", { style: "font-size:20px" }, c.code), " ", h("button", { type: "button", className: "plain", onclick: run(async () => { try { await navigator.clipboard.writeText(c.code); toast("Kod kopyalandı."); } catch { throw new Error("Kopyalanamadı, kodu elle yaz."); } }) }, "Kopyala")));
  const hw = c.available.length ? h("form", { className: "box", onsubmit: run(async () => {
    const { activity, due, mode } = hw.elements, a = c.available.find(x => x.id === activity.value), restrict = mode.value === "exam" && a.visibility !== "class";
    if (restrict && !(await askRestrict())) return;
    await api("POST", url + "/homework", { activity: a.id, due: due.value, mode: mode.value, restrict }); toast(mode.value === "exam" ? "Sınav verildi." : "Ödev verildi."); route();
  }) }, h("h2", null, "Ödev ver"), field("Etkinlik", h("select", { name: "activity" }, c.available.map(a => h("option", { value: a.id }, a.title)))), field("Türü", modePick("practice")), field("Son gün (isteğe bağlı)", h("input", { name: "due", type: "date" })), h("button", null, "Ödev ver"))
    : h("div", { className: "box" }, h("h2", null, "Ödev ver"), h("p", null, "Verilebilecek başka etkinliğin yok. Taslaklar ödev verilemez, önce yayınla."), link("#/etkinliklerim", "Etkinliklerim"));
  const mark = (m, x) => { const s = score[m.id + x.activity_id]; if (!s) return h("span", { className: "soft" }, "Çözmedi");
    const again = x.mode === "exam" && h("div", null, h("button", { className: "plain small", onclick: run(async () => { if (!(await sure("Yeniden hak verilsin mi?", `${m.name} sınavı baştan çözebilir. Şimdiki denemesi sayılmaz.`, "Hak ver"))) return; await api("POST", url + "/again", { user: m.id, homework: x.id }); toast("Yeniden hak verildi."); route(); }) }, "Yeniden hak ver"));
    const away = x.mode === "exam" && s.away > 0 && h("div", { className: "soft" }, `Sayfadan ${s.away} kez ayrıldı`);
    if (!s.finished) return [h("span", { className: "tag late" }, "Yarım"), away, again];
    return ["✓ ", h("b", null, x.mode === "practice" ? s.best : s.first), x.due && new Date(s.finished) > new Date(x.due) && x.mode !== "exam" && h("span", { className: "soft" }, " geç"), x.mode !== "exam" && s.tries > 1 && h("div", { className: "soft" }, `${s.tries} deneme · ${x.mode === "practice" ? "ilk " + s.first : "en yüksek " + s.best}`), away, again]; };
  app.replaceChildren(h("p", null, link("#/siniflarim", "Sınıflarım", "")), h("div", { className: "row between" }, h("h1", null, c.name), h("div", { className: "row" },
      h("button", { onclick: run(async () => { const i = h("input", { value: c.name, maxLength: 60 }); if (await modal("Sınıfın adı", field("Ad", i), [["Vazgeç", false], ["Kaydet", true, "main"]])) { await api("PUT", url, { name: i.value }); route(); } }) }, "Adını değiştir"),
      h("button", { className: "danger", onclick: run(async () => { if (!(await sure("Sınıf silinsin mi?", "Öğrenci listesi ve ödevler silinir. Hesaplar, etkinlikler ve puanlar kalır."))) return; await api("DELETE", url); go("/siniflarim"); }) }, "Sınıfı sil"))),
    h("div", { className: "stage" }, h("div", null,
      h("h2", null, `Öğrenciler ve puanlar (${c.members.length})`),
      c.members.length ? h("div", { className: "scroll" }, h("table", { className: "book" }, h("thead", null, h("tr", null, h("th", null, "Öğrenci"), c.homework.map(x => h("th", null, link("#/rapor/" + x.activity_id, x.title, ""), h("div", { className: "soft" }, `${c.members.filter(m => score[m.id + x.activity_id]?.finished).length}/${c.members.length} çözdü · ${MODE[x.mode][0]}`))), h("th", null, ""))),
        h("tbody", null, c.members.map(m => h("tr", null, h("td", null, m.name, h("div", { className: "soft" }, m.email)), c.homework.map(x => h("td", null, mark(m, x))), h("td", null, h("button", { className: "plain", "aria-label": `${m.name} sınıftan çıkar`, onclick: run(async () => { if (!(await sure("Öğrenci çıkarılsın mı?", `${m.name} bu sınıfın ödevlerini artık göremez.`, "Çıkar"))) return; await api("DELETE", `${url}/members/${m.id}`); route(); }) }, "Çıkar"))))))) : h("p", null, "Henüz öğrenci yok. Adlarını yazarak ekle ya da sınıf kodunu paylaş."),
      c.homework.length > 0 && h("h2", { style: "margin-top:28px" }, "Verilen ödevler"), c.homework.map(x => h("article", { className: "task" }, h("div", null, h("h3", null, x.title), h("p", { className: "soft" }, (x.due ? "Son gün: " + day(x.due) : "Son gün yok") + (x.visibility === "draft" ? " · Taslağa alınmış, öğrenciler göremiyor" : ""))), h("label", { style: "margin:0;flex:1 1 200px" }, h("span", { className: "soft" }, "Türü"), modePick(x.mode, run(async e => { const mode = e.target.value; try { const restrict = mode === "exam" && x.visibility !== "class"; if (restrict && !(await askRestrict())) return; await api("PUT", `${url}/homework/${x.id}`, { mode, restrict }); toast("Ödevin türü değişti."); } finally { route(); } }), true)), link("#/rapor/" + x.activity_id, "Rapor"), h("button", { className: "plain", onclick: run(async () => { if (!(await sure("Ödev kaldırılsın mı?", "Öğrencilerin listesinden çıkar, puanları silinmez.", "Kaldır"))) return; await api("DELETE", `${url}/homework/${x.id}`); route(); }) }, "Kaldır")))),
    h("div", null, addForm, hw)));
}
async function mine() {
  const list = await api("GET", "/mine");
  const create = async data => go("/duzenle/" + (await api("POST", "/activities", data)).id);
  const pick = h("input", { type: "file", accept: ".json,application/json", hidden: true, onchange: run(async e => {
    const f = e.target.files[0]; e.target.value = ""; if (!f) return;
    let d; try { d = JSON.parse(await f.text()); } catch { throw new Error("Bu dosya okunamadı."); }
    if (!d || !Array.isArray(d.questions)) throw new Error("Bu bir İzleçöz etkinlik dosyası değil.");
    await create({ ...d, visibility: "draft" });
  }) });
  const sample = run(sampleActivity);
  app.replaceChildren(
    ...verifyBanner(),
    h("div", { className: "row between" }, h("h1", null, "Etkinliklerim"), h("div", { className: "row" }, h("button", { className: "main", onclick: run(() => create({ title: "Yeni etkinlik" })) }, "Yeni etkinlik"), h("button", { onclick: () => pick.click() }, "Dosyadan al"), pick)),
    list.length ? cards(list, a => [
      h("p", null, h("span", { className: "tag" + (a.visibility === "draft" ? "" : " on") }, VIS[a.visibility]), ` ${a.attempt_count} sonuç`),
      h("div", { className: "row" }, link("#/duzenle/" + a.id, "Düzenle", ""), link("#/rapor/" + a.id, "Rapor", ""), a.visibility !== "draft" && h("button", { className: "plain", onclick: () => copy(shareUrl(a.id)) }, "Paylaş"))
    ]) : h("div", { className: "box" }, h("h2", null, "Henüz etkinliğin yok"), h("p", null, "Boş bir etkinlikle başla ya da hazır Karagöz örneğini hesabına ekleyip incele."), h("button", { onclick: sample }, "Karagöz örneğini ekle")));
}
async function results() {
  const l = await api("GET", "/my-results");
  app.replaceChildren(h("h1", null, "Sonuçlarım"), l.length ? h("div", { className: "scroll" }, h("table", null, h("thead", null, h("tr", null, ["Etkinlik", "Puan", "Tarih"].map(t => h("th", null, t)))),
    h("tbody", null, l.map(r => h("tr", null, h("td", null, link("#/e/" + r.activity_id, r.title, "")), h("td", null, h("b", null, r.score), ` (${r.points}/${r.max_points})`), h("td", null, date(r.finished))))))) : h("p", null, "Çözdüğün etkinliklerin puanları burada görünür. ", link("#/kesfet", "Etkinliklere bak", "")));
}
function account() {
  const pw = (name, text, ac) => field(text, h("input", { name, type: "password", required: true, minLength: name === "password" ? 8 : 1, autocomplete: ac }));
  let notes = me.notify_mail;
  const other = me.role === "teacher" ? "personal" : "teacher";
  const kind = h("p", null, "Hesap türü: ", h("b", null, ROLE[me.role]), me.role === "teacher" && h("span", { className: "tag" + (me.approved ? " on" : ""), style: "margin-left:8px" }, me.approved ? "Onaylı" : me.teacher_status === "rejected" ? "Onaylanmadı" : "Onay bekliyor"), me.role === "student" ? h("span", { className: "soft" }, " · Yanlış seçtiysen İletişim'den yaz.") : h("button", { className: "plain", onclick: run(async () => { if (other === "teacher") { modal("Öğretmen hesabına geç", applyForm(() => { document.querySelectorAll("dialog").forEach(d => d.close()); go("/siniflarim"); }), [["Vazgeç", false]]); return; } await api("POST", "/role", { role: other }); await whoami(); toast(`Hesabın artık ${ROLE[other]}.`); route(); }) }, `${ROLE[other]} hesabına geç`));
  const f0 = h("form", { className: "box", onsubmit: run(async () => { await api("POST", "/profile", { name: f0.elements.name.value, notify_mail: notes }); await whoami(); toast("Kaydedildi."); }) }, h("h2", null, "Profil"), field("Adın", h("input", { name: "name", value: me.name, required: true, maxLength: 60 })),
    mailOn && me.role !== "student" && check("Biri etkinliğimi bitirince mail gönder (e-postan doğrulanmış olmalı)", notes, v => (notes = v)), h("button", null, "Kaydet"));
  const f1 = h("form", { className: "box", onsubmit: run(async () => { setToken((await api("POST", "/password", Object.fromEntries(new FormData(f1)))).token); f1.reset(); toast("Şifren değişti."); }) }, h("h2", null, "Şifre değiştir"), pw("current", "Mevcut şifre", "current-password"), pw("password", "Yeni şifre (en az 8 karakter)", "new-password"), h("button", null, "Değiştir"));
  const f2 = h("form", { className: "box", onsubmit: run(async () => {
    if (!(await sure("Hesabın silinsin mi?", "Etkinliklerin, yüklediğin videolar ve tüm sonuçlar kalıcı olarak silinecek.", "Hesabımı sil"))) return;
    await api("POST", "/delete-account", Object.fromEntries(new FormData(f2))); me = null; setToken(null); go("/");
  }) }, h("h2", null, "Hesabı sil"), h("p", null, "Etkinliklerin ve sonuçların da silinir, geri alınamaz."), pw("current", "Şifren", "current-password"), h("button", { className: "danger" }, "Hesabımı sil"));
  app.replaceChildren(h("div", { className: "narrow" }, h("h1", null, "Hesabım"), h("p", null, me.email, mailOn && h("span", { className: "tag" + (me.verified ? " on" : ""), style: "margin-left:8px" }, me.verified ? "Doğrulandı" : "Doğrulanmadı")), kind, me.admin && h("p", null, link("#/yonetim", "Yönetici paneli")), f0, h("p", null, h("button", { onclick: run(async () => { await api("POST", "/logout", {}); me = null; setToken(null); go("/"); }) }, "Çıkış yap")), f1, f2));
}

/* ---------- çözme ---------- */
async function activity(id) {
  const a = await api("GET", "/activities/" + id);
  const name = !me && h("input", { id: "guest", required: true, maxLength: 60, autocomplete: "name" });
  const f = h("form", { onsubmit: run(async () => play(a, await api("POST", `/activities/${id}/start`, { name: name ? name.value : "" }))) },
    name && field("Adın", name), h("div", { className: "row" }, h("button", { className: "main" }, a.exam ? (a.exam.started ? "Sınava devam et" : "Sınavı başlat") : a.my.tries ? "Tekrar çöz" : "Başla"),
      !me && h("a", { href: "#/giris", className: "btn plain", onclick: () => sessionStorage.setItem("back", "/e/" + id) }, "Hesabımla gir")));
  app.replaceChildren(h("div", { className: "stage" },
    h("div", null, h("h1", null, a.title), a.description && h("p", { style: "white-space:pre-wrap" }, a.description), h("p", { className: "soft" }, `${a.category ? a.category + " · " : ""}${a.question_count} soru · Hazırlayan: `, by(a)), h("div", { className: "row" }, a.visibility !== "draft" && h("button", { type: "button", onclick: () => copy(shareUrl(id)) }, "Paylaş"), !a.owner && h("button", { type: "button", className: "plain", onclick: run(async () => { const t = await askText("Etkinliği bildir", "Sorun ne? Yöneticiye iletilecek."); if (t) { await api("POST", `/activities/${id}/flag`, { text: t }); toast("Teşekkürler, bildirimin iletildi."); } }) }, "Sorun bildir"))),
    h("div", null, a.exam && (a.exam.finished || a.exam.over) ? h("div", { className: "box" }, h("h2", null, a.exam.finished ? "Sınavı tamamladın" : "Sınavın süresi doldu"), a.exam.finished ? h("p", null, solved(a.exam.score)) : h("p", null, "Son günü geçtiği için artık çözülemez."), h("p", { className: "soft" }, "Yeniden hak gerekiyorsa öğretmenine söyle."))
      : h("div", { className: "box" }, h("h2", null, a.exam ? "Bu bir sınav" : "Hazır mısın?"), !a.exam && a.my.tries > 0 && h("p", null, solved(a.my.best)), h("p", null, "Video soru olan yerlerde kendiliğinden durur." + (a.timed ? " Bazı sorularda cevap süresi var, süre soru açılınca başlar." : "")),
        a.exam && h("ul", null, ["Tek hakkın var.", "Doğru cevaplar sınavda gösterilmez, sonunda puanını görürsün.", "Sayfa kapanırsa kaldığın yerden devam edersin ama açılmış sorunun süresi işlemeye devam eder.", "Başka sekmeye ya da uygulamaya geçersen öğretmenin bunu görür."].map(t => h("li", null, t))), f),
      (a.owner || a.allow_download) && h("div", { className: "box" }, h("h2", null, "İndir"), h("div", { className: "row" }, link("#/kagit/" + id, "Soru kağıdı"), a.video_type === "file" && a.video_ref && saver(`/video/${a.video_ref}?indir`, "Video dosyası"))),
      (a.owner || a.admin) && h("div", { className: "row" }, a.owner && link("#/duzenle/" + id, "Düzenle"), a.owner && link("#/rapor/" + id, "Rapor"), !a.owner && h("button", { className: "danger", onclick: run(() => remove(id, "/kesfet")) }, "Yönetici olarak sil")))));
}
async function remove(id, back) {
  if (!(await sure("Etkinlik silinsin mi?", "Etkinlik ve tüm sonuçları kalıcı olarak silinecek."))) return;
  await api("DELETE", "/activities/" + id); dirty = false; go(back);
}
async function play(a, { attempt, questions, exam, done: before = [] }) {
  const mineView = view, done = {};
  before.forEach(id => (done[id] = "done"));
  let player = null, current = null, off = false, over = false, timer, wait = 0, maxT = 0, last = performance.now();
  const box = h("div", { className: "video" }), cover = h("div", { className: "cover" + (a.video_type === "youtube" ? " solid" : ""), hidden: true }, "Önce soruyu cevapla"), fill = h("i"), track = h("div", { className: "track", "aria-hidden": "true" }, fill), side = h("div", { "aria-live": "polite" });
  const stops = questions.map(() => h("b")); track.append(...stops);
  app.replaceChildren(h("h2", null, a.title), h("div", { className: "stage" }, h("div", null, h("div", { className: "frame" }, box, cover), track), side));
  const nextQ = () => questions.find(x => !done[x.id]);
  const status = () => {
    const left = questions.filter(x => !done[x.id]).length;
    side.replaceChildren(h("div", { className: "box" }, h("h2", null, left ? "Video oynuyor" : "Bütün soruları geçtin"), h("p", null, left ? `Kalan soru: ${left}` : "Videoyu sonuna kadar izleyebilir ya da şimdi bitirebilirsin."), !left && h("button", { className: "main", onclick: run(finish) }, "Bitir ve puanımı gör")));
  };
  const draw = () => {
    const len = player?.length() || Math.max(1, ...questions.map(x => x.time)) * 1.05;
    questions.forEach((x, i) => { stops[i].style.left = Math.min(100, (100 * x.time) / len) + "%"; stops[i].className = x === current ? "now" : done[x.id] || ""; });
    fill.style.width = Math.min(100, (100 * (player?.time() || 0)) / len) + "%";
  };
  async function finish() {
    if (over) return; over = true;
    let r; try { r = await api("POST", `/attempts/${attempt}/finish`, {}); } catch (e) { over = false; throw e; }
    leave?.(); leave = null;
    if (view !== mineView) return;
    app.replaceChildren(h("div", { className: "narrow", style: "max-width:680px" }, h("h1", null, "Tamamladın!"), h("div", { className: "score" }, r.score), h("p", null, `100 üzerinden · ${r.points}/${r.max_points} puan`),
      h("div", { className: "row" }, !r.exam && h("button", { className: "main", onclick: () => route() }, "Yeniden çöz"), link(exam ? "#/odevlerim" : me ? "#/sonuclarim" : "#/kesfet", exam ? "Ödevlerime dön" : me ? "Sonuçlarım" : "Diğer etkinlikler")), ...(r.exam ? [h("p", null, "Sınavın bitti, sonucun öğretmenine iletildi. Doğru cevaplar sınavlarda gösterilmez.")] : [h("h2", null, "Cevapların"), reviewList(r.review)])));
    app.focus(); scrollTo(0, 0);
  }
  const advance = () => { const x = nextQ(); x ? ask(x) : run(finish)(); };
  // Soru açıkken video oynatılamaz. YouTube, oynatıcının önüne bir şey koymayı ve bağlantılarını kapatmayı
  // yasaklıyor; bu yüzden YouTube oynatıcısı duraklatılıp tamamen gizlenir, yüklenen video yerinde kilitlenir.
  const lock = on => { box.inert = on; box.style.visibility = on && a.video_type === "youtube" ? "hidden" : ""; cover.hidden = !on; };
  const hold = () => { if (!current || !player) return; player.pause(); if (Math.abs(player.time() - current.time) > 1) player.seek(current.time); };
  async function ask(x) {
    current = x; lock(true); player?.pause(); draw();
    if (x.hidden) {
      side.replaceChildren(h("div", { className: "box" }, h("p", null, "Soru açılıyor…")));
      try { Object.assign(x, await api("POST", `/attempts/${attempt}/open`, { question: x.id }), { hidden: false }); }
      catch (e) { if (view === mineView) side.replaceChildren(h("div", { className: "box" }, h("p", { className: "err" }, e.message), h("button", { onclick: () => ask(x) }, "Tekrar dene"))); return; }
      if (view !== mineView || current !== x) return;
      if (x.limit) x.end = performance.now() + x.left * 1000;
    }
    const at = questions.indexOf(x) + 1, body = h("form", { className: "box" }), title = h("h2", { tabIndex: -1, style: "white-space:pre-wrap" }, x.text);
    const clock = x.limit > 0 && h("div", { className: "clock", role: "timer" }, h("b", null), h("div", { className: "meter" }, h("i")));
    const again = () => { current = null; lock(false); status(); wait = performance.now() + 2500; player.seek(Math.max(0, x.time - 15)); player.play(); };
    const cont = () => { current = null; if (exam && !nextQ()) return run(finish)(); lock(false); status(); draw(); if (off || !player || player.ended()) advance(); else player.play(); };
    const label = h("p", { className: "soft" }, `Soru ${at}/${questions.length}` + (x.points ? ` · ${x.points} puan` : " · Bilgi"));
    if (x.type === "note") {
      body.append(label, title, h("button", { className: "main" }, "Devam et"));
      body.onsubmit = run(async () => { await api("POST", `/attempts/${attempt}/answer`, { question: x.id }); done[x.id] = "ok"; cont(); });
    } else {
      const opts = x.type === "choice" ? x.options.map((o, i) => h("label", { className: "opt" }, h("input", { type: x.multi ? "checkbox" : "radio", name: "o", value: i }), h("span", null, o))) : [];
      const input = x.type === "text" && h("input", { maxLength: 500, autocomplete: "off", "aria-label": "Cevabın" });
      const send = h("button", { className: "main", style: "margin-top:10px" }, "Cevapla");
      body.append(label, ...(clock ? [clock] : []), title, ...(x.multi ? [h("p", { className: "soft" }, "Birden fazla doğru şık var.")] : []), ...opts, ...(input ? [input] : []), send, ...(player && !off && !exam && !x.limit && x.time > 2 ? [h("button", { type: "button", className: "plain", onclick: again }, "Son 15 saniyeyi tekrar izle")] : []));
      let ticking = null, timedOut = false;
      const tick = () => {
        const left = Math.max(0, (x.end - performance.now()) / 1000);
        clock.querySelector("b").textContent = `${Math.ceil(left)} sn`; clock.querySelector("i").style.width = (100 * left) / x.limit + "%"; clock.classList.toggle("hurry", left <= 5);
        if (left > 0 || timedOut) return;
        timedOut = true; clearInterval(ticking); body.requestSubmit();
      };
      if (clock) { ticking = setInterval(() => (view === mineView && current === x ? tick() : clearInterval(ticking)), 200); tick(); }
      body.onsubmit = run(async () => {
        const value = input ? input.value : opts.flatMap((l, i) => (l.firstChild.checked ? [i] : []));
        const r = await api("POST", `/attempts/${attempt}/answer`, { question: x.id, value, timeout: timedOut });
        clearInterval(ticking); clock && clock.remove();
        if (r.exam) { done[x.id] = "done"; toast(r.late ? "Süre doldu, sonraki soruya geçiliyor." : "Cevabın kaydedildi."); return cont(); }
        done[x.id] = r.ok ? "ok" : "no";
        body.onsubmit = e => e.preventDefault(); body.querySelector(".plain")?.remove();
        opts.forEach((l, i) => { l.firstChild.disabled = true; if (r.answer.includes(i)) { l.classList.add("ok"); l.append(h("b", null, "✓")); } else if (value.includes(i)) { l.classList.add("no"); l.append(h("b", null, "✗")); } });
        if (input) input.readOnly = true;
        const next = h("button", { type: "button", className: "main", onclick: cont }, "Devam et");
        send.replaceWith(h("div", null, h("p", { className: "verdict " + done[x.id], style: "margin-top:10px" }, r.ok ? "Doğru!" : r.late ? "Süre doldu" : "Yanlış"), !r.ok && input && h("p", null, "Kabul edilen cevap: " + r.correct.join(" / ")), r.why && h("p", null, r.why), next));
        draw(); next.focus();
      });
    }
    side.replaceChildren(body); title.focus({ preventScroll: true }); body.scrollIntoView({ block: "nearest" });
  }
  const broken = () => {
    if (off) return; off = true; clearInterval(timer);
    cover.remove(); box.replaceWith(h("div", { className: "box" }, h("h2", null, "Video burada açılamadı"), a.video_type === "youtube" ? h("p", null, "Video sahibi başka sitelerde oynatmayı kapatmış olabilir. ", h("a", { href: "https://www.youtube.com/watch?v=" + a.video_ref, target: "_blank", rel: "noopener" }, "YouTube'da izleyip"), " soruları buradan çözebilirsin.") : h("p", null, "Tarayıcın bu dosyayı oynatamıyor olabilir."), h("button", { onclick: () => { if (!current) advance(); } }, "Soruları göster")));
  };
  box.addEventListener("videoerror", broken);
  const gone = () => { if (exam && !over && document.hidden) api("POST", `/attempts/${attempt}/away`, {}).catch(() => {}); };
  document.addEventListener("visibilitychange", gone);
  leave = () => { clearInterval(timer); document.removeEventListener("visibilitychange", gone); try { player?.destroy(); } catch {} };
  status(); draw();
  if (exam && !nextQ()) return run(finish)();
  try {
    const p = await makePlayer(box, a.video_type, a.video_ref, { onEnd: () => { if (!current && !over && player) advance(); }, onPlay: hold });
    if (view !== mineView) return p.destroy();
    player = p;
  } catch { if (view === mineView) broken(); return; }
  if (off) return;
  // Yarım kalan sınav, son cevaplanan sorudan devam eder.
  const from = Math.max(0, ...questions.filter(x => done[x.id]).map(x => x.time));
  if (from) { player.seek(from); maxT = from; wait = performance.now() + 1500; }
  player.play(); draw();
  timer = setInterval(() => {
    const now = performance.now(), room = ((now - last) / 1000) * 2 + 1.5; last = now;
    if (current && player.playing()) hold();
    if (current || over || now < wait) return;
    let t = player.time();
    if (a.no_seek) { if (t > maxT + room) { player.seek(maxT); t = maxT; } else maxT = Math.max(maxT, t); }
    const x = nextQ();
    if (x && t >= x.time && (x.time > 0 || player.playing())) { player.pause(); if (t > x.time + 1.5) { player.seek(x.time); maxT = x.time; } ask(x); }
    else draw();
  }, 250);
}
const reviewList = l => h("div", null, l.map((x, i) => h("div", { className: "box" }, h("p", { className: "verdict " + (x.right ? "ok" : "no") }, x.right ? "Doğru" : "Yanlış"), h("h3", null, `${i + 1}. ${x.text}`), h("p", null, "Cevap: " + (x.given ?? (x.late ? "Süre doldu" : "Boş"))), !x.right && h("p", null, "Doğrusu: " + x.correct.join(" / ")), x.why && h("p", { className: "soft" }, x.why))));

/* ---------- düzenleme ---------- */
async function editor(id) {
  const a = await api("GET", "/activities/" + id), myView = view;
  if (!a.owner) throw new Error("Bu etkinlik sana ait değil.");
  let player = null, openId = null, loadNo = 0;
  const touch = () => { dirty = true; state.textContent = "Kaydedilmemiş değişiklik var"; };
  const state = h("span", { className: "soft" }, "Kaydedildi"), box = h("div", { className: "video" }), list = h("div"), videoInfo = h("p", { className: "soft" });
  leave = () => { try { player?.destroy(); } catch {} };
  async function showVideo() {
    const no = ++loadNo; try { player?.destroy(); } catch {} player = null;
    videoInfo.textContent = a.video_ref ? "Video yükleniyor…" : "";
    if (!a.video_ref) return box.replaceChildren(h("div", { style: "display:grid;place-items:center;color:#fff" }, "Önce video ekle"));
    try { const p = await makePlayer(box, a.video_type, a.video_ref); if (no !== loadNo || view !== myView) return p.destroy(); player = p; videoInfo.textContent = "Videoyu sorunun gelmesini istediğin yerde durdur, sonra ekle."; }
    catch { if (no === loadNo) videoInfo.textContent = "Video burada açılamadı. Bağlantıyı kontrol et ya da başka bir video dene."; }
  }
  const save = async () => {
    const send = { ...a, questions: a.questions.map(({ ...x }) => x) }, before = JSON.stringify(send);
    const r = await api("PUT", "/activities/" + id, send);
    if (JSON.stringify({ ...a, questions: a.questions }) === before) { Object.assign(a, r); dirty = false; state.textContent = "Kaydedildi"; if (view === myView) drawList(); }
    toast("Kaydedildi.");
    share.hidden = a.visibility === "draft";
  };
  const add = type => {
    const x = { id: Math.random().toString(36).slice(2, 10).padEnd(8, "0"), time: Math.floor(player?.time() || 0), text: "", why: "", points: 1, type: type === "tf" ? "choice" : type };
    if (type === "choice") Object.assign(x, { options: ["", "", "", ""], answer: [] });
    if (type === "tf") Object.assign(x, { options: ["Doğru", "Yanlış"], answer: [] });
    if (type === "text") x.accepted = [];
    player?.pause(); a.questions.push(x); a.questions.sort((m, n) => m.time - n.time); openId = x.id; touch(); drawList();
    list.querySelector("details[open] textarea")?.focus();
  };
  function drawList() {
    list.replaceChildren(h("h2", null, `Sorular (${a.questions.length})`), ...(a.questions.length ? a.questions.map(card) : [h("p", null, "Henüz soru yok. Videonun altındaki düğmelerle ekle.")]));
  }
  function card(x) {
    const sum = h("summary"), title = () => (sum.textContent = `${mmss(x.time)} · ${x.limit ? x.limit + " sn · " : ""}${x.text || (x.type === "note" ? "Boş not" : "Boş soru")}`); title();
    const set = (k, f = v => v) => e => { x[k] = f(e.target.value); title(); touch(); };
    const time = h("input", { value: mmss(x.time), inputMode: "numeric", onchange: e => {
      const m = /^(?:(\d+):)?(\d+)$/.exec(e.target.value.trim());
      if (m) { x.time = +(m[1] || 0) * 60 + +m[2]; touch(); } else toast("Süreyi 1:25 gibi yaz.");
      e.target.value = mmss(x.time); title();
    } });
    const opts = h("div");
    const drawOpts = () => opts.replaceChildren(...x.options.map((o, i) => h("div", { className: "choice" },
      h("input", { type: "checkbox", checked: x.answer.includes(i), "aria-label": `${i + 1}. şık doğru`, onchange: e => { x.answer = e.target.checked ? [...x.answer, i] : x.answer.filter(k => k !== i); touch(); } }),
      h("input", { value: o, maxLength: 300, placeholder: `${i + 1}. şık`, "aria-label": `${i + 1}. şık`, oninput: e => { x.options[i] = e.target.value; touch(); } }),
      h("button", { type: "button", "aria-label": `${i + 1}. şıkkı sil`, disabled: x.options.length <= 2, onclick: () => { x.options.splice(i, 1); x.answer = x.answer.filter(k => k !== i).map(k => (k > i ? k - 1 : k)); touch(); drawOpts(); } }, "×"))),
      x.options.length < 8 ? h("button", { type: "button", className: "plain", onclick: () => { x.options.push(""); touch(); drawOpts(); } }, "Şık ekle") : "");
    if (x.type === "choice") drawOpts();
    return h("details", { className: "q", open: openId === x.id, ontoggle: e => { if (e.target.open) openId = x.id; else if (openId === x.id) openId = null; } }, sum, h("div", null,
      field(x.type === "note" ? "Bilgi notu" : "Soru", h("textarea", { value: x.text, maxLength: 1000, oninput: set("text") })),
      x.type === "choice" && [h("p", { className: "soft" }, "Doğru şıkkı işaretle. Birden fazla işaretleyebilirsin."), opts],
      x.type === "text" && field("Kabul edilen cevaplar (her satıra bir tane)", h("textarea", { value: x.accepted.join("\n"), oninput: set("accepted", v => v.split("\n")) })),
      x.type !== "note" && field("Cevaptan sonraki açıklama (isteğe bağlı)", h("textarea", { value: x.why, maxLength: 1000, oninput: set("why") })),
      h("div", { className: "two" }, field("Zaman (dk:sn)", time), x.type !== "note" && field("Puan", h("input", { type: "number", min: 1, max: 100, value: x.points, oninput: set("points", Number) }))),
      x.type !== "note" && field("Cevap süresi (saniye, boş bırakırsan süresiz)", h("input", { type: "number", min: 5, max: 3600, value: x.limit || "", placeholder: "Süresiz", oninput: set("limit", Number) })),
      h("div", { className: "row" }, h("button", { type: "button", onclick: () => { player?.seek(x.time); player?.pause(); box.scrollIntoView({ block: "center" }); } }, "Videoda göster"),
        h("button", { type: "button", className: "danger", onclick: async () => { if (!(await sure("Soru silinsin mi?", x.text || "Boş soru"))) return; a.questions.splice(a.questions.indexOf(x), 1); touch(); drawList(); } }, "Sil"))));
  }
  const url = h("input", { placeholder: "https://www.youtube.com/watch?v=…", value: a.video_type === "youtube" && a.video_ref ? "https://www.youtube.com/watch?v=" + a.video_ref : "" });
  const bar = h("progress", { max: 1, value: 0, hidden: true, "aria-label": "Yükleme" });
  const upload = h("input", { type: "file", accept: "video/mp4,video/webm", onchange: run(async e => {
    const f = e.target.files[0]; if (!f) return;
    if (f.size > maxMb * 1048576) throw new Error(`Video en fazla ${maxMb} MB olabilir.`);
    bar.hidden = false; bar.value = 0; upload.disabled = true;
    try {
      const r = await new Promise((ok, no) => {
        const x = new XMLHttpRequest(); x.open("PUT", API + "/api/videos"); x.setRequestHeader("Authorization", "Bearer " + token); x.setRequestHeader("X-File-Name", encodeURIComponent(f.name));
        x.upload.onprogress = p => (bar.value = p.loaded / p.total); x.onerror = () => no(new Error("Yükleme yarıda kaldı. Tekrar dene."));
        x.onload = () => { let d = {}; try { d = JSON.parse(x.responseText); } catch {} x.status === 200 ? ok(d) : no(new Error(d.error || "Yüklenemedi.")); }; x.send(f);
      });
      if (view !== myView) return;
      Object.assign(a, { video_type: "file", video_ref: r.id }); url.value = ""; touch(); showVideo();
    } finally { bar.hidden = true; upload.disabled = false; upload.value = ""; }
  }) });
  const all = h("input", { type: "number", min: 5, max: 3600, placeholder: "Süresiz" });
  const share = h("button", { hidden: a.visibility === "draft", onclick: () => copy(shareUrl(id)) }, "Bağlantıyı kopyala");
  const cur = (k, el) => { el.value = a[k]; el.oninput = () => { a[k] = el.value; touch(); }; return el; };
  app.replaceChildren(
    h("div", { className: "savebar row between" }, state, h("div", { className: "row", style: "margin:0" }, share, link("#/e/" + id, "Dene"), h("button", { className: "main", onclick: run(save) }, "Kaydet"))),
    h("div", { className: "stage" },
      h("div", null, box, videoInfo, h("div", { className: "row" }, [["choice", "Çoktan seçmeli"], ["tf", "Doğru / yanlış"], ["text", "Kısa cevap"], ["note", "Bilgi notu"]].map(([t, n]) => h("button", { onclick: () => add(t) }, "+ " + n))), list),
      h("div", null,
        h("div", { className: "box" }, h("h2", null, "Etkinlik"), field("Başlık", cur("title", h("input", { maxLength: 150 }))), field("Açıklama", cur("description", h("textarea", { maxLength: 2000 }))),
          field("Kategori", cur("category", h("select", null, h("option", { value: "" }, "Seçilmedi"), categories.map(c => h("option", { value: c }, c))))),
          field("Kimler açabilir?", cur("visibility", h("select", null, h("option", { value: "draft" }, "Yalnızca ben (taslak)"), (me.approved || a.visibility === "class") && h("option", { value: "class" }, "Yalnızca ödev verdiğim sınıflar"), h("option", { value: "link" }, "Bağlantıya sahip herkes"), h("option", { value: "public" }, "Herkes, Keşfet'te de görünsün")))),
          check("Çözenler soru kağıdını ve yüklediğim videoyu indirebilsin", a.allow_download, v => { a.allow_download = v; touch(); }), check("İleri sarmayı engelle", a.no_seek, v => { a.no_seek = v; touch(); }),
          h("div", { className: "row", style: "align-items:end;margin:0" }, h("label", { style: "margin:0;flex:1 1 140px" }, "Bütün sorulara süre (saniye)", all), h("button", { onclick: () => { const s = Number(all.value) || 0; if (s && (s < 5 || s > 3600)) return toast("Süre 5 ile 3600 saniye arasında olmalı."); a.questions.forEach(x => { if (x.type !== "note") x.limit = s; }); touch(); drawList(); toast(s ? `Her soruya ${s} saniye verildi.` : "Süreler kaldırıldı."); } }, "Uygula"))),
        h("div", { className: "box" }, h("h2", null, "Video"), field("YouTube bağlantısı", url), h("p", null, h("button", { onclick: () => { const v = ytId(url.value); if (!v) return toast("Bu bir YouTube bağlantısına benzemiyor."); Object.assign(a, { video_type: "youtube", video_ref: v }); touch(); showVideo(); } }, "Bu videoyu kullan")),
          field(`Ya da dosya yükle (MP4 veya WebM, en fazla ${maxMb} MB)`, upload), bar, h("p", { className: "soft" }, "Yalnızca sana ait ya da kullanma iznin olan videoları yükle.")),
        h("div", { className: "box" }, h("h2", null, "İndir"), h("div", { className: "row" }, link("#/kagit/" + id, "Soru kağıdı"), saver(`/api/activities/${id}/export.json`, "Etkinlik dosyası"), saver(`/api/activities/${id}/results.csv`, "Sonuçlar (CSV)")), h("p", { className: "soft" }, "Son kaydedilen hali indirilir. Etkinlik dosyasını başka bir hesapta “Dosyadan al” ile açabilirsin.")),
        h("div", { className: "row" }, h("button", { onclick: run(async () => { const n = await api("POST", "/activities", { ...a, title: a.title + " (kopya)", visibility: "draft" }); dirty = false; go("/duzenle/" + n.id); }) }, "Kopyasını çıkar"), h("button", { className: "danger", onclick: run(() => remove(id, "/etkinliklerim")) }, "Etkinliği sil")))));
  drawList(); showVideo();
}

/* ---------- rapor ve kağıt ---------- */
async function report(id) {
  const r = await api("GET", `/activities/${id}/report`), n = r.attempts.length, avg = n ? Math.round(r.attempts.reduce((s, t) => s + t.score, 0) / n) : 0;
  const names = [...new Set(r.attempts.flatMap(t => t.classes))].sort((x, y) => x.localeCompare(y, "tr")), people = h("div");
  const filter = h("select", null, h("option", { value: "" }, "Herkes"), h("option", { value: "*" }, "Tüm sınıflarım"), names.map(c => h("option", { value: "=" + c }, c)), h("option", { value: "-" }, "Sınıflarımda olmayanlar"));
  app.replaceChildren(h("div", { className: "row between" }, h("h1", null, r.title), h("div", { className: "row" }, link("#/duzenle/" + id, "Düzenle"), n > 0 && saver(`/api/activities/${id}/results.csv`, "Sonuçları indir", "main"))),
    ...(n ? [h("div", { className: "nums" }, h("div", null, h("b", null, n), "tamamlanan deneme"), h("div", null, h("b", null, avg), "ortalama puan")),
      h("h2", null, "Sorulara göre doğru oranı"), ...r.stats.map((s, i) => { const p = s.answered ? Math.round((100 * s.right) / s.answered) : 0; return h("div", null, h("div", null, `${i + 1}. ${s.text} `, h("b", null, s.answered ? `%${p}` : "cevap yok")), h("div", { className: "meter" }, h("i", { style: `width:${p}%` }))); }),
      h("h2", { style: "margin-top:28px" }, "Çözenler"), names.length ? field("Sınıfa göre göster", filter) : "", people]
      : [h("p", null, "Henüz bitiren yok. Etkinliği yayınlayıp bağlantısını paylaşınca sonuçlar burada toplanır.")]));
  const list = () => { const l = r.attempts.filter(t => !filter.value || (filter.value === "*" ? t.classes.length : filter.value === "-" ? !t.classes.length : t.classes.includes(filter.value.slice(1)))); people.replaceChildren(l.length > 0 && filter.value ? h("p", { className: "soft" }, `${l.length} deneme · ortalama ${Math.round(l.reduce((s, t) => s + t.score, 0) / l.length)}`) : "", ...(l.length ? l.map(person) : [h("p", null, "Bu seçimde çözen yok.")])); };
  const person = t => ( h("details", { className: "q" }, h("summary", null, h("b", null, `${t.name}: ${t.score}`), " ", t.classes.map(c => h("span", { className: "tag cls" }, c)), t.exam && h("span", { className: "tag" }, t.void ? "Sınav · sayılmıyor" : "Sınav"), ` · ${t.points}/${t.max_points} puan · ${date(t.finished)}${t.guest ? " · misafir" : ""}${t.exam && t.away ? ` · sayfadan ${t.away} kez ayrıldı` : ""}`),
        h("div", null, reviewList(t.review), h("button", { className: "danger", onclick: run(async () => { if (!(await sure("Sonuç silinsin mi?", `${t.name}: ${t.score} puan`))) return; await api("DELETE", "/attempts/" + t.id); route(); }) }, "Bu sonucu sil"))));
  filter.onchange = list; if (n) list();
}
async function paper(id) {
  const p = await api("GET", `/activities/${id}/paper`), key = h("div", { hidden: true, style: "break-before:page" }, h("h2", null, "Cevap anahtarı"), h("ol", null, p.questions.map(x => h("li", null, (x.correct || []).join(" / ")))));
  app.replaceChildren(h("div", { className: "paper" }, h("div", { className: "row noprint" }, h("button", { className: "main", onclick: () => print() }, "Yazdır ya da PDF kaydet"), link("#/e/" + id, "Etkinliğe dön"), p.owner && check("Cevap anahtarını ekle", false, v => (key.hidden = !v))),
    h("h1", null, p.title), h("p", null, "Ad: ______________________________   Tarih: ______________"),
    h("ol", null, p.questions.map(x => h("li", null, h("b", null, x.text), ` (${x.points} puan)`, x.type === "choice" ? h("ol", null, x.options.map(o => h("li", null, o))) : h("div", { className: "blank" })))), key));
}

/* ---------- yönetim ve bilgi sayfaları ---------- */
async function admin() {
  const d = await api("GET", "/admin"), c = d.counts;
  app.replaceChildren(h("h1", null, "Yönetici paneli"),
    h("div", { className: "nums" }, [[c.users, "üye"], [c.activities, "etkinlik"], [c.attempts, "tamamlanan deneme"], [Math.round(c.bytes / 1048576) + " MB", "yüklenen video"], [c.mails, "son 24 saatte mail"]].map(([n, t]) => h("div", null, h("b", null, n), t))),
    h("h2", null, `Öğretmen başvuruları (${d.teachers.length})`), ...(d.teachers.length ? d.teachers.map(t => { const decide = async (ok, reason = "") => { await api("POST", "/admin/teachers/" + t.id, { ok, reason }); toast(ok ? "Onaylandı." : "Reddedildi."); route(); };
      return h("article", { className: "task" }, h("div", null, h("h3", null, t.name), h("p", null, `${t.school || "Okul yazılmamış"} · ${t.branch || "Branş yazılmamış"}`), h("p", { className: "soft" }, `${t.email}${t.applied ? " · " + date(t.applied) : ""}`)), h("span", { className: "tag" + (t.verified ? " on" : " late") }, t.verified ? "Mail doğrulandı" : "Mail doğrulanmadı"),
        h("button", { className: "main", onclick: run(async () => { if (t.verified || (await sure("Mail doğrulanmamış", "Bu adresin gerçekten bu kişiye ait olduğu belli değil. Yine de onaylansın mı?", "Onayla"))) await decide(true); }) }, "Onayla"),
        h("button", { className: "danger", onclick: run(async () => { const i = h("textarea", { maxLength: 300 }); if (await modal("Başvuru reddedilsin mi?", field("Sebep (isteğe bağlı, başvurana gönderilir)", i), [["Vazgeç", false], ["Reddet", true, "danger"]])) await decide(false, i.value); }) }, "Reddet")); }) : [h("p", null, "Bekleyen başvuru yok.")]),
    h("h2", { style: "margin-top:28px" }, "Mesajlar ve bildirimler"), ...(d.messages.length ? d.messages.map(m => h("div", { className: "box" }, h("p", { className: "soft" }, `${m.name}${m.email ? " · " + m.email : ""} · ${date(m.created)}`), m.activity_id && h("p", null, "Bildirilen etkinlik: ", link("#/e/" + m.activity_id, m.title, "")), h("p", { style: "white-space:pre-wrap" }, m.text), h("button", { onclick: run(async () => { await api("POST", "/admin/messages/" + m.id, {}); route(); }) }, m.done ? "Yeniden aç" : "Tamamlandı"))) : [h("p", null, "Henüz mesaj yok.")]),
    h("h2", null, "Üyeler"), h("div", { className: "scroll" }, h("table", null, h("tbody", null, d.users.map(u => h("tr", null, h("td", null, u.name, h("div", { className: "soft" }, u.email)), h("td", null, date(u.created)), h("td", null, h("select", { "aria-label": `${u.name} hesap türü`, onchange: run(async e => { try { await api("POST", "/admin/users/" + u.id, { role: e.target.value }); toast("Hesap türü değişti."); } finally { route(); } }) }, Object.entries(ROLE).map(([v, t]) => h("option", { value: v, selected: v === u.role }, t)))), h("td", null, u.role === "teacher" && (u.teacher_status === "approved" ? (u.id === me.id ? "Onaylı" : h("button", { className: "plain", onclick: run(async () => { if (!(await sure("Onay kaldırılsın mı?", `${u.name} sınıflarını yönetemez.`, "Onayı kaldır"))) return; await api("POST", "/admin/teachers/" + u.id, { ok: false }); route(); }) }, "Onayı kaldır")) : u.teacher_status === "rejected" ? h("button", { className: "plain", onclick: run(async () => { await api("POST", "/admin/teachers/" + u.id, { ok: true }); route(); }) }, "Onayla") : "Bekliyor"))))))),
    h("h2", { style: "margin-top:28px" }, "Yayındaki etkinlikler"), h("div", { className: "scroll" }, h("table", null, h("tbody", null, d.activities.map(a => h("tr", null, h("td", null, link("#/e/" + a.id, a.title, "")), h("td", null, a.owner_name), h("td", null, VIS[a.visibility]), h("td", null, h("button", { className: "danger", onclick: run(() => remove(a.id, "/yonetim")) }, "Sil"))))))));
}
function contact() {
  const f = h("form", { className: "narrow", onsubmit: run(async () => { await api("POST", "/contact", Object.fromEntries(new FormData(f))); f.reset(); await modal("Mesajın ulaştı", h("p", null, "Teşekkürler, en kısa sürede bakacağız.")); }) },
    h("h1", null, "İletişim"), h("p", null, "Sorun, öneri ya da soru, ne varsa yaz."),
    !me && [field("Adın", h("input", { name: "name", required: true, maxLength: 60 })), field("E-posta (cevap istiyorsan)", h("input", { name: "email", type: "email" }))],
    field("Mesajın", h("textarea", { name: "text", required: true, maxLength: 2000 })), h("button", { className: "main" }, "Gönder"));
  app.replaceChildren(f);
}
const INFO = {
  hakkinda: ["Hakkında", ["", "İzleçöz, videoları izlenen değil çözülen bir şeye çevirmek için yapıldı. Videonun istediğin yerine soru koyarsın, video orada durur, izleyen cevaplayıp devam eder."], ["Kimler için?", "Ders anlatanlar, ders çalışanlar ve bir videonun gerçekten anlaşılıp anlaşılmadığını merak eden herkes için. Öğretmenler sınıf kurup ödev verir, öğrenciler ödevlerini çözer, bireysel üyeler kendileri için hazırlayıp çözer."]],
  yardim: ["Yardım", ["Nasıl etkinlik kurarım?", "Etkinliklerim sayfasında Yeni etkinlik'e bas. YouTube bağlantısını yapıştır ya da video yükle, videoyu durdurup soru ekle, sonra Kaydet'e bas."], ["Başkaları nasıl çözecek?", "“Kimler açabilir?” ayarını değiştirip kaydet, ardından bağlantıyı kopyalayıp gönder. Çözmek için üyelik gerekmez."], ["Puanları nerede görürüm?", "Etkinliğin Rapor sayfasında. Oradan Excel'de açılan bir dosya olarak da indirebilirsin."], ["Video neden açılmıyor?", "Video sahibi başka sitelerde oynatmayı kapatmış olabilir. Başka bir video dene."], ["Kısa cevap nasıl kontrol ediliyor?", "Büyük-küçük harf ve fazla boşluk önemsenmez. Kabul edeceğin her yazılışı ayrı satıra ekle."], ["Öğretmen hesabım nasıl onaylanır?", RULE], ["Sınıfıma nasıl öğrenci eklerim?", "Sınıflarım sayfasından sınıfını aç. Öğrencinin hesabındaki adını ya da e-postasını yaz, ya da sınıf kodunu ver. Öğrencinin önce “Öğrenci” olarak üye olması gerekir."], ["Alıştırma, ilk puan ve sınav farkı ne?", "Alıştırmada öğrenci istediği kadar çözer ve en yüksek puanı geçerlidir. “İlk puan geçerli” türünde yine tekrar çözebilir ama ilk puanı sayılır. Sınavda tek hakkı vardır, doğru cevapları görmez; gerekirse sınıf sayfasından yeniden hak verebilirsin."], ["Sorulara nasıl süre koyarım?", "Etkinliği düzenlerken sorunun içindeki “Cevap süresi” kutusuna saniye yaz ya da “Bütün sorulara süre” ile hepsine birden ver. Süre dolunca işaretli cevap gönderilir, işaret yoksa yanlış sayılır."], ["Öğrenciler neleri görebilir?", "Keşfet'teki etkinlikleri ve sınıflarında verilen ödevleri. Öğrenci hesabıyla etkinlik hazırlanamaz."], ["Şifremi unuttum", "Giriş sayfasındaki “Şifremi unuttum” bağlantısını kullan."]],
  gizlilik: ["Gizlilik", ["Neleri saklıyoruz?", "Üyelerin adı, e-postası, öğretmenlerin yazdığı okul ve branş, geri çevrilemeyecek biçimde karıştırılmış şifresi; hazırlanan etkinlikler, yüklenen videolar, verilen cevaplar, puanlar ve bize yazılan mesajlar. Misafirlerden yalnızca yazdıkları ad ve cevapları."], ["Kim görür?", "Cevaplarını ve puanını, çözdüğün etkinliği hazırlayan kişi görür. Bir sınıftaysan öğretmenin adını, ödev puanlarını ve kısaltılmış e-postanı da görür. İstediğin zaman sınıftan çıkabilirsin. Herkese açık etkinliklerde hazırlayanın adı görünür. Site yöneticisi teknik olarak kayıtlara erişebilir."], ["Nerede duruyor?", "Veriler Neon'un Frankfurt'taki sunucularında, sayfalar GitHub Pages'te. YouTube videoları YouTube'dan yüklenir ve YouTube kendi kurallarına göre veri toplayabilir. Mailler Google üzerinden gönderilir."], ["Çerez ve reklam", "Reklam ve izleme kodu yok. Girişini ve tema seçimini hatırlamak için tarayıcında küçük bir kayıt tutulur."], ["Verimi nasıl silerim?", "Hesabım sayfasından hesabını sildiğinde etkinliklerin, videoların ve hesabınla çözdüğün sonuçlar da silinir. Misafir sonuçları için etkinliği hazırlayana ya da bize yaz."], ["Çocuklar", "18 yaşından küçükler siteyi velisinin ya da öğretmeninin bilgisiyle kullanmalı. Misafir girişinde soyadı yazmak gerekmez."]],
  kosullar: ["Kullanım koşulları", ["İçerik", "Yalnızca sana ait ya da kullanma iznin olan videoları ve soruları ekle. Eklediğin içerikten sen sorumlusun."], ["Yasak olanlar", "Hakaret, nefret, şiddet, cinsel içerik, başkasının kişisel bilgisini paylaşmak ve siteyi bozmaya çalışmak. Böyle içerikler haber verilmeden kaldırılabilir."], ["YouTube videoları", ["YouTube videosu içeren etkinlikleri kullanarak ", link("https://www.youtube.com/t/terms", "YouTube Hizmet Şartları", ""), "'nı kabul etmiş olursun. Google'ın veri kullanımı için ", link("https://policies.google.com/privacy", "Google Gizlilik Politikası", ""), "'na bakabilirsin."]], ["Hizmet", "İzleçöz ücretsizdir ve olduğu gibi sunulur. Kesinti olabilir, önemli etkinliklerini dosya olarak indirip yedekle."], ["Bildirme", "Uygunsuz bir şey görürsen etkinlik sayfasındaki “Sorun bildir” düğmesini kullan."]]
};
const info = k => app.replaceChildren(h("div", { className: "text" }, h("h1", null, INFO[k][0]), INFO[k].slice(1).map(([t, p]) => [t && h("h2", null, t), h("p", null, p)]), k !== "kosullar" && h("p", null, "Başka bir sorun mu var? ", link("#/iletisim", "Bize yaz", ""))));

/* tema */
let theme = null; try { theme = localStorage.getItem("tema"); } catch {}
theme ||= matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
function paint() { document.documentElement.dataset.theme = theme; $("theme").textContent = theme === "dark" ? "Açık tema" : "Koyu tema"; }
$("theme").onclick = () => { theme = theme === "dark" ? "light" : "dark"; try { localStorage.setItem("tema", theme); } catch {} paint(); };
paint();

/* ---------- yönlendirme ---------- */
async function whoami() { const r = await api("GET", "/me"); me = r.user; if (!me) setToken(null); maxMb = r.maxVideoMb; mailOn = r.mailOn; categories = r.categories || []; if (r.unread > unread && lastMe) toast("Yeni bildirimin var."); unread = r.unread || 0; lastMe = Date.now(); }
const PAGES = [[/^\/$/, home], [/^\/giris$/, () => auth(false)], [/^\/kayit$/, () => auth(true)], [/^\/unuttum$/, forgot], [/^\/sifre-yenile\/([\w-]+)$/, reset], [/^\/dogrula\/([\w-]+)$/, verify], [/^\/yonetim$/, admin, 1], [/^\/iletisim$/, contact], [/^\/(hakkinda|yardim|gizlilik|kosullar)$/, info],
  [/^\/kesfet$/, explore], [/^\/etkinliklerim$/, () => (me.role === "student" ? go("/odevlerim") : mine()), 1], [/^\/odevlerim$/, homework, 1], [/^\/siniflarim$/, classes, 1], [/^\/sinif\/([\w-]+)$/, classroom, 1], [/^\/sonuclarim$/, results, 1], [/^\/hesap$/, account, 1],
  [/^\/e\/([\w-]+)$/, activity], [/^\/duzenle\/([\w-]+)$/, editor, 1], [/^\/rapor\/([\w-]+)$/, report, 1], [/^\/kagit\/([\w-]+)$/, paper]];
let here = location.hash;
async function route() {
  if (dirty && location.hash !== here) {
    const want = location.hash; history.replaceState(null, "", here || "#/");
    if (!(await sure("Kaydetmeden çıkılsın mı?", "Son değişikliklerin kaybolacak.", "Kaydetmeden çık"))) return;
    dirty = false; location.hash = want; return;
  }
  if (me && Date.now() - lastMe > 60000) whoami().then(nav, () => {});
  document.querySelectorAll("dialog").forEach(d => d.close());
  dirty = false; here = location.hash; view++; leave?.(); leave = null; nav(); scrollTo(0, 0);
  const path = location.hash.slice(1) || "/", my = view;
  try {
    for (const [re, fn, login] of PAGES) {
      const m = re.exec(path); if (!m) continue;
      if (login && !me) { sessionStorage.setItem("back", path); return go("/giris"); }
      await fn(m[1]);
      return;
    }
    throw new Error("Sayfa bulunamadı.");
  } catch (e) { if (my === view) app.replaceChildren(h("h1", null, "Bir sorun var"), h("p", null, e.message), link("#/", "Ana sayfa")); }
}
addEventListener("hashchange", route);
addEventListener("beforeunload", e => { if (dirty) e.preventDefault(); });
try { await whoami(); } catch (e) { toast(e.message); }
route();
