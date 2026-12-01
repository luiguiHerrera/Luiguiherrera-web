"""Reproduce one SPY source qualification offline. Inputs are private, authorized originals."""

import argparse
from collections import defaultdict
from datetime import date, datetime, timedelta
from decimal import Decimal as D, localcontext
from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path
import re
from xml.etree import ElementTree as ET
from zipfile import ZipFile


SOURCE = '6f552c38263643a74a503e8c819e981c5a67c63136010874dab9896daf39d577'
ISSUER = '3ab1338548d32a9813aeb292f2cf7b5bf67d8e85fdc53c3b3e1db6cd296cedc7'
START, END = '2024-01-02', '2026-11-30'
NAMESPACE = {'x': 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}


def require(condition, message):
    if not condition:
        raise ValueError(message)


def verified_file(path, digest):
    data = path.read_bytes()
    require(sha256(data).hexdigest() == digest, 'Unreviewed source edition')
    return data


def distribution_schedule(content, end=END, require_horizon=False):
    require(len(content) <= 16_000_000, "Oversized issuer workbook")
    latest_spy_distribution = None
    with ZipFile(BytesIO(content)) as archive:
        require(sum(entry.file_size for entry in archive.infolist()) <= 96_000_000, "Oversized expanded workbook")
        text = ET.fromstring(archive.read('xl/sharedStrings.xml'))
        rows = ET.fromstring(archive.read('xl/worksheets/sheet1.xml'))
    strings = [''.join(n.text or '' for n in entry.findall('.//x:t', NAMESPACE))
               for entry in text.findall('x:si', NAMESPACE)]
    schedule = defaultdict(D)
    for number, row in enumerate(rows.findall('.//x:row', NAMESPACE)):
        cells = {}
        for cell in row.findall('x:c', NAMESPACE):
            column = re.sub(r'\d+', '', cell.attrib['r'])
            value = cell.findtext('x:v', default='', namespaces=NAMESPACE)
            if cell.get('t') == 's':
                value = strings[int(value)]
            cells[column] = value.strip()
        if number == 0:
            require([cells[k] for k in 'BCD GHI'.replace(' ', '')] == [
                'TICKER', 'CUSIP', 'EX-DATE', 'DIVIDEND ($)', 'SHORT TERM CAPITAL GAIN ($)',
                'LONG TERM CAPITAL GAIN ($)'], 'Changed issuer column semantics')
        if cells.get('B') != 'SPY':
            continue
        require(cells['C'] == '78462F103', 'Listing collision')
        ex_date = (datetime.strptime(cells['D'], '%m/%d/%Y').date() if '/' in cells['D']
                   else date(1899, 12, 30) + timedelta(days=int(cells['D'])))
        distribution = sum(D(cells.get(k) or 0) for k in 'GHI')
        if distribution > 0 and (latest_spy_distribution is None or latest_spy_distribution < ex_date):
            latest_spy_distribution = ex_date
        if START < ex_date.isoformat() <= end:
            schedule[ex_date.isoformat()] += distribution
    if require_horizon:
        require(latest_spy_distribution and latest_spy_distribution >= date.fromisoformat(end),
                "Issuer workbook does not establish SPY distributions through the successor horizon")
    return schedule


