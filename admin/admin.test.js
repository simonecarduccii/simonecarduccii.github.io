"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
  REPO,
  BRANCH,
  toBase64Utf8,
  fromBase64Utf8,
  parseHtmlFields,
  applyHtmlFields,
  why,
  createClient,
} = require("./admin.js");
const { STRUTTURA } = require("./struttura.js");

test("UTF-8 base64 round-trip preserves accented Italian text", () => {
  const original = "Bohème Magazine — è già online su bohememag.it!";
  const encoded = toBase64Utf8(original);
  assert.equal(fromBase64Utf8(encoded), original);
});

test("parseHtmlFields and applyHtmlFields update title, canonical, refreshUrl and bodyText", () => {
  const html = [
    "<!doctype html>",
    "<meta charset=\"utf-8\">",
    "<title>Spostato su bohememag.it</title>",
    "<meta http-equiv=\"refresh\" content=\"0; url=/opencalls/\">",
    "<link rel=\"canonical\" href=\"https://bohememag.it/opencalls/\">",
    "<p>Ci siamo spostati: <a href=\"/opencalls/\">bohememag.it/opencalls/</a></p>",
  ].join("\n");

  const parsed = parseHtmlFields(html);
  assert.equal(parsed.title, "Spostato su bohememag.it");
  assert.equal(parsed.refreshUrl, "/opencalls/");
  assert.equal(parsed.canonical, "https://bohememag.it/opencalls/");

  const updated = applyHtmlFields(html, {
    title: "Bohème Vedetta — Spostato",
    refreshUrl: "/opencalls/nuovo/",
    canonical: "https://bohememag.it/opencalls/nuovo/",
    bodyText: "Nuovo indirizzo: /opencalls/nuovo/",
  });

  const reparsed = parseHtmlFields(updated);
  assert.equal(reparsed.title, "Bohème Vedetta — Spostato");
  assert.equal(reparsed.refreshUrl, "/opencalls/nuovo/");
  assert.equal(reparsed.canonical, "https://bohememag.it/opencalls/nuovo/");
  assert.match(updated, /<a href="\/opencalls\/nuovo\/">\/opencalls\/nuovo\/<\/a>/);
});

test("readContentFile decodes GitHub Contents API response and handles 404", async () => {
  const calls = [];
  const fakeFetch = async (url, opts) => {
    calls.push({ url, opts });
    if (url.includes("landing/index.html")) {
      return {
        ok: false,
        status: 404,
        text: async () => JSON.stringify({ message: "Not Found" }),
      };
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({
        path: "boheme-vedetta-site/index.html",
        sha: "abc123sha",
        content: toBase64Utf8("<title>Bohème</title>\n"),
      }),
    };
  };

  const client = createClient({
    getToken: () => "pat_test_123",
    fetchImpl: fakeFetch,
    sleepImpl: async () => {},
  });

  const existing = await client.readContentFile("boheme-vedetta-site/index.html");
  assert.equal(existing.exists, true);
  assert.equal(existing.sha, "abc123sha");
  assert.equal(existing.content, "<title>Bohème</title>\n");
  assert.equal(calls[0].opts.headers.Authorization, "Bearer pat_test_123");

  const missing = await client.readContentFile("landing/index.html");
  assert.equal(missing.exists, false);
  assert.equal(missing.sha, null);
  assert.equal(missing.content, "");
});

test("saveContentFile sends PUT to GitHub Contents API with base64 content and sha", async () => {
  const calls = [];
  const fakeFetch = async (url, opts) => {
    calls.push({ url, opts });
    return {
      ok: true,
      status: 200,
      json: async () => ({
        content: { sha: "newsha999" },
        commit: { sha: "commit777", html_url: "https://github.com/simonecarduccii/simonecarduccii.github.io/commit/commit777" },
      }),
    };
  };

  const client = createClient({
    getToken: () => "pat_write_456",
    fetchImpl: fakeFetch,
    sleepImpl: async () => {},
  });

  const newText = "<title>Bohème Magazine — aggiornato</title>\n";
  const res = await client.saveContentFile(
    "boheme-vedetta-site/index.html",
    newText,
    "Update boheme-vedetta-site/index.html from admin",
    "oldsha111"
  );

  assert.equal(calls.length, 1);
  assert.equal(
    calls[0].url,
    `https://api.github.com/repos/${REPO}/contents/boheme-vedetta-site/index.html`
  );
  assert.equal(calls[0].opts.method, "PUT");
  assert.equal(calls[0].opts.headers.Authorization, "Bearer pat_write_456");

  const body = JSON.parse(calls[0].opts.body);
  assert.equal(body.branch, BRANCH);
  assert.equal(body.sha, "oldsha111");
  assert.equal(body.message, "Update boheme-vedetta-site/index.html from admin");
  assert.equal(fromBase64Utf8(body.content), newText);

  assert.equal(res.sha, "newsha999");
  assert.equal(res.commitSha, "commit777");

  // Creating a new file omits sha
  await client.saveContentFile("landing/index.html", "<title>Landing</title>", "Create landing", null);
  const createBody = JSON.parse(calls[1].opts.body);
  assert.equal("sha" in createBody, false);
});

test("gh retries 500 responses and why() formats 401/403/422 errors", async () => {
  let attempts = 0;
  const fakeFetch = async () => {
    attempts++;
    if (attempts < 2) {
      return { ok: false, status: 500, text: async () => "Internal Server Error" };
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({ full_name: REPO }),
    };
  };

  const client = createClient({
    getToken: () => "pat_retry",
    fetchImpl: fakeFetch,
    sleepImpl: async () => {},
  });

  const repoInfo = await client.verifyRepo();
  assert.equal(attempts, 2);
  assert.equal(repoInfo.full_name, REPO);

  assert.match(why({ status: 401 }), /scaduto o revocato/);
  assert.match(why({ status: 403 }), /permesso di scrivere/);
  assert.match(why({ status: 422 }), /cambiato su GitHub/);
});

test("STRUTTURA defines Bohème sections pointing to real repo paths", () => {
  const ids = STRUTTURA.map((s) => s.id);
  assert.deepEqual(ids, ["landing", "vedetta", "archivio"]);
  const allPaths = STRUTTURA.flatMap((s) => s.files.map((f) => f.path));
  assert.ok(allPaths.includes("landing/index.html"));
  assert.ok(allPaths.includes("boheme-vedetta-site/index.html"));
  assert.ok(allPaths.includes("boheme-vedetta-site/admin/index.html"));
  assert.ok(allPaths.includes("archivio/home-2026-12-04/index.html"));
  assert.ok(allPaths.includes("archivio/home-2026-12-04/LEGGIMI.md"));
});

test("access code validation hashes only runtime test data", async () => {
  const { sha256Hex, matchesAccessCode } = require("./admin.js");
  const { webcrypto } = require("node:crypto");
  const runtimeCode = `test-${Date.now()}-${Math.random()}`;
  const runtimeHash = await sha256Hex(runtimeCode, webcrypto);
  assert.equal(await matchesAccessCode(runtimeCode, runtimeHash, webcrypto), true);
  assert.equal(await matchesAccessCode(runtimeCode + "x", runtimeHash, webcrypto), false);
  assert.equal(await matchesAccessCode(runtimeCode, "", webcrypto), false);
});
