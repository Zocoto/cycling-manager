import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

// Real browser scripts with a small local DOM and a mocked API. No credentials,
// server mutations, integration fixtures or network connections are used.
const asset = (mode, file) => readFileSync(new URL(`../assets/christmas-${mode}/${file}`, import.meta.url), "utf8");
const plain = value => JSON.parse(JSON.stringify(value));
let checks = 0;
function eq(actual, expected, message) { assert.deepEqual(actual, expected, message); checks++; }
function check(value, message) { assert.ok(value, message); checks++; }
const flush = () => new Promise(resolve => setImmediate(resolve));

async function browser({ preview = false, seed = {}, request, now = Date.now() } = {}) {
  const elements = new Map(), documentListeners = new Map(), windowListeners = new Map(), posts = [], tree = [];
  const storage = new Map([["cyclostratege-pilote-noel-v2", JSON.stringify(seed)]]);
  let uuidCount = 0, fetchCount = 0, current = { state: "open", day: 2, balance: 20, deliveries: 0, purchasedLights: 0, communityLights: 490, participants: 0, ...seed };
  class Element {
    constructor() {
      this.value = "1"; this.hidden = false; this.disabled = false; this.open = false;
      this.dataset = {}; this.style = {}; this.attributes = new Map(); this.listeners = new Map(); this.children = [];
      this.classList = { add() {}, remove() {}, toggle() {}, contains() { return false; } };
      this._html = ""; this.textContent = "";
    }
    get valueAsNumber() { return this.value === "" ? NaN : Number(this.value); }
    set innerHTML(value) { this._html = String(value); }
    get innerHTML() { return this._html; }
    addEventListener(name, handler) { this.listeners.set(name, handler); }
    querySelector(selector) { return element(selector); }
    querySelectorAll() { return []; }
    setAttribute(name, value) { this.attributes.set(name, String(value)); }
    getAttribute(name) { return this.attributes.get(name) ?? null; }
    hasAttribute(name) { return this.attributes.has(name); }
    removeAttribute(name) { this.attributes.delete(name); }
    append(child) { this.children.push(child); if (child.id) elements.set("#" + child.id, child); }
    getBoundingClientRect() { return { height: 1000 }; }
    showModal() { this.open = true; }
    close() { this.open = false; }
    focus() {}
  }
  function element(selector) { if (!elements.has(selector)) elements.set(selector, new Element()); return elements.get(selector); }
  const views = ["noel", "boutique", "sapin", "inventaire", "avent", "tournee", "bureau", "gazette"].map(view => {
    const node = new Element(); node.dataset.view = view; return node;
  });
  element("#tournee-frame").contentWindow = { postMessage() {} };
  const document = {
    body: new Element(), querySelector: element,
    querySelectorAll: selector => selector === "[data-view]" ? views : selector === "[data-balance]" ? [element(selector)] : [],
    createElement: () => new Element(), addEventListener: (name, handler) => documentListeners.set(name, handler),
  };
  const scope = {
    Date: class extends Date { static now() { return now; } },
    document, console, location: { hash: "#boutique", origin: "https://local-christmas.test" },
    localStorage: { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, String(value)) },
    crypto: { randomUUID: () => `00000000-0000-4000-8000-${String(++uuidCount).padStart(12, "0")}`, getRandomValues: values => values.fill(1) },
    setTimeout: () => 1, clearTimeout() {}, scrollTo() {}, confirm: () => true,
    ResizeObserver: class { observe() {} }, parent: { postMessage() {} },
    drawNoelItem() {}, drawNoelPortrait() {}, noelAdvent: { render() {} },
    addEventListener: (name, handler) => windowListeners.set(name, handler),
    fetch: async (_url, init) => {
      fetchCount++;
      if (preview) throw Error("Preview must never use the network");
      const body = init?.method === "POST" ? JSON.parse(init.body) : null;
      if (body) posts.push(body);
      const response = request ? await request({ body, current, posts, setCurrent: value => { current = value; } }) : { state: current };
      return { ok: response.ok !== false, json: async () => plain(response) };
    },
  };
  scope.window = scope; vm.createContext(scope);
  for (const [mode, file] of [[preview ? "preview" : "production", "catalogue.js"], ["preview", "rules.js"], ["preview", "album-s4.js"], [preview ? "preview" : "production", "sapin.js"], ["preview", "tree-light-shop.js"]]) {
    vm.runInContext(asset(mode, file), scope, { filename: file });
  }
  const originalTree = scope.noelTree.render;
  scope.noelTree = { ...scope.noelTree, render: options => { tree.push(plain({ total: options.total, personal: options.personal, purchased: options.purchased, participants: options.participants, contributors: options.contributors })); originalTree(options); } };
  vm.runInContext(asset(preview ? "preview" : "production", "noel.js"), scope, { filename: "noel.js" });
  await flush();
  const submit = () => element("[data-light-purchase]").listeners.get("submit")({ preventDefault() {} });
  return {
    element, posts, submit, tree, scope,
    resumeAt: time => { now = time; documentListeners.get("visibilitychange")(); },
    flight: data => windowListeners.get("message")({ source: element("#tournee-frame").contentWindow, origin: scope.location.origin, data }),
    input: value => { element("[data-light-quantity]").value = String(value); element("[data-light-quantity]").listeners.get("input")(); },
    navigate: hash => { scope.location.hash = hash; windowListeners.get("hashchange")(); },
    click: (action, id) => documentListeners.get("click")({ target: { closest: () => ({ disabled: false, dataset: { action, id }, closest: () => null }) } }),
    reload: () => documentListeners.get("click")({ target: { closest: () => ({ disabled: false, dataset: { action: "reload-state" }, closest: () => null }) } }),
    state: () => JSON.parse(storage.get("cyclostratege-pilote-noel-v2")),
    fetchCount: () => fetchCount, uuidCount: () => uuidCount,
  };
}

