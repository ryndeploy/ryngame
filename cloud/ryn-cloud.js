/* RYN GAME 클라우드 세이브
   게임 페이지 <head>에 아래 두 줄을 넣으면 붙습니다. 게임 코드는 건드리지 않습니다.
     <script>window.RYN_CLOUD={game:"bookwarden",prefixes:["bookwarden_"]}</script>
     <script src="https://ryngame.com/cloud/ryn-cloud.js"></script>
   - 로그인하지 않으면 지금처럼 이 브라우저에만 저장됩니다.
   - 로그인하면 prefixes로 시작하는 localStorage 항목을 계정(Supabase saves 표)에도 저장합니다.
   - 로그인 상태는 .ryngame.com 쿠키에 두어 네 게임이 같이 씁니다.
   - 계정은 아이디 + 비밀번호. 아이디는 안에서 아이디@id.ryngame.com 으로 바꿔 Supabase에 넣습니다(메일은 보내지 않음).
   - 비밀번호를 잊으면 복구 코드로 바꿉니다 (supabase/recovery.sql). */
(() => {
  "use strict";
  const CFG = window.RYN_CLOUD || {};
  const GAME = CFG.game;
  const PREFIXES = CFG.prefixes || [];
  if (!GAME || !PREFIXES.length || window.__rynCloud) return;
  window.__rynCloud = true;

  const SB_URL = "https://volkkbecppvsevdsyugk.supabase.co";
  const SB_KEY = "sb_publishable_Sh4GlcwSoTq6hFANgj2ApQ_9two3uts";
  const LIB = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/dist/umd/supabase.js";
  const LIB_SRI = "sha384-52qrr4g2otI6DO3GY9aVkrMvpcIQmZsUFXzMF3SqV/x7cWDxfdXmNBaNj1lio1MV";
  const META = "ryn_cloud_meta_" + GAME;     // 마지막으로 계정과 맞춘 상태 {user, hash, at}
  const LOCAL_AT = "ryn_cloud_local_" + GAME; // 이 기기에서 세이브가 마지막으로 바뀐 시각

  /* ── localStorage 감시 ── */
  let LS = null;
  try { LS = window.localStorage; } catch (e) {}
  if (!LS) return;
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
  const setMeta = (user, h, at) => { try { rawSet.call(LS, META, JSON.stringify({ user, hash: h, at })); } catch (e) {} };
  const applyCloud = data => {
    applying = true;
    try {
      Object.keys(snap()).forEach(k => rawRemove.call(LS, k));
      Object.entries(data || {}).forEach(([k, v]) => { if (mine(k) && typeof v === "string") rawSet.call(LS, k, v); });
    } finally { applying = false; }
  };

  /* ── 로그인 상태: .ryngame.com 쿠키 (네 게임 공유) ── */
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

  /* ── 화면 (Shadow DOM: 게임 CSS와 섞이지 않게) ── */
  const host = document.createElement("div");
  host.id = "ryn-cloud";
  const root = host.attachShadow({ mode: "open" });
  const POS = CFG.position || "bottom-right";
  const [py, px] = POS.split("-");
  root.innerHTML = `<style>
    :host{all:initial}
    *{box-sizing:border-box;margin:0;font-family:'IBM Plex Sans KR','Apple SD Gothic Neo','Malgun Gothic',sans-serif;word-break:keep-all}
    .pill{position:fixed;${py}:calc(10px + env(safe-area-inset-${py},0px));${px}:10px;z-index:2147483000;display:flex;align-items:center;gap:6px;min-height:32px;padding:0 12px;border:1px solid #3a3a44;border-radius:999px;background:rgba(17,17,19,.82);color:#d9d8d4;font-size:12.5px;font-weight:500;cursor:pointer;opacity:.72;transition:opacity .2s,border-color .2s;backdrop-filter:blur(6px)}
    .pill:hover,.pill:focus-visible{opacity:1;border-color:#5b6fd8;outline:none}
    .dot{width:7px;height:7px;border-radius:50%;background:#6b6a72}
    .dot.ok{background:#5b6fd8}.dot.busy{background:#e8c25a}.dot.err{background:#e2501a}
    .wrap{position:fixed;inset:0;z-index:2147483001;display:none;align-items:center;justify-content:center;padding:16px;background:rgba(8,8,10,.72)}
    .wrap.on{display:flex}
    .box{width:min(380px,100%);max-height:calc(100vh - 32px);overflow:auto;padding:22px;border:1px solid #2f2f35;border-radius:8px;background:#1a1a1e;color:#f2f1ee;font-size:14.5px;line-height:1.6}
    h2{font-family:'Black Han Sans','Apple SD Gothic Neo',sans-serif;font-weight:400;font-size:22px;line-height:1.2;margin-bottom:8px}
    p{color:#b9b8bf;font-size:13.5px}
    .col{display:flex;flex-direction:column;gap:8px;margin-top:16px}
    button,input{font:inherit;font-size:14.5px;min-height:44px;border-radius:4px}
    button{display:flex;align-items:center;justify-content:center;gap:8px;padding:0 14px;border:1px solid #3a3a44;background:#222227;color:#f2f1ee;font-weight:600;cursor:pointer}
    button:hover{border-color:#5b6fd8}
    button.main{background:#191970;border-color:#5b6fd8;color:#fff}
    button.google{background:#f2f1ee;color:#1a1a1e;border-color:#f2f1ee}
    button.kakao{background:#fee500;color:#191600;border-color:#fee500}
    button.link{min-height:36px;border:0;background:none;color:#a09fa6;font-weight:500;text-decoration:underline}
    button:disabled{opacity:.5;cursor:default}
    input{width:100%;padding:0 12px;border:1px solid #3a3a44;background:#111113;color:#f2f1ee}
    input:focus{outline:2px solid #5b6fd8;outline-offset:1px}
    .or{display:flex;align-items:center;gap:10px;margin:14px 0 2px;color:#6b6a72;font-size:12.5px}
    .or::before,.or::after{content:"";flex:1;height:1px;background:#2f2f35}
    .row{display:flex;gap:8px}.row button{flex:1}
    .msg{min-height:1.4em;margin-top:10px;font-size:13px;color:#9fb0ff}
    .msg.err{color:#f08a60}
    .who{margin-top:12px;padding:10px 12px;border:1px solid #2f2f35;border-radius:4px;background:#111113;font-size:13.5px}
    .who b{display:block;color:#f2f1ee;font-weight:600;overflow-wrap:anywhere}
    .who span{color:#a09fa6}
    .choice button{flex-direction:column;align-items:flex-start;gap:0;padding:10px 14px;text-align:left}
    .choice small{font-weight:400;color:#a09fa6;font-size:12.5px}
    .code{margin-top:14px;padding:14px;border:1px dashed #5b6fd8;border-radius:4px;background:#111113;font-family:ui-monospace,Menlo,Consolas,monospace;font-size:19px;font-weight:600;letter-spacing:.06em;text-align:center;user-select:all;-webkit-user-select:all}
    .note{margin-top:10px;font-size:12.5px;color:#8f8e96}
    .links{display:flex;justify-content:space-between;gap:8px}
    .hide{display:none!important}
  </style>
  <button class="pill" id="pill" type="button" aria-haspopup="dialog"><span class="dot" id="dot"></span><span id="pillTxt">로그인</span></button>
  <div class="wrap" id="wrap" role="dialog" aria-modal="true" aria-labelledby="ttl">
    <div class="box" id="box">
      <section id="vOut">
        <h2 id="ttl">RYN GAME 계정</h2>
        <p>로그인하면 세이브가 계정에도 저장되어 다른 기기에서도 이어서 할 수 있습니다. 로그인하지 않아도 지금처럼 이 브라우저에 저장됩니다.</p>
        <form class="col" id="fEmail" novalidate>
          <input id="em" type="text" autocomplete="username" autocapitalize="none" spellcheck="false" placeholder="아이디 (영문 소문자·숫자·_ 4~20자)" aria-label="아이디" required>
          <input id="pw" type="password" autocomplete="current-password" placeholder="비밀번호 (6자 이상)" aria-label="비밀번호" minlength="6" required>
          <div class="row"><button class="main" id="bIn" type="submit">로그인</button><button id="bUp" type="button">가입하기</button></div>
        </form>
        <div class="msg" id="msgOut" role="status"></div>
        <p class="note">비밀번호를 잊으면 가입할 때 받는 복구 코드로만 찾을 수 있습니다.</p>
        <div class="links"><button class="link" id="bForgot" type="button">비밀번호 찾기</button><button class="link" id="bClose1" type="button">닫기</button></div>
      </section>
      <section id="vIn" class="hide">
        <h2>RYN GAME 계정</h2>
        <div class="who"><b id="whoName"></b><span id="whoSync"></span></div>
        <div class="col">
          <button class="main" id="bNow" type="button">지금 계정에 저장</button>
          <button id="bNewCode" type="button">복구 코드 새로 받기</button>
          <button id="bOut" type="button">로그아웃</button>
        </div>
        <p style="margin-top:10px">로그아웃해도 이 브라우저의 세이브는 지워지지 않습니다.</p>
        <div class="msg" id="msgIn" role="status"></div>
        <button class="link" id="bClose2" type="button">닫기</button>
      </section>
      <section id="vReset" class="hide">
        <h2>비밀번호 찾기</h2>
        <p>아이디와 가입할 때 받은 복구 코드를 넣고, 새 비밀번호를 정해 주세요.</p>
        <form class="col" id="fReset" novalidate>
          <input id="rId" type="text" autocomplete="username" autocapitalize="none" spellcheck="false" placeholder="아이디" aria-label="아이디">
          <input id="rCode" type="text" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="복구 코드 (XXXX-XXXX-XXXX-XXXX)" aria-label="복구 코드">
          <input id="rPw" type="password" autocomplete="new-password" placeholder="새 비밀번호 (6자 이상)" aria-label="새 비밀번호">
          <button class="main" id="bReset" type="submit">비밀번호 바꾸기</button>
        </form>
        <div class="msg" id="msgReset" role="status"></div>
        <button class="link" id="bBack" type="button">로그인으로 돌아가기</button>
      </section>
      <section id="vCode" class="hide">
        <h2>복구 코드</h2>
        <p id="codeLead"></p>
        <div class="code" id="codeTxt"></div>
        <div class="col"><button id="bCopy" type="button">코드 복사</button><button class="main" id="bAck" type="button">적어 뒀습니다</button></div>
        <div class="msg" id="msgCode" role="status"></div>
      </section>
      <section id="vAsk" class="hide">
        <h2>어느 세이브를 쓸까요?</h2>
        <p>로그인하기 전에 이 브라우저에서 하던 세이브가 계정의 세이브와 다릅니다. 고르지 않은 쪽은 덮어쓰여 사라집니다.</p>
        <div class="col choice">
          <button id="bUseLocal" type="button">이 브라우저에서 하던 세이브 쓰기<small id="tLocal"></small></button>
          <button id="bUseCloud" type="button">계정의 세이브 쓰기<small id="tCloud"></small></button>
        </div>
      </section>
    </div>
  </div>`;
  const $ = id => root.getElementById(id);
  const mount = () => { if (!host.isConnected) document.body.appendChild(host); };
  if (document.body) mount(); else document.addEventListener("DOMContentLoaded", mount);

  const fmt = t => {
    if (!t) return "알 수 없음";
    const d = new Date(t); if (isNaN(d)) return "알 수 없음";
    const p = n => String(n).padStart(2, "0");
    return `${d.getFullYear()}.${p(d.getMonth() + 1)}.${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
  };
  const pill = (txt, state) => { $("pillTxt").textContent = txt; $("dot").className = "dot" + (state ? " " + state : ""); };
  const say = (id, t, err) => { const m = $(id); m.textContent = t || ""; m.classList.toggle("err", !!err); };
  const view = v => { ["vOut", "vIn", "vAsk", "vReset", "vCode"].forEach(x => $(x).classList.toggle("hide", x !== v)); };
  let lastFocus = null, mustAck = false, pendingLogin = null;
  const open = v => { if (v) view(v); lastFocus = document.activeElement; $("wrap").classList.add("on"); const f = $(v || "vOut").querySelector("input,button"); if (f) f.focus(); };
  const close = () => { if (asking || mustAck) return; $("wrap").classList.remove("on"); if (lastFocus && lastFocus.focus) lastFocus.focus(); };
  ["bClose1", "bClose2"].forEach(id => $(id).onclick = close);
  $("wrap").addEventListener("click", e => { if (e.target === $("wrap")) close(); });
  root.addEventListener("keydown", e => { if (e.key === "Escape") close(); e.stopPropagation(); });
  root.addEventListener("keyup", e => e.stopPropagation());

  const KO = m => {
    m = String(m || "");
    if (/Invalid login credentials/i.test(m)) return "아이디 또는 비밀번호가 맞지 않습니다.";
    if (/already registered|already been registered/i.test(m)) return "이미 쓰고 있는 아이디입니다.";
    if (/Email not confirmed/i.test(m)) return "가입 확인 메일의 링크를 먼저 눌러 주세요.";
    if (/Password should be at least/i.test(m)) return "비밀번호는 6자 이상이어야 합니다.";
    if (/valid email|invalid format|Unable to validate email/i.test(m)) return "아이디를 다시 확인해 주세요.";
    if (/rate limit|too many/i.test(m)) return "요청이 너무 많습니다. 잠시 뒤 다시 시도해 주세요.";
    if (/fetch|network/i.test(m)) return "인터넷 연결을 확인해 주세요.";
    return "문제가 생겼습니다. 잠시 뒤 다시 시도해 주세요. (" + m + ")";
  };

  /* ── Supabase ── */
  let sb = null, user = null, ready = false, timer = null, busy = false, again = false, asking = false;

  async function upload() {
    if (!sb || !user || !ready || asking) return;
    if (busy) { again = true; return; }
    busy = true; pill("저장 중…", "busy");
    const data = snap(), h = hash(data), at = new Date().toISOString();
    try {
      const { error } = await sb.from("saves").upsert({ user_id: user.id, game: GAME, data, updated_at: at }, { onConflict: "user_id,game" });
      if (error) throw error;
      setMeta(user.id, h, at);
      pill("계정에 저장됨", "ok"); $("whoSync").textContent = "마지막 저장 " + fmt(at);
    } catch (e) {
      pill("저장 실패", "err"); say("msgIn", KO(e.message), true);
    } finally {
      busy = false;
      if (again) { again = false; schedule(); }
    }
  }
  function schedule() { if (!user || !ready) return; clearTimeout(timer); timer = setTimeout(upload, 2500); }
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden" && timer) { clearTimeout(timer); timer = null; upload(); } });

  function ask(localAt, cloudAt) {
    return new Promise(res => {
      asking = true;
      $("tLocal").textContent = "마지막 변경 " + fmt(localAt);
      $("tCloud").textContent = "마지막 저장 " + fmt(cloudAt);
      $("bUseLocal").onclick = () => { asking = false; res("local"); };
      $("bUseCloud").onclick = () => { asking = false; res("cloud"); };
      open("vAsk");
    });
  }

  async function syncOnLogin() {
    ready = false; pill("확인 중…", "busy");
    const { data: row, error } = await sb.from("saves").select("data,updated_at").eq("game", GAME).maybeSingle();
    if (error) { pill("불러오기 실패", "err"); say("msgIn", KO(error.message), true); return; }
    const local = snap(), lh = hash(local), empty = !Object.keys(local).length;
    const meta = readJSON(META);
    const same = meta && meta.user === user.id;
    let reload = false;
    if (!row) {
      ready = true;
      if (!empty) await upload(); else { setMeta(user.id, lh, null); pill("계정에 저장됨", "ok"); }
      return;
    }
    const ch = hash(row.data);
    if (ch === lh) { setMeta(user.id, lh, row.updated_at); }
    else if (empty || (same && meta.hash === lh)) { applyCloud(row.data); setMeta(user.id, ch, row.updated_at); reload = true; }
    else if (same && meta.hash === ch) { ready = true; await upload(); return; }
    else {
      const pick = await ask(Number(rawGet.call(LS, LOCAL_AT)) || null, row.updated_at);
      $("wrap").classList.remove("on");
      if (pick === "cloud") { applyCloud(row.data); setMeta(user.id, ch, row.updated_at); reload = true; }
      else { ready = true; await upload(); return; }
    }
    if (reload) { location.reload(); return; }
    ready = true;
    pill("계정에 저장됨", "ok"); $("whoSync").textContent = "마지막 저장 " + fmt(row.updated_at);
  }

  function showUser(u) {
    user = u;
    const keep = mustAck || asking;
    if (!u) { ready = false; pill("로그인", ""); if (!keep) view("vOut"); return; }
    $("whoName").textContent = (u.email || "").replace(/@id\.ryngame\.com$/, "") || "로그인됨";
    if (!keep) view("vIn");
  }

  async function start() {
    sb = window.supabase.createClient(SB_URL, SB_KEY, {
      auth: { storage: cookieStore, storageKey: "ryn-auth", flowType: "pkce", detectSessionInUrl: true, persistSession: true, autoRefreshToken: true }
    });
    let last = null;
    sb.auth.onAuthStateChange((ev, session) => {
      const u = session ? session.user : null;
      const id = u ? u.id : null;
      if (id === last) { if (u) user = u; return; }
      last = id;
      showUser(u);
      if (u) setTimeout(() => syncOnLogin().catch(e => { pill("불러오기 실패", "err"); say("msgIn", KO(e.message), true); }), 0);
    });
    // 로그인 뒤 돌아온 주소에서 ?code=… 지우기
    const url = new URL(location.href);
    if (url.searchParams.has("code")) { await sb.auth.getSession(); url.searchParams.delete("code"); history.replaceState(history.state, "", url.pathname + url.search + url.hash); }
  }

  $("pill").onclick = () => open(user ? "vIn" : "vOut");
  const ID_RE = /^[a-z0-9_]{4,20}$/;
  const toEmail = id => id.includes("@") ? id : id + "@id.ryngame.com";
  const creds = () => ({ id: $("em").value.trim().toLowerCase(), password: $("pw").value });
  const lock = on => ["bIn", "bUp"].forEach(id => $(id).disabled = on);
  function showCode(code, lead) {
    mustAck = true;
    $("codeTxt").textContent = code; $("codeLead").textContent = lead; say("msgCode", "");
    open("vCode");
  }
  $("bCopy").onclick = () => {
    const t = $("codeTxt").textContent;
    (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(() => say("msgCode", "복사했습니다. 메모장 같은 곳에 붙여넣어 두세요."), () => say("msgCode", "복사가 안 됩니다. 코드를 직접 적어 두세요.", true));
  };
  $("bAck").onclick = async () => {
    mustAck = false;
    if (pendingLogin) {
      const c = pendingLogin; pendingLogin = null;
      $("bAck").disabled = true;
      const { error } = await sb.auth.signInWithPassword(c);
      $("bAck").disabled = false;
      if (error) { view("vOut"); say("msgOut", KO(error.message), true); return; }
    }
    view(user ? "vIn" : "vOut"); close();
  };
  async function newCode(lead) {
    const { data, error } = await sb.rpc("set_recovery_code");
    if (error || !data) { view("vIn"); open("vIn"); say("msgIn", "복구 코드를 받지 못했습니다. 계정 창의 「복구 코드 새로 받기」를 눌러 주세요.", true); return; }
    showCode(data, lead);
  }
  $("fEmail").onsubmit = async e => {
    e.preventDefault(); if (!sb) return;
    const c = creds(); if (!c.id || !c.password) return say("msgOut", "아이디와 비밀번호를 넣어 주세요.", true);
    lock(true); say("msgOut", "로그인 중…");
    const { error } = await sb.auth.signInWithPassword({ email: toEmail(c.id), password: c.password });
    lock(false);
    if (error) say("msgOut", KO(error.message), true); else { say("msgOut", ""); $("pw").value = ""; if (!asking) close(); }
  };
  $("bUp").onclick = async () => {
    if (!sb) return;
    const c = creds();
    if (!ID_RE.test(c.id)) return say("msgOut", "아이디는 영문 소문자, 숫자, _로 4~20자입니다.", true);
    if (c.password.length < 6) return say("msgOut", "비밀번호는 6자 이상이어야 합니다.", true);
    lock(true); say("msgOut", "가입 중…");
    const { data, error } = await sb.auth.signUp({ email: toEmail(c.id), password: c.password });
    lock(false);
    if (error) return say("msgOut", KO(error.message), true);
    $("pw").value = ""; say("msgOut", "");
    if (data.session) await newCode("가입을 마쳤습니다. 비밀번호를 잊었을 때 이 코드가 있어야 찾을 수 있습니다. 지금 한 번만 보여 드리니 따로 적어 두세요.");
  };
  $("bForgot").onclick = () => { $("rId").value = $("em").value.trim().toLowerCase(); say("msgReset", ""); open("vReset"); };
  $("bBack").onclick = () => open("vOut");
  $("fReset").onsubmit = async e => {
    e.preventDefault(); if (!sb) return;
    const id = $("rId").value.trim().toLowerCase(), code = $("rCode").value.trim(), pw = $("rPw").value;
    if (!id || !code) return say("msgReset", "아이디와 복구 코드를 넣어 주세요.", true);
    if (pw.length < 6) return say("msgReset", "새 비밀번호는 6자 이상이어야 합니다.", true);
    $("bReset").disabled = true; say("msgReset", "확인 중…");
    const { data, error } = await sb.rpc("reset_password_with_code", { p_username: id, p_code: code, p_new_password: pw });
    $("bReset").disabled = false;
    if (error) return say("msgReset", KO(error.message), true);
    if (!data || !data.ok) {
      const m = { bad_code: "아이디 또는 복구 코드가 맞지 않습니다.", locked: "틀린 시도가 많아 15분 동안 막혔습니다. 잠시 뒤 다시 해 주세요.", weak_password: "새 비밀번호는 6자 이상이어야 합니다." };
      return say("msgReset", m[data && data.error] || "문제가 생겼습니다. 잠시 뒤 다시 시도해 주세요.", true);
    }
    $("rCode").value = ""; $("rPw").value = "";
    pendingLogin = { email: toEmail(id), password: pw };
    showCode(data.code, "비밀번호를 바꿨습니다. 예전 복구 코드는 이제 쓸 수 없으니, 아래 새 코드를 따로 적어 두세요. 「적어 뒀습니다」를 누르면 로그인됩니다.");
  };
  $("bNewCode").onclick = () => newCode("새 복구 코드입니다. 예전 코드는 이제 쓸 수 없습니다. 따로 적어 두세요.");
  $("bNow").onclick = () => { clearTimeout(timer); say("msgIn", ""); upload(); };
  $("bOut").onclick = async () => {
    clearTimeout(timer);
    if (timer !== null) await upload();
    await sb.auth.signOut();
    try { rawRemove.call(LS, META); } catch (e) {}
    say("msgOut", "로그아웃했습니다. 이 브라우저의 세이브는 그대로 있습니다.");
  };

  const s = document.createElement("script");
  s.src = LIB; s.integrity = LIB_SRI; s.crossOrigin = "anonymous"; s.async = true;
  s.onload = () => start().catch(() => pill("로그인 불가", "err"));
  s.onerror = () => pill("로그인 불가", "err");
  (document.head || document.documentElement).appendChild(s);
})();
