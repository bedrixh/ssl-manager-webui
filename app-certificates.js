(() => {
  "use strict";
  const { CERTIFICATES_KEY, getAuthorities, getAuthority, getCertificates, getConfigSettings, saveJson, fillFields, cloneTemplate, validateManagedFields, validateSubjectNames, showToast } = window.SslManager;

  function certificateFromCard(card) {
    const values = card.querySelectorAll("[name]");
    const data = {
      id: card.dataset.certificateId,
      domains: [],
      ips: [],
      cliFields: JSON.parse(card.dataset.cliFields || "{}"),
    };
    values.forEach((field) => {
      if (field.name === "domains") data.domains = field.value.split("\n").map((item) => item.trim()).filter(Boolean);
      else if (field.name === "ips") data.ips = field.value.split(",").map((item) => item.trim()).filter(Boolean);
      else if (field.name === "validDays" || field.name === "renewThresholdDays") {
        data[field.name] = Number(field.value);
      }
      else data[field.name] = field.value.trim();
    });
    return data;
  }

  function saveCertificates() {
    const cards = document.querySelectorAll(".certificate-editor");
    const certificates = Array.from(cards)
      .filter((card) => card.dataset.saved === "true")
      .map(certificateFromCard)
      .filter((item) => item.name);
    saveJson(CERTIFICATES_KEY, certificates);
  }

  function createCertificateCard(certificate, index, saved = true) {
    const card = cloneTemplate("certificateCardTemplate");
    card.dataset.certificateId = certificate.id;
    card.dataset.saved = String(saved);
    card.dataset.cliFields = JSON.stringify(certificate.cliFields || {});
    card.querySelector("[data-certificate-index]").textContent =
      `KONFIGURACE ${String(index + 1).padStart(2, "0")}`;
    const defaults = getConfigSettings().CertificatesDefaults;
    fillFields(card, {
      ...certificate,
      domains: certificate.domains.join("\n"),
      ips: (certificate.ips || []).join(", "),
      organization: certificate.organization || defaults.OrganizationName,
      email: certificate.email || defaults.Email,
      validDays: certificate.validDays || defaults.ValidDays,
      renewThresholdDays: certificate.renewThresholdDays || defaults.RenewThresholdDays,
    });
    card.querySelector("header h2").textContent = certificate.name;
    fillAuthoritySelect(card.querySelector('[name="authority"]'), certificate.authority);
    return card;
  }

  function fillAuthoritySelect(select, selectedName) {
    if (!select) return;
    const authorities = getAuthorities();
    const selected = authorities.some((authority) => authority.name === selectedName)
      ? selectedName
      : authorities[0]?.name || "RootCA";
    select.replaceChildren(...authorities.map((authority) => {
      const option = document.createElement("option");
      option.value = authority.name;
      option.textContent = authority.name;
      return option;
    }));
    select.value = selected;
  }

  function setupCertificatesPage() {
    const grid = document.getElementById("certificateGrid");
    if (!grid) return;

    const stored = getCertificates();
    grid.replaceChildren(...stored.map((item, index) => createCertificateCard(item, index)));
    const emptyState = document.getElementById("emptyCertificates");
    const emptyTitle = document.getElementById("emptyCertificatesTitle");
    const emptyText = document.getElementById("emptyCertificatesText");
    const emptyAddButton = document.getElementById("emptyAddCertificate");
    const search = document.getElementById("certificateSearch");
    const toolbar = search?.closest(".table-toolbar");
    const countLabel = document.getElementById("certificateCount");
    function updateEmptyState() {
      const cards = Array.from(grid.querySelectorAll(".certificate-editor"));
      const query = search?.value.trim().toLocaleLowerCase("cs-CZ") || "";
      let visibleCount = 0;
      for (const card of cards) {
        const certificate = certificateFromCard(card);
        const searchableText = [
          certificate.name, certificate.path, certificate.organization, certificate.email,
          certificate.authority, ...certificate.domains, ...certificate.ips,
        ].join(" ").toLocaleLowerCase("cs-CZ");
        card.hidden = !searchableText.includes(query);
        if (!card.hidden) visibleCount += 1;
      }
      const totalCount = cards.length;
      grid.hidden = visibleCount === 0;
      emptyState.hidden = visibleCount > 0;
      if (totalCount > 0 && query) {
        emptyTitle.textContent = "Nic nenalezeno";
        emptyText.textContent = `Hledanému výrazu „${search.value.trim()}“ neodpovídá žádný certifikát.`;
        emptyAddButton.hidden = true;
      } else {
        emptyTitle.textContent = "Žádné certifikáty";
        emptyText.textContent = "Zatím nemáte nastavený žádný certifikát. Přidejte první konfiguraci pro službu nebo doménu.";
        emptyAddButton.hidden = false;
      }
      if (toolbar) toolbar.hidden = totalCount === 0;
      countLabel.textContent = query
        ? `${visibleCount}/${totalCount} CERTIFIKÁTŮ`
        : `${totalCount} ${totalCount === 1 ? "CERTIFIKÁT" : "CERTIFIKÁTŮ"}`;
    }
    updateEmptyState();
    grid.querySelectorAll('[name="authority"]').forEach((select) => fillAuthoritySelect(select, select.value));
    search?.addEventListener("input", updateEmptyState);

    grid.addEventListener("click", (event) => {
      const saveButton = event.target.closest(".save-certificate");
      const deleteButton = event.target.closest(".delete-certificate");
      if (saveButton) {
        const card = saveButton.closest(".certificate-editor");
        const certificate = certificateFromCard(card);
        const validationError = validateManagedFields(certificate, "Certifikát", true) ||
          validateSubjectNames(certificate, "Certifikát");
        if (validationError) {
          showToast(validationError);
          return;
        }
        if (!certificate.domains.length && !certificate.ips.length) {
          showToast("Zadejte alespoň jednu DNS doménu nebo IP adresu.");
          return;
        }
        if (!getAuthorities().some((authority) => authority.name === certificate.authority)) {
          showToast("Vyberte existující certifikační autoritu.");
          return;
        }
        if (getCertificates().some((item) => item.id !== certificate.id &&
          item.name.toLocaleLowerCase("cs-CZ") === certificate.name.toLocaleLowerCase("cs-CZ"))) {
          showToast("Certifikát s tímto názvem již existuje.");
          return;
        }
        const duplicateCard = Array.from(grid.querySelectorAll(".certificate-editor")).some((item) =>
          item !== card && item.querySelector('[name="name"]').value.trim().toLocaleLowerCase("cs-CZ") ===
            certificate.name.toLocaleLowerCase("cs-CZ"));
        if (duplicateCard) {
          showToast("Certifikát s tímto názvem již existuje.");
          return;
        }
        if (!certificate.organization || !certificate.email ||
          !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(certificate.email)) {
          showToast("Vyplňte organizaci a platný e-mail správce.");
          return;
        }
        card.querySelector("header h2").textContent = certificate.name;
        card.dataset.saved = "true";
        saveCertificates();
        updateEmptyState();
        showToast(`Certifikát „${certificate.name}“ byl uložen.`);
      }
      if (deleteButton) {
        const card = deleteButton.closest(".certificate-editor");
        const name = card.querySelector('[name="name"]').value || "certifikát";
        if (!window.confirm(`Opravdu chcete smazat certifikát „${name}“?`)) return;
        card.remove();
        saveCertificates();
        updateEmptyState();
        showToast(`Certifikát „${name}“ byl smazán.`);
      }
    });

    document.getElementById("addCertificate")?.addEventListener("click", () => {
      const settings = getConfigSettings();
      const authorities = getAuthorities();
      const authority = authorities.find((item) =>
        item.name === settings.CertificatesDefaults.CACertName) || getAuthority();
      if (!authority) {
        showToast("Nejprve přidejte certifikační autoritu.");
        return;
      }
      const name = window.prompt("Zadejte název nového certifikátu:", "novy-certifikat");
      if (!name || !name.trim()) return;
      const card = createCertificateCard({
        id: `certificate-${Date.now()}`,
        name: name.trim(),
        domains: [],
        ips: [],
        path: "/etc/ssl/",
        organization: settings.CertificatesDefaults.OrganizationName,
        email: settings.CertificatesDefaults.Email,
        validDays: getConfigSettings().CertificatesDefaults.ValidDays,
        renewThresholdDays: settings.CertificatesDefaults.RenewThresholdDays,
        authority: authority.name,
      }, grid.children.length, false);
      grid.appendChild(card);
      updateEmptyState();
      card.querySelector('[name="domains"]').focus();
    });
    document.getElementById("emptyAddCertificate")?.addEventListener("click", () => {
      document.getElementById("addCertificate").click();
    });
  }
  window.SslManager.initializers.push(setupCertificatesPage);
})();
