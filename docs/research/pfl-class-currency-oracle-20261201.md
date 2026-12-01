# Oráculo de conciliación por clases y de precisión monetaria

El objetivo del corpus es detectar admisiones indebidas, rechazos indebidos y diferencias numéricas en la entrada real del laboratorio. Todos los extractos se generan expresamente como sintéticos. Las frecuencias de fallos de esta batería adversarial no estiman la tasa de error en cuentas de clientes.

## Independencia y cobertura

El generador Python usa aritmética Decimal con 90 cifras y un registro explícito de unidades menores para USD, EUR, GBP, CHF, JPY, KRW, KWD y BHD. No importa funciones o tablas del código web. Produce CSV de actividad completos, incluidos los valores impresos originalmente y su precisión. El ejecutor JavaScript interpreta esos bytes por la misma entrada pública que una importación real y llama tanto a la conciliación como a la valoración de mercado. El verificador Python compara las respuestas contra los valores y estados previamente calculados. Los datos se mantienen dentro del proceso local o de la ejecución sintética de CI.

| Familia | Semilla | Casos | SHA-256 del JSONL |
| --- | ---: | ---: | --- |
| Clases, revisión 2 | 2026120102 | 10.000 | `3e22002cf1b58398697fd0d9f738ab9ab64b8cf54e05ad8bbb3c0fbdfd29de73` |
| Valoraciones, ocho divisas | 2026120103 | 10.000 | `7f0eb7c434e66f7cdcc4460bb43c44afbcfabbdcd82bfa5d91747cc9decda236` |
| Dos asignaciones opuestas con idéntico agregado | Determinista | 2 | `c4d46b221a011c8325793cd5282b652f9ea6de040a49091ece7ffd21f5106f9c` |

Las pruebas de clases incluyen cambios compensados, efectivo y valores, subtotales independientes, jerarquías y solapamientos, duplicados exactos y discrepantes, controles desconocidos, ausencia de cambio y desgloses insuficientes. Un conjunto multimoneda sitúa el subtotal en el límite exacto y ligeramente a ambos lados usando un tipo de cambio decimal calculado en Python. El efectivo ajeno a la clase no interviene en ese límite.

Las pruebas de moneda incluyen signos opuestos de discrepancia justo dentro, en y justo fuera del límite. Hay cantidades fraccionarias, cantidades grandes, precios pequeños, valor impreso con ceros finales, precio multiplicado por cantidad sin valor impreso, conversiones, cambio negativo o ausente, desbordamiento y subdesbordamiento. La cotización y la comisión reales de un proveedor no se certifican con estos datos de prueba.

| Divisa | Conciliaciones por clase en moneda de informe | Valoraciones en moneda nativa | Discrepancias en la revisión corregida |
| --- | ---: | ---: | ---: |
| USD | 1.260 | 1.250 | 0 |
| EUR | 1.260 | 1.250 | 0 |
| GBP | 1.260 | 1.250 | 0 |
| CHF | 1.252 | 1.250 | 0 |
| JPY | 1.242 | 1.250 | 0 |
| KRW | 1.242 | 1.250 | 0 |
| KWD | 1.242 | 1.250 | 0 |
| BHD | 1.242 | 1.250 | 0 |

La tolerancia es cero para el estado, la decisión de admisión, el número de controles trazables y los identificadores. En las comparaciones de salidas numéricas se reconstruye el valor binario64 exacto con `Decimal.from_float`. El límite de comparación es de dos unidades del último lugar del número de referencia en binario64. Este margen solo afecta al informe de representación. Los límites contables se comprueban mediante decisiones categóricas exactas.

## Reproducciones y comparación independiente

En el commit auditado `ff0debce14b70ddac0e4482b93bb2ba02e5ee55f`, el NAV de 1.100 USD se aceptó como cartera completa pese al exceso de 100 USD en acciones y la ausencia de 100 USD en ETF. Una segunda prueba con tres títulos a 100,20 JPY y valoración declarada de 301 JPY fue admitida por la conciliación pero rechazada en el libro. El oráculo incluye ambas reproducciones. La primera utiliza 100 USD en efectivo y la segunda reproduce la misma decisión sobre una posición con efectivo cero declarado.

