// Core logic of the print agent. Kept separate from agent.mjs so it can be tested without a printer.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { writeFile, rm, mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

const run = promisify(execFile);
const BUCKET = 'print-uploads';
export const PAPER_FOR_SUMATRA = { A4: 'A4', A3: 'A3', LEGAL: 'legal' };   // 4x6 uses the printer's own setting

/** Translate a request row into printer options. */
export function buildOptions(req, config) {
  const printer = (config.printers && config.printers[req.color_mode]) || '';
  return {
    printer,
    copies: req.copies || 1,
    monochrome: req.color_mode !== 'COLOR',
    duplex: req.sides === 'DOUBLE',
    paper: req.paper_size,
    pages: sanitizePages(req.page_range)
  };
}
/** Keep only things like "1-3,5"; anything else is ignored so it can never reach a command line. */
export function sanitizePages(text) {
  const t = String(text || '').replace(/\s+/g, '');
  return /^\d+(-\d+)?(,\d+(-\d+)?)*$/.test(t) ? t : '';
}

/** Send one file to the printer. Windows uses pdf-to-printer (bundled SumatraPDF); macOS/Linux use `lp`. */
export async function printFile(filePath, opt) {
  if (process.env.DRY_RUN) { console.log('   [dry run] would print', path.basename(filePath), JSON.stringify(opt)); return; }
  if (process.platform === 'win32') {
    const { print } = await import('pdf-to-printer');
    const o = { copies: opt.copies, monochrome: opt.monochrome, side: opt.duplex ? 'duplex' : 'simplex' };
    if (opt.printer) o.printer = opt.printer;
    if (opt.pages) o.pages = opt.pages;
    if (PAPER_FOR_SUMATRA[opt.paper]) o.paperSize = PAPER_FOR_SUMATRA[opt.paper];
    await print(filePath, o);
  } else {
    const args = [];
    if (opt.printer) args.push('-d', opt.printer);
    args.push('-n', String(opt.copies));
    if (opt.pages) args.push('-P', opt.pages);
    args.push('-o', opt.duplex ? 'sides=two-sided-long-edge' : 'sides=one-sided');
    if (opt.monochrome) args.push('-o', 'print-color-mode=monochrome');
    if (PAPER_FOR_SUMATRA[opt.paper]) args.push('-o', `media=${opt.paper}`);
    args.push(filePath);
    await run('lp', args);
  }
}

/** Claim a NEW request so two agents never print the same one. Returns the row, or null if someone else got it. */
export async function claim(client, id) {
  const { data, error } = await client.from('print_requests')
    .update({ status: 'PRINTING', error: null }).eq('id', id).eq('status', 'NEW').select().maybeSingle();
  if (error) throw error;
  return data;
}

/** Download, print and clean up one request. Throws if printing fails (the caller marks it FAILED). */
export async function processRequest(client, config, req, print = printFile) {
  const opt = buildOptions(req, config);
  const dir = await mkdtemp(path.join(tmpdir(), 'mlzs-print-'));
  try {
    for (const [i, f] of (req.files || []).entries()) {
      const { data, error } = await client.storage.from(BUCKET).createSignedUrl(f.path, 300);
      if (error || !data) throw error || new Error('Could not get a download link for ' + f.name);
      const resp = await fetch(data.signedUrl);
      if (!resp.ok) throw new Error(`Download failed for ${f.name} (HTTP ${resp.status})`);
      const ext = path.extname(f.name).toLowerCase().replace(/[^.a-z0-9]/g, '') || (f.type === 'application/pdf' ? '.pdf' : '.jpg');
      const local = path.join(dir, `${i + 1}${ext}`);
      await writeFile(local, Buffer.from(await resp.arrayBuffer()));
      console.log(`   printing ${f.name}`);
      await print(local, opt);
    }
    const paths = (req.files || []).map(f => f.path);
    if (paths.length) { const { error } = await client.storage.from(BUCKET).remove(paths); if (error) throw error; }
    const { error } = await client.from('print_requests').update({ status: 'PRINTED', handled_at: new Date().toISOString(), error: null }).eq('id', req.id);
    if (error) throw error;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** One polling pass. Returns how many requests were handled. */
export async function pollOnce(client, config, print = printFile) {
  const { data, error } = await client.from('print_requests').select('*').eq('status', 'NEW').order('created_at', { ascending: true }).limit(20);
  if (error) throw error;
  let handled = 0;
  for (const row of data || []) {
    const req = await claim(client, row.id);
    if (!req) continue;
    console.log(`[${new Date().toLocaleTimeString()}] ${req.ref_no} — ${req.requester_name}, ${req.copies} × ${req.color_mode}, ${req.files.length} file(s)`);
    try { await processRequest(client, config, req, print); console.log('   done'); handled++; }
    catch (err) {
      console.error('   FAILED:', err.message || err);
      await client.from('print_requests').update({ status: 'FAILED', error: String(err.message || err).slice(0, 300) }).eq('id', req.id);
    }
  }
  return handled;
}
