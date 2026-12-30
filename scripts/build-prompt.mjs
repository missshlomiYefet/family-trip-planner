// The server function cannot read files, so it gets a copy of agent/prompt.md. Run after changing the prompt.
import { readFileSync, writeFileSync } from 'node:fs';

const text = readFileSync(new URL('../agent/prompt.md', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
writeFileSync(new URL('../supabase/functions/plan-trip/prompt.js', import.meta.url),
  `// Made by scripts/build-prompt.mjs from agent/prompt.md. Do not edit.\nexport const SYSTEM = ${JSON.stringify(text)};\n`);
