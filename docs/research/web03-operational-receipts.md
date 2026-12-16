# Recibos operativos del Dashboard

Cada adquisición programada de OFR, McClellan, flujos, riesgo histórico y modelos sectoriales utiliza un diario privado por proceso. Los recibos describen lo que pudo probar el adaptador financiero. Statistical Levels conserva sus manifiestos, recibos y supervisor independientes.

## Qué queda acreditado

| Campo | Evidencia |
|---|---|
| `runId`, `commit`, `environment` | UUID de ejecución, SHA Git del despliegue y entorno de producción. Una ejecución sin SHA válido se detiene antes de consultar al proveedor. |
| `trigger`, `schedulerClaim`, `scheduledDate` | La ruta comprobó el bearer de cron. El segundo campo registra únicamente si el agente se presentó como Vercel Cron. Quien tenga el mismo secreto puede hacer la misma declaración. Para atribuir una ejecución al programador, el supervisor puede contrastarla con su ventana y con la evidencia de invocación de la plataforma, si está disponible. La fecha del turno corresponde al horario UTC, incluso cuando los procesos de las 23:15 comienzan después de medianoche. |
| `targetSession`, `previousDate`, `effectiveDate`, `source` | Sesión exigible declarada por el productor, observaciones anterior y resultante, fuente registrada. Se diferencia la fecha económica del instante de ejecución. |
| `dataHash`, `sourceRevision` | SHA-256 de los datos según el adaptador y, cuando existe, revisión hexadecimal de la fuente. La huella verifica la identidad de unos bytes. La autenticación y la metodología de la fuente dependen de su protocolo. |
| `stages` | Consulta, adquisición, validación, persistencia, publicación y relectura por el productor. Cada campo distingue evidencia positiva, negativa y desconocida. La visibilidad en páginas ES/EN requiere una lectura de esas páginas. |
| `items` | Evidencias individuales de los cinco vehículos de flujos, cada una con su propio estado, fecha, huella y error. El estado agregado puede ser parcial. |
| `startedAt`, `finishedAt`, `error` | Instantes UTC y categoría cerrada del error. Se excluyen cuerpos de respuesta, cabeceras, claves de acceso y mensajes libres. |
| `receiptPersisted`, `duplicate` | En la respuesta, la primera marca exige que el diario privado haya sido releído. La segunda identifica una solicitud que encontró otra ejecución en curso o un resultado del turno. Para contar ejecuciones se utiliza el UUID. |

`PUBLISHED` exige fecha efectiva, SHA-256 y evidencia positiva de consulta, adquisición, validación, persistencia, publicación y relectura de la edición financiera. `UNCHANGED` exige consulta y validación de la fuente, fecha efectiva, SHA-256, relectura verificada y ausencia de nueva publicación. En flujos, un éxito requiere cinco resultados individuales acreditados y el corte común más antiguo. La recuperación de una incidencia requiere una ejecución posterior que cubra la fecha efectiva y las sesiones exigibles. Una incidencia del turno programado requiere otra ejecución con marca del programador. La visibilidad ES/EN se verifica leyendo las páginas. Las revisiones históricas se identifican con las huellas y el protocolo financiero de cada fuente, incluso al conservar la misma fecha económica.

| HTTP de los productores | Resultado |
|---|---|
| 200 | `PUBLISHED` o `UNCHANGED`. El cliente debe leer el campo de estado. |
| 202 | `RUNNING` o `PENDING_SOURCE`. |
| 503 | `RETAINED`, `PARTIAL`, `FAILED`, `UNAVAILABLE` o `VERIFICATION_FAILED`. El cuerpo describe las fechas utilizables y el resultado del intento. |
| 401 / 403 | Credencial ausente o incorrecta / entorno inhabilitado. Se comprueban antes de acceder al diario y al proveedor. |

`MISSED` lo determina el supervisor tras vencer la ventana y comprobar que el diario es legible. Un almacenamiento inaccesible produce `VERIFICATION_FAILED`. La revisión no fabrica un recibo retrospectivo.

## Durabilidad, concurrencia y retención

La ruta utiliza el Blob **privado existente** de producción. Lee en el origen con representación sin comprimir para obtener un ETag fuerte. La primera creación impide sobrescrituras. Todas las actualizaciones posteriores requieren coincidencia de ETag. Tanto el inicio como la finalización se vuelven a leer. Una instancia sin un inicio confirmado no adquiere datos. Si el servicio de evidencias cae tras la publicación financiera, la respuesta devuelve `VERIFICATION_FAILED` y la comprobación independiente podrá determinar qué edición financiera quedó disponible. En un arranque en frío se verifica la estructura, el productor propietario y el SHA-256 del diario.

