// Struttura dei contenuti editabili per bohememag.it (sezione Bohème).
// Ogni sezione punta ai file reali del repository simonecarduccii/simonecarduccii.github.io.
(function (root) {
  "use strict";

  const STRUTTURA = [
    {
      id: "landing",
      title: "Landing Bohème",
      page: "landing/index.html",
      note: "Pagina di rimando della landing Bohème (landing/index.html). Salvando si aggiorna il file su main.",
      files: [
        {
          path: "landing/index.html",
          label: "Pagina landing (landing/index.html)",
          kind: "html",
          fields: ["title", "canonical", "refreshUrl", "bodyText"],
        },
      ],
    },
    {
      id: "vedetta",
      title: "Bohème Vedetta",
      page: "boheme-vedetta-site/index.html",
      note: "Rimandi dal vecchio indirizzo boheme-vedetta-site/ verso /opencalls/.",
      files: [
        {
          path: "boheme-vedetta-site/index.html",
          label: "Rimando pubblico (boheme-vedetta-site/index.html)",
          kind: "html",
          fields: ["title", "canonical", "refreshUrl", "bodyText"],
        },
        {
          path: "boheme-vedetta-site/admin/index.html",
          label: "Rimando pannello admin (boheme-vedetta-site/admin/index.html)",
          kind: "html",
          fields: ["title", "canonical", "refreshUrl", "bodyText"],
        },
      ],
    },
    {
      id: "archivio",
      title: "Archivio",
      page: "archivio/home-2026-12-04/index.html",
      note: "Snapshot archiviati della home provvisoria (archivio/home-2026-12-04/) e relative note.",
      files: [
        {
          path: "archivio/home-2026-12-04/index.html",
          label: "Snapshot home 2026-12-04 (index.html)",
          kind: "html",
          fields: ["title", "description", "h1"],
        },
        {
          path: "archivio/home-2026-12-04/LEGGIMI.md",
          label: "Note archivio (LEGGIMI.md)",
          kind: "markdown",
        },
      ],
    },
  ];

  root.STRUTTURA = STRUTTURA;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = { STRUTTURA };
  }
})(typeof window !== "undefined" ? window : globalThis);
