# WEB-06 · SEO, enlaces y navegación

Candidata local del 6 de diciembre de 2026. La rama `integration/web06-seo-20261206` parte de `ef92651ee1058425d53e874cce82fe81a25745ce`. El registro de producción y las métricas privadas de Search Console acompañan la entrega al propietario.

## Inventario y descubrimiento

El rastreador cruzó 74 archivos de página o endpoint con los manifiestos de App Router y prerenderizado, el sitemap y los archivos públicos. Después recorrió el grafo desde la portada ES, incluyendo el enlace a EN, y comprobó los fragmentos. Las 96 páginas indexables son alcanzables desde la portada en HTML de servidor. Sus 96 títulos y sus 96 descripciones son únicos. Se comprobaron 48 pares recíprocos en HTML, cabecera Link y sitemap, con x-default en ES. La búsqueda de enlaces de un idioma a páginas del otro encontró únicamente las equivalencias de idioma en las páginas indexables. Los enlaces a documentos históricos conservan su propio idioma.

| Clasificación | Entradas |
|---|---:|
| Páginas públicas indexables | 96 |
| Descargas, HTML alternativos y documentos de texto | 90 |
| Otros archivos públicos, incluidas imágenes y tipografías | 72 |
| Redirecciones permanentes, incluidos alias obsoletos | 14 |
| Endpoints operativos | 9 |
| Patrones internos, rutas de desarrollo y previews | 15 |
| Metadatos de descubrimiento e imágenes OG generadas | 4 |
| **Total** | **300** |

Los alias desembocan en el destino en un salto. Seis previews del dashboard devuelven 200 con noindex y la preview de flujos ETH devuelve 404 en el build de producción. Las dos URL sintéticas inexistentes, ES y EN, devolvieron 404. La tabla identifica los patrones y endpoints examinados por manifiesto sin invocarlos. Los archivos auxiliares descargables y los formatos alternativos de informes se comprueban por separado de las páginas editoriales. El sitemap carece de entradas de Regime V2. [Inventario de rutas, cabeceras, destinos y huellas](inventario.tsv)

## Defectos y correcciones

| Componente | Evidencia previa | Cambio y verificación |
|---|---|---|
| Índices de investigación ES/EN | El HTML declaraba el índice y la cabecera canónica señalaba TD3 | Los dos canales identifican el índice en cada idioma. TD3 conserva sus dos páginas. |
| Informes históricos y actual | Veinte páginas diferían entre HTML y sitemap en la relación de idioma. La edición y el índice EN se confundían en el marcado | Las diez ediciones tienen una correspondencia única. Cabeceras estáticas, selector, sitemap y metadatos la comparten. Las dos colecciones son independientes de las veinte páginas de artículo. Las fechas proceden de cada edición. |
| Descubrimiento y duplicados | El sitemap generaba fechas de modificación a partir del instante de compilación. Dos redirecciones editoriales eran temporales | El sitemap usa fechas respaldadas por la publicación, omite fechas desconocidas y conserva los 96 destinos. Los dos alias devuelven 308. Las variantes de seguimiento ensayadas conservan la canónica sin parámetros. Los .md y .ics alternativos EN y la API llevan X-Robots-Tag noindex. |
| Navegación sin hidratar | La navegación compartida podía quedar oculta por la espera de los parámetros del selector | El HTML inicial contiene la cabecera y enlaces de idioma utilizables. Solo el selector espera los parámetros para conservar la consulta durante la navegación. Se mantiene la cabecera aprobada. |
| Semántica y accesibilidad | Las páginas de informes anidaban un main editorial en el main de la web | Cada página indexable tiene un main y un h1 visible en el HTML servido. En Statistical Levels el flujo de React incluye el reemplazo oculto del estado de carga. El inventario distingue contenido visible y fragmentos ocultos, y las pruebas de navegador examinan el resultado. |
| Fuentes y autoría | Dos enlaces con rótulo de dashboard de una traducción histórica abrían la portada ES. El repositorio TD3 había cambiado de nombre | La edición inglesa dirige al dashboard EN y el proyecto enlaza con su repositorio actual. La firma de los informes dirige al perfil del autor en el idioma de la edición. Se preservaron el texto histórico y las descargas originales. |
| Recursos e investigación | El recorrido de retorno al catálogo no seleccionaba Stata. El paquete carecía de identificación propia en datos estructurados del catálogo | La investigación vuelve a Recursos en la pestaña adecuada. SoftwareSourceCode identifica qtomdecay 0.4.0, Stata y Python, enlazado con el TechArticle. Ambas secciones usan un solo ZIP. llms.txt incluye el estudio y los destinos canónicos. |

El archivo de replicación pesa 231.446 bytes y su SHA-256 es `67032752e6707d0ec9e7bdc071b54284012ad11f34c5ffe0e7ddd4a47cc779cd`. Los 162 archivos servidos de public coincidieron byte por byte con el árbol candidato. Los diez informes conservan 40 exportaciones deterministas. Tres informes históricos todavía citan el alias /niveles-estadisticos en su contenido original. Su 308 lleva directamente a la página ES de Statistical Levels.

