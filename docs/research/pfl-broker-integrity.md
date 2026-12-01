# PFL · Interpretación y conciliación patrimonial

Esta capa precede a la normalización de pesos. Se evaluó con el extracto IBKR sintético incluido, variantes tabulares y el oráculo contable reproducible. Para ampliar la compatibilidad con los formatos reales se solicitan ejemplos previamente anonimizados y autorizados por su titular. La importación se realiza en la pestaña. Los extractos personales quedan fuera de Git y de los artefactos de CI.

## Formatos

| Entrada | Interpretación | Límite |
|---|---|---|
| Activity Statement CSV, secciones en inglés | Cabecera vigente en cada sección, posiciones al cierre, efectivo por moneda, NAV, tipos de cambio al cierre, operaciones y movimientos reconocidos | Se admiten campos conocidos y un solo ámbito de cuenta. Se conserva cada registro económico que quede sin interpretar. |
| Activity Flex Query, tabla plana de posiciones | Asignación revisable de columnas, Conid, ISIN, cotización, mercado, divisa, campos de informe y FX declarados | Requiere la moneda base y la fecha para tomar el FX del archivo. Un extracto limitado a posiciones puede carecer de saldos de efectivo y NAV. |
| Activity Flex Query, tabla plana de transacciones | Asignación revisable, hora y fecha, liquidación, importe bruto, divisa y comisión firmada | Las líneas sin semántica definida y los niveles de resumen pendientes impiden certificar el registro completo. |
| CSV genérico de una tabla | Columnas editables con sugerencias para español e inglés. Selección de decimal. Las columnas asignadas para importe y comisión expresan bruto y coste respectivamente. Un abono tiene coste negativo. | Requiere identificar moneda, corte y efectivo. Las fuentes genéricas son declaraciones del usuario. |
| Otros idiomas de Activity, Flex XML, extractos PDF, informes consolidados o tablas Flex heterogéneas | Las secciones y formas no admitidas requieren un archivo tabular por cuenta y tipo, con columnas asignables | La presencia de la marca IBKR no acredita compatibilidad del esquema ni certifica una relación uno a uno entre filas. |

El lector admite CSV UTF-8 con BOM, coma, punto y coma o tabulador, campos entre comillas, saltos dentro de comillas, comillas escapadas y celdas vacías. Los índices del registro cuentan registros CSV no vacíos, incluyendo las cabeceras. En un CSV genérico, una puntuación incompatible con el decimal declarado requiere revisión. La asignación IBKR admite agrupación de miles de tres en tres. Los valores originales e interpretados conviven en la sesión.

## Evidencia local y selección de capital

Cada fila de datos recibe un estado, sección, motivo y ámbito. Las observaciones de valoración, la contabilidad de movimientos y las referencias explicativas tienen efectos independientes. Las posiciones y el efectivo sin interpretar bloquean la declaración de cartera completa. Una operación sin reconstrucción acreditada afecta al registro histórico. Puede seguir utilizándose una composición contemporánea íntegra.

Los lotes solo se consideran representados cuando la identidad, el sentido y la suma de cantidades concuerdan con la posición de cierre. Las órdenes y ejecuciones se contrastan por identificación de orden o coincidencia inequívoca de instrumento, moneda, sentido, día, cantidad, importe y comisiones. Un ID de ejecución repetido con contenido económico distinto queda pendiente. Los subtotales sin detalle suficiente quedan pendientes. Los agregados de efectivo sirven de control y las líneas de efectivo por moneda aportan los saldos. Un saldo deudor forma parte del puente patrimonial como pasivo.

La revisión parcial utiliza únicamente filas admitidas y el total de capital identificado. La diferencia respecto del NAV puede incluir partidas sin valoración, de forma que el capital omitido puede ser desconocido. Una reparación requiere mantener el registro original y su identidad. Una mezcla de cuentas no proporciona base suficiente para preparar una composición conjunta en este adaptador.

## Conciliación

El total reconstruido suma posiciones, efectivo por moneda, otras partidas declaradas y pasivos con signo. El registro conserva las descripciones de devengos de intereses y dividendos. Los importes de estas partidas proceden del propio bróker. Si carecen de representación cuantitativa, quedan fuera de los pesos y se requiere seleccionar una composición parcial. También se comprueban los subtotales de acciones y efectivo cuando aparecen. Los signos opuestos de dos errores pueden dejar intacto el NAV total.

La diferencia es NAV declarado menos patrimonio reconstruido. La diferencia relativa divide esa cantidad por el valor absoluto del NAV. Un NAV nulo impide calcular la diferencia relativa. Un NAV ausente recibe un estado específico. Se contrastan moneda base y corte de valoración antes de comparar importes.

La comprobación decimal compara los márgenes de los términos que pertenecen a cada control y del importe declarado. Cada margen se acota por la unidad menor de la divisa y la precisión del campo. Se convierte al cambio documentado. La verificación de representabilidad se aplica por separado. [Política monetaria, ejemplos y reproducción](pfl-monetary-precision-20261201.md).