En la ejecución comparativa de cierre, con los mismos casos y reglas v2 en ambas versiones:

| Decisión | Falsas admisiones anteriores | Falsos rechazos anteriores | Discrepancias después |
| --- | ---: | ---: | ---: |
| Certificación por clases | 3.334 | 1.112 | 0 |
| Admisión de una posición en la conciliación monetaria | 358 | 0 | 0 |
| Admisión de una posición en el libro de valoraciones | 996 | 881 | 0 |

La revisión corregida obtuvo 134.465 controles categóricos y 129.325 comparaciones numéricas, con máxima diferencia absoluta de representación de aproximadamente `7,153 × 10⁻⁹` unidades monetarias y relativa de `1,105 × 10⁻¹⁶`. Cada métrica tiene su propio máximo en el informe JSON de la ejecución. Los doce controles de mutación alteran resultados observados para exigir que el verificador detecte pérdidas de filas, reconciliaciones indebidas, cambios de signo, conversiones omitidas o resultados monetarios alterados. También se mutan dos copias independientes del código TypeScript y se ejecuta realmente la importación del extracto. La primera mutación hace que el NAV global autorice por sí solo el capital de acciones y ETF. La segunda admite cualquier producto precio × cantidad aunque se exceda el límite monetario. El verificador detecta las dos mutaciones sobre los testigos `class-00000` y `money-00048`. Los SHA del código original y del mutante, sus campos alterados y sus discrepancias se registran en `sourceMutationResults`. El motor publicado original también se ejecuta en cada CI como control negativo real.

El oráculo contable preexistente conserva los mismos bytes, SHA-256 `8f490a2a34f407fcd5da810071f644842c9e137d4f0c8ee915309ca66bf64bd4`. Pasaron sus 141.494 comprobaciones sobre 200.000 movimientos, 10.000 libros, 10.000 escenarios TWR, 700 extractos, 1.200 errores deliberados y 12 casos extremos. Los 700 extractos originales no declaran subtotales de clases. Se conserva el contraste histórico de NAV y se verifica el nuevo nivel de certificación por separado.

### Corrección explícita del alcance en la revisión del oráculo

La primera revisión del corpus de clases, SHA-256 `ffb795d11a0683bb49d4d910e6524768d35e5d5d65d2e943510ab161b115ebd4`, admitía la cartera completa cuando coincidía un único subtotal combinado de acciones y ETF. Consideremos una composición 900/100 y otra 100/900, ambas con 100 de efectivo. Las dos dan el mismo subtotal de 1.000 y NAV de 1.100. Es posible verificar el agregado, pero cualquier asignación interna preserva ese resultado. La revisión 2 endureció el estado general de esos 556 casos a «información insuficiente» y mantuvo la coincidencia del subtotal. Todos los CSV originales, valores esperados, marcas por clase y las demás familias de escenarios se conservaron. Se archivan el corpus v1, sus resultados sobre cada versión y el par de contraejemplos. Las comparaciones antes y después de la tabla utilizan exclusivamente la revisión 2.

## Reproducción

La tarea de GitHub Actions `Reproduce both financial incidents and verify 20,000 independent Decimal scenarios` ejecuta la receta completa. Primero genera ambos corpus y fija el ID de la implementación anterior. Después evalúa la misma entrada con el árbol auditado y con el commit actual; el verificador falla por caso ausente, duplicado, orden incorrecto, SHA inesperado, fallo numérico, discrepancia categórica o mutación superviviente. Los informes individuales, semillas, referencias de commit y corpus y observaciones comprimidos forman parte del artefacto `pfl-quantitative`. El SHA de las observaciones verifica cada JSONL descomprimido.
