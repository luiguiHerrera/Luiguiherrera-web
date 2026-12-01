# Candidata a cierre funcional de históricos de PFL

Base de comparación en producción: `37c82588e5b9858005136c0564623a23bf21f197`. El SHA de la candidata, los resultados y las capturas quedan asociados a la ejecución de GitHub Actions correspondiente. La referencia Python sigue siendo `35284e9a5d59489e2bc449bccd98f91c52695598`. Las pruebas de cuenta emplean archivos de prueba. La aceptación con extractos auténticos corresponde al titular.

| Incidencia | Reproducción anterior | Solución | Evidencia verificable | Estado en la candidata |
|---|---|---|---|---|
| A03, histórico multidivisa | Para una cuenta EUR y SPY USD, el formulario rechazó niveles EUR y guardó niveles USD que Riesgo bloqueó. | Se conserva la cotización original y se documenta la denominación de los niveles. Se admite una conversión del proveedor con metodología identificada o una conversión local con tipos directos o inversos y marcas simultáneas. | [Reproducción ES/EN sobre producción](https://github.com/luiguiHerrera/Luiguiherrera-web/actions/runs/46727457125), [perfil y pruebas Decimal](pfl-historical-fx.md). | Implementada. Un tipo ausente, posterior o sin origen mantiene bloqueado el cálculo. |
| A04, fuentes combinadas | Tras cargar ETFIQ, el asistente de AAPL desapareció en ambos idiomas. El motor de importación rechazó AAPL aun cuando el archivo era admisible por separado. | Se elige una fuente por posición. La tabla distingue capital admitido, capital pendiente, fechas comunes y retornos utilizados. Un horizonte común exige elección explícita y conserva los huecos interiores. | [Registro y pruebas con los bytes reales](../../lib/portfolio-fragility/history-registry.test.ts), [recorrido completo en navegador](../../scripts/portfolio-fragility-browser-history.mjs), [guía del usuario](pfl-guided-history.md). | Implementada. En la cartera 50/30/20, SPY y GLD cubren el 80 %; AAPL necesita su propia fuente. |

## Disponibilidad histórica

- El paquete distribuible comprende **SPY, GLD, TLT, EWJ y FXI**, en USD. Cada serie tiene 731 valoraciones del 2 de enero de 2024 al 30 de noviembre de 2026. La edición adquirida el 1 de diciembre solo puede entrar en un cálculo compatible con esa fecha de disponibilidad. [Manifiesto de entrega](../../lib/portfolio-fragility/etfiq-release.json) · [Admisión del proveedor](pfl-etfiq-public-edition.md).
- **QQQ sigue bajo revisión**. La fuente registra 27 coincidencias en 28 cierres. La magnitud, la fecha de la excepción y su efecto diario necesitan evidencia del mismo tipo de cierre. La [inspección de ventanas](pfl-etfiq-window-survey-20261201.json) documenta sesiones a 5, 10 y 20 años, y las crisis de 2007–2009, 2020 y 2022. También incluye los sondeos de XLK, VEA, BND y DBC. Esos intervalos y cotizaciones adicionales conservan su estado de investigación.
- La [actualización de universo fijo](../../.github/workflows/pfl-etfiq-candidate.yml) prepara una candidata fuera del sitio. Conserva la última edición válida ante cambios de derechos, revisiones históricas, series incompletas o documentación insuficiente sobre SPY. El 1 de diciembre se volvieron a adquirir los seis originales y se contrastaron 4.386 niveles con la edición previa, sin revisiones. [Derechos, operación y retención](pfl-etfiq-maintenance.md) · [Recibo de adquisición](pfl-etfiq-maintenance-live-20261201.json).
- **BTC/ETH al contado y carteras mixtas** tienen una [propuesta metodológica inactiva](pfl-mixed-clock-proposal.md), con [experimento sintético reproducible](pfl-mixed-clock-study-SYNTHETIC.json). El perfil observado `pfl-observed-metrics/0.1.0-rc.1` conserva su condición de candidato. Las bases, el motor, los umbrales de tolerancia y las ventanas de replay anteriores mantienen sus referencias.

## Verificación y privacidad

La ejecución cuantitativa archiva las huellas de fixtures, semillas y tolerancias, 10.000 comparaciones Python/TypeScript frente al oráculo NumPy y el motor anterior, el oráculo contable, los 20.000 escenarios Decimal de la conciliación por clases y de precisión monetaria, los resultados de mutación y el nuevo oráculo FX.

Los trabajos de navegador generan capturas, CSV de prueba y JSON por motor para ambos idiomas y cinco resoluciones. Las pruebas inspeccionan peticiones, almacenamiento, navegación por teclado y resultados numéricos. El trabajo Chromium adjunta las cuatro mediciones de Lighthouse y las dos auditorías de dependencias. Los doce recorridos protegidos comprueban cabecera, ruta e idioma de las demás herramientas en ambas versiones. El trabajo cuantitativo de Statistical Levels conserva su propio ámbito de ejecución.

El auditor de dependencias registra dos entradas moderadas de la misma cadena `exceljs → uuid`. El código de PFL no usa esa biblioteca. El informe de producción se conserva en `npm-audit-production.json`. [Análisis de la dependencia compartida](pfl-dependencies-20261201.md).

## Prueba personal con IBKR

1. Abre la candidata en el ordenador y selecciona **Importar desde mi bróker**. Descarga la hoja privada desde las instrucciones de importación y ábrela localmente.
2. Importa tu Activity Statement CSV en el laboratorio. Compara los controles con el extracto en tu equipo. Una revisión de capital parcial debe quedar identificada como tal. Si falta una sección, utiliza el estado correspondiente de la hoja.
3. Revisa las correspondencias históricas y las fechas con el mismo criterio. Usa **Finalizar sesión**, comprueba el borrado y repite el cálculo si vas a dar por aceptado el resultado.
4. Inspecciona el JSON de la hoja antes de compartirlo. Contiene estados de controles con nombres fijos. Conserva en tu ordenador el extracto, las capturas con datos de cuenta y los CSV financieros. [Guía y criterios de aceptación](pfl-private-statement-validation.md).
