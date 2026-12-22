/* ---------- temel ---------- */
const $ = id => document.getElementById(id);
const app = $("app");
const API = location.hostname.endsWith("github.io") ? "https://br-late-tooth-bhf2p12s-durak.compute.c-10.eu-central-1.aws.neon.tech" : ""; // canlı sitede sunucu adresi
let token = null;
try { token = localStorage.getItem("izlecoz"); } catch {}
function setToken(t) { token = t; try { t ? localStorage.setItem("izlecoz", t) : localStorage.removeItem("izlecoz"); } catch {} }
const auth_ = () => (token ? { Authorization: "Bearer " + token } : {});
let me = null, maxMb = 60, leave = null, dirty = false, view = 0;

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
  let r;
  try { r = await fetch(API + "/api" + path, { method, headers: { ...auth_(), ...(body ? { "Content-Type": "application/json" } : {}) }, body: body && JSON.stringify(body) }); }
  catch { throw new Error("Sunucuya ulaşılamadı. Bağlantını kontrol et."); }
  const d = await r.json().catch(() => ({}));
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
async function copy(text) { try { await navigator.clipboard.writeText(text); toast("Bağlantı kopyalandı."); } catch { prompt("Bağlantıyı kopyala:", text); } }
const VIS = { draft: "Taslak", link: "Bağlantıyla açık", public: "Herkese açık" };

