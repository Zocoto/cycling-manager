(() => {
  "use strict";
  const { items, advent } = window.noelCatalogue;
  const { milestones, throwQualities, normalizeThrowQualities } = window.noelRules;
  const find = (selector, root = document) => root.querySelector(selector);
  const all = (selector, root = document) => [...root.querySelectorAll(selector)];
  const num = value => new Intl.NumberFormat("fr-FR").format(value);
  const esc = value => String(value).replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);

  const itemById = new Map(items.map(item => [item.id, item]));
  const avatarEditor = { href: "/jeu/directeur-sportif?editer=avatar", label: "Modifier mon portrait", tracked: true };
  const sniperItemId = "lunette-sniper-cadeaux";
  const maxShopOrder = 30;
  const views = all("[data-view]");
  const dialog = find("#pilot-dialog"), dialogBody = find("#dialog-body"), frame = find("#tournee-frame");
  const shopGrid = find("#shop-grid");
  const categories = { tout: "Tout", portrait: "Portrait", gestion: "Consommables", collection: "Collection" };
  const slots = { fond: "Fond", chapeau: "Chapeau", tenue: "Tenue", masque: "Masque", lunettes: "Lunettes", cadre: "Cadre" };
  let state = load(), view = "noel", shopFilter = "tout", toastTimer, currentRunDay = state.day, activeFlight = null;
  let shopNeedsRefresh = false;
  let closesAt, closingTimer, clockOffset = 0, startingFlight = false;
  function finalFlight() {
    return startingFlight || (activeFlight && !activeFlight.settled);
  }
  function archiveView(requested) {
    if (requested === "inventaire" || requested === "tournee" && (finalFlight() || state.lastFlight)) return requested;
    return "sapin";
  }
  // Use the deadline from the authenticated snapshot and the response clock.
  // Closing an idle tab or waking a phone never requires another API call.
  function checkClosingTime() {
    clearTimeout(closingTimer);
    const now = Date.now() - clockOffset;
    if (state.state === "open" && Number.isFinite(closesAt)) {
      if (now < closesAt) {
        closingTimer = setTimeout(checkClosingTime, Math.min(closesAt - now, 2147483647));
        return;
      }
      state.state = "archived";
      render();
    }
    if (state.state === "archived" && activeFlight && !activeFlight.settled) {
      const expiresAt = Date.parse(activeFlight.expiresAt);
      if (!Number.isFinite(expiresAt)) return;
      if (now < expiresAt) closingTimer = setTimeout(checkClosingTime, expiresAt - now);
      else {
        activeFlight.settled = true;
        render();
      }
    }
  }
  function fresh() { return {state:"loading",day:1,balance:0,quantities:{},deliveredInventory:{},obtained:{},bought:{},equipped:{},runs:{},retryDays:[],deliveries:0,purchasedLights:0,communityLights:0,participants:0,ranking:[],milestones:[],opened:[],log:[],sniperPrepared:false,lastFlight:null}; }

  function load() { return fresh(); }

  function save() { /* All balances and rewards are authoritative on the server. */ }

  function quantity(id) { return state.quantities[id] ?? 0; }
  function deliveredQuantity(id) { return state.deliveredInventory[id] ?? 0; }
  function linkedInventory(item) {
    const { kind, key, editionId } = item.delivery;
    if (kind === "cosmetic") return avatarEditor;
    if (kind === "collector_booster") {
      return { href: `/jeu/album?edition=${encodeURIComponent(editionId)}&onglet=boosters`, label: "Ouvrir mes boosters", tracked: true };
    }
    if (item.id === "carnet-eclaireur" || item.id === "hotte-doublons") {
      return { href: `/jeu/inventaire#${item.id}`, label: "Ouvrir l’inventaire de l’équipe", tracked: true };
    }
    if (state.state === "archived" && (item.id === sniperItemId || item.id === "grelot-repechage")) {
      return { href: "/jeu/inventaire", label: "Ouvrir l’inventaire de l’équipe", tracked: true };
    }
    if (kind === "daily_reward" || kind === "inventory_item" || kind === "equipment") {
      return { href: `/jeu/inventaire#${encodeURIComponent(key)}`, label: "Ouvrir l’inventaire de l’équipe", tracked: kind === "daily_reward" };
    }
    return null;
  }
  function linkedInventoryAction(destination, style) {
    return `<a class="button ${style}" href="${esc(destination.href)}" target="_top">${esc(destination.label)}</a>`;
  }
  function linkedInventoryDetails(item, destination) {
    if (item.id === "boussole-polaire") return "<p>Répertoriée aussi sous « Réseau prioritaire » dans l’inventaire de l’équipe.</p>";
    return destination.tracked ? "" : "<p>Cadeau livré dans l’inventaire de l’équipe.</p>";
  }
  function isUnique(item) { return item.category === "portrait"; }
  function price(item, count = 1) { return num(item.price * count) + " Grelots"; }
  function dayLabel(day) { return day === 1 ? "1er décembre" : day + " décembre"; }
  function previewNow() { return Date.UTC(2026, 11, state.day, 12); }
  // The legacy persisted "deliveries" field is the already-credited personal
  // light balance. Run histories keep physical deliveries and lights separate.
  function totalLights() { return state.communityLights + state.deliveries; }
  function contributors() {
    const rows=(state.ranking??[]).map(entry=>({...entry,id:entry.userId}));
    if(state.rank && !rows.some(entry=>entry.isCurrent)) rows.push({id:"current",name:"Toi",lights:state.deliveries,rank:state.rank,isCurrent:true});
    return rows;
  }




  function notify(message) {
    if (dialog.open) {
      let feedback = find("#dialog-feedback");
      if (!feedback) {
        feedback = document.createElement("p");
        feedback.id = "dialog-feedback";
        feedback.className = "dialog-feedback";
        feedback.setAttribute("role", "status");
        dialogBody.append(feedback);
      }
      feedback.textContent = message;
      return;
    }
    const toast = find("#toast");
    clearTimeout(toastTimer); toast.textContent = message; toast.hidden = false;
    toastTimer = setTimeout(() => { toast.hidden = true; }, 5000);
  }
  function sniperStock() {
    const available = quantity(sniperItemId);
    return Number.isSafeInteger(available) && available > 0 ? available : 0;
  }
  function sendSniperState(overrides = {}) {
    if (!frame.contentWindow) return;
    const running = activeFlight && !activeFlight.settled ? { runId: activeFlight.runId, active: activeFlight.sniper === true } : {};
    frame.contentWindow.postMessage({ type: "noel:tournee-lunette", available: sniperStock(), prepared: state.sniperPrepared === true && sniperStock() > 0, ...running, ...overrides }, window.location.origin);
  }
  function commit(message) { render(); sendSniperState(); if(message) notify(message); }

  function navigate() {
    const requested = window.location.hash.slice(1);
    if (requested === "contenu" && state.state !== "archived") return;
    view = views.some(section => section.dataset.view === requested) ? requested : "noel";
    if (state.state === "archived") view = archiveView(view);
    views.forEach(section => { section.hidden = section.dataset.view !== view; });
    find("#season-hero").hidden = view !== "noel";
    find("#event-nav").hidden = view === "bureau" || view === "gazette";
    if (view === "tournee" && !frame.hasAttribute("src")) frame.src = frame.dataset.src;
    all("[data-route]").forEach(link => {
      const active = link.classList.contains("event-link") ? view !== "bureau" && view !== "gazette" : link.dataset.route === view;
      if (active) link.setAttribute("aria-current", "page"); else link.removeAttribute("aria-current");
    });
    render(); window.scrollTo(0, 0);
  }
  function render() {
    if (state.state === "archived") {
      document.body.dataset.archived = "true";
      document.body.dataset.finalFlight = String(Boolean(finalFlight()));
      if (dialog.open) dialog.close();
      if (archiveView(view) !== view) return navigate();
    }
    const status=find("#event-status"); status.textContent=state.state==="scheduled"?"Le village ouvre le 1er décembre à minuit, heure de Paris.":state.state==="archived"?"Les festivités sont terminées. Tes cadeaux restent acquis.":state.state==="paused"?"Le village est momentanément fermé.":state.state==="loading"?"Chargement du village…":"";
    all("[data-balance]").forEach(el => { el.textContent = num(state.balance); });
    all("[data-advent-open]").forEach(el => { el.textContent = Math.min(state.day, 24) - state.opened.filter(day => day <= state.day).length; });
    if (view === "avent") {
      find("#advent-progress").textContent = state.opened.length + " sur 24 ouvertes";
      window.noelAdvent.render({ container: find("#advent-grid"), advent, day: state.day, opened: state.opened, itemById });
    }
    if (view === "boutique") { renderShop(); lightShop?.render(); }
    if (view === "sapin") window.noelTree.render({ art: find(".tree-art"), panel: find("#tree-progress"), total: totalLights(), personal: state.deliveries, purchased: state.purchasedLights, participants: state.participants, contributors: contributors(), claimed: state.milestones, milestones, itemById, avatarEditor });
    if (view === "inventaire") renderInventory();
    if (view === "tournee") renderFlight();
  }
  function showAdvent(day) {
    const entry = advent[day - 1];
    if (!entry || (day > state.day && !state.opened.includes(day))) return;
    const item = entry.kind === "item" ? itemById.get(entry.itemId) : null;
    const claimed = state.opened.includes(day);
    const destination = item ? linkedInventory(item) : null;
    openDialog(`<p class="dialog-kicker">${dayLabel(day)}</p><h2 id="dialog-heading">${esc(entry.title)}</h2>
      ${item ? `<canvas class="reward-art" width="300" height="150" data-art="${item.art}"></canvas>` : ""}
      <p>${esc(entry.description)}</p><p><strong>${esc(item?.name ?? entry.amount + " Grelots")}</strong></p>
      ${claimed && destination ? linkedInventoryDetails(item, destination) : ""}
      <div class="dialog-actions">${claimed ? "<span>Déjà récupéré</span>" : `<button class="button button-dark" data-action="claim-advent" data-id="${day}">Récupérer le cadeau</button>`}
        ${claimed && destination ? linkedInventoryAction(destination, "button-dark") : ""}
        ${claimed && item && !destination ? '<button class="button button-outline" data-action="open-christmas-inventory">Ouvrir l’inventaire de Noël</button>' : ""}
      </div>`);
  }
  async function claimAdvent(day) { const reply=await action("advent",{day});if(reply){showAdvent(day);notify(reply.message??"Cadeau de l’Avent récupéré.");} }

  function remainingShopStock(item) {
    const limit = item.limit ?? (isUnique(item) ? 1 : Infinity);
    return Math.max(0, limit - Math.max(quantity(item.id), state.obtained[item.id] ?? 0, state.bought[item.id] ?? 0));
  }
  function maxPurchase(item) {
    if (state.state !== "open" || shopNeedsRefresh) return 0;
    return Math.max(0, Math.min(maxShopOrder, remainingShopStock(item), Math.floor(state.balance / item.price)));
  }
  function updateShopPurchase(card, item) {
    const max = maxPurchase(item);
    const input = find("[data-shop-quantity]", card);
    if (input) {
      input.max = String(Math.max(1, max));
      input.disabled = max === 0;
    }
    const typed = input?.valueAsNumber ?? 1;
    const count = Number.isSafeInteger(typed) && typed >= 1 && typed <= maxShopOrder ? typed : 1;
    find("[data-shop-total]", card).textContent = price(item, count);
    const submit = find('[type="submit"]', card);
    submit.disabled = max === 0;
    submit.hidden = shopNeedsRefresh;
    find("[data-shop-refresh]", card).hidden = !shopNeedsRefresh;
    const status = find("[data-shop-status]", card);
    status.textContent = remainingShopStock(item) === 0 ? "Déjà obtenu"
      : state.state === "open" && !shopNeedsRefresh && max === 0 ? "Grelots insuffisants"
      : isUnique(item) ? "Un seul exemplaire" : "";
  }

  function renderShop() {
    // Keep product elements, the quantity field and open details in place
    // when a response refreshes the wallet in the embedded page.
    if (shopGrid.dataset.filter !== shopFilter) {
      shopGrid.dataset.filter = shopFilter;
      find("#shop-filters").innerHTML = Object.entries(categories).map(([id, name]) => `<button class="filter-button" data-action="filter" data-id="${id}" aria-pressed="${shopFilter === id}">${name}</button>`).join("");
      const visible = items.filter(item => !item.source && (shopFilter === "tout" || shopFilter === item.category));
      shopGrid.innerHTML = visible.map(item => `<article class="shop-card" data-shop-item="${esc(item.id)}" aria-labelledby="shop-title-${esc(item.id)}">
        <div class="item-art ${esc(item.category)}"><canvas width="340" height="190" data-art="${esc(item.art)}"></canvas></div>
        <div class="item-body">
          <p class="item-category">${esc(slots[item.slot] ?? categories[item.category])}</p>
          <h2 id="shop-title-${esc(item.id)}">${esc(item.name)}</h2>
          <p>${esc(item.description)}</p>
          <div class="item-meta"><strong>${price(item)}</strong><span data-shop-status></span></div>
          <form class="shop-purchase" data-shop-purchase>
            ${isUnique(item) ? "" : '<label class="shop-quantity">Quantité<input data-shop-quantity name="quantity" type="number" inputmode="numeric" min="1" step="1" value="1" required></label>'}
            <button type="submit" class="button button-dark">Acheter · <span data-shop-total></span></button>
            <button type="button" class="button button-outline" data-action="reload-state" data-shop-refresh hidden>Actualiser la boutique</button>
          </form>
          <p class="shop-feedback" role="status" data-shop-feedback></p>
          <details class="shop-details">
            <summary>${item.slot ? "Essayer" : "Voir l’effet"}</summary>
            ${item.slot ? '<div role="img" aria-label="Aperçu sur ton portrait"><canvas class="shop-try-on" width="300" height="300" data-shop-portrait aria-hidden="true"></canvas></div>' : ""}
            <p>${esc(item.effect)}</p>
          </details>
        </div></article>`).join("");
      drawItems(shopGrid);
    }
    all("[data-shop-item]", shopGrid).forEach(card => updateShopPurchase(card, itemById.get(card.dataset.shopItem)));
  }

  function showShopFeedback(card, message, error = false) {
    const status = find("[data-shop-feedback]", card);
    status.textContent = message;
    status.classList.toggle("shop-feedback-error", error);
  }
  async function buy(event) {
    if (!event.target.matches("[data-shop-purchase]")) return;
    event.preventDefault();
    const card = event.target.closest("[data-shop-item]");
    const item = itemById.get(card?.dataset.shopItem);
    if (busy || !item || item.source) return;
    const input = find("[data-shop-quantity]", card);
    const count = input?.valueAsNumber ?? 1;
    if (!Number.isSafeInteger(count) || count < 1 || count > maxPurchase(item)) return;
    showShopFeedback(card, "");
    const reply = await action("buy", { item: item.id, quantity: count }, message => showShopFeedback(card, message, true));
    if (!reply) return;
    if (input) input.value = "1";
    updateShopPurchase(card, item);
    const received = reply.quantity ?? count;
    showShopFeedback(card, shopNeedsRefresh ? "Achat enregistré. Solde à actualiser."
      : received === 1 ? "Achat enregistré." : `Achat enregistré · ${num(received)} exemplaires.`);
    const destination = linkedInventory(item);
    if (destination) find("[data-shop-feedback]", card).insertAdjacentHTML("beforeend", linkedInventoryAction(destination, "button-outline"));
  }

  function renderInventory() {
    find("#inventory-grid").innerHTML=items.map(renderInventoryItem).join("")||'<p class="empty-state">Ton inventaire de Noël est vide.</p>';
    find("#activity-log").innerHTML='<div class="log"><h2>Les cadeaux de ton équipe</h2><p>Les consommables et équipements de l’équipe s’utilisent dans son inventaire. Les boosters s’ouvrent dans l’album Cyclo-Stickers.</p><a class="button button-dark" href="/jeu/inventaire" target="_top">Ouvrir l’inventaire de l’équipe</a></div>';
    drawItems(find("#inventory-grid"));
  }

  function renderInventoryItem(item) {
    if (item.delivery.kind === "cosmetic") return "";
    const destination = linkedInventory(item);
    const count = destination && item.delivery.kind !== "wallet_item" ? deliveredQuantity(item.id) : quantity(item.id);
    const deliveredToSharedStock = destination && !destination.tracked && state.obtained[item.id] > 0;
    if (count < 1 && !deliveredToSharedStock) return "";
    return `<article class="inventory-card">
      <canvas width="128" height="128" data-art="${esc(item.art)}"></canvas>
      <div><h3>${esc(item.name)}</h3>
        ${count > 0 ? `<p>Quantité disponible · ${num(count)}</p>` : ""}
        ${destination ? linkedInventoryDetails(item, destination) : ""}
        ${state.state === "open" && item.id === sniperItemId && state.sniperPrepared ? "<p>Lunette prête pour la prochaine tournée.</p>" : ""}
      </div>
      ${destination
        ? linkedInventoryAction(destination, "button-outline inventory-card-link")
        : `<button class="button button-outline" data-action="inventory-item" data-id="${esc(item.id)}">Utiliser</button>`}
    </article>`;
  }

  async function inventoryAction(item) {
    if(!item||quantity(item.id)<1)return;
    if (item.id !== sniperItemId && item.id !== "grelot-repechage") return;
    openDialog(`<h2 id="dialog-heading">${esc(item.name)}</h2>
      <canvas class="reward-art" width="340" height="190" data-art="${esc(item.art)}"></canvas>
      <p>${esc(item.effect)}</p><p>Un exemplaire sera consommé au décollage. Un départ abandonné ne rend pas cet objet.</p>
      <div class="dialog-actions"><button class="button button-dark" data-action="use-item" data-id="${esc(item.id)}">Préparer ma prochaine tournée</button></div>`);
  }

  async function applyItem(item) {
    if (!item || quantity(item.id) < 1 || (item.id !== sniperItemId && item.id !== "grelot-repechage")) return;
    const reply = await action("prepare", { item: item.id, prepared: true });
    if (reply) {
      dialog.close();
      notify(reply.message ?? "Objet utilisé.");
      window.location.hash = "#tournee";
    }
  }

  function renderFlight() {
    const run = state.runs[state.day];
    const container = find("#flight-result");
    if (activeFlight && !activeFlight.settled && activeFlight.day === state.day) {
      container.textContent = "Tournée en cours · tes gains en Grelots et en lumières apparaîtront ici à l’arrivée.";
      return;
    }
    const previousRun = run?.history.at(-1);
    const last = state.lastFlight?.day === state.day ? state.lastFlight : previousRun ? {
      grelots: previousRun.reward, lights: previousRun.lights, deliveries: previousRun.deliveries, qualities: previousRun.qualities, previous: true,
    } : null;
    if (!last) {
      container.textContent = "Une première tournée récompensée chaque jour. Un Second tour ajoute une tournée et tous ses gains. Un lancer réussi, super ou parfait apporte 1, 2 ou 3 lumières au sapin commun à tous les DS.";
      return;
    }
    const gainedGrelots = Math.max(0, Number(last.grelots) || 0);
    const gainedLights = Math.max(0, Number(last.lights) || 0);
    const delivered = Math.max(0, Math.min(14, Number(last.deliveries) || 0));
    const qualities = normalizeThrowQualities(last.qualities, delivered);
    const qualityKeys = Object.keys(throwQualities);
    const qualitySummary = qualities
      ? qualityKeys.map(key => `${esc(throwQualities[key].label)} : ${num(qualities[key])}`).join(" · ") : "";
    const note = last.practice ? "Tournée d’entraînement : la récompense du jour a déjà été reçue. Aucun nouveau gain."
      : last.retry ? "Second tour : tous les gains de cette nouvelle tournée s’ajoutent aux précédents, quel que soit le résultat."
        : last.previous ? "Bilan de ta tournée récompensée. Tu peux rejouer pour t’entraîner." : "Ces gains ont été crédités à ton inventaire et au sapin collectif.";
    container.innerHTML = `<section class="run-summary"><h2>${last.practice ? "Tournée d’entraînement" : "Bilan de ta tournée"} · ${dayLabel(state.day)}</h2>
      <div class="run-summary-values"><div class="run-summary-value run-summary-grelots"><span class="bell" aria-hidden="true"></span><strong>${gainedGrelots > 0 ? "+" : ""}${num(gainedGrelots)}</strong><span>Grelots reçus</span></div>
      <div class="run-summary-value run-summary-lights"><span class="light-spark" aria-hidden="true"></span><strong>${gainedLights > 0 ? "+" : ""}${num(gainedLights)}</strong><span>Lumières pour le sapin</span></div></div>
      <p class="run-summary-note">${delivered}/14 cadeaux livrés. ${note}${state.state === "open" && state.retryDays.includes(state.day) ? " Ton Second tour est prêt pour la prochaine tournée." : ""}</p>
      ${qualitySummary ? `<p class="run-summary-note">${qualitySummary}</p>` : ""}
      ${run ? `<p class="run-summary-note">Cumul du jour · ${run.count} tournée${run.count > 1 ? "s" : ""} récompensée${run.count > 1 ? "s" : ""} · ${num(run.reward)} Grelots · ${num(run.lights)} lumières.</p>` : ""}</section>`;
  }
  async function receiveFlight(event) {
    if(event.source!==frame.contentWindow||event.origin!==window.location.origin)return;
    const payload=event.data;if(!payload||typeof payload!=="object")return;
    if(payload.type==="noel:tournee-hauteur"&&Number.isFinite(payload.height)){frame.style.height=Math.max(310,Math.min(1000,payload.height+3))+"px";return;}
    if(payload.type==="noel:tournee-prete"){sendSniperState();return;}
    if(payload.type==="noel:tournee-lunette-choix"){
      if(typeof payload.prepared!=="boolean"||activeFlight&&!activeFlight.settled)return;
      await action("prepare",{item:sniperItemId,prepared:payload.prepared});sendSniperState();return;
    }
    if(payload.type==="noel:tournee-demarree"){
      if(typeof payload.runId!=="string"||payload.runId.length>120)return;
      if(state.state==="archived")return tellFlight("noel:tournee-refusee",{runId:payload.runId,message:"Les festivités sont terminées. Tes cadeaux restent acquis."});
      if(busy)return tellFlight("noel:tournee-refusee",{runId:payload.runId,message:"Une action est en cours. Réessaie dans un instant."});
      if(activeFlight&&!activeFlight.settled)return tellFlight("noel:tournee-refusee",{runId:payload.runId,message:"Termine la tournée en cours."});
      if(state.activeRun){
        const agreed=window.confirm("Une tournée a été interrompue. Repartir abandonne cette tournée ; les objets déjà utilisés ne sont pas rendus.");
        if(!agreed)return tellFlight("noel:tournee-refusee",{runId:payload.runId,message:"Départ annulé."});
        if(!await action("abandon",{runId:state.activeRun.id}))return tellFlight("noel:tournee-refusee",{runId:payload.runId,message:"Départ indisponible."});
      }
      startingFlight=true;
      const reply=await action("start",{practice:false,retry:state.retryDays.includes(state.day),sniper:payload.sniper===true});
      startingFlight=false;
      if (!reply?.run) {
        if (state.state === "archived") render();
        return tellFlight("noel:tournee-refusee",{runId:payload.runId,message:"Le départ n’a pas pu être confirmé. Réessaie."});
      }
      currentRunDay=reply.run.day;activeFlight={...reply.run,runId:payload.runId,serverId:reply.run.id,settled:false};
      checkClosingTime();
      renderFlight();tellFlight("noel:tournee-autorisee",{runId:payload.runId,sniper:reply.run.sniper});sendSniperState();return;
    }
    if(payload.type==="noel:tournee-terminee"){
      if(!activeFlight||activeFlight.settled||payload.runId!==activeFlight.runId||!payload.proof)return;
      activeFlight.proof=payload.proof;
      await finishFlight();
    }
  }

  function openDialog(markup) { dialogBody.innerHTML = markup; drawItems(dialogBody); if (!dialog.open) dialog.showModal(); }
  function drawItems(root) { all("[data-art]", root).forEach(canvas => window.drawNoelItem(canvas, canvas.dataset.art)); }
  async function onAction(event) {
    const button=event.target.closest("button[data-action]");if(!button||button.disabled||busy)return;
    const {action:kind,id}=button.dataset,item=itemById.get(id);
    switch(kind){
      case "filter":shopFilter=id;renderShop();find('[data-action="filter"][data-id="'+id+'"]')?.focus({preventScroll:true});break;
      case "advent":showAdvent(Number(id));break;
      case "claim-advent":await claimAdvent(Number(id));break;
      case "open-christmas-inventory":dialog.close();window.location.hash="#inventaire";break;
      case "inventory-item":await inventoryAction(item);break;
      case "use-item":await applyItem(item);break;
      case "claim-tree":await action("tree",{goal:Number(id)});break;
      case "retry-finish":await finishFlight();break;
      case "reload-state":{
        const card=button.closest("[data-shop-item]");
        if(card){if(await refresh(message=>showShopFeedback(card,message,true)))showShopFeedback(card,"");}
        else await refresh();
        break;
      }
    }
  }

  let busy=false;
  function tellFlight(type,payload){frame.contentWindow?.postMessage({type,...payload},window.location.origin);}
  function adopt(snapshot,response){
    if(!snapshot)return;
    shopNeedsRefresh=false;
    const last=state.lastFlight;
    const archived=state.state==="archived";
    state={...fresh(),...snapshot,bought:snapshot.purchases??{},lastFlight:last};
    if (archived) state.state="archived";
    const serverTime = Date.parse(response.headers?.get("date"));
    if (Number.isFinite(serverTime)) clockOffset = Date.now() - serverTime;
    closesAt = Date.parse(snapshot.endsAt);
    checkClosingTime();
  }
  async function refresh(reportError=notify){
    try{const response=await fetch("/api/christmas",{credentials:"same-origin",cache:"no-store"});const body=await response.json();if(!response.ok||!body.state)throw Error(body.error??"Chargement indisponible.");adopt(body.state,response);commit();return true;}
    catch(error){reportError(error.message);return false;}
  }
  async function action(kind,payload,reportError=notify){
    if(busy)return null;
    checkClosingTime();
    if(state.state==="archived" && (kind!=="finish" || !finalFlight())){reportError("Les festivités sont terminées. Tes cadeaux restent acquis.");return null;}
    if(state.state!=="open"&&!["abandon","finish"].includes(kind)){reportError("Le village ouvre le 1er décembre à minuit, heure de Paris.");return null;}
    busy=true;document.body.setAttribute("aria-busy","true");lightShop?.render();
    const id=crypto.randomUUID();
    try{
      let response,body;
      // A network retry reuses this transaction id; a committed action never charges twice.
      for(let attempt=0;attempt<2;attempt++){
        try{response=await fetch("/api/christmas",{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({id,kind,payload})});body=await response.json();break;}
        catch(error){
          if(!attempt)continue;
          if(kind==="buy"||kind==="buy-lights"){
            shopNeedsRefresh=true;
            commit();
            throw Error("Achat à vérifier. Actualise la boutique.");
          }
          throw error;
        }
      }
      if(!response.ok)throw Error(body.error??"Action indisponible.");
      if(body.state)adopt(body.state,response);
      else if(kind==="buy"||kind==="buy-lights")shopNeedsRefresh=!(await refresh(()=>{}));
      else await refresh();
      commit();return body.result??{};
    }catch(error){reportError(error.message??"Connexion interrompue. Réessaie.");return null;}
    finally{busy=false;document.body.removeAttribute("aria-busy");lightShop?.render();}
  }
  async function finishFlight(){
    if(!activeFlight?.proof||activeFlight.settled)return;
    const result=await action("finish",{runId:activeFlight.serverId,proof:activeFlight.proof});
    if(!result){find("#flight-result").innerHTML='<p>Le résultat attend sa confirmation. Ne ferme pas cette page.</p><button class="button button-dark" data-action="retry-finish">Réessayer l’enregistrement</button>';return;}
    activeFlight.settled=true;
    state.lastFlight={...result,day:currentRunDay};
    commit();tellFlight("noel:tournee-bilan",{...result,runId:activeFlight.runId,improved:false});
  }
  const lightShop=window.noelLightsShop?.create({root:find("#light-shop"),snapshot:()=>({balance:state.balance,open:state.state==="open",pending:busy,needsRefresh:shopNeedsRefresh}),buy:(quantity,reportError)=>action("buy-lights",{quantity},reportError)});
  const height=()=>window.parent.postMessage({type:"noel:height",height:Math.ceil(document.body.getBoundingClientRect().height)},window.location.origin);
  new ResizeObserver(height).observe(document.body);
  document.addEventListener("click",onAction);
  shopGrid.addEventListener("submit", buy);
  shopGrid.addEventListener("input", event => {
    if (!event.target.matches("[data-shop-quantity]")) return;
    const card = event.target.closest("[data-shop-item]");
    updateShopPurchase(card, itemById.get(card.dataset.shopItem));
  });
  shopGrid.addEventListener("toggle", event => {
    if (!event.target.open) return;
    const canvas = find("[data-shop-portrait]", event.target);
    if (!canvas) return;
    const item = itemById.get(event.target.closest("[data-shop-item]").dataset.shopItem);
    window.drawNoelPortrait(canvas, { ...state.equipped, [item.slot]: item.id });
  }, true);
  window.addEventListener("hashchange",navigate);
  window.addEventListener("pageshow",checkClosingTime);
  document.addEventListener("visibilitychange",()=>{if(!document.hidden)checkClosingTime();});
  window.addEventListener("message",receiveFlight);
  frame.addEventListener("load",()=>sendSniperState());
  refresh().then(()=>navigate());

})();
