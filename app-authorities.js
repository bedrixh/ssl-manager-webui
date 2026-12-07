(() => {
  "use strict";
  const { AUTHORITIES_KEY, ACTIVE_AUTHORITY_KEY, defaultAuthority, readJson, getAuthorities, getCertificates, saveJson, showToast } = window.SslManager;

  function setupAuthorityPage() {
    const grid = document.getElementById("authorityGrid");
    if (!grid) return;
    let authorities = getAuthorities();
    const emptyState = document.getElementById("emptyAuthorities");

    function updateEmptyState() {
      grid.hidden = authorities.length === 0;
      emptyState.hidden = authorities.length > 0;
    }

    function createAuthorityCard(authority, index) {
      const card = document.createElement("article");
      card.className = "certificate-editor";
      card.dataset.authorityId = authority.id;
      card.dataset.cliFields = JSON.stringify(authority.cliFields || {});
      card.innerHTML = `
        <header>
          <div class="cert-row-icon"><svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="5"/><path d="m8.5 12-1 9 4.5-2 4.5 2-1-9"/></svg></div>
          <div><span>CERTIFIKAČNÍ AUTORITA ${String(index + 1).padStart(2, "0")}</span><h2></h2></div>
          <span class="status-badge badge-active">Aktivní</span>
        </header>
        <div class="form-grid">
          <label class="field field-full"><span>Název autority</span><input name="name" required></label>
          <label class="field field-full"><span>Umístění certifikátu</span><input name="path" required></label>
          <label class="field"><span>Organizace</span><input name="organization" required></label>
          <label class="field"><span>E-mail správce</span><input name="email" type="email" required></label>
          <label class="field"><span>Platnost (dní)</span><input name="validDays" type="number" min="1" required></label>
          <label class="field"><span>Upozornit před expirací (dní)</span><input name="renewThreshold" type="number" min="1" required></label>
        </div>
        <footer class="editor-actions">
          <button class="button button-primary save-authority" type="button">Uložit</button>
          <button class="button button-secondary delete-authority" type="button">Smazat</button>
        </footer>`;
      card.querySelector("header h2").textContent = authority.name;
      for (const [name, value] of Object.entries(authority)) {
        const field = card.querySelector(`[name="${name}"]`);
        if (field) field.value = value;
      }
      return card;
    }

    function renderAuthorities() {
      grid.replaceChildren(...authorities.map(createAuthorityCard));
      updateEmptyState();
    }

    function readAuthorityCard(card) {
      return {
        id: card.dataset.authorityId,
        name: card.querySelector('[name="name"]').value.trim(),
        path: card.querySelector('[name="path"]').value.trim(),
        organization: card.querySelector('[name="organization"]').value.trim(),
        email: card.querySelector('[name="email"]').value.trim(),
        validDays: Number(card.querySelector('[name="validDays"]').value),
        renewThreshold: Number(card.querySelector('[name="renewThreshold"]').value),
        cliFields: JSON.parse(card.dataset.cliFields || "{}"),
      };
    }

    renderAuthorities();

    grid.addEventListener("click", (event) => {
      const card = event.target.closest(".certificate-editor");
      if (!card) return;

      if (event.target.closest(".save-authority")) {
        const fields = card.querySelectorAll("input");
        for (const field of fields) {
          if (!field.reportValidity()) return;
        }
        const next = readAuthorityCard(card);
        if (![next.name, next.path, next.organization, next.email].every(Boolean)) {
          showToast("Vyplňte název, umístění, organizaci a e-mail CA.");
          return;
        }
        if (!Number.isInteger(next.validDays) || next.validDays < 1 ||
          !Number.isInteger(next.renewThreshold) || next.renewThreshold < 1) {
          showToast("Platnost a práh obnovy CA musí být kladná celá čísla.");
          return;
        }
        if (next.renewThreshold > next.validDays) {
          showToast("Upozornění na obnovu nesmí být delší než platnost CA.");
          return;
        }
        if (authorities.some((authority) => authority.id !== next.id &&
          authority.name.toLocaleLowerCase("cs-CZ") === next.name.toLocaleLowerCase("cs-CZ"))) {
          showToast("Autorita s tímto názvem již existuje.");
          return;
        }
        const previous = authorities.find((authority) => authority.id === next.id);
        authorities = authorities.map((authority) => authority.id === next.id
          ? { ...next, cliFields: previous?.cliFields || {} }
          : authority);
        saveJson(AUTHORITIES_KEY, authorities);
        if (previous && previous.name !== next.name) {
          const certificates = getCertificates().map((certificate) =>
            certificate.authority === previous.name ? { ...certificate, authority: next.name } : certificate);
          saveJson(CERTIFICATES_KEY, certificates);
        }
        card.querySelector("header h2").textContent = next.name;
        showToast(`Certifikační autorita „${next.name}“ byla uložena.`);
      }

      if (event.target.closest(".delete-authority")) {
        const authority = authorities.find((item) => item.id === card.dataset.authorityId);
        if (!authority) return;
        if (getCertificates().some((certificate) => certificate.authority === authority.name)) {
          showToast("Tuto CA používá certifikát. Nejprve mu přiřaďte jinou autoritu.");
          return;
        }
        if (!window.confirm(`Opravdu chcete smazat CA „${authority.name}“?`)) return;
        if (authorities.length === 1) {
          showToast("V konfiguraci musí zůstat alespoň jedna certifikační autorita.");
          return;
        }
        authorities = authorities.filter((item) => item.id !== authority.id);
        saveJson(AUTHORITIES_KEY, authorities);
        if (readJson(ACTIVE_AUTHORITY_KEY, null) === authority.id) {
          saveJson(ACTIVE_AUTHORITY_KEY, authorities[0].id);
        }
        card.remove();
        updateEmptyState();
        grid.querySelectorAll(".certificate-editor").forEach((item, index) => {
          item.querySelector("header div:nth-child(2) span").textContent =
            `CERTIFIKAČNÍ AUTORITA ${String(index + 1).padStart(2, "0")}`;
        });
        showToast(`Certifikační autorita „${authority.name}“ byla smazána.`);
      }
    });

    document.getElementById("addAuthorityButton")?.addEventListener("click", () => {
      const name = window.prompt("Zadejte název nové certifikační autority:", "RootCA-2");
      if (!name || !name.trim()) return;
      if (authorities.some((authority) => authority.name.toLocaleLowerCase("cs-CZ") === name.trim().toLocaleLowerCase("cs-CZ"))) {
        showToast("Autorita s tímto názvem již existuje.");
        return;
      }
      const authority = {
        ...defaultAuthority,
        id: `ca-${Date.now()}`,
        name: name.trim(),
      };
      authorities.push(authority);
      saveJson(AUTHORITIES_KEY, authorities);
      grid.appendChild(createAuthorityCard(authority, authorities.length - 1));
      updateEmptyState();
      showToast(`Certifikační autorita „${authority.name}“ byla přidána.`);
    });
    document.getElementById("emptyAddAuthority")?.addEventListener("click", () => {
      document.getElementById("addAuthorityButton").click();
    });
  }
  window.SslManager.initializers.push(setupAuthorityPage);
})();