Una reserva cubre cinco minutos. Tras su vencimiento, el siguiente intento registra `INTERRUPTED` y conserva el UUID anterior. Una finalización tardía pierde su derecho de cerrar aquella reserva. Las escrituras de datos financieros siguen bajo los controles específicos de cada productor. Hay como máximo cuatro intentos de escritura optimista por transición. Por turno se admite un intento y un único segundo intento para transporte, tiempo agotado, almacenamiento, conflicto, lectura o interrupción, con espera mínima de cinco minutos. En interrupciones vencidas ya transcurrió la espera. La recepción de una nueva solicitud autenticada es necesaria para un segundo intento en el turno. Cuotas, HTTP 429, integridad, metodología y autorización bloquean otra adquisición en ese turno. Las cuotas propias de cada proveedor se aplican además de esos máximos.

El turno de OFR puede efectuar una sola recuperación selectiva de flujos desde las 17:00 UTC hasta antes de las 18:15 UTC. Vercel Hobby admite cualquier minuto de la hora nominal. La ventana incluye también quince minutos de margen posterior por retrasos. OFR, riesgo y sectores atribuyen una llegada a las 17:02 o 23:02 al turno de ese día. Requiere el UUID y los cinco resultados individuales del primer intento autenticado de las 07:00–07:59 UTC de ese día. Tras releer el ETag, el diario confirma que ese UUID continúa siendo el único intento y reserva el segundo. Si falta el primero, continúa en curso, fue manual o ya se completó el segundo, no se vuelven a consultar proveedores. `retryOf` vincula ambas entradas y `retriedItems` identifica las fuentes efectivamente reintentadas. Los datos de los demás vehículos siguen atribuidos al primer UUID. Sólo se consideran demoras de publicación, transporte, tiempo agotado o fallos recuperables de lectura o almacenamiento. Una cuota agotada, un 429, un problema de identidad o autorización y los errores de integridad quedan excluidos. La recuperación de flujos conserva su propio diario y su propio resultado, incluso cuando la adquisición de OFR falla. [Precisión del cron de Vercel](https://vercel.com/docs/cron-jobs/manage-cron-jobs#cron-jobs-accuracy)

Los cinco objetos con nombre fijo guardan 40 ejecuciones recientes por proceso, la última publicación, la última validación satisfactoria, la primera incidencia abierta y ocho parejas incidencia/recuperación. Un retraso normal del proveedor conserva la incidencia anterior hasta un resultado acreditado. El límite duro de cada objeto es de 512.000 bytes. El volumen máximo acumulado de los cinco diarios es de 2.560.000 bytes. Las escrituras reemplazan únicamente esos objetos operativos. Las copias originales financieras y los artefactos de cualificación conservan sus políticas propias.

Una ejecución normal necesita cuatro lecturas y dos escrituras del diario. Una solicitud duplicada que encuentra un turno activo o concluido necesita una lectura. Las contenciones y las lecturas del supervisor consumen operaciones adicionales. La capacidad y el coste efectivo dependen de las cuotas vigentes de la cuenta. Las pruebas utilizan almacenamiento en memoria y transporte simulado. No se presupone que una cuota contratada sea ilimitada. Antes de habilitar en producción debe verificarse que el volumen incremental cabe en la asignación existente.

[ETags y lecturas privadas de Vercel Blob](https://vercel.com/docs/vercel-blob/using-blob-sdk) · [Autenticación y programación de Vercel Cron](https://vercel.com/docs/cron-jobs/manage-cron-jobs)

## Repetición local

Desde el checkout de la candidata, ejecutar:

```sh
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --experimental-strip-types --test lib/operations/journal.test.ts
```

Las pruebas ejercitan concurrencia, caída de almacenamiento durante la adquisición o escritura, reservas abandonadas, reintentos, retención, rechazo de evidencias incompletas, reloj UTC y credenciales aisladas en preview. El cliente de Blob se prueba con respuestas locales, una relectura en frío y ETags fuertes y débiles. La evidencia de un ciclo ejecutado en producción requiere el despliegue autorizado y su turno real.
