// The Supabase server function. The Claude key is read from Supabase secrets and never leaves the server.
import Anthropic from 'npm:@anthropic-ai/sdk@1.25.0';
import { createClient } from 'npm:@supabase/supabase-js@2.121.0';
import { handle } from './handler.js';
import { SYSTEM } from './prompt.js';

const ORIGINS = ['https://missshlomiyefet.github.io', 'http://localhost:3000'];
const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
const client = new Anthropic({ apiKey: Deno.env.get('ANTHROPIC_API_KEY'), maxRetries: 1, timeout: 120_000 });

const rpc = async (name: string, args: Record<string, unknown>) => {
  const { data, error } = await db.rpc(name, args);
  if (error) throw error;
  return data;
};

Deno.serve(async (req) => {
  const origin = req.headers.get('origin') ?? '';
  const headers = {
    'access-control-allow-origin': ORIGINS.includes(origin) ? origin : ORIGINS[0],
    'access-control-allow-headers': 'authorization, x-client-info, apikey, content-type',
    'access-control-allow-methods': 'POST, OPTIONS',
    'content-type': 'application/json; charset=utf-8',
    vary: 'origin',
  };
  if (req.method === 'OPTIONS') return new Response(null, { headers });
  const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers });
  if (req.method !== 'POST') return reply(405, { error: 'method' });

  // Who is asking comes from the sign-in token, never from the body.
  const token = req.headers.get('authorization')?.replace(/^Bearer /, '') ?? '';
  const { data: { user } } = await db.auth.getUser(token);
  if (!user) return reply(401, { error: 'signin', message: 'צריך להתחבר מחדש.' });

  try {
    const body = await req.json().catch(() => null);
    const { httpStatus, body: result } = await handle({ userId: user.id, body, rpc, client, system: SYSTEM });
    return reply(httpStatus, result);
  } catch (error) {
    console.error(error);
    return reply(500, { error: 'server', message: 'משהו השתבש אצלנו. נסו שוב.' });
  }
});
