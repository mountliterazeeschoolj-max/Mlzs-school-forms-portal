// Quick self-test of the agent logic with a fake database and fake printer.
import assert from 'node:assert/strict';
import { buildOptions, sanitizePages, pollOnce } from './lib.mjs';

assert.equal(sanitizePages('1-3, 5'), '1-3,5');
assert.equal(sanitizePages('1; rm -rf /'), '');
const cfg = { printers: { BW: 'HP Mono', COLOR: 'Epson Colour' } };
assert.deepEqual(buildOptions({ color_mode:'COLOR', copies:3, sides:'DOUBLE', paper_size:'A3', page_range:'2-4' }, cfg),
  { printer:'Epson Colour', copies:3, monochrome:false, duplex:true, paper:'A3', pages:'2-4' });

const rows = [
  { id:'1', ref_no:'PAAA', requester_name:'A', status:'NEW', created_at:'2026-01-01', color_mode:'BW', copies:2, sides:'SINGLE', paper_size:'A4', page_range:null, files:[{path:'requests/PAAA/1_a.pdf',name:'a.pdf',type:'application/pdf'}] },
  { id:'2', ref_no:'PBBB', requester_name:'B', status:'NEW', created_at:'2026-01-02', color_mode:'COLOR', copies:1, sides:'SINGLE', paper_size:'A4', page_range:null, files:[{path:'requests/PBBB/1_b.pdf',name:'b.pdf',type:'application/pdf'}] }
];
const removed = [], printed = [];
const client = {
  from: () => {
    let filters = {}, patch = null, mode = 'select';
    const q = {
      select: () => { if (mode === 'select') mode = 'select'; return q; },
      eq: (k, v) => { filters[k] = v; return q; },
      order: () => q, limit: () => q,
      update: p => { patch = p; mode = 'update'; return q; },
      maybeSingle: async () => {
        const r = rows.find(x => x.id === filters.id && x.status === filters.status);
        if (!r) return { data: null, error: null };
        Object.assign(r, patch); return { data: { ...r }, error: null };
      },
      then: (res) => {
        if (mode === 'update') { const r = rows.find(x => x.id === filters.id); if (r) Object.assign(r, patch); return res({ error: null }); }
        return res({ data: rows.filter(x => x.status === filters.status).map(x => ({ ...x })), error: null });
      }
    };
    return q;
  },
  storage: { from: () => ({ createSignedUrl: async () => ({ data: { signedUrl: 'data:application/pdf;base64,JVBERi0xLjQ=' } }), remove: async p => { removed.push(...p); return { error: null }; } }) }
};
let n = 0;
const handled = await pollOnce(client, cfg, async (file, opt) => { n++; printed.push(opt.printer + ' x' + opt.copies); if (n === 2) throw new Error('printer offline'); });
assert.equal(handled, 1);
assert.equal(rows[0].status, 'PRINTED');
assert.equal(rows[1].status, 'FAILED');
assert.equal(rows[1].error, 'printer offline');
assert.deepEqual(removed, ['requests/PAAA/1_a.pdf']);   // failed request keeps its files for Retry
assert.deepEqual(printed, ['HP Mono x2', 'Epson Colour x1']);
console.log('agent tests passed');