{
  const endsAt = "2026-12-31T23:00:00Z", end = Date.parse(endsAt);
  const seed = { day: 31, endsAt, quantities: { "grelot-repechage": 1, "lunette-sniper-cadeaux": 1 } };
  const p = await browser({ seed, now: end - 1000 });
  p.resumeAt(end);
  eq(p.scope.document.body.dataset.archived, "true", "Paris midnight switches an open tab to the archive");
  eq(p.tree.length, 1, "The closed shop redirects to the contributor standings");
  p.navigate("#inventaire");
  check(!p.element("#inventory-grid").innerHTML.includes("inventory-item"), "Flight items cannot be armed in the archive");
  await p.flight({ type: "noel:tournee-demarree", runId: "late" });
  await p.click("claim-tree", "500");
  eq(p.fetchCount(), 1, "No polling, purchase, tree action or new departure after closing");
  const game = () => browser({
    seed, now: end - 1000,
    request: ({ current, body }) => body?.kind === "start"
      ? { state: current, result: { run: { id: "server-run", day: 31, expiresAt: "2026-12-31T23:05:00Z" } } }
      : { state: current, result: { deliveries: 2, lights: 5 } },
  });
  const q = await game();
  q.navigate("#tournee");
  await q.flight({ type: "noel:tournee-demarree", runId: "last" });
  q.resumeAt(end + 1);
  eq(q.scope.document.body.dataset.finalFlight, "true", "A flight started before midnight can finish");
  await q.flight({ type: "noel:tournee-terminee", runId: "last", proof: {} });
  eq(q.scope.document.body.dataset.finalFlight, "false", "Once the result is received the controls close");
  await q.flight({ type: "noel:tournee-demarree", runId: "late" });
  eq(q.posts.map(post => post.kind), ["start", "finish"], "A stale response cannot reopen the game");
  const r = await game();
  r.navigate("#tournee");
  await r.flight({ type: "noel:tournee-demarree", runId: "delayed" });
  r.resumeAt(end + 300000);
  eq(r.scope.document.body.dataset.finalFlight, "false", "A suspended tab stops at the run deadline");
  await r.flight({ type: "noel:tournee-terminee", runId: "delayed", proof: {} });
  eq(r.posts.map(post => post.kind), ["start"], "The client does not resubmit an expired flight");
}

