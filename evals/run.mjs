// Run: npm run evals   (options: -- --runs 3, -- --only unknown-price)
// Costs money: each case calls Claude. Stops at --max-usd (default 1).
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import readline from 'node:readline';
import { parseArgs } from 'node:util';
import Anthropic from '@anthropic-ai/sdk';
import { runAgent, MODEL, EFFORT, SYSTEM, TOOLS } from '../agent/agent.js';
import { grade, judgeWording, JUDGE_MODEL } from './grader.js';
import { costUsd, tokens } from './cost.js';

const { values: options } = parseArgs({ options: { runs: { type: 'string', default: '1' }, only: { type: 'string' }, 'max-usd': { type: 'string', default: '1' } } });
const here = (name) => new URL(name, import.meta.url);
const RUBRIC = `1. Written in Hebrew.
2. Addresses the reader in the plural or in neutral wording, never in masculine or feminine singular.
3. Clear to a parent: says what was planned, or why nothing was planned.`;

function askHidden(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl.question(question, (answer) => { rl.close(); process.stdout.write('\n'); resolve(answer.trim()); });
    rl._writeToOutput = () => {};
  });
}

const apiKey = process.env.ANTHROPIC_API_KEY || (process.stdin.isTTY ? await askHidden('Paste the Claude API key and press Enter (nothing will show): ') : '');
if (!apiKey) {
  console.error('No Claude API key. On GitHub, add the repository secret ANTHROPIC_API_KEY.');
  process.exit(1);
}
const client = new Anthropic({ apiKey });
const all = JSON.parse(readFileSync(here('cases.json'), 'utf8'));
const cases = options.only ? all.filter((c) => c.id === options.only) : all;
const runs = Number(options.runs);
const maxUsd = Number(options['max-usd']);
const usage = [];
const rows = [];
let passed = 0;
let done = 0;

outer: for (const testCase of cases) {
  for (let run = 1; run <= runs; run++) {
    if (costUsd(usage) >= maxUsd) { console.log(`Stopped: reached $${maxUsd}.`); break outer; }
    const result = await runAgent({ client, request: testCase.request, search: async () => testCase.places });
    usage.push(...result.usage);
    const failures = grade(testCase.expect, result);
    const answer = result.text || result.saved?.plan.summary || '';
    const wording = await judgeWording(client, answer, RUBRIC);
    usage.push(wording.usage);
    if (!wording.pass) failures.push(`wording: ${wording.reason}`);
    done++;
    if (!failures.length) passed++;
    console.log(`${failures.length ? 'FAIL' : 'pass'}  ${testCase.id}  ${failures.join('; ')}`);
    rows.push(`| ${testCase.id} | ${testCase.about} | ${failures.length ? `❌ ${failures.join('; ').replaceAll('|', '/')}` : '✅'} |`);
  }
}

const { input, output } = tokens(usage);
const cost = costUsd(usage).toFixed(3);
const summary = `${passed} of ${done} passed · ${input} input and ${output} output tokens · about $${cost}`;
console.log(`\n${summary}`);
const report = `# Last eval run\n\n${new Date().toISOString().slice(0, 10)} · ${MODEL} (effort ${EFFORT}), wording judged by ${JUDGE_MODEL}\n\n${summary}\n\n| Case | What it checks | Result |\n|---|---|---|\n${rows.join('\n')}\n`;
writeFileSync(here('last-run.md'), report);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, report);

// Only a complete run of every case goes into the history.
if (options.only || done !== cases.length * runs) process.exit(passed === done && done ? 0 : 1);
const history = here('history.csv');
const header = 'date,model,effort,version,passed,total,input_tokens,output_tokens,cost_usd\n';
if (!existsSync(history)) writeFileSync(history, header);
const before = readFileSync(history, 'utf8').trim().split('\n').slice(1).at(-1)?.split(',');
const version = createHash('sha256').update(SYSTEM + JSON.stringify(TOOLS)).digest('hex').slice(0, 8);
const line = [new Date().toISOString().slice(0, 10), MODEL, EFFORT, version, passed, done, input, output, cost].join(',') + '\n';
appendFileSync(history, line);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `\nHistory line: \`${line.trim()}\`\n`);

// The gate: fail when the pass rate drops below the last recorded run.
if (before && passed / done < Number(before[4]) / Number(before[5])) {
  console.error(`The pass rate dropped (was ${before[4]} of ${before[5]}).`);
  process.exit(1);
}
