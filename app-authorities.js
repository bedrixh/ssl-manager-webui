(() => {
  "use strict";
  const { AUTHORITIES_KEY, ACTIVE_AUTHORITY_KEY, CERTIFICATES_KEY, defaultAuthority, el, sameName, readJson, getAuthorities, getCertificates, saveJson, fillFields, cloneTemplate, showToast } = window.SslManager;

  window.SslManager.initializers.push(() => {
    const grid = el("authorityGrid");
    if (!grid) return;
    let authorities = getAuthorities();

    function createCard(authority) {
      const card = cloneTemplate("authorityCardTemplate");
      card.dataset.authorityId = authority.id;
      card.dataset.cliFields = JSON.stringify(authority.cliFields || {});
      card.querySelector("header h2").textContent = authority.name;
      fillFields(card, authority);
      return card;
    }

    grid.replaceChildren(...authorities.map(createCard));

    grid.addEventListener("click", (event) => {
      const card = event.target.closest(".certificate-editor");
      if (!card) return;

      if (event.target.closest(".save-authority")) {
        if (!card.reportValidity()) return;
        const raw = Object.fromEntries(new FormData(card));
        const next = {
          id: card.dataset.authorityId,
          name: raw.name.trim(),
          path: raw.path.trim(),
          organization: raw.organization.trim(),
          email: raw.email.trim(),
          validDays: Number(raw.validDays),
          renewThreshold: Number(raw.renewThreshold),
          cliFields: JSON.parse(card.dataset.cliFields || "{}"),
        };
        if (next.validDays < next.renewThreshold) return showToast("Práh obnovy nesmí být delší než platnost.");
        if (authorities.some((a) => a.id !== next.id && sameName(a.name, next.name))) {
          return showToast("Autorita s tímto názvem již existuje.");
        }
        const prev = authorities.find((a) => a.id === next.id);
        authorities = authorities.map((a) => (a.id === next.id ? { ...next, cliFields: prev?.cliFields || {} } : a));
        saveJson(AUTHORITIES_KEY, authorities);
        if (prev && prev.name !== next.name) {
          saveJson(CERTIFICATES_KEY, getCertificates().map((c) => (c.authority === prev.name ? { ...c, authority: next.name } : c)));
        }
        card.querySelector("header h2").textContent = next.name;
        showToast(`Certifikační autorita „${next.name}“ byla uložena.`);
      }

      if (event.target.closest(".delete-authority")) {
        const auth = authorities.find((a) => a.id === card.dataset.authorityId);
        if (!auth) return;
        if (getCertificates().some((c) => c.authority === auth.name)) {
          return showToast("Tuto CA používá certifikát. Nejprve mu přiřaďte jinou autoritu.");
        }
        if (!window.confirm(`Opravdu chcete smazat CA „${auth.name}“?`)) return;
        if (authorities.length === 1) return showToast("V konfiguraci musí zůstat alespoň jedna certifikační autorita.");
        authorities = authorities.filter((a) => a.id !== auth.id);
        saveJson(AUTHORITIES_KEY, authorities);
        if (readJson(ACTIVE_AUTHORITY_KEY, null) === auth.id) saveJson(ACTIVE_AUTHORITY_KEY, authorities[0].id);
        card.remove();
        showToast(`Certifikační autorita „${auth.name}“ byla smazána.`);
      }
    });

    el("addAuthorityButton")?.addEventListener("click", () => {
      const name = window.prompt("Zadejte název nové certifikační autority:", "RootCA-2")?.trim();
      if (!name) return;
      if (authorities.some((a) => sameName(a.name, name))) return showToast("Autorita s tímto názvem již existuje.");
      const authority = { ...defaultAuthority, id: `ca-${Date.now()}`, name };
      authorities.push(authority);
      saveJson(AUTHORITIES_KEY, authorities);
      grid.appendChild(createCard(authority));
      showToast(`Certifikační autorita „${authority.name}“ byla přidána.`);
    });
    el("emptyAddAuthority")?.addEventListener("click", () => el("addAuthorityButton").click());
  });
})();
