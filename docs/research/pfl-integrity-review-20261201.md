# Portfolio Fragility Lab · Revisión de integridad

Base de la revisión: `bdc280e17a2dc251bab820186057326ce6999898`. Entrega de preview en español e inglés. El contrato de observación `pfl-observed-metrics/0.1.0-rc.1` conserva su condición de candidato.

## A · Entrada financiera

| Incidencia | Conducta verificable |
|---|---|
| Fila económica pendiente | Cada registro económico se clasifica y conserva su número de fila. Un saldo EUR ilegible impide confirmar la cuenta completa aun si el efectivo USD está informado. El usuario puede corregir los campos reparables o elegir explícitamente el capital incluido. |
| Conciliación | Posiciones, efectivo, otras partidas, pasivos, patrimonio, NAV y diferencia se contrastan en la moneda y fecha del estado de cuenta. Un saldo desconocido y un cero tienen representaciones distintas. Los subtotales disponibles se contrastan también. |
| Identidad | Se conservan identificadores originales y se detectan colisiones. El historial local puede incluir metadatos de instrumento. Las correspondencias dudosas requieren una elección y una serie solo puede asignarse a una posición. |
| Libro contable | Se comprueba cada movimiento y cada saldo por moneda. Se distinguen gastos y abonos y se conserva la secuencia intradía. Las posiciones y saldos acreditados permiten partir de una cuenta ya abierta. |
| Rendimiento | La TWR del extracto conserva su periodo y procedencia. La TWR reconstruida usa valoraciones anteriores a cada flujo. La apertura de capital tras una interrupción da lugar a periodos independientes. El resultado monetario conserva su propia métrica. |
| Entrada manual | El modo simplificado obtiene el tercer campo de compra cuando hay dos conocidos y valora la posición al precio actual. El registro completo incluye flujos y movimientos. Se puede trabajar por fila en pantalla estrecha. |

[Guía del adaptador, tolerancias y formatos compatibles](pfl-broker-integrity.md) · [Reglas contables y rendimiento](pfl-account-ledger.md) · [Oráculo independiente](pfl-financial-oracle.md)

## B · Históricos y fechas

Los extractos y las operaciones se interpretan en la memoria del navegador. La matriz de instrumentos es común para todos los usuarios. El código de la web no consulta proveedores por los símbolos de la cartera. La cuenta, los pesos, las cantidades y las notas no forman parte de las URL o de las solicitudes para adquirir referencias.

El corte inicial coincide con la fecha de valoración del extracto. Para pesos hipotéticos se propone la fecha de uso y la demostración tiene el corte de su propio conjunto sintético. Se puede anticipar el corte estadístico. La composición original conserva su fecha de valoración y queda identificada como posterior en un análisis retrospectivo. El resultado de cuenta se oculta si termina después del corte. Para avanzar más allá de la fecha de la fotografía hay que revisar y confirmar nuevas valoraciones.

Se filtran las observaciones y los cierres de calendario antes de calcular estimación, trayectoria y replay. Una ventana de replay aprobada que aún no ha terminado queda indisponible. Las revisiones de un proveedor posteriores al corte pueden diferir de los datos que se conocían entonces. Una fecha de observación válida no garantiza una reconstrucción de esa versión histórica del proveedor.

El CSV avanzado y el paquete local conservan su formato anterior. Columnas adicionales opcionales: `isin`, `conid`, `exchange`, `provider_id`, `acquired_at` (UTC con Z). Cada serie mantiene un solo conjunto de metadatos. La fecha de adquisición declarada y el momento real de lectura local se guardan por separado. Una identidad inequívoca puede enlazarse por ConID o por ISIN y mercado con moneda compatible. La mera coincidencia de ticker en un extracto requiere confirmación. Las declaraciones de una serie privada siguen identificadas como aportadas por el usuario.

En la evidencia se conserva la SHA-256 de los bytes del archivo, la procedencia y la muestra efectivamente usada. El CSV del registro permite revisar los campos por fila. Los CSV analíticos incluyen el resumen de alcance, el capital, los identificadores, las limitaciones y el contexto de la serie. Los cálculos de pesos prescinden de los históricos.

[Autoridades Python, adquisición y disponibilidad por instrumento](pfl-history-acquisition-20261201.md) · [Registro verificable de capturas, sin precios ni datos de cuenta](pfl-history-acquisition-20261201.json) · [Dependencias compartidas](pfl-dependencies-20261201.md)

## Certificación reproducible

Los artefactos `pfl-quantitative` y `pfl-browser-{chromium,firefox,webkit}` de GitHub Actions contienen la evidencia del commit de cada ejecución. El informe de conciliación contable y el informe de concordancia con el oráculo NumPy miden propiedades distintas. El oráculo contable se ejecuta en decimal independientemente del código TypeScript y su corpus sintético queda asociado a una semilla y una huella congeladas.

Los formatos de IBKR se han contrastado con documentación y pruebas sintéticas. Para ampliar la evidencia de una variante auténtica, puede abrirse en el preview un extracto autorizado anonimizado localmente. Los archivos personales permanecen fuera del repositorio y de los artefactos públicos. La admisión de una cartera concreta depende de su propio registro y conciliación. La redistribución o activación general de precios de terceros requiere derechos y una base metodológica compatible.
