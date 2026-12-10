#!/usr/bin/env node
/* Click-through smoke tests for index.html.

   No dependencies: Node 22+ (for the built-in WebSocket) and an installed Chrome.
   It starts a private headless Chrome, opens index.html from the file system, and
   drives it over the DevTools protocol.

     node tools/smoke.mjs            run everything
     node tools/smoke.mjs category   run tests whose name contains "category"
     CHROME=/path/to/chrome node tools/smoke.mjs
     SHOTS=/some/dir node tools/smoke.mjs      also save a screenshot per screen */

import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const PAGE = pathToFileURL(resolve(HERE, "..", "index.html")).href;
const CHROME = process.env.CHROME || [
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
  "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser"
].find(existsSync);
const SHOTS = process.env.SHOTS || "";
const FILTER = (process.argv[2] || "").toLowerCase();

if (!CHROME) { console.error("No Chrome found. Set CHROME=/path/to/chrome."); process.exit(2); }

/* ---------- a very small DevTools client ---------- */
async function launch() {
  const profile = mkdtempSync(join(tmpdir(), "antz-smoke-"));
  const proc = spawn(CHROME, ["--headless=new", "--remote-debugging-port=0", "--no-first-run",
    "--no-default-browser-check", "--disable-gpu", "--user-data-dir=" + profile, "about:blank"],
    { stdio: ["ignore", "ignore", "pipe"] });
  const port = await new Promise((ok, fail) => {
    let buf = "";
    const timer = setTimeout(() => fail(new Error("Chrome did not start")), 20000);
    proc.stderr.on("data", (d) => {
      buf += d;
      const m = buf.match(/DevTools listening on ws:\/\/[^:]+:(\d+)\//);
      if (m) { clearTimeout(timer); ok(m[1]); }
    });
    proc.on("exit", () => fail(new Error("Chrome exited early")));
  });
  const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const ws = new WebSocket(targets.find((t) => t.type === "page").webSocketDebuggerUrl);
  await new Promise((ok, fail) => { ws.onopen = ok; ws.onerror = fail; });

  let seq = 0;
  const waiting = new Map(), listeners = [];
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && waiting.has(msg.id)) {
      const { ok, fail } = waiting.get(msg.id);
      waiting.delete(msg.id);
      msg.error ? fail(new Error(msg.error.message)) : ok(msg.result);
    } else listeners.forEach((fn) => fn(msg));
  };
  const send = (method, params = {}) => new Promise((ok, fail) => {
    const id = ++seq;
    waiting.set(id, { ok, fail });
    ws.send(JSON.stringify({ id, method, params }));
  });
  const once = (method) => new Promise((ok) => {
    const fn = (msg) => {
      if (msg.method === method) { listeners.splice(listeners.indexOf(fn), 1); ok(msg.params); }
    };
    listeners.push(fn);
  });
  const close = () => {
    try { ws.close(); } catch (e) { /* already gone */ }
    proc.kill();
    try { rmSync(profile, { recursive: true, force: true }); } catch (e) { /* best effort */ }
  };
  return { send, once, close };
}

const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));

