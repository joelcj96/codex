import { readFileSync, existsSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
const __dir = dirname(fileURLToPath(import.meta.url));
const paths = [resolve(__dir,'../../../../.env'),resolve(__dir,'../../../.env'),resolve(process.cwd(),'apps/api/.env'),resolve(process.cwd(),'.env')];
for (const p of paths) { if (existsSync(p)) { for (const line of readFileSync(p,'utf8').split('\n')) { const m = line.match(/^([A-Z_][A-Z0-9_]*)=(.*)$/); if (m && m[1] && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^['"]|['"]$/g,'').trim(); } break; } }