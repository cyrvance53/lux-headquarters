/* The Country Switch v2 (Vance's design, 2026-11-18; council rulings
   R1–R11 applied 2026-11-30 under the owner's stamp, Entry 59).

   A visitor lands; the site reads their country from their connection —
   that read is the truth FOR THE CONNECTION, never a claim about the
   person (R1). Unknown codes (XX, T1, empty) never map: USD face, no
   guess. US dollars are the PRICE OF RECORD: the US-dollar price stands
   at first paint beside every converted figure, and the converted
   figure is a labelled estimate — "estimate only; we charge USD; your
   bank sets the rate and may add a fee" (R3). Estimates use the checked
   mid rate (the shave is dead, R4), rounded UP to the minor unit.
   A plain, visible correction control lets the visitor's own hand —
   the only hand allowed — correct the read (R2). It writes on-device
   only and is never sent server-side. Picks from the pill era are
   DELETED UNREAD on load (R2b); a new pick carries a 30-day TTL and a
   persistent label while it governs. No live rate — missing, held, or
   stale — means the USD face, with a "no checked rate today" label
   where a rate was expected (R5). Freshness is measured on the file
   the live site serves: ≤36h normal · 36–72h estimates stamped
   "rate as of {date}" · >72h RATE-DARK, USD only (R6). The rates file
   is schema- and checksum-verified; any failure falls to the USD face
   (R10). Nothing is stored anywhere except the visitor's own labelled
   pick, on their own device. An in-browser-only ?debug=country panel
   renders the read, the stored keys, run_id and as_of — never
   transmitted (R10). */
