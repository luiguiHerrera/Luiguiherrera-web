# Portfolio Fragility Lab · Entrada de portafolios

Esta fase se basa en el cierre de auditoría. Las tres entradas convergen en la misma lectura de pesos y en la confirmación anterior al laboratorio.

| Entrada | Datos | Reconstrucción |
| --- | --- | --- |
| IBKR | Posiciones abiertas, operaciones, efectivo y aportaciones o retiradas reconocibles en Activity Statement CSV. CSV Flex compatible mediante asignación de columnas. | Se usa el valor de mercado del extracto o cantidad por precio de cierre. Las ejecuciones se conservan por separado. Las filas resumen se utilizan evitando sumar también los lotes. |
| CSV genérico | Columnas asignadas a posiciones o movimientos. Se aceptan coma, punto y coma y tabulador, con convenciones decimales explícitas. | Se reutilizan las fechas, precios, monedas y cantidades disponibles. Los campos ambiguos se corrigen antes de confirmar. |
| Operaciones manuales | Compras, ventas, aportaciones, retiradas, comisiones y efectivo en una tabla editable. | Se reconstruyen cantidades y saldo por moneda si se declara que el libro abarca todos los movimientos desde un arranque en cero. La valoración exige precio de mercado o valor de mercado al corte indicado. |
| Portafolio hipotético | Activos y pesos declarados directamente. | Usa el mismo flujo de revisión de pesos de la versión auditada. |

Un extracto parcial sin posiciones actuales ni saldo inicial verificado queda pendiente. Puede aportarse una fotografía de posiciones. Los subyacentes sin identificador inequívoco, derivados con multiplicador, posiciones cortas y saldos deudores quedan fuera del modo inicial. Las comisiones de otra moneda requieren un registro reconciliado. Los tipos de cambio de valoración se aportan de forma explícita. Un tipo de cambio de un solo día no permite convertir una serie histórica.

## Fuentes y admisión de históricos

| Fuente o canal | Compatibilidad propuesta |
| --- | --- |
| CSV local o paquete PFL listo para importar | Compatible con el flujo de admisión existente. El paquete JSON versionado contiene las mismas valoraciones y pasa las validaciones originales, incluyendo identidad, moneda, base, calendario y cobertura. |
| Yahoo en la referencia Python | El conector de adquisición es optativo y local. Su salida de precio ajustado o cierre no se identifica como retorno total en el contrato web. Queda pendiente un método aprobado para convertir o usar esa base y una revisión de derechos de redistribución. |
| Autoridad de fuente Coinbase en Python | El contrato normativo de fuente está congelado aparte. Sus resultados de cripto al contado y calendario 24/7 quedan fuera de la admisión diaria común de lunes a viernes del contrato web actual. |
| Catálogo público futuro | Un catálogo estático de paquetes con identidad, mercado, moneda, calendario, licencia, fecha y huella permite descargarlos sin enviar transacciones ni el extracto. La activación requiere una fuente con retorno total y redistribución autorizada. |

## Rendimiento de la cuenta

El selector inicial presenta tres opciones. La tabla de pesos se abre al elegir la cartera hipotética. Los borradores de bróker y operaciones manuales se mantienen independientes mientras dura la sesión.

El CSV Activity de IBKR puede repetir cabeceras dentro de «Net Asset Value». El lector reconoce la tabla específica de TWR y conserva el porcentaje, su signo, la moneda base y las fechas del extracto. La fuente del resultado es IBKR. Los cambios en las posiciones de la fotografía invalidan su asociación con la TWR. El ejemplo `public/pfl/IBKR-SYNTHETIC.csv` pasa de 1.000 a 1.100 USD con una TWR declarada de 10 %. La marca sintética se reconoce también en el título del extracto.

Para un registro completo desde cero, el saldo reconstruido después de gastos y la valoración de mercado al corte dan el valor final. El resultado monetario es el valor final menos las aportaciones netas. La TWR enlaza los cocientes entre el valor justo antes del siguiente flujo y el valor justo después del anterior. El primer tramo comienza después de la aportación inicial y el último termina al corte confirmado. Una valoración pendiente deja la TWR sin definir, con el resultado monetario disponible. Una liquidación que lleve el capital a cero corta el enlace de periodos. Cada flujo posterior requiere su propia valoración, incluso si comparte fecha con otro. Las divisas de los flujos externos deben coincidir con la moneda del informe. Los precios de compra y los tipos de cambio del último día no sustituyen valoraciones históricas. Las columnas metodológicas del CSV distinguen `IBKR_TWR` y `COMPLETE_LEDGER`.

El riesgo de los pesos confirmados y la trayectoria hipotética con cantidades constantes conservan la admisión del motor web 0.1. El resultado observado de la cuenta tiene su propia tabla y exportación.

## Histórico personal sin preparar CSV

El repositorio Python local incluye la revisión R1 del adaptador `pfl-yahoo-adjusted-source/1.0.0` bajo `pfl-methodology/1.1.0`, posterior a la implementación Python de contraste fijada para esta web. El registro R1 tiene la huella `b42ff24463e798a1c8c6427ccd054c9d08225ce4c0dd49e96db52d4ed1c4e380`. Incluye seis cotizaciones en USD (SPY, QQQ, TLT, GLD, EWJ y FXI), con 524 sesiones en MAX o 252 en 1Y, ambas hasta el 30 de enero de 2026. La revisión de acciones corporativas y calendarios delimita el periodo.

En **Comportamiento histórico → Históricos de seis ETF con PFL Python**, el colector descargable solicita siempre las seis identidades públicas. Se ejecuta en un entorno local con el adaptador R1 de PFL y las versiones cualificadas de Python 3.12.13, yfinance 1.6.0, pandas 3.0.5, NumPy 2.5.3 y curl_cffi 0.16.3. Genera un JSON para inspección local cuando las comprobaciones del proveedor pasan. El navegador contrasta la identidad, los calendarios completos y los hashes SHA-256 de fechas y precios con la codificación binaria del adaptador. La huella del archivo identifica los bytes recibidos y no autentica por sí sola a un tercero. La evidencia agrupada conserva su base `YAHOO_ADJUSTED_RETURN_LEVEL`. La web muestra el periodo y los niveles por instrumento en una tabla exportable. Los módulos de riesgo, estrés y replay siguen exigiendo su base aprobada. El paquete PFL de retorno total y el CSV avanzado siguen disponibles.

## Referencias

- [IBKR · Open Positions](https://www.ibkrguides.com/reportingreference/reportguide/openpositions_default.htm)
- [IBKR · Trades](https://www.ibkrguides.com/reportingreference/reportguide/transactions_costs_charges.htm)
- [PFL Python · referencia auditada](https://github.com/luiguiHerrera/portfolio-fragility-lab/tree/35284e9a5d59489e2bc449bccd98f91c52695598)

- [IBKR · Net Asset Value y TWR del periodo](https://www.ibkrguides.com/reportingreference/reportguide/netassetvalue_default.htm)
