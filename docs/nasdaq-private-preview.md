# Nasdaq · edición web privada 0.11 (18-12-2026)

Integración local en la candidata web. Los dos HTML aprobados quedan fuera de Git y de `public/` mientras no estén resueltos los derechos sobre los resultados y la difusión del código. El adaptador solo sirve esas versiones exactas (SHA-256 fijado), en desarrollo y por loopback. No cambia cifras, interacción, aspecto, navegación pública, sitemap ni CSP global. Solo adapta el enlace de idioma entre ambas rutas. Sin archivo, si no coincide el hash o en modo producción, devuelve 404. No habilitar el servidor de desarrollo mediante túneles, proxies ni en una interfaz externa.

Desde el worktree de esta rama, usando el expediente final del Mac:

```sh
export NASDAQ_PRIVATE_PREVIEW_DIR="$HOME/Developer/Personal/Presence/Previews/Cien-acciones-v01/Final-web-2026-12-18-v0.11"
npm run dev -- --webpack --hostname 127.0.0.1 --port 48219
```

- Español: http://127.0.0.1:48219/investigacion/cien-acciones-nasdaq
- Inglés: http://127.0.0.1:48219/en/research/one-hundred-nasdaq-shares

Antes de publicar: confirmar permiso para difundir agregados, revisar disponibilidad y derechos de los cinco extractos de código y sus enlaces, e integrar explícitamente la edición pública en la navegación bilingüe y SEO. No copiar el expediente privado a `public/` ni a una rama remota. El original y su manifiesto `SHA256SUMS` se conservan intactos en el expediente final.
