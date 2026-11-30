# Portfolio Fragility Lab · cierre cuantitativo

## Fase I

Web de referencia: `32476dfbd36860e38b775d1c60e3a06280941705`. Copia local de Python: `263d251cc4f3ea4f38d880a4700a4cce81c92af6`, con los paquetes de autoridad histórica. El tag Python `v0.1.0` referencia el commit de publicación `b3c784b6e4385f40f9240a863c1a5d527cffa8e0`. Las pruebas de Python se ejecutaron sobre una copia aislada. La copia de trabajo original conserva los cambios en curso.

| Autoridad | SHA-256 |
| --- | --- |
| Fixture de conformidad v0.1, Python y web, antes y después | `258ed43a62d88b1f568c0a8bafdbe9f2cc7e7a737a82b8f264bb9a5fa9cb42f6` |
| Metodología 1.0 congelada, paquete Python | `09d0a3aceb87e6dcc63ad19fbbb59c5977cd23901724f3e6a006b14581a54523` |
| Esquema de resultados 1.0 congelado, paquete Python | `59b2e42dbb68d36c27702dc02887db1fb52c04cd527aaaa92fc9fec63795a618` |
| Contrato candidato de métricas observadas, Python y web | `7688d3fa63fb0b81503c0a8c3cdc3bb92858268d50e4c5f6c0a996b7eefcc9ec` |

### Identidad y compatibilidad

El borrador web 0.2 se traduce en una API optativa `pfl-observed-metrics/0.1.0-rc.1`. La numeración corresponde al contrato candidato de salida de métricas y es independiente de las versiones históricas de metodología y de serialización. Los consumidores de la API y CLI Python existentes conservan sus salidas. La web candidata muestra explícitamente esta identidad. Incorporar la nueva salida a un esquema de resultados compartido requeriría ratificación y nueva vinculación de versiones.

Las autoridades Python 1.0 y 1.1 abarcan, respectivamente, dominio de fuentes y elegibilidad de cripto al contado cualificado y una ampliación cualificada de Yahoo para niveles ajustados. Este candidato consume datos de una muestra de retorno total ya cualificada. No habilita adquisición, Yahoo, cripto 24/7, FX ni nuevas bases, calendarios o factores de anualización.

### Resultados y dependencias

| Caso | Web de referencia | Candidato |
| --- | --- | --- |
| 60 % variable, 40 % efectivo. 100 retornos diarios, volatilidad individual 23,9317 % | Covarianza y trayectoria calculables. Riesgo indisponible por correlación degenerada | Volatilidad 14,35902 %. PCR 100 % / 0 %. Diversificación 1. Correlación con efectivo indefinida |
| Todo constante | Comprobación de covarianza y trayectoria. Estado de riesgo agregado indisponible | Volatilidad observada 0. Contribuciones y ratio indefinidos. Correlaciones nulas en la representación, con celdas marcadas como no disponibles |
| Cobertura perfecta | Volatilidad en el umbral y riesgo agregado indisponible | Volatilidad observable; divisiones indefinidas; correlación −1 disponible |
| Convergencia total con efectivo | Estrés bloqueado por falta de una matriz completa | Covarianza del efectivo igual a cero. Se conservan los pesos. Ratio 1 si la volatilidad permite calcularlo |
| Niveles siempre crecientes | La interfaz suprimía la recuperación, pero el resultado legado la codificaba | `NO_DRAWDOWN`. Fechas y duraciones nulas en el contrato candidato |
| Ventana corta de cinco niveles | Trayectoria y drawdown, sin covarianza | Se preserva la disponibilidad individual y se añaden tiempos de recuperación separados |
| Semanal o calendario desconocido | Sin anualizar; conserva trayectoria | Misma política. Python candidato evalúa los mismos cierres declarados, fines de semana y huecos |

La trayectoria mantiene cantidades iniciales. Riesgo y escenarios de covarianza mantienen pesos fijos. La prueba de estrés directa aplica choques de precio; no se combina con volatilidad ni expresa una probabilidad. El contrato retiene el punto de corte absoluto histórico para divisiones de riesgo. La regla de identificación de correlaciones se limita a varianzas exactamente nulas en esta salida nueva. La tolerancia PSD se aplica tras escalar la diagonal, sin proyectar ni regularizar. Los grupos conservan el requisito histórico de una matriz completa, incluida su regla de degeneración y mínimo. Para `NO_DRAWDOWN` se conserva en la serie cualquier residuo aritmético observado dentro de tolerancia, sin inventar fechas.

La web candidata retiene rejillas idénticas. Todavía coexiste con la intersección complete case de la API Python histórica; la API optativa Python recibe una rejilla rectangular ya cualificada, sin intersección ni relleno. Los 60 a 252 retornos, el factor 252 y las ventanas de episodios permanecen vigentes. Los cierres son declarados por el usuario; el motor solo comprueba la coherencia del conjunto. Una serie que no cumple la admisión estadística conserva su trayectoria cuando los niveles disponibles la permiten.

### Evidencia cuantitativa

PCG64, NumPy 1.26.4, semilla 20261130. Se ejecutaron 10.000 portafolios de 1 a 10 dimensiones en cada lenguaje, 1.286 con al menos una posición de varianza cero. Se contrastaron directamente 10.000 salidas de riesgo base, estrés y contrafactual Python/TypeScript. El estrés conservó la simetría exacta. Hubo 724 resultados estresados de volatilidad nula y 48 contrafactuales sin normalización de riesgo. Los 9.276 casos de estrés comparables se ejecutaron contra el archivo exacto del motor previo. La desviación máxima de volatilidad fue 1,05e−15. El máximo cruzado de volatilidad fue 1,61e−15, el de covarianza estresada frente a NumPy 1,33e−15 y el de varianza estresada 1,11e−15. El error del ratio cruzado fue de hasta 4,06e−9, dentro de la tolerancia absoluta más relativa. El error absoluto de PCR aumenta cerca de coberturas singulares, con el signo y el contraste relativo preservados.

Usar el script determinista `scripts/portfolio-fragility-oracle.py` para producir el JSONL. Pasar ese archivo y el motor web previo a `scripts/portfolio-fragility-quantitative.mjs`. En Python, ejecutar `scripts/check_observed_metrics_oracle.py` con `--cross` y pasar su JSONL como cuarto argumento del comparador web. Las 98 pruebas web de PFL, las 155 Python y los ocho fixtures congelados Python pasaron en la validación de Fase I.

## Fase II

Las seis vistas analíticas consumen los mismos datos que sus tablas locales. La capa visual deriva únicamente escalas, índices de dibujo y unidades de presentación. Las exportaciones conservan el orden actual y los valores binario64 de cada tabla, dejan libres los datos indisponibles y neutralizan texto interpretable como fórmulas. No se envían los valores del usuario. Las evidencias de Playwright, axe y Lighthouse corresponden al commit de la revisión visual en GitHub Actions.
