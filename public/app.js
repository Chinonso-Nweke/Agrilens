(() => {
  // In the Android app the screens are bundled inside it and config.js says where the server is.
  const API_BASE = String(window.AGRILENS_API || "").replace(/\/$/, "");
  // "web" means the screens are hosted separately (Vercel) but it is still a normal website, not the phone app.
  const IS_NATIVE = Boolean(API_BASE) && window.AGRILENS_SHELL !== "web";
  const APK_URL = "https://github.com/Chinonso-Nweke/Agrilens/releases/download/android-latest/AgriLens.apk";
  const app = document.getElementById("app");
  const state = {
    token: localStorage.getItem("agrilens_token"),
    user: JSON.parse(localStorage.getItem("agrilens_user") || "null"),
    authMode: "login",
  };

  const LANGUAGES = I18N.names; // English, Igbo, Pidgin, Français, Español, 日本語, Nederlands
  const tx = I18N.t; // tx("Delete {name}?", { name }) -> translated text
  const tr = I18N.tr; // translate a message that is already a whole sentence
  const naira = (n) =>
    new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", maximumFractionDigits: 0 }).format(n || 0);

  // A plant that was not healthy at its last check should be looked at again after a week.
  const RECHECK_DAYS = 7;
  const daysSince = (iso) => Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
  const recheckDue = (c) =>
    Boolean(c.last_severity && c.last_severity !== "none" && c.last_check_at) &&
    daysSince(c.last_check_at) >= RECHECK_DAYS;

  // Install-to-home-screen prompt (Chrome on Android and desktop).
  let installPrompt = null;
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    installPrompt = e;
    const b = document.getElementById("install");
    if (b) b.hidden = false;
  });
  window.addEventListener("appinstalled", () => {
    installPrompt = null;
    const b = document.getElementById("install");
    if (b) b.hidden = true;
  });

  const currentLanguage = () => LANGUAGES[state.user?.language] || "English";
  // Picks the app's language: loads it, then redraws the screen.
  function setLanguage(code, done) {
    I18N.load(code, done || (() => render()));
  }
  const languageOptions = (selected) =>
    Object.entries(LANGUAGES)
      .map(([code, label]) => `<option value="${code}"${code === (selected || "en") ? " selected" : ""}>${label}</option>`)
      .join("");

  // ---------- theme: auto (follows the phone), light or dark ----------
  const ICONS = {
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>',
    auto: '<circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor"/>',
    jobs: '<path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>',
    late: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    crops: '<path d="M7 20h10"/><path d="M12 20v-9"/><path d="M12 11C12 7 9 5 5 5c0 4 2 6 7 6z"/><path d="M12 13c0-3 2-5 6-5 0 4-2 6-6 6z"/>',
    profit: '<path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
  };
  const icon = (name) => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`;
  const THEMES = ["auto", "light", "dark"];
  const THEME_NAMES = { auto: "Automatic", light: "Light", dark: "Dark" };
  const getTheme = () => {
    try {
      const t = localStorage.getItem("agrilens_theme");
      return THEMES.includes(t) ? t : "auto";
    } catch {
      return "auto";
    }
  };
  function applyTheme(t) {
    const root = document.documentElement;
    if (t === "auto") delete root.dataset.theme;
    else root.dataset.theme = t;
    const dark = t === "dark" || (t === "auto" && window.matchMedia && matchMedia("(prefers-color-scheme: dark)").matches);
    const meta = document.getElementById("themecolor");
    if (meta) meta.setAttribute("content", dark ? "#0D1611" : "#E9EFDF");
    document.querySelectorAll("[data-themebtn]").forEach((b) => {
      b.innerHTML = icon(t === "dark" ? "moon" : t === "light" ? "sun" : "auto");
      b.setAttribute("aria-label", `Theme: ${THEME_NAMES[t]}. Tap to change.`);
      b.title = `Theme: ${THEME_NAMES[t]}`;
    });
  }
  const themeButton = () => `<button class="themebtn" type="button" data-themebtn></button>`;
  document.addEventListener("click", (e) => {
    const btn = e.target.closest && e.target.closest("[data-themebtn]");
    if (!btn) return;
    const next = THEMES[(THEMES.indexOf(getTheme()) + 1) % THEMES.length];
    try { localStorage.setItem("agrilens_theme", next); } catch {}
    applyTheme(next);
    toast(tx("Theme: {name}", { name: tx(THEME_NAMES[next]) }));
  });
  // Theme buttons are drawn with every screen, so fill each new one in as it appears.
  new MutationObserver(() => {
    if (document.querySelector("[data-themebtn]:empty")) applyTheme(getTheme());
  }).observe(app, { childList: true, subtree: true });
  if (window.matchMedia) {
    matchMedia("(prefers-color-scheme: dark)").addEventListener?.("change", () => { if (getTheme() === "auto") applyTheme("auto"); });
  }

  // ---------- helpers ----------
  const esc = (v) =>
    String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  const fmtDate = (s) => {
    if (!s) return "";
    const d = new Date(s.includes("T") ? s : s.replace(" ", "T") + "Z");
    return isNaN(d) ? s : d.toLocaleDateString(I18N.locale(), { day: "numeric", month: "short", year: "numeric" });
  };

  async function api(path, opts = {}) {
    const headers = { ...(opts.headers || {}) };
    if (state.token) headers.Authorization = "Bearer " + state.token;
    let body = opts.body;
    if (body && !(body instanceof FormData)) {
      headers["Content-Type"] = "application/json";
      body = JSON.stringify(body);
    }
    const isGet = !opts.method || opts.method === "GET";
    // Render's free plan puts the server to sleep when idle. While it wakes up (up to a
    // minute) requests fail with 502/503/504 or return Render's HTML page, so we wait and retry.
    const slow = setTimeout(() => showWaking(true), 3500);
    let res;
    try {
      for (let attempt = 0; ; attempt++) {
        try {
          res = await fetch(API_BASE + "/api" + path, { ...opts, headers, body });
        } catch {
          const err = new Error("No internet connection. Check your data or Wi-Fi and try again.");
          err.offline = true;
          throw err;
        }
        const type = res.headers.get("content-type") || "";
        const waking = [502, 503, 504].includes(res.status) || (!type.includes("json") && res.status !== 204);
        if (!waking || !isGet || attempt >= 12) break;
        showWaking(true);
        await new Promise((r) => setTimeout(r, 5000));
      }
    } finally {
      clearTimeout(slow);
      showWaking(false);
    }
    if (res.status === 401 && state.token) {
      signOut();
      const err = new Error("Please sign in again");
      err.status = 401;
      throw err;
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.error || "Something went wrong");
      err.status = res.status;
      throw err;
    }
    return data;
  }

  function setSession(token, user) {
    state.token = token;
    state.user = user;
    localStorage.setItem("agrilens_token", token);
    localStorage.setItem("agrilens_user", JSON.stringify(user));
  }

  function signOut() {
    state.token = null;
    state.user = null;
    localStorage.removeItem("agrilens_token");
    localStorage.removeItem("agrilens_user");
    location.hash = "#/";
    render();
  }

  function listItems(text) {
    return String(text || "")
      .split("\n")
      .map((l) => l.replace(/^\s*[-*•]\s*/, "").trim())
      .filter(Boolean);
  }

  function shell(inner, crumbs = "") {
    return `
      <div class="wrap">
        <header class="bar">
          <a class="brand" href="#/">Agri<span>Lens</span></a>
          <div class="who">
            ${themeButton()}
            <label class="lang"><span class="sr">Language for results</span>
              <select id="lang">${languageOptions(state.user?.language)}</select>
            </label>
            <span class="username">${esc(state.user?.name || "")}</span>
            <button class="linkish" id="signout">Sign out</button>
          </div>
        </header>
        <div class="installrow"><button class="btn ghost small" id="install" hidden>Install AgriLens on this device</button>${
          !IS_NATIVE && /Android/i.test(navigator.userAgent) && !apkDone()
            ? ` <a class="btn ghost small" id="apklink" href="${APK_URL}">Download the Android app</a>`
            : ""
        }</div>
        ${crumbs ? `<nav class="crumbs">${crumbs}</nav>` : ""}
        ${inner}
      </div>`;
  }

  // Once the person has tapped the download link (or installed the PWA), stop offering it.
  function apkDone() {
    // Inside the Android app's WebView (Capacitor), whatever way it loads the screens.
    const cap = window.Capacitor;
    if (cap && ((cap.isNativePlatform && cap.isNativePlatform()) || (cap.getPlatform && cap.getPlatform() !== "web"))) return true;
    if (/; wv\)|\bwv\b/.test(navigator.userAgent)) return true;
    if (location.hostname === "localhost" && location.protocol === "https:") return true;
    try { return localStorage.getItem("agrilens_apk") === "1" || matchMedia("(display-mode: standalone)").matches; } catch { return false; }
  }

  function bindShell() {
    const apk = document.getElementById("apklink");
    if (apk) apk.addEventListener("click", () => {
      try { localStorage.setItem("agrilens_apk", "1"); } catch {}
      setTimeout(() => apk.remove(), 800);
    });
    const b = document.getElementById("signout");
    if (b) b.onclick = signOut;
    const inst = document.getElementById("install");
    if (inst) {
      inst.hidden = !installPrompt;
      inst.onclick = async () => {
        if (!installPrompt) return;
        installPrompt.prompt();
        await installPrompt.userChoice;
        installPrompt = null;
        inst.hidden = true;
      };
    }
    const sel = document.getElementById("lang");
    if (sel) {
      sel.onchange = async () => {
        const language = sel.value;
        try {
          await api("/auth/language", { method: "PATCH", body: { language } });
          state.user = { ...state.user, language };
          localStorage.setItem("agrilens_user", JSON.stringify(state.user));
          setLanguage(language); // the whole screen changes language, not just the results
        } catch (err) {
          sel.value = state.user?.language || "en";
          alert(tr(err.message));
        }
      };
    }
  }

  function showError(container, message) {
    const el = container.querySelector(".msg.err");
    if (el) el.remove();
    if (!message) return;
    const div = document.createElement("div");
    div.className = "msg err";
    div.setAttribute("role", "alert");
    div.textContent = tr(message);
    container.prepend(div);
  }


  // ---------- dashboard, jobs and charts ----------
  const localISO = (d = new Date()) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const short = (n) => {
    const a = Math.abs(n);
    const v = a >= 1e6 ? (a / 1e6).toFixed(a >= 1e7 ? 0 : 1).replace(/\.0$/, "") + "M" : a >= 1e3 ? Math.round(a / 1e3) + "k" : String(Math.round(a));
    return (n < 0 ? "-" : "") + v;
  };
  const monthName = (ym) => new Date(ym + "-01T00:00:00").toLocaleDateString(I18N.locale(), { month: "short" });

  function dueLabel(due, today) {
    const diff = Math.round((Date.parse(due) - Date.parse(today)) / 86400000);
    if (diff < 0) return { text: tx(diff === -1 ? "{n} day late" : "{n} days late", { n: -diff }), cls: "late" };
    if (diff === 0) return { text: "Today", cls: "today" };
    if (diff === 1) return { text: "Tomorrow", cls: "" };
    return { text: fmtDate(due), cls: "" };
  }

  function taskRow(t, today, opts = {}) {
    const due = dueLabel(t.due_on, today);
    const done = Boolean(t.done_at);
    return `<li class="job${done ? " done" : ""}">
      <label class="tick"><input type="checkbox" data-task="${t.id}"${done ? " checked" : ""}>
        <span class="jobtext"><span class="jobtitle">${esc(t.title)}</span>
        <span class="jobmeta">${opts.crop ? `<a href="#/crop/${t.crop_id}">${esc(t.crop_name)}</a> · ${esc(t.farm_name)} · ` : ""}<span class="due ${due.cls}">${done ? "Done" : due.text}</span></span></span>
      </label>
      ${opts.remove ? `<button class="x" type="button" data-deltask="${t.id}" aria-label="Delete job">×</button>` : ""}
    </li>`;
  }

  // Ticking a job: save it, then let the caller refresh.
  function bindTasks(root, after) {
    root.querySelectorAll("input[data-task]").forEach((box) => {
      box.onchange = async () => {
        box.disabled = true;
        try {
          await api(`/tasks/${box.dataset.task}`, { method: "PATCH", body: { done: box.checked } });
          after();
        } catch (err) {
          box.checked = !box.checked;
          box.disabled = false;
          toast(err.message);
        }
      };
    });
    root.querySelectorAll("button[data-deltask]").forEach((b) => {
      b.onclick = async () => {
        try {
          await api(`/tasks/${b.dataset.deltask}`, { method: "DELETE" });
          after();
        } catch (err) {
          toast(err.message);
        }
      };
    });
  }

  function cashChart(cash) {
    const max = Math.max(1, ...cash.flatMap((c) => [c.spent, c.revenue]));
    if (cash.every((c) => !c.spent && !c.revenue)) {
      return `<p class="note">Add costs and harvests in a crop's ledger and your money for the last 6 months shows here.</p>`;
    }
    const W = 320, H = 150, base = 120, top = 14, bw = 16, gap = W / cash.length;
    const bars = cash
      .map((c, i) => {
        const x0 = i * gap + gap / 2;
        const h = (v) => (v / max) * (base - top);
        const bar = (v, dx, cls) =>
          v ? `<rect class="${cls}" x="${x0 + dx}" y="${base - h(v)}" width="${bw}" height="${h(v)}" rx="2"></rect><text class="val" x="${x0 + dx + bw / 2}" y="${base - h(v) - 3}" text-anchor="middle">${short(v)}</text>` : "";
        return `${bar(c.spent, -bw - 1, "b-spent")}${bar(c.revenue, 1, "b-rev")}<text class="lab" x="${x0}" y="${base + 16}" text-anchor="middle">${esc(monthName(c.month))}</text>`;
      })
      .join("");
    const label = "Money in and out by month: " + cash.map((c) => `${monthName(c.month)} spent ${naira(c.spent)}, earned ${naira(c.revenue)}`).join("; ");
    return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}"><line class="axis" x1="0" y1="${base}" x2="${W}" y2="${base}"></line>${bars}</svg>
      <div class="legend"><span><i class="sw spent"></i>Spent</span><span><i class="sw rev"></i>Earned</span></div>`;
  }

  function healthChart(weeks) {
    const total = (w) => w.none + w.mild + w.moderate + w.severe;
    const max = Math.max(...weeks.map(total));
    if (!max) return `<p class="note">Your leaf checks over the last 8 weeks will show here, split by how serious each finding was.</p>`;
    const W = 320, H = 140, base = 112, top = 16, bw = 24, gap = W / weeks.length;
    const cols = weeks
      .map((w, i) => {
        const x = i * gap + (gap - bw) / 2;
        let y = base;
        const seg = ["none", "mild", "moderate", "severe"]
          .map((k) => {
            if (!w[k]) return "";
            const h = (w[k] / max) * (base - top);
            y -= h;
            return `<rect class="s-${k}" x="${x}" y="${y}" width="${bw}" height="${h}"></rect>`;
          })
          .join("");
        const d = new Date(w.week + "T00:00:00");
        const lab = d.toLocaleDateString(I18N.locale(), { day: "numeric", month: "short" });
        return `${seg}${total(w) ? `<text class="val" x="${x + bw / 2}" y="${y - 3}" text-anchor="middle">${total(w)}</text>` : ""}<text class="lab sm" x="${x + bw / 2}" y="${base + 14}" text-anchor="middle">${esc(lab)}</text>`;
      })
      .join("");
    const label = "Leaf checks per week: " + weeks.map((w) => `week of ${w.week}: ${total(w)}`).join("; ");
    return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}"><line class="axis" x1="0" y1="${base}" x2="${W}" y2="${base}"></line>${cols}</svg>
      <div class="legend"><span><i class="sw s-none"></i>Healthy</span><span><i class="sw s-mild"></i>Mild</span><span><i class="sw s-moderate"></i>Moderate</span><span><i class="sw s-severe"></i>Severe</span></div>`;
  }

  function barList(rows, valueOf, labelOf, fmt) {
    const max = Math.max(1, ...rows.map((r) => Math.abs(valueOf(r))));
    return `<ul class="bars">${rows
      .map((r) => {
        const v = valueOf(r);
        return `<li><span class="bl">${labelOf(r)}</span><span class="track"><span class="fill${v < 0 ? " neg" : ""}" style="width:${Math.max(2, (Math.abs(v) / max) * 100)}%"></span></span><span class="bv">${fmt(v)}</span></li>`;
      })
      .join("")}</ul>`;
  }

  function dashboardHtml(d) {
    const hour = new Date().getHours();
    const hello = tx(hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening");
    const t = d.totals;
    const attention = [];
    if (t.overdue) attention.push(`<li class="a-late"><strong>${tx(t.overdue === 1 ? "{n} late job" : "{n} late jobs", { n: t.overdue })}</strong><span>Open them below and tick them off when done.</span></li>`);
    for (const r of d.recheck)
      attention.push(`<li class="a-warn"><strong>${esc(tx("Re-check {crop}", { crop: r.crop }))}</strong><span>${esc(tx("{farm}: {condition} was found {n} days ago.", { farm: r.farm, condition: r.condition, n: r.days }))} <a href="#/crop/${r.crop_id}">Take a new photo</a>.</span></li>`);
    for (const o of d.outbreaks)
      attention.push(`<li class="a-out"><strong>${esc(tx("{condition} near {farm}", { condition: o.condition, farm: o.farm }))}</strong><span>${esc(tx("{n} farms reported it on {crop} within {km} km", { n: o.farms, crop: o.crop, km: o.within_km }))}${esc(tx(o.matches_yours ? ". You have seen it too." : ". Check your own plants."))}</span></li>`);
    for (const w of d.weather)
      for (const a of w.alerts)
        attention.push(`<li class="${a.level === "high" ? "a-late" : "a-warn"}"><strong>${esc(a.title)}</strong><span><a href="#/farm/${w.farm_id}">${esc(w.farm)}</a></span></li>`);

    const today = d.tasks.map((x) => taskRow(x, d.today, { crop: true })).join("");
    const soon = d.upcoming_tasks.map((x) => taskRow(x, d.today, { crop: true })).join("");
    const profit = t.profit;
    return `
      <section class="today" aria-label="Today">
        <div class="hero">
          <p class="eyebrow">${esc(new Date().toLocaleDateString(I18N.locale(), { weekday: "long", day: "numeric", month: "long" }))}</p>
          <h2>${esc(tx("{hello}, {name}", { hello, name: (state.user?.name || "").split(" ")[0] || "farmer" }))}</h2>
          <p class="hero-line">${
            d.tasks.length
              ? attention.length
                ? tx("{a} and {b}.", {
                    a: tx(d.tasks.length === 1 ? "{n} job to do today" : "{n} jobs to do today", { n: d.tasks.length }),
                    b: tx(attention.length === 1 ? "{n} thing to watch" : "{n} things to watch", { n: attention.length }),
                  })
                : tx(d.tasks.length === 1 ? "{n} job to do today." : "{n} jobs to do today.", { n: d.tasks.length })
              : attention.length
              ? tx(attention.length === 1 ? "{n} thing to watch on your farms." : "{n} things to watch on your farms.", { n: attention.length })
              : tx("All clear. Nothing is due today.")
          }</p>
          <div class="tiles">
            <div class="tile"><span class="ti"><b>${t.open_tasks}</b>${icon("jobs")}</span><span>open job${t.open_tasks === 1 ? "" : "s"}</span></div>
            <div class="tile${t.overdue ? " warn" : ""}"><span class="ti"><b>${t.overdue}</b>${icon("late")}</span><span>late</span></div>
            <div class="tile"><span class="ti"><b>${t.crops}</b>${icon("crops")}</span><span>${tx((t.crops === 1 ? "crop" : "crops") + " on {n} " + (t.farms === 1 ? "farm" : "farms"), { n: t.farms })}</span></div>
            <div class="tile${profit < 0 ? " warn" : ""}"><span class="ti"><b>${profit < 0 ? "-" : ""}₦${short(Math.abs(profit))}</b>${icon("profit")}</span><span>${profit < 0 ? "loss" : "profit"} so far</span></div>
          </div>
        </div>
        ${attention.length ? `<h3 class="sec">Needs your attention</h3><ul class="attn">${attention.join("")}</ul>` : ""}
        <h3 class="sec">Jobs for today</h3>
        ${today ? `<ul class="jobs" id="todayjobs">${today}</ul>` : `<p class="note">Nothing due. Jobs from your treatment plans appear here when they are due.</p>`}
        ${soon ? `<h3 class="sec">Coming up</h3><ul class="jobs">${soon}</ul>` : ""}
        <details class="addbox insights" open>
          <summary>Money and crop health</summary>
          <div class="panel">
            <h4>Money in and out, last 6 months</h4>${cashChart(d.cash)}
            ${d.categories.length ? `<h4>Where the money went</h4>${barList(d.categories, (r) => r.amount, (r) => esc(r.category), naira)}` : ""}
            ${d.crop_profit.length ? `<h4>Profit by crop</h4>${barList(d.crop_profit, (r) => r.profit, (r) => `<a href="#/crop/${r.crop_id}">${esc(r.crop)}</a>`, (v) => (v < 0 ? "-" : "") + naira(Math.abs(v)))}` : ""}
            <h4>Leaf checks, last 8 weeks</h4>${healthChart(d.weeks)}
          </div>
        </details>
      </section>`;
  }

  async function loadOutbreaks(farmId) {
    const box = document.getElementById("outbreaks");
    if (!box) return;
    try {
      const { outbreaks, located } = await api(`/farms/${farmId}/outbreaks`);
      if (!located) return;
      if (!outbreaks.length) {
        box.innerHTML = `<p class="note" style="margin:0 0 14px">No clusters of disease reports near this farm in the last 3 weeks.</p>`;
        return;
      }
      box.innerHTML = `<section class="panel outbreak"><h3>Reported near you</h3>
        <p class="note" style="margin:2px 0 10px">Anonymous reports from other farmers in the last 3 weeks.</p>
        <ul class="attn">${outbreaks
          .map((o) => `<li class="a-out"><strong>${esc(o.condition)} on ${esc(o.crop)}</strong><span>${o.farms} farms within ${o.within_km} km, last report ${esc(fmtDate(o.last_seen))}.${o.matches_yours ? " You have seen it too." : " Look closely at your own plants."}</span></li>`)
          .join("")}</ul></section>`;
    } catch {
      box.innerHTML = "";
    }
  }

  async function loadDashboard(box) {
    try {
      const d = await api("/dashboard?today=" + localISO());
      if (!d.totals.farms) { box.innerHTML = ""; return; }
      box.classList.toggle("fresh", !box.dataset.loaded); // charts animate only the first time
      box.dataset.loaded = "1";
      box.innerHTML = dashboardHtml(d);
      bindTasks(box, () => loadDashboard(box));
    } catch (err) {
      if (!err.offline) box.innerHTML = "";
    }
  }

  // ---------- views ----------
  function viewAuth() {
    if (state.authMode === "forgot") return viewForgot();
    const login = state.authMode === "login";
    app.innerHTML = `
      <div class="wrap">
        <div class="authbar"><a class="brand" href="#/">Agri<span>Lens</span></a>${authTools()}</div>
        <div class="auth">
          <div class="pitch">
            <h1>Know what is wrong with your crop before it spreads.</h1>
            <p>Photograph a leaf, get a likely cause and what to do about it, and keep a record for every field.</p>
          </div>
          <div class="panel">
            <h2>${login ? "Sign in" : "Create your account"}</h2>
            <form class="stack" id="authform" style="margin-top:16px" novalidate>
              ${login ? "" : `<label class="field">Your name<input name="name" autocomplete="name" required></label>`}
              <label class="field">Email<input name="email" type="email" autocomplete="email" required></label>
              <label class="field">Password${login ? "" : "<small>At least 8 characters</small>"}
                <input name="password" type="password" autocomplete="${login ? "current-password" : "new-password"}" required>
              </label>
              ${login ? "" : `<label class="field">Language for results<select name="language">${languageOptions(I18N.lang)}</select></label>`}
              <button class="btn" type="submit">${login ? "Sign in" : "Create account"}</button>
            </form>
            ${login ? `<p class="switch"><button class="linkish" id="forgotlink" type="button">Forgot password?</button></p>` : ""}
            <p class="switch">${login ? "New here?" : "Already have an account?"}
              <button class="linkish" id="switchmode">${login ? "Create an account" : "Sign in"}</button>
            </p>
          </div>
        </div>
      </div>`;

    document.getElementById("switchmode").onclick = () => {
      state.authMode = login ? "register" : "login";
      viewAuth();
    };
    const forgot = document.getElementById("forgotlink");
    if (forgot) forgot.onclick = () => { state.authMode = "forgot"; viewAuth(); };
    const form = document.getElementById("authform");
    restoreDraft(form);
    form.onsubmit = async (e) => {
      e.preventDefault();
      const btn = form.querySelector("button[type=submit]");
      btn.disabled = true;
      showError(form, "");
      try {
        const body = Object.fromEntries(new FormData(form));
        const data = await api(`/auth/${login ? "login" : "register"}`, { method: "POST", body });
        if (data.recovery_code) sessionStorage.setItem("agrilens_pending_code", data.recovery_code);
        setSession(data.token, data.user);
        location.hash = "#/";
        setLanguage(data.user.language);
      } catch (err) {
        showError(form, err.message);
        btn.disabled = false;
      }
    };
  }

  // Theme and language switches shown at the top of the signed-out screens.
  const authTools = () => `<div class="who">${themeButton()}
    <label class="lang"><span class="sr">Language for results</span><select id="authlang">${languageOptions(I18N.lang)}</select></label></div>`;

  // Switching language on a signed-out screen keeps what was typed (except passwords).
  document.addEventListener("change", (e) => {
    const el = e.target;
    const isBar = el && el.id === "authlang";
    const isForm = el && el.name === "language" && el.closest && el.closest("#authform");
    if (!isBar && !isForm) return;
    const form = document.getElementById("authform") || document.getElementById("resetform");
    if (form) state.authDraft = { name: form.elements.name?.value || "", email: form.elements.email?.value || "" };
    setLanguage(el.value);
  });
  function restoreDraft(form) {
    const d = state.authDraft;
    if (!form || !d) return;
    if (form.elements.name && d.name) form.elements.name.value = d.name;
    if (form.elements.email && d.email) form.elements.email.value = d.email;
    state.authDraft = null;
  }

  // Forgot password: email + recovery code + new password.
  function viewForgot() {
    app.innerHTML = `
      <div class="wrap">
        <div class="authbar"><a class="brand" href="#/">Agri<span>Lens</span></a>${authTools()}</div>
        <div class="auth">
          <div class="pitch">
            <h1>Forgot your password?</h1>
            <p>Use the recovery code you were shown when you made your account, or the last one you made in <strong>Privacy and data</strong>.</p>
          </div>
          <div class="panel">
            <h2>Set a new password</h2>
            <form class="stack" id="resetform" style="margin-top:16px" novalidate>
              <label class="field">Email<input name="email" type="email" autocomplete="email" required></label>
              <label class="field">Recovery code<small>Looks like ABCD-EFGH-JKLM-NPQR. Capitals and dashes do not matter.</small>
                <input name="code" autocomplete="off" autocapitalize="characters" spellcheck="false" required></label>
              <label class="field">New password<small>At least 8 characters</small>
                <input name="password" type="password" autocomplete="new-password" required></label>
              <button class="btn" type="submit">Reset password</button>
            </form>
            <p class="note" style="margin-top:12px">No code? It cannot be looked up, because we only keep a scrambled copy. If you are still signed in on another device, make a new one in Privacy and data.</p>
            <p class="switch"><button class="linkish" id="backlogin" type="button">Back to sign in</button></p>
          </div>
        </div>
      </div>`;
    document.getElementById("backlogin").onclick = () => { state.authMode = "login"; viewAuth(); };
    const form = document.getElementById("resetform");
    restoreDraft(form);
    form.onsubmit = async (e) => {
      e.preventDefault();
      const btn = form.querySelector("button[type=submit]");
      btn.disabled = true;
      showError(form, "");
      try {
        const data = await api("/auth/reset", { method: "POST", body: Object.fromEntries(new FormData(form)) });
        sessionStorage.setItem("agrilens_pending_code", data.recovery_code);
        state.authMode = "login";
        setSession(data.token, data.user);
        location.hash = "#/";
        setLanguage(data.user.language);
      } catch (err) {
        showError(form, err.message);
        btn.disabled = false;
      }
    };
  }

  // Shown once after sign-up or a password reset, and after making a new code.
  function viewRecovery(code, onDone) {
    code = code || sessionStorage.getItem("agrilens_pending_code");
    app.innerHTML = `
      <div class="wrap">
        <div class="authbar"><a class="brand" href="#/">Agri<span>Lens</span></a>${authTools()}</div>
        <div class="auth">
          <div class="pitch">
            <h1>Keep this code safe.</h1>
            <p>If you ever forget your password, this code is the only way back into your account. It works one time, and then you get a new one.</p>
          </div>
          <div class="panel">
            <h2>Your recovery code</h2>
            <div class="codebox" id="codebox" aria-label="Recovery code">${esc(code)}</div>
            <div class="row2" style="margin-top:12px">
              <button class="btn ghost small" id="copycode" type="button">Copy</button>
              <button class="btn ghost small" id="savecode" type="button">Download</button>
            </div>
            <label class="check" style="margin-top:16px"><input type="checkbox" id="codeok">
              <span>I have saved my recovery code somewhere safe</span></label>
            <button class="btn" id="codedone" type="button" disabled>Continue</button>
          </div>
        </div>
      </div>`;
    const ok = document.getElementById("codeok");
    const go = document.getElementById("codedone");
    ok.onchange = () => { go.disabled = !ok.checked; };
    document.getElementById("copycode").onclick = async () => {
      try { await navigator.clipboard.writeText(code); toast("Copied."); }
      catch { toast("Could not copy. Select the code and copy it by hand."); }
    };
    document.getElementById("savecode").onclick = () =>
      downloadFile("agrilens-recovery-code.txt", "text/plain", `AgriLens recovery code for ${state.user ? state.user.email : "your account"}\n\n${code}\n\nKeep this somewhere safe. It works once.\n`);
    go.onclick = () => {
      sessionStorage.removeItem("agrilens_pending_code");
      if (onDone) onDone(); else render();
    };
  }

  async function viewFarms() {
    app.innerHTML = shell(`<p>Loading your farms…</p>`);
    bindShell();
    try {
      const { farms } = await api("/farms");
      app.innerHTML = shell(`
        <div id="dash"></div>
        <div class="head"><div><h2>Your farms</h2><p class="sub">Pick a farm to see its crops.</p></div></div>
        ${
          farms.length
            ? `<ul class="list">${farms
                .map(
                  (f) => `<li><a class="item farm" href="#/farm/${f.id}">
                    <div><h3>${esc(f.name)}</h3>
                    <div class="meta">${esc(f.location || tx("No location"))}${f.size_hectares ? " · " + esc(tx("{n} ha", { n: f.size_hectares })) : ""} · ${esc(tx(f.crop_count === 1 ? "{n} crop" : "{n} crops", { n: f.crop_count }))}</div></div>
                    <span class="go">Open</span></a></li>`
                )
                .join("")}</ul>`
            : `<div class="empty"><strong>No farms yet</strong>Add your first farm below, then add the crops you grow on it.</div>`
        }
        <details class="addbox" ${farms.length ? "" : "open"}>
          <summary>Add a farm</summary>
          <div class="panel">
            <form class="stack" id="farmform">
              <label class="field">Farm name<input name="name" required></label>
              <div class="row2">
                <label class="field">Location<small>Town and country, like Enugu, Nigeria. Used for weather alerts.</small><input name="location" placeholder="Enugu, Nigeria"></label>
                <label class="field">Size (hectares)<input name="size_hectares" type="number" step="0.01" min="0"></label>
              </div>
              <button class="btn" type="submit">Save farm</button>
            </form>
          </div>
        </details>
        <details class="addbox privacy">
          <summary>Privacy and data</summary>
          <div class="panel">
            <p style="margin:0 0 12px">Your farms, costs, harvests and leaf photos are stored in your account. Photos are also sent to an AI service to get each diagnosis. You can download your data or delete your account at any time.</p>
            <label class="check"><input type="checkbox" id="sharebox" checked>
              <span>Share my disease checks anonymously with nearby farmers<small>Only the disease name, crop and a rough distance are used, and only when at least 2 different farmers report the same thing. Your name and farm are never shown.</small></span></label>
            <form class="stack" id="codeform" style="margin-bottom:16px">
              <label class="field">Recovery code<small>Lets you set a new password if you forget it. Making a new one cancels the old one. Enter your password to confirm.</small>
                <input name="password" type="password" autocomplete="current-password" required></label>
              <button class="btn ghost small" type="submit">Make a new recovery code</button>
            </form>
            <button class="btn ghost small" id="exportbtn" type="button">Download my data</button>
            <form class="stack" id="delform" style="margin-top:16px">
              <label class="field">Delete my account<small>This removes everything and cannot be undone. Enter your password to confirm.</small>
                <input name="password" type="password" autocomplete="current-password" required></label>
              <button class="btn danger" type="submit">Delete account and all data</button>
            </form>
          </div>
        </details>`);
      bindShell();
      loadDashboard(document.getElementById("dash"));

      const share = document.getElementById("sharebox");
      api("/auth/me").then(({ user }) => { share.checked = user.share_signals !== false; }).catch(() => {});
      share.onchange = async () => {
        try {
          await api("/auth/signals", { method: "PATCH", body: { share: share.checked } });
          toast(share.checked ? "Your checks will help nearby farmers." : "Your checks are no longer shared.");
        } catch (err) {
          share.checked = !share.checked;
          toast(err.message);
        }
      };

      const codeForm = document.getElementById("codeform");
      codeForm.onsubmit = async (e) => {
        e.preventDefault();
        showError(codeForm, "");
        try {
          const { recovery_code } = await api("/auth/recovery-code", { method: "POST", body: Object.fromEntries(new FormData(codeForm)) });
          viewRecovery(recovery_code, () => render());
        } catch (err) {
          showError(codeForm, err.message);
        }
      };
      api("/auth/me").then(({ user }) => {
        if (user.has_recovery === false) toast("You have no recovery code yet. Make one in Privacy and data.");
      }).catch(() => {});

      document.getElementById("exportbtn").onclick = async () => {
        try {
          const data = await api("/auth/export");
          downloadFile("agrilens-my-data.json", "application/json", JSON.stringify(data, null, 2));
        } catch (err) {
          toast(err.message);
        }
      };
      const delForm = document.getElementById("delform");
      delForm.onsubmit = async (e) => {
        e.preventDefault();
        showError(delForm, "");
        if (!confirm(tx("Delete your account and all your data? This cannot be undone."))) return;
        try {
          await api("/auth/account", { method: "DELETE", body: { password: delForm.password.value } });
          await queueClearUser();
          signOut();
          toast("Your account and all your data were deleted.");
        } catch (err) {
          showError(delForm, err.message);
        }
      };

      const form = document.getElementById("farmform");
      form.onsubmit = async (e) => {
        e.preventDefault();
        showError(form, "");
        try {
          await api("/farms", { method: "POST", body: Object.fromEntries(new FormData(form)) });
          viewFarms();
        } catch (err) {
          showError(form, err.message);
        }
      };
    } catch (err) {
      app.innerHTML = shell(`<div class="msg err">${esc(err.message)}</div>`);
      bindShell();
    }
  }

  async function viewFarm(id) {
    app.innerHTML = shell(`<p>Loading…</p>`);
    bindShell();
    try {
      const [{ farms }, { crops }] = await Promise.all([api("/farms"), api(`/farms/${id}/crops`)]);
      const farm = farms.find((f) => String(f.id) === String(id));
      if (!farm) throw new Error("Farm not found");
      const farmSpent = crops.reduce((s, c) => s + (c.spent || 0), 0);
      const farmRevenue = crops.reduce((s, c) => s + (c.revenue || 0), 0);
      const farmMoney =
        farmSpent || farmRevenue
          ? ` · ${farmRevenue - farmSpent >= 0 ? "Profit" : "Loss"} ${naira(Math.abs(farmRevenue - farmSpent))}`
          : "";
      app.innerHTML = shell(
        `
        <div class="head">
          <div><h2>${esc(farm.name)}</h2><p class="sub">${esc(farm.location || "No location")}${farm.size_hectares ? " · " + esc(farm.size_hectares) + " ha" : ""}${farmMoney}</p></div>
          <div class="headbtns">
            <a class="btn ghost small" href="#/farm/${farm.id}/report">Farm record</a>
            <button class="btn ghost small" id="delfarm">Delete farm</button>
          </div>
        </div>
        <div id="weather"></div>
        <div id="outbreaks"></div>
        ${
          crops.length
            ? `<ul class="list">${crops
                .map(
                  (c) => `<li><a class="item" href="#/crop/${c.id}">
                    <div><h3>${esc(c.name)}${c.variety ? " (" + esc(c.variety) + ")" : ""}</h3>
                    <div class="meta">${c.planted_on ? esc(tx("Planted {date}", { date: fmtDate(c.planted_on) })) + " · " : ""}${esc(tx(c.diagnosis_count === 1 ? "{n} check" : "{n} checks", { n: c.diagnosis_count }))}${c.spent || c.revenue ? " · " + esc(tx(c.revenue - c.spent >= 0 ? "Profit {amount}" : "Loss {amount}", { amount: naira(Math.abs(c.revenue - c.spent)) })) : ""}</div>
                    ${recheckDue(c) ? `<span class="chip moderate">Re-check due</span>` : ""}${c.tasks_due ? `<span class="chip conf">${esc(tx(c.tasks_due === 1 ? "{n} task due" : "{n} tasks due", { n: c.tasks_due }))}</span>` : ""}</div>
                    <span class="go">Open</span></a></li>`
                )
                .join("")}</ul>`
            : `<div class="empty"><strong>No crops on this farm</strong>Add a crop to start checking leaves.</div>`
        }
        <details class="addbox" ${crops.length ? "" : "open"}>
          <summary>Add a crop</summary>
          <div class="panel">
            <form class="stack" id="cropform">
              <div class="row2">
                <label class="field">Crop<input name="name" placeholder="Cassava, maize, tomato…" required></label>
                <label class="field">Variety<input name="variety" placeholder="Optional"></label>
              </div>
              <div class="row2">
                <label class="field">Planted on<small>Used for the crop calendar</small><input name="planted_on" type="date"></label>
                <label class="field">Expected harvest<input name="expected_harvest" type="date"></label>
              </div>
              <label class="field">Notes<textarea name="notes" rows="2" placeholder="Soil, fertiliser used, anything worth remembering"></textarea></label>
              <button class="btn" type="submit">Save crop</button>
            </form>
          </div>
        </details>`,
        `<a href="#/">Farms</a> / ${esc(farm.name)}`
      );
      bindShell();

      loadWeather(id);
      loadOutbreaks(id);
      document.getElementById("delfarm").onclick = async () => {
        if (!confirm(tx("Delete {name} and all its crops and checks?", { name: farm.name }))) return;
        await api(`/farms/${id}`, { method: "DELETE" });
        location.hash = "#/";
      };
      const form = document.getElementById("cropform");
      form.onsubmit = async (e) => {
        e.preventDefault();
        showError(form, "");
        try {
          await api(`/farms/${id}/crops`, { method: "POST", body: Object.fromEntries(new FormData(form)) });
          viewFarm(id);
        } catch (err) {
          showError(form, err.message);
        }
      };
    } catch (err) {
      app.innerHTML = shell(`<div class="msg err">${esc(err.message)}</div>`, `<a href="#/">Farms</a>`);
      bindShell();
    }
  }

  // Banner shown at the top of a crop: prompts a follow-up check for plants that were unwell.
  function recheckBanner(latest) {
    if (!latest || !latest.severity || latest.severity === "none") return "";
    const days = daysSince(latest.created_at);
    const left = RECHECK_DAYS - days;
    if (left <= 0) {
      return `<div class="banner due" role="status"><strong>Time to re-check</strong>
        ${esc(tx(days === 1 ? "It has been {n} day since the last check ({condition}). Take a new photo to see if the plant is improving." : "It has been {n} days since the last check ({condition}). Take a new photo to see if the plant is improving.", { n: days, condition: latest.condition }))}</div>`;
    }
    return `<div class="banner" role="status"><strong>${esc(tx(left === 1 ? "Re-check in {n} day" : "Re-check in {n} days", { n: left }))}</strong>
      ${esc(tx("The last check found {condition}. A photo in a week shows whether the treatment is working.", { condition: latest.condition }))}</div>`;
  }

  function diagnosisCard(d, prev, cropName) {
    const treat = listItems(d.treatment);
    const prevent = listItems(d.prevention);
    const sev = ["none", "mild", "moderate", "severe"].includes(d.severity) ? d.severity : "none";
    const sevLabel = tx({ none: "No damage", mild: "Mild", moderate: "Moderate", severe: "Severe" }[sev]);
    const progress = { improving: ["none", tx("Improving")], same: ["mild", tx("No change")], worse: ["severe", tx("Getting worse")] }[d.progress];
    const compare = Boolean(progress && prev);
    // WhatsApp is how many farmers share advice, so make that one tap.
    const shareText =
      tx(cropName ? "AgriLens check for {crop}: {condition} ({severity})." : "AgriLens check: {condition} ({severity}).", { crop: cropName, condition: d.condition, severity: sevLabel.toLowerCase() }) +
      (d.summary ? `\n${d.summary}` : "") +
      (treat.length ? `\n\n${tx("What to do:")}\n${treat.map((t) => "- " + t).join("\n")}` : "") +
      `\n\n${location.origin}`;
    const shareHref = "https://wa.me/?text=" + encodeURIComponent(shareText);
    return `
      <article class="diag" data-id="${d.id}">
        <div class="top${compare ? " solo" : ""}">
          ${compare ? "" : `<img class="thumb" alt="Leaf photo from this check" data-img="${d.id}">`}
          <div>
            <h3>${esc(d.condition)}</h3>
            <div class="chips">
              <span class="chip ${sev}">${sevLabel}</span>
              ${progress ? `<span class="chip ${progress[0]}">${progress[1]}</span>` : ""}
              ${d.spreads === true ? `<span class="chip moderate">Can spread</span>` : ""}
              <span class="chip conf">${esc(tx((d.confidence || "low") + " confidence"))}</span>
            </div>
            <p class="when" style="margin-top:8px">${esc(fmtDate(d.created_at))}</p>
          </div>
        </div>
        <div class="body">
          ${
            compare
              ? `<div class="compare">
                  <figure><img alt="Previous photo" data-img="${prev.id}"><figcaption>${esc(tx("Before, {date}", { date: fmtDate(prev.created_at) }))}</figcaption></figure>
                  <figure><img alt="Latest photo" data-img="${d.id}"><figcaption>${esc(tx("Now, {date}", { date: fmtDate(d.created_at) }))}</figcaption></figure>
                </div>`
              : ""
          }
          ${d.progress_note ? `<p class="progress">${esc(d.progress_note)}</p>` : ""}
          ${d.summary ? `<p>${esc(d.summary)}</p>` : ""}
          ${listItems(d.alternatives).length ? `<p class="alts"><strong>Could also be:</strong> ${listItems(d.alternatives).map(esc).join("; ")}</p>` : ""}
          ${treat.length ? `<div><h4>What to do</h4><ul>${treat.map((t) => `<li>${esc(t)}</li>`).join("")}</ul></div>` : ""}
          ${prevent.length ? `<div><h4>How to prevent it</h4><ul>${prevent.map((t) => `<li>${esc(t)}</li>`).join("")}</ul></div>` : ""}
          <div><a class="btn ghost small" href="${shareHref}" target="_blank" rel="noopener">Share on WhatsApp</a></div>
        </div>
      </article>`;
  }

  async function loadImages(root) {
    for (const img of root.querySelectorAll("img[data-img]")) {
      try {
        const res = await fetch(`${API_BASE}/api/diagnoses/${img.dataset.img}/image`, {
          headers: { Authorization: "Bearer " + state.token },
        });
        if (!res.ok) throw new Error();
        img.src = URL.createObjectURL(await res.blob());
      } catch {
        img.remove();
      }
    }
  }

  async function viewCrop(id) {
    app.innerHTML = shell(`<p>Loading…</p>`);
    bindShell();
    try {
      const { crop, diagnoses } = await api(`/crops/${id}/diagnoses`);
      // Right after a check: tell the farmer about the new jobs and any nearby cases.
      const flash = state.flash && String(state.flash.cropId) === String(id) ? state.flash : null;
      state.flash = null;
      const flashBanner = flash
        ? `<div class="banner due" role="status">${
            flash.nearby ? `<strong>${esc(tx("{n} other farms within {km} km reported this too", { n: flash.nearby.farms, km: flash.nearby.within_km }))}</strong>${esc(tx("It may be spreading in your area. Look at nearby fields and tell your extension officer."))} ` : ""
          }${flash.jobs ? `<strong>${esc(tx(flash.jobs === 1 ? "{n} job added to your plan" : "{n} jobs added to your plan", { n: flash.jobs }))}</strong>${esc(tx("Tick them off below as you do them."))}` : ""}</div>`
        : "";
      app.innerHTML = shell(
        `
        <div class="head">
          <div><h2>${esc(crop.name)}${crop.variety ? " (" + esc(crop.variety) + ")" : ""}</h2>
          <p class="sub">${crop.planted_on ? esc(tx("Planted {date}", { date: fmtDate(crop.planted_on) })) : tx("Planting date not set")}${crop.expected_harvest ? " · " + esc(tx("Harvest {date}", { date: fmtDate(crop.expected_harvest) })) : ""}</p></div>
          <button class="btn ghost small" id="delcrop">Delete crop</button>
        </div>
        ${crop.notes ? `<p class="note" style="margin:-6px 0 14px">${esc(crop.notes)}</p>` : ""}
        ${flashBanner}
        ${recheckBanner(diagnoses[0])}

        <form id="scanform">
          <label class="finder" id="finder">
            <i class="corner tl"></i><i class="corner tr"></i><i class="corner bl"></i><i class="corner br"></i>
            <input type="file" name="photo" accept="image/jpeg,image/png,image/webp" capture="environment" id="photo" aria-label="Leaf photo">
            <span class="hint" id="hint"><strong>Add a leaf photo</strong><span>Fill the frame with one affected leaf in good light.</span></span>
          </label>
          <button class="btn lime" type="submit" id="scanbtn" disabled>Check this leaf</button>
        </form>
        <p class="note">Results are written in <span id="langnote">${esc(currentLanguage())}</span>. Change this at the top of the page. AgriLens gives guidance, not a lab result. For severe or spreading damage, show the plant to your local extension officer.</p>

        <p class="note" id="usage" style="margin-top:-4px"></p>
        <div id="pending"></div>

        <div id="tasks"></div>

        <div id="calendar"></div>

        <div id="ledger"></div>

        <h2 style="margin-top:34px;font-size:1.3rem">Past checks</h2>
        <div class="history" id="history">
          ${diagnoses.length ? diagnoses.map((d, i) => diagnosisCard(d, diagnoses[i + 1], crop.name)).join("") : `<div class="empty"><strong>No checks yet</strong>Your first result will show up here.</div>`}
        </div>`,
        `<a href="#/">Farms</a> / <a href="#/farm/${crop.farm_id}">Back to farm</a> / ${esc(crop.name)}`
      );
      bindShell();
      loadImages(document.getElementById("history"));
      renderLedger(id);
      renderCalendar(id);
      renderTasks(id);
      renderPending(id);
      renderUsage();

      document.getElementById("delcrop").onclick = async () => {
        if (!confirm(tx("Delete {name} and its checks?", { name: crop.name }))) return;
        await api(`/crops/${id}`, { method: "DELETE" });
        location.hash = `#/farm/${crop.farm_id}`;
      };

      const finder = document.getElementById("finder");
      const photo = document.getElementById("photo");
      const hint = document.getElementById("hint");
      const btn = document.getElementById("scanbtn");
      const form = document.getElementById("scanform");

      let chosen = null; // the compressed photo that will be uploaded
      photo.onchange = async () => {
        const picked = photo.files[0];
        finder.querySelector("img.preview")?.remove();
        chosen = null;
        let file = null;
        if (picked) {
          btn.disabled = true;
          btn.textContent = "Preparing photo…";
          file = await compressImage(picked);
          chosen = file;
          btn.textContent = "Check this leaf";
        }
        if (!file) {
          finder.classList.remove("has-photo");
          hint.style.display = "";
          btn.disabled = true;
          return;
        }
        const img = document.createElement("img");
        img.className = "preview";
        img.alt = "Selected leaf photo";
        img.src = URL.createObjectURL(file);
        finder.prepend(img);
        finder.classList.add("has-photo");
        hint.style.display = "none";
        btn.disabled = false;
      };

      form.onsubmit = async (e) => {
        e.preventDefault();
        if (!chosen) return;
        showError(form, "");
        btn.disabled = true;
        btn.textContent = "Examining leaf…";
        finder.classList.add("scanning");
        // No connection: keep the photo on this phone and send it when the signal is back.
        const saveForLater = async () => {
          await queueAdd({
            cropId: Number(id),
            userId: state.user.id,
            blob: chosen,
            name: chosen.name || "leaf.jpg",
            queuedAt: Date.now(),
            attempts: 0,
          });
          chosen = null;
          photo.value = "";
          finder.querySelector("img.preview")?.remove();
          finder.classList.remove("has-photo", "scanning");
          hint.style.display = "";
          btn.textContent = "Check this leaf";
          btn.disabled = true;
          toast("No connection. The photo is saved on your phone and will be checked when you are back online.");
          renderPending(id);
        };

        try {
          if (!navigator.onLine) throw Object.assign(new Error("offline"), { offline: true });
          const fd = new FormData();
          fd.append("photo", chosen, chosen.name || "leaf.jpg");
          const out = await api(`/crops/${id}/diagnose`, { method: "POST", body: fd });
          state.flash = { cropId: id, jobs: (out.tasks || []).length, nearby: out.nearby };
          viewCrop(id);
        } catch (err) {
          finder.classList.remove("scanning");
          if (err.offline) {
            try {
              await saveForLater();
              return;
            } catch {
              err.message = "No internet connection, and this phone could not save the photo. Try again when you are online.";
            }
          }
          btn.disabled = false;
          btn.textContent = "Check this leaf";
          showError(form, err.message);
        }
      };
    } catch (err) {
      app.innerHTML = shell(`<div class="msg err">${esc(err.message)}</div>`, `<a href="#/">Farms</a>`);
      bindShell();
    }
  }

  // ---------- jobs for one crop ----------
  async function renderTasks(cropId) {
    const box = document.getElementById("tasks");
    if (!box) return;
    try {
      const { tasks, today } = await api(`/crops/${cropId}/tasks?today=${localISO()}`);
      const dflt = localISO(new Date(Date.now() + 86400000));
      box.innerHTML = `<section class="panel plan"><h3>Your plan</h3>
        ${tasks.length ? `<ul class="jobs">${tasks.map((t) => taskRow(t, today, { remove: true })).join("")}</ul>` : `<p class="note" style="margin:4px 0 10px">No jobs yet. After a check, the treatment steps become dated jobs here.</p>`}
        <form class="addjob" id="addjob"><input name="title" placeholder="Add a job, like spray or weed" maxlength="200" required aria-label="Job"><input name="due_on" type="date" value="${dflt}" required aria-label="Due date"><button class="btn small" type="submit">Add</button></form>
      </section>`;
      bindTasks(box, () => renderTasks(cropId));
      const form = box.querySelector("#addjob");
      form.onsubmit = async (e) => {
        e.preventDefault();
        try {
          await api(`/crops/${cropId}/tasks`, { method: "POST", body: Object.fromEntries(new FormData(form)) });
          renderTasks(cropId);
        } catch (err) {
          toast(err.message);
        }
      };
    } catch {
      box.innerHTML = "";
    }
  }

  // ---------- costs and harvest ledger ----------
  async function renderLedger(cropId) {
    const box = document.getElementById("ledger");
    if (!box) return;
    let lb;
    try {
      lb = await api(`/crops/${cropId}/logbook`);
    } catch (err) {
      box.innerHTML = `<div class="msg err">${esc(err.message)}</div>`;
      return;
    }
    if (!document.getElementById("ledger")) return; // the person has moved to another page

    const t = lb.totals;
    const maxCat = Math.max(1, ...lb.byCategory.map((c) => c.total));
    const today = new Date().toLocaleDateString("en-CA");
    const entries = [
      ...lb.expenses.map((e) => ({ kind: "cost", id: e.id, date: e.spent_on, title: e.category, detail: e.note, amount: -e.amount })),
      ...lb.harvests.map((h) => ({ kind: "harvest", id: h.id, date: h.harvested_on, title: tx("Harvest: {q} {u}", { q: h.quantity, u: tx(h.unit) }), detail: h.note, amount: h.revenue })),
    ].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.id - a.id));

    box.innerHTML = `
      <section class="ledger" aria-label="Costs and harvest">
        <h2>Costs and harvest</h2>
        <div class="tiles">
          <div class="tile"><span>Spent</span><b>${naira(t.spent)}</b></div>
          <div class="tile"><span>Sales</span><b>${naira(t.revenue)}</b></div>
          <div class="tile ${t.profit >= 0 ? "gain" : "loss"}"><span>${t.profit >= 0 ? "Profit" : "Loss"}</span><b>${naira(Math.abs(t.profit))}</b></div>
        </div>
        ${lb.harvestTotals.length ? `<p class="note" style="margin:0">${esc(tx("Harvested: {list}", { list: lb.harvestTotals.map((h) => `${h.total} ${tx(h.unit)}`).join(", ") }))}</p>` : ""}
        ${
          lb.byCategory.length
            ? `<div class="cats" role="list" aria-label="Spending by category">${lb.byCategory
                .map(
                  (c) => `<div class="cat" role="listitem"><span>${esc(c.category)}</span>
                    <span class="track"><span class="fill" style="width:${Math.max(3, Math.round((c.total / maxCat) * 100))}%"></span></span>
                    <b>${naira(c.total)}</b></div>`
                )
                .join("")}</div>`
            : ""
        }
        <details class="addbox">
          <summary>Add a cost</summary>
          <div class="panel">
            <form class="stack" id="expform">
              <div class="row2">
                <label class="field">What for<select name="category">${lb.categories.map((c) => `<option value="${esc(c)}">${esc(tx(c))}</option>`).join("")}</select></label>
                <label class="field">Amount (₦)<input name="amount" type="number" inputmode="decimal" min="0" step="any" required></label>
              </div>
              <div class="row2">
                <label class="field">Date<input name="spent_on" type="date" value="${today}"></label>
                <label class="field">Note<input name="note" placeholder="Optional"></label>
              </div>
              <button class="btn" type="submit">Save cost</button>
            </form>
          </div>
        </details>
        <details class="addbox">
          <summary>Record a harvest or sale</summary>
          <div class="panel">
            <form class="stack" id="harvform">
              <div class="row2">
                <label class="field">Amount harvested<input name="quantity" type="number" inputmode="decimal" min="0" step="any" required></label>
                <label class="field">Unit<select name="unit">${lb.units.map((u) => `<option value="${esc(u)}">${esc(tx(u))}</option>`).join("")}</select></label>
              </div>
              <div class="row2">
                <label class="field">Money from sales (₦)<input name="revenue" type="number" inputmode="decimal" min="0" step="any" placeholder="0"></label>
                <label class="field">Date<input name="harvested_on" type="date" value="${today}"></label>
              </div>
              <label class="field">Note<input name="note" placeholder="Optional, such as who bought it"></label>
              <button class="btn" type="submit">Save harvest</button>
            </form>
          </div>
        </details>
        ${
          entries.length
            ? `<ul class="list entries">${entries
                .map(
                  (e) => `<li class="entry">
                    <div><strong>${esc(e.title)}</strong>
                      <div class="meta">${esc(fmtDate(e.date))}${e.detail ? " · " + esc(e.detail) : ""}</div></div>
                    <div class="amt ${e.amount < 0 ? "out" : "in"}">${e.amount < 0 ? "−" : "+"}${naira(Math.abs(e.amount))}
                      <button class="linkish del" data-kind="${e.kind}" data-id="${e.id}" aria-label="Delete this entry">Delete</button></div>
                  </li>`
                )
                .join("")}</ul>`
            : `<div class="empty"><strong>Nothing recorded yet</strong>Add what you spend and what you harvest to see your profit.</div>`
        }
      </section>`;

    const submit = (formId, path) => {
      const form = box.querySelector(formId);
      form.onsubmit = async (e) => {
        e.preventDefault();
        showError(form, "");
        try {
          await api(`/crops/${cropId}/${path}`, { method: "POST", body: Object.fromEntries(new FormData(form)) });
          renderLedger(cropId);
        } catch (err) {
          showError(form, err.message);
        }
      };
    };
    submit("#expform", "expenses");
    submit("#harvform", "harvests");

    box.querySelectorAll("button.del").forEach((btn) => {
      btn.onclick = async () => {
        if (!confirm(tx("Delete this entry?"))) return;
        try {
          await api(`/${btn.dataset.kind === "cost" ? "expenses" : "harvests"}/${btn.dataset.id}`, { method: "DELETE" });
          renderLedger(cropId);
        } catch (err) {
          alert(tr(err.message));
        }
      };
    });
  }

  // ---------- daily check allowance ----------
  async function renderUsage() {
    const el = document.getElementById("usage");
    if (!el) return;
    try {
      const u = await api("/usage");
      if (!document.getElementById("usage")) return;
      el.textContent =
        u.remaining === 0
          ? tx("You have used all {limit} checks for today. Each one frees up again 24 hours after it was used.", { limit: u.limit })
          : tx("{remaining} of {limit} checks left today.", { remaining: u.remaining, limit: u.limit });
    } catch {
      el.textContent = "";
    }
  }

  // ---------- crop calendar ----------
  async function renderCalendar(cropId) {
    const box = document.getElementById("calendar");
    if (!box) return;
    let cal;
    try {
      cal = (await api(`/crops/${cropId}/calendar`)).calendar;
    } catch {
      box.innerHTML = "";
      return;
    }
    if (!document.getElementById("calendar")) return;

    const dateForm = (open, label) => `
      <details class="addbox"${open ? " open" : ""}>
        <summary>${label}</summary>
        <div class="panel">
          <form class="stack" id="plantform">
            <label class="field">Planting date<input name="planted_on" type="date" required></label>
            <button class="btn" type="submit">Save date</button>
          </form>
        </div>
      </details>`;
    const bindDateForm = () => {
      const form = box.querySelector("#plantform");
      if (!form) return;
      form.onsubmit = async (e) => {
        e.preventDefault();
        showError(form, "");
        try {
          await api(`/crops/${cropId}`, { method: "PATCH", body: { planted_on: form.planted_on.value } });
          viewCrop(cropId);
        } catch (err) {
          showError(form, err.message);
        }
      };
    };
    const note = `<p class="note" style="margin:0">Typical timings for common varieties in Nigeria. Your variety, soil and rainfall can change them, so follow your extension officer's advice if it differs.</p>`;

    if (!cal.known) {
      box.innerHTML = `<section class="cal"><h2>Crop calendar</h2><p class="note" style="margin:0">${esc(cal.reason)}</p></section>`;
      return;
    }
    if (!cal.hasDate) {
      box.innerHTML = `<section class="cal"><h2>Crop calendar</h2>
        <p style="margin:0">${esc(tx("Add the planting date to see what to do each week for {crop}, and when to expect harvest.", { crop: tx(cal.label).toLowerCase() }))}</p>
        ${dateForm(true, "Set planting date")}</section>`;
      bindDateForm();
      return;
    }

    const taskList = (items) =>
      `<ul class="tasks">${items
        .map(
          (t) => `<li><div><strong>${esc(t.title)}</strong><span class="meta">${esc(t.detail)}</span></div>
            <time datetime="${esc(t.date)}">${esc(fmtDate(t.date))}</time></li>`
        )
        .join("")}</ul>`;
    const g = cal.groups;
    const doNow = [...g.recent, ...g.now];
    const h = cal.harvest;
    const harvestLine =
      h.state === "open"
        ? `<span class="chip none">Harvest window is open</span> ${esc(tx("until {date}", { date: fmtDate(h.toDate) }))}`
        : h.state === "past"
          ? esc(tx("Past the typical harvest window ({from} to {to}). If the crop is still in the field, check whether it is ready.", { from: fmtDate(h.fromDate), to: fmtDate(h.toDate) }))
          : esc(tx("Harvest window: {from} to {to}", { from: fmtDate(h.fromDate), to: fmtDate(h.toDate) }));

    box.innerHTML = `
      <section class="cal" aria-label="Crop calendar">
        <h2>Crop calendar</h2>
        ${
          cal.started
            ? `<div><strong>${esc(cal.stage)}</strong>
                <span class="meta"> ${esc(tx("· Week {n} of about {total}", { n: cal.weekNow + 1, total: h.toWeek }))}</span>
                <div class="track" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${cal.progress}" aria-label="Progress to the end of the harvest window">
                  <span class="fill" style="width:${Math.max(3, cal.progress)}%"></span></div></div>`
            : `<p style="margin:0">${esc(tx("Planting date is {date}. Here is what the first weeks look like.", { date: fmtDate(cal.plantedOn) }))}</p>`
        }
        <p style="margin:0">${harvestLine}</p>
        ${doNow.length ? `<div><h3>Do now</h3>${taskList(doNow)}</div>` : cal.started ? `<p class="note" style="margin:0">No tasks due this week.</p>` : ""}
        ${g.soon.length ? `<div><h3>Coming up</h3>${taskList(g.soon)}</div>` : ""}
        ${note}
        ${dateForm(false, "Change planting date")}
      </section>`;
    bindDateForm();
  }

  // ---------- farm record (print or save as PDF, and CSV) ----------
  const csvCell = (v) => {
    let s = String(v ?? "");
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // stops spreadsheets from running text as a formula
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };

  function recordToCsv(r) {
    const rows = [["Farm", "Crop", "Record", "Date", "Item", "Amount (NGN)", "Quantity", "Unit", "Note"]];
    for (const c of r.crops) {
      const crop = c.crop.name + (c.crop.variety ? ` (${c.crop.variety})` : "");
      for (const e of c.expenses) rows.push([r.farm.name, crop, "Cost", e.spent_on, e.category, e.amount, "", "", e.note || ""]);
      for (const h of c.harvests) rows.push([r.farm.name, crop, "Harvest", h.harvested_on, "Harvest and sales", h.revenue, h.quantity, h.unit, h.note || ""]);
      for (const k of c.checks) {
        const note = `Severity: ${k.severity}${k.progress ? "; progress: " + k.progress : ""}`;
        rows.push([r.farm.name, crop, "AI check", k.created_at.slice(0, 10), k.condition, "", "", "", note]);
      }
    }
    return "﻿" + rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
  }

  function reportHtml(r) {
    const money = (n) => naira(n);
    const result = (n) => tx(n >= 0 ? "Profit {amount}" : "Loss {amount}", { amount: naira(Math.abs(n)) });
    const table = (head, rows) =>
      `<div class="table-wrap"><table><thead><tr>${head.map((h) => `<th>${h}</th>`).join("")}</tr></thead>
       <tbody>${rows.map((row) => `<tr>${row.map((c) => `<td>${c}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;

    return `
      <section class="report">
        <div class="noprint actions">
          <button class="btn" id="print">Print or save as PDF</button>
          <button class="btn ghost" id="csv">Download CSV</button>
        </div>
        <article class="sheet">
          <h1>Farm record</h1>
          <p class="sub">${esc(r.farm.name)} · ${esc(r.farm.owner)}${r.farm.location ? " · " + esc(r.farm.location) : ""}${r.farm.size_hectares ? " · " + esc(r.farm.size_hectares) + " ha" : ""}</p>
          <p class="sub">${esc(tx("Prepared on {date}", { date: fmtDate(r.generated_at) }))}</p>
          ${table(
            ["Total spent", "Total sales", "Result", "AI checks"],
            [[money(r.totals.spent), money(r.totals.revenue), `<strong>${result(r.totals.profit)}</strong>`, String(r.totals.checks)]]
          )}
          ${
            r.crops.length
              ? r.crops
                  .map(
                    (c) => `
            <section class="crop-sec">
              <h2>${esc(c.crop.name)}${c.crop.variety ? " (" + esc(c.crop.variety) + ")" : ""}</h2>
              <p class="sub">${c.crop.planted_on ? esc(tx("Planted {date}", { date: fmtDate(c.crop.planted_on) })) : tx("Planting date not recorded")} · ${esc(tx("Spent {amount}", { amount: "" }))}${money(c.spent)} · ${esc(tx("Sales {amount}", { amount: "" }))}${money(c.revenue)} · ${result(c.profit)}</p>
              ${c.expenses.length ? `<h3>Costs</h3>${table(["Date", "What for", "Note", "Amount"], c.expenses.map((e) => [esc(fmtDate(e.spent_on)), esc(tx(e.category)), esc(e.note || ""), money(e.amount)]))}` : ""}
              ${c.harvests.length ? `<h3>Harvests and sales</h3>${table(["Date", "Harvested", "Note", "Sales"], c.harvests.map((h) => [esc(fmtDate(h.harvested_on)), esc(h.quantity + " " + tx(h.unit)), esc(h.note || ""), money(h.revenue)]))}` : ""}
              ${c.checks.length ? `<h3>Plant health checks</h3>${table(["Date", "Finding", "Severity", "Progress"], c.checks.map((k) => [esc(fmtDate(k.created_at)), esc(k.condition), esc(tx({ none: "No damage", mild: "Mild", moderate: "Moderate", severe: "Severe" }[k.severity] || k.severity)), esc(k.progress ? tx({ improving: "Improving", same: "No change", worse: "Getting worse" }[k.progress] || k.progress) : "")]))}` : ""}
              ${!c.expenses.length && !c.harvests.length && !c.checks.length ? `<p class="note">Nothing recorded for this crop yet.</p>` : ""}
            </section>`
                  )
                  .join("")
              : `<p class="note">No crops recorded on this farm yet.</p>`
          }
          <p class="fine">Prepared with AgriLens from figures entered by the farmer. Plant health checks come from an AI tool and are guidance, not laboratory results.</p>
        </article>
      </section>`;
  }

  async function viewReport(id) {
    app.innerHTML = shell(`<p>Preparing the report…</p>`);
    bindShell();
    try {
      const r = await api(`/farms/${id}/report`);
      app.innerHTML = shell(
        reportHtml(r),
        `<a href="#/">Farms</a> / <a href="#/farm/${r.farm.id}">${esc(r.farm.name)}</a> / Farm record`
      );
      bindShell();
      document.getElementById("print").onclick = () => window.print();
      document.getElementById("csv").onclick = () =>
        downloadFile(`agrilens-${slug(r.farm.name)}-record.csv`, "text/csv;charset=utf-8", recordToCsv(r));
    } catch (err) {
      app.innerHTML = shell(`<div class="msg err">${esc(err.message)}</div>`, `<a href="#/">Farms</a>`);
      bindShell();
    }
  }

  // ---------- small messages ----------
  function showWaking(on) {
    let el = document.getElementById("waking");
    if (!on) { if (el) el.remove(); return; }
    if (el) return;
    el = document.createElement("div");
    el.id = "waking";
    el.className = "banner";
    el.textContent = "Waking up the server. This can take up to a minute the first time. Please wait...";
    const app = document.getElementById("app");
    app.parentNode.insertBefore(el, app);
  }

  function toast(message) {
    let el = document.getElementById("toast");
    if (!el) {
      el = document.createElement("div");
      el.id = "toast";
      el.setAttribute("role", "status");
      document.body.appendChild(el);
    }
    el.textContent = tr(message);
    el.classList.add("show");
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => el.classList.remove("show"), 7000);
  }

  function downloadFile(filename, mime, text) {
    // Android WebView cannot save blob downloads, so the app saves a file and opens the share sheet.
    const plugins = window.Capacitor && window.Capacitor.Plugins;
    if (IS_NATIVE && plugins && plugins.Filesystem && plugins.Share) {
      const data = btoa(unescape(encodeURIComponent(text)));
      plugins.Filesystem.writeFile({ path: filename, data, directory: "CACHE" })
        .then((r) => plugins.Share.share({ title: filename, url: r.uri, dialogTitle: "Save or send " + filename }))
        .catch((err) => toast("Could not share the file: " + (err && err.message ? err.message : "cancelled")));
      return;
    }
    const url = URL.createObjectURL(new Blob([text], { type: mime }));
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  const slug = (s) => String(s || "farm").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "farm";

  // ---------- offline photo queue ----------
  // Photos taken without a connection are kept on the phone (IndexedDB) and sent later.
  function openQueue() {
    return new Promise((resolve, reject) => {
      if (!window.indexedDB) return reject(new Error("Saving on this device is not supported"));
      const req = indexedDB.open("agrilens-offline", 1);
      req.onupgradeneeded = () => req.result.createObjectStore("photos", { keyPath: "id", autoIncrement: true });
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function queueRun(mode, fn) {
    const db = await openQueue();
    return new Promise((resolve, reject) => {
      const tx = db.transaction("photos", mode);
      const request = fn(tx.objectStore("photos"));
      tx.oncomplete = () => {
        db.close();
        resolve(request ? request.result : undefined);
      };
      tx.onerror = tx.onabort = () => {
        db.close();
        reject(tx.error);
      };
    });
  }

  const queueAdd = (item) => queueRun("readwrite", (s) => s.add(item));
  const queueAll = () => queueRun("readonly", (s) => s.getAll());
  const queueRemove = (id) => queueRun("readwrite", (s) => s.delete(id));
  const queuePut = (item) => queueRun("readwrite", (s) => s.put(item));

  async function queueForUser() {
    const all = await queueAll().catch(() => []);
    return all.filter((i) => i.userId === state.user?.id).sort((a, b) => a.id - b.id);
  }

  async function queueClearUser() {
    for (const item of await queueForUser()) await queueRemove(item.id).catch(() => {});
  }

  let processing = false;
  async function processQueue() {
    if (processing || !state.token || !navigator.onLine) return 0;
    processing = true;
    let done = 0;
    const touched = new Set();
    try {
      for (const item of await queueForUser()) {
        try {
          const fd = new FormData();
          fd.append("photo", item.blob, item.name || "leaf.jpg");
          await api(`/crops/${item.cropId}/diagnose`, { method: "POST", body: fd });
          await queueRemove(item.id);
          done += 1;
          touched.add(String(item.cropId));
        } catch (err) {
          if (err.offline || err.status === 401) break; // still offline, or signed out: try later
          if (err.status === 429) {
            toast(err.message);
            break; // daily limit reached: keep the photos for tomorrow
          }
          if (err.status === 404 || err.status === 400) {
            await queueRemove(item.id); // the crop is gone or the photo is unusable, so it can never succeed
            continue;
          }
          item.attempts = (item.attempts || 0) + 1;
          if (item.attempts >= 3) await queueRemove(item.id);
          else await queuePut(item);
          break; // server trouble: stop and try again later
        }
      }
    } catch {
      /* the device cannot store photos: nothing to do */
    } finally {
      processing = false;
    }
    if (done) {
      toast(tx(done === 1 ? "{n} saved photo was checked." : "{n} saved photos were checked.", { n: done }));
      const m = location.hash.match(/^#\/crop\/(\d+)$/);
      if (m && touched.has(m[1])) viewCrop(m[1]);
    }
    return done;
  }

  async function renderPending(cropId) {
    const box = document.getElementById("pending");
    if (!box) return;
    const items = (await queueForUser().catch(() => [])).filter((i) => String(i.cropId) === String(cropId));
    if (!items.length) {
      box.innerHTML = "";
      return;
    }
    box.innerHTML = `<div class="banner" role="status"><strong>${items.length} photo${items.length === 1 ? "" : "s"} waiting</strong>
      Saved on this phone. ${items.length === 1 ? "It" : "They"} will be checked automatically when you are back online.
      <button class="linkish" id="syncnow">Check now</button></div>`;
    document.getElementById("syncnow").onclick = async () => {
      if (!navigator.onLine) return toast("Still no connection. The photos are safe on this phone.");
      const n = await processQueue();
      if (!n) renderPending(cropId);
    };
  }

  // ---------- photo compression ----------
  async function loadBitmap(file) {
    if (window.createImageBitmap) {
      try {
        return await createImageBitmap(file, { imageOrientation: "from-image" });
      } catch {
        /* fall through to the <img> route */
      }
    }
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      return img;
    } finally {
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    }
  }

  // Shrinks a photo to at most 1280px on its longest side as a JPEG. Falls back to the original.
  async function compressImage(file, maxSide = 1280, quality = 0.82) {
    try {
      const bitmap = await loadBitmap(file);
      const w0 = bitmap.width;
      const h0 = bitmap.height;
      const scale = Math.min(1, maxSide / Math.max(w0, h0));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(w0 * scale);
      canvas.height = Math.round(h0 * scale);
      canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      if (bitmap.close) bitmap.close();
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
      if (!blob) return file;
      const allowed = ["image/jpeg", "image/png", "image/webp"].includes(file.type);
      if (allowed && blob.size >= file.size) return file;
      return new File([blob], "leaf.jpg", { type: "image/jpeg" });
    } catch {
      return file;
    }
  }

  // ---------- weather alerts ----------
  const weekday = (date) =>
    new Date(date + "T12:00:00").toLocaleDateString(I18N.locale(), { weekday: "short" });

  async function loadWeather(farmId) {
    const box = document.getElementById("weather");
    if (!box) return;
    box.innerHTML = `<section class="weather"><h3>Weather alerts</h3><p class="note">Checking the weather…</p></section>`;
    try {
      const w = await api(`/farms/${farmId}/weather`);
      const target = document.getElementById("weather");
      if (!target) return; // the person has moved to another page
      if (!w.available) {
        target.innerHTML = `<section class="weather"><h3>Weather alerts</h3><p class="note">${esc(w.reason)}</p></section>`;
        return;
      }
      const chip = { high: ["severe", "Act now"], watch: ["moderate", "Watch"], ok: ["none", "All clear"] };
      target.innerHTML = `
        <section class="weather" aria-label="Weather alerts">
          <h3>Weather alerts</h3>
          <ul class="alerts">${w.alerts
            .map((a) => {
              const [cls, label] = chip[a.level] || chip.ok;
              return `<li class="alert"><span class="chip ${cls}">${label}</span>
                <strong>${esc(a.title)}</strong><span class="advice">${esc(a.advice)}</span></li>`;
            })
            .join("")}</ul>
          <div class="forecast" role="list" aria-label="Five day forecast">${w.days
            .map(
              (d) => `<div class="fday" role="listitem"><b>${weekday(d.date)}</b>
                <span>${d.tmax}°/${d.tmin}°</span><span>${d.rain} mm</span><span>${d.humidity}%</span></div>`
            )
            .join("")}</div>
          <p class="note">Each day shows high/low temperature, rain and humidity for the next 5 days. Alerts are guidance only and are shown in English.</p>
        </section>`;
    } catch {
      const target = document.getElementById("weather");
      if (target) target.innerHTML = "";
    }
  }

  // ---------- router ----------
  function render() {
    if (!state.token) return viewAuth();
    if (sessionStorage.getItem("agrilens_pending_code")) return viewRecovery();
    processQueue(); // send any photos saved while offline
    const hash = location.hash || "#/";
    let m;
    if ((m = hash.match(/^#\/farm\/(\d+)\/report$/))) return viewReport(m[1]);
    if ((m = hash.match(/^#\/farm\/(\d+)$/))) return viewFarm(m[1]);
    if ((m = hash.match(/^#\/crop\/(\d+)$/))) return viewCrop(m[1]);
    return viewFarms();
  }

  window.addEventListener("hashchange", render);
  window.addEventListener("online", () => {
    if (state.token) processQueue();
  });
  // Start in the language of the signed-in account, else the last one picked, else English.
  const wanted = [state.user && state.user.language, I18N.saved()].find((c) => c && LANGUAGES[c]) || "en";
  setLanguage(wanted);
  // Wake the server early, while the person is still looking at the screen.
  fetch(API_BASE + "/api/health").catch(() => {});

  // Makes the app installable and keeps its pages available offline.
  if ("serviceWorker" in navigator && !IS_NATIVE) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    });
  }
})();
