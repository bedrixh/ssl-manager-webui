(() => {
  "use strict";
  const { AUTHORITIES_KEY, ACTIVE_AUTHORITY_KEY, CERTIFICATES_KEY, defaultAuthority, readJson, getAuthorities, getCertificates, saveJson, fillFields, cloneTemplate, validateManagedFields, showToast } = window.SslManager;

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
      const card = cloneTemplate("authorityCardTemplate");
      card.dataset.authorityId = authority.id;
      card.dataset.cliFields = JSON.stringify(authority.cliFields || {});
      card.querySelector("[data-authority-index]").textContent =
        `CERTIFIKAČNÍ AUTORITA ${String(index + 1).padStart(2, "0")}`;
      card.querySelector("header h2").textContent = authority.name;
      fillFields(card, authority);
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
        const validationError = validateManagedFields({
          ...next,
          renewThresholdDays: next.renewThreshold,
        }, "CA", true);
        if (validationError) {
          showToast(validationError);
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
