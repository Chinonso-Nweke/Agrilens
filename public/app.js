(() => {
  const app = document.getElementById("app");
  const state = {
    token: localStorage.getItem("agrilens_token"),
    user: JSON.parse(localStorage.getItem("agrilens_user") || "null"),
    authMode: "login",
  };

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
    const res = await fetch("/api" + path, { ...opts, headers, body });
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
            <span>${esc(state.user?.name || "")}</span>
            <button class="linkish" id="signout">Sign out</button>
          </div>
        </header>
        ${crumbs ? `<nav class="crumbs">${crumbs}</nav>` : ""}
        ${inner}
      </div>`;
  }

  function bindShell() {
    const b = document.getElementById("signout");
    if (b) b.onclick = signOut;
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
                <label class="field">Location<input name="location" placeholder="Town or LGA"></label>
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
      app.innerHTML = shell(
        `
        <div class="head">
          <div><h2>${esc(farm.name)}</h2><p class="sub">${esc(farm.location || "No location")}${farm.size_hectares ? " · " + esc(farm.size_hectares) + " ha" : ""}</p></div>
          <button class="btn ghost small" id="delfarm">Delete farm</button>
        </div>
        ${
          crops.length
            ? `<ul class="list">${crops
                .map(
                  (c) => `<li><a class="item" href="#/crop/${c.id}">
                    <div><h3>${esc(c.name)}${c.variety ? " (" + esc(c.variety) + ")" : ""}</h3>
                    <div class="meta">${c.planted_on ? "Planted " + esc(fmtDate(c.planted_on)) + " · " : ""}${c.diagnosis_count} check${c.diagnosis_count === 1 ? "" : "s"}</div></div>
                    <span class="go">Check a leaf</span></a></li>`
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

  function diagnosisCard(d) {
    const treat = listItems(d.treatment);
    const prevent = listItems(d.prevention);
    const sev = ["none", "mild", "moderate", "severe"].includes(d.severity) ? d.severity : "none";
    const sevLabel = { none: "No damage", mild: "Mild", moderate: "Moderate", severe: "Severe" }[sev];
    return `
      <article class="diag" data-id="${d.id}">
        <div class="top">
          <img class="thumb" alt="Leaf photo from this check" data-img="${d.id}">
          <div>
            <h3>${esc(d.condition)}</h3>
            <div class="chips">
              <span class="chip ${sev}">${sevLabel}</span>
              <span class="chip conf">${esc(d.confidence || "low")} confidence</span>
            </div>
            <p class="when" style="margin-top:8px">${esc(fmtDate(d.created_at))}</p>
          </div>
        </div>
        <div class="body">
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

        <form id="scanform">
          <label class="finder" id="finder">
            <i class="corner tl"></i><i class="corner tr"></i><i class="corner bl"></i><i class="corner br"></i>
            <input type="file" name="photo" accept="image/jpeg,image/png,image/webp" capture="environment" id="photo" aria-label="Leaf photo">
            <span class="hint" id="hint"><strong>Add a leaf photo</strong><span>Fill the frame with one affected leaf in good light.</span></span>
          </label>
          <button class="btn lime" type="submit" id="scanbtn" disabled>Check this leaf</button>
        </form>
        <p class="note">AgriLens gives guidance, not a lab result. For severe or spreading damage, show the plant to your local extension officer.</p>

        <h2 style="margin-top:34px;font-size:1.3rem">Past checks</h2>
        <div class="history" id="history">
          ${diagnoses.length ? diagnoses.map(diagnosisCard).join("") : `<div class="empty"><strong>No checks yet</strong>Your first result will show up here.</div>`}
        </div>`,
        `<a href="#/">Farms</a> / <a href="#/farm/${crop.farm_id}">Back to farm</a> / ${esc(crop.name)}`
      );
      bindShell();
      loadImages(document.getElementById("history"));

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

      photo.onchange = () => {
        const file = photo.files[0];
        finder.querySelector("img.preview")?.remove();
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
        if (!photo.files[0]) return;
        showError(form, "");
        btn.disabled = true;
        btn.textContent = "Examining leaf…";
        finder.classList.add("scanning");
        try {
          const fd = new FormData();
          fd.append("photo", photo.files[0]);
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
})();
