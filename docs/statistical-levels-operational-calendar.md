# Actualidad operativa de Análisis cuantitativo

En la web publicada en `16507be01c469bd158a118af5bdddded71b672d6`, las dos rutas calculaban días naturales desde `manifest.generatedAt`. Un archivo generado el 28 de noviembre seguía silenciando la advertencia el 5 de diciembre. El primer aviso correspondía al 6 de diciembre, con independencia de las sesiones perdidas o del instrumento. En producción, el 1 de diciembre a las 23:06 UTC, la marca de BTC correspondía al 28 de noviembre y era intradía. El cierre diario publicado de BTC y el de SPY correspondían al 27.

## Qué fechas se comparan

| Campo | Evidencia y significado |
|---|---|
| Observación publicada | Último cierre diario admitido del instrumento seleccionado, en `asset.dataAuthority.lastCompletedObservation.daily` o su resumen certificado `manifest.summaries[].historicalThroughDate`. La marca actual y los agregados semanales/mensuales tienen sus propios cortes. |
| Última sesión cerrada | Sesión finalizada a la hora UTC de la comprobación, según el calendario del instrumento. |
| Última sesión exigible | Última sesión cerrada antes del disparo de producción cuya ventana de entrega ya venció. Un cierre posterior puede haber llegado anticipadamente. |
| Plazo de publicación | Para una sesión recién cerrada se muestra el fin de su próxima ventana. Cuando ya hay retraso, corresponde a la última sesión exigible. |
| Adquisición y comprobación del proveedor | La hora por activo procede de `FETCHED_AT` en la versión acreditada de `raw-manifest.json`. También constan allí la URL, la primera/última fila y la huella. Una lectura de caché, consulta de GitHub o visita de la web no constituye una comprobación del proveedor. |
| Generación | `GENERATED_AT` es un instante reproducible del generador. El manifiesto declara esa semántica y la ejecución tiene tiempos reales separados. |
| Publicación y actualización válida | El commit de datos se relaciona con el push del productor autorizado, su ejecución y su recibo de relectura. Un trabajo verde que no produce una publicación nueva no cambia la fecha de la última actualización publicada. |

El cálculo operativo lee las fechas y la evidencia ya disponibles. La selección de filas analíticas, las frecuencias y las fórmulas pertenecen al protocolo de generación existente.

## Calendarios y entrega

- Los 38 ETF cotizados en EE. UU. comparten el calendario de sesiones bursátiles estadounidenses, incluidos los ETF de deuda, mercados internacionales y materias primas. El cierre ordinario es a las 16:00 de Nueva York y el cierre anticipado a las 13:00. La zona IANA `America/New_York` resuelve los cambios de hora. La revisión de 2024–2027 incorpora los festivos observados y el cierre excepcional del 9 de enero de 2025. En fechas fuera del período examinado la expectativa se declara sin evaluar. [NYSE, calendario 2024–2026](https://ir.theice.com/press/news-details/2023/NYSE-Group-Announces-2024-2025-and-2026-Holiday-and-Early-Closings-Calendar/default.aspx) · [NYSE, calendario 2026–2028](https://ir.theice.com/press/news-details/2025/NYSE-Group-Announces-2026-2027-and-2028-Holiday-and-Early-Closings-Calendar/) · [Cierre extraordinario de 2025](https://ir.theice.com/press/news-details/2024/The-New-York-Stock-Exchange-Will-Close-Markets-on-January-9-to-Honor-the-Passing-of-Former-President-Jimmy-Carter-on-National-Day-of-Mourning/default.aspx) · [Horarios NYSE](https://www.nyse.com/markets/hours-calendars) · [Nasdaq, Thanksgiving 2026](https://www.nasdaqtrader.com/TraderNews.aspx?id=ETA2026-69) · [Nasdaq 2027](https://www.nasdaq.com/docs/2027-trading-calendar).
- BTCUSD y ETHUSD proceden de las series diarias UTC de Yahoo del universo aprobado. El día D queda completo a las 00:00 UTC de D+1. Los sábados, domingos y festivos tienen observaciones propias. La regla coincide con la frontera `completedDailyRows` y la zona UTC declarada por el proveedor. [Política de barras completas](../lib/statistical-levels/baseline-policy.mjs).
- El productor existente está programado a las **08:30 UTC de martes a sábado**. A esa hora le corresponde el último cierre bursátil previo y, para cripto, el día UTC anterior. Las sesiones cripto del fin de semana entran en la siguiente adquisición prevista, el martes. Una comprobación no exige las observaciones de una sesión bursátil todavía abierta.
- El plazo de entrega de cada lote candidato es **20:30 UTC** del día programado. La ventana se dimensionó con las 30 ejecuciones programadas anteriores al incidente (20-oct a 28-nov de 2026). Hubo 25 éxitos; el más tardío terminó a las 19:45:06 UTC. El plazo deja margen para colas del programador, el trabajo presupuestado a 30 minutos y la caché de descubrimiento de 10 minutos. Es una convención de supervisión de este productor, separada del horario del mercado y de cualquier promesa de Yahoo o GitHub. Revisar la distribución de tiempos cuando cambien el calendario, la frecuencia, el proveedor o la infraestructura. [Trabajo programado](../.github/workflows/update-statistical-levels.yml) · [Ejecución exitosa más tardía de la muestra](https://github.com/luiguiHerrera/Luiguiherrera-web/actions/runs/45471730718).

| Estado | Interpretación |
|---|---|
| Actualizado | El cierre diario validado llega a la sesión cerrada más reciente. |
| Pendiente | Hay una nueva sesión cerrada y el instrumento cubre ya todas las sesiones exigibles. Aún hay plazo de entrega para la nueva sesión. |
| Retrasado | El último cierre validado es anterior a una sesión cuyo plazo venció. Un nuevo plazo pendiente no tapa una deuda anterior. |
| Corte conservado | Hay un cierre válido y evidencia positiva de incidencia posterior en el productor o de lectura. La mera edad del archivo no acredita ese fallo. |
| No disponible | No se recibió un cierre utilizable o su fecha contradice la fecha de comprobación o el calendario revisado. |
| Sin evaluar | Falta una definición revisada de calendario o un instante válido de comprobación. El cierre acreditado puede seguir consultándose. |

## Comprobación independiente del calendario

Las pruebas contrastan las **1.004 sesiones** y horas UTC de cierre entre 2024 y 2027 frente al calendario XNYS de `exchange_calendars==4.11.3`. La referencia independiente incluye el cambio de hora, las medias sesiones y los cierres adicionales. La cadena canónica contiene una marca ISO UTC por cierre en orden cronológico con salto de línea final. Su SHA-256 es `a0cd2175356f8624d7ffbfdd6f63017f67874eb4dd5f0654032456334dd9b372`.

```python
import hashlib
import exchange_calendars as xc

calendar = xc.get_calendar("XNYS", start="2024-01-01", end="2027-12-31")
closes = "".join(t.strftime("%Y-%m-%dT%H:%M:%SZ\n") for t in calendar.schedule["close"])
print(len(calendar.schedule), hashlib.sha256(closes.encode()).hexdigest())
```

La expectativa posterior a un nuevo anuncio del mercado debe contrastarse con el boletín correspondiente antes de ampliar el rango. Para reproducir las comprobaciones del consumidor desde la raíz, ejecutar `node --test lib/statistical-levels/operational-freshness.test.ts`.
