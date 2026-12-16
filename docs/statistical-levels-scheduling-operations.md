# Operación del productor de Análisis cuantitativo

## Reconstrucción del 1 de diciembre de 2026

A las 23:08:24 UTC, la API de GitHub devolvió cero ejecuciones del productor creadas el 1 de diciembre en `vercel-deployment`. Una segunda consulta con el monitor candidato a las 23:12:52 UTC devolvió `NO_RUN_REGISTERED`. El último productor observado fue el del sábado 28 de noviembre. La última edición del workflow en la rama operativa fue el 23 de octubre. La rama predeterminada de GitHub y la única rama admitida por el productor coincidían. El workflow estaba activo. El mismo archivo en el commit web `16507be01c469bd158a118af5bdddded71b672d6` y el commit de datos `d5aab59a96b45805fa2a8f9239886ea2992c6fd7` tenía SHA-256 `d5220a27d2110ee8024a144b3ae32867f8262f58e8fa74e6923f3277abae4017`.

La ausencia observable ocurrió antes de la adquisición. No hay un job del 1 de diciembre del que deducir una denegación OIDC, una respuesta de Yahoo, una avería de S3 o una causa interna del programador. GitHub documenta que los eventos programados pueden retrasarse o perderse. En las 29 ejecuciones programadas de la muestra la diferencia entre el cron de 08:30 UTC y la creación osciló entre 4 h 18 min 13 s y 11 h 04 min 57 s, con mediana de 7 h 53 min 40 s. Hubo además una ejecución manual. El 1 de diciembre fue el único día programado sin ejecución visible desde la fecha de la muestra más antigua, el 21 de octubre. [Eventos programados de GitHub](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule)

