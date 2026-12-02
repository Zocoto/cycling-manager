(() => {
  "use strict";
  const maxOrder = 10000;
  const num = value => new Intl.NumberFormat("fr-FR").format(value);
  function maxPurchase({ balance, open, needsRefresh = false }) {
    return open && !needsRefresh && Number.isSafeInteger(balance) && balance > 0 ? Math.min(balance, maxOrder) : 0;
  }
  function validQuantity(value, maximum) {
    return Number.isSafeInteger(value) && value >= 1 && value <= maximum && value <= maxOrder;
  }
  function create({ root, snapshot, buy }) {
    if (!root) return null;
    root.innerHTML = `<article class="tree-light-shop" aria-labelledby="light-shop-heading">
      <div class="tree-light-shop-art" aria-hidden="true"><svg viewBox="0 0 96 96"><path d="M8 24Q48 58 88 24" fill="none" stroke="#d7b86d" stroke-width="3"/><g stroke="#204b3a" stroke-width="3"><path d="M27 37v11M48 43v11M69 37v11"/><path d="M23 45h8v6h-8zM44 51h8v6h-8zM65 45h8v6h-8z" fill="#204b3a"/></g><ellipse cx="27" cy="59" rx="8" ry="12" fill="#e2b55a"/><ellipse cx="48" cy="65" rx="8" ry="12" fill="#a64150"/><ellipse cx="69" cy="59" rx="8" ry="12" fill="#81b394"/></svg></div>
      <div class="tree-light-shop-body"><p class="item-category">Sapin collectif</p><h2 id="light-shop-heading">Des lumières pour le sapin</h2>
        <p><strong>1 Grelot = 1 lumière.</strong> Choisis ta contribution : elle s’ajoute immédiatement au sapin commun, aux paliers et à ton classement des contributeurs.</p>
        <p data-light-balance></p><form class="shop-purchase" data-light-purchase>
          <label class="shop-quantity">Nombre de lumières<input data-light-quantity name="quantity" type="number" inputmode="numeric" min="1" max="10000" step="1" value="1" required></label>
          <button type="submit" class="button button-dark">Allumer le sapin · <span data-light-total></span></button>
          <button type="button" class="button button-outline" data-action="reload-state" data-light-refresh hidden>Actualiser la boutique</button>
        </form><p class="shop-feedback" role="status" aria-live="polite" data-light-feedback></p><a class="tree-light-shop-link" href="#sapin">Voir le sapin et les contributeurs →</a>
      </div></article>`;
    const find = selector => root.querySelector(selector);
    const input = find("[data-light-quantity]"), form = find("[data-light-purchase]"), submit = find('[type="submit"]');
    const feedback = find("[data-light-feedback]");
    let inFlight = false;
    function report(message, error = false) {
      feedback.textContent = message;
      feedback.classList.toggle("shop-feedback-error", error);
    }
    function render() {
      const current = snapshot(), maximum = maxPurchase(current), count = input.valueAsNumber;
      const pending = inFlight || current.pending === true;
      input.max = String(Math.max(1, maximum));
      input.disabled = pending || maximum === 0;
      submit.disabled = pending || !validQuantity(count, maximum);
      submit.hidden = current.needsRefresh === true;
      find("[data-light-refresh]").hidden = !current.needsRefresh;
      find("[data-light-total]").textContent = validQuantity(count, maxOrder) ? num(count) + " Grelots" : "—";
      find("[data-light-balance]").textContent = !current.open ? "Les achats sont disponibles pendant l’événement."
        : current.needsRefresh ? "Actualise le solde avant un nouvel achat."
          : maximum === 0 ? "Grelots insuffisants" : "Solde disponible : " + num(current.balance) + " Grelots";
    }
    form.addEventListener("submit", async event => {
      event.preventDefault();
      const current = snapshot(), count = input.valueAsNumber;
      if (inFlight || current.pending || !validQuantity(count, maxPurchase(current))) return;
      inFlight = true;
      report("");
      render();
      try {
        const reply = await buy(count, message => report(message, true));
        if (!reply) return;
        input.value = "1";
        report("Achat enregistré · +" + num(count) + (count === 1 ? " lumière au sapin." : " lumières au sapin.")
          + (snapshot().needsRefresh ? " Solde à actualiser." : ""));
      } catch {
        report("Achat à vérifier. Actualise la boutique.", true);
      } finally { inFlight = false; render(); }
    });
    input.addEventListener("input", render);
    render();
    return Object.freeze({ render });
  }
  globalThis.noelLightsShop = Object.freeze({ create, maxPurchase, validQuantity, maxOrder });
})();
