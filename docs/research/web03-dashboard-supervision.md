# WEB-03 · Supervisión de las publicaciones

## Qué mide

La comprobación diaria compara el diario privado de cada productor con las observaciones que sirven los dos idiomas del dashboard. Suscribe el resultado operativo de OFR, amplitud, los cinco flujos ETF, riesgo ajustado y modelos sectoriales. Análisis Cuantitativo conserva su autoridad propia. Se leen su recibo y la cobertura individual de su universo a través de su lector aprobado. La comprobación de sus ejecuciones programadas permanece en su supervisor independiente.

La consulta `GET /api/operations/status` requiere un secreto de inspección específico y un entorno Vercel de producción. Devuelve HTTP 401 ante credenciales incorrectas, 403 fuera de producción, 503 ante configuración incompleta y 200 cuando puede entregar el informe. Un informe disponible puede contener un proceso fallido. El endpoint no ofrece operaciones de escritura, reintento o publicación. La lectura privada usa las credenciales de almacenamiento ya presentes en el servidor. El observador de GitHub recibe únicamente el secreto de lectura del informe.

La lectura de ES y EN visita las dos rutas públicas fijas, sin credenciales ni redirecciones. En cada respuesta busca una sola marca asociada al idioma y al commit desplegado. El dashboard la construye a partir de los objetos de datos con los que renderiza. Contiene fechas económicas, huellas existentes y una proyección de valores para el contraste entre idiomas. Distingue la integridad de la edición y la paridad de los valores mostrados. No acredita por sí sola el origen de mercado. El mecanismo conserva los límites de validación propios de cada fuente.

## Ejecución esperada y evidencia