Una consulta adicional del repositorio completo tampoco registró eventos programados el 1 de diciembre al corte. La página oficial de estado identificó incidentes en notificaciones, descargas de releases y Copilot durante ese día. Su incidente público de Actions del 29 de noviembre terminó a las 03:48 UTC. Estas observaciones no determinan el motivo interno de la ausencia. [Historial de GitHub](https://www.githubstatus.com/history)

Las fechas siguientes están en UTC. «Recibo listado» indica la presencia del artefacto específico del intento. La verificación de su contenido, de SHA y de versiones de S3 se detalla en [la evidencia de publicación](research/web01-publication-evidence.md).

| Día | Creación | Fin del job | Origen | Resultado | Recibo listado | Ejecución |
|---|---|---|---|---|---|---|
| 2026-11-28 | 17:01:20 | 17:11:39 | Programada | Éxito | Sí | [46168231488](https://github.com/luiguiHerrera/Luiguiherrera-web/actions/runs/46168231488) |
| 2026-11-27 | 18:18:23 | 18:26:05 | Programada | Éxito | Sí | [46048459391](https://github.com/luiguiHerrera/Luiguiherrera-web/actions/runs/46048459391) |
| 2026-11-26 | 18:30:40 | 18:38:57 | Programada | Éxito | Sí | [45876497120](https://github.com/luiguiHerrera/Luiguiherrera-web/actions/runs/45876497120) |
| 2026-11-25 | 18:42:58 | 18:53:03 | Programada | Éxito | Sí | [45677956128](https://github.com/luiguiHerrera/Luiguiherrera-web/actions/runs/45677956128) |
| 2026-11-24 | 19:34:57 | 19:45:05 | Programada | Éxito | Sí | [45471730718](https://github.com/luiguiHerrera/Luiguiherrera-web/actions/runs/45471730718) |
| 2026-11-21 | 19:45:07 | 19:54:27 | Manual | Éxito | Sí | [44942599945](https://github.com/luiguiHerrera/Luiguiherrera-web/actions/runs/44942599945) |
| 2026-11-21 | 16:15:18 | 16:15:32 | Programada | Rechazo previo al proveedor | No | [44923556340](https://github.com/luiguiHerrera/Luiguiherrera-web/actions/runs/44923556340) |
| 2026-11-20 | 17:03:17 | 17:03:23 | Programada | Rechazo previo al proveedor | No | [44779493488](https://github.com/luiguiHerrera/Luiguiherrera-web/actions/runs/44779493488) |
| 2026-11-19 | 17:28:24 | 17:28:38 | Programada | Rechazo previo al proveedor | No | [44577538022](https://github.com/luiguiHerrera/Luiguiherrera-web/actions/runs/44577538022) |
| 2026-11-18 | 17:22:59 | 17:23:07 | Programada | Rechazo previo al proveedor | No | [44358048081](https://github.com/luiguiHerrera/Luiguiherrera-web/actions/runs/44358048081) |
| 2026-11-17 | 17:42:48 | 17:52:31 | Programada | Éxito | Sí | [44139982306](https://github.com/luiguiHerrera/Luiguiherrera-web/actions/runs/44139982306) |
| 2026-11-14 | 15:13:25 | 15:23:14 | Programada | Éxito | Sí | [43609007522](https://github.com/luiguiHerrera/Luiguiherrera-web/actions/runs/43609007522) |
| 2026-11-13 | 16:34:53 | 16:43:05 | Programada | Éxito | Sí | [43464140675](https://github.com/luiguiHerrera/Luiguiherrera-web/actions/runs/43464140675) |
| 2026-11-12 | 16:55:02 | 17:03:23 | Programada | Éxito | Sí | [43263837338](https://github.com/luiguiHerrera/Luiguiherrera-web/actions/runs/43263837338) |
| 2026-11-11 | 16:23:40 | 16:32:39 | Programada | Éxito | Sí | [43057879146](https://github.com/luiguiHerrera/Luiguiherrera-web/actions/runs/43057879146) |
| 2026-11-10 | 16:29:17 | 16:39:40 | Programada | Éxito | Sí | [42855010570](https://github.com/luiguiHerrera/Luiguiherrera-web/actions/runs/42855010570) |
| 2026-11-07 | 14:57:49 | 15:08:10 | Programada | Éxito | Sí | [42384037687](https://github.com/luiguiHerrera/Luiguiherrera-web/actions/runs/42384037687) |
| 2026-11-06 | 16:03:08 | 16:13:55 | Programada | Éxito | Sí | [42248726014](https://github.com/luiguiHerrera/Luiguiherrera-web/actions/runs/42248726014) |
| 2026-11-05 | 16:35:07 | 16:46:40 | Programada | Éxito | Sí | [42065945106](https://github.com/luiguiHerrera/Luiguiherrera-web/actions/runs/42065945106) |
| 2026-11-04 | 16:26:13 | 16:36:12 | Programada | Éxito | Sí | [41867193263](https://github.com/luiguiHerrera/Luiguiherrera-web/actions/runs/41867193263) |
| 2026-11-03 | 16:21:55 | 16:32:57 | Programada | Éxito | Sí | [41673434155](https://github.com/luiguiHerrera/Luiguiherrera-web/actions/runs/41673434155) |
| 2026-10-31 | 14:37:04 | 14:45:17 | Programada | Éxito | Sí | [41210967516](https://github.com/luiguiHerrera/Luiguiherrera-web/actions/runs/41210967516) |
| 2026-10-30 | 15:08:10 | 15:17:14 | Programada | Éxito | Sí | [41077882357](https://github.com/luiguiHerrera/Luiguiherrera-web/actions/runs/41077882357) |
| 2026-10-29 | 15:19:17 | 15:27:13 | Programada | Éxito | Sí | [40900352494](https://github.com/luiguiHerrera/Luiguiherrera-web/actions/runs/40900352494) |
| 2026-10-28 | 15:14:23 | 15:23:29 | Programada | Éxito | Sí | [40713913078](https://github.com/luiguiHerrera/Luiguiherrera-web/actions/runs/40713913078) |
| 2026-10-27 | 14:43:30 | 14:52:39 | Programada | Éxito | Sí | [40523871205](https://github.com/luiguiHerrera/Luiguiherrera-web/actions/runs/40523871205) |
| 2026-10-24 | 12:48:13 | 12:57:34 | Programada | Éxito | Sí | [40095440838](https://github.com/luiguiHerrera/Luiguiherrera-web/actions/runs/40095440838) |
| 2026-10-23 | 13:38:15 | 13:48:17 | Programada | Fallo en push atómico | No | [39962859195](https://github.com/luiguiHerrera/Luiguiherrera-web/actions/runs/39962859195) |
| 2026-10-22 | 13:56:29 | 14:06:10 | Programada | Éxito | Sí | [39791362129](https://github.com/luiguiHerrera/Luiguiherrera-web/actions/runs/39791362129) |
| 2026-10-21 | 13:58:38 | 14:09:39 | Programada | Éxito | Sí | [39612716788](https://github.com/luiguiHerrera/Luiguiherrera-web/actions/runs/39612716788) |

## Horarios y autenticación

| Componente | Reloj UTC | Responsabilidad |
|---|---|---|
| Productor GitHub | Mar–sáb 08:30 | Disparo principal vigente |
| Segunda entrega candidata de GitHub | Mar–sáb 12:17 | Recupera la omisión de uno de los eventos mediante la misma admisión diaria |
| Fecha exigible al lector | Mar–sáb 20:30 | Margen operativo contrastado con la cohorte de 30 ejecuciones y caché del lector |
| Monitor Vercel candidato | Mar–sáb 21:37 | Comprueba de forma independiente el último día exigible y sus 40 observaciones |

El grupo de concurrencia global serializa ambos intentos y conserva el que está en curso. Cada adquisición pasa por la selección diaria condicional de S3. En una segunda entrega, una publicación ya vinculada produce un NOOP, un archivo sellado válido puede reutilizarse y una selección incompleta provoca un rechazo. El bloqueo diario incluye la fecha UTC de ejecución real. Si los eventos se encolan con la misma punta y el primero publica, el control de fuente puede rechazar al segundo por haber avanzado la rama. El monitor conserva la identidad del intento fallido y reconoce la publicación válida del mismo día cuando ya cubre las 40 sesiones exigibles. Un intento posterior a medianoche no constituye evidencia retroactiva del día anterior. GitHub puede demorar ambos eventos. Se conserva la cadencia mar–sáb del universo. Las expectativas específicas de los dos criptoactivos y de los 38 instrumentos bursátiles figuran en [el calendario operativo](statistical-levels-operational-calendar.md).

Para poner en servicio la candidata hay que revisar separadamente la web y el productor en `vercel-deployment`. La revisión operativa de la rama del productor comienza en `8f48e96481bf3f8cda7fc3b3a281019544ff7674`, con padre `d5aab59a96b45805fa2a8f9239886ea2992c6fd7`. Si la rama predeterminada recibe entretanto otra publicación válida, aplicar el cambio operativo sobre la nueva punta, volver a comparar el diff y repetir los controles. Un push forzado invalidaría esta protección.

El SHA del productor candidato es `6ef88a8462268e95584daaece71ffbdac9dbefb5`. El control operativo de solo lectura ejecutó 80 pruebas sobre ese SHA. El artefacto `sl-producer-operational-checks-6ef88a8462268e95584daaece71ffbdac9dbefb5` incluye el TAP y el SHA, con digest de archivo `0e16232cd683834adde56fd9997a1d03a80f86a739da95a34274b9b5ad04ac41`. También se verificaron las 22 pruebas de aislamiento y admisión diaria. El control de seguridad original detuvo la primera candidata en el lock antiguo de la rama del productor. La última candidata usa para sus dos copias de cross-spawn el mismo 7.1.0 y las mismas integridades ya publicadas en la web. El verificador original dio `PASS_ATTESTED`, con cero alertas altas o críticas. [Pruebas del productor](https://github.com/luiguiHerrera/Luiguiherrera-web/actions/runs/46768400330) · [CI compartida](https://github.com/luiguiHerrera/Luiguiherrera-web/actions/runs/46768400188)

La adquisición conserva `contents: write` para el push atómico e `id-token: write` para la sesión temporal AWS con audiencia STS y el sujeto exacto de `refs/heads/vercel-deployment`. El preflight comprueba repositorio, rama, SHA y estado de preparación. El monitor web utiliza el `CRON_SECRET` existente solo para autenticar la invocación interna y realiza GET públicos a GitHub. Carece de acceso a AWS, al proveedor, a GitHub Actions de escritura y al mecanismo de publicación.

## Supervisión y recuperación

El monitor cuenta los runs del ID inmutable 306145344 para la fecha y rama autorizadas. Comprueba el repositorio de origen, los resultados y la integridad del índice paginado. Contrasta el identificador de un run satisfactorio con el commit que realmente sirve el lector y examina las 40 fechas diarias admisibles del manifiesto. El índice público identifica el evento programado, aunque no distingue cuál de los dos cron nominales lo originó. Una recuperación manual válida conserva el indicador de ausencia de evento programado. La verificación del recibo S3 completo sigue perteneciendo al protocolo de publicación independiente.

| Estado del monitor | Actuación |
|---|---|
| NO_RUN_REGISTERED | Revisar el índice por fecha. Si ambos eventos siguen ausentes, el operador puede solicitar una recuperación autorizada. |
| PRODUCER_IN_PROGRESS | Consultar la ejecución en curso y volver a comprobar su resolución antes de despachar otra. |
| PRODUCER_UNSUCCESSFUL | Identificar el primer paso fallido. Conservar el último corte válido. |
| NO_NEW_PUBLICATION_VERIFIED | Comparar el resultado diario y el recibo del intento con el SHA servido. Un NOOP no emite una nueva publicación. |
| PUBLICATION_READ_FAILED | Investigar la lectura y la caché del consumidor. Identificar cuál es la autoridad retenida. |
| PREVIOUS_CUT_RETAINED | Inspeccionar el fallo posterior al último corte auténtico. |
| OBSERVATIONS_INCOMPLETE | Revisar los instrumentos afectados y las sesiones exigibles antes de promover otro corte. |
| PUBLICATION_VISIBLE | El commit servido está vinculado a un run satisfactorio del día y las fechas individuales exigibles están cubiertas. |
| Errores HTTP, índice incompleto o fallo de comprobación | Repetir la consulta de lectura. Una consulta fallida no demuestra la ausencia de ejecución. |

El endpoint devuelve 200 con evidencia de éxito, 503 en caso de incidencia y 401 ante invocaciones sin autorización. Solo registra el día y la categoría del problema en los logs de la función. Vercel no reintenta automáticamente un cron fallido. El proyecto tenía cuatro cron y la candidata añadiría uno. Los cron están incluidos en las tarifas publicadas de Vercel y comparten la cuota de funciones del proyecto. La frecuencia de esta comprobación cabe en el límite de una invocación diaria por cron de Hobby, con hora de ejecución aproximada. No se contrató ningún servicio. Vercel activa el cron exclusivamente en producción. [Límites y precios](https://vercel.com/docs/cron-jobs/usage-and-pricing) · [Operación y tiempos](https://vercel.com/docs/cron-jobs/manage-cron-jobs)

Comprobaciones del operador, desde una cuenta ya autorizada, para el incidente del 1 de diciembre. Cambiar el día para un incidente posterior.

```sh
gh api repos/luiguiHerrera/Luiguiherrera-web --jq '.default_branch'
gh api repos/luiguiHerrera/Luiguiherrera-web/actions/workflows/306145344 --jq '{id,path,state}'
gh api 'repos/luiguiHerrera/Luiguiherrera-web/actions/workflows/306145344/runs?branch=vercel-deployment&created=2026-12-01..2026-12-01&per_page=100' --jq '{total_count,runs:[.workflow_runs[] | {id,event,status,conclusion,head_sha,created_at}]}'
gh api repos/luiguiHerrera/Luiguiherrera-web/git/ref/heads/vercel-deployment --jq '.object.sha'
```

Por cada run, inspeccionar su job, el primer paso fallido, el artefacto de resultado diario y la vinculación del recibo con el commit visible. Confirmar que no hay una ejecución en curso antes de un rescate. Cuando se requiera intervención y el operador la autorice, la vía existente es la siguiente.

```sh
gh workflow run update-statistical-levels.yml --repo luiguiHerrera/Luiguiherrera-web --ref vercel-deployment
```

El rescate utiliza el archivo sellado si resulta aplicable, verifica la fuente exacta y pasa por las mismas restricciones. No se ejecutó como parte de esta auditoría. Una selección parcial ya registrada exige conservar el corte anterior y esperar una nueva selección diaria válida. La recuperación no autoriza a eliminar objetos, manipular marcadores, regenerar recibos ni reiniciar esa fecha con otro conjunto de datos. Para cerrar la incidencia hay que cotejar la observación individual de los 40 instrumentos, el recibo y la fecha efectiva que se sirven en ambos idiomas.

## Alcance de las cualificaciones históricas

El verificador histórico `scripts/statistical-levels-ci/admission.py` compara hashes de sujetos congelados. Tanto `16507be0` como el productor previamente publicado `d5aab59a` ya devolvían `OUTSIDE_REGISTERED_NATIVE_LINEAGE` al solicitar esa cualificación histórica; el control editorial está limitado a rutas específicas. El archivo `workflow-freeze.json` protege la autoridad de release. La admisión diaria activa y el productor se vinculan al SHA exacto y los bytes sellados. La candidata conserva las reglas, el sujeto OIDC y los contratos independientes. Su verificación operativa no emite una nueva cualificación histórica.
