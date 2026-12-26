// Tiny translation engine. English text is the key. Each language file is a list of
// translations in the same order as public/i18n/keys.js, so the app never needs ids.
(function () {
  var LOCALES = { en: "en-NG", ig: "en-NG", pcm: "en-NG", fr: "fr", es: "es", ja: "ja", nl: "nl" };
  var NAMES = { en: "English", ig: "Igbo", pcm: "Pidgin", fr: "Français", es: "Español", ja: "日本語", nl: "Nederlands" };
  var lang = "en";
  var map = null; // English -> translation, for the current language
  var observer = null;
  var busy = false;
  var original = new WeakMap(); // text node -> its English text, so switching back works

  function norm(s) { return String(s).replace(/\s+/g, " ").trim(); }

  function build(code) {
    var keys = window.I18N_KEYS || [];
    var list = (window.I18N_DATA || {})[code];
    if (!list) return null;
    var m = Object.create(null);
    for (var i = 0; i < keys.length; i++) if (list[i]) m[keys[i]] = list[i];
    return m;
  }

  // t("Delete {name}?", { name }) -> translated text with the values filled in.
  function t(key, vars) {
    var s = (map && map[key]) || key;
    if (vars) s = s.replace(/\{(\w+)\}/g, function (_, k) { return vars[k] == null ? "" : vars[k]; });
    return s;
  }
  // Translate a message that may carry a trailing detail, like "Could not share the file: Error".
  function tr(msg) {
    if (!msg || !map) return msg;
    var k = norm(msg);
    return map[k] || msg;
  }

  var ATTRS = ["placeholder", "aria-label", "title", "alt"];
  function skip(el) {
    return !el || /^(SCRIPT|STYLE|TEXTAREA|CODE)$/.test(el.tagName) || (el.closest && el.closest("[data-notr]"));
  }
  function applyNode(root) {
    if (!map || !root) return;
    busy = true;
    try {
      var walker = document.createTreeWalker(root.nodeType === 1 || root.nodeType === 11 ? root : document.body, NodeFilter.SHOW_TEXT);
      var n;
      while ((n = walker.nextNode())) {
        if (skip(n.parentNode)) continue;
        var text = n.nodeValue;
        var key = norm(text);
        if (!key) continue;
        var hit = map[key];
        if (hit) {
          var lead = text.match(/^\s*/)[0], trail = text.match(/\s*$/)[0];
          original.set(n, key);
          n.nodeValue = lead + hit + trail;
        }
      }
      if (root.querySelectorAll) {
        var els = root.querySelectorAll("[placeholder],[aria-label],[title],[alt]");
        for (var i = 0; i < els.length; i++) {
          if (skip(els[i])) continue;
          for (var j = 0; j < ATTRS.length; j++) {
            var v = els[i].getAttribute(ATTRS[j]);
            if (v && map[norm(v)]) els[i].setAttribute(ATTRS[j], map[norm(v)]);
          }
        }
      }
    } finally {
      busy = false;
    }
  }

  function watch() {
    if (observer || !window.MutationObserver) return;
    observer = new MutationObserver(function (muts) {
      if (busy || !map) return;
      for (var i = 0; i < muts.length; i++) {
        var m = muts[i];
        if (m.type === "childList") {
          for (var j = 0; j < m.addedNodes.length; j++) {
            var a = m.addedNodes[j];
            if (a.nodeType === 3) applyNode(a.parentNode);
            else if (a.nodeType === 1) applyNode(a);
          }
        }
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });
  }

  function setDocument(code) {
    document.documentElement.lang = code === "pcm" ? "pcm" : code;
    document.documentElement.dir = "ltr";
  }

  // Loads a language file (if needed) and calls back when it is ready. English needs no file.
  function load(code, done) {
    if (!NAMES[code]) code = "en";
    function finish() {
      lang = code;
      map = code === "en" ? null : build(code);
      try { localStorage.setItem("agrilens_lang", code); } catch (e) {}
      setDocument(code);
      if (map) { watch(); applyNode(document.body); }
      if (done) done(code);
    }
    if (code === "en" || (window.I18N_DATA || {})[code]) return finish();
    var s = document.createElement("script");
    s.src = "/i18n/" + code + ".js";
    s.onload = finish;
    s.onerror = function () { code = "en"; finish(); }; // offline and not cached: stay in English
    document.head.appendChild(s);
  }

  window.I18N = {
    t: t,
    tr: tr,
    load: load,
    apply: function () { applyNode(document.body); },
    get lang() { return lang; },
    locale: function () { return LOCALES[lang] || "en-NG"; },
    names: NAMES,
    saved: function () { try { return localStorage.getItem("agrilens_lang"); } catch (e) { return null; } },
  };
})();
