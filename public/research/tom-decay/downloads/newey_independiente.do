version 18.5
set more off
args root destination
if `"`root'"' == "" {
    local root `"`c(pwd)'"'
}
if `"`destination'"' == "" {
    local destination `"`c(pwd)'/newey_independiente.csv"'
}
tempfile fitted
tempname results
postfile `results' str7 source byte regime long n tom_count double premium se using "`fitted'", replace
foreach dataset in yahoo french {
    import delimited "`root'/inputs/`dataset'.csv", clear asdouble
    gen double session = date(date, "YMD")
    sort session
    gen month = mofd(session)
    bysort month (session): gen byte tom = _n <= 3 | _n == _N
    if "`dataset'" == "yahoo" {
        replace tom = 0 if session == td(17aug2026)
        gen double ret = adj_close / adj_close[_n-1] - 1
    }
    else {
        gen double ret = (mkt_rf_pct + rf_pct) / 100
    }
    gen int regime = 1 + (session >= td(01jan1987)) + (session >= td(09apr2001)) + (session >= td(05sep2017)) + (session >= td(28may2024))
    gen seq = _n
    tsset seq
    forvalues i=1/5 {
        qui count if regime == `i' & !missing(ret)
        local n = r(N)
        local lag = floor(4*(`n'/100)^(2/9))
        qui count if regime == `i' & tom == 1 & !missing(ret)
        local nt = r(N)
        qui newey ret tom if regime == `i', lag(`lag')
        post `results' ("`dataset'") (`i') (`n') (`nt') (_b[tom]) (_se[tom])
    }
}
postclose `results'
use "`fitted'", clear
format premium se %24.17g
export delimited using "`destination'", datafmt
display "Verificación independiente completada."
