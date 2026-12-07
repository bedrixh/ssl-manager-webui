(() => {
  "use strict";
  const { el, txt, plural, getCertificates, getAuthorities, getConfigSettings } = window.SslManager;

  window.SslManager.initializers.push(() => {
    if (!el("homeCertificateCount")) return;
    const certs = getCertificates();
    const auths = getAuthorities();
    const days = getConfigSettings().Daemon.RenewIntervalDays;
    txt("homeCertificateCount", String(certs.length));
    txt("homeCertificateStatus", certs.length ? `${certs.length} uložených konfigurací` : "Zatím žádné certifikáty");
    txt("homeManagedStatus", certs.length ? `Stav: ${plural(certs.length, "certifikát", "certifikátů")}` : "Stav: bez certifikátů");
    txt("homeAuthorityCount", String(auths.length));
    txt("homeAuthorityStatus", auths.length ? "Certifikační autority jsou nastaveny" : "Bez certifikační autority");
    txt("homeRenewInterval", plural(days, "den", "dní"));
    txt("homeExportStatus", auths.length ? "Konfigurace je připravena" : "Konfigurace vyžaduje doplnění");
  });
})();
