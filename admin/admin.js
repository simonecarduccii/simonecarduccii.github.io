// Admin di bohememag.it: legge e salva i file della sezione Bohème su GitHub
// tramite API GitHub Contents con il token incollato dall'utente (solo nel browser).
(function (root) {
  "use strict";

  const REPO = "simonecarduccii/simonecarduccii.github.io";
  const BRANCH = "main";
  const API = "https://api.github.com";
  const SITE = "../";
  const KEY = "boheme-domain-admin-token";
  const DRAFT_KEY = "boheme-admin-local-draft";

  async function sha256Hex(value, cryptoImpl = globalThis.crypto) {
    const bytes = new TextEncoder().encode(String(value));
    const digest = await cryptoImpl.subtle.digest("SHA-256", bytes);
    return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
  }

  function matchesAccessCode(code, expectedHash, cryptoImpl) {
    if (!expectedHash || !/^[a-f0-9]{64}$/i.test(expectedHash)) return Promise.resolve(false);
    return sha256Hex(code, cryptoImpl).then((hash) => hash.toLowerCase() === expectedHash.toLowerCase());
  }

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  function encodeRepoPath(path) {
    return String(path)
      .split("/")
      .map((seg) => encodeURIComponent(seg))
      .join("/");
  }

  function fromBase64Utf8(b64) {
    const clean = String(b64 || "").replace(/\s+/g, "");
    const bin = atob(clean);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }

  function toBase64Utf8(text) {
    const bytes = new TextEncoder().encode(String(text || ""));
    let bin = "";
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  }

  function why(e) {
    if (e.status === 401) return "il token non funziona più (scaduto o revocato): esci e rientra con un token nuovo.";
    if (e.status === 403 || e.status === 404) return "il token non ha il permesso di scrivere sul repository (serve Contents: Read and write).";
    if (e.status === 409 || e.status === 422) return "il file è cambiato su GitHub mentre stavi modificando. Ricarica la sezione e riprova.";
    if (e.status === 0) return "connessione assente o instabile. Le tue modifiche sono ancora qui: riprova appena torna la rete.";
    return e.message || "errore sconosciuto";
  }

  function createClient({ getToken, fetchImpl, repo = REPO, branch = BRANCH, api = API, sleepImpl = sleep }) {
    const doFetch = fetchImpl || ((...args) => fetch(...args));

    async function gh(method, path, body) {
      const token = typeof getToken === "function" ? getToken() : "";
      for (let attempt = 0; ; attempt++) {
        let res;
        try {
          res = await doFetch(api + path, {
            method,
            headers: {
              Authorization: `Bearer ${token}`,
              Accept: "application/vnd.github+json",
              "X-GitHub-Api-Version": "2022-11-28",
              ...(body ? { "Content-Type": "application/json" } : {}),
            },
            body: body ? JSON.stringify(body) : undefined,
            cache: "no-store",
          });
        } catch (e) {
          if (attempt < 3) {
            await sleepImpl(2000 * (attempt + 1));
            continue;
          }
          const err = new Error("connessione a GitHub non riuscita (" + e.message + ")");
          err.status = 0;
          throw err;
        }
        if (res.ok) return res.status === 204 ? null : res.json();
        const text = (await res.text()).slice(0, 200);
        const limited = res.status === 429 || (res.status === 403 && /rate limit/i.test(text));
        if ((res.status >= 500 || limited) && attempt < 3) {
          const wait = Number(res.headers && res.headers.get && res.headers.get("retry-after")) * 1000 || 3000 * (attempt + 1);
          await sleepImpl(Math.min(wait, 20000));
          continue;
        }
        const err = new Error(`GitHub ${res.status}: ${text}`);
        err.status = res.status;
        throw err;
      }
    }

    async function verifyRepo() {
      return gh("GET", `/repos/${repo}`);
    }

    async function readContentFile(path, ref = branch) {
      const q = ref ? `?ref=${encodeURIComponent(ref)}` : "";
      try {
        const data = await gh("GET", `/repos/${repo}/contents/${encodeRepoPath(path)}${q}`);
        return {
          exists: true,
          path: data.path || path,
          sha: data.sha || null,
          content: fromBase64Utf8(data.content || ""),
        };
      } catch (e) {
        if (e.status === 404) {
          return { exists: false, path, sha: null, content: "" };
        }
        throw e;
      }
    }

    async function saveContentFile(path, content, message, sha = null, targetBranch = branch) {
      const payload = {
        message: message || `Update ${path} from admin`,
        content: toBase64Utf8(content),
        branch: targetBranch,
      };
      if (sha) payload.sha = sha;
      const res = await gh("PUT", `/repos/${repo}/contents/${encodeRepoPath(path)}`, payload);
      return {
        path,
        sha: res && res.content ? res.content.sha : null,
        commitSha: res && res.commit ? res.commit.sha : null,
        htmlUrl: res && res.commit ? res.commit.html_url : null,
      };
    }

    return { gh, verifyRepo, readContentFile, saveContentFile };
  }

  // ------------------------------------------------------------------ HTML field helpers

  const escAttr = (s) => String(s || "").replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const escText = (s) => String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const decodeBasic = (s) => String(s || "").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

  function parseHtmlFields(html) {
    const src = String(html || "");
    const titleMatch = src.match(/<title>([\s\S]*?)<\/title>/i);
    const descMatch = src.match(/<meta\s+name=["']description["']\s+content=["']([^"']*)["'][^>]*>/i);
    const canonMatch = src.match(/<link\s+rel=["']canonical["']\s+href=["']([^"']*)["'][^>]*>/i);
    const refreshMatch = src.match(/<meta\s+http-equiv=["']refresh["']\s+content=["']\s*\d+\s*;\s*url=([^"']*)["'][^>]*>/i);
    const h1Match = src.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
    const pMatch = src.match(/<p[^>]*>([\s\S]*?)<\/p>/i);

    return {
      title: titleMatch ? decodeBasic(titleMatch[1].trim()) : "",
      description: descMatch ? decodeBasic(descMatch[1].trim()) : "",
      canonical: canonMatch ? decodeBasic(canonMatch[1].trim()) : "",
      refreshUrl: refreshMatch ? decodeBasic(refreshMatch[1].trim()) : "",
      h1: h1Match ? decodeBasic(h1Match[1].replace(/<[^>]+>/g, "").trim()) : "",
      bodyText: pMatch ? decodeBasic(pMatch[1].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim()) : "",
    };
  }

  function applyHtmlFields(html, values) {
    let out = String(html || "");
    if (!out.trim()) {
      out = "<!doctype html>\n<html lang=\"it\">\n<head>\n<meta charset=\"utf-8\">\n<title></title>\n</head>\n<body>\n<p></p>\n</body>\n</html>\n";
    }
    if (values.title != null && /<title>[\s\S]*?<\/title>/i.test(out)) {
      out = out.replace(/<title>[\s\S]*?<\/title>/i, `<title>${escText(values.title)}</title>`);
    }
    if (values.description != null && /<meta\s+name=["']description["']\s+content=["'][^"']*["'][^>]*>/i.test(out)) {
      out = out.replace(
        /(<meta\s+name=["']description["']\s+content=["'])[^"']*(["'][^>]*>)/i,
        (_, a, b) => a + escAttr(values.description) + b
      );
    }
    if (values.canonical != null && /<link\s+rel=["']canonical["']\s+href=["'][^"']*["'][^>]*>/i.test(out)) {
      out = out.replace(
        /(<link\s+rel=["']canonical["']\s+href=["'])[^"']*(["'][^>]*>)/i,
        (_, a, b) => a + escAttr(values.canonical) + b
      );
    }
    if (values.refreshUrl != null && /<meta\s+http-equiv=["']refresh["']\s+content=["']\s*\d+\s*;\s*url=[^"']*["'][^>]*>/i.test(out)) {
      out = out.replace(
        /(<meta\s+http-equiv=["']refresh["']\s+content=["']\s*\d+\s*;\s*url=)[^"']*(["'][^>]*>)/i,
        (_, a, b) => a + escAttr(values.refreshUrl) + b
      );
    }
    if (values.h1 != null && /<h1[^>]*>[\s\S]*?<\/h1>/i.test(out)) {
      out = out.replace(/(<h1[^>]*>)[\s\S]*?(<\/h1>)/i, (_, a, b) => a + escText(values.h1) + b);
    }
    if (values.bodyText != null && /<p[^>]*>[\s\S]*?<\/p>/i.test(out)) {
      out = out.replace(/(<p[^>]*>)[\s\S]*?(<\/p>)/i, (_, a, b) => {
        const href = values.refreshUrl ? escAttr(values.refreshUrl) : null;
        if (href && values.bodyText.includes(values.refreshUrl)) {
          const parts = values.bodyText.split(values.refreshUrl);
          return `${a}${escText(parts[0])}<a href="${href}">${escText(values.refreshUrl)}</a>${escText(parts.slice(1).join(values.refreshUrl))}${b}`;
        }
        return a + escText(values.bodyText) + b;
      });
    }
    return out;
  }

  // ------------------------------------------------------------------ Browser UI

  const FIELD_LABELS = {
    title: "Titolo pagina (<title>)",
    description: "Descrizione (<meta description>)",
    canonical: "URL canonico (<link canonical>)",
    refreshUrl: "Destinazione redirect (<meta refresh>)",
    h1: "Titolo principale (<h1>)",
    bodyText: "Testo del messaggio (<p>)",
  };

  function bootBrowser() {
    const $ = (sel, el = document) => el.querySelector(sel);
    const h = (tag, attrs = {}, ...kids) => {
      const el = document.createElement(tag);
      for (const [k, v] of Object.entries(attrs)) {
        if (v == null || v === false) continue;
        if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
        else if (k === "class") el.className = v;
        else el.setAttribute(k, v === true ? "" : v);
      }
      for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid);
      return el;
    };

    let token = null;
    const lock = $("#access-lock");
    const lockForm = lock;
    const config = root.ADMIN_CONFIG || {};
    const hasAccessCode = /^[a-f0-9]{64}$/i.test(String(config.accessCodeHash || ""));
    lockForm.hidden = !hasAccessCode;
    $("#login").hidden = hasAccessCode;
    $("#config-warning").hidden = hasAccessCode;
    document.body.classList.remove("ready");
    lockForm.onsubmit = async (e) => {
      e.preventDefault();
      if (await matchesAccessCode($("#access-code").value, config.accessCodeHash)) {
        lockForm.hidden = true; $("#login").hidden = false; $("#access-code").value = "";
      } else $("#access-msg").textContent = "Codice non valido o configurazione assente.";
    };
    let current = null;
    let draft = null; // { node, files: [{ spec, sha, exists, original, currentText }], dirty }
    const client = createClient({ getToken: () => token });

    function setPreview(page, reload) {
      const frame = $("#preview iframe");
      const link = $("#preview a");
      if (!frame || !page) return;
      const url = SITE + page + (reload ? "?t=" + Date.now() : "");
      if (reload || frame.dataset.page !== page) {
        frame.src = url;
        frame.dataset.page = page;
      }
      if (link) link.href = SITE + page;
    }

    function renderNav() {
      const list = h("ul", { class: "tree" });
      for (const node of root.STRUTTURA || []) {
        const btn = h(
          "button",
          {
            type: "button",
            class: "node" + (current && current.id === node.id ? " on" : ""),
            onclick: () => openSection(node),
          },
          node.title
        );
        list.append(h("li", {}, btn));
      }
      $("#nav").replaceChildren(list);
    }

    function updateSaveState() {
      const btn = $("#save");
      if (!btn || !draft) return;
      draft.dirty = draft.files.some((f) => f.currentText !== f.original);
      try { localStorage.setItem(DRAFT_KEY, JSON.stringify(Object.fromEntries(draft.files.map((f) => [f.spec.path, f.currentText])))); } catch (_) { /* storage unavailable */ }
      btn.disabled = !draft.dirty;
    }

    async function openSection(node) {
      if (draft && draft.dirty && !confirm("Ci sono modifiche non salvate: vuoi scartarle?")) return;
      current = node;
      location.hash = "#" + node.id;
      renderNav();
      setPreview(node.page, false);

      const main = $("#main");
      main.replaceChildren(
        h("header", { class: "el-head" },
          h("p", { class: "crumbs" }, "Bohème Magazine · ", node.id),
          h("h1", {}, node.title),
          h("a", { class: "open-page", href: SITE + node.page, target: "_blank", rel: "noopener" }, "Apri pagina ↗"),
          node.note ? h("p", { class: "note" }, node.note) : null
        ),
        h("p", { class: "muted" }, "Caricamento da GitHub…")
      );

      let loaded;
      try {
        loaded = await Promise.all(
          node.files.map(async (spec) => {
            const res = await client.readContentFile(spec.path, BRANCH);
            return {
              spec,
              exists: res.exists,
              sha: res.sha,
              original: res.content,
              currentText: res.content,
            };
          })
        );
      } catch (e) {
        main.append(h("p", { class: "error" }, "Errore nel caricamento: " + why(e)));
        return;
      }

      if (current !== node) return;
      const saved = (() => { try { return JSON.parse(localStorage.getItem(DRAFT_KEY) || "{}"); } catch (_) { return {}; } })();
      for (const f of loaded) if (typeof saved[f.spec.path] === "string") f.currentText = saved[f.spec.path];
      draft = { node, files: loaded, dirty: false };

      const panels = loaded.map((fileState) => renderFilePanel(fileState));
      const saveBtn = h("button", { id: "save", type: "button", class: "primary", disabled: true, onclick: save }, "Salva su GitHub");
      const exportBtn = h("button", { type: "button", onclick: exportDraft }, "Esporta bozza JSON");
      const saveState = h("span", { id: "save-state", class: "muted", "aria-live": "polite" });
      const savebar = h("div", { class: "savebar" }, saveState, saveBtn);

      main.replaceChildren(
        h("header", { class: "el-head" },
          h("p", { class: "crumbs" }, "Bohème Magazine · ", node.id),
          h("h1", {}, node.title),
          h("a", { class: "open-page", href: SITE + node.page, target: "_blank", rel: "noopener" }, "Apri pagina ↗"),
          node.note ? h("p", { class: "note" }, node.note) : null
        ),
        ...panels,
        savebar, exportBtn
      );
    }

    function renderFilePanel(fileState) {
      const { spec } = fileState;
      const panel = h("section", { class: "panel" }, h("h2", {}, spec.label));

      if (!fileState.exists) {
        panel.append(
          h("p", { class: "notice" }, `Il file ${spec.path} non è ancora presente su ${BRANCH} (es. in attesa di merge). Puoi crearlo salvando qui sotto.`)
        );
      }

      const rawTextarea = h("textarea", {
        rows: spec.kind === "markdown" ? 14 : 10,
        value: fileState.currentText,
      });
      rawTextarea.value = fileState.currentText;

      const fieldInputs = {};
      if (spec.kind === "html" && Array.isArray(spec.fields)) {
        const parsed = parseHtmlFields(fileState.currentText);
        for (const key of spec.fields) {
          const input = h("input", { type: "text", value: parsed[key] || "" });
          fieldInputs[key] = input;
          input.addEventListener("input", () => {
            const values = {};
            for (const k of spec.fields) values[k] = fieldInputs[k].value;
            fileState.currentText = applyHtmlFields(fileState.currentText, values);
            rawTextarea.value = fileState.currentText;
            updateSaveState();
          });
          panel.append(
            h("label", { class: "field" },
              h("span", {}, FIELD_LABELS[key] || key),
              input
            )
          );
        }
      }

      rawTextarea.addEventListener("input", () => {
        fileState.currentText = rawTextarea.value;
        if (spec.kind === "html" && Array.isArray(spec.fields)) {
          const parsed = parseHtmlFields(fileState.currentText);
          for (const k of spec.fields) {
            if (fieldInputs[k]) fieldInputs[k].value = parsed[k] || "";
          }
        }
        updateSaveState();
      });

      if (spec.kind === "markdown") {
        panel.append(
          h("label", { class: "field" },
            h("span", {}, "Contenuto Markdown"),
            rawTextarea
          )
        );
      } else {
        panel.append(
          h("details", { class: "raw-box" },
            h("summary", {}, "Codice HTML completo"),
            h("label", { class: "field" },
              h("span", {}, spec.path),
              rawTextarea
            )
          )
        );
      }

      return panel;
    }

    function exportDraft() {
      if (!draft) return;
      const blob = new Blob([JSON.stringify(Object.fromEntries(draft.files.map((f) => [f.spec.path, f.currentText])), null, 2)], { type: "application/json" });
      const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "boheme-bozza.json"; a.click(); URL.revokeObjectURL(a.href);
    }

    async function save() {
      if (!draft) return;
      const btn = $("#save");
      const st = $("#save-state");
      const dirtyFiles = draft.files.filter((f) => f.currentText !== f.original);
      if (!dirtyFiles.length) return;

      btn.disabled = true;
      st.className = "muted";
      st.textContent = "Salvataggio su GitHub…";

      try {
        let lastCommit = null;
        for (const fileState of dirtyFiles) {
          const msg = `Update ${fileState.spec.path} from admin`;
          const res = await client.saveContentFile(fileState.spec.path, fileState.currentText, msg, fileState.sha, BRANCH);
          fileState.sha = res.sha;
          fileState.exists = true;
          fileState.original = fileState.currentText;
          lastCommit = res.commitSha;
        }
        updateSaveState();
        st.className = "ok";
        st.textContent = lastCommit ? `Salvato (${lastCommit.slice(0, 7)})` : "Salvato";
        setPreview(draft.node.page, true);
      } catch (e) {
        btn.disabled = false;
        st.className = "error";
        st.textContent = "Errore nel salvataggio: " + why(e);
      }
    }

    function showLogin(msg) {
      document.body.classList.remove("ready");
      const input = $("#token");
      $("#login-msg").textContent = msg || "";
      $("#login").onsubmit = async (e) => {
        e.preventDefault();
        token = input.value.trim();
        if (!token) return;
        try {
          await client.verifyRepo();
          localStorage.setItem(KEY, token);
          input.value = "";
          start();
        } catch (err) {
          token = null;
          $("#login-msg").textContent = "Token non valido per " + REPO + " (" + (err.status || 0) + ").";
        }
      };
    }

    async function start() {
      try {
        token = localStorage.getItem(KEY);
      } catch (_) {
        token = null;
      }
      if (!token) return showLogin();
      try {
        await client.verifyRepo();
      } catch (e) {
        return showLogin(e.status === 401 ? "Il token non funziona più: creane uno nuovo." : "Non riesco a collegarmi a GitHub: " + why(e));
      }
      document.body.classList.add("ready");
      const list = root.STRUTTURA || [];
      const initial = list.find((n) => n.id === location.hash.slice(1)) || list[0];
      if (initial) openSection(initial);
    }

    $("#logout").addEventListener("click", () => {
      try { localStorage.removeItem(KEY); } catch (_) { /* ignore */ }
      location.reload();
    });
    $("#refresh-layout").addEventListener("click", async () => {
      try { const res = await fetch("struttura.js?t=" + Date.now(), { cache: "no-store" }); if (!res.ok) throw new Error("reload"); const src = await res.text(); const parsed = src.match(/const STRUTTURA = ([\s\S]*?);\s*root\.STRUTTURA/); if (!parsed) throw new Error("parse"); root.STRUTTURA = Function("return (" + parsed[1] + ")")(); renderNav(); if (current) { const next = root.STRUTTURA.find((n) => n.id === current.id); if (next) openSection(next); } } catch (_) { window.location.reload(); }
    });
    $("#toggle-preview").addEventListener("click", () => document.body.classList.toggle("no-preview"));
    window.addEventListener("beforeunload", (e) => {
      if (draft && draft.dirty) {
        e.preventDefault();
        e.returnValue = "";
      }
    });
    window.addEventListener("hashchange", () => {
      const n = (root.STRUTTURA || []).find((x) => x.id === location.hash.slice(1));
      if (n && n !== current) openSection(n);
    });

    start();
  }

  if (typeof document !== "undefined") {
    bootBrowser();
  }

  if (typeof module !== "undefined" && module.exports) {
    module.exports = {
      REPO,
      BRANCH,
      API,
      KEY,
      encodeRepoPath,
      fromBase64Utf8,
      toBase64Utf8,
      why,
      createClient,
      parseHtmlFields,
      applyHtmlFields,
      sha256Hex,
      matchesAccessCode,
    };
  }
})(typeof window !== "undefined" ? window : globalThis);
