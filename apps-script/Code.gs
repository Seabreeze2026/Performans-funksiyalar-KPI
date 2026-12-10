/**
 * Performans: funksiyalar və KPI. Apps Script arxa planı.
 * Google Sheet-ə bağlı (Extensions > Apps Script) layihə kimi yerləşdirilir.
 * Veb tətbiq: "Execute as: Me", "Who has access: Anyone".
 * Parollar açıq saxlanmır: Hesablar səhifəsində Duz + SHA-256 hash.
 */
var W = { f: 0.3, d: 0.3, k: 0.4 };          // yekun çəkilər: fərdi 30, funksiya 30, KPI 40
var TOKEN_TTL = 6 * 3600, MAX_FAIL = 5, LOCK_SEC = 600;

var VER = "2026-12-10-d";   // yeni kodun deploy olunub-olunmadığını görmək üçün
function doGet(e) { return out({ ok: true, name: "Performans API", ver: VER }); }
function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    var req = JSON.parse(e.postData.contents || "{}");
    var a = req.action;
    if (a === "login") return out(login(req));
    var acct = auth(req.token);
    if (!acct) return out({ ok: false, error: "Sessiya bitib, yenidən daxil olun.", auth: true });
    if (/^(save|reset|approve|hr_unapprove)$/.test(a)) lock.waitLock(20000);
    switch (a) {
      case "me": return out(me(acct));
      case "emp": return out(empData(acct, req.emp));
      case "save": return out(save(acct, req));
      case "reset": return out(resetRow(acct, req.emp));
      case "approve": return out(approve(acct));
      case "hr_data": return out(hrData(acct));
      case "hr_unapprove": return out(hrUnapprove(acct, req.ev));
      case "logout": CacheService.getScriptCache().remove("t_" + req.token); return out({ ok: true });
    }
    return out({ ok: false, error: "Naməlum əməliyyat" });
  } catch (err) {
    return out({ ok: false, error: String(err && err.message || err) });
  } finally { try { lock.releaseLock(); } catch (x) {} }
}
function out(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

/* ---------- Sheet köməkçiləri ---------- */
function rows(name) {
  var sh = SpreadsheetApp.getActive().getSheetByName(name);
  if (!sh) return [];
  var v = sh.getDataRange().getValues(); v.shift(); return v;
}
function sheet(name) { return SpreadsheetApp.getActive().getSheetByName(name); }
function sha(s) { return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s, Utilities.Charset.UTF_8).map(function (b) { return ("0" + (b & 255).toString(16)).slice(-2); }).join(""); }
function safeEq(a, b) { if (a.length !== b.length) return false; var r = 0; for (var i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i); return r === 0; }

/* ---------- Keş: sürət üçün dəyişməyən məlumat 6 saat saxlanır. Sheet-də İşçilər/Hesablar/KPI/Funksiyalar dəyişsəniz clearCache() işə salın ---------- */
var TTL = 21600;
function cget(k) { var v = CacheService.getScriptCache().get(k); return v ? JSON.parse(v) : null; }
function cput(k, o) { try { CacheService.getScriptCache().put(k, JSON.stringify(o), TTL); } catch (e) {} }
function accounts() { var a = cget("acc"); if (!a) { a = rows("Hesablar"); cput("acc", a); } return a; }
function clearCache() {
  var c = CacheService.getScriptCache(), keys = ["acc", "emps", "cnt", "fk"];
  rows("İşçilər").forEach(function (r) { keys.push("ed_" + r[0]); });
  c.removeAll(keys);
}

/* ---------- Giriş ---------- */
function login(req) {
  var u = String(req.login || "").trim().toLowerCase(), p = String(req.password || "");
  if (!u || !p) return { ok: false, error: "Login və parolu daxil edin." };
  var cache = CacheService.getScriptCache(), fk = "f_" + u, fails = Number(cache.get(fk) || 0);
  if (fails >= MAX_FAIL) return { ok: false, error: "Çox sayda uğursuz cəhd. 10 dəqiqə sonra yenidən cəhd edin." };
  var acc = accounts().filter(function (r) { return String(r[2]).toLowerCase() === u && r[7] !== 0 && String(r[7]).toLowerCase() !== "false"; })[0];
  var good = acc && safeEq(sha(acc[3] + p), String(acc[4]));
  if (!good) { cache.put(fk, String(fails + 1), LOCK_SEC); return { ok: false, error: "Login və ya parol yanlışdır." }; }
  cache.remove(fk);
  var token = Utilities.getUuid() + Utilities.getUuid();
  var user = { id: acc[0], name: acc[1], role: acc[5], all: Number(acc[6]) === 1 };
  cache.put("t_" + token, JSON.stringify(user), TOKEN_TTL);
  /* ilk ekran məlumatı eyni cavabda gəlir: ayrıca sorğu gözlənmir */
  var init = user.role === "hr" ? hrData(user) : me(user);
  return { ok: true, token: token, user: user, init: init };
}
function auth(token) {
  if (!token) return null;
  var v = CacheService.getScriptCache().get("t_" + token);
  return v ? JSON.parse(v) : null;
}

