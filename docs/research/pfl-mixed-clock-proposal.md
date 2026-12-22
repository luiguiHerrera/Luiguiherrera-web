# BTC y ETH al contado junto a ETF estadounidenses

**Propuesta de investigación `pfl-mixed-valuation/0.1.0-draft` · 1 de diciembre de 2026 · pendiente de aprobación.** La web conserva el contrato candidato de métricas observadas y sus sesiones de retorno total. Este estudio se ejecuta fuera del motor, con precios sintéticos y fechas de bolsa identificadas. La cobertura pública admitida para BTC y ETH al contado sigue siendo cero.

## Identidad, base y permisos

| Exposición | Datos que harían falta | Alcance |
|---|---|---|
| BTC o ETH al contado sin remuneración | Unidad de activo, red, mercado/par de referencia, moneda, precio con hora efectiva y política sobre bifurcaciones, distribuciones y unidades adicionales | Una referencia de precio describe la variación de una unidad. La política de total return para la tenencia debe especificar sus derechos económicos. |
| ETF/ETP sobre cripto | ISIN, clase, mercado, divisa, distribuciones y serie propia | Tiene gastos, horario y posible desviación respecto al activo; la identidad y la rentabilidad son las del producto. |
| Producto apalancado o inverso | Mandato, financiación y reinicio propios | Requiere una revisión específica del instrumento y de los límites del laboratorio. |
| Staking, préstamo o saldo remunerado | Historial de unidades, recompensas, reinversión, comisiones y posibles pérdidas | La trayectoria de precio al contado por sí sola resulta insuficiente. |

