# Precisión de valoraciones y conciliación PFL

## Reproducción sobre producción

Se extrajo `lib/portfolio-fragility` de `ff0debce14b70ddac0e4482b93bb2ba02e5ee55f` mediante `git archive`. Ante una posición JPY con cantidad `3`, precio `100.20` y valor `301`, `valueCurrentPositions` devolvió un error `valuation` en la fila, `deriveTrade` devolvió `null` y `reconcileBroker` devolvió `RECONCILED` con NAV 301. El control de posición usaba 0,005 y un límite relativo de 0,01 %. El control de conciliación usaba la unidad menor del yen y añadía un margen de coma flotante. En la revisión las tres entradas aceptan la posición. Si el mismo extracto declara `301.00`, la incertidumbre declarada disminuye a 0,005 JPY y las tres rechazan la discrepancia de 0,40 JPY.

## Decisión contable

Los controles previos a la normalización de pesos usan decimales (coeficiente entero y exponente decimal). Conservan la precisión impresa después de interpretar los separadores del archivo, también en notación científica. Los campos originales y el registro de correcciones permanecen disponibles para revisar el origen. Las reglas se aplican al importe bruto de una operación, al valor de mercado declarado, al NAV y a cada control patrimonial. La comisión se contabiliza aparte.

| Campo | Tratamiento |
|---|---|
| Cantidad de unidades | Las unidades asentadas en cuenta son exactas, incluso cuando son fraccionarias. Un proveedor que declare cantidades redondeadas requiere las unidades contabilizadas antes de aplicar esta regla. |
| Precio unitario | Si el precio tiene paso impreso `h`, la incertidumbre de una marca calculada es `abs(cantidad) × h/2`. Un precio muy redondeado y una posición grande pueden explicar una diferencia económica considerable. En ese caso hacen falta datos más precisos para certificarla. |
| Importe monetario declarado | Su margen es `min(paso impreso, unidad monetaria menor)/2`. Con los tres campos presentes se exige `abs(cantidad × precio − importe) ≤ margen del importe`. La igualdad exacta con el límite es admisible. Se conservan el valor declarado y el producto independientes. |
| Valor calculado sin importe declarado | Se emplea el producto exacto. En un contraste de totales, el margen de esa línea es el menor entre media unidad monetaria, y `abs(cantidad) × min(paso del precio, unidad monetaria)/2`. Se aplica también el límite por línea cuando el precio se publica con pocos decimales. |
| Efectivo nominal | La cantidad o valoración declarada se expresa en su propia moneda. Cantidad y valor deben concordar exactamente si se han declarado ambos. El precio a la par es exacto. |
| Divisa | La relación al corte es la cifra de conversión declarada y se usa como multiplicador decimal exacto del importe y de su margen. Un extracto con tipos insuficientes para justificar su NAV necesita un FX o contravalor más preciso. El motor conserva cifras de FX significativas incluso cuando dos valores distintos coincidirían en `Number`. |
| Control por clase y NAV | Se suman exactamente los importes incluidos en ese control. El límite es la suma de sus márgenes convertidos más el margen del subtotal o NAV. La diferencia es declarado menos reconstruido. El código decide con decimales y luego convierte los valores presentados. |
| Representación | Un producto no nulo que se transformaría en cero o infinito resulta inadmisible. Como protección al exponer los resultados numéricos al motor web se mantiene `4 × ε × magnitud ≤ unidad monetaria menor`, evaluado como `magnitud ≤ 2⁵⁰ × unidad`. Ese límite no incrementa la tolerancia de conciliación. |

Se utiliza la lista vigente ISO 4217 publicada por SIX el 17-09-2026. SHA-256 del XML consultado `33139b438657d1cee116ba737807ea71d19d6de4b90f799a09c56f0cc6a1b0ff`. USD, EUR, GBP y CHF usan dos decimales contables. JPY y KRW usan cero. KWD y BHD usan tres. El redondeo de pagos físicos en efectivo no cambia la unidad contable de CHF. La lista se fija en el código para que los navegadores utilicen las mismas unidades. Los códigos sin unidad monetaria asignada o ajenos a la lista requieren una regla explícita. Los periodos que necesiten una denominación histórica retirada requieren su propia referencia temporal. [ISO 4217, agencia de mantenimiento SIX](https://www.six-group.com/en/products-services/financial-information/market-reference-data/data-standards.html) · [Lista de monedas vigente, XML](https://www.six-group.com/dam/download/financial-information/data-center/iso-currrency/lists/list-one.xml)

## Pruebas reproducibles

`lib/portfolio-fragility/monetary-precision.test.ts` contrasta el mismo caso desde las posiciones actuales, el bruto de la operación y la conciliación de un Activity Statement sintético. Cubre los ocho códigos, el punto exacto del umbral y perturbaciones inferiores al último bit de un número binario en ambos lados del corte. También verifica participaciones fraccionarias, importes minúsculos, pérdida de representabilidad, cambios multimoneda y la propagación de márgenes al NAV. El corpus contable Decimal independiente genera sus propias expectativas sobre las decisiones y magnitudes de la muestra ampliada en CI.