/* ---------- Məlumat ---------- */
function employees() {
  var e = cget("emps");
  if (!e) { e = rows("İşçilər").map(function (r) { return { id: r[0], dept: r[1], unit: r[2], name: r[3], pos: r[4], q1: r[5], q2: r[6], must: r[7] }; }); cput("emps", e); }
  return e;
}
function fkMap() {
  var m = cget("fk");
  if (!m) { m = {}; rows("Fərdi").forEach(function (r) { if (r[0] && r[1] !== "" && !isNaN(Number(r[1]))) m[r[0]] = Number(r[1]); }); cput("fk", m); }
  return m;
}
function ratingRows(filter) {
  return rows("Qiymətlər").filter(function (r) { return r[0] && (!filter || filter(r)); }).map(function (r) {
    var j = {}; try { j = JSON.parse(r[3] || "{}"); } catch (e) {}
    return { emp: r[0], ev: r[1], must: Number(r[2]) === 1, j: j, done: Number(r[4]) === 1, at: r[5] };
  });
}
function approvedSet() { var s = {}; rows("Təsdiqlər").forEach(function (r) { s[r[0]] = r[1]; }); return s; }
function total(d, k, fk) {
  if (d == null && k == null) return null;          // qiymətlənəcək heç nə yoxdur
  var p = [];
  if (d != null) p.push([W.d, d]);
  if (k != null) p.push([W.k, k]);
  if (fk != null) p.push([W.f, fk]);                // çatışmayan hissənin çəkisi qalanlara bölüşdürülür
  var sw = 0, s = 0; p.forEach(function (x) { sw += x[0]; s += x[0] * x[1]; });
  return Math.round(s / sw);
}
/* İşçi üzrə funksiya və KPI sayı. Heç biri olmayan işçi qiymətləndirilmir */
function buildLists() {
  var all = {}, c = {};
  function slot(id) { return all[id] || (all[id] = { f: [], k: [] }); }
  rows("Funksiyalar").forEach(function (r) { if (r[0]) slot(r[0]).f.push({ n: r[1], t: r[2] }); });
  rows("KPI").forEach(function (r) {
    if (r[0]) slot(r[0]).k.push({ t: r[1], d: r[2], meyar: r[3], op: r[4], target: r[5] === "" ? null : Number(r[5]), unit: r[6], dir: r[7], w: r[8] === "" ? null : Number(r[8]), wsrc: r[9], st: r[10] });
  });
  var put = {};
  Object.keys(all).forEach(function (id) { c[id] = { f: all[id].f.length, k: all[id].k.length }; put["ed_" + id] = JSON.stringify(all[id]); });
  try { CacheService.getScriptCache().putAll(put, TTL); } catch (e) {}
  cput("cnt", c);
  return all;
}
function counts() { var c = cget("cnt"); if (!c) { buildLists(); c = cget("cnt") || {}; } return c; }
function empLists(id) { var d = cget("ed_" + id); if (d) return d; var all = buildLists(); return all[id] || { f: [], k: [] }; }
/* Rəhbərin görə biləcəyi işçilər: məcburi və "Digər" */
var HIDDEN_FROM_ALL = /Əməyin mühafizəsi/i;   // bu şöbəni yalnız məcburi qiymətləndiricisi görür
function visible(acct, emps) {
  return emps.filter(function (e) {
    if (e.must === acct.id) return true;
    if (HIDDEN_FROM_ALL.test(String(e.unit || ""))) return false;   // Əməyin mühafizəsi şöbəsini yalnız öz qiymətləndiricisi görür
    return e.q1 === acct.id && !!e.q2;               // yalnız öz şöbəsi (Qiymətləndirən 1), başqa şöbə yox. "Hamısını görür" bayrağı artıq istifadə olunmur
  }).map(function (e) { return Object.assign({ grp: e.must === acct.id ? "main" : "opt" }, e); });
}