function nav() {
  const now = location.hash.slice(1) || "/", a = (p, t) => h("a", { href: "#" + p, "aria-current": now === p ? "page" : null }, t);
  $("bar").replaceChildren(h("div", null, h("a", { className: "brand", href: "#/" }, "İzleçöz"), a("/kesfet", "Keşfet"),
    me ? [a("/etkinliklerim", "Etkinliklerim"), a("/sonuclarim", "Sonuçlarım"), a("/hesap", "Hesabım")] : [a("/giris", "Giriş yap"), a("/kayit", "Üye ol")]));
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
function cards(list, extra) {
  return h("div", { className: "grid" }, list.map(a => h("article", { className: "card" },
    h("a", { href: "#/e/" + a.id, className: "thumb", "aria-label": a.title }, a.video_type === "youtube" && a.video_ref ? h("img", { src: `https://i.ytimg.com/vi/${a.video_ref}/mqdefault.jpg`, alt: "", loading: "lazy" }) : a.video_ref ? "Video" : "Video yok"),
    h("div", { className: "pad" }, h("h3", null, a.title), h("p", { className: "soft" }, `${a.question_count} soru · ${a.owner_name}`), extra?.(a)))));
}
function home() {
  if (me) return go("/etkinliklerim");
  app.replaceChildren(
    h("section", { className: "hero" }, h("div", null,
      h("h1", null, "Video dursun, soru başlasın"),
      h("p", null, "Bir video seç, istediğin saniyeye soru koy, bağlantıyı paylaş. Cevaplar anında kontrol edilir, puanlar sende toplanır."),
      h("div", { className: "row" }, link("#/kayit", "Ücretsiz üye ol", "btn main"), link("#/kesfet", "Etkinliklere bak")),
      h("div", { className: "demo", "aria-hidden": "true" }, h("div", { className: "track" }, h("i", { style: "width:62%" }), [["12", "ok"], ["35", "no"], ["62", "now"], ["86", ""]].map(([l, c]) => h("b", { className: c, style: `left:${l}%` })))))),
    h("div", { className: "grid" }, [["Kendi etkinliğini kur", "YouTube bağlantısı ekle ya da kendi videonu yükle. Çoktan seçmeli, kısa cevaplı soru ve bilgi notu koy."],
      ["Herkes çözebilsin", "Üyeler hesabıyla, misafirler yalnızca adını yazarak girer. Öğrenci ya da öğretmen ayrımı yok."],
      ["Sonucu indir", "Puanları Excel'de açılan tablo, soruları çıktı alınabilir kağıt olarak kaydet."]].map(([t, d]) => h("div", null, h("h2", null, t), h("p", null, d)))));
}
function auth(signup) {
  const f = h("form", { className: "narrow", onsubmit: run(async () => {
    const d = Object.fromEntries(new FormData(f));
    setToken((await api("POST", signup ? "/signup" : "/login", d)).token);
    await whoami();
    const back = sessionStorage.getItem("back"); sessionStorage.removeItem("back");
    go(back || "/etkinliklerim");
  }) },
    h("h1", null, signup ? "Üye ol" : "Giriş yap"),
    signup && field("Adın", h("input", { name: "name", required: true, maxLength: 60, autocomplete: "name" })),
    field("E-posta", h("input", { name: "email", type: "email", required: true, autocomplete: "email" })),
    field(signup ? "Şifre (en az 8 karakter)" : "Şifre", h("input", { name: "password", type: "password", required: true, minLength: signup ? 8 : 1, autocomplete: signup ? "new-password" : "current-password" })),
    h("div", { className: "row" }, h("button", { className: "main" }, signup ? "Hesap aç" : "Giriş yap"), signup ? link("#/giris", "Zaten hesabım var", "btn plain") : link("#/kayit", "Üye ol", "btn plain")));
  app.replaceChildren(f);
}
async function explore() {
  const all = await api("GET", "/explore"), out = h("div"), low = s => s.toLocaleLowerCase("tr");
  const draw = v => { const l = all.filter(a => low(a.title + " " + a.description + " " + a.owner_name).includes(low(v.trim()))); out.replaceChildren(l.length ? cards(l) : h("p", null, all.length ? "Aramana uyan etkinlik yok." : "Henüz herkese açık etkinlik yok. İlkini sen yayınlayabilirsin.")); };
  app.replaceChildren(h("h1", null, "Keşfet"), h("label", { className: "narrow", style: "margin-left:0" }, "Etkinlik ara", h("input", { type: "search", id: "search", oninput: e => draw(e.target.value) })), out);
  draw("");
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
  const sample = run(async () => create(await (await fetch("ornek-karagoz.json")).json()));
  app.replaceChildren(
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
  const f1 = h("form", { className: "box", onsubmit: run(async () => { setToken((await api("POST", "/password", Object.fromEntries(new FormData(f1)))).token); f1.reset(); toast("Şifren değişti."); }) }, h("h2", null, "Şifre değiştir"), pw("current", "Mevcut şifre", "current-password"), pw("password", "Yeni şifre (en az 8 karakter)", "new-password"), h("button", null, "Değiştir"));
  const f2 = h("form", { className: "box", onsubmit: run(async () => {
    if (!confirm("Hesabın, etkinliklerin, yüklediğin videolar ve tüm sonuçlar kalıcı olarak silinecek. Emin misin?")) return;
    await api("POST", "/delete-account", Object.fromEntries(new FormData(f2))); me = null; setToken(null); go("/");
  }) }, h("h2", null, "Hesabı sil"), h("p", null, "Etkinliklerin ve sonuçların da silinir, geri alınamaz."), pw("current", "Şifren", "current-password"), h("button", { className: "danger" }, "Hesabımı sil"));
  app.replaceChildren(h("div", { className: "narrow" }, h("h1", null, "Hesabım"), h("p", null, `${me.name} · ${me.email}`), h("p", null, h("button", { onclick: run(async () => { await api("POST", "/logout", {}); me = null; setToken(null); go("/"); }) }, "Çıkış yap")), f1, f2));
}

/* ---------- çözme ---------- */
async function activity(id) {
  const a = await api("GET", "/activities/" + id);
  const name = !me && h("input", { id: "guest", required: true, maxLength: 60, autocomplete: "name" });
  const f = h("form", { onsubmit: run(async () => play(a, await api("POST", `/activities/${id}/start`, { name: name ? name.value : "" }))) },
    name && field("Adın", name), h("div", { className: "row" }, h("button", { className: "main" }, "Başla"),
      !me && h("a", { href: "#/giris", className: "btn plain", onclick: () => sessionStorage.setItem("back", "/e/" + id) }, "Hesabımla gir")));
  app.replaceChildren(h("div", { className: "stage" },
    h("div", null, h("h1", null, a.title), a.description && h("p", { style: "white-space:pre-wrap" }, a.description), h("p", { className: "soft" }, `${a.question_count} soru · Hazırlayan: ${a.owner_name}`)),
    h("div", null, h("div", { className: "box" }, h("h2", null, "Hazır mısın?"), h("p", null, "Video soru olan yerlerde kendiliğinden durur."), f),
      (a.owner || a.allow_download) && h("div", { className: "box" }, h("h2", null, "İndir"), h("div", { className: "row" }, link("#/kagit/" + id, "Soru kağıdı"), a.video_type === "file" && a.video_ref && saver(`/video/${a.video_ref}?indir`, "Video dosyası"))),
      (a.owner || a.admin) && h("div", { className: "row" }, a.owner && link("#/duzenle/" + id, "Düzenle"), a.owner && link("#/rapor/" + id, "Rapor"), !a.owner && h("button", { className: "danger", onclick: run(() => remove(id, "/kesfet")) }, "Yönetici olarak sil")))));
}
async function remove(id, back) {
  if (!confirm("Etkinlik ve tüm sonuçları kalıcı olarak silinecek. Emin misin?")) return;
  await api("DELETE", "/activities/" + id); dirty = false; go(back);
}
async function play(a, { attempt, questions }) {
  const mineView = view, done = {};
  let player = null, current = null, off = false, over = false, timer, maxT = 0, last = performance.now();
  const box = h("div", { className: "video" }), fill = h("i"), track = h("div", { className: "track", "aria-hidden": "true" }, fill), side = h("div", { "aria-live": "polite" });
  const stops = questions.map(() => h("b")); track.append(...stops);
  app.replaceChildren(h("h2", null, a.title), h("div", { className: "stage" }, h("div", null, box, track), side));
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
      h("div", { className: "row" }, h("button", { className: "main", onclick: () => route() }, "Yeniden çöz"), link(me ? "#/sonuclarim" : "#/kesfet", me ? "Sonuçlarım" : "Diğer etkinlikler")), h("h2", null, "Cevapların"), reviewList(r.review)));
    app.focus(); scrollTo(0, 0);
  }
  const advance = () => { const x = nextQ(); x ? ask(x) : run(finish)(); };
  function ask(x) {
    current = x; draw();
    const at = questions.indexOf(x) + 1, body = h("form", { className: "box" }), title = h("h2", { tabIndex: -1, style: "white-space:pre-wrap" }, x.text);
    const cont = () => { current = null; status(); draw(); if (off || !player || player.ended()) advance(); else player.play(); };
    const label = h("p", { className: "soft" }, `Soru ${at}/${questions.length}` + (x.points ? ` · ${x.points} puan` : " · Bilgi"));
    if (x.type === "note") {
      body.append(label, title, h("button", { className: "main" }, "Devam et"));
      body.onsubmit = run(async () => { await api("POST", `/attempts/${attempt}/answer`, { question: x.id }); done[x.id] = "ok"; cont(); });
    } else {
      const opts = x.type === "choice" ? x.options.map((o, i) => h("label", { className: "opt" }, h("input", { type: x.multi ? "checkbox" : "radio", name: "o", value: i }), h("span", null, o))) : [];
      const input = x.type === "text" && h("input", { maxLength: 500, autocomplete: "off", "aria-label": "Cevabın" });
      const send = h("button", { className: "main", style: "margin-top:10px" }, "Cevapla");
      body.append(label, title, ...(x.multi ? [h("p", { className: "soft" }, "Birden fazla doğru şık var.")] : []), ...opts, ...(input ? [input] : []), send);
      body.onsubmit = run(async () => {
        const value = input ? input.value : opts.flatMap((l, i) => (l.firstChild.checked ? [i] : []));
        const r = await api("POST", `/attempts/${attempt}/answer`, { question: x.id, value });
        done[x.id] = r.ok ? "ok" : "no";
        body.onsubmit = e => e.preventDefault();
        opts.forEach((l, i) => { l.firstChild.disabled = true; if (r.answer.includes(i)) { l.classList.add("ok"); l.append(h("b", null, "✓")); } else if (value.includes(i)) { l.classList.add("no"); l.append(h("b", null, "✗")); } });
        if (input) input.readOnly = true;
        const next = h("button", { type: "button", className: "main", onclick: cont }, "Devam et");
        send.replaceWith(h("div", null, h("p", { className: "verdict " + done[x.id], style: "margin-top:10px" }, r.ok ? "Doğru!" : "Yanlış"), !r.ok && input && h("p", null, "Kabul edilen cevap: " + r.correct.join(" / ")), r.why && h("p", null, r.why), next));
        draw(); next.focus();
      });
    }
    side.replaceChildren(body); title.focus({ preventScroll: true }); body.scrollIntoView({ block: "nearest" });
  }
  const broken = () => {
    if (off) return; off = true; clearInterval(timer);
    box.replaceWith(h("div", { className: "box" }, h("h2", null, "Video burada açılamadı"), a.video_type === "youtube" ? h("p", null, "Video sahibi başka sitelerde oynatmayı kapatmış olabilir. ", h("a", { href: "https://www.youtube.com/watch?v=" + a.video_ref, target: "_blank", rel: "noopener" }, "YouTube'da izleyip"), " soruları buradan çözebilirsin.") : h("p", null, "Tarayıcın bu dosyayı oynatamıyor olabilir."), h("button", { onclick: () => { if (!current) advance(); } }, "Soruları göster")));
  };
  box.addEventListener("videoerror", broken);
  leave = () => { clearInterval(timer); try { player?.destroy(); } catch {} };
  status(); draw();
  try {
    const p = await makePlayer(box, a.video_type, a.video_ref, { onEnd: () => { if (!current && !over && player) advance(); }, onPlay: () => { if (current) player?.pause(); } });
    if (view !== mineView) return p.destroy();
    player = p;
  } catch { if (view === mineView) broken(); return; }
  if (off) return;
  player.play(); draw();
  timer = setInterval(() => {
    const now = performance.now(), room = ((now - last) / 1000) * 2 + 1.5; last = now;
    if (current || over) return;
    let t = player.time();
    if (a.no_seek) { if (t > maxT + room) { player.seek(maxT); t = maxT; } else maxT = Math.max(maxT, t); }
    const x = nextQ();
    if (x && t >= x.time && (x.time > 0 || player.playing())) { player.pause(); if (t > x.time + 1.5) { player.seek(x.time); maxT = x.time; } ask(x); }
    else draw();
  }, 250);
}
const reviewList = l => h("div", null, l.map((x, i) => h("div", { className: "box" }, h("p", { className: "verdict " + (x.right ? "ok" : "no") }, x.right ? "Doğru" : "Yanlış"), h("h3", null, `${i + 1}. ${x.text}`), h("p", null, "Cevap: " + (x.given ?? "Boş")), !x.right && h("p", null, "Doğrusu: " + x.correct.join(" / ")), x.why && h("p", { className: "soft" }, x.why))));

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
    const sum = h("summary"), title = () => (sum.textContent = `${mmss(x.time)} · ${x.text || (x.type === "note" ? "Boş not" : "Boş soru")}`); title();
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
      h("div", { className: "row" }, h("button", { type: "button", onclick: () => { player?.seek(x.time); player?.pause(); box.scrollIntoView({ block: "center" }); } }, "Videoda göster"),
        h("button", { type: "button", className: "danger", onclick: () => { if (!confirm("Bu soru silinsin mi?")) return; a.questions.splice(a.questions.indexOf(x), 1); touch(); drawList(); } }, "Sil"))));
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
  const share = h("button", { hidden: a.visibility === "draft", onclick: () => copy(shareUrl(id)) }, "Bağlantıyı kopyala");
  const cur = (k, el) => { el.value = a[k]; el.oninput = () => { a[k] = el.value; touch(); }; return el; };
  app.replaceChildren(
    h("div", { className: "savebar row between" }, state, h("div", { className: "row", style: "margin:0" }, share, link("#/e/" + id, "Dene"), h("button", { className: "main", onclick: run(save) }, "Kaydet"))),
    h("div", { className: "stage" },
      h("div", null, box, videoInfo, h("div", { className: "row" }, [["choice", "Çoktan seçmeli"], ["tf", "Doğru / yanlış"], ["text", "Kısa cevap"], ["note", "Bilgi notu"]].map(([t, n]) => h("button", { onclick: () => add(t) }, "+ " + n))), list),
      h("div", null,
        h("div", { className: "box" }, h("h2", null, "Etkinlik"), field("Başlık", cur("title", h("input", { maxLength: 150 }))), field("Açıklama", cur("description", h("textarea", { maxLength: 2000 }))),
          field("Kimler açabilir?", cur("visibility", h("select", null, h("option", { value: "draft" }, "Yalnızca ben (taslak)"), h("option", { value: "link" }, "Bağlantıya sahip herkes"), h("option", { value: "public" }, "Herkes, Keşfet'te de görünsün")))),
          check("Çözenler soru kağıdını ve yüklediğim videoyu indirebilsin", a.allow_download, v => { a.allow_download = v; touch(); }), check("İleri sarmayı engelle", a.no_seek, v => { a.no_seek = v; touch(); })),
        h("div", { className: "box" }, h("h2", null, "Video"), field("YouTube bağlantısı", url), h("p", null, h("button", { onclick: () => { const v = ytId(url.value); if (!v) return toast("Bu bir YouTube bağlantısına benzemiyor."); Object.assign(a, { video_type: "youtube", video_ref: v }); touch(); showVideo(); } }, "Bu videoyu kullan")),
          field(`Ya da dosya yükle (MP4 veya WebM, en fazla ${maxMb} MB)`, upload), bar, h("p", { className: "soft" }, "Yalnızca sana ait ya da kullanma iznin olan videoları yükle.")),
        h("div", { className: "box" }, h("h2", null, "İndir"), h("div", { className: "row" }, link("#/kagit/" + id, "Soru kağıdı"), saver(`/api/activities/${id}/export.json`, "Etkinlik dosyası"), saver(`/api/activities/${id}/results.csv`, "Sonuçlar (CSV)")), h("p", { className: "soft" }, "Son kaydedilen hali indirilir. Etkinlik dosyasını başka bir hesapta “Dosyadan al” ile açabilirsin.")),
        h("div", { className: "row" }, h("button", { onclick: run(async () => { const n = await api("POST", "/activities", { ...a, title: a.title + " (kopya)", visibility: "draft" }); dirty = false; go("/duzenle/" + n.id); }) }, "Kopyasını çıkar"), h("button", { className: "danger", onclick: run(() => remove(id, "/etkinliklerim")) }, "Etkinliği sil")))));
  drawList(); showVideo();
}

