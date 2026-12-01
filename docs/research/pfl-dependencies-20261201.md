# Dependencias compartidas de la web

Auditoría del 1 de diciembre de 2026 del árbol exacto de `bdc280e17a2dc251bab820186057326ce6999898`. El informe anterior citaba 11 entradas moderadas. Al consultar de nuevo el registro, el mismo lockfile produjo 22 entradas moderadas, correspondientes a cuatro avisos y sus dependientes. npm contabiliza también paquetes que heredan un aviso. El árbol revisado da dos entradas moderadas, ambas del mismo aviso, cero altas y cero críticas. La consulta con `--omit=dev` también da dos. La base de avisos del registro puede cambiar entre ejecuciones.

| Aviso | Dependencia directa e indirecta | Uso y cambio de resolución |
|---|---|---|
| GHSA-w5vr-8v7q-w6rv | `baseline-browser-mapping` transitiva, también instalada en producción. Afecta a Next y a la cadena de Browserslist, Babel, Autoprefixer y React Hooks. | Resuelta de 2.10.44 a 2.11.41. Los flujos de entrada de PFL no pasan consultas del bróker al selector de navegadores. |
| GHSA-rj75-hqrm-r3gf | `postcss-selector-parser` transitiva de desarrollo, asociada a PostCSS Nested y Tailwind. | Resuelta de 6.1.4 a 6.1.6. Procesa los selectores de la compilación. |
| GHSA-g3hv-75wg-m249 | La copia transitiva de `minimatch` en la herramienta de desarrollo `typescript-eslint`. Afecta al parser, plugin, type-utils, typescript-estree, utils y eslint-config-next. | Actualización compatible de la familia 8.65.0 a 8.74.0. El parser ya declara la nueva rama de minimatch y resuelve 11.0.10. Las otras copias 3.x y 5.x están fuera del intervalo del aviso. |
| GHSA-w5hq-g745-h8pq | `exceljs@4.4.0` directa de producción y su dependencia `uuid@8.3.2`. | Pendiente. Afecta a v3/v5/v6 con un búfer proporcionado. En el código instalado de ExcelJS encontramos llamadas a v4 sin búfer. PFL no importa ExcelJS. Otras herramientas del sitio sí lo usan. La última versión pública de ExcelJS examinada exige uuid 8.x. npm propone retroceder a ExcelJS 3.4.0. Esa opción y forzar uuid fuera del rango declarado cambiarían una dependencia compartida sin garantía de compatibilidad. |

Las otras entradas afectadas en el árbol original eran dependientes sin aviso propio. De desarrollo, `@babel/core`, `@babel/helper-compilation-targets`, `@babel/helper-module-transforms`, `browserslist`, `update-browserslist-db`, `eslint-plugin-react-hooks` y `postcss-nested` son transitivas. `autoprefixer`, `tailwindcss` y `eslint-config-next` son directas de desarrollo. `next` es directa de producción. Las dos entradas que permanecen abiertas corresponden a uuid y ExcelJS.

El cambio solo modifica el lockfile. Las pruebas del sitio, el verificador de dependencias de CI y los protocolos independientes conservan su configuración. Para reproducir el inventario, ejecutar `npm ci`, `npm audit --json`, `npm audit --omit=dev --json` y `npm ls uuid minimatch baseline-browser-mapping postcss-selector-parser --all` en la revisión indicada.

[Baseline Browser Mapping](https://github.com/advisories/GHSA-w5vr-8v7q-w6rv) · [PostCSS](https://github.com/advisories/GHSA-rj75-hqrm-r3gf) · [minimatch](https://github.com/advisories/GHSA-g3hv-75wg-m249) · [uuid](https://github.com/advisories/GHSA-w5hq-g745-h8pq)


## Revisión sobre la base de producción ff0debce

El 1 de diciembre se repitió la auditoría con el árbol completo y con el de producción. Hay dos entradas moderadas (ExcelJS y su dependencia uuid) asociadas al mismo aviso. El árbol de PFL no usa ExcelJS; en el código instalado de esa biblioteca las llamadas encontradas corresponden a uuid v4 sin búfer. La revisión de cierre conserva el lockfile y no fuerza una actualización fuera del rango declarado. El trabajo Chromium archiva ambos informes de npm del commit de entrega. Una base de avisos cambiante puede producir cifras diferentes en otra fecha.
