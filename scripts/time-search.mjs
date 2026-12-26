// Issue #3: time one Claude call with web search against Supabase's 150 second limit.
// Run: node scripts/time-search.mjs   (asks for the key; it is not shown or saved)
import readline from 'node:readline';

function askHidden(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl.question(question, (answer) => { rl.close(); process.stdout.write('\n'); resolve(answer.trim()); });
    rl._writeToOutput = () => {};
  });
}

const key = process.env.ANTHROPIC_API_KEY || await askHidden('Paste the Claude API key and press Enter (nothing will show): ');
const started = Date.now();
console.log('Calling Claude. This can take a minute or two...');

const res = await fetch('https://api.anthropic.com/v1/messages', {
  method: 'POST',
  headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
  body: JSON.stringify({
    model: 'claude-sonnet-5-6',
    max_tokens: 8000,
    output_config: { effort: 'medium' },
    tools: [{ type: 'web_search_20260209', name: 'web_search', max_uses: 3 }],
    messages: [{ role: 'user', content: 'מצא 3 צימרים בגליל העליון למשפחה של 8, עם קישור ומחיר משוער ללילה בשקלים. אם מחיר לא ידוע, כתוב "לא נמצא".' }],
  }),
});

const data = await res.json();
const seconds = ((Date.now() - started) / 1000).toFixed(1);
if (!res.ok) {
  console.log(`Failed after ${seconds}s: ${res.status} ${data.error?.message}`);
  process.exitCode = 1;
} else {
const u = data.usage;
  const searches = u.server_tool_use?.web_search_requests ?? 0;
  const input = u.input_tokens + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0);
  const cost = (input * 2 + u.output_tokens * 10) / 1e6 + searches * 0.01;
  console.log(data.content.filter((b) => b.type === 'text').map((b) => b.text).join(''));
  // Saved next to the script (ignored by Git) to see why a search failed. It holds no key.
  const { writeFileSync } = await import('node:fs');
  writeFileSync(new URL('last-result.json', import.meta.url), JSON.stringify({ seconds, searches, usage: u, stop_reason: data.stop_reason, content: data.content }, null, 2));
  console.log('\n--- RESULT (copy from here) ---');
  console.log({ seconds: Number(seconds), stop_reason: data.stop_reason, searches, input_tokens: input, output_tokens: u.output_tokens, approx_cost_usd: Number(cost.toFixed(3)) });
}
