* El fantasma de una anomalía | Luigui Herrera
* Reproducción del estudio con los cortes publicados en agosto de 2026.
* Desde Stata: abre la carpeta descomprimida con cd y ejecuta do reproduce_tom_decay.do.
* También puedes pasar la carpeta del paquete como primer argumento y el destino como segundo.

version 18.5
args package_dir output_dir
if `"`package_dir'"' == "" {
    local package_dir `"`c(pwd)'"'
}
if `"`output_dir'"' == "" {
    local output_dir `"`c(pwd)'/tom_decay_outputs_v040"'
}

confirm file `"`package_dir'/qtomdecay.ado"'
confirm file `"`package_dir'/qtomdecay_core.py"'
confirm file `"`package_dir'/inputs/yahoo.csv"'
confirm file `"`package_dir'/inputs/french.csv"'
python script `"`package_dir'/verificar.py"', args("--paquete" "`package_dir'")
adopath ++ `"`package_dir'"'
capture program drop qtomdecay

qtomdecay ^GSPC, source(yahoo) from("1950-01-01") to("2026-08-17") ///
    data(`"`package_dir'/inputs/yahoo.csv"') ///
    save(`"`output_dir'/yahoo_sp500"') replace

qtomdecay USMKT, source(french) from("1950-01-01") to("2026-06-30") ///
    data(`"`package_dir'/inputs/french.csv"') ///
    save(`"`output_dir'/french_us_market"') replace

display as result "Estudio completo. Resultados en `output_dir'"
python script `"`package_dir'/verificar.py"', args("--paquete" "`package_dir'" "--resultados" "`output_dir'")