/* ---------- rapor ve kağıt ---------- */
async function report(id) {
  const r = await api("GET", `/activities/${id}/report`), n = r.attempts.length, avg = n ? Math.round(r.attempts.reduce((s, t) => s + t.score, 0) / n) : 0;
  app.replaceChildren(h("div", { className: "row between" }, h("h1", null, r.title), h("div", { className: "row" }, link("#/duzenle/" + id, "Düzenle"), n > 0 && saver(`/api/activities/${id}/results.csv`, "Sonuçları indir", "main"))),
    ...(n ? [h("div", { className: "nums" }, h("div", null, h("b", null, n), "tamamlanan deneme"), h("div", null, h("b", null, avg), "ortalama puan")),
      h("h2", null, "Sorulara göre doğru oranı"), ...r.stats.map((s, i) => { const p = s.answered ? Math.round((100 * s.right) / s.answered) : 0; return h("div", null, h("div", null, `${i + 1}. ${s.text} `, h("b", null, s.answered ? `%${p}` : "cevap yok")), h("div", { className: "meter" }, h("i", { style: `width:${p}%` }))); }),
      h("h2", { style: "margin-top:28px" }, "Çözenler"), ...r.attempts.map(t => h("details", { className: "q" }, h("summary", null, h("b", null, `${t.name}: ${t.score}`), ` · ${t.points}/${t.max_points} puan · ${date(t.finished)}${t.guest ? " · misafir" : ""}`),
        h("div", null, reviewList(t.review), h("button", { className: "danger", onclick: run(async () => { if (!confirm("Bu sonuç silinsin mi?")) return; await api("DELETE", "/attempts/" + t.id); route(); }) }, "Bu sonucu sil"))))]
      : [h("p", null, "Henüz bitiren yok. Etkinliği yayınlayıp bağlantısını paylaşınca sonuçlar burada toplanır.")]));
}
async function paper(id) {
  const p = await api("GET", `/activities/${id}/paper`), key = h("div", { hidden: true, style: "break-before:page" }, h("h2", null, "Cevap anahtarı"), h("ol", null, p.questions.map(x => h("li", null, (x.correct || []).join(" / ")))));
  app.replaceChildren(h("div", { className: "paper" }, h("div", { className: "row noprint" }, h("button", { className: "main", onclick: () => print() }, "Yazdır ya da PDF kaydet"), link("#/e/" + id, "Etkinliğe dön"), p.owner && check("Cevap anahtarını ekle", false, v => (key.hidden = !v))),
    h("h1", null, p.title), h("p", null, "Ad: ______________________________   Tarih: ______________"),
    h("ol", null, p.questions.map(x => h("li", null, h("b", null, x.text), ` (${x.points} puan)`, x.type === "choice" ? h("ol", null, x.options.map(o => h("li", null, o))) : h("div", { className: "blank" })))), key));
}

/* ---------- yönlendirme ---------- */
async function whoami() { const r = await api("GET", "/me"); me = r.user; if (!me) setToken(null); maxMb = r.maxVideoMb; }
const PAGES = [[/^\/$/, home], [/^\/giris$/, () => auth(false)], [/^\/kayit$/, () => auth(true)], [/^\/kesfet$/, explore], [/^\/etkinliklerim$/, mine, 1], [/^\/sonuclarim$/, results, 1], [/^\/hesap$/, account, 1],
  [/^\/e\/([\w-]+)$/, activity], [/^\/duzenle\/([\w-]+)$/, editor, 1], [/^\/rapor\/([\w-]+)$/, report, 1], [/^\/kagit\/([\w-]+)$/, paper]];
let here = location.hash;
async function route() {
  if (dirty && location.hash !== here && !confirm("Kaydedilmemiş değişiklikler var. Sayfadan çıkılsın mı?")) return history.replaceState(null, "", here || "#/");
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
