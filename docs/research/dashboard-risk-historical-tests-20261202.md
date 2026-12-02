# WEB-02 · Pruebas históricas de riesgo

## Reproducción del 2 de diciembre de 2026

| Prueba | Referencia e incidencia | Contrato comprobado |
|---|---|---|
| `lib/dashboard/sector-failure-handling.test.mjs` | Al aplicar la prueba de octubre al código de producción `5ff1f03c`, diez casos terminan antes de sus aserciones. El cargador VM interpreta `node:crypto`, `server-only` y `@vercel/blob` como nombres de ficheros TSX. El centinela de transporte exterior pasa. En `11a20116` se reproduce el fallo de resolución. | Once casos originales pasan en el árbol histórico. La atribución de datos de cada módulo, la integridad de las once series, la lectura en frío y los fallos de fuente/almacén tienen controles actuales. |
| `lib/dashboard/vix-presentation.test.mjs` | El mismo cargador falla al construir el dashboard con `node:crypto`, antes de registrar la matriz de presentación. La ejecución conjunta en ambas referencias muestra 1 pase y 11 fallos. | Las 49 pruebas originales pasan en el árbol histórico. La suite vigente verifica el HTML real de portada/dashboard ES/EN, VIX no finito o sin fecha, dirección del momentum, cambios a 1/5/21 sesiones, umbral de 252 cierres del percentil e independencia de VX. |

La prueba sectorial original exige que caduque la publicación tras siete días, que varias peticiones produzcan adquisiciones independientes y que las páginas presenten el régimen integrado y la ruta semanal dinámica. La web actual conserva la última edición válida con su fecha, comparte una captura de mercado y utiliza las superficies aprobadas en noviembre. La prueba VIX comparaba además el HTML de entonces y la revisión `975a82fdd34068bd844ac3cda8a162e16e921f18`. Estos contratos históricos se reproducen en su revisión correspondiente.

### Repetir las 60 pruebas originales

Desde un checkout con las dependencias de la candidata instaladas y los objetos Git de ambas revisiones, ejecutar en Bash:

```bash
set -euo pipefail
historical=5ab0ee3792925bd07e9387878bfe9c83cefdb9d0
for suite in sector-failure-handling vix-presentation; do
  file="lib/dashboard/${suite}.test.mjs"
  test "$(git rev-parse "$historical:$file")" = "$(git rev-parse "HEAD:$file")"
done
test_tree=$(mktemp -d)
git archive "$historical" app components lib package.json | tar -xf - -C "$test_tree"
ln -s "$PWD/node_modules" "$test_tree/node_modules"
git_objects=$(git rev-parse --absolute-git-dir)
(cd "$test_tree" && GIT_DIR="$git_objects" node --test --test-reporter=tap \
  lib/dashboard/sector-failure-handling.test.mjs lib/dashboard/vix-presentation.test.mjs)
```

El control de identidad comprueba los blobs originales `fd2ec37c9d9b0c08e141e5913751e5f9be4bec63` y `1075c7c83c4020704a079b9a4d3c9fd71fc4bcc7`, respectivamente. React 19.0.0, Next 16.4.6 y TypeScript 5.6.3 coinciden en ambas revisiones. El replay registró 60 pases, cero fallos, cero omisiones y cero intentos de transporte exterior.

## Defecto financiero detrás del fallo del cargador

Se construyeron once series sintéticas con 100 sesiones bursátiles comunes que terminaban el 25 de noviembre. Se alteró únicamente la fecha del modelo, del módulo o de la rotación. En producción y en la primera candidata, el validador admitía metadatos incompatibles con los once cierres. Incluso podía persistir el 1 de diciembre como fecha del modelo en una adquisición simulada el 27 de noviembre. El corte real conservado del 25 de noviembre coincide con la evidencia disponible. El ensayo demuestra el defecto de admisión con entradas alteradas.

Ahora la fecha económica del modelo, el módulo y la rotación debe identificar inequívocamente la fecha común de los once cierres. Se rechazan fechas faltantes, imposibles, ambiguas y discordantes tanto al admitir como al leer. El respaldo publicado sólo se puede utilizar desde su fecha económica. Si un archivo antiguo tiene su huella íntegra y se identifica este defecto específico, se reserva el intento diario por ETag. Una adquisición completa puede sustituirlo. Un fallo preserva la instantánea, la fecha original y su huella; las demás instancias respetan la reserva. Un archivo con una huella rota mantiene la protección existente.

### Controles vigentes

| Obligación | Pruebas ejecutables |
|---|---|
| Identidad, integridad de las once series y error de fuente | `adapters/sector-etfs.test.ts`, `adapters/sector-data-core.test.ts` |
| Frío sin respaldo, corte conservado, fecha inconsistente, archivo corrupto, cuota y recuperación | `sector-retention.test.ts` |
| Independencia del sector frente a la captura común y coherencia de portada por idioma | `shared-market-snapshot.test.mjs`, `home-dashboard-consistency.test.mjs` |
| Fórmulas y disponibilidad de métricas, fecha y estado comunicados en ES/EN | `risk-models.test.ts`, `quant-risk-presentation.test.ts`, `risk-overview.test.ts` |
| Contrato de VIX en HTML | `vix-observation-view.test.mjs`, con verificación adicional de tres mutaciones deliberadas |

Los cuatro nuevos casos sectoriales fallan en la candidata previa y pasan con la corrección. La validación incluye archivo vacío, modelo cuyo respaldo todavía era futuro, fallo tras una publicación válida, lectura en frío de un archivo heredado, fallo temporal y sustitución posterior por once cierres admisibles.

```bash
node --import ./scripts/trends-test-register.mjs --experimental-test-module-mocks \
  --experimental-strip-types --test --test-reporter=tap \
  lib/dashboard/adapters/sector-{etfs,data-core}.test.ts \
  lib/dashboard/{sector-retention,risk-models,quant-risk-presentation,risk-overview}.test.ts \
  lib/dashboard/{shared-market-snapshot,home-dashboard-consistency,vix-observation-view}.test.mjs
```
