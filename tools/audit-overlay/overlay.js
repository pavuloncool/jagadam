/*!
 * audit-overlay — nakładka audytu UI na żywych ekranach.
 * Jeden plik, bez zależności. Wejście: audit.json (format „audit-overlay/1”, zob. README.md).
 * Wyjście: decyzje TAK / NIE / uwaga w localStorage + eksport JSON i Markdown.
 *
 * Ładowanie: <script src="overlay.js" data-audit-src="audit.json" data-off-url="…"></script>,
 * bookmarklet albo wklejenie do konsoli. Konfiguracja: window.AUDIT_OVERLAY_CONFIG
 * ({ auditSrc, offUrl, labels, adapters }) przed załadowaniem albo window.AuditOverlay po.
 *
 * Nakładka nie zmienia strony, dopóki nie jest włączona. Jedyna ingerencja w DOM aplikacji to tryb
 * „po”: ukrycie elementów (inline display:none) i wstawienie paska „zwinięte” — cofane przy „przed”.
 */
(() => {
  "use strict";
  if (window.AuditOverlay && window.AuditOverlay.__loaded) {
    window.AuditOverlay.show();
    return;
  }

  const script = document.currentScript;
  const userConfig = window.AUDIT_OVERLAY_CONFIG || {};
  const config = {
    auditSrc: userConfig.auditSrc || script?.dataset.auditSrc || null,
    offUrl: userConfig.offUrl || script?.dataset.offUrl || null,
  };

  // ── Słownik (PL, neutralny płciowo; podmiana: AUDIT_OVERLAY_CONFIG.labels) ─────────────────
  const L = Object.assign(
    {
      title: "Audyt UI",
      before: "Przed",
      after: "Po",
      minimize: "Zwiń panel",
      thisScreen: "Ten ekran",
      offScreen: "Poza ekranem",
      otherScreens: "Inne ekrany",
      noPointsHere: "Brak punktów dla tego adresu.",
      found: "na ekranie: {n}",
      foundBy: "kotwica: {anchor}",
      notFound: "nie znaleziono na ekranie",
      needsState: "wymaga stanu: {state}",
      hiddenNow: "ukryte w trybie „po”",
      simplified: "pokaz uproszczony: tylko ramka",
      yes: "TAK",
      no: "NIE",
      note: "Uwaga…",
      variant: "Wariant",
      variantDefault: "propozycja główna",
      sameAs: "Ta sama decyzja co {id}.",
      dependsOn: "Zależy od {id}.",
      business: "decyzja biznesowa",
      changed: "Punkt zmienił się po decyzji. Sprawdź ponownie.",
      progress: "Decyzje: {done} z {total}",
      exportJson: "Eksport JSON",
      exportMd: "Eksport MD",
      loadAudit: "Wczytaj audit.json",
      clear: "Wyczyść decyzje",
      clearConfirm: "Usunąć wszystkie decyzje tego audytu z tej przeglądarki?",
      off: "Wyłącz tryb audytu",
      loadError: "Nie udało się wczytać audytu: {error}",
      noAudit: "Brak audytu. Wczytaj plik audit.json.",
      collapsed: "▸ zwinięte: {id} {title}",
      undecided: "bez decyzji",
      copyKeysTitle: "Teksty",
      copyRemove: "usuń",
      copyEdit: "zmień",
      copyAdd: "dodaj",
      action: {
        remove: "usuń",
        merge: "połącz",
        collapse: "zwiń",
        shorten: "skróć",
        move: "przenieś",
        question: "pytanie",
      },
      anchorType: { selector: "selektor", text: "tekst", copyKey: "klucz" },
    },
    userConfig.labels || {},
  );
  const fmt = (s, vars) => String(s).replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));

  const COLORS = {
    remove: "#d1242f",
    merge: "#8250df",
    collapse: "#d4700a",
    shorten: "#b08800",
    move: "#0969da",
    question: "#1a7f64",
  };

  // ── Znaczniki stega (niewidoczne znaki): Sanity / @vercel/stega i własne znaczniki projektu ────
  // Format: prefiks 4 × U+200B, potem każdy bajt UTF-8 JSON-a jako 4 cyfry o podstawie 4
  // (U+200B, U+200C, U+200D, U+FEFF), od najstarszych bitów.
  const ZW = ["​", "‌", "‍", "﻿"];
  const ZW_VAL = Object.fromEntries(ZW.map((c, i) => [c, i]));
  const ZW_RUN = /[​‌‍﻿⁠-⁤]{4,}/g;
  const ZW_ANY = /[​‌‍﻿⁠-⁤]/g;
  const PREFIX = ZW[0].repeat(4);

  function decodeRun(run) {
    const start = run.indexOf(PREFIX);
    if (start < 0) return null;
    let body = run.slice(start + 4);
    while (body.startsWith(ZW[0]) && body.length % 4) body = body.slice(1);
    if (body.length % 4) return null;
    const bytes = new Uint8Array(body.length / 4);
    for (let i = 0; i < bytes.length; i++) {
      let b = 0;
      for (let j = 0; j < 4; j++) {
        const v = ZW_VAL[body[i * 4 + j]];
        if (v === undefined) return null;
        b = (b << 2) | v;
      }
      bytes[i] = b;
    }
    try {
      const text = new TextDecoder().decode(bytes);
      return JSON.parse(text.split("\u0000")[0]);
    } catch {
      return null;
    }
  }

  /** Klucz z ładunku znacznika: własny ({key}) albo Sanity (href …;path=pole). */
  function keyFromPayload(p) {
    if (!p || typeof p !== "object") return null;
    if (typeof p.key === "string") return p.key;
    if (typeof p.href === "string") {
      const m = p.href.match(/[;?&]path=([^;&]+)/);
      const path = m ? decodeURIComponent(m[1]) : null;
      if (path && typeof api.stegaPathToKey === "function") return api.stegaPathToKey(path, p);
      return path;
    }
    return null;
  }

  // ── Indeks tekstu strony ─────────────────────────────────────────────────────────────────
  let host = null; // element nakładki (wykluczony z wyszukiwania)

  function textNodes(root) {
    const out = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode(n) {
        const p = n.parentElement;
        if (!p) return NodeFilter.FILTER_REJECT;
        if (host && (p === host || host.contains(p))) return NodeFilter.FILTER_REJECT;
        if (p.closest("script,style,noscript,template,audit-overlay-collapsed")) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      },
    });
    for (let n = walker.nextNode(); n; n = walker.nextNode()) out.push(n);
    return out;
  }

  /** Klucz → [{el, range}] dla znaczników w tekście i w atrybutach. */
  function buildKeyIndex() {
    const index = new Map();
    const add = (key, hit) => {
      if (!key) return;
      if (!index.has(key)) index.set(key, []);
      index.get(key).push(hit);
    };
    for (const node of textNodes(document.body)) {
      const s = node.data;
      ZW_RUN.lastIndex = 0;
      let m;
      let segStart = 0;
      while ((m = ZW_RUN.exec(s))) {
        const key = keyFromPayload(decodeRun(m[0]));
        if (key) {
          const range = document.createRange();
          range.setStart(node, segStart);
          range.setEnd(node, m.index);
          add(key, { el: node.parentElement, range });
        }
        segStart = m.index + m[0].length;
      }
    }
    const ATTRS = ["placeholder", "title", "aria-label", "value", "alt"];
    for (const el of document.body.querySelectorAll("[placeholder],[title],[aria-label],input[value],button[value],[alt]")) {
      if (host && host.contains(el)) continue;
      for (const a of ATTRS) {
        const v = el.getAttribute(a);
        if (!v) continue;
        for (const run of v.match(ZW_RUN) || []) add(keyFromPayload(decodeRun(run)), { el });
      }
    }
    return index;
  }

  /**
   * Szuka tekstu (z normalizacją białych znaków, bez znaczników; {placeholder} = dowolny fragment)
   * w obrębie podanych elementów. Zwraca [{el, range}].
   */
  function findText(scopes, value) {
    const hits = [];
    const pattern = new RegExp(
      String(value)
        .replace(ZW_ANY, "")
        .trim()
        .split(/(\{\w+\})/)
        .map((part) =>
          /^\{\w+\}$/.test(part)
            ? "[\\s\\S]+?"
            : part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+"),
        )
        .join(""),
      "g",
    );
    for (const scope of scopes) {
      const nodes = textNodes(scope);
      // Ciąg znaków bez znaczników + mapa pozycji → (węzeł, offset).
      let flat = "";
      const map = [];
      for (const n of nodes) {
        const d = n.data;
        for (let i = 0; i < d.length; i++) {
          const c = d[i];
          if (ZW_ANY.test(c)) {
            ZW_ANY.lastIndex = 0;
            continue;
          }
          ZW_ANY.lastIndex = 0;
          flat += c === " " ? " " : c;
          map.push([n, i]);
        }
      }
      pattern.lastIndex = 0;
      let m;
      while ((m = pattern.exec(flat))) {
        if (!m[0].length) {
          pattern.lastIndex++;
          continue;
        }
        const [sn, so] = map[m.index];
        const [en, eo] = map[m.index + m[0].length - 1];
        const range = document.createRange();
        range.setStart(sn, so);
        range.setEnd(en, eo + 1);
        let el = range.commonAncestorContainer;
        if (el.nodeType !== 1) el = el.parentElement;
        hits.push({ el, range });
      }
    }
    return hits;
  }

  // ── Adaptery kotwic ─────────────────────────────────────────────────────────────────────────
  // Adapter: (anchor, ctx) => [{el, range?}]. ctx.keyIndex() daje indeks kluczy (leniwie).
  const adapters = {
    selector(anchor) {
      try {
        return [...document.querySelectorAll(anchor.value)]
          .filter((el) => !(host && host.contains(el)))
          .map((el) => ({ el }));
      } catch {
        return [];
      }
    },
    text(anchor, ctx) {
      let scopes = [document.body];
      if (anchor.within) {
        const inner = resolveAnchor(anchor.within, ctx);
        scopes = inner.map((h) => h.el);
        if (!scopes.length) return [];
      }
      return findText(scopes, anchor.value);
    },
    copyKey(anchor, ctx) {
      const keys = Array.isArray(anchor.value) ? anchor.value : [anchor.value];
      const index = ctx.keyIndex();
      return keys.flatMap((k) => index.get(k) || []);
    },
  };

  function resolveAnchor(anchor, ctx) {
    if (typeof anchor === "string") anchor = { type: "selector", value: anchor };
    const fn = api.adapters[anchor.type];
    if (!fn) return [];
    let hits = fn(anchor, ctx) || [];
    if (anchor.closest) {
      const els = [];
      for (const h of hits) {
        const c = h.el.closest(anchor.closest);
        if (c && !els.includes(c)) els.push(c);
      }
      hits = els.map((el) => ({ el }));
    }
    if (anchor.siblingsUntil !== undefined) {
      // Element i jego następne rodzeństwo aż do elementu pasującego do selektora (bez niego) albo do końca rodzica.
      const els = [];
      for (const h of hits) {
        for (let n = h.el; n; n = n.nextElementSibling) {
          if (n !== h.el && typeof anchor.siblingsUntil === "string" && anchor.siblingsUntil && n.matches(anchor.siblingsUntil)) break;
          if (!els.includes(n) && !(host && n === host)) els.push(n);
        }
      }
      hits = els.map((el) => ({ el }));
    }
    if (typeof anchor.nth === "number") hits = hits[anchor.nth] ? [hits[anchor.nth]] : [];
    return hits;
  }

  function anchorLabel(a) {
    if (typeof a === "string") a = { type: "selector", value: a };
    const v = Array.isArray(a.value) ? a.value.join(", ") : a.value;
    return `${L.anchorType[a.type] || a.type} ${String(v).slice(0, 60)}`;
  }

  // ── Trasy ───────────────────────────────────────────────────────────────────────────────────
  function routeMatches(target, loc) {
    const routes = Array.isArray(target.route) ? target.route : [target.route];
    const path = loc.pathname.replace(/\/+$/, "") || "/";
    const okPath = routes.some((r) => {
      if (!r) return false;
      const rs = r.replace(/\/+$/, "").split("/");
      const ps = path.split("/");
      for (let i = 0; i < rs.length; i++) {
        if (rs[i] === "*") return true;
        if (i >= ps.length) return false;
        if (rs[i].startsWith(":")) {
          if (!ps[i]) return false;
          continue;
        }
        if (rs[i] !== ps[i]) return false;
      }
      return rs.length === ps.length;
    });
    if (!okPath) return false;
    if (target.query) {
      const q = new URLSearchParams(loc.search);
      for (const [k, v] of Object.entries(target.query)) {
        const cur = q.get(k);
        if (v === null ? cur !== null : v === "*" ? cur === null : cur !== String(v)) return false;
      }
    }
    return true;
  }

  // ── Stan ─────────────────────────────────────────────────────────────────────────────────────
  let audit = null;
  let auditHash = "";
  const pointHashes = new Map();
  let store = { decisions: {} };
  let ui = { mode: "before", open: true, expanded: {} };
  let resolved = []; // [{point, target, hits, anchorUsed}]
  const applied = { hidden: [], placeholders: [] };

  function hash(str) {
    let h = 0x811c9dc5;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    return (h >>> 0).toString(16).padStart(8, "0");
  }

  const LS = {
    get(k, d) {
      try {
        const v = localStorage.getItem(k);
        return v ? JSON.parse(v) : d;
      } catch {
        return d;
      }
    },
    set(k, v) {
      try {
        localStorage.setItem(k, JSON.stringify(v));
      } catch {}
    },
  };
  const keyDecisions = () => `audit-overlay:decisions:${audit.id}`;
  const keyUi = "audit-overlay:ui";
  const keyAudit = "audit-overlay:audit";

  function setAudit(a) {
    if (!a || !Array.isArray(a.points)) throw new Error("brak „points”");
    audit = a;
    auditHash = hash(JSON.stringify(a.points));
    pointHashes.clear();
    for (const p of a.points) pointHashes.set(p.id, hash(JSON.stringify(p)));
    store = LS.get(keyDecisions(), { decisions: {} });
  }

  function saveStore() {
    store.auditId = audit.id;
    store.auditHash = auditHash;
    LS.set(keyDecisions(), store);
  }

  function decisionOf(id) {
    return store.decisions[id] || {};
  }

  function setDecision(id, patch) {
    const cur = store.decisions[id] || {};
    store.decisions[id] = Object.assign(cur, patch, {
      at: new Date().toISOString(),
      url: location.pathname + location.search,
      pointHash: pointHashes.get(id),
    });
    saveStore();
  }

  // ── Rozwiązywanie i stosowanie ───────────────────────────────────────────────────────────────
  function showFor(point, target) {
    const v = decisionOf(point.id).variant;
    if (v && target.variantShow && target.variantShow[v]) return target.variantShow[v];
    return target.show || "frame";
  }

  function resolveAll() {
    let keyIndex = null;
    const ctx = { keyIndex: () => (keyIndex ??= buildKeyIndex()) };
    resolved = [];
    if (!audit) return;
    for (const point of audit.points) {
      for (const target of point.targets || []) {
        if (!routeMatches(target, location)) continue;
        let hits = [];
        let anchorUsed = null;
        for (const a of target.anchors || []) {
          hits = resolveAnchor(a, ctx);
          if (hits.length) {
            anchorUsed = a;
            break;
          }
        }
        resolved.push({ point, target, hits, anchorUsed });
      }
    }
  }

  function revert() {
    for (const { el, prev, hadStyle } of applied.hidden) {
      if (prev === null) el.style.removeProperty("display");
      else el.style.setProperty("display", prev.value, prev.priority);
      if (!hadStyle && !el.getAttribute("style")) el.removeAttribute("style");
    }
    applied.hidden = [];
    for (const ph of applied.placeholders) ph.remove();
    applied.placeholders = [];
    if (window.CSS && CSS.highlights) {
      CSS.highlights.delete("audit-overlay-mark");
      CSS.highlights.delete("audit-overlay-strike");
    }
  }

  function hide(el) {
    if (applied.hidden.some((h) => h.el === el)) return;
    const v = el.style.getPropertyValue("display");
    applied.hidden.push({
      el,
      hadStyle: el.hasAttribute("style"),
      prev: v ? { value: v, priority: el.style.getPropertyPriority("display") } : null,
    });
    el.style.setProperty("display", "none", "important");
  }

  function apply() {
    mutating = true;
    revert();
    const after = ui.mode === "after";
    const marks = [];
    const strikes = [];
    for (const r of resolved) {
      const show = showFor(r.point, r.target);
      for (const h of r.hits) {
        if (h.range && (show === "strike" || show === "frame")) {
          (after && show === "strike" ? strikes : marks).push(h.range);
        }
      }
      if (!after) continue;
      if (show === "hide") r.hits.forEach((h) => hide(h.el));
      if (show === "collapse" && r.hits.length) {
        const els = r.hits.map((h) => h.el);
        // Pasek „zwinięte” przed każdym ciągiem sąsiadujących elementów.
        const starts = els.filter((e) => !els.includes(e.previousElementSibling));
        for (const first of starts) {
        const run = [];
        for (let n = first; n && els.includes(n); n = n.nextElementSibling) run.push(n);
        const ph = document.createElement("audit-overlay-collapsed");
        ph.setAttribute("data-point", r.point.id);
        const shadow = ph.attachShadow({ mode: "open" });
        shadow.innerHTML = `<style>:host{display:block;margin:4px 0}button{all:unset;cursor:pointer;font:13px/1.4 system-ui,sans-serif;color:#555;border:1px dashed ${COLORS.collapse};border-radius:4px;padding:2px 8px}</style><button type="button"></button>`;
        shadow.querySelector("button").textContent = fmt(L.collapsed, { id: r.point.id, title: r.point.title || "" });
        shadow.querySelector("button").addEventListener("click", () => {
          const hidden = run.every((e) => e.style.getPropertyValue("display") === "none");
          mutating = true;
          run.forEach((e) => (hidden ? e.style.removeProperty("display") : e.style.setProperty("display", "none", "important")));
          queueMicrotask(() => (mutating = false));
          drawSoon();
        });
        first.parentNode.insertBefore(ph, first);
        applied.placeholders.push(ph);
        }
        els.forEach(hide);
      }
    }
    if (window.CSS && CSS.highlights && window.Highlight) {
      if (marks.length) CSS.highlights.set("audit-overlay-mark", new Highlight(...marks));
      if (strikes.length) CSS.highlights.set("audit-overlay-strike", new Highlight(...strikes));
    }
    queueMicrotask(() => (mutating = false));
  }

  // ── Interfejs (Shadow DOM) ───────────────────────────────────────────────────────────────────
  let shadow, layer, panel;
  let docStyle = null;

  const CSS_TEXT = `
:host{all:initial}
*{box-sizing:border-box}
.layer{position:absolute;top:0;left:0;width:0;height:0;z-index:2147483645;pointer-events:none}
.box{position:absolute;border:2px solid var(--c);border-radius:3px;background:color-mix(in srgb,var(--c) 6%,transparent)}
.box.dim{border-style:dashed}
.badge{position:absolute;pointer-events:auto;cursor:pointer;font:600 11px/1.6 system-ui,sans-serif;color:#fff;background:var(--c);border-radius:3px;padding:0 5px;white-space:nowrap;box-shadow:0 1px 2px #0003}
.badge.yes::after{content:" ✓"}.badge.no::after{content:" ✕"}
.badge.flash,.box.flash{outline:3px solid #ffd33d}
.panel{position:fixed;top:8px;right:8px;bottom:8px;width:380px;max-width:calc(100vw - 16px);z-index:2147483646;display:flex;flex-direction:column;background:#fff;color:#1f2328;border:1px solid #d0d7de;border-radius:8px;box-shadow:0 8px 24px #0003;font:13px/1.45 system-ui,-apple-system,"Segoe UI",sans-serif}
.panel.min{top:auto;bottom:8px;width:auto;height:auto}
.panel.min .body,.panel.min .foot,.panel.min .modes{display:none}
.head{display:flex;gap:6px;align-items:center;padding:8px 10px;border-bottom:1px solid #d0d7de}
.head strong{flex:1;font-size:13px}
button{font:inherit;cursor:pointer;border:1px solid #d0d7de;background:#f6f8fa;color:inherit;border-radius:5px;padding:2px 8px}
button.on{background:#1f2328;color:#fff;border-color:#1f2328}
button.yes.on{background:#1a7f37;border-color:#1a7f37}
button.no.on{background:#d1242f;border-color:#d1242f}
.modes{display:flex}.modes button{border-radius:0}.modes button:first-child{border-radius:5px 0 0 5px}.modes button:last-child{border-radius:0 5px 5px 0;margin-left:-1px}
.body{flex:1;overflow:auto;padding:4px 10px 10px}
h3{font-size:12px;text-transform:uppercase;letter-spacing:.04em;color:#59636e;margin:12px 0 4px}
.pt{border:1px solid #d0d7de;border-radius:6px;margin:6px 0;padding:6px 8px}
.pt.missing{background:#fff8c5}
.pt .row{display:flex;gap:6px;align-items:baseline;cursor:pointer}
.pid{font-weight:700;color:#fff;background:var(--c);border-radius:3px;padding:0 5px;font-size:11px;white-space:nowrap}
.act{color:var(--c);font-weight:600;font-size:11px;white-space:nowrap}
.ttl{flex:1}
.meta{color:#59636e;font-size:12px;margin-top:2px}
.warn{color:#9a6700}
.txt{white-space:pre-wrap;margin:6px 0;color:#1f2328}
.dec{display:flex;gap:6px;align-items:center;margin-top:6px;flex-wrap:wrap}
textarea{width:100%;min-height:44px;margin-top:6px;font:inherit;border:1px solid #d0d7de;border-radius:5px;padding:4px 6px;resize:vertical}
select{font:inherit}
.foot{display:flex;flex-wrap:wrap;gap:6px;padding:8px 10px;border-top:1px solid #d0d7de;align-items:center}
.foot .prog{flex-basis:100%;color:#59636e}
a{color:#0969da}
ul.keys{margin:4px 0 0 16px;padding:0;font-size:12px;color:#59636e}
code{font:12px ui-monospace,SFMono-Regular,Menlo,monospace}
.other a{display:block}
`;

  function ensureUi() {
    if (host) return;
    host = document.createElement("audit-overlay");
    shadow = host.attachShadow({ mode: "open" });
    shadow.innerHTML = `<style>${CSS_TEXT}</style><div class="layer"></div><div class="panel"></div>`;
    layer = shadow.querySelector(".layer");
    panel = shadow.querySelector(".panel");
    // Poza <body>: React nie przerenderuje go razem ze stroną.
    document.documentElement.appendChild(host);
    docStyle = document.createElement("style");
    docStyle.setAttribute("data-audit-overlay", "");
    docStyle.textContent =
      "::highlight(audit-overlay-mark){background-color:#fff3b0}" +
      "::highlight(audit-overlay-strike){text-decoration:line-through 2px #d1242f;color:#8c959f;background-color:#ffebe9}";
    document.head.appendChild(docStyle);
  }

  function el(tag, attrs = {}, ...children) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v === undefined || v === null || v === false) continue;
      if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
      else if (k === "style") e.setAttribute("style", v);
      else if (k === "class") e.className = v;
      else e.setAttribute(k, v === true ? "" : v);
    }
    for (const c of children.flat()) if (c !== null && c !== undefined && c !== false) e.append(c.nodeType ? c : String(c));
    return e;
  }

  const color = (p) => COLORS[p.action] || "#57606a";

  function drawBoxes() {
    if (!layer) return;
    layer.textContent = "";
    const sx = window.scrollX;
    const sy = window.scrollY;
    const badgeSpots = [];
    for (const r of resolved) {
      const p = r.point;
      const d = decisionOf(p.id).decision;
      let first = true;
      for (const h of r.hits) {
        const rects = h.range ? [...h.range.getClientRects()] : [h.el.getBoundingClientRect()];
        const vis = rects.filter((rc) => rc.width || rc.height);
        if (!vis.length) continue;
        const box = {
          left: Math.min(...vis.map((x) => x.left)),
          top: Math.min(...vis.map((x) => x.top)),
          right: Math.max(...vis.map((x) => x.right)),
          bottom: Math.max(...vis.map((x) => x.bottom)),
        };
        const b = el("div", {
          class: "box" + (showFor(p, r.target) === "frame" && p.action !== "question" ? " dim" : ""),
          "data-id": p.id,
          style: `--c:${color(p)};left:${box.left + sx - 3}px;top:${box.top + sy - 3}px;width:${box.right - box.left + 6}px;height:${box.bottom - box.top + 6}px`,
        });
        layer.append(b);
        if (!first) continue;
        first = false;
        // Plakietki nie nachodzą na siebie: kolejne w tym samym miejscu przesuwamy w prawo.
        let bx = box.left + sx - 3;
        const by = Math.max(0, box.top + sy - 20);
        while (badgeSpots.some(([x, y]) => Math.abs(x - bx) < 70 && Math.abs(y - by) < 16)) bx += 72;
        badgeSpots.push([bx, by]);
        const badge = el(
          "div",
          {
            class: "badge" + (d === "yes" ? " yes" : d === "no" ? " no" : ""),
            "data-id": p.id,
            style: `--c:${color(p)};left:${bx}px;top:${by}px`,
            title: p.title || "",
            onclick: () => focusPoint(p.id),
          },
          `${p.id} ${L.action[p.action] || p.action}`,
        );
        layer.append(badge);
      }
    }
  }

  function focusPoint(id) {
    ui.open = true;
    ui.expanded[id] = true;
    saveUi();
    renderPanel();
    const item = panel.querySelector(`[data-pt="${CSS.escape(id)}"]`);
    if (item) item.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }

  function scrollToPoint(id) {
    const r = resolved.find((x) => x.point.id === id && x.hits.length);
    if (!r) return;
    const h = r.hits[0];
    const target = h.el.style.getPropertyValue("display") === "none" ? applied.placeholders.find((p) => p.dataset.point === id) : h.el;
    if (!target) return;
    target.scrollIntoView({ block: "center", behavior: "smooth" });
    setTimeout(() => {
      for (const n of layer.querySelectorAll(`[data-id="${CSS.escape(id)}"]`)) {
        n.classList.add("flash");
        setTimeout(() => n.classList.remove("flash"), 1200);
      }
    }, 400);
  }

  function saveUi() {
    LS.set(keyUi, ui);
  }

  function pointItem(p, here) {
    const d = decisionOf(p.id);
    const rs = resolved.filter((r) => r.point === p);
    const hits = rs.reduce((n, r) => n + r.hits.length, 0);
    const changed = d.decision && d.pointHash && d.pointHash !== pointHashes.get(p.id);
    const open = !!ui.expanded[p.id];
    const meta = [];
    if (here) {
      if (hits) {
        meta.push(fmt(L.found, { n: hits }));
        const used = rs.find((r) => r.anchorUsed)?.anchorUsed;
        if (used) meta.push(fmt(L.foundBy, { anchor: anchorLabel(used) }));
        const shows = rs.map((r) => showFor(p, r.target));
        if (ui.mode === "after" && shows.some((s) => s === "hide" || s === "collapse")) meta.push(L.hiddenNow);
        if (shows.every((s) => s === "frame") && p.action !== "question") meta.push(L.simplified);
      } else {
        meta.push(L.notFound);
      }
    }
    const stateLabel = p.requiresState && (audit.states?.[p.requiresState] || p.requiresState);
    if (stateLabel && (!here || !hits)) meta.push(fmt(L.needsState, { state: stateLabel }));
    if (p.kind === "business") meta.push(L.business);

    const item = el(
      "div",
      { class: "pt" + (here && !hits ? " missing" : ""), "data-pt": p.id, style: `--c:${color(p)}` },
      el(
        "div",
        {
          class: "row",
          onclick: () => {
            ui.expanded[p.id] = !open;
            saveUi();
            renderPanel();
            if (!open && here) scrollToPoint(p.id);
          },
        },
        el("span", { class: "pid" }, p.id),
        el("span", { class: "act" }, L.action[p.action] || p.action),
        el("span", { class: "ttl" }, p.title || ""),
        el("span", {}, d.decision === "yes" ? "✓" : d.decision === "no" ? "✕" : d.note ? "✎" : ""),
      ),
      meta.length ? el("div", { class: "meta" }, meta.join(" · ")) : null,
      changed ? el("div", { class: "meta warn" }, L.changed) : null,
    );
    if (!open) return item;

    if (p.body) item.append(el("div", { class: "txt" }, p.body));
    if (p.sameAs) item.append(el("div", { class: "meta" }, fmt(L.sameAs, { id: p.sameAs })));
    if (p.dependsOn) item.append(el("div", { class: "meta" }, fmt(L.dependsOn, { id: [].concat(p.dependsOn).join(", ") })));
    if (p.copyKeys) {
      const lis = [];
      for (const [kind, label] of [["remove", L.copyRemove], ["edit", L.copyEdit], ["add", L.copyAdd]]) {
        for (const k of p.copyKeys[kind] || []) lis.push(el("li", {}, `${label}: `, el("code", {}, k)));
      }
      if (lis.length) item.append(el("div", { class: "meta" }, L.copyKeysTitle), el("ul", { class: "keys" }, lis));
    }
    const dec = el(
      "div",
      { class: "dec" },
      el("button", { class: "yes" + (d.decision === "yes" ? " on" : ""), onclick: () => decide(p.id, d.decision === "yes" ? null : "yes") }, L.yes),
      el("button", { class: "no" + (d.decision === "no" ? " on" : ""), onclick: () => decide(p.id, d.decision === "no" ? null : "no") }, L.no),
    );
    if (p.variants?.length) {
      const sel = el(
        "select",
        {
          onchange: (e) => {
            setDecision(p.id, { variant: e.target.value || null });
            refresh();
          },
        },
        el("option", { value: "" }, L.variantDefault),
        p.variants.map((v) => el("option", { value: v.id, selected: d.variant === v.id }, v.title)),
      );
      dec.append(el("label", {}, `${L.variant}: `, sel));
    }
    item.append(dec);
    const ta = el("textarea", { placeholder: L.note });
    ta.value = d.note || "";
    let t;
    ta.addEventListener("input", () => {
      clearTimeout(t);
      t = setTimeout(() => {
        setDecision(p.id, { note: ta.value });
        updateProgress();
      }, 300);
    });
    item.append(ta);
    return item;
  }

  function decide(id, decision) {
    setDecision(id, { decision });
    renderPanel();
    drawBoxes();
  }

  function progressText() {
    const total = audit.points.length;
    const done = audit.points.filter((p) => store.decisions[p.id]?.decision).length;
    return fmt(L.progress, { done, total });
  }

  function updateProgress() {
    const n = panel.querySelector(".prog");
    if (n) n.textContent = progressText();
  }

  function renderPanel() {
    if (!panel) return;
    const scroll = panel.querySelector(".body")?.scrollTop || 0;
    panel.textContent = "";
    panel.classList.toggle("min", !ui.open);
    const head = el(
      "div",
      { class: "head" },
      el("strong", { style: "cursor:pointer", onclick: () => toggleOpen() }, audit ? audit.title || L.title : L.title),
      el(
        "div",
        { class: "modes" },
        el("button", { class: ui.mode === "before" ? "on" : "", onclick: () => setMode("before") }, L.before),
        el("button", { class: ui.mode === "after" ? "on" : "", onclick: () => setMode("after") }, L.after),
      ),
      el("button", { title: L.minimize, onclick: () => toggleOpen() }, ui.open ? "–" : "+"),
    );
    panel.append(head);
    const body = el("div", { class: "body" });
    panel.append(body);
    if (!audit) {
      body.append(el("p", {}, L.noAudit));
    } else {
      const here = new Set(resolved.map((r) => r.point));
      const herePts = audit.points.filter((p) => here.has(p));
      body.append(el("h3", {}, `${L.thisScreen} (${herePts.length})`));
      if (!herePts.length) body.append(el("p", { class: "meta" }, L.noPointsHere));
      herePts.forEach((p) => body.append(pointItem(p, true)));
      const off = audit.points.filter((p) => !(p.targets || []).length);
      if (off.length) {
        body.append(el("h3", {}, `${L.offScreen} (${off.length})`));
        off.forEach((p) => body.append(pointItem(p, false)));
      }
      const others = audit.points.filter((p) => !here.has(p) && (p.targets || []).length);
      if (others.length) {
        const det = el("details", { class: "other" }, el("summary", {}, `${L.otherScreens} (${others.length})`));
        const byRoute = new Map();
        for (const p of others) {
          const t = p.targets[0];
          const key = t.href || [].concat(t.route)[0];
          if (!byRoute.has(key)) byRoute.set(key, []);
          byRoute.get(key).push(p);
        }
        for (const [route, pts] of byRoute) {
          const href = route && !route.includes(":") && !route.includes("*") ? route : null;
          det.append(
            href ? el("a", { href }, `${route} (${pts.length})`) : el("div", { class: "meta" }, `${route} (${pts.length})`),
          );
          pts.forEach((p) => det.append(pointItem(p, false)));
        }
        body.append(det);
      }
    }
    const foot = el(
      "div",
      { class: "foot" },
      audit ? el("span", { class: "prog" }, progressText()) : null,
      audit ? el("button", { onclick: exportJson }, L.exportJson) : null,
      audit ? el("button", { onclick: exportMd }, L.exportMd) : null,
      el("button", { onclick: pickAuditFile }, L.loadAudit),
      audit ? el("button", { onclick: clearDecisions }, L.clear) : null,
      config.offUrl ? el("a", { href: config.offUrl }, L.off) : null,
    );
    panel.append(foot);
    body.scrollTop = scroll;
  }

  function toggleOpen() {
    ui.open = !ui.open;
    saveUi();
    renderPanel();
  }

  function setMode(mode) {
    ui.mode = mode;
    saveUi();
    refresh();
  }

  // ── Eksport / import ────────────────────────────────────────────────────────────────────────
  function download(name, text, type) {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function exportData() {
    return {
      format: "audit-overlay-decisions/1",
      auditId: audit.id,
      auditHash,
      source: audit.source || null,
      exportedAt: new Date().toISOString(),
      decisions: Object.fromEntries(
        audit.points.map((p) => {
          const d = store.decisions[p.id] || {};
          return [
            p.id,
            {
              title: p.title || "",
              action: p.action,
              decision: d.decision || null,
              variant: d.variant || null,
              note: d.note || "",
              at: d.at || null,
              url: d.url || null,
              changedSinceDecision: !!(d.pointHash && d.pointHash !== pointHashes.get(p.id)),
            },
          ];
        }),
      ),
    };
  }

  function exportJson() {
    download("audit-decisions.json", JSON.stringify(exportData(), null, 2) + "\n", "application/json");
  }

  function exportMd() {
    const data = exportData();
    const lines = [`# Decyzje: ${audit.title || audit.id}`, "", `Eksport ${data.exportedAt}. ${progressText()}.`, ""];
    for (const [id, d] of Object.entries(data.decisions)) {
      const dec = d.decision === "yes" ? L.yes : d.decision === "no" ? L.no : L.undecided;
      const variant = d.variant ? ` (${L.variant.toLowerCase()}: ${audit.points.find((p) => p.id === id)?.variants?.find((v) => v.id === d.variant)?.title || d.variant})` : "";
      lines.push(`- **${id}** ${dec}${variant}${d.note ? ` — ${d.note.replace(/\s+/g, " ").trim()}` : ""}`);
    }
    download("audit-decisions.md", lines.join("\n") + "\n", "text/markdown");
  }

  function pickAuditFile() {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".json,application/json";
    input.onchange = async () => {
      const f = input.files?.[0];
      if (!f) return;
      try {
        const a = JSON.parse(await f.text());
        setAudit(a);
        LS.set(keyAudit, a);
        refresh();
      } catch (e) {
        alert(fmt(L.loadError, { error: e.message }));
      }
    };
    input.click();
  }

  function clearDecisions() {
    if (!confirm(L.clearConfirm)) return;
    store = { decisions: {} };
    saveStore();
    refresh();
  }

  // ── Odświeżanie: zmiany DOM, nawigacja SPA, rozmiar okna ─────────────────────────────────────
  let mutating = false;
  let refreshTimer = null;
  let drawTimer = null;
  let lastUrl = location.href;

  function refresh() {
    if (!audit) {
      renderPanel();
      return;
    }
    mutating = true;
    revert();
    resolveAll();
    apply();
    renderPanel();
    drawBoxes();
  }

  function refreshSoon(ms = 250) {
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(refresh, ms);
  }

  function drawSoon() {
    clearTimeout(drawTimer);
    drawTimer = setTimeout(drawBoxes, 60);
  }

  function ours(node) {
    return node === host || node.nodeName === "AUDIT-OVERLAY-COLLAPSED" || node === docStyle;
  }

  function watch() {
    const mo = new MutationObserver((records) => {
      if (mutating) return;
      const relevant = records.some((r) => {
        if (ours(r.target) || (host && host.contains(r.target))) return false;
        const nodes = [...r.addedNodes, ...r.removedNodes];
        return r.type === "characterData" || nodes.some((n) => !ours(n));
      });
      if (relevant) refreshSoon();
    });
    mo.observe(document.body, { childList: true, subtree: true, characterData: true });
    window.addEventListener("resize", drawSoon);
    window.addEventListener("popstate", () => refreshSoon(50));
    for (const m of ["pushState", "replaceState"]) {
      const orig = history[m];
      history[m] = function (...args) {
        const r = orig.apply(this, args);
        if (location.href !== lastUrl) {
          lastUrl = location.href;
          refreshSoon(50);
        }
        return r;
      };
    }
    // Zmiany układu bez zmian DOM (np. obrazy, czcionki): rzadkie przerysowanie.
    setInterval(() => {
      if (location.href !== lastUrl) {
        lastUrl = location.href;
        refreshSoon(50);
      } else if (!document.hidden) drawBoxes();
    }, 1500);
  }

  // ── Start ────────────────────────────────────────────────────────────────────────────────────
  const api = {
    __loaded: true,
    adapters: Object.assign(adapters, userConfig.adapters || {}),
    stegaPathToKey: userConfig.stegaPathToKey || null,
    labels: L,
    load(a) {
      setAudit(a);
      refresh();
    },
    show() {
      ui.open = true;
      saveUi();
      renderPanel();
    },
    refresh,
    exportData: () => (audit ? exportData() : null),
  };
  window.AuditOverlay = api;

  async function start() {
    ui = Object.assign(ui, LS.get(keyUi, {}));
    ui.expanded ||= {};
    ensureUi();
    try {
      if (userConfig.audit) setAudit(userConfig.audit);
      else if (config.auditSrc) {
        const res = await fetch(config.auditSrc, { credentials: "same-origin", cache: "no-store" });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        setAudit(await res.json());
      } else {
        const saved = LS.get(keyAudit, null);
        if (saved) setAudit(saved);
      }
    } catch (e) {
      console.warn("[audit-overlay]", e);
      const saved = LS.get(keyAudit, null);
      if (saved) setAudit(saved);
    }
    refresh();
    watch();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start, { once: true });
  else start();
})();
