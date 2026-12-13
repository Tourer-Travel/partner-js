import { rmSync } from 'node:fs';

for (const dir of process.argv.length > 2 ? process.argv.slice(2) : ['dist']) {
  rmSync(dir, { recursive: true, force: true });
}