function makePage(cdp) {
  const page = {
    async eval(js) {
      const r = await cdp.send("Runtime.evaluate",
        { expression: `(function(){ ${js} })()`, returnByValue: true, awaitPromise: true });
      if (r.exceptionDetails) {
        throw new Error("page threw: " + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
      }
      return r.result.value;
    },
    async load() {
      const loaded = cdp.once("Page.loadEventFired");
      await cdp.send("Page.navigate", { url: PAGE });
      await loaded;
    },
    /* a clean session: nothing saved, the page as a first-time visitor sees it */
    async fresh() {
      await page.load();
      await page.eval("localStorage.clear();");
      await page.load();
    },
    reload: () => page.load(),
    async click(sel, nth = 0) {
      const ok = await page.eval(`var l = document.querySelectorAll(${JSON.stringify(sel)});
        var el = l[${nth}]; if (!el) return false; el.click(); return true;`);
      if (!ok) throw new Error("nothing to click at " + sel + (nth ? ` [${nth}]` : ""));
      await sleep(30);
    },
    /* click the first element matching sel whose text is exactly this */
    async clickText(sel, text) {
      const ok = await page.eval(`var l = document.querySelectorAll(${JSON.stringify(sel)});
        for (var i = 0; i < l.length; i++) {
          if (l[i].textContent.trim() === ${JSON.stringify(text)}) { l[i].click(); return true; }
        } return false;`);
      if (!ok) throw new Error(`no ${sel} with text "${text}"`);
      await sleep(30);
    },
    async type(sel, text) {
      const ok = await page.eval(`var el = document.querySelector(${JSON.stringify(sel)});
        if (!el) return false; el.value = ${JSON.stringify(text)};
        el.dispatchEvent(new Event("input", { bubbles: true })); return true;`);
      if (!ok) throw new Error("nothing to type into at " + sel);
      await sleep(30);
    },
    text: (sel) => page.eval(`var el = document.querySelector(${JSON.stringify(sel)});
      return el ? el.textContent.replace(/\\s+/g, " ").trim() : null;`),
    texts: (sel) => page.eval(`return Array.prototype.map.call(
      document.querySelectorAll(${JSON.stringify(sel)}),
      function (e) { return e.textContent.replace(/\\s+/g, " ").trim(); });`),
    count: (sel) => page.eval(`return document.querySelectorAll(${JSON.stringify(sel)}).length;`),
    /* present, not [hidden], and not inside a closed screen or sheet */
    visible: (sel) => page.eval(`var el = document.querySelector(${JSON.stringify(sel)});
      if (!el) return false;
      for (var n = el; n && n.nodeType === 1; n = n.parentElement) {
        if (n.hidden) return false;
        var c = n.classList;
        if ((c.contains("mscreen") || c.contains("sheet") || c.contains("createscreen") ||
             c.contains("hs") || c.contains("flt") || c.contains("popmenu") || c.contains("dial")) &&
            !c.contains("is-open")) return false;
      }
      return getComputedStyle(el).display !== "none";`),
    async shot(name) {
      if (!SHOTS) return;
      mkdirSync(SHOTS, { recursive: true });
      await sleep(380);                       /* let the slide-in finish */
      const box = await page.eval(`var r = document.getElementById("screen").getBoundingClientRect();
        return { x: r.left + scrollX, y: r.top + scrollY, width: r.width, height: r.height };`);
      const r = await cdp.send("Page.captureScreenshot",
        { format: "png", clip: { ...box, scale: 2 }, captureBeyondViewport: true });
      writeFileSync(join(SHOTS, name + ".png"), Buffer.from(r.data, "base64"));
    }
  };
  return page;
}

/* ---------- assertions ---------- */
function eq(actual, expected, what) {
  const a = JSON.stringify(actual), b = JSON.stringify(expected);
  if (a !== b) throw new Error(`${what || "value"}: expected ${b}, got ${a}`);
}
function ok(cond, what) { if (!cond) throw new Error(what || "expected a truthy value"); }

const tests = [];
const test = (name, fn) => tests.push({ name, fn });

/* ================= the tests ================= */

/* ---------- what was there before ---------- */
test("existing add flow still applies a tag", async (p) => {
  const before = await p.eval("return __antz.state().applied.length;");
  await p.click("[data-more]");
  ok(await p.visible("#addSheet"), "add sheet open");
  await p.click("#pool [data-pick]");
  await p.click("#commit");
  eq(await p.eval("return __antz.state().applied.length;"), before + 1, "applied count");
  ok(Number(await p.text("#tapsNow")) > 0, "taps were counted");
});

test("existing details, history and filter still open", async (p) => {
  await p.click("#pubList [data-open-tag]");
  ok(await p.visible("#detailSheet"), "details open");
  await p.click("#detailSheet [data-close]");
  await p.click("#histBtn");
  ok(await p.visible("#historyScreen"), "history open");
  ok((await p.count("#hsFeed .hs__ev")) > 0, "history has events");
  await p.click("#hsBack");
  await p.click("#filtBtn");
  ok(await p.visible("#filterPanel"), "filter open");
  eq(await p.texts("#fltNav .flt__opt"), ["Tag Category", "Added By"], "tag filter facets");
  await p.click("#fltList .flt__row");
  await p.click("#fltApply");
  ok(await p.eval('return document.getElementById("filtBtn").classList.contains("is-on");'), "filter marked on");
});

/* ---------- data ---------- */
test("seed has the Figma vocabularies", async (p) => {
  eq(await p.eval("return __antz.state().categories;"),
    ["General", "Health", "Medical", "Behaviour", "Nutrition", "Welfare", "Environment",
     "Enrichment", "Transfer", "Breeding", "Compliance"], "categories");
  eq(await p.eval("return __antz.ENTITY_TYPES;"), ["Animal", "Species", "Enclosure", "Section", "Site"], "types");
});

test("every seed public tag has a category that exists and at least one type", async (p) => {
  const bad = await p.eval(`var s = __antz.state(); return Object.keys(s.vocab).filter(function (k) {
    var t = s.vocab[k];
    if (!t.entityTypes || !t.entityTypes.length) return true;
    return t.scope === "org" && s.categories.indexOf(t.category) === -1; });`);
  eq(bad, [], "tags with a bad category or no type");
});

test("deleteCategory moves tags to General", async (p) => {
  const moved = await p.eval(`var n = __antz.tagsInCategory("Environment").length,
    g = __antz.tagsInCategory("General").length;
    __antz.deleteCategory("Environment");
    return [n > 0, __antz.tagsInCategory("General").length - g === n,
            __antz.state().categories.indexOf("Environment")];`);
  eq(moved, [true, true, -1]);
});

test("addCategory refuses blank and duplicates ignoring case and spaces", async (p) => {
  const r = await p.eval(`return [!!__antz.addCategory("   "), !!__antz.addCategory("  heALTH "),
    __antz.addCategory("Husbandry"), !!__antz.addCategory("husbandry"),
    __antz.state().categories.indexOf("Husbandry") > -1];`);
  eq(r, [true, true, null, true, true]);
});

test("General cannot be renamed or deleted", async (p) => {
  const r = await p.eval(`return [!!__antz.renameCategory("General", "Misc"), __antz.deleteCategory("General"),
    __antz.state().categories[0]];`);
  eq(r, [true, false, "General"]);
});

test("entitiesFor length equals taggedCount and Shera leads when she carries the tag", async (p) => {
  const r = await p.eval(`var t = __antz.tag("aggressive"), rows = __antz.entitiesFor(t);
    var u = __antz.tag("sick"), urows = __antz.entitiesFor(u);
    return [rows.length === __antz.taggedCount(t), rows[0].isShera === true,
            urows.length === __antz.taggedCount(u), urows.some(function (e) { return e.isShera; })];`);
  eq(r, [true, true, true, false]);
});

/* ---------- navigation ---------- */
test("the more menu opens the hub and Back returns to the animal page", async (p) => {
  await p.click("#moreBtn");
  ok(await p.visible("#moreMenu"), "menu open");
  await p.shot("animal-menu");
  await p.click('#moreMenu [data-go="hub"]');
  ok(await p.visible("#hubScreen"), "hub open");
  await p.shot("hub-public");
  await p.click("#hubScreen [data-back]");
  ok(!(await p.visible("#hubScreen")), "hub closed");
});

test("the animal page's back arrow goes to the hub", async (p) => {
  await p.click("#animalBack");
  ok(await p.visible("#hubScreen"), "hub open");
});

test("rail control switches screens", async (p) => {
  await p.click('#whereSeg [data-where="master"]');
  ok(await p.visible("#masterScreen"), "master open");
  await p.click('#whereSeg [data-where="hub"]');
  ok(await p.visible("#hubScreen") && !(await p.visible("#masterScreen")), "hub only");
  await p.click('#whereSeg [data-where="animal"]');
  ok(!(await p.visible("#hubScreen")), "back on the animal page");
});

test("taps inside a module screen do not move the ledger", async (p) => {
  await p.click("#moreBtn");
  await p.click('#moreMenu [data-go="hub"]');
  const before = await p.text("#tapsNow");
  await p.click('#hubScreen [data-hubtab="private"]');
  await p.click('#hubScreen [data-hubtab="public"]');
  await p.click("#hubScreen [data-hubtype]", 1);
  eq(await p.text("#tapsNow"), before, "taps unchanged");
});

/* ---------- My Tags Hub ---------- */
test("hub public tab groups Animal tags under category headings and hides empty categories", async (p) => {
  await p.click('#whereSeg [data-where="hub"]');
  const heads = await p.texts("#hubBody .hub__cat");
  ok(heads.length > 3, "several headings");
  ok(heads.indexOf("Health") > -1 && heads.indexOf("Behaviour") > -1, "expected headings");
  eq(heads.indexOf("Environment"), -1, "Environment has no animal tags, so no heading");
  eq(await p.eval(`return Array.prototype.every.call(document.querySelectorAll("#hubBody .hub__group"),
    function (g) { return g.querySelectorAll("[data-hubtag]").length > 0; });`), true, "no empty group");
});

test("hub: choosing Species swaps the vocabulary", async (p) => {
  await p.click('#whereSeg [data-where="hub"]');
  const animal = await p.texts("#hubBody [data-hubtag]");
  await p.click('#hubScreen [data-hubtype="Species"]');
  const species = await p.texts("#hubBody [data-hubtag]");
  ok(species.indexOf("Endangered") > -1, "a species tag is listed");
  eq(species.indexOf("Sick"), -1, "an animal-only tag is not");
  ok(animal.indexOf("Sick") > -1, "it was on Animal");
});

test("hub private tab lists mine then shared, with no headings", async (p) => {
  await p.click('#whereSeg [data-where="hub"]');
  await p.click('#hubScreen [data-hubtab="private"]');
  eq(await p.count("#hubBody .hub__cat"), 0, "no headings");
  eq(await p.count("#hubScreen [data-hubtype]:not([hidden])") && await p.visible("#hubTypes"), false, "no type chips");
  const chips = await p.texts("#hubBody [data-hubtag]");
  eq(chips, ["Night Watch", "Photo Needed", "Vet Follow-up", "Feeds Late", "Needs Photo ID", "Tail Injury"], "mine then shared");
  await p.shot("hub-private");
});

test("hub search with no match shows the empty state", async (p) => {
  await p.click('#whereSeg [data-where="hub"]');
  await p.type("#hubSearch", "zzzz");
  eq(await p.count("#hubBody [data-hubtag]"), 0, "no chips");
  ok(await p.visible("#hubBody .mempty"), "empty state shown");
  await p.type("#hubSearch", "sick");
  eq(await p.texts("#hubBody [data-hubtag]"), ["Sick"], "search narrows");
});

test("hub filter narrows the public tab by category", async (p) => {
  await p.click('#whereSeg [data-where="hub"]');
  await p.click("#hubFilt");
  eq(await p.texts("#fltNav .flt__opt"), ["Tag Category"], "one facet");
  await p.clickText("#fltList .flt__row", "Health");
  await p.click("#fltApply");
  eq(await p.texts("#hubBody .hub__cat"), ["Health"], "only Health remains");
});

test("hub: tapping a chip opens the entity list titled with the tag", async (p) => {
  await p.click('#whereSeg [data-where="hub"]');
  await p.clickText("#hubBody [data-hubtag]", "Aggressive");
  ok(await p.visible("#elistScreen"), "entity list open");
  eq(await p.text("#elTitle"), "Aggressive", "title");
  await p.click("#elistScreen [data-back]");
  ok(await p.visible("#hubScreen"), "back on the hub");
});

test("hub: a keeper has no + on Public, and can create a private tag from Private", async (p) => {
  await p.click('#whereSeg [data-where="hub"]');
  ok(!(await p.visible("#hubFab")), "no + for a keeper on Public");
  await p.click('#hubScreen [data-hubtab="private"]');
  ok(await p.visible("#hubFab"), "+ on Private");
  await p.click("#hubFab");
  ok(await p.visible("#nameSheet"), "name sheet open");
  await p.type("#nsInput", "Check <b>Claws</b>");
  await p.click("#nsOk");
  ok((await p.texts("#hubBody [data-hubtag]")).indexOf("Check <b>Claws</b>") > -1, "listed, as literal text");
  eq(await p.count("#hubBody [data-hubtag] b"), 0, "markup was not interpreted");
});

/* ---------- Tag Entity List ---------- */
async function openList(p, label) {
  await p.click('#whereSeg [data-where="hub"]');
  await p.clickText("#hubBody [data-hubtag]", label);
}

test("entity list: header count equals the number of cards on All", async (p) => {
  await openList(p, "Aggressive");
  const n = Number(await p.text("#elCount"));
  ok(n > 0, "has a count");
  eq(await p.count("#elBody .el__card"), n, "cards");
  await p.shot("entity-list");
});

test("entity list: type tabs exist only for types with rows", async (p) => {
  await openList(p, "Aggressive");
  eq(await p.texts("#elTabs [data-eltype]"), ["All", "Animals"], "animal-only tag");
  await p.click("#elistScreen [data-back]");
  await p.clickText("#hubBody [data-hubtag]", "Quarantine");
  eq(await p.texts("#elTabs [data-eltype]"), ["All", "Animals", "Enclosures"], "two-type tag");
  await p.click('#elTabs [data-eltype="Enclosure"]');
  ok((await p.count("#elBody .el__card")) > 0, "enclosure rows");
  eq(await p.count("#elBody .el__card--animal"), 0, "no animal cards on Enclosures");
});

test("entity list: Shera's row opens the animal page and Back returns to the list", async (p) => {
  await openList(p, "Aggressive");
  eq(await p.text("#elBody .el__card .hs__v"), "Shera", "Shera first");
  await p.click("#elBody .el__card");
  ok(!(await p.visible("#elistScreen")), "animal page showing");
  await p.click("#animalBack");
  ok(await p.visible("#elistScreen"), "back on the list");
});

test("entity list: another row shows the toast", async (p) => {
  await openList(p, "Aggressive");
  await p.click("#elBody .el__card", 1);
  ok(await p.eval('return document.getElementById("toast").classList.contains("is-open");'), "toast open");
  ok(/Shera/.test(await p.text("#toastText")), "says only Shera is built");
  ok(await p.visible("#elistScreen"), "still on the list");
});

test("entity list: search and the Site filter narrow the rows", async (p) => {
  await openList(p, "Aggressive");
  const all = await p.count("#elBody .el__card");
  await p.type("#elSearch", "shera");
  eq(await p.count("#elBody .el__card"), 1, "search");
  await p.type("#elSearch", "zzzz");
  ok(await p.visible("#elBody .mempty"), "empty state");
  await p.type("#elSearch", "");
  await p.click("#elFilt");
  eq(await p.texts("#fltNav .flt__opt"), ["Site", "Enclosure"], "facets");
  await p.click("#fltList .flt__row");
  await p.click("#fltApply");
  const some = await p.count("#elBody .el__card");
  ok(some > 0 && some < all, "filter narrowed " + all + " to " + some);
});

test("entity list: Info shows Category, Tag Type and Added by, and a deadline only when Shera has one", async (p) => {
  await openList(p, "Quarantine");               /* on Shera, with a period */
  await p.click('#elistScreen [data-elview="info"]');
  const keys = await p.texts("#elInfo .td__k");
  ok(keys.indexOf("Category") > -1 && keys.indexOf("Tag Type:") > -1 && keys.indexOf("Added by:") > -1, "rows: " + keys);
  ok(keys.indexOf("Tag Deadline:") > -1, "deadline shown for a scheduled tag on Shera");
  await p.shot("entity-info");
  await p.click("#elistScreen [data-back]");
  await p.clickText("#hubBody [data-hubtag]", "Sick");   /* not on Shera */
  await p.click('#elistScreen [data-elview="info"]');
  eq((await p.texts("#elInfo .td__k")).indexOf("Tag Deadline:"), -1, "no deadline row");
});

/* ---------- Roles Notified ---------- */
test("roles: Info shows the link only for a public tag with roles", async (p) => {
  await openList(p, "Sick");
  await p.click('#elistScreen [data-elview="info"]');
  ok(await p.visible("#elInfo [data-roles]"), "link for Sick");
  await p.click("#elistScreen [data-back]");
  await p.clickText("#hubBody [data-hubtag]", "Elderly");
  await p.click('#elistScreen [data-elview="info"]');
  eq(await p.count("#elInfo [data-roles]"), 0, "no link for Elderly");
});

test("roles: the sheet lists the tag's roles with the right count and filters on search", async (p) => {
  await openList(p, "Sick");
  await p.click('#elistScreen [data-elview="info"]');
  await p.click("#elInfo [data-roles]");
  ok(await p.visible("#rolesSheet"), "sheet open");
  eq(await p.text("#rsCount"), "2 Roles Notified", "count");
  eq(await p.texts("#rsList .rs__name"), ["Site Manager", "Veterinarians"], "roles");
  await p.shot("roles-notified");
  await p.type("#rsSearch", "vet");
  eq(await p.texts("#rsList .rs__name"), ["Veterinarians"], "search");
});

test("roles: Tag Details on the animal page opens the same sheet", async (p) => {
  await p.clickText("#pubList [data-open-tag]", "Aggressive");
  ok(await p.visible("#detailSheet [data-roles]"), "link in details");
  await p.click("#detailSheet [data-roles]");
  ok(await p.visible("#rolesSheet"), "sheet open");
  eq(await p.text("#rsCount"), "3 Roles Notified", "count");
});

test("Tag Details: Tagged Entities opens the entity list", async (p) => {
  await p.clickText("#pubList [data-open-tag]", "Aggressive");
  await p.click("#tdEntities");
  ok(await p.visible("#elistScreen"), "entity list open");
  eq(await p.text("#elTitle"), "Aggressive");
  await p.click("#elistScreen [data-back]");
  ok(!(await p.visible("#elistScreen")) && !(await p.visible("#hubScreen")), "back on the animal page");
});

/* ---------- Tags Master ---------- */
test("master: category tabs show live counts and All equals the public vocabulary size", async (p) => {
  await p.click('#whereSeg [data-where="master"]');
  const n = await p.eval(`var s = __antz.state(); return Object.keys(s.vocab).filter(function (k) {
    return s.vocab[k].scope === "org"; }).length;`);
  eq(await p.text('#msCatTabs [data-mcat="All"]'), "All (" + n + ")", "All tab");
  eq(await p.count("#msTagList [data-hubtag]"), n, "chips");
  await p.shot("master-tags");
});

test("master: picking a category tab narrows the chips", async (p) => {
  await p.click('#whereSeg [data-where="master"]');
  await p.click('#msCatTabs [data-mcat="Environment"]');
  const n = await p.eval('return __antz.tagsInCategory("Environment").length;');
  eq(await p.count("#msTagList [data-hubtag]"), n, "chips in Environment");
  eq(await p.text('#msCatTabs [data-mcat="Environment"]'), "Environment (" + n + ")", "tab count");
});

test("master: filter by entity type", async (p) => {
  await p.click('#whereSeg [data-where="master"]');
  await p.click("#msFilt");
  eq(await p.texts("#fltNav .flt__opt"), ["Entity Type", "Roles Notified"], "facets");
  await p.clickText("#fltList .flt__row", "Site");
  await p.click("#fltApply");
  eq(await p.texts("#msTagList [data-hubtag]"), ["Audit Due", "Flood Risk"], "site tags");
});

test("master: Categories lists all eleven and search narrows them", async (p) => {
  await p.click('#whereSeg [data-where="master"]');
  await p.click('#masterScreen [data-mview="cats"]');
  eq(await p.count("#msCatList [data-cat]"), 11, "rows");
  await p.shot("master-categories");
  await p.type("#msCatSearch", "en");
  eq(await p.texts("#msCatList [data-cat]"), ["General", "Environment", "Enrichment"], "search");
  await p.type("#msCatSearch", "zzzz");
  ok(await p.visible("#msCatList .mempty"), "empty state");
});

test("master: keeper sees no +; admin sees it and it expands to two actions", async (p) => {
  await p.click('#whereSeg [data-where="master"]');
  ok(!(await p.visible("#msFab")), "no + for a keeper");
  await p.click('#roleSeg [data-role="admin"]');
  ok(await p.visible("#msFab"), "+ for an admin");
  ok(!(await p.visible("#msDial [data-dial]")), "dial closed");
  await p.click("#msFab");
  eq(await p.count("#msDial.is-open [data-dial]"), 2, "two actions");
  await p.shot("master-dial");
});

/* ---------- categories ---------- */
async function asAdminOnCats(p) {
  await p.click('#roleSeg [data-role="admin"]');
  await p.click('#whereSeg [data-where="master"]');
  await p.click('#masterScreen [data-mview="cats"]');
}

test("category: create adds a row and refuses a duplicate inline", async (p) => {
  await asAdminOnCats(p);
  await p.click("#msFab");
  await p.click('#msDial [data-dial="cat"]');
  ok(await p.visible("#nameSheet"), "sheet open");
  eq(await p.text("#nsTitle"), "Create New Category");
  await p.shot("category-create");
  await p.type("#nsInput", " behaviour ");
  await p.click("#nsOk");
  ok(await p.visible("#nameSheet"), "still open");
  ok(/already exists/.test(await p.text("#nsErr")), "duplicate refused: " + await p.text("#nsErr"));
  await p.type("#nsInput", "Husbandry");
  await p.click("#nsOk");
  ok(!(await p.visible("#nameSheet")), "closed");
  eq((await p.texts("#msCatList [data-cat]")).pop(), "Husbandry", "new row last");
});

test("category: details shows real Linked Tags and summed Linked Entities", async (p) => {
  await asAdminOnCats(p);
  await p.click('#msCatList [data-cat="Health"]');
  ok(await p.visible("#catSheet"), "details open");
  const want = await p.eval(`var l = __antz.tagsInCategory("Health");
    return [String(l.length), String(l.reduce(function (n, t) { return n + __antz.taggedCount(t); }, 0))];`);
  eq(await p.texts("#catSheet .cd__num"), want, "numbers");
  ok(/Created by/.test(await p.text("#catSheet .cd__by")), "created-by line");
  await p.shot("category-details");
});

test("category: General has no Edit or Delete, and neither does any category for a keeper", async (p) => {
  await asAdminOnCats(p);
  await p.click('#msCatList [data-cat="General"]');
  ok(!(await p.visible("#cdEdit")) && !(await p.visible("#cdDel")), "General is fixed");
  eq(await p.count("#catSheet .cd__by"), 0, "no created-by on General");
  await p.click("#catSheet [data-close]");
  await p.click('#roleSeg [data-role="keeper"]');
  await p.click('#msCatList [data-cat="Health"]');
  ok(!(await p.visible("#cdEdit")) && !(await p.visible("#cdDel")), "read-only for a keeper");
});

test("category: rename carries its tags", async (p) => {
  await asAdminOnCats(p);
  const n = await p.eval('return __antz.tagsInCategory("Nutrition").length;');
  await p.click('#msCatList [data-cat="Nutrition"]');
  await p.click("#cdEdit");
  eq(await p.text("#nsTitle"), "Edit Category");
  eq(await p.eval('return document.getElementById("nsInput").value;'), "Nutrition", "prefilled");
  await p.type("#nsInput", "Diet");
  await p.click("#nsOk");
  eq(await p.eval('return [__antz.tagsInCategory("Diet").length, __antz.tagsInCategory("Nutrition").length];'), [n, 0]);
  ok((await p.texts("#msCatList [data-cat]")).indexOf("Diet") > -1, "row renamed");
});

test("category: delete confirms with Figma's copy, moves tags to General and resets the selected tab", async (p) => {
  await asAdminOnCats(p);
  await p.click('#masterScreen [data-mview="tags"]');
  await p.click('#msCatTabs [data-mcat="Environment"]');
  await p.click('#masterScreen [data-mview="cats"]');
  const n = await p.eval('return __antz.tagsInCategory("Environment").length;');
  const g = await p.eval('return __antz.tagsInCategory("General").length;');
  await p.click('#msCatList [data-cat="Environment"]');
  await p.click("#cdDel");
  eq(await p.text("#dlgTitle"), "Delete Category?");
  eq(await p.text("#dlgDesc"), "This category contains active tags. If you delete this category, the tags contained in it will be moved to General.");
  eq(await p.text("#dlgRemove"), "Delete");
  await p.shot("category-delete");
  await p.click("#dlgRemove");
  eq(await p.count('#msCatList [data-cat="Environment"]'), 0, "row gone");
  eq(await p.eval('return __antz.tagsInCategory("General").length;'), g + n, "tags moved");
  await p.click('#masterScreen [data-mview="tags"]');
  ok(await p.eval(`return document.querySelector('#msCatTabs [data-mcat="All"]').classList.contains("is-active");`), "tab fell back to All");
});

test("category: Cancel on the delete dialog changes nothing, and Remove Tag keeps its own copy", async (p) => {
  await asAdminOnCats(p);
  await p.click('#msCatList [data-cat="Welfare"]');
  await p.click("#cdDel");
  await p.click("#dlgCancel");
  ok((await p.eval("return __antz.state().categories;")).indexOf("Welfare") > -1, "still there");
  await p.click("#catSheet [data-close]");
  await p.click('#whereSeg [data-where="animal"]');
  await p.click("#pubList [data-open-tag]");
  await p.click("#tdDel");
  eq(await p.text("#dlgTitle"), "Remove Tag?");
  eq(await p.text("#dlgRemove"), "Remove");
});

test("category: a name with markup is shown as text", async (p) => {
  await asAdminOnCats(p);
  await p.click("#msFab");
  await p.click('#msDial [data-dial="cat"]');
  await p.type("#nsInput", '<img src=x onerror="window.__pwned=1"> & "Co"');
  await p.click("#nsOk");
  eq((await p.texts("#msCatList [data-cat]")).pop(), '<img src=x onerror="window.__pwned=1"> & "Co"', "literal");
  eq(await p.count("#msCatList img"), 0, "no element was created");
  await p.click("#msCatList [data-cat]", 11);
  eq(await p.text("#catSheet .cd__name"), '<img src=x onerror="window.__pwned=1"> & "Co"', "literal in details");
  eq(await p.eval("return window.__pwned || 0;"), 0, "nothing ran");
});

/* ---------- Create New Tag ---------- */
async function openCreateFromMaster(p) {
  await p.click('#roleSeg [data-role="admin"]');
  await p.click('#whereSeg [data-where="master"]');
  await p.click("#msFab");
  await p.click('#msDial [data-dial="tag"]');
}

test("create tag: Select Entity ticks, Select All and the N Selected count", async (p) => {
  await openCreateFromMaster(p);
  ok(await p.visible("#createScreen"), "create screen open");
  eq(await p.text("#csEntityBtn"), "Choose Entity Type", "placeholder");
  await p.click("#csEntityBtn");
  ok(await p.visible("#entitySheet"), "sheet open");
  eq(await p.text("#esCount"), "0 Selected");
  await p.click('#esList [data-etype="Enclosure"]');
  eq(await p.text("#esCount"), "1 Selected");
  await p.shot("select-entity");
  await p.click("#esAll");
  eq(await p.text("#esCount"), "5 Selected");
  await p.click("#esAll");
  eq(await p.text("#esCount"), "0 Selected", "Select All toggles off when everything is ticked");
});

test("create tag: the field shows picked types joined by commas", async (p) => {
  await openCreateFromMaster(p);
  await p.click("#csEntityBtn");
  await p.click('#esList [data-etype="Section"]');
  await p.click('#esList [data-etype="Animal"]');
  await p.click("#esDone");
  ok(!(await p.visible("#entitySheet")), "sheet closed");
  eq(await p.text("#csEntityBtn"), "Animal, Section", "in the canonical order");
  await p.shot("create-tag");
});

test("create tag: + on Tag Category creates and selects a category", async (p) => {
  await openCreateFromMaster(p);
  await p.click("#csNewCat");
  ok(await p.visible("#nameSheet"), "name sheet over the create screen");
  await p.type("#nsInput", "Husbandry");
  await p.click("#nsOk");
  eq(await p.eval('return document.getElementById("csCat").value;'), "Husbandry", "selected");
});

test("create tag: missing fields are refused inline", async (p) => {
  await openCreateFromMaster(p);
  await p.click("#csCreate");
  eq(await p.text("#csErr"), "Give the tag a name.");
  await p.type("#csName", "Roof Leak");
  await p.click("#csCreate");
  eq(await p.text("#csErr"), "Choose a tag category.");
  await p.eval('document.getElementById("csCat").value = "Environment";');
  await p.click("#csCreate");
  eq(await p.text("#csErr"), "Choose an entity type.");
});

test("create tag: an Enclosure-only tag is absent from the animal add sheet, present in the hub, and in its master tab", async (p) => {
  await openCreateFromMaster(p);
  await p.type("#csName", "Roof Leak");
  await p.eval('document.getElementById("csCat").value = "Environment";');
  await p.click("#csEntityBtn");
  await p.click('#esList [data-etype="Enclosure"]');
  await p.click("#esDone");
  await p.click('#csRoles [data-rolechip="Site Manager"]');
  await p.click("#csCreate");
  ok(!(await p.visible("#createScreen")), "create screen closed");
  ok(await p.visible("#masterScreen"), "back on Tags Master");
  await p.click('#msCatTabs [data-mcat="Environment"]');
  ok((await p.texts("#msTagList [data-hubtag]")).indexOf("Roof Leak") > -1, "in its category tab");
  await p.clickText("#msTagList [data-hubtag]", "Roof Leak");
  eq(await p.text("#elCount"), "0", "a new tag has no entities yet");
  ok(await p.visible("#elBody .mempty"), "and says so");
  await p.click('#whereSeg [data-where="hub"]');
  await p.click('#hubScreen [data-hubtype="Enclosure"]');
  ok((await p.texts("#hubBody [data-hubtag]")).indexOf("Roof Leak") > -1, "in the hub under Enclosure");
  await p.click('#hubScreen [data-hubtype="Animal"]');
  eq((await p.texts("#hubBody [data-hubtag]")).indexOf("Roof Leak"), -1, "not under Animal");
  await p.click('#whereSeg [data-where="animal"]');
  await p.click("[data-more]");
  eq((await p.texts("#pool [data-pick]")).indexOf("Roof Leak"), -1, "not offered on the animal page");
});

test("create tag from the add sheet still selects the new tag there", async (p) => {
  await p.click('#roleSeg [data-role="admin"]');
  await p.click("[data-more]");
  await p.type("#search", "Coughing");
  await p.click("#searchAdd");
  ok(await p.visible("#createScreen"), "create screen open");
  eq(await p.text("#csEntityBtn"), "Animal", "defaults to Animal on an animal's page");
  await p.eval('document.getElementById("csCat").value = "Health";');
  await p.click("#csCreate");
  ok(await p.visible("#addSheet"), "back in the add sheet");
  ok(/Coughing/.test(await p.text("#commitBlock")), "new tag is the picked one");
});

/* ---------- persistence ---------- */
test("module changes survive a reload, and Reset returns to the seed", async (p) => {
  await p.eval('__antz.addCategory("Husbandry"); __antz.deleteCategory("Environment");');
  await p.reload();
  const cats = await p.eval("return __antz.state().categories;");
  ok(cats.indexOf("Husbandry") > -1 && cats.indexOf("Environment") === -1, "saved");
  await p.click('#whereSeg [data-where="master"]');
  await p.click("#resetBtn");
  eq((await p.eval("return __antz.state().categories;")).length, 11, "seed restored");
  ok(!(await p.visible("#masterScreen")), "Reset returns to the animal page");
});

/* ================= runner ================= */
const cdp = await launch();
let failed = 0, ran = 0;
try {
  await cdp.send("Page.enable");
  await cdp.send("Runtime.enable");
  await cdp.send("Emulation.setDeviceMetricsOverride",
    { width: 1280, height: 1100, deviceScaleFactor: 1, mobile: false });
  const page = makePage(cdp);
  for (const t of tests) {
    if (FILTER && !t.name.toLowerCase().includes(FILTER)) continue;
    ran += 1;
    try {
      await page.fresh();
      await t.fn(page);
      console.log("  ok    " + t.name);
    } catch (e) {
      failed += 1;
      console.log("  FAIL  " + t.name + "\n          " + e.message);
    }
  }
} finally {
  cdp.close();
}
console.log(`\n${ran - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
