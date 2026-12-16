// Execute the actual parser and both public financial entry points, independent of Python's verdicts.
import { createReadStream, createWriteStream } from 'node:fs';
import { once } from 'node:events';
import { resolve, join } from 'node:path';
import { createInterface } from 'node:readline';
import { pathToFileURL } from 'node:url';

const [tree, directory, prefix] = process.argv.slice(2);
if (!tree || !directory || !prefix) throw new Error('Expected source checkout, synthetic corpus directory and output prefix');
const intake = await import(pathToFileURL(resolve(tree, 'lib/portfolio-fragility/intake.ts')));
for (const family of ['class', 'money', 'paired']) {
  const output = createWriteStream(join(directory, prefix + '-' + family + '.jsonl'));
  const input = createInterface({input:createReadStream(join(directory, family + '.jsonl')), crlfDelay:Infinity});
  for await (const row of input) {
    const {id, source} = JSON.parse(row);
    const parsed = intake.interpretBrokerCsv(intake.readBrokerCsv(source));
    if (parsed.kind !== 'ibkr') throw new Error('Unrecognized synthetic Activity statement at ' + id);
    const {audit, positions, asOf, baseCurrency, cashDeclared} = parsed;
    const nav = intake.reconcileBroker(audit, positions, asOf, baseCurrency, audit.fx);
    const ledger = intake.valueCurrentPositions(positions, asOf, baseCurrency, audit.fx, cashDeclared);
    const result = {
      id, status:nav.status, eligible:nav.completeEligible, reconstructed:nav.reconstructed,
      difference:nav.difference, declared:nav.declared, ledgerAccepted:ledger.errors.length === 0,
      stockIncluded:nav.includedIndices.some(i => positions[i].asset === 'SYN-MARK'),
      ledgerTotal:ledger.total, ledgerNative:ledger.positions.find(p => p.asset === 'SYN-MARK')?.marketValue ?? null,
      controls:(nav.classControls ?? []).map(({line, label, declared, actual, status, difference}) =>
        ({line, label, declared, actual, status, difference})),
    };
    if (!output.write(JSON.stringify(result) + '\n')) await once(output, 'drain');
  }
  output.end();
  await once(output, 'finish');
}
