# Comprobación operativa antes de publicar

El productor lee la candidatura completa preparada por el proceso autorizado. La comprobación de sesiones se aplica entre la preparación y la publicación. Contrasta los cierres diarios de los 40 instrumentos, vinculados a los bytes del manifiesto mediante el SHA-256 de procedencia. Requiere que la validación original haya cubierto los 81 archivos. El reloj es el corte UTC sellado de esa adquisición.

- En los 38 instrumentos que cotizan en EE. UU., la fecha mínima es la sesión bursátil inmediatamente anterior al día UTC de adquisición. Puede recibirse el cierre del mismo día cuando ya haya finalizado la sesión regular, incluidos los cierres anticipados.
- En BTCUSD y ETHUSD, el último cierre admisible es el del día UTC anterior. Las marcas parciales de precio tienen una fecha propia.
- Una observación antigua, futura o incompatible bloquea la publicación completa. Se conserva el corte previo. El reintento autorizado puede reutilizar la adquisición sellada. Si la fuente ya estaba atrasada en ese archivo, el protocolo permite una nueva adquisición en el siguiente día autorizado. Se conserva el registro del intento rechazado.
- El control se ejecuta en el flujo hospedado para lotes preparados. Los no-op, replays históricos y validaciones cuantitativas mantienen sus procedimientos existentes.

El calendario de mercado 2024–2027 cubre las sesiones regulares de Nueva York, sus cambios de hora, las medias sesiones y el cierre extraordinario del 9 de enero de 2025. El conjunto de 1.004 horas UTC de cierre verificadas con exchange_calendars 4.11.3 (XNYS, un ISO UTC por línea) tiene SHA-256 `a0cd2175356f8624d7ffbfdd6f63017f67874eb4dd5f0654032456334dd9b372`. Revisar ante anuncios extraordinarios y antes de terminar el horizonte. La función de calendario se conserva idéntica en la candidata web y la candidata del productor.

Referencias del calendario: [NYSE, horarios y festivos](https://www.nyse.com/markets/hours-calendars), [Nasdaq, calendario de negociación](https://www.nasdaqtrader.com/Trader.aspx?id=Calendar) y [NYSE, cierre extraordinario de 2025](https://ir.theice.com/press/news-details/2024/The-New-York-Stock-Exchange-Will-Close-Markets-on-January-9-to-Honor-the-Passing-of-Former-President-Jimmy-Carter-on-National-Day-of-Mourning/default.aspx).

Prueba local: `node --test scripts/statistical-levels-candidate-sessions.test.mjs`.