| Fuente estudiada | Instante y calidad | Permisos y decisión |
|---|---|---|
| Coinbase Exchange BTC-USD y ETH-USD | El contrato Python `pfl-source/1.0.0` cualifica velas UTC completas de 86.400 s y rechaza huecos. La API puede omitir intervalos sin operaciones. Un intervalo diario no aporta el precio del cierre de NY. | Las condiciones vigentes restringen la redistribución, la visualización externa y ciertos usos derivados sin autorización escrita. La prueba previa de transporte acreditó siete velas por producto. Habilitar la web requiere derechos y metodología adicionales. [Contrato y recibo previo](pfl-history-acquisition-20261201.json) · [API](https://docs.cdp.coinbase.com/api-reference/exchange-api/rest-api/products/get-product-candles) · [Condiciones](https://www.coinbase.com/legal/market_data). |
| Coin Metrics Community | El archivo por activo se genera diariamente. Debe acreditarse la métrica, su corte efectivo y las marcas intradía, históricas y revisadas que permitiría utilizar el plan. | El archivo de la comunidad se distribuye bajo CC BY-NC 4.0. La gratuidad de la herramienta no determina por sí sola el encaje del uso en un sitio profesional. Pendientes condiciones aplicables y datos a la hora requerida. [Archivo y licencia del editor](https://github.com/coinmetrics/data#license). |
| CME CF BRRNY y ETHUSD_NY | Referencias multibolsa a las 16:00 de Nueva York, iniciadas el 28-02-2022. Una referencia de las 16:00 llega tres horas después de un cierre de las 13:00. Debe conservarse también la ventana de cálculo del benchmark. | El administrador exige licencia para uso y distribución. Requiere oferta y derechos explícitos para retención, visualización, históricos y exportación. No se adquirieron datos bajo licencia ni se usaron precios de la web del proveedor para el experimento. [Bitcoin](https://www.cfbenchmarks.com/data/indices/BRRNY) · [Ether](https://www.cfbenchmarks.com/data/indices/ETHUSD_NY) · [Descripción de CME](https://www.cmegroup.com/markets/cryptocurrencies/cme-cf-cryptocurrency-benchmarks). |

## Tres convenciones

1. **Cierre efectivo de la sesión estadounidense.** En esta propuesta el objetivo es la subasta regular del mercado de cotización con su hora histórica en `America/New_York`, convertida a UTC según fecha. Para el piloto se exigiría una marca puntual de cripto en ese mismo instante, o una ventana intradía aprobada con extremo derecho en ese instante. Edad máxima inicial para marcas puntuales: cero. Una tolerancia posterior requeriría justificarla mediante sensibilidad de resultados y liquidez. El intervalo de viernes a lunes conserva todo el movimiento entre los dos extremos. No hay observaciones de ETF el fin de semana.
2. **Corte diario UTC.** Permite describir cripto todos los días. Con cierres de ETF disponibles únicamente en su sesión, faltan valoraciones simultáneas a medianoche. En el estudio se cuantifica por separado el sesgo que introduce la imputación de un precio anterior. Esta variante solo podría estimar resultados de cripto bajo un contrato propio.
3. **Referencia fija de las 16:00 de Nueva York.** Se aproxima al cierre ordinario para los mercados estudiados. Una sesión reducida necesitaría una referencia autorizada al cierre de las 13:00 o la fecha quedaría sin valoración mixta. Omitir esas sesiones altera la muestra. Debe documentarse qué intervalos y métricas pierden elegibilidad.

La referencia de FX para cada extremo necesita pareja, dirección, divisa de informe, hora efectiva y disponibilidad. Quedan fuera las marcas posteriores y las monedas sin fuente cualificada. Una tasa de la misma fecha civil puede conocerse después del reloj de la valoración. Debe distinguirse la fecha de cálculo de un índice de retorno total de la hora de publicación de la edición utilizada. Los festivos, cierres anticipados y cierres extraordinarios requieren calendarios por mercado y edición. [Calendario NYSE 2024–2026](https://ir.theice.com/press/news-details/2023/NYSE-Group-Announces-2024-2025-and-2026-Holiday-and-Early-Closings-Calendar/default.aspx) · [Cierre extraordinario del 09-01-2025](https://ir.theice.com/press/news-details/2024/The-New-York-Stock-Exchange-Will-Close-Markets-on-January-9-to-Honor-the-Passing-of-Former-President-Jimmy-Carter-on-National-Day-of-Mourning/default.aspx).

## Experimento reproducible

Se utilizaron las 731 fechas de la edición fija de ETFIQ (02-01-2024 a 30-11-2026), siete cierres anticipados y los cambios de hora. Todos los niveles financieros son **sintéticos**. Una semilla fija alimenta tres procesos horarios con factores comunes e idiosincrásicos. La cartera del experimento aplica pesos 60/25/15 a los retornos simples de ETF/BTC/ETH con rebalanceo hipotético en cada corte. La correlación utiliza retornos simples. Los diagnósticos de dispersión emplean el logaritmo del factor de cartera. Los 730 intervalos transcurridos duran entre 21 y 99 horas.

| Diagnóstico del mismo escenario | Marcas simultáneas | Cripto de la medianoche UTC anterior |
|---|---:|---:|
| Antigüedad del precio cripto en el corte | 0 h | 17–21 h |
| Correlación ETF/BTC | 0,244 | 0,067 |
| Correlación ETF/ETH | 0,249 | 0,103 |
| Desviación por intervalo × √252, sensibilidad | 29,36 % | 27,61 % |
| Desviación por intervalo × √365, sensibilidad | 35,33 % | 33,23 % |
| Raíz de variación cuadrática residual por año transcurrido | 29,27 % | 27,51 % |

El último diagnóstico divide la suma de cuadrados de los retornos logarítmicos de cartera, tras descontar una deriva proporcional a la duración, por el tiempo total transcurrido en años de 365,2425 días; luego toma la raíz cuadrada. Presupone una interpretación de variación acumulada en esa ventana. Puede subestimar movimientos intraintervalo y requiere investigar saltos, microestructura y heterocedasticidad. Los factores √252 y √365 aparecen **solo como pruebas de sensibilidad**. La diferencia entre resultados de esta simulación mide el efecto del procedimiento en el ejemplo generado. La magnitud empírica en BTC, ETH o una cartera real queda por medir con fuentes autorizadas.

Los 731 cierres de una vela diaria UTC etiquetada por la fecha de **apertura** caen después del corte de bolsa de la misma fecha. Los siete fixings ordinarios de las 16:00 coincidentes con sesiones reducidas también caen después. Se marcaron como futuros. En la rejilla UTC había cero cierres de ETF puntuales a medianoche. [Script reproducible](../../scripts/pfl-mixed-clock-study.py) · [Resultados, semilla, huella y espectro de duraciones](pfl-mixed-clock-study-SYNTHETIC.json).

## Decisión pendiente

La alternativa prioritaria para contraste empírico es el cierre regular efectivo con marcas autorizadas, acompañado por resultados cripto 24/7 independientes para hacer visible el riesgo de fin de semana. Antes de activar la convención deben aprobarse derechos y base de retorno por producto, la edad admisible, disponibilidad real de datos, ventanas del benchmark, la moneda, el tratamiento de intervalos perdidos y el estimador temporal. El estudio con datos autorizados deberá medir la sensibilidad por régimen y horario, comparar correlaciones, contribuciones, volatilidad y drawdown, y verificar timestamps y huecos contra una implementación independiente. La diferencia afecta a la muestra y a la anualización; la aprobación corresponde a un perfil versionado separado. No hay cambios en los contratos congelados, en la API de métricas observadas ni en Statistical Levels.
