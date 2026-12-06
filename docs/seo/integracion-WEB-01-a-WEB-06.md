# Expediente de integración · WEB-01 a WEB-06

La candidata para revisión está en `integration/web06-seo-20261206`. El commit que contiene este expediente identifica el árbol de cierre. Su padre inmediato es `ef92651ee1058425d53e874cce82fe81a25745ce`. Toda la cualificación intensiva de WEB-06 se realizó en loopback. La publicación y su aceptación operativa requieren autorización posterior.

## Identidad e inventario acumulado

| Hito | Revisión o evidencia | Cambios y riesgo que sigue abierto |
|---|---|---|
| WEB-01 | [Lector](../statistical-levels-web01-reader.md) y [recibo de publicación](../research/web01-publication-evidence.md) | Vinculación de los datos de Statistical Levels con la edición, su procedencia y el archivo duradero. El productor mantiene su rama y sus permisos independientes. |
| WEB-02 | `e6cb4320b003059fd66dbacfe8ce3341c6f495a9`, integración de la PR 11 | Dashboard bilingüe, Stress OFR, amplitud, riesgo, participación y flujos. El límite del historial local es esta integración. El expediente citado conserva la evidencia anterior. [PR 11](https://github.com/luiguiHerrera/Luiguiherrera-web/pull/11) |
| WEB-03 | `1c5fa007` → `30ff6238` | Admisión, supervisión y verificación de recibos de los productores de mercado. Los proveedores pueden publicar en fechas distintas. Cada módulo conserva su corte y su estado. [Inventario operativo](../research/web03-inventory-20261202.md) |
| WEB-03.1 | `112c1ddd` → `51d59c2600803f02fa2f1d80c948ab61d4e88986` | Reducción de lecturas Blob repetidas, cabeceras estáticas para rutas habituales y trabajo limitado del proxy. El presupuesto se verificará con la mezcla real de tráfico. |
| WEB-04 | `9f71265` → `5f08fd0` → `9b70ab7` | Retirada del motor y workflows exclusivos de Regime V2. Se preservaron adaptadores públicos y el generador offline sellado de Statistical Levels. El cierre de AWS del 4 de diciembre documenta la retirada del bucket y los dos roles exclusivos. El archivo de investigación autorizado contiene evidencia derivada. |
| Investigación y Recursos | `49cd69b` → `5334cc7` → `2e8b0d05` | Edición ES/EN de El fantasma de una anomalía, cabecera compartida y qtomdecay 0.4.0 en Stata. Un único ZIP para el estudio y el catálogo. Se cotejó de nuevo su huella. |
| WEB-05 | `ae070839` → `ef92651e` | Endurecimiento por documento, privacidad de las herramientas financieras, admisión de productores y trazabilidad. Persisten el inline cualificado de las páginas Next y el aviso transitivo de uuid con su análisis de alcanzabilidad. [Matriz de seguridad y pruebas](../security/WEB-05.md) |
| WEB-06 | Hijo directo de `ef92651e` | Canónicas, sitemap, navegación inicial, correspondencias históricas ES/EN, autoría y enlaces de recursos científicos. [Informe](WEB-06.md) · [Inventario](inventario.tsv) |

El tramo base local comprende 43 commits contando ambos extremos, desde `e6cb4320` hasta `ef92651e`. Se cotejó la integración de WEB-02 en el repositorio de GitHub. Para reproducir la cadena completa disponible, ejecutar `git log --reverse --format='%H %P %s' e6cb4320^..HEAD` en un clon con el historial completo. En el worktree superficial, usar `git log --reverse --format='%H %P %s' HEAD`. Las verificaciones de ascendencia incluyen la cabecera aprobada, la incorporación del ZIP, WEB-04 y los dos commits de WEB-05. Las ramas anteriores conservan sus identificadores.

## Automatizaciones

| Automatización | Estado que acredita esta revisión | Pendiente operativo |
|---|---|---|
| Capital flows | Cron Vercel diario a las 07:00 UTC. Ruta y productor conservados. | Vincular diario y corte para cada activo con ES/EN. |
| OFR FSI | Cron diario a las 17:15 UTC. Lectura, reserva y supervisión conservadas. | Verificar el recibo, fecha de observación y tratamiento de la recuperación de flujos cuando proceda. |
| McClellan | Cron diario a las 23:00 UTC. | Comprobar fecha de mercado y recibo de amplitud. |
| Riesgo y curva VX | Cron diario a las 23:15 UTC. | Contrastar los diarios de riesgo, curva, corte conservado y fecha pública. |
| statistical-levels-watch | Cron martes–sábado a las 21:37 UTC. Supervisor de lectura. | Verificar su observación tras el ciclo real del productor. |
| Statistical Levels en GitHub | El workflow está activo. La ejecución programada `47547246086` del 5 de diciembre tiene recibo de publicación, vinculado al commit de datos `7da026f4e8498a94310a2219c91380595bc3be19`. El siguiente schedule `47566606209` terminó con NOOP y cero adquisiciones. | La entrega del commit a través de la web pública sigue sin verificarse durante el 402. |
| Regime V2 | Los workflows antiguos shadow y probe constan como disabled_manually en GitHub. El árbol candidato no declara ninguno. La última ejecución shadow visible falló el 3 de diciembre y precede a la retirada. | Conservar el retiro al integrar o revertir. |
| Supervisión del dashboard en GitHub | La candidata declara 18:47 UTC y condiciona el job a WEB03_MONITOR_ENABLED. Los demás workflows de cualificación, CI, publicación y pruebas conservan sus disparadores. | El archivo candidato acredita la configuración, no la ejecución alojada de una versión aún inédita. |

Los cinco crons de Vercel, los 14 archivos de workflows y el proxy son idénticos a WEB-05. La rama operativa independiente determina el calendario efectivo del productor de Statistical Levels. [Recibo y ejecución de publicación](https://github.com/luiguiHerrera/Luiguiherrera-web/actions/runs/47547246086) · [Ejecución posterior](https://github.com/luiguiHerrera/Luiguiherrera-web/actions/runs/47566606209) · [Configuración de cron](../../vercel.json)

## Presupuesto e impacto

| Recurso | Referencia WEB-03.1 mantenida | Evidencia WEB-06 |
|---|---:|---|
| CPU habitual / con reservas | 134,65 / 167,29 min por mes | Dos builds independientes, ocho rutas y siete rondas calientes alternas por árbol. |
| Objetivo habitual / límite de planificación Hobby | 150 / 240 min por mes | El presupuesto es una proyección. La facturación real requiere una ventana alojada. |
| Operaciones Blob simples / avanzadas | 7.116 / 1.605 por mes | Sin cambios en claves, productores, revalidación ni calendario. |
| Escrituras financieras por visita | 0 | Los cambios operan en metadatos y presentación. Los productores y sus controles mantienen el código cualificado. |

En loopback las medianas de CPU por lote fueron 172,16 ms en WEB-05 y 170,30 ms en WEB-06, con intervalos 160,49–224,07 y 146,31–209,37 ms. Las medianas de tiempo transcurrido fueron 150 y 147 ms. Las ocho respuestas sumaron 2.440.074 y 2.480.895 bytes de cuerpo sin compresión, un incremento de 40.821 bytes (1,67 %). Las cabeceras CSP de ese lote sumaron 2.196 bytes en ambos árboles. La cabecera de navegación en el HTML inicial y las señales de idioma forman parte del cuerpo que se entrega. Las variaciones locales no permiten pronosticar ahorro de CPU facturada ni estimar transferencia mensual sin el tráfico observado.

Ambos manifiestos conservan 103 entradas prerenderizadas y cuatro patrones dinámicos. Los manifiestos de middleware y configuración de funciones coinciden byte a byte. Los cambios no añaden dependencias del sitio, consultas financieras, scripts analíticos ni cookies. El servidor de pruebas bloqueó la salida de las lecturas preexistentes y trabajó sin credenciales.

## Publicación y rollback

1. Tras autorización y recuperación efectiva del servicio, registrar la revisión y el despliegue que realmente atienden el dominio. Conservar su identidad y un árbol de recuperación comprobado posterior a la retirada de Regime V2.
2. Comparar la punta vigente de integración y de la rama de publicación con la candidata. Revisar cualquier divergencia y preservar las correcciones pendientes, la rama de datos y la retirada. Preparar una integración revisable por el flujo habitual y volver a ejecutar los controles sobre el árbol resultante si cambia.
3. Publicar solo el árbol autorizado. Registrar SHA, identificador del despliegue, horas UTC y primer GET ordinario de las dos portadas. Si una comprobación falla, detener la promoción o iniciar el rollback aprobado y conservar los recibos de diagnóstico.
4. Si el fallo se limita a WEB-06, una reversión del commit de WEB-06 sobre la rama de aplicación restaura el comportamiento de WEB-05 y conserva WEB-04. Verificar ascendencia y regresiones. Un despliegue alternativo solo es elegible si acredita el mismo requisito y compatibilidad con los formatos de publicación en uso. El antiguo despliegue WEB-02 antecede a la retirada y queda excluido como destino de rollback.
5. Conservar las ediciones financieras ya publicadas, su inmutabilidad, IAM/OIDC compartidos y los estados de workflows. El rollback de aplicación no restaura el bucket o los roles retirados ni ejecuta productores. La autorización de publicación, promoción y rollback alojados es independiente del cierre local.

## Lista única posterior a la publicación

- **Servicio y CDN.** Con GET ordinario, registrar UTC, HTTP, tipo, contenido y x-vercel-error para www, redirección desde el dominio raíz, ES/EN, dos estados públicos, un 404 y una descarga. Comprobar TLS, HSTS, CSP aplicada, cache-control, Vary, X-Robots-Tag y Link en páginas, API y auxiliares a través del CDN.
- **Navegación y datos.** Contrastar idioma, hidratación, enlaces de autor, equivalencias históricas, menús, entradas financieras, gráficos y cortes visibles ES/EN. Confirmar la huella única del ZIP y una exportación real PDF/CSV/TXT. Seleccionar una página representativa por plantilla para comprobar el HTML entregado a Google.
- **Calendario y recibos.** Observar los siguientes ciclos genuinos de flujos, OFR, McClellan, riesgo, watchdog y Statistical Levels. Vincular ejecución, decisión de admisión, digest, fecha de sesión y edición pública. Verificar permisos efectivos de lectura, escritura, OIDC e IAM. Confirmar la ausencia de nuevos schedules, escrituras o recursos exclusivos de Regime V2.
- **Google.** Cuando el árbol autorizado esté efectivamente público, comprobar que robots.txt apunta al sitemap HTTPS www que devuelve las 96 URL esperadas, y contrastar canónicas y alternantes. Preparar el reenvío del sitemap y la inspección selectiva de portada, índices de investigación ES/EN, ambas ediciones del estudio y Recursos. Ejecutar el envío o la solicitud de indexación solo bajo autorización. Revisar la lectura posterior de Google, canónicas seleccionadas, coberturas 4xx y datos estructurados. Medir a 7 y 28 días desde la recuperación y volver a cotejar los periodos de 90 días por idioma. Anotar si CrUX sigue sin muestra suficiente.
- **Presupuesto.** En Usage, registrar equipo, ventana, límites y lecturas reales de CPU, Blob simple y avanzado, transferencia de Blob, origen y CDN. Comprobar que los lectores públicos mantienen cero escrituras y que la mezcla real de tráfico respeta la proyección. Reabrir un incidente únicamente con una observación nueva acreditada.