La revisión de identidad contrastó las firmas, el perfil ES/EN y las entidades Person, Article, TechArticle y SoftwareSourceCode. El perfil en ambos idiomas distingue al doctorando y enumera formación y experiencia con la misma identidad. Procedencia, código, fecha de corte y materiales reproducibles permiten al lector examinar las afirmaciones. La comprobación de coherencia editorial no certifica títulos profesionales ante una institución. En el marcado se conservaron los hechos presentes en la web. [Contenido fiable y autoría](https://developers.google.com/search/docs/fundamentals/creating-helpful-content) · [Páginas multilingües](https://developers.google.com/search/docs/specialty/international/localized-versions) · [Canónicas](https://developers.google.com/search/docs/crawling-indexing/consolidate-duplicate-urls)

## Enlaces externos

Se probaron los destinos individualmente por host mediante HEAD, con límites de tiempo y sin rastrear las webs de terceros. En el listado final hay 507 URL distintas. Dieron 200 en HEAD 260 y 202 una. Ocho devolvieron redirección. Un servidor de TradingView rechazó HEAD con 405 y una lectura GET limitada confirmó 200. Persistieron 112 respuestas 403, 5 respuestas 401, 16 respuestas 429, 3 respuestas 503, una 999 y 100 consultas sin respuesta. Ningún destino devolvió 404 o 410 en la muestra. Estas lecturas no acreditan el contenido de destinos restringidos o agotados. Se conservan las referencias originales. [Resultado individual de enlaces](enlaces-externos.tsv)

## Validación de la candidata

- Compilación efectiva de producción en Next 16.4.6 con Turbopack, 124 páginas generadas incluyendo rutas internas. TypeScript pasó. ESLint terminó con cero errores y 26 avisos. Turbopack mantuvo un aviso de trazado de archivos en el script histórico de flujos SP500.
- Validación editorial de diez informes, dos snapshots históricos, TD3 y TOM ES/EN. SEO pasó en 96 páginas. El rastreador de manifiestos, archivos, enlaces y metadatos terminó con cero incidencias. La regresión de informes y admisión simulada de productores pasó 27 pruebas.
- La reproducción financiera sectorial comparó nueve escenarios sintéticos de once instrumentos en la base y la candidata. EWMA y GARCH coincidieron entre árboles. El mayor error frente al oráculo decimal independiente fue 3,41 × 10⁻¹⁴ puntos porcentuales, con tolerancia 10⁻¹⁰ y cero consultas reales. El control de qtomdecay verificó dos conjuntos de 14 archivos congelados cada uno. El de 13F conservó su estado histórico de cobertura parcial.
- En la compilación local se analizaron los bloques JSON-LD, títulos, descripciones, lang, Open Graph, Twitter Cards, canónica, idioma y robots de todas las páginas indexables. La lectura de datos estructurados comprueba sintaxis, entidades y hechos del contenido. Google decide la presentación efectiva.
- Lighthouse 13.5.0, navegación local de la portada con Brave en ambas modalidades. En móvil dio 98 en rendimiento y 100 en accesibilidad, buenas prácticas y SEO. En escritorio dio 100 en las cuatro. Móvil registró FCP 907 ms, LCP 2.386 ms, TBT 2 ms y CLS 0. Escritorio registró 247 ms, 541 ms, 0 ms y 0. Estas dos observaciones de laboratorio complementan el informe real de Core Web Vitals.

## Recorridos de navegador

Brave con Chromium 158, Firefox 161 y Safari 27.2 ejecutaron ES y EN en ventanas de contenido de 390 y 1.350 píxeles. Las doce combinaciones pasaron la navegación a Recursos, el menú móvil cuando correspondía, las pestañas de Stata con teclado, la huella del ZIP, la tabla y los bytes del CSV, el retorno a la investigación mediante el historial y la equivalencia del informe de julio. Se comprobó el encabezado visible de Statistical Levels, la desaparición de su estado de carga y la presencia de 58 controles tras cargar la vista. Los doce recorridos validaron el dashboard y las cinco herramientas financieras, con título, idioma, controles y pie de página. En Recursos/Stata hubo cero infracciones de las reglas axe WCAG A/AA seleccionadas y cero píxeles de desbordamiento horizontal en las doce vistas. La lectura y la identidad de todos los archivos descargables también se verificaron contra el servidor directo.

Para fijar exactamente ambos anchos en los tres navegadores nativos se usó un observador efímero en loopback. Solo sus respuestas de prueba permitían el marco del mismo origen y omitían la caché. Next sirvió la política real con frame-ancestors 'none' y X-Frame-Options DENY en el puerto de entrega. La prueba de encuadre y los resultados de Lighthouse son comprobaciones distintas. Los lectores de informes se probaron también como navegación de página completa. Se reutilizaron las pruebas de WEB-05 para la privacidad y los bytes de la exportación TXT, cuyos componentes no cambiaron. [Resultados por motor, datos de Lighthouse, CPU y oráculo](evidencia-local.json)

## Reproducción

Usar instalaciones de dependencias del lockfile, un entorno sin credenciales y un directorio de trabajo temporal para resultados. Compilar y servir en 127.0.0.1 con la barrera de red de WEB-03 activa. La preview entregada usa el puerto 48607. Los lectores operan con las reservas locales y los fallos simulados de proveedor. Las secuencias siguientes presuponen que la compilación aislada ya está servida.

```sh
python3 scripts/qa-web06/crawl.py http://127.0.0.1:48607 /tmp/web06-crawl.json
npm run validate:seo
npm run validate:editorial
npm run reports:check
npm run check:tom-decay
npm run check:trends-13f
npm run lint
node_modules/.bin/tsc --noEmit
```

El rastreador requiere Beautiful Soup 4 únicamente en la máquina de pruebas. El recorrido Playwright admite cinco argumentos, directorio de herramientas de prueba, motor, ejecutable, origen local y JSON de salida. Los resultados de la sesión nativa, el protocolo de las mediciones y la lista única de comprobaciones alojadas se complementan con el expediente de integración. [Rastreador](../../scripts/qa-web06/crawl.py) · [Recorrido de navegación](../../scripts/qa-web06/navigation.mjs) · [Expediente acumulado](integracion-WEB-01-a-WEB-06.md)
