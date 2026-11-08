(() => {
  const app = document.getElementById("app");
  const state = {
    token: localStorage.getItem("agrilens_token"),
    user: JSON.parse(localStorage.getItem("agrilens_user") || "null"),
    authMode: "login",
  };

  const LANGUAGES = { en: "English", pcm: "Pidgin", ig: "Igbo", ha: "Hausa", yo: "Yoruba" };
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
  const languageOptions = (selected) =>
    Object.entries(LANGUAGES)
      .map(([code, label]) => `<option value="${code}"${code === (selected || "en") ? " selected" : ""}>${label}</option>`)
      .join("");

  // ---------- helpers ----------
  const esc = (v) =>
    String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  const fmtDate = (s) => {
    if (!s) return "";
    const d = new Date(s.includes("T") ? s : s.replace(" ", "T") + "Z");
    return isNaN(d) ? s : d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
  };

  async function api(path, opts = {}) {
    const headers = { ...(opts.headers || {}) };
    if (state.token) headers.Authorization = "Bearer " + state.token;
    let body = opts.body;
    if (body && !(body instanceof FormData)) {
      headers["Content-Type"] = "application/json";
      body = JSON.stringify(body);
    }
    let res;
    try {
      res = await fetch("/api" + path, { ...opts, headers, body });
    } catch {
      throw new Error("No internet connection. Check your data or Wi-Fi and try again.");
    }
    if (res.status === 401 && state.token) {
      signOut();
      throw new Error("Please sign in again");
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "Something went wrong");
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
            <label class="lang"><span class="sr">Language for results</span>
              <select id="lang">${languageOptions(state.user?.language)}</select>
            </label>
            <span class="username">${esc(state.user?.name || "")}</span>
            <button class="linkish" id="signout">Sign out</button>
          </div>
        </header>
        <div class="installrow"><button class="btn ghost small" id="install" hidden>Install AgriLens on this device</button></div>
        ${crumbs ? `<nav class="crumbs">${crumbs}</nav>` : ""}
        ${inner}
      </div>`;
  }

  function bindShell() {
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
          const note = document.getElementById("langnote");
          if (note) note.textContent = currentLanguage();
        } catch (err) {
          sel.value = state.user?.language || "en";
          alert(err.message);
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
    div.textContent = message;
    container.prepend(div);
  }

  // ---------- views ----------
  function viewAuth() {
    const login = state.authMode === "login";
    app.innerHTML = `
      <div class="wrap">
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
              ${login ? "" : `<label class="field">Language for results<select name="language">${languageOptions("en")}</select></label>`}
              <button class="btn" type="submit">${login ? "Sign in" : "Create account"}</button>
            </form>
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
    const form = document.getElementById("authform");
    form.onsubmit = async (e) => {
      e.preventDefault();
      const btn = form.querySelector("button[type=submit]");
      btn.disabled = true;
      showError(form, "");
      try {
        const body = Object.fromEntries(new FormData(form));
        const data = await api(`/auth/${login ? "login" : "register"}`, { method: "POST", body });
        setSession(data.token, data.user);
        location.hash = "#/";
        render();
      } catch (err) {
        showError(form, err.message);
        btn.disabled = false;
      }
    };
  }

  async function viewFarms() {
    app.innerHTML = shell(`<p>Loading your farms…</p>`);
    bindShell();
    try {
      const { farms } = await api("/farms");
      app.innerHTML = shell(`
        <div class="head"><div><h2>Your farms</h2><p class="sub">Pick a farm to see its crops.</p></div></div>
        ${
          farms.length
            ? `<ul class="list">${farms
                .map(
                  (f) => `<li><a class="item" href="#/farm/${f.id}">
                    <div><h3>${esc(f.name)}</h3>
                    <div class="meta">${esc(f.location || "No location")}${f.size_hectares ? " · " + esc(f.size_hectares) + " ha" : ""} · ${f.crop_count} crop${f.crop_count === 1 ? "" : "s"}</div></div>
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
        </details>`);
      bindShell();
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
          <button class="btn ghost small" id="delfarm">Delete farm</button>
        </div>
        <div id="weather"></div>
        ${
          crops.length
            ? `<ul class="list">${crops
                .map(
                  (c) => `<li><a class="item" href="#/crop/${c.id}">
                    <div><h3>${esc(c.name)}${c.variety ? " (" + esc(c.variety) + ")" : ""}</h3>
                    <div class="meta">${c.planted_on ? "Planted " + esc(fmtDate(c.planted_on)) + " · " : ""}${c.diagnosis_count} check${c.diagnosis_count === 1 ? "" : "s"}${c.spent || c.revenue ? " · " + (c.revenue - c.spent >= 0 ? "Profit " : "Loss ") + naira(Math.abs(c.revenue - c.spent)) : ""}</div>
                    ${recheckDue(c) ? `<span class="chip moderate">Re-check due</span>` : ""}</div>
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
                <label class="field">Planted on<input name="planted_on" type="date"></label>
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
      document.getElementById("delfarm").onclick = async () => {
        if (!confirm(`Delete ${farm.name} and all its crops and checks?`)) return;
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
        It has been ${days} day${days === 1 ? "" : "s"} since the last check (${esc(latest.condition)}).
        Take a new photo to see if the plant is improving.</div>`;
    }
    return `<div class="banner" role="status"><strong>Re-check in ${left} day${left === 1 ? "" : "s"}</strong>
      The last check found ${esc(latest.condition)}. A photo in a week shows whether the treatment is working.</div>`;
  }

  function diagnosisCard(d, prev) {
    const treat = listItems(d.treatment);
    const prevent = listItems(d.prevention);
    const sev = ["none", "mild", "moderate", "severe"].includes(d.severity) ? d.severity : "none";
    const sevLabel = { none: "No damage", mild: "Mild", moderate: "Moderate", severe: "Severe" }[sev];
    const progress = { improving: ["none", "Improving"], same: ["mild", "No change"], worse: ["severe", "Getting worse"] }[d.progress];
    const compare = Boolean(progress && prev);
    return `
      <article class="diag" data-id="${d.id}">
        <div class="top${compare ? " solo" : ""}">
          ${compare ? "" : `<img class="thumb" alt="Leaf photo from this check" data-img="${d.id}">`}
          <div>
            <h3>${esc(d.condition)}</h3>
            <div class="chips">
              <span class="chip ${sev}">${sevLabel}</span>
              ${progress ? `<span class="chip ${progress[0]}">${progress[1]}</span>` : ""}
              <span class="chip conf">${esc(d.confidence || "low")} confidence</span>
            </div>
            <p class="when" style="margin-top:8px">${esc(fmtDate(d.created_at))}</p>
          </div>
        </div>
        <div class="body">
          ${
            compare
              ? `<div class="compare">
                  <figure><img alt="Previous photo" data-img="${prev.id}"><figcaption>Before, ${esc(fmtDate(prev.created_at))}</figcaption></figure>
                  <figure><img alt="Latest photo" data-img="${d.id}"><figcaption>Now, ${esc(fmtDate(d.created_at))}</figcaption></figure>
                </div>`
              : ""
          }
          ${d.progress_note ? `<p class="progress">${esc(d.progress_note)}</p>` : ""}
          ${d.summary ? `<p>${esc(d.summary)}</p>` : ""}
          ${treat.length ? `<div><h4>What to do</h4><ul>${treat.map((t) => `<li>${esc(t)}</li>`).join("")}</ul></div>` : ""}
          ${prevent.length ? `<div><h4>How to prevent it</h4><ul>${prevent.map((t) => `<li>${esc(t)}</li>`).join("")}</ul></div>` : ""}
        </div>
      </article>`;
  }

  async function loadImages(root) {
    for (const img of root.querySelectorAll("img[data-img]")) {
      try {
        const res = await fetch(`/api/diagnoses/${img.dataset.img}/image`, {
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
      app.innerHTML = shell(
        `
        <div class="head">
          <div><h2>${esc(crop.name)}${crop.variety ? " (" + esc(crop.variety) + ")" : ""}</h2>
          <p class="sub">${crop.planted_on ? "Planted " + esc(fmtDate(crop.planted_on)) : "Planting date not set"}${crop.expected_harvest ? " · Harvest " + esc(fmtDate(crop.expected_harvest)) : ""}</p></div>
          <button class="btn ghost small" id="delcrop">Delete crop</button>
        </div>
        ${crop.notes ? `<p class="note" style="margin:-6px 0 14px">${esc(crop.notes)}</p>` : ""}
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

        <div id="ledger"></div>

        <h2 style="margin-top:34px;font-size:1.3rem">Past checks</h2>
        <div class="history" id="history">
          ${diagnoses.length ? diagnoses.map((d, i) => diagnosisCard(d, diagnoses[i + 1])).join("") : `<div class="empty"><strong>No checks yet</strong>Your first result will show up here.</div>`}
        </div>`,
        `<a href="#/">Farms</a> / <a href="#/farm/${crop.farm_id}">Back to farm</a> / ${esc(crop.name)}`
      );
      bindShell();
      loadImages(document.getElementById("history"));
      renderLedger(id);

      document.getElementById("delcrop").onclick = async () => {
        if (!confirm(`Delete ${crop.name} and its checks?`)) return;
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
        try {
          const fd = new FormData();
          fd.append("photo", chosen, chosen.name || "leaf.jpg");
          await api(`/crops/${id}/diagnose`, { method: "POST", body: fd });
          viewCrop(id);
        } catch (err) {
          finder.classList.remove("scanning");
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
      ...lb.harvests.map((h) => ({ kind: "harvest", id: h.id, date: h.harvested_on, title: `Harvest: ${h.quantity} ${h.unit}`, detail: h.note, amount: h.revenue })),
    ].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.id - a.id));

    box.innerHTML = `
      <section class="ledger" aria-label="Costs and harvest">
        <h2>Costs and harvest</h2>
        <div class="tiles">
          <div class="tile"><span>Spent</span><b>${naira(t.spent)}</b></div>
          <div class="tile"><span>Sales</span><b>${naira(t.revenue)}</b></div>
          <div class="tile ${t.profit >= 0 ? "gain" : "loss"}"><span>${t.profit >= 0 ? "Profit" : "Loss"}</span><b>${naira(Math.abs(t.profit))}</b></div>
        </div>
        ${lb.harvestTotals.length ? `<p class="note" style="margin:0">Harvested: ${lb.harvestTotals.map((h) => `${h.total} ${esc(h.unit)}`).join(", ")}</p>` : ""}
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
                <label class="field">What for<select name="category">${lb.categories.map((c) => `<option>${esc(c)}</option>`).join("")}</select></label>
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
                <label class="field">Unit<select name="unit">${lb.units.map((u) => `<option>${esc(u)}</option>`).join("")}</select></label>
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
        if (!confirm("Delete this entry?")) return;
        try {
          await api(`/${btn.dataset.kind === "cost" ? "expenses" : "harvests"}/${btn.dataset.id}`, { method: "DELETE" });
          renderLedger(cropId);
        } catch (err) {
          alert(err.message);
        }
      };
    });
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
    new Date(date + "T12:00:00").toLocaleDateString(undefined, { weekday: "short" });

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
    const hash = location.hash || "#/";
    let m;
    if ((m = hash.match(/^#\/farm\/(\d+)$/))) return viewFarm(m[1]);
    if ((m = hash.match(/^#\/crop\/(\d+)$/))) return viewCrop(m[1]);
    return viewFarms();
  }

  window.addEventListener("hashchange", render);
  render();

  // Makes the app installable and keeps its pages available offline.
  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    });
  }
})();
