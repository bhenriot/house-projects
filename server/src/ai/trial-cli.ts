// Runs one real estimate and shows what came back. Every run uses some of Boris's Claude plan.
//   npm run trial -- "House Roof Insulation"
//   npm run trial -- "House Roof Insulation" --house "Roof area=95 m²"
//   npm run trial -- "Create a Compost system" --project "Compost bin=1 m³" --description "..."
//   npm run trial -- "..." --house "..." --after data/trial/<earlier>.json     re-estimate, keeping its other guesses
//   npm run trial -- "..." --dry-run     prints the prompt and calls nothing
// The result goes to data/trial/, with the CLI's raw events next to it.
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { type Estimate, Fact } from '@house/shared';
import { loadConfig } from '../config.js';
import { ClaudeCli } from './claude.js';
import { type EstimateInput, estimateProject, estimatePrompt } from './estimate.js';

function fact(text: string): Fact {
  const m = text.match(/^([^=]+)=\s*(\S+)(?:\s+(.+))?$/);
  if (!m) throw new Error(`Write a fact as "Roof area=95 m²", not "${text}"`);
  return Fact.parse({ label: m[1]!.trim(), value: m[2], unit: m[3] ?? null });
}

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    description: { type: 'string' },
    house: { type: 'string', multiple: true, default: [] },
    project: { type: 'string', multiple: true, default: [] },
    after: { type: 'string' },
    'dry-run': { type: 'boolean', default: false },
  },
});
const title = positionals.join(' ').trim();
if (!title) {
  console.error('usage: npm run trial -- "<title>" [--description "…"] [--house "Roof area=95 m²"] [--project "…"] [--dry-run]');
  process.exit(2);
}
// npm runs this from server/, so paths count from where the command was typed.
const after = values.after && path.resolve(process.env.INIT_CWD ?? '.', values.after);
const input: EstimateInput = {
  title,
  description: values.description,
  houseFacts: values.house.map(fact),
  projectFacts: values.project.map(fact),
  last: after ? (JSON.parse(fs.readFileSync(after, 'utf8')) as { estimate: Estimate }).estimate : undefined,
};
if (values['dry-run']) {
  console.log(estimatePrompt(input));
  process.exit(0);
}

const config = loadConfig();
const dir = path.join(config.DATA_DIR, 'trial');
fs.mkdirSync(dir, { recursive: true });
const name = `${new Date().toISOString().slice(0, 19).replace(/:/g, '')}-${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
const events = path.join(dir, `${name}.events.jsonl`);
const transport = new ClaudeCli({
  bin: config.CLAUDE_BIN,
  model: config.CLAUDE_MODEL,
  timeoutS: config.CLAUDE_TIMEOUT_S,
  token: config.CLAUDE_CODE_OAUTH_TOKEN,
  onLine: (line) => fs.appendFileSync(events, `${line}\n`),
});
const result = await estimateProject(transport, input);
fs.writeFileSync(path.join(dir, `${name}.json`), JSON.stringify({ input, ...result }, null, 2));
console.log(JSON.stringify({ ...result, hits: result.hits.length }, null, 2));
console.log(`saved: ${path.join(dir, name)}.json`);
