"""Collect the six reviewed listings using PFL's local R1 Python source adapter."""
import argparse
import json
from pathlib import Path
from uuid import uuid4

REGISTRY = 'b42ff24463e798a1c8c6427ccd054c9d08225ce4c0dd49e96db52d4ed1c4e380'


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--range', choices=['1Y', 'MAX'], default='MAX')
    parser.add_argument('--output', type=Path, default=Path('pfl-yahoo-local.json'))
    args = parser.parse_args()
    if args.output.exists():
        parser.error('Output already exists. Select a new --output path.')
    try:
        from portfolio_fragility.operational_history import acquire_request, catalog, load_registry
    except ImportError:
        parser.error('The local PFL R1 operational adapter is required.')
    from portfolio_fragility.yahoo_evidence import EXPECTED_STACK, installed_stack
    if installed_stack() != EXPECTED_STACK:
        parser.error('The R1 source requires ' + ', '.join(f'{key}=={value}' for key, value in EXPECTED_STACK.items()))
    registry = load_registry()
    source = catalog(registry)
    if source['registry_digest'] != REGISTRY:
        parser.error('This adapter uses a different review registry.')
    request = {'asset_ids': [asset['asset_id'] for asset in source['assets']],
               'range': args.range, 'request_id': uuid4().hex}
    result = acquire_request(request, registry)
    if result['status'] != 'PREVIEW_READY':
        failures = []
        for asset in result['assets']:
            evidence = asset.get('qualification', {})
            reasons = evidence.get('qualification_gaps') or [asset.get('reason_code', evidence.get('profile_conformance_for_attachment', asset['acquisition_status']))]
            failures.append(asset['display_ticker'] + '=' + '/'.join(map(str, reasons)))
        parser.error('Acquisition incomplete: ' + ', '.join(failures))
    content = json.dumps(result, ensure_ascii=False, allow_nan=False, separators=(',', ':'))
    with args.output.open('x', encoding='utf-8') as out:
        out.write(content)
    print(args.output)


if __name__ == '__main__':
    main()