## Conciliación por clase del bróker

En el commit auditado `ff0debce14b70ddac0e4482b93bb2ba02e5ee55f`, el extracto sintético con Stock 900, ETF 100 y Cash 100 producía `RECONCILED` y `completeEligible=true` frente a 1.000 de posiciones etiquetadas Stocks y 100 de efectivo. El lector conservaba los valores numéricos de los subtotales bursátiles y sustituía sus etiquetas por `positions`. La suma de los controles era 1.000 en ambos lados. Ahora la evidencia de Stock muestra −100, la de ETF +100 y el NAV una diferencia de cero. La composición completa queda bloqueada. El signo se calcula como importe declarado menos reconstruido.

Cada control conserva sección, fila, etiqueta original, moneda, importe textual, ámbito y filas de detalle utilizadas. Los resultados distinguen el contraste monetario del NAV (`navStatus`), los controles de clases (`classStatus`) y el estado de la composición (`status`). Un total coincidente con detalle insuficiente conserva el resultado numérico y requiere revisión. La exportación específica mantiene una fila por control, incluidas las repeticiones. La evidencia de conciliación también acompaña a la confirmación parcial.

| Evidencia en el extracto | Tratamiento |
|---|---|
| `Stock` en NAV y `Stocks` en posiciones | Se comprueban las posiciones que el proveedor registra bajo esa clase. Un ETF identificado por el propio bróker como `Stocks` permanece en ella. El ticker carece de autoridad para reclasificarlo. |
| Subtotales `Stock` y `ETF` independientes | Cada uno se contrasta con su propio detalle con signo, convertido a la moneda de informe. El margen monetario procede exclusivamente de los términos de esa clase. |
| Columnas explícitas de cierre largo y corto | Cada lado se compara por separado con los saldos de ese signo. Un neto coincidente puede ocultar un crédito y una obligación. Una columna vacía queda pendiente. |
| `Stocks and ETFs` con hijos explícitos | Se comprueban el agregado y cada hijo de forma independiente. El agregado por sí solo deja pendiente el desglose. Las etiquetas genéricas como `Equities` con hijos de alcance incierto quedan ambiguas. |
| Subtotal de Open Positions | Un código de moneda delimita el detalle en esa moneda. Un subtotal sin ámbito de divisa se contrasta en moneda base utilizando los cambios del corte. Un subtotal por símbolo tiene alcance limitado. |
| Control repetido | Una copia exacta de cabecera y contenido en el mismo ámbito referencia la primera fila. Las repeticiones con etiquetas, estructura o valores contradictorios requieren revisión. Los controles de otras secciones conservan su propio contraste. |
| Clase desconocida, cambio ausente o detalle insuficiente | La fila conserva el saldo declarado y el motivo. La ausencia de una comparación aparece con valores indefinidos. El NAV total por sí solo deja pendiente una conciliación completa. |

IBKR documenta el NAV por clase en moneda base y explica la agrupación de posiciones por clase, moneda y símbolo. El adaptador solo interpreta los campos y ámbitos que reconoce en el archivo. [NAV de Activity Statements](https://www.ibkrguides.com/reportingreference/reportguide/netassetvalue_default.htm) · [Open Positions](https://www.ibkrguides.com/reportingreference/reportguide/openpositions_default.htm)

## Semántica del proveedor

El adaptador conserva ticker original, Conid, ISIN, mercado, divisa, clase, multiplicador e identificación externa cuando están presentes. Un homónimo puede recibir una clave interna distinta si sus identificadores lo permiten. Una clave interna solo identifica una posición en esta composición. La admisión de una serie exige una correspondencia de instrumento independiente. Los derivados, multiplicadores incompatibles y saldos deudores se mantienen visibles como exposiciones fuera de alcance. Un campo de comisión IBKR conserva el signo original y la divisa. Al expresar su efecto como coste pagado, el signo cambia exactamente una vez. Un importe positivo declarado por IBKR puede representar un abono.

- [IBKR · Open Positions, Activity Statement](https://www.ibkrguides.com/reportingreference/reportguide/openpositions_default.htm)
- [IBKR · Net Asset Value](https://www.ibkrguides.com/reportingreference/reportguide/netassetvalue_default.htm)
- [IBKR · Cash Report](https://www.ibkrguides.com/reportingreference/reportguide/cashreport.htm)
- [IBKR · Interest Accruals](https://www.ibkrguides.com/reportingreference/reportguide/interestaccruals_default.htm)
- [IBKR · Flex Open Positions](https://www.ibkrguides.com/reportingreference/reportguide/open%20positionsfq.htm)
- [IBKR · Flex Trades](https://www.ibkrguides.com/reportingreference/reportguide/tradesfq.htm)
- [IBKR · Base Currency Exchange Rate](https://www.ibkrguides.com/reportingreference/reportguide/basecurrencyexchangerate.htm)
- [IBKR · Comisiones positivas y rebates](https://www.interactivebrokers.com/support/faq/content/reported-commissions-statement-positive-611351598)