def corroborate(series_file, issuer_file, new_grid=None):
    if new_grid is None:
        raw = verified_file(series_file, SOURCE)
        actions = verified_file(issuer_file, ISSUER)
        end = END
    else:
        raw, actions = series_file.read_bytes(), issuer_file.read_bytes()
        require(new_grid[0] == START and new_grid[-1] > END, 'Unexpected review horizon')
        end = new_grid[-1]
    series = json.loads(raw, parse_float=D, parse_int=D)
    schedule = distribution_schedule(actions, end, require_horizon=new_grid is not None)
    require(series['ticker'] == 'SPY' and series['source'] == {'close':'Tiingo','tri':'ETFIQ'}, 'Unexpected sources')
    require('ex-date' in series['triBasis'] and 'tri' in series['cite']['etfiq_fields'], 'Unexpected return basis')
    closes_check = series['checks']['issuerCloses']
    require(closes_check and closes_check['compared'] > 0 and closes_check['compared'] == closes_check['agree'], 'Issuer close check failed')
    vendor_check = series['checks']['vendorAdjusted']
    if new_grid is None:
        require(closes_check == {'compared':32, 'agree':32} and vendor_check == {'dividends':136, 'missing':0, 'differs':2}, 'Changed frozen controls')
    dates, closes, tri = (series[k] for k in ('dates','close','tri'))
    require(len(dates) == len(closes) == len(tri), 'Misaligned data')
    first, last = dates.index(START), dates.index(end)
    window = dates[first:last+1]
    require(window == sorted(set(window)) and (window == new_grid if new_grid is not None else len(window) == 731), 'Unexpected grid')
    require(set(schedule).issubset(window[1:]) and (len(schedule) >= 11 if new_grid is not None else len(schedule) == 11), 'Missing distribution session')
    # JSON omits trailing zeros. For this frozen source edition the most precise
    # published TRI in the window has 3 fractional digits. A single uniform rounding
    # quantum avoids granting larger error margins to individual unpadded levels.
    precision = max(-x.as_tuple().exponent for x in tri[first:last+1]); require(precision == 3, 'Unexpected TRI precision')
    half_step = D(5).scaleb(-1-precision)
    max_bps, max_day, failed = D(0), None, []
    for i in range(first+1,last+1):
        d = dates[i]
        mark, prior_mark, level, prior = closes[i], closes[i-1], tri[i], tri[i-1]
        require(min(mark, prior_mark, level, prior) > half_step, 'Invalid mark or return level')
        numerator = mark + schedule.get(d, D(0))
        # Cross multiplication gives the exact pass/fail decision even when the ratio recurs.
        if (numerator*(prior+half_step) < prior_mark*(level-half_step)
                or numerator*(prior-half_step) > prior_mark*(level+half_step)):
            failed.append(d)
        error_bps = abs(level/prior - numerator/prior_mark) * 10000
        if error_bps > max_bps:
            max_bps, max_day = error_bps, d
    return {
        'protocol': 'SPY_ETFIQ_TRI_ISSUER_EX_DATE_REVIEW/1', 'scope': {'start':START,'end':end,'valuations':len(window)},
        'sources': {'tri': 'https://etfiq.com/data/series/spy.json', 'tri_sha256': sha256(raw).hexdigest(),
            'issuer': 'https://www.ssga.com/us/en/individual/resources/documents/etf-dividend-distributions',
            'issuer_download': 'https://www.ssga.com/library-content/products/fund-data/etfs/us/spdr-etf-historical-distributions.xlsx',
            'issuer_sha256':sha256(actions).hexdigest(), 'issuer_cusip':'78462F103'},
        'tri_publisher':'ETFIQ (etfiq.com)', 'third_party_close_source':'Tiingo.com',
        'issuer_close_checks_reported_by_ETFIQ': {k:int(v) for k,v in closes_check.items()},
        'vendor_adjusted_historical_warnings_reported_by_ETFIQ': {**{k:int(v) for k,v in vendor_check.items()},'dates_provided':False},
        'days_tested':last-first, 'distinct_issuer_ex_dates':len(schedule), 'terminal_quantization_half_width':str(half_step),
        'maximum_absolute_error_basis_points':str(max_bps.quantize(D('0.000000000001'))), 'maximum_error_date':max_day,
        'dates_outside_endpoint_rounding':failed,
        'interpretation':('All interval returns compared to (closing_price + issuer_distributions_and_capital_gains) / previous_close. Private operands are not redistributed. ' + ('The two full-history vendor-adjusted flags are undated.' if new_grid is None else 'Full-history vendor-adjusted flags have no dates in the source.') + ' This evidence concerns the stated TRI and fixed interval only.')}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('etfiq_json',type=Path); parser.add_argument('issuer_xlsx',type=Path)
    args = parser.parse_args()
    with localcontext() as context:
        context.prec = 70
        report = corroborate(args.etfiq_json, args.issuer_xlsx)
    print(json.dumps(report,indent=2))
    raise SystemExit(1 if report['dates_outside_endpoint_rounding'] else 0)
