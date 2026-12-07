(() => {
  "use strict";
  const { CERTIFICATES_KEY, el, sameName, getAuthorities, getAuthority, getCertificates, getConfigSettings, saveJson, fillFields, fillSelect, cloneTemplate, showToast } = window.SslManager;

  function certificateFromCard(card) {
    const raw = Object.fromEntries(new FormData(card));
    return {
      id: card.dataset.certificateId,
      name: (raw.name || "").trim(),
      path: (raw.path || "").trim(),
      organization: (raw.organization || "").trim(),
      email: (raw.email || "").trim(),
      authority: (raw.authority || "").trim(),
      domains: (raw.domains || "").split("\n").map((s) => s.trim()).filter(Boolean),
      ips: (raw.ips || "").split(",").map((s) => s.trim()).filter(Boolean),
      validDays: Number(raw.validDays),
      renewThresholdDays: Number(raw.renewThresholdDays),
      cliFields: JSON.parse(card.dataset.cliFields || "{}"),
    };
  }

  function saveCertificates() {
    const certs = Array.from(document.querySelectorAll(".certificate-editor"))
      .filter((c) => c.dataset.saved === "true")
      .map(certificateFromCard)
      .filter((c) => c.name);
    saveJson(CERTIFICATES_KEY, certs);
  }

  function createCertificateCard(cert, saved = true) {
    const card = cloneTemplate("certificateCardTemplate");
    card.dataset.certificateId = cert.id;
    card.dataset.saved = String(saved);
    card.dataset.cliFields = JSON.stringify(cert.cliFields || {});
    const defs = getConfigSettings().CertificatesDefaults;
    fillFields(card, {
      ...cert,
      domains: cert.domains.join("\n"),
      ips: (cert.ips || []).join(", "),
      organization: cert.organization || defs.OrganizationName,
      email: cert.email || defs.Email,
      validDays: cert.validDays || defs.ValidDays,
      renewThresholdDays: cert.renewThresholdDays || defs.RenewThresholdDays,
    });
    card.querySelector("header h2").textContent = cert.name;
    fillSelect(card.querySelector('[name="authority"]'), getAuthorities().map((a) => a.name), cert.authority);
    return card;
  }

  window.SslManager.initializers.push(() => {
    const grid = el("certificateGrid");
    if (!grid) return;

    grid.replaceChildren(...getCertificates().map((item) => createCertificateCard(item)));
    const emptyState = el("emptyCertificates");
    const emptyTitle = el("emptyCertificatesTitle");
    const emptyText = el("emptyCertificatesText");
    const emptyAddButton = el("emptyAddCertificate");
    const search = el("certificateSearch");
    const toolbar = search?.closest(".table-toolbar");
    const countLabel = el("certificateCount");

    function updateEmptyState() {
      const cards = Array.from(grid.querySelectorAll(".certificate-editor"));
      const query = search?.value.trim().toLocaleLowerCase("cs-CZ") || "";
      let visible = 0;
      for (const card of cards) {
        const c = certificateFromCard(card);
        const text = [c.name, c.path, c.organization, c.email, c.authority, ...c.domains, ...c.ips]
          .join(" ").toLocaleLowerCase("cs-CZ");
        card.hidden = !text.includes(query);
        if (!card.hidden) visible += 1;
      }
      grid.hidden = visible === 0;
      emptyState.hidden = visible > 0;
      if (cards.length > 0 && query) {
        emptyTitle.textContent = "Nic nenalezeno";
        emptyText.textContent = `Hledanému výrazu „${search.value.trim()}“ neodpovídá žádný certifikát.`;
        emptyAddButton.hidden = true;
      } else {
        emptyTitle.textContent = "Žádné certifikáty";
        emptyText.textContent = "Zatím nemáte nastavený žádný certifikát. Přidejte první konfiguraci pro službu nebo doménu.";
        emptyAddButton.hidden = false;
      }
      if (toolbar) toolbar.hidden = cards.length === 0;
      countLabel.textContent = query
        ? `${visible}/${cards.length} CERTIFIKÁTŮ`
        : `${cards.length} ${cards.length === 1 ? "CERTIFIKÁT" : "CERTIFIKÁTŮ"}`;
    }

    updateEmptyState();
    search?.addEventListener("input", updateEmptyState);

    grid.addEventListener("click", (event) => {
      const saveButton = event.target.closest(".save-certificate");
      const deleteButton = event.target.closest(".delete-certificate");
      if (saveButton) {
        const card = saveButton.closest(".certificate-editor");
        if (!card.reportValidity()) return;
        const cert = certificateFromCard(card);
        if (!cert.domains.length && !cert.ips.length) return showToast("Zadejte alespoň jednu DNS doménu nebo IP adresu.");
        if (!getAuthorities().some((a) => a.name === cert.authority)) return showToast("Vyberte existující certifikační autoritu.");
        const dupSaved = getCertificates().some((i) => i.id !== cert.id && sameName(i.name, cert.name));
        const dupCard = Array.from(grid.querySelectorAll(".certificate-editor"))
          .some((i) => i !== card && sameName(i.querySelector('[name="name"]').value, cert.name));
        if (dupSaved || dupCard) return showToast("Certifikát s tímto názvem již existuje.");
        card.querySelector("header h2").textContent = cert.name;
        card.dataset.saved = "true";
        saveCertificates();
        updateEmptyState();
        showToast(`Certifikát „${cert.name}“ byl uložen.`);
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

    el("addCertificate")?.addEventListener("click", () => {
      const defs = getConfigSettings().CertificatesDefaults;
      const authority = getAuthorities().find((a) => a.name === defs.CACertName) || getAuthority();
      if (!authority) return showToast("Nejprve přidejte certifikační autoritu.");
      const name = window.prompt("Zadejte název nového certifikátu:", "novy-certifikat")?.trim();
      if (!name) return;
      const card = createCertificateCard({
        id: `certificate-${Date.now()}`,
        name,
        domains: [],
        ips: [],
        path: "/etc/ssl/",
        organization: defs.OrganizationName,
        email: defs.Email,
        validDays: defs.ValidDays,
        renewThresholdDays: defs.RenewThresholdDays,
        authority: authority.name,
      }, false);
      grid.appendChild(card);
      updateEmptyState();
      card.querySelector('[name="domains"]').focus();
    });
    el("emptyAddCertificate")?.addEventListener("click", () => el("addCertificate").click());
  });
})();