(function () {
  "use strict";
  if (window.__luxCountrySwitch) return;
  window.__luxCountrySwitch = true;

  // Country -> currency. Only countries whose currency the daily rates
  // table carries live can switch; everyone else keeps the US face.
  var COUNTRY_CURRENCY = {
    CA: "CAD", GB: "GBP", AU: "AUD", NZ: "NZD", JP: "JPY", CH: "CHF",
    CN: "CNY", IN: "INR", BR: "BRL", MX: "MXN", ZA: "ZAR", AE: "AED",
    SA: "SAR", SG: "SGD", HK: "HKD", KR: "KRW", SE: "SEK", NO: "NOK",
    DK: "DKK", PL: "PLN", TH: "THB", ID: "IDR", PH: "PHP", MY: "MYR",
    VN: "VND", TW: "TWD", TR: "TRY", IL: "ILS", EG: "EGP", NG: "NGN",
    KE: "KES", GH: "GHS", PK: "PKR", BD: "BDT", LK: "LKR", NP: "NPR",
    AR: "ARS", CL: "CLP", CO: "COP", PE: "PEN", UY: "UYU", CZK: "CZK",
    HU: "HUF", RO: "RON", BG: "BGN", HR: "EUR", IS: "ISK", QA: "QAR",
    KW: "KWD", OM: "OMR", BH: "BHR", JO: "JOD", LB: "LBP", MA: "MAD",
    DZ: "DZD", TN: "TND", UA: "UAH", RS: "RSD", BA: "BAM", AL: "ALL",
    MK: "MKD", GE: "GEL", AM: "AMD", AZ: "AZN", KZ: "KZT", UZ: "UZS",
    MM: "MMK", KH: "KHR", LA: "LAK", BN: "BND", FJ: "FJD", PG: "PGK",
    JM: "JMD", TT: "TTD", BB: "BBD", BS: "BSD", BZ: "BZD", GY: "GYD",
    SR: "SRD", PY: "PYG", BO: "BOB", EC: "USD", GT: "GTQ", HN: "HNL",
    NI: "NIO", CR: "CRC", PA: "USD", DO: "DOP", HT: "HTG",
    SV: "USD", VE: "VES", AO: "AOA", MZ: "MZN", TZ: "TZS", UG: "UGX",
    ZM: "ZMW", ZW: "ZWL", ET: "ETB", CI: "XOF", SN: "XOF", ML: "XOF",
    CM: "XAF", GA: "XAF", MG: "MGA", MU: "MUR", SC: "SCR", BW: "BWP",
    NA: "NAD", SZ: "SZL", LS: "LSL", MW: "MWK", RW: "RWF",
    // Eurozone — one currency, every member country switches to it.
    DE: "EUR", FR: "EUR", IT: "EUR", ES: "EUR", NL: "EUR", BE: "EUR",
    AT: "EUR", IE: "EUR", PT: "EUR", FI: "EUR", GR: "EUR", LU: "EUR",
    MT: "EUR", CY: "EUR", EE: "EUR", LV: "EUR", LT: "EUR", SK: "EUR",
    SI: "EUR", AD: "EUR", MC: "EUR", SM: "EUR", VA: "EUR", ME: "EUR",
    XK: "EUR"
  };

  // R10 classes. USD_FACE: dollarized economies — the map already
  // carries them as USD; the class names the fact. NO_OFFER:
  // comprehensively sanctioned — no conversion is offered, ever;
  // reviewed quarterly against the house Country Screen.
  var NO_OFFER = { KP: true, IR: true, CU: true };

  var LEGACY_KEYS = ["luxCurrencyPick", "luxCurrencyCache"]; // pill era
  var PICK_KEY = "luxCountryPickV2";
  var PICK_TTL_MS = 30 * 24 * 3600 * 1000; // 30 days (R2b)

  // R2b: legacy picks are DELETED UNREAD — removed here, before any
  // code path could read them. The values are never looked at.
  LEGACY_KEYS.forEach(function (k) {
    try { window.localStorage.removeItem(k); } catch (e) {}
  });

  function countryName(code) {
    try {
      var dn = new Intl.DisplayNames(["en"], { type: "region" });
      return dn.of(code) || code;
    } catch (e) {
      return code;
    }
  }

  function currencyName(currency) {
    try {
      var parts = new Intl.NumberFormat("en-US", {
        style: "currency", currency: currency, currencyDisplay: "name"
      }).formatToParts(2);
      for (var i = 0; i < parts.length; i++) {
        if (parts[i].type === "currency") return parts[i].value;
      }
    } catch (e) {}
    return currency;
  }

  function fmt(amount, currency) {
    try {
      return new Intl.NumberFormat("en-US", {
        style: "currency", currency: currency, currencyDisplay: "symbol"
      }).format(amount);
    } catch (e) {
      return currency + " " + amount.toFixed(2);
    }
  }

  function minorDigits(currency) {
    try {
      return new Intl.NumberFormat("en-US", {
        style: "currency", currency: currency
      }).resolvedOptions().maximumFractionDigits;
    } catch (e) {
      return 2;
    }
  }

  // R4: the estimate rounds UP to the minor unit — never down.
  function roundUp(value, digits) {
    var f = Math.pow(10, digits);
    return Math.ceil(value * f - 1e-9) / f;
  }

  /* ---------- Rates file: fetch, verify (R10), freshness (R6) ---------- */

  function sha256Hex(str) {
    var buf = new TextEncoder().encode(str);
    return crypto.subtle.digest("SHA-256", buf).then(function (h) {
      var b = new Uint8Array(h), out = "";
      for (var i = 0; i < b.length; i++) {
        out += ("0" + b[i].toString(16)).slice(-2);
      }
      return out;
    });
  }

  function canonicalPairs(rates) {
    return Object.keys(rates).sort().map(function (k) {
      return k + "=" + Number(rates[k]).toFixed(6);
    }).join(",");
  }

  function verifyTable(t) {
    if (!t || t.schema !== 2 || !t.rates || !t.run_id || !t.checksum ||
        !t.generated_at) {
      return Promise.resolve(false);
    }
    if (!window.crypto || !crypto.subtle) return Promise.resolve(false);
    var payload = "lux-rates-v2|" + t.run_id + "|" + canonicalPairs(t.rates);
    return sha256Hex(payload).then(function (h) {
      return h === t.checksum;
    }).catch(function () { return false; });
  }

  function freshnessBand(t) {
    var then = Date.parse(t.generated_at);
    if (!isFinite(then)) return "dark";
    var ageH = (Date.now() - then) / 3600000;
    if (ageH < -1) return "dark"; // a file from the future is not trusted
    if (ageH <= 36) return "fresh";
    if (ageH <= 72) return "dated";
    return "dark"; // RATE-DARK (R6)
  }

  function fetchRates() {
    // Hourly cache-bust + no-cache revalidation (R11b): the version
    // stamp of record is the run_id inside the verified file itself.
    var bust = Math.floor(Date.now() / 3600000);
    return fetch("/assets/rates.json?t=" + bust, { cache: "no-cache" })
      .then(function (r) { return r.json(); })
      .catch(function () { return null; });
  }

  function fetchCountry() {
    return fetch("/api/country", { headers: { accept: "application/json" } })
      .then(function (r) { return r.json(); })
      .then(function (info) {
        var c = info && typeof info.country === "string"
          ? info.country.toUpperCase() : "";
        return c;
      })
      .catch(function () { return ""; });
  }

  /* ---------- The visitor's pick (R2/R2b) — on-device only ---------- */

  function readPick() {
    try {
      var raw = window.localStorage.getItem(PICK_KEY);
      if (!raw) return null;
      var p = JSON.parse(raw);
      if (!p || typeof p.country !== "string" || !isFinite(p.expires)) {
        return null;
      }
      if (p.expires <= Date.now()) {
        window.localStorage.removeItem(PICK_KEY); // TTL spent
        return null;
      }
      if (p.country !== "US" && !COUNTRY_CURRENCY[p.country]) return null;
      return p;
    } catch (e) {
      return null;
    }
  }

  function writePick(country) {
    try {
      window.localStorage.setItem(PICK_KEY, JSON.stringify({
        country: country, expires: Date.now() + PICK_TTL_MS
      }));
    } catch (e) {}
  }

  function clearPick() {
    try { window.localStorage.removeItem(PICK_KEY); } catch (e) {}
  }

  /* ---------- Conversion rendering (R3/R5) ---------- */

  var PRICE_RE = /US\$(\d[\d,]*\.\d{2})/g;
  var NOTICE = "All prices are in US dollars";
  var snapshots = [];
  var applied = null; // { currency, rate, band, rateDate }

  function convertText(text, ctx) {
    if (text.indexOf(NOTICE) !== -1) {
      return (
        "Prices are shown with an estimate in " + currencyName(ctx.currency) +
        " at a checked mid rate (" + ctx.rateDate + "). We charge in US " +
        "dollars — the US-dollar price is the price of record. Your bank " +
        "sets the rate and may add a fee."
      );
    }
    return text.replace(PRICE_RE, function (m, num) {
      var usd = parseFloat(num.replace(/,/g, ""));
      if (!isFinite(usd)) return m;
      var est = roundUp(usd * ctx.rate, minorDigits(ctx.currency));
      var s = m + " — about " + fmt(est, ctx.currency) + " " + ctx.currency +
        " (estimate only; we charge USD)";
      if (ctx.band === "dated") s += " · rate as of " + ctx.rateDate;
      return s;
    });
  }

  function applyConversion(ctx) {
    if (snapshots.length) {
      snapshots.forEach(function (s) {
        s.node.nodeValue = convertText(s.original, ctx);
      });
    } else {
      var walker = document.createTreeWalker(
        document.body, NodeFilter.SHOW_TEXT,
        {
          acceptNode: function (node) {
            var p = node.parentElement;
            if (!p) return NodeFilter.FILTER_REJECT;
            var tag = p.tagName;
            if (tag === "SCRIPT" || tag === "STYLE" || tag === "TEXTAREA") {
              return NodeFilter.FILTER_REJECT;
            }
            if (p.closest && p.closest("[data-no-switch]")) {
              return NodeFilter.FILTER_REJECT;
            }
            if (p.closest && p.closest("#lux-country-strip")) {
              return NodeFilter.FILTER_REJECT;
            }
            if (p.closest && p.closest("#lux-country-debug")) {
              return NodeFilter.FILTER_REJECT;
            }
            return NodeFilter.FILTER_ACCEPT;
          }
        }
      );
      var nodes = [], n;
      while ((n = walker.nextNode())) nodes.push(n);
      nodes.forEach(function (node) {
        var text = node.nodeValue;
        if (!text) return;
        if (text.indexOf(NOTICE) === -1 && text.indexOf("US$") === -1) return;
        var next = convertText(text, ctx);
        if (next !== text) {
          snapshots.push({ node: node, original: text });
          node.nodeValue = next;
        }
      });
    }
    applied = ctx;
  }

  function revertToUS() {
    snapshots.forEach(function (s) { s.node.nodeValue = s.original; });
    applied = null;
  }

  /* ---------- The correction control (R2) ---------- */

  var state = {
    connCountry: "", table: null, tableOk: false, band: "dark",
    pick: null, effective: "", currency: null, rate: null,
    heldReason: null
  };

  function el(tag, text) {
    var e = document.createElement(tag);
    if (text != null) e.textContent = text;
    return e;
  }

  function stripEl() {
    var s = document.getElementById("lux-country-strip");
    if (s) return s;
    s = el("div");
    s.id = "lux-country-strip";
    s.setAttribute("data-no-switch", "");
    s.style.cssText =
      "font:13px/1.5 system-ui,sans-serif;color:#222;background:#f6f4ee;" +
      "border-bottom:1px solid #ddd6c4;padding:6px 12px;";
    if (document.body.firstChild) {
      document.body.insertBefore(s, document.body.firstChild);
    } else {
      document.body.appendChild(s);
    }
    return s;
  }

  function linkButton(label) {
    var b = el("button", label);
    b.type = "button";
    b.style.cssText =
      "background:none;border:none;padding:0;margin-left:8px;color:#0b5cad;" +
      "text-decoration:underline;cursor:pointer;font:inherit;";
    return b;
  }

  function renderStrip() {
    var s = stripEl();
    while (s.firstChild) s.removeChild(s.firstChild);
    var line = el("span");
    var conn = state.connCountry;
    var connLabel = conn
      ? "Connection country: " + countryName(conn) + " (" + conn + ")"
      : "Connection country: not read";
    if (state.pick) {
      line.textContent =
        "You chose " + countryName(state.pick.country) +
        " (" + state.pick.country + ") · " + connLabel;
      var back = linkButton("use my connection country");
      back.addEventListener("click", function () {
        clearPick();
        state.pick = null;
        decide();
      });
      line.appendChild(back);
    } else {
      line.textContent = connLabel;
      var change = linkButton("change");
      change.addEventListener("click", function () { renderPicker(s); });
      line.appendChild(change);
    }
    s.appendChild(line);

    var note = null;
    if (applied) {
      note = "Estimates in " + applied.currency + " at a checked mid rate" +
        (applied.band === "dated"
          ? " · rate as of " + applied.rateDate : "") +
        ". We charge in US dollars; your bank sets the rate and may add a fee.";
    } else if (state.heldReason === "held") {
      note = "No checked rate for " + state.currency + " today — " +
        "prices are in US dollars.";
    } else if (state.heldReason === "missing") {
      note = "No checked rate for " + state.currency + " today — " +
        "prices are in US dollars.";
    } else if (state.heldReason === "dark") {
      note = "Rates are being re-checked — prices are in US dollars.";
    }
    if (note) {
      var n = el("span", " — " + note);
      s.appendChild(n);
    }
  }

  function renderPicker(s) {
    while (s.firstChild) s.removeChild(s.firstChild);
    var label = el("label", "Show prices for: ");
    var sel = document.createElement("select");
    sel.style.cssText = "font:inherit;margin-left:4px;";
    var codes = Object.keys(COUNTRY_CURRENCY).filter(function (c) {
      return !NO_OFFER[c];
    });
    codes.sort(function (a, b) {
      var rank = { CA: 0, US: 1 };
      var ra = rank[a] != null ? rank[a] : 2;
      var rb = rank[b] != null ? rank[b] : 2;
      if (ra !== rb) return ra - rb;
      return countryName(a) < countryName(b) ? -1 : 1;
    });
    // The US face is a first-class pick.
    var usOpt = document.createElement("option");
    usOpt.value = "US";
    usOpt.textContent = "United States (USD)";
    sel.appendChild(usOpt);
    codes.forEach(function (c) {
      if (c === "US") return;
      var o = document.createElement("option");
      o.value = c;
      o.textContent = countryName(c) + " (" + COUNTRY_CURRENCY[c] + ")";
      sel.appendChild(o);
    });
    if (state.effective) sel.value = state.effective;
    label.appendChild(sel);
    s.appendChild(label);
    var apply = linkButton("apply");
    apply.addEventListener("click", function () {
      writePick(sel.value);
      state.pick = readPick();
      decide();
    });
    s.appendChild(apply);
    var cancel = linkButton("cancel");
    cancel.addEventListener("click", function () { renderStrip(); });
    s.appendChild(cancel);
  }

  /* ---------- Decide: effective country → face (R1/R5/R6) ---------- */

  function decide() {
    revertToUS();
    state.heldReason = null;
    var eff = state.pick ? state.pick.country : state.connCountry;
    state.effective = eff;
    state.currency = null;
    state.rate = null;
    if (!eff || NO_OFFER[eff]) { renderStrip(); return; }
    var currency = COUNTRY_CURRENCY[eff];
    if (!currency || currency === "USD") { renderStrip(); return; }
    state.currency = currency;
    var t = state.table;
    if (!t || !state.tableOk) { state.heldReason = "dark"; renderStrip(); return; }
    if (state.band === "dark") { state.heldReason = "dark"; renderStrip(); return; }
    var heldList = t.held || [];
    for (var i = 0; i < heldList.length; i++) {
      if (heldList[i] && heldList[i].currency === currency) {
        state.heldReason = "held"; // R5: never convert from a held rate
        renderStrip();
        return;
      }
    }
    var rate = t.rates[currency];
    if (!rate || !isFinite(rate) || rate <= 0) {
      state.heldReason = "missing";
      renderStrip();
      return;
    }
    state.rate = rate;
    applyConversion({
      currency: currency, rate: rate, band: state.band,
      rateDate: t.date || (t.generated_at || "").slice(0, 10)
    });
    renderStrip();
  }

  /* ---------- ?debug=country (R10) — in-browser only, never sent ---------- */

  function renderDebug() {
    if (!/[?&]debug=country\b/.test(window.location.search || "")) return;
    var d = el("pre");
    d.id = "lux-country-debug";
    d.setAttribute("data-no-switch", "");
    d.style.cssText =
      "position:fixed;right:8px;bottom:8px;z-index:9999;max-width:92vw;" +
      "overflow:auto;background:#111;color:#9f9;padding:10px 12px;" +
      "font:12px/1.5 monospace;border-radius:6px;white-space:pre-wrap;";
    var keys = [];
    try {
      for (var i = 0; i < window.localStorage.length; i++) {
        keys.push(window.localStorage.key(i));
      }
    } catch (e) {}
    var t = state.table;
    var ageH = t && t.generated_at
      ? ((Date.now() - Date.parse(t.generated_at)) / 3600000).toFixed(1)
      : "n/a";
    d.textContent =
      "Country Switch debug (local only — nothing here is transmitted)\n" +
      "connection country read: " + (state.connCountry || "(empty)") + "\n" +
      "mapped currency: " + (state.connCountry
        ? (COUNTRY_CURRENCY[state.connCountry] || "(unmapped)")
        : "(none)") + "\n" +
      "stored keys on this device: " + (keys.join(", ") || "(none)") + "\n" +
      "legacy keys (luxCurrencyPick/luxCurrencyCache): deleted unread on load\n" +
      "visitor pick v2: " + (state.pick
        ? state.pick.country + " (expires " +
          new Date(state.pick.expires).toISOString() + ")"
        : "(none)") + "\n" +
      "rates run_id: " + (t ? t.run_id : "(no file)") + "\n" +
      "rates as_of (generated_at): " + (t ? t.generated_at : "(none)") + "\n" +
      "rates age: " + ageH + "h · band: " + state.band + "\n" +
      "checksum verified: " + state.tableOk + "\n" +
      "live/held: " + (t ? (t.live_count + "/" + t.held_count) : "n/a") + "\n" +
      "applied: " + (applied ? applied.currency : "USD face");
    document.body.appendChild(d);
  }

  /* ---------- Run ---------- */

  function run() {
    state.pick = readPick();
    Promise.all([fetchRates(), fetchCountry()]).then(function (res) {
      var table = res[0];
      state.connCountry = res[1] || "";
      if (table) {
        return verifyTable(table).then(function (ok) {
          state.table = table;
          state.tableOk = ok;
          state.band = ok ? freshnessBand(table) : "dark";
          decide();
          renderDebug();
        });
      }
      decide();
      renderDebug();
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", run);
  } else {
    run();
  }
})();
