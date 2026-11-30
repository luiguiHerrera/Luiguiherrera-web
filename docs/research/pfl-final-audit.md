# Portfolio Fragility Lab · Correcciones de auditoría

El commit web de referencia es `be3d7e1d950042249d1d9576b75034da4ed00f18`. El candidato Python se ejecuta desde `35284e9a5d59489e2bc449bccd98f91c52695598`. La comparación de regresión del motor web usa `32476dfbd36860e38b775d1c60e3a06280941705`.

## Qué se corrige

| Incidencia | Comprobación |
| --- | --- |
| Cobertura dibujada entre extremos | Los cuatro intervalos de la demo aparecen separados. Las sesiones cortas sin valoración, cierres y tramos sin cobertura se distinguen. La marca de estimación parte de los retornos efectivamente utilizados. |
| CSV descontextualizado | Cada fila tiene columnas de contexto con claves estables y el mismo número de campos. Los resultados sintéticos llevan `SYNTHETIC` en contenido y nombre. Los resultados de estrés y experimentos se etiquetan como hipotéticos. |
| Cero desplazado en barras | El origen, las marcas, las barras y sus extremos se proyectan con una transformación común. Se comprueba la geometría en píxeles. |
| Precisión excesiva en pantalla | Los números se redondean al visualizar. Las magnitudes no nulas que se redondearían a cero se muestran en notación científica. La tabla permite consultar el valor exacto. |
| Agrupación al eliminar efectivo | Los grupos del experimento se calculan con la submatriz de covarianza diaria de las posiciones positivas y el método de agrupación existente. La muestra y los pesos originales se conservan. |
| Evidencia y replay | Se distinguen valoraciones, retornos candidatos, utilizados y excluidos por huecos. El replay muestra la ventana solicitada y efectiva, el resultado y la recuperación del peor episodio. |
| Conformidad no acreditada en CI | La ejecución exige los 10.000 casos NumPy y sus 10.000 pares Python/TypeScript. Adjunta referencias, huellas, tolerancias, errores máximos y la primera divergencia si falla. |

## Cobertura e interpretación

La cobertura descriptiva se calcula por activo desde su primera hasta su última valoración. Con declaración diaria de lunes a viernes, el denominador cuenta los días de semana de ese periodo y resta los cierres declarados. Un día no listado como cierre permanece sujeto a esa declaración. La herramienta carece de un calendario de bolsa independiente y no puede distinguir si una ausencia declarada refleja un festivo no anotado. Más de siete días entre observaciones con sesiones esperadas se identifica como periodo sin cobertura. Con frecuencia o calendario no cualificados solo se dibujan observaciones puntuales. El overlay de la muestra estadística corresponde a pares de valoraciones utilizados por la estimación anualizada con factor 252.

Python v0.1 utiliza fechas comunes en parte de su API histórica. La web exige una rejilla idéntica entre posiciones activas y devuelve indisponibilidad antes de alterar la muestra por cuenta propia. La API candidata Python consume una rejilla rectangular ya cualificada. La equivalencia prueba resultados sobre los mismos insumos y calendarios declarados. Comparar dos carteras procesadas con diferentes políticas de alineación requiere comparar primero sus fechas efectivas. Cambiar la política histórica requeriría versionar esa evolución y auditar sus efectos.

La agrupación contrafactual es una composición en la capa web del algoritmo vigente con la submatriz y los pesos activos. Mantiene el mínimo de tres posiciones positivas y el rechazo de correlaciones degeneradas. No agrega campos al contrato compartido de métricas observadas ni modifica sus fixtures. El contrato `pfl-observed-metrics/0.1.0-rc.1` sigue como candidato.

## Consumo de los CSV

La primera fila contiene las cabeceras. Las columnas analíticas preceden a las columnas `pfl_*`. Los campos estructurados se serializan como JSON dentro de celdas CSV ordinarias. Se conserva el orden de la tabla y se distingue la fila total con `pfl_row_type`. Los valores no disponibles quedan vacíos y los ceros tienen representación numérica. Se usa punto decimal en el archivo para conservar la interoperabilidad. Las cadenas que podrían activar fórmulas se protegen antes de serializar. El archivo se genera en el navegador.

## Evidencia

El workflow de PFL conserva las pruebas existentes y adjunta capturas ES/EN, CSV generados con la demo, resultados Playwright y axe, cuatro informes Lighthouse y el informe cuantitativo. Los informes Lighthouse se comparan en condiciones de runner equivalentes. La arquitectura, las rutas y el resto de herramientas quedan fuera de la intervención.


## Rendimiento

En la medición móvil de referencia ambos idiomas obtuvieron 95. El elemento LCP fue la cabecera, con 2,74 s en español y 2,77 s en inglés. Lighthouse identificó que la imagen CSS se descubría tarde. La imagen panorámica conserva el recorte y se descubre ahora en el HTML con prioridad alta. Los módulos se montan al visitarlos y conservan su estado al cambiar de sección. La serie tabular extensa se construye al abrirla y los metadatos de histórico se resumen una vez por archivo.

El enlace compartido «Start» del encabezado inglés fue el único hallazgo de texto de enlaces en el SEO de la referencia. Su corrección corresponde a la navegación compartida del sitio.
