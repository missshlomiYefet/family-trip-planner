// US dollars per million tokens: input, cache write, cache read, output.
const PRICES = { 'claude-sonnet': [2, 2.5, 0.1, 10], 'claude-haiku': [0.1, 0.125, 0.01, 0.5], 'claude-opus': [5, 6.25, 0.5, 25] };
const parts = (u) => [u.input_tokens, u.cache_creation_input_tokens ?? 0, u.cache_read_input_tokens ?? 0, u.output_tokens];

export function costUsd(usage) {
  return usage.reduce((sum, u) => {
    const price = Object.entries(PRICES).find(([name]) => u.model.startsWith(name))?.[1] ?? PRICES['claude-opus'];
    return sum + parts(u).reduce((s, count, i) => s + (count * price[i]) / 1e6, 0);
  }, 0);
}

export function tokens(usage) {
  return usage.reduce((t, u) => {
    const [a, b, c, out] = parts(u);
    return { input: t.input + a + b + c, output: t.output + out };
  }, { input: 0, output: 0 });
}