{
  const editor = 'href="/jeu/directeur-sportif?editer=avatar" target="_top"';
  const html = asset("production", "index.html");
  check(html.includes(editor) && !html.includes("portrait-slots"), "Village wardrobe shortcut leaves the iframe without listing cosmetics");
  const quantities = { "bois-renne": 1, "avent-bonnet-constellation": 1, "tenue-aurore": 1 };
  const seed = { day: 24, opened: [3, 9], milestones: [3500, 10000], communityLights: 19000, quantities, equipped: { chapeau: "bois-renne" } };
  const onlyPortraits = await browser({ seed });
  onlyPortraits.navigate("#inventaire");
  check(onlyPortraits.element("#inventory-grid").innerHTML.includes("Ton inventaire de Noël est vide."), "Portraits alone leave the inventory empty");
  await onlyPortraits.click("inventory-item", "bois-renne");
  eq(onlyPortraits.posts.length, 0, "A stale cosmetic card cannot change the portrait from inventory");
  const p = await browser({ seed: { ...seed, quantities: { ...quantities, "grelot-repechage": 2, "lunette-sniper-cadeaux": 1, "hotte-doublons": 1, "carnet-eclaireur": 1 } } });
  p.navigate("#inventaire");
  const inventory = p.element("#inventory-grid").innerHTML;
  eq((inventory.match(/Quantité disponible/g) ?? []).length, 4, "Only usable items have a quantity in the village");
  check(inventory.includes('data-id="grelot-repechage"') && inventory.includes('data-id="lunette-sniper-cadeaux"'), "Both flight consumables remain usable");
  check(inventory.includes("/jeu/inventaire#hotte-doublons") && inventory.includes("/jeu/inventaire#carnet-eclaireur"), "Team consumables keep their original destinations");
  await p.click("advent", "3");
  check(p.element("#dialog-body").innerHTML.includes(editor), "Collected Advent cosmetics link to the avatar editor");
  await p.click("advent", "9");
  check(p.element("#dialog-body").innerHTML.includes('data-action="open-christmas-inventory"'), "Flight items still open the village inventory");
  p.navigate("#sapin");
  eq(p.element("#tree-progress").innerHTML.split(editor).length - 1, 2, "Only collected portrait milestones show the editor shortcut");
}
{
  const p = await browser({
    seed: { balance: 200, equipped: { tenue: "tenue-lutin" } },
    request: ({ body, current }) => body
      ? { state: { ...current, balance: 130, quantities: { "bois-renne": 1 } }, result: { quantity: 1 } }
      : { state: current },
  });
  const grid = p.element("#shop-grid"), card = p.element('[data-shop-item="bois-renne"]');
  card.dataset.shopItem = "bois-renne";
  const target = { open: true, closest: () => card, matches: () => true, querySelector: p.element };
  let preview;
  p.scope.drawNoelPortrait = (_, outfit) => { preview = plain(outfit); };
  grid.listeners.get("toggle")({ target });
  eq(preview, { tenue: "tenue-lutin", chapeau: "bois-renne" }, "Trying a hat keeps the equipped outfit without an API call");
  const feedback = p.element("[data-shop-feedback]");
  feedback.insertAdjacentHTML = (_, markup) => { feedback.innerHTML = markup; };
  const submit = () => grid.listeners.get("submit")({ target, preventDefault() {} });
  await submit();
  await submit();
  eq(p.posts.map(post => post.kind), ["buy"], "Trying and buying a unique cosmetic grants it once without equipping it");
  check(feedback.innerHTML.includes('href="/jeu/directeur-sportif?editer=avatar" target="_top"'), "Cosmetic purchase feedback links straight to the editor");
}
{
  const p = await browser();
  const { maxPurchase, validQuantity } = p.scope.noelLightsShop;
  eq(maxPurchase({ balance: 0, open: true }), 0, "An empty wallet cannot buy lights");
  eq(maxPurchase({ balance: 15000, open: true }), 10000, "A single order remains bounded");
  eq(maxPurchase({ balance: 20, open: false }), 0, "Closed or loading event cannot buy lights");
  eq(maxPurchase({ balance: 20, open: true, needsRefresh: true }), 0, "Uncertain balances are blocked");
  for (const value of [0, -1, 2.5, NaN, Infinity, "3", 21, 10001]) eq(validQuantity(value, 20), false, "Only whole, affordable quantities are accepted");
  for (const value of [0, -1, 2.5, "", 21]) {
    p.input(value); await p.submit();
    eq(p.posts.length, 0, "Keyboard submits cannot bypass invalid quantity or available balance");
    eq(p.element('[type="submit"]').disabled, true, "Invalid quantity disables purchase");
  }
}
{
  let resolvePurchase;
  const p = await browser({ request: async ({ body, current }) => {
    if (!body) return { state: current };
    return new Promise(resolve => { resolvePurchase = resolve; });
  } });
  p.input(7);
  eq(p.element("[data-light-total]").textContent, "7 Grelots", "The reviewed total uses exactly one Grelot per light");
  check(p.element("#light-shop").innerHTML.includes("classement des contributeurs"), "Contribution-ranking impact is visible before purchase");
  const pending = p.submit();
  eq(p.element("[data-light-quantity]").disabled, true, "Pending purchase disables its quantity field");
  eq(p.element('[type="submit"]').disabled, true, "Pending purchase disables its submit button");
  await p.submit(); eq(p.posts.length, 1, "A double submit cannot send two purchases");
  eq(p.posts[0].kind, "buy-lights", "Lights use their dedicated action rather than inventory purchase");
  eq(p.posts[0].payload, { quantity: 7 }, "Only the selected whole quantity is sent");
  resolvePurchase({ result: { quantity: 7 }, state: { state: "open", day: 2, balance: 13, deliveries: 7, purchasedLights: 7, communityLights: 490, participants: 1, ranking: [{ userId: "me", name: "Toi", lights: 7, rank: 1, isCurrent: true }] } });
  await pending;
  eq(p.element("[data-balance]").textContent, "13", "The authoritative response refreshes the Grelot balance");
  check(p.element("[data-light-feedback]").textContent.includes("+7 lumières"), "Receipt confirms the number of purchased lights");
  eq(p.element("[data-light-quantity]").value, "1", "Successful purchase resets the input without replacing the tile");
  p.navigate("#sapin");
  eq(p.tree.at(-1), { total: 497, personal: 7, purchased: 7, participants: 1, contributors: [{ userId: "me", name: "Toi", lights: 7, rank: 1, isCurrent: true, id: "me" }] }, "Tree, personal contribution, first participant and leaderboard refresh together without double counting");
  check(p.element("#tree-progress").innerHTML.includes("Dont 7 achetées en boutique."), "The tree explains purchased lights separately from run results");
  check(p.element("#tree-progress").innerHTML.includes('class="contributor-current"') && p.element("#tree-progress").innerHTML.includes('class="contributor-lights">7</td>'), "The refreshed rank and bought-light total appear in the visible contributor board");
}
{
  let resolveAdvent;
  const p = await browser({ request: async ({ body, current }) => {
    if (!body) return { state: current };
    return new Promise(resolve => { resolveAdvent = resolve; });
  } });
  const advent = p.click("claim-advent", "1");
  eq(p.element("[data-light-quantity]").disabled, true, "Other wallet actions also lock the light quantity immediately");
  p.input(3); await p.submit();
  eq(p.posts.length, 1, "A light purchase cannot overlap another wallet action");
  resolveAdvent({ result: { message: "Cadeau de l’Avent récupéré." }, state: { state: "open", day: 2, balance: 55, opened: [1] } });
  await advent;
  eq(p.element("[data-light-quantity]").disabled, false, "Controls unlock after another wallet action finishes");
}
{
  let compassStock = 0;
  const p = await browser({
    seed: { day: 21, opened: [21], quantities: { "grelot-repechage": 1 }, obtained: { "personality-reroll": 1 } },
    request: ({ body, current, setCurrent }) => {
      if (!body) return { state: { ...current, deliveredInventory: { "boussole-polaire": compassStock, "booster-noel": 1 } } };
      compassStock = 2;
      const state = { ...current, opened: [5, 21], deliveredInventory: { "boussole-polaire": compassStock, "booster-noel": 1 } };
      setCurrent(state);
      return { result: { message: "Cadeau de l’Avent récupéré." }, state };
    },
  });
  p.navigate("#avent");
  await p.click("advent", "5");
  check(!p.element("#dialog-body").innerHTML.includes("#scouting-week-20"), "The unopened case offers the claim first");
  await p.click("claim-advent", "5");
  check(p.element("#dialog-body").innerHTML.includes('href="/jeu/inventaire#scouting-week-20" target="_top"'), "The claim offers a direct route to its native inventory item");
  check(p.element("#dialog-body").innerHTML.includes("Réseau prioritaire"), "The Advent case explains the DS label of the compass");
  await p.click("advent", "21");
  check(p.element("#dialog-body").innerHTML.includes('href="/jeu/album?edition=cyclo-stickers-s5-s4-final-v1&amp;onglet=boosters"'), "The booster case links to the correct album and tab");
  p.navigate("#inventaire");
  const card = art => p.element("#inventory-grid").innerHTML
    .split('<article class="inventory-card">').find(html => html.includes(`data-art="${art}"`)) ?? "";
  check(card("boussole-polaire").includes("Quantité disponible · 2"), "The Christmas inventory uses real native compass stock immediately after claim");
  check(!card("boussole-polaire").includes("data-action"), "The compass uses the native action instead of the Christmas wallet flow");
  check(card("grelot-repechage").includes('data-action="inventory-item"'), "Christmas-only items retain their wallet action");
  check(card("personality-reroll").includes("Cadeau livré") && !card("personality-reroll").includes("Quantité disponible"), "A shared inventory item has a destination without an invented stock count");
  compassStock = 0;
  await p.reload();
  check(!card("boussole-polaire"), "Consumed compass units disappear from available stock on reload");
  await p.click("advent", "5");
  check(p.element("#dialog-body").innerHTML.includes("Déjà récupéré") && p.element("#dialog-body").innerHTML.includes("#scouting-week-20"), "A previously delivered gift still links to its destination after use");
}
{
  let retry = 0;
  const p = await browser({ request: async ({ body, current }) => {
    if (!body) return { state: current };
    if (++retry === 1) throw Error("Lost response");
    return { result: { quantity: 3 }, state: { ...current, balance: 17, deliveries: 3, purchasedLights: 3 } };
  } });
  p.input(3); await p.submit();
  eq(p.posts.length, 2, "A failed network request is retried once");
  eq(p.posts[0].id, p.posts[1].id, "Network retry reuses the same idempotent transaction identifier");
  eq(p.uuidCount(), 1, "Retry never generates a second purchase identifier");
  eq(p.element("[data-balance]").textContent, "17", "Recovery adopts the single committed debit");
}
{
  let allowRefresh = false;
  const p = await browser({ request: async ({ body, current, posts }) => {
    if (body) throw Error("Connection lost");
    return { state: posts.length && allowRefresh ? { ...current, balance: 15, deliveries: 5, purchasedLights: 5 } : current };
  } });
  p.input(5); await p.submit();
  eq(p.posts.length, 2, "An uncertain purchase retries with its original transaction");
  eq(p.posts[0].id, p.posts[1].id, "Uncertain retries keep one transaction id");
  eq(p.element('[type="submit"]').hidden, true, "Unknown purchase outcome requires refresh before another purchase");
  eq(p.element("[data-light-refresh]").hidden, false, "A refresh control replaces the purchase button");
  await p.submit(); eq(p.posts.length, 2, "An uncertain outcome cannot issue a new transaction");
  allowRefresh = true; await p.reload();
  eq(p.element("[data-balance]").textContent, "15", "Refresh adopts the actually committed balance");
  eq(p.element('[type="submit"]').hidden, false, "An authoritative refresh unlocks the purchase control");
}
{
  let initial = true;
  const p = await browser({ request: async ({ body, current }) => {
    if (!body) { if (initial) { initial = false; return { state: current }; } throw Error("Refresh unavailable"); }
    return { result: { quantity: 4 }, refreshRequired: true };
  } });
  p.input(4); await p.submit();
  eq(p.posts.length, 1, "A committed purchase without a snapshot is never repeated");
  check(p.element("[data-light-feedback]").textContent.includes("Solde à actualiser"), "A committed purchase remains a success when refresh fails");
  eq(p.element('[type="submit"]').hidden, true, "A failed post-purchase refresh blocks stale balance spending");
}
{
  const seed = { balance: 8, deliveries: 0, purchasedLights: 0, communityLights: 499, participants: 3, quantities: {}, runs: {} };
  const p = await browser({ preview: true, seed });
  p.input(4); await p.submit();
  eq(p.state().balance, 4, "Local preview spends exactly the selected Grelots");
  eq(p.state().deliveries, 4, "Local preview adds the selected personal lights");
  eq(p.state().purchasedLights, 4, "Local preview persists purchased lights separately");
  eq(p.state().quantities, {}, "Purchasing lights never creates an inventory consumable");
  eq(p.state().runs, {}, "Purchasing lights never invents or changes a run score");
  eq(p.fetchCount(), 0, "Preview purchases never call a real API");
  p.navigate("#sapin");
  eq(p.tree.at(-1).total, 503, "Preview purchase can unlock the same community milestone");
  eq(p.tree.at(-1).participants, 4, "First purchase adds the preview player exactly once");
  const reload = await browser({ preview: true, seed: p.state() });
  reload.navigate("#sapin");
  eq(reload.tree.at(-1).total, 503, "Reload preserves purchased contributions without adding them twice");
  eq(reload.tree.at(-1).purchased, 4, "Reload preserves the bought-light detail");
}
for (const mode of ["production", "preview"]) {
  const html = asset(mode, "index.html");
  check(html.includes('id="light-shop"'), `${mode}: shop contains the dedicated contribution tile`);
  check(html.indexOf('src="tree-light-shop.js"') < html.indexOf('src="noel.js'), `${mode}: shared controls load before their integration`);
}
console.log(`Passed ${checks} Christmas light-shop controls, production recovery and local-preview checks.`);
