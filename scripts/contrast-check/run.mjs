import {readFile,writeFile} from 'node:fs/promises';
const src=await readFile(process.argv[2]+'/scripts/qa-web02-dashboard.mjs','utf8');
const mark='  report.axe.push({stage, area, ...result});';
if(src.split(mark).length!==2)throw new Error('Unrecognized candidate QA source');
await writeFile(new URL('native.mjs',import.meta.url),"import {inspectContrast} from './probe.mjs';\n"+src.replace(mark,mark+'\n  await inspectContrast(page,area,stage,report,output);'));
