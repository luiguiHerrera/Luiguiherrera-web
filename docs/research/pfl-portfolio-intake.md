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

El preview conserva el CSV avanzado y acepta un paquete local preparado. La integración con un proveedor de mercado en vivo sigue pendiente. En ambos casos la cartera permanece en la pestaña y ninguna serie se obtiene enviando el extracto o las operaciones. El flujo no solicita credenciales.

## Qué puede explicar cada salida

- Riesgo de la composición actual. Usa los pesos confirmados y una muestra histórica compatible en la moneda de informe.
- Trayectoria histórica hipotética. Aplica cantidades constantes sobre las series históricas ya admitidas.
- Rendimiento real. Requiere el estado inicial, todos los movimientos y comisiones, valoraciones en las fechas necesarias y flujos externos fechados. El preview no calcula esa serie a partir de extractos parciales, pesos o precios de adquisición.

## Referencias

- [IBKR · Open Positions](https://www.ibkrguides.com/reportingreference/reportguide/openpositions_default.htm)
- [IBKR · Trades](https://www.ibkrguides.com/reportingreference/reportguide/transactions_costs_charges.htm)
- [PFL Python · referencia auditada](https://github.com/luiguiHerrera/portfolio-fragility-lab/tree/35284e9a5d59489e2bc449bccd98f91c52695598)