function me(acct) {
  if (acct.role === "hr") return { ok: true, user: acct };
  var emps = visible(acct, employees()), rr = ratingRows(function (r) { return r[1] === acct.id; }), fk = fkMap(), cn = counts();
  var mine = {}; rr.forEach(function (r) { if (r.ev === acct.id) mine[r.emp] = r; });
  var ap = approvedSet();
  emps.forEach(function (e) {
    var r = mine[e.id];
    var c = cn[e.id] || { f: 0, k: 0 };
    e.nf = c.f; e.nk = c.k; e.empty = !(c.f + c.k);
    e.done = !!(r && r.done); e.d = r ? r.j.d : null; e.k = r ? r.j.k : null; e.fk = fk[e.id] == null ? null : fk[e.id];
    e.t = r && r.done ? total(r.j.d, r.j.k, e.fk) : null; e.started = !!r;
    /* sürət: qiymətləndirəcəyi işçilərin funksiya/KPI siyahısı və saxlanmış qiyməti ilk cavabda gəlir, ayrıca sorğu lazım olmur */
    if (!e.empty && e.grp === "main") { var l = empLists(e.id); e.L = l; e.m = r ? r.j : null; }
  });
  return { ok: true, ver: VER, user: acct, emps: emps, approved: ap[acct.id] || null, fkReady: Object.keys(fk).length > 0 };
}

function empData(acct, id) {
  var e = employees().filter(function (x) { return x.id === id; })[0];
  if (!e) throw new Error("İşçi tapılmadı");
  var vis = visible(acct, [e]);
  if (!vis.length) throw new Error("Bu işçini görmək icazəniz yoxdur");
  var lists = empLists(id), funcs = lists.f, kpis = lists.k;
  var rr = ratingRows(function (r) { return r[0] === id; });
  var names = {}; accounts().forEach(function (r) { names[r[0]] = r[1]; });
  var fk = fkMap();
  var mineRow = rr.filter(function (r) { return r.ev === acct.id; })[0];
  var others = rr.filter(function (r) { return r.ev !== acct.id && r.done; }).map(function (r) {
    return { ev: r.ev, name: names[r.ev] || r.ev, must: r.must, d: r.j.d, k: r.j.k, t: total(r.j.d, r.j.k, fk[id]), at: r.at, rating: r.must ? r.j : null };
  });
  return { ok: true, emp: vis[0], funcs: funcs, kpis: kpis, mine: mineRow ? mineRow.j : null, done: !!(mineRow && mineRow.done), others: others, fk: fk[id] == null ? null : fk[id], locked: !!approvedSet()[acct.id] && e.must === acct.id };
}

function save(acct, req) {
  if (acct.role !== "mgr") throw new Error("İcazə yoxdur");
  var e = employees().filter(function (x) { return x.id === req.emp; })[0];
  if (!e || !visible(acct, [e]).length) throw new Error("İşçi üzrə icazə yoxdur");
  var must = e.must === acct.id ? 1 : 0;
  if (must && approvedSet()[acct.id]) throw new Error("Təsdiq edilib, dəyişiklik üçün HR ilə əlaqə saxlayın.");
  var data = req.data || {};
  if (JSON.stringify(data).length > 40000) throw new Error("Məlumat çox böyükdür");
  var sh = sheet("Qiymətlər"), v = sh.getDataRange().getValues(), row = -1;
  for (var i = 1; i < v.length; i++) if (v[i][0] === req.emp && v[i][1] === acct.id) { row = i + 1; break; }
  var rec = [req.emp, acct.id, must, JSON.stringify(data), req.done ? 1 : 0, new Date()];
  if (row > 0) sh.getRange(row, 1, 1, 6).setValues([rec]); else sh.appendRow(rec);
  return { ok: true, at: new Date().toISOString() };
}

function resetRow(acct, emp) {
  var e = employees().filter(function (x) { return x.id === emp; })[0];
  if (e && e.must === acct.id && approvedSet()[acct.id]) throw new Error("Təsdiq edilib");
  var sh = sheet("Qiymətlər"), v = sh.getDataRange().getValues();
  for (var i = v.length - 1; i >= 1; i--) if (v[i][0] === emp && v[i][1] === acct.id) sh.deleteRow(i + 1);
  return { ok: true };
}

