# simonecarduccii.github.io

Sito principale di `bohememag.it` (GitHub Pages). Dominio nel file `CNAME`.

- `index.html` — home di bohememag.it: la landing Bohème (indicizzabile, canonical sulla home). Asset in `/assets/` e `/img/`.
- `/opencalls/` — non sta qui: è il repository `opencalls` (sito dei bandi
  e pannello in `/opencalls/admin/`), servito da GitHub Pages sotto questo dominio.
- `landing/` — solo un redirect (noindex) a `/`, per i vecchi link.
- `archivio/home-2026-12-04/` — la home precedente, conservata (noindex, Disallow in `robots.txt`). Tag: `backup-home-2026-12-04`.
- `boheme-vedetta-site/` — rimandi dal vecchio indirizzo
  `simonecarduccii.github.io/boheme-vedetta-site/` a `/opencalls/`.

DNS su OVH: 4 record A di GitHub Pages per `bohememag.it` e CNAME `www`
verso `simonecarduccii.github.io.`; i record della mail restano com'erano.
