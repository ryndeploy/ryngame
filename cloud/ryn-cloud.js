/* RYN GAME 계정 · 클라우드 세이브 (공용 파일)
   - 사이트(index.html)는 window.RYN_ACCOUNT로 로그인, 가입, 복구 코드, 로그아웃을 합니다. 창은 index.html이 그립니다.
   - 게임 페이지는 <head>에 아래 두 줄을 넣습니다. 게임 코드는 건드리지 않습니다.
       <script>window.RYN_CLOUD={game:"bookwarden",prefixes:["bookwarden_"]}</script>
       <script src="https://ryngame.com/cloud/ryn-cloud.js"></script>
     로그인되어 있으면 세이브를 계정에 조용히 저장하고 불러옵니다. 화면에는 아무것도 띄우지 않습니다.
     두 기기의 세이브가 다를 때만 「어느 세이브를 쓸까요?」를 묻고, 저장에 실패하면 잠깐 알립니다.
   - 로그인 상태는 .ryngame.com 쿠키에 두어 사이트와 네 게임이 함께 씁니다.
   - 아이디는 아이디@id.ryngame.com 으로 바꿔 Supabase에 넣습니다(메일은 보내지 않음). */
(() => {
  "use strict";
  if (window.__rynCloud) return;
  window.__rynCloud = true;

  const SB_URL = "https://volkkbecppvsevdsyugk.supabase.co";
  const SB_KEY = "sb_publishable_Sh4GlcwSoTq6hFANgj2ApQ_9two3uts";
  const LIB = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/dist/umd/supabase.js";
  const LIB_SRI = "sha384-52qrr4g2otI6DO3GY9aVkrMvpcIQmZsUFXzMF3SqV/x7cWDxfdXmNBaNj1lio1MV";

  const CFG = window.RYN_CLOUD || {};
  const GAME = CFG.game || "";
  const PREFIXES = CFG.prefixes || [];
  const GAME_MODE = !!(GAME && PREFIXES.length);
  const META = "ryn_cloud_meta_" + GAME;       // 마지막으로 계정과 맞춘 상태 {user, hash, at}
  const LOCAL_AT = "ryn_cloud_local_" + GAME;  // 이 기기에서 세이브가 마지막으로 바뀐 시각

  /* ── 로그인 상태 쿠키 (.ryngame.com 공유) ── */
  const onRyn = /(^|\.)ryngame\.com$/.test(location.hostname);
  const ATTR = "; path=/; SameSite=Lax" + (location.protocol === "https:" ? "; Secure" : "") + (onRyn ? "; domain=.ryngame.com" : "");
  const readCookie = n => { const m = document.cookie.match(new RegExp("(?:^|; )" + n.replace(/\./g, "\\.") + "=([^;]*)")); return m ? m[1] : null; };
  const CHUNK = 3000;
  const cookieStore = {
    getItem(k) {
      let s = "";
      for (let i = 0; i < 20; i++) { const v = readCookie(k + "." + i); if (v == null) break; s += v; }
      try { return s ? decodeURIComponent(s) : null; } catch (e) { return null; }
    },
    setItem(k, v) {
      this.removeItem(k);
      const e = encodeURIComponent(v);
      for (let i = 0; i * CHUNK < e.length; i++) document.cookie = k + "." + i + "=" + e.slice(i * CHUNK, (i + 1) * CHUNK) + "; max-age=31536000" + ATTR;
    },
    removeItem(k) {
      for (let i = 0; i < 20; i++) { if (readCookie(k + "." + i) == null) break; document.cookie = k + "." + i + "=; max-age=0" + ATTR; }
    }
  };

  /* ── 공통 ── */
  const ID_RE = /^[a-z0-9_]{4,20}$/;
  const toEmail = id => id + "@id.ryngame.com";
  const KO = m => {
    m = String(m || "");
    if (/Invalid login credentials/i.test(m)) return "아이디 또는 비밀번호가 맞지 않습니다.";
    if (/already registered|already been registered/i.test(m)) return "이미 쓰고 있는 아이디입니다.";
    if (/Password should be at least/i.test(m)) return "비밀번호는 6자 이상이어야 합니다.";
    if (/valid email|invalid format|Unable to validate email/i.test(m)) return "아이디를 다시 확인해 주세요.";
    if (/rate limit|too many/i.test(m)) return "요청이 너무 많습니다. 잠시 뒤 다시 시도해 주세요.";
    if (/fetch|network|Failed to/i.test(m)) return "인터넷 연결을 확인해 주세요.";
    return "문제가 생겼습니다. 잠시 뒤 다시 시도해 주세요.";
  };

  /* ── 계정 API (사이트가 씁니다. 준비되기 전에 불리면 준비될 때까지 기다립니다) ── */
  let sb = null, user = null, synced = false;
  let resolveReady, rejectReady;
  const ready = new Promise((res, rej) => { resolveReady = res; rejectReady = rej; });
  ready.catch(() => {});
  const subs = [];
  const emit = () => subs.forEach(f => { try { f(user); } catch (e) {} });
  const LIB_FAIL = { msg: "인터넷 연결을 확인해 주세요. 페이지를 새로고침해 보세요." };

  window.RYN_ACCOUNT = {
    user: () => user,
    onChange(f) { subs.push(f); f(user); },
    async signIn(id, password) {
      try { await ready; } catch (e) { return LIB_FAIL.msg; }
      const { error } = await sb.auth.signInWithPassword({ email: toEmail(id), password });
      return error ? KO(error.message) : "";
    },
    async signUp(id, password) {
      try { await ready; } catch (e) { return LIB_FAIL; }
      if (!ID_RE.test(id)) return { msg: "아이디는 영문 소문자, 숫자, _로 4~20자입니다." };
      if (password.length < 6) return { msg: "비밀번호는 6자 이상이어야 합니다." };
      const { data, error } = await sb.auth.signUp({ email: toEmail(id), password });
      if (error) return { msg: KO(error.message) };
      return { signedIn: !!data.session };
    },
    async newCode() {
      try { await ready; } catch (e) { return LIB_FAIL; }
      const { data, error } = await sb.rpc("set_recovery_code");
      if (error || !data) return { msg: "복구 코드를 받지 못했습니다. 잠시 뒤 다시 해 주세요." };
      return { code: data };
    },
    async resetWithCode(id, code, password) {
      try { await ready; } catch (e) { return LIB_FAIL; }
      if (password.length < 6) return { msg: "새 비밀번호는 6자 이상이어야 합니다." };
      const { data, error } = await sb.rpc("reset_password_with_code", { p_username: id, p_code: code, p_new_password: password });
      if (error) return { msg: KO(error.message) };
      if (!data || !data.ok) {
        const m = { bad_code: "아이디 또는 복구 코드가 맞지 않습니다.", locked: "틀린 시도가 많아 15분 동안 막혔습니다. 잠시 뒤 다시 해 주세요.", weak_password: "새 비밀번호는 6자 이상이어야 합니다." };
        return { msg: m[data && data.error] || "문제가 생겼습니다. 잠시 뒤 다시 시도해 주세요." };
      }
      return { code: data.code };
    },
    async signOut() {
      try { await ready; } catch (e) { return; }
      await sb.auth.signOut();
    },
    async getProfile() {
      try { await ready; } catch (e) { return null; }
      if (!user) return {};
      const { data, error } = await sb.from("profiles").select("birth_date,nickname,contact_email").eq("user_id", user.id).maybeSingle();
      return error ? null : (data || {});
    },
    async setBirthDate(dateStr) {
      try { await ready; } catch (e) { return LIB_FAIL; }
      if (!user) return { msg: "로그인한 뒤 입력할 수 있습니다." };
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr || "")) return { msg: "생년월일을 골라 주세요." };
      const d = new Date(dateStr + "T00:00:00");
      if (isNaN(d) || d > new Date() || d.getFullYear() < 1900) return { msg: "생년월일을 다시 확인해 주세요." };
      const { error } = await sb.from("profiles").upsert({ user_id: user.id, birth_date: dateStr }, { onConflict: "user_id" });
      if (error) return { msg: /birth_date_locked/.test(error.message) ? "생년월일은 한 번 정하면 바꿀 수 없습니다." : "저장하지 못했습니다. 잠시 뒤 다시 해 주세요." };
      return {};
    },
    async saveInfo(nickname, contactEmail) {
      try { await ready; } catch (e) { return LIB_FAIL; }
      if (!user) return { msg: "로그인한 뒤 저장할 수 있습니다." };
      const nick = String(nickname || "").trim();
      const mail = String(contactEmail || "").trim();
      if (nick.length > 20) return { msg: "닉네임은 20자까지입니다." };
      if (mail && (mail.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail))) return { msg: "연락 이메일 형식을 확인해 주세요." };
      const { error } = await sb.from("profiles").upsert({ user_id: user.id, nickname: nick || null, contact_email: mail || null }, { onConflict: "user_id" });
      return error ? { msg: "저장하지 못했습니다. 잠시 뒤 다시 해 주세요." } : {};
    },
    async sendSuggestion(text, game) {
      try { await ready; } catch (e) { return LIB_FAIL; }
      if (!user) return { msg: "로그인한 뒤 건의를 보낼 수 있습니다." };
      const t = String(text || "").trim();
      if (!t) return { msg: "건의 내용을 적어 주세요." };
      if (t.length > 1000) return { msg: "1000자까지 보낼 수 있습니다." };
      const { error } = await sb.from("suggestions").insert({ body: t, game: game || "site" });
      if (error) return { msg: /row-level|policy|violates/i.test(error.message) ? "오늘은 여기까지 보낼 수 있습니다. (하루 5건)" : KO(error.message) };
      return {};
    },
    async mySuggestions() {
      try { await ready; } catch (e) { return null; }
      if (!user) return [];
      const { data, error } = await sb.from("suggestions").select("game,body,reply,replied_at,created_at").order("created_at", { ascending: false }).limit(30);
      return error ? null : (data || []);
    },
    async poll() {
      try { await ready; } catch (e) { return null; }
      const { data: p, error: e1 } = await sb.from("polls").select("id,question").eq("active", true).limit(1).maybeSingle();
      if (e1) return null;
      if (!p) return false;
      const { data: opts, error: e2 } = await sb.from("poll_options").select("id,label,sort").eq("poll_id", p.id).order("sort");
      const { data: res, error: e3 } = await sb.rpc("poll_results", { p_poll: p.id });
      if (e2 || e3) return null;
      let mine = null;
      if (user) { const { data: m } = await sb.rpc("my_vote", { p_poll: p.id }); mine = m == null ? null : Number(m); }
      const counts = {};
      (res || []).forEach(r => { counts[r.option_id] = Number(r.votes); });
      return { id: p.id, question: p.question, mine, options: (opts || []).map(o => ({ id: o.id, label: o.label, votes: counts[o.id] || 0 })) };
    },
    async vote(pollId, optionId) {
      try { await ready; } catch (e) { return { msg: LIB_FAIL.msg }; }
      if (!user) return { msg: "로그인한 뒤 투표할 수 있습니다." };
      const { error } = await sb.rpc("cast_vote", { p_poll: pollId, p_option: optionId });
      if (error) return { msg: /RYN_NOT_LOGGED_IN/.test(error.message) ? "로그인한 뒤 투표할 수 있습니다." : KO(error.message) };
      return {};
    },
    async saves() {
      try { await ready; } catch (e) { return null; }
      if (!user) return [];
      const { data, error } = await sb.from("saves").select("game,updated_at");
      return error ? null : (data || []);
    }
  };

  /* ── 게임 전용: 세이브 감시와 자동 저장 ── */
  let LS = null, gameStart = null;
  if (GAME_MODE) { try { LS = window.localStorage; } catch (e) {} }
  if (GAME_MODE && LS) {
    const proto = Storage.prototype;
    const rawGet = proto.getItem, rawSet = proto.setItem, rawRemove = proto.removeItem;
    const mine = k => typeof k === "string" && PREFIXES.some(p => k.startsWith(p)) && k !== "bw_test";
    let applying = false;
    const touched = () => {
      if (applying) return;
      try { rawSet.call(LS, LOCAL_AT, String(Date.now())); } catch (e) {}
      schedule();
    };
    proto.setItem = function (k, v) { const r = rawSet.call(this, k, v); if (this === LS && mine(k)) touched(); return r; };
    proto.removeItem = function (k) { const had = this === LS && mine(k) && rawGet.call(this, k) != null; const r = rawRemove.call(this, k); if (had) touched(); return r; };

    const snap = () => {
      const o = {};
      for (let i = 0; i < LS.length; i++) { const k = LS.key(i); if (mine(k)) o[k] = rawGet.call(LS, k); }
      return o;
    };
    const hash = o => {
      const s = JSON.stringify(Object.keys(o || {}).sort().map(k => [k, o[k]]));
      let h = 5381;
      for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
      return (h >>> 0).toString(36) + ":" + s.length;
    };
    const readJSON = k => { try { return JSON.parse(rawGet.call(LS, k)); } catch (e) { return null; } };
    const setMeta = (u, h, at) => { try { rawSet.call(LS, META, JSON.stringify({ user: u, hash: h, at })); } catch (e) {} };
    const applyCloud = data => {
      applying = true;
      try {
        Object.keys(snap()).forEach(k => rawRemove.call(LS, k));
        Object.entries(data || {}).forEach(([k, v]) => { if (mine(k) && typeof v === "string") rawSet.call(LS, k, v); });
      } finally { applying = false; }
    };
    const fmt = t => {
      if (!t) return "알 수 없음";
      const d = new Date(t); if (isNaN(d)) return "알 수 없음";
      const p = n => String(n).padStart(2, "0");
      return `${d.getFullYear()}.${p(d.getMonth() + 1)}.${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
    };

    /* 화면: 세이브가 다를 때 묻는 창과 실패 알림 (Shadow DOM으로 게임 CSS와 섞이지 않게) */
    let shadow = null, toastTimer = null;
    const $ = id => shadow && shadow.getElementById(id);
    const mountUI = () => {
      const host = document.createElement("div");
      host.id = "ryn-cloud";
      shadow = host.attachShadow({ mode: "open" });
      shadow.innerHTML = `<style>
        :host{all:initial}
        *{box-sizing:border-box;margin:0;font-family:'IBM Plex Sans KR','Apple SD Gothic Neo','Malgun Gothic',sans-serif;word-break:keep-all}
        .wrap{position:fixed;inset:0;z-index:2147483001;display:none;align-items:center;justify-content:center;padding:16px;background:rgba(8,8,10,.72)}
        .wrap.on{display:flex}
        .box{width:min(380px,100%);padding:22px;border:1px solid #2f2f35;border-radius:8px;background:#1a1a1e;color:#f2f1ee;font-size:14.5px;line-height:1.6}
        h2{font-family:'Black Han Sans','Apple SD Gothic Neo',sans-serif;font-weight:400;font-size:22px;line-height:1.2;margin-bottom:8px}
        p{color:#b9b8bf;font-size:13.5px}
        .col{display:flex;flex-direction:column;gap:8px;margin-top:16px}
        button{display:flex;flex-direction:column;align-items:flex-start;gap:0;min-height:44px;padding:10px 14px;border:1px solid #3a3a44;border-radius:4px;background:#222227;color:#f2f1ee;font:inherit;font-size:14.5px;font-weight:600;text-align:left;cursor:pointer}
        button:hover{border-color:#5b6fd8}
        small{font-weight:400;color:#a09fa6;font-size:12.5px}
        .toast{position:fixed;left:50%;bottom:calc(16px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);z-index:2147483002;display:none;max-width:calc(100% - 32px);padding:10px 16px;border:1px solid #e2501a;border-radius:6px;background:#111113;color:#f08a60;font-size:13.5px;box-shadow:0 6px 20px rgba(0,0,0,.4)}
        .toast.on{display:block}
      </style>
      <div class="wrap" id="wrap" role="dialog" aria-modal="true" aria-labelledby="ttl">
        <div class="box">
          <h2 id="ttl">어느 세이브를 쓸까요?</h2>
          <p>로그인하기 전에 이 브라우저에서 하던 세이브가 계정의 세이브와 다릅니다. 고르지 않은 쪽은 덮어쓰여 사라집니다.</p>
          <div class="col">
            <button id="bLocal" type="button">이 브라우저에서 하던 세이브 쓰기<small id="tLocal"></small></button>
            <button id="bCloud" type="button">계정의 세이브 쓰기<small id="tCloud"></small></button>
          </div>
        </div>
      </div>
      <div class="toast" id="toast" role="status" aria-live="polite"></div>`;
      document.body.appendChild(host);
    };
    if (document.body) mountUI(); else document.addEventListener("DOMContentLoaded", mountUI);
    const flash = msg => {
      if (!shadow) return;
      const t = $("toast");
      t.textContent = msg; t.classList.add("on");
      clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove("on"), 4000);
    };

    let timer = null, busy = false, again = false, asking = false;

    async function upload() {
      if (!sb || !user || !synced || asking) return;
      if (busy) { again = true; return; }
      busy = true;
      const data = snap(), h = hash(data), at = new Date().toISOString();
      try {
        const { error } = await sb.from("saves").upsert({ user_id: user.id, game: GAME, data, updated_at: at }, { onConflict: "user_id,game" });
        if (error) throw error;
        setMeta(user.id, h, at);
      } catch (e) {
        flash("계정 저장에 실패했습니다. 인터넷 연결을 확인해 주세요.");
      } finally {
        busy = false;
        if (again) { again = false; schedule(); }
      }
    }
    function schedule() { if (!user || !synced) return; clearTimeout(timer); timer = setTimeout(upload, 2500); }
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden" && timer) { clearTimeout(timer); timer = null; upload(); } });

    function ask(localAt, cloudAt) {
      return new Promise(res => {
        asking = true;
        $("tLocal").textContent = "마지막 변경 " + fmt(localAt);
        $("tCloud").textContent = "마지막 저장 " + fmt(cloudAt);
        $("bLocal").onclick = () => { asking = false; $("wrap").classList.remove("on"); res("local"); };
        $("bCloud").onclick = () => { asking = false; $("wrap").classList.remove("on"); res("cloud"); };
        $("wrap").classList.add("on");
      });
    }

    async function syncOnLogin() {
      synced = false;
      const { data: row, error } = await sb.from("saves").select("data,updated_at").eq("game", GAME).maybeSingle();
      if (error) { flash("계정 세이브를 불러오지 못했습니다. 인터넷 연결을 확인해 주세요."); return; }
      const local = snap(), lh = hash(local), empty = !Object.keys(local).length;
      const meta = readJSON(META);
      const same = meta && meta.user === user.id;
      if (!row) {
        synced = true;
        if (!empty) await upload(); else setMeta(user.id, lh, null);
        return;
      }
      const ch = hash(row.data);
      if (ch === lh) { setMeta(user.id, lh, row.updated_at); }
      else if (empty || (same && meta.hash === lh)) { applyCloud(row.data); setMeta(user.id, ch, row.updated_at); location.reload(); return; }
      else if (same && meta.hash === ch) { synced = true; await upload(); return; }
      else {
        const pick = await ask(Number(rawGet.call(LS, LOCAL_AT)) || null, row.updated_at);
        if (pick === "cloud") { applyCloud(row.data); setMeta(user.id, ch, row.updated_at); location.reload(); return; }
        synced = true; await upload(); return;
      }
      synced = true;
    }

    // 로그인 상태가 바뀌면 게임도 맞춥니다 (사이트에서 로그인한 뒤 이 게임을 열었을 때 포함)
    const start = () => {
      let last = null;
      sb.auth.onAuthStateChange((ev, session) => {
        const u = session ? session.user : null;
        const id = u ? u.id : null;
        if (id === last) { if (u) user = u; return; }
        last = id; user = u;
        if (!u) { synced = false; return; }
        setTimeout(() => syncOnLogin().catch(() => flash("계정 세이브를 불러오지 못했습니다. 인터넷 연결을 확인해 주세요.")), 0);
      });
    };
    gameStart = start;
  }

  /* ── Supabase 라이브러리 불러오기 ── */
  const start = () => {
    sb = window.supabase.createClient(SB_URL, SB_KEY, {
      auth: { storage: cookieStore, storageKey: "ryn-auth", flowType: "pkce", detectSessionInUrl: true, persistSession: true, autoRefreshToken: true }
    });
    resolveReady();
    if (gameStart) gameStart();
    // 사이트용: 상태 변화를 화면에 알림
    let last = null;
    sb.auth.onAuthStateChange((ev, session) => {
      const u = session ? session.user : null;
      const id = u ? u.id : null;
      if (id === last) { if (u) user = u; return; }
      last = id; user = u; emit();
    });
    // 로그인 뒤 돌아온 주소에서 ?code=… 지우기
    const url = new URL(location.href);
    if (url.searchParams.has("code")) { sb.auth.getSession().then(() => { url.searchParams.delete("code"); history.replaceState(history.state, "", url.pathname + url.search + url.hash); }); }
  };
  const lib = document.createElement("script");
  lib.src = LIB; lib.integrity = LIB_SRI; lib.crossOrigin = "anonymous"; lib.async = true;
  lib.onload = start;
  lib.onerror = () => rejectReady(new Error("lib"));
  (document.head || document.documentElement).appendChild(lib);
})();