function approve(acct) {
  if (acct.role !== "mgr") throw new Error("İcazə yoxdur");
  var cn = counts();
  var must = employees().filter(function (e) { return e.must === acct.id && cn[e.id]; }), rr = ratingRows();
  var pending = must.filter(function (e) { return !rr.some(function (r) { return r.emp === e.id && r.ev === acct.id && r.done; }); });
  if (pending.length) throw new Error("Qiymətləndirilməli " + pending.length + " işçi qalıb.");
  if (!approvedSet()[acct.id]) sheet("Təsdiqlər").appendRow([acct.id, new Date(), acct.name]);
  return { ok: true };
}

/* ---------- HR ---------- */
function hrData(acct) {
  if (acct.role !== "hr") throw new Error("İcazə yoxdur");
  var emps = employees(), rr = ratingRows(), fk = fkMap(), ap = approvedSet(), names = {}, cn = counts();
  var accts = accounts().filter(function (r) { return r[5] === "mgr"; });
  accts.forEach(function (r) { names[r[0]] = r[1]; });
  var evs = accts.map(function (a) {
    var must = emps.filter(function (e) { return e.must === a[0] && cn[e.id]; });
    var my = rr.filter(function (r) { return r.ev === a[0] && r.must; });
    var done = my.filter(function (r) { return r.done; });
    var ts = done.map(function (r) { return total(r.j.d, r.j.k, fk[r.emp]); }).filter(function (x) { return x != null; });
    var mq = done.map(function (r) { return r.j.mqs; }).filter(function (x) { return typeof x === "number"; });
    var dc = {}; must.forEach(function (e) { dc[e.dept] = (dc[e.dept] || 0) + 1; });
    var dept = Object.keys(dc).sort(function (x, y) { return dc[y] - dc[x]; })[0] || "";
    return { id: a[0], name: a[1], dept: dept, team: must.length, done: done.length, vol: rr.filter(function (r) { return r.ev === a[0] && !r.must && r.done; }).length,
      avg: ts.length ? Math.round(ts.reduce(function (s, x) { return s + x; }, 0) / ts.length) : null, mqs: mq.length ? Math.round(mq.reduce(function (s, x) { return s + x; }, 0) / mq.length) : null, approved: ap[a[0]] || null };
  }).filter(function (e) { return e.team > 0 || e.vol > 0; });
  var res = emps.map(function (e) {
    var r = rr.filter(function (x) { return x.emp === e.id && x.ev === e.must && x.done; })[0];
    return { id: e.id, name: e.name, pos: e.pos, dept: e.dept, unit: e.unit, ev: e.must, evName: names[e.must] || "", empty: !cn[e.id], d: r ? r.j.d : null, k: r ? r.j.k : null, fk: fk[e.id] == null ? null : fk[e.id], t: r ? total(r.j.d, r.j.k, fk[e.id]) : null };
  });
  return { ok: true, evs: evs, res: res, fkReady: Object.keys(fk).length > 0 };
}
function hrUnapprove(acct, ev) {
  if (acct.role !== "hr") throw new Error("İcazə yoxdur");
  var sh = sheet("Təsdiqlər"), v = sh.getDataRange().getValues();
  for (var i = v.length - 1; i >= 1; i--) if (v[i][0] === ev) sh.deleteRow(i + 1);
  return { ok: true };
}

/* Bir dəfə əl ilə işə salın: "Fərdi" səhifəsini yaradır (fərdi keyfiyyət balları: İşçi ID, Bal 0-100) */
function setup() {
  var ss = SpreadsheetApp.getActive();
  if (!ss.getSheetByName("Fərdi")) {
    var sh = ss.insertSheet("Fərdi");
    sh.getRange(1, 1, 1, 2).setValues([["İşçi ID", "Fərdi keyfiyyət balı (0-100)"]]);
    sh.setFrozenRows(1);
  }
}

/* Keşi əvvəlcədən doldurur: 5 dəqiqədən bir işə salmaq üçün (installWarmTrigger bir dəfə əl ilə işə salınır) */
function warm() { accounts(); employees(); counts(); fkMap(); }
function installWarmTrigger() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === "warm") ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger("warm").timeBased().everyMinutes(5).create();
}