Se utiliza UTC para las franjas declaradas en `vercel.json`. En Hobby, Vercel puede iniciar el cron en cualquier minuto de la hora especificada, incluso antes de la marca :15. Se registra la demora respecto al final de esa hora. Antes de declarar una ausencia se concede hasta una hora desde el minuto nominal más cinco minutos de ejecución. Una invocación iniciada antes de medianoche puede terminar el día siguiente. Un recibo iniciado después del margen conserva su resultado y los segundos de demora. La fecha esperada de cotización se evalúa por separado. [Ventanas de Vercel Cron](https://vercel.com/docs/cron-jobs/usage-and-pricing)

| Caso | Evaluación |
|---|---|
| Antes de la primera franja supervisada | `PENDING_SOURCE / BEFORE_FIRST_SLOT`. La puesta en marcha no convierte días anteriores en ausencias. |
| Almacén consultable sin registro de ejecución al vencer la franja | `MISSED`. Una consulta fallida al almacén se clasifica por separado como `VERIFICATION_FAILED`. |
| Sólo consta ejecución con credencial válida, sin identificación del cron | `VERIFICATION_FAILED / SCHEDULER_ORIGIN_UNVERIFIED`. Una invocación autenticada con User-Agent del cron acredita esa declaración. La identidad nativa del programador requiere corroboración externa. |
| Reserva vigente o inconclusa | `RUNNING` durante su vigencia y `FAILED / INTERRUPTED` al vencer sin recibo terminal. Se conserva el corte previo. |
| Fecha o huella pública distintas del recibo | `VERIFICATION_FAILED`; una fecha posterior tampoco demuestra la visibilidad de una edición anterior. |
| Divergencia de idioma, corte o valor | `VERIFICATION_FAILED`. Un fallo del lector se distingue de una ausencia de ejecución y de un rechazo de datos. |
| Fuente rechazada o éxito parcial | Se conserva el diagnóstico del productor junto con el estado de cada etapa y de las lecturas. El informe identifica los vehículos afectados cuando el recibo los distingue. |
| Fuente todavía en su ventana | `PENDING_SOURCE`. Cada corte usa el calendario aprobado de su fuente. Una fecha anterior al objetivo se vuelve accionable al vencer el margen operativo aplicable. |
| Incidencia recuperada | Una publicación o comprobación sin cambios, cotejada en los dos idiomas, cierra la incidencia. Una franja pendiente o un proceso en curso la mantienen abierta. |

OFR emplea su retraso declarado de dos días hábiles y una sesión de margen ante la falta de hora de publicación garantizada. Los ETF de cripto siguen el calendario bursátil. Para BTC se utilizan las ventanas TFTC y para ETH la publicación T+1. Los demás flujos reutilizan el margen nocturno hasta la siguiente apertura. Para los productores de cierre se admite la entrega nocturna de una sesión y se distingue un atraso de varias. Los calendarios y cierres anticipados se toman de los componentes ya revisados. Fuera de su periodo aprobado, una excepción de calendario produce un fallo de verificación explícito.

## Monitor independiente y retención

`.github/workflows/dashboard-operations-watch.yml` consulta una vez al día, a las 18:47 UTC. La lectura cubre la segunda sincronización de BTC (10:00 UTC) y la recuperación selectiva asociada a OFR (17:15 UTC), incluido su margen de inicio y ejecución hasta las 18:20 UTC. El informe conserva el identificador, la fecha, la causa y los vehículos de una incidencia que siga abierta en el diario aunque el nuevo ciclo esté en curso o esperando a un proveedor. Un fallo desde la última comprobación puede tardar hasta el siguiente ciclo diario en aparecer. El trabajo lee por HTTPS un único origen y guarda un pequeño estado de incidencias por ejecución durante 30 días. Cada estado conserva las incidencias abiertas. Los recibos duraderos de productores tienen su propia política, descrita en [Recibos operativos](web03-operational-receipts.md).

El monitor compara el estado anterior del mismo workflow y rama antes de emitir una apertura, cambio material o recuperación. El mismo error en días sucesivos mantiene una sola incidencia. Reconoce un control anterior sin artefacto y la ausencia de comprobación durante más de 30 horas, a partir de la próxima lectura disponible. Si los dos sistemas se detuvieran indefinidamente, ninguno produciría una alerta nueva. Los historiales nativos de GitHub Actions y Vercel permiten investigar esa situación.

El canal es el resumen de ejecución de GitHub Actions. Una apertura o cambio material produce aviso y fallo del trabajo. Una recuperación se registra una sola vez en el resumen y en las anotaciones. Los correos que reciba cada usuario dependen de sus preferencias de GitHub. El workflow tiene permisos de lectura de contenido y ejecuciones. No abre incidencias en nombre del usuario ni contacta servicios externos de mensajería.

## Activación y prueba

1. Confirmar el presupuesto existente de ejecuciones, transferencia y Blob del proyecto. Cada control genera una invocación autenticada de Vercel, dos lecturas del dashboard y cinco lecturas de diarios, además de las lecturas de la publicación independiente. Las páginas públicas pueden revalidar sus cachés existentes. El acceso de lectura de modelos sectoriales permanece separado del productor. La supervisión no contrata servicios. El trabajo Linux estándar se ejecuta en un repositorio público. [Facturación de GitHub Actions](https://docs.github.com/en/billing/concepts/product-billing/github-actions)
2. Establecer `OPERATIONS_MONITOR_SINCE` en la fecha UTC ISO del comienzo de la supervisión y configurar `OPERATIONS_READ_SECRET` en Vercel **sólo en producción** y en GitHub para el trabajo autorizado. Este secreto es distinto de `CRON_SECRET` y de los tokens del almacén. Mantener el acceso a su configuración restringido.
3. Tras aprobar el despliegue, integrar el workflow y su lector `scripts/dashboard-operations-watch.py` en la rama predeterminada efectiva. La referencia de auditoría tiene `main` como rama de producción y `vercel-deployment` como predeterminada. Colocar el fichero sólo en `main` no instala su programación en esta configuración. Los ficheros y protocolos de Statistical Levels permanecen independientes. [Eventos programados de GitHub](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule)
4. Habilitar la variable de repositorio `WEB03_MONITOR_ENABLED=true`. Probar manualmente el workflow desde la rama predeterminada, inspeccionar los resultados por proceso y el artefacto `web03-monitor-state`, y corroborar la primera ejecución con evento `schedule`. Una ejecución manual puede verificar el lector. La prueba del disparo automático requiere el evento correspondiente. Desactivar la variable detiene nuevas inspecciones programadas.
5. Ante `MISSED`, contrastar la franja con el historial nativo del programador. Ante un fallo de transporte o cuota revisar primero el recibo y la política del productor. Ante un fallo de identidad, integridad o permisos, conservar el corte y resolver la causa antes de reintentar. El supervisor nunca solicita una nueva adquisición para corregir sus propias lecturas. Si una incidencia cambia durante la revalidación de una caché, la siguiente lectura permite acreditar la recuperación.

Pruebas reproducibles desde la raíz del proyecto:

```sh
node --import ./scripts/trends-test-register.mjs --experimental-strip-types --test lib/operations/supervisor*.test.ts
PYTHONDONTWRITEBYTECODE=1 python3 scripts/test-dashboard-operations-watch.py
```
