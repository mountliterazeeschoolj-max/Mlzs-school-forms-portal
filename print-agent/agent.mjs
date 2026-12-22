// School Print Agent — run this on the computer that is connected to the printer.
import { readFile } from 'node:fs/promises';
import { createClient } from '@supabase/supabase-js';
import { pollOnce } from './lib.mjs';

const config = JSON.parse(await readFile(new URL('./config.json', import.meta.url), 'utf8'));
if (!config.adminEmail || config.adminEmail.includes('example.com')) { console.error('Please edit config.json first (admin email and password).'); process.exit(1); }

const client = createClient(config.supabaseUrl, config.supabaseAnonKey, { auth: { persistSession: false, autoRefreshToken: true } });
const { error } = await client.auth.signInWithPassword({ email: config.adminEmail, password: config.adminPassword });
if (error) { console.error('Could not sign in:', error.message); process.exit(1); }

console.log('School Print Agent is running. Leave this window open.');
console.log(`Checking for print requests every ${config.pollSeconds || 10} seconds.`);
if (config.autoPrint === false) console.log('autoPrint is OFF in config.json — nothing will be printed automatically.');

let busy = false;
async function tick() {
  if (busy || config.autoPrint === false) return;
  busy = true;
  try { await pollOnce(client, config); }
  catch (err) { console.error('Check failed:', err.message || err); }
  finally { busy = false; }
}
await tick();
setInterval(tick, (config.pollSeconds || 10) * 1000);
