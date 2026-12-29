// Writes the addresses of what we deployed to src/chains/deployed.js.
import fs from 'node:fs';
import path from 'node:path';
import * as known from '../../src/chains/deployed.js';

export const root = path.join(import.meta.dirname, '../..');
/** What src/chains/deployed.js holds. Each chain updates its own part, so one run can deploy to several. */
export const deployed = { ...known };
export function save(part) {
  const { ARENA, XLM, SOL } = Object.assign(deployed, part);
  fs.writeFileSync(
    path.join(root, 'src/chains/deployed.js'),
    `// Written by scripts/deploy.js.\nexport const ARENA = '${ARENA}';\nexport const XLM = ${JSON.stringify(XLM)};\nexport const SOL = ${JSON.stringify(SOL, null, 2)};\n`,
  );
}
