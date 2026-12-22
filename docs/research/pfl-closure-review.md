# Cierre de integridad financiera y admisión de históricos

Comparación con la versión publicada el 1 de diciembre de 2026, `ff0debce14b70ddac0e4482b93bb2ba02e5ee55f`. La revisión mantiene el contrato de cálculo y sus fixtures congelados. La referencia de cada ejecución, las huellas y las tolerancias constan en los informes de Actions.

| Incidencia reproducida en el commit publicado | Conducta de la revisión | Implementación y evidencia |
|---|---|---|
| A01. El agregador aceptaba 1.100 USD con Stock 900 + ETF 100 frente a 1.000 + 0 reconstruidos. El NAV daba diferencia cero. | Conserva esa diferencia cero de NAV y muestra Stock −100, ETF +100. Exige resolver el desglose o confirmar la composición parcial. Distingue categorías del bróker, clases no cubiertas, clases combinadas, duplicados y saldos largos/cortos cuando se declaran por separado. | `ibkr-activity.ts`, `broker-types.ts`, `broker-class-controls.ts`, `broker-reconciliation.ts`, `IntakeEvidence.tsx` y `PortfolioIntake.tsx`. [Reglas por clase y rastro de fila](pfl-broker-integrity.md). |
| A02. Una línea de tres títulos a 100,20 JPY con valoración de 301 JPY pasaba el puente de NAV y fallaba al revisar los pesos. | La diferencia de 0,40 JPY está dentro de la precisión de una valoración impresa como 301. Si el mismo importe viene como 301,00, la precisión declarada es más estricta y la línea queda pendiente. | `ledger-money.ts`, `ledger.ts`, `intake.ts`, `broker-reconciliation.ts`. [Política monetaria, monedas y límites](pfl-monetary-precision-20261201.md). |

Los informes `closure-before.json` y `closure-after.json` contrastan los mismos dos corpus de 10.000 escenarios mediante Python Decimal. Incluyen decisiones de admisión, diferencias firmadas y máximos por métrica. Los testigos que modifican el código prueban que el verificador detecta una vuelta a la compensación de clases y una valoración inconsistente. El informe metodológico explica el endurecimiento del criterio de un agregado sin desglose y conserva la versión previa del oráculo. [Resultados independientes antes y después](pfl-class-currency-oracle-20261201.md).

## Históricos y uso del laboratorio

En la pestaña de comportamiento histórico, el paquete de ETFIQ permite analizar cinco cotizaciones estadounidenses con 731 observaciones cada una. La fuente atribuye las distribuciones reinvertidas a su nivel TRI. Cada participante carga el mismo archivo desde PFL y confirma las correspondencias dentro de su navegador. La fecha del extracto y la fecha en que la edición estaba disponible determinan su uso. Puede importarse una serie privada autorizada con dos columnas si se conoce la identidad y se documenta la base. [Admisión y licencia del paquete](pfl-etfiq-public-edition.md) · [Guía de importación privada](pfl-guided-history.md) · [Comparativa de proveedores](pfl-historical-options-20261201.md).

## IBKR y cuestiones pendientes

| Alcance | Resultado y límite |
|---|---|
| Integridad de los formatos de Activity y Flex admitidos | Se contrasta el esquema documentado y se ejecutan escenarios sintéticos. **Pendiente de validación auténtica** por variante, con autorización local del titular. [Procedimiento privado](pfl-private-statement-validation.md). |
| QQQ | **Impide utilizar esa posición con el paquete público.** Uno de 28 cierres contrastados difiere. Se conserva para inspección hasta disponer de una comparación diaria acreditada que permita localizar o resolver el caso. |
| BTC/ETH y carteras mixtas | **Impide estimar el riesgo histórico conjunto** con este paquete. Las licencias y perfiles de contado y el horario de valoración mixto requieren cualificación y aprobación separadas. [Diseño de calendario y decisiones](pfl-historical-options-20261201.md). |
| Cobertura de otra fecha | La edición fija cubre sesiones desde enero de 2024 hasta noviembre de 2026. Para una valoración anterior a su adquisición hace falta una edición acreditada disponible entonces. Para replays más antiguos se necesita otra serie compatible. |
| Dependencia compartida | **Severidad moderada.** Dos entradas del registro npm corresponden al mismo aviso transitivo de uuid en ExcelJS. [Exposición y auditoría](pfl-dependencies-20261201.md). |

## Leer los artefactos de la ejecución

El trabajo cuantitativo entrega los informes Python, TypeScript, NumPy, comparación cruzada, motor de referencia, oráculo contable, mutaciones y corpus. Los tres trabajos de navegador guardan la matriz ES/EN, accesibilidad y comprobaciones de privacidad. Chromium guarda además capturas comparables de ambos commits, CSV descargados, cuatro informes Lighthouse y el contraste de doce rutas protegidas. La validación global del sitio incluye pruebas de sus contratos, ESLint, validación editorial, SEO y compilación. El control de alcance de Statistical Levels decide de forma independiente si corresponde ejecutar su cualificación nativa.
