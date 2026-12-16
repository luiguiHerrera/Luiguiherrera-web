# Portfolio Fragility Lab · Libro de cuenta y rendimiento

## Composición actual

Los registros simplificados agrupan compras por instrumento y moneda. Dos de los tres campos brutos (monto, unidades y precio) permiten obtener el tercero. Cuando el cociente da unidades decimales periódicas se solicita la cantidad ejecutada por el bróker. Las comisiones opcionales y el precio de adquisición permanecen en la evidencia del registro. Los pesos requieren valoraciones de mercado al corte y saldo de efectivo declarado.

## Libro completo

El libro acepta una cuenta iniciada en cero con aportación acreditada, o un inventario inicial fechado de unidades y saldos de efectivo. La conciliación usa el precio o valor de mercado de ese inventario. Cada operación mueve unidades y efectivo en su propia moneda. Una comisión en otra divisa mueve ese saldo por separado. El campo normalizado de coste usa importe positivo para gasto y negativo para abono. Los campos que expresan directamente efecto en efectivo conservan su propio signo. Impuestos, comisiones independientes, ingresos, intereses, abonos y otros gastos tienen tipos explícitos. Las conversiones entre monedas requerirían los movimientos reales en ambas monedas: un cambio de cierre solo sirve para valorar.

El control de suficiencia de efectivo se ejecuta después de cada movimiento económico. Una financiación temporal subsanada con una aportación posterior sigue requiriendo explicación. Una fecha de liquidación documentada separa el importe bruto pendiente del efectivo disponible. Por prudencia, las comisiones se deducen al negociar si el extracto carece de una fecha de liquidación específica para ese cargo. Los débitos vencidos se comprueban antes de abonos posteriores sin hora acreditada. Un saldo deudor, una liquidación dudosa o un pendiente al cierre bloquean la reconstrucción como cuenta completa sin apalancamiento. Una fotografía de mercado puede tener evidencia independiente suficiente para el análisis de composición.

Al ordenar se utilizan fechas de negociación, horas compatibles dentro de una zona declarada o una secuencia expresa. Cuando los datos intradía son insuficientes para ordenar movimientos con efectos diferentes, es necesaria la confirmación del orden mostrado. El libro conserva cada ejecución, aunque varias compartan fecha.

El efectivo y las unidades se acumulan como decimales exactos. La multiplicación por un cambio de cierre y el valor total también usan aritmética decimal. Antes de usar el motor histórico se comprueba que cada importe positivo, su conversión y su peso normalizado sean representables. Las cantidades cero declaradas se distinguen de un producto que no se puede representar. Las entradas que superan la representación finita quedan pendientes de revisión.

## Rendimiento del periodo

| Situación | Resultado |
| --- | --- |
| Capital positivo durante todo el periodo | TWR encadenada con todas las valoraciones previas a flujos. |
| Falta una valoración anterior a un flujo | TWR completa indisponible. Pueden seguir disponibles aportaciones y resultado monetario. |
| Pérdida total al terminar el periodo | TWR del periodo de −100 % si las valoraciones previas son completas. |
| Patrimonio cero antes de una nueva aportación | Termina el periodo invertido en pérdida total. La nueva aportación inicia otro tramo. |
| Retirada de todo el valor de la cuenta | Termina el tramo con el rendimiento anterior a la retirada. Un saldo sin capital no devenga rendimiento. |
| Patrimonio negativo o retirada superior al valor | TWR completa indisponible. |
| Flujos en otra moneda sin conversión contemporánea acreditada | TWR reconstruida y resultado monetario consolidado indisponibles. |
| Se conoce una TWR única de IBKR | Se presenta por separado con fechas, moneda, fichero de origen e identificador de cuenta si existe. |

El resultado monetario es el patrimonio final menos el patrimonio inicial acreditado y las aportaciones netas. Las aportaciones netas incluyen las retiradas con signo negativo. El rendimiento reconstruido utiliza el valor total de la cuenta inmediatamente antes de cada flujo externo. Los precios de compra no permiten rellenar esas valoraciones. Una interrupción de capital produce tramos independientes. Las exportaciones conservan la naturaleza, el ámbito de cuenta, las fechas, los flujos y los datos de cada tramo. Todas las operaciones y los informes de cuenta se procesan en la pestaña.

Una declaración sin identificador de cuenta se conserva al nivel de ese extracto y muestra «Cuenta sin identificador en el extracto». Exige un solo periodo, una moneda base y una sola TWR. El lector contrasta los identificadores de cuenta de las filas económicas y del encabezado de cuenta. Un conflicto deja sin asociar la TWR. IBKR define ese campo como porcentaje del periodo del informe. PFL divide entre cien una sola vez y rechaza el subdesbordamiento de un porcentaje distinto de cero. [Definición NAV y Time Weighted Rate of Return de IBKR](https://www.ibkrguides.com/reportingreference/reportguide/netassetvalue_default.htm)
