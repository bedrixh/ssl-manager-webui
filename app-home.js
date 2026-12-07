(() => {
  "use strict";
  const { getCertificates, getAuthorities, getConfigSettings, buildConfiguration, validateConfiguration } = window.SslManager;

  function setupHomePage() {
    const certificateCount = document.getElementById("homeCertificateCount");
    if (!certificateCount) return;
    const certificates = getCertificates();
    const authorities = getAuthorities();
    const settings = getConfigSettings();
    certificateCount.textContent = String(certificates.length);
    document.getElementById("homeCertificateStatus").textContent = certificates.length
      ? `${certificates.length} uložených konfigurací`
      : "Zatím žádné certifikáty";
    document.getElementById("homeManagedStatus").textContent = certificates.length
      ? `Stav: ${certificates.length} ${certificates.length === 1 ? "certifikát" : "certifikátů"}`
      : "Stav: bez certifikátů";
    document.getElementById("homeAuthorityCount").textContent = String(authorities.length);
    document.getElementById("homeAuthorityStatus").textContent = authorities.length
      ? "Certifikační autority jsou nastaveny"
      : "Bez certifikační autority";
    document.getElementById("homeRenewInterval").textContent =
      `${settings.Daemon.RenewIntervalDays} ${settings.Daemon.RenewIntervalDays === 1 ? "den" : "dní"}`;
    document.getElementById("homeExportStatus").textContent =
      validateConfiguration(buildConfiguration()) ? "Konfigurace vyžaduje doplnění" : "Konfigurace je připravena";
  }
  window.SslManager.initializers.push(setupHomePage);
})();
