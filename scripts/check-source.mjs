// Gross production source size for 2.49, capped at 2.48.0. Tests are free.
import { statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const limit = 4_968_894;
const files = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard', 'src'], { encoding: 'utf8' });
const bytes = files.split('\0').filter(file => file && !file.includes('.test.') && !file.startsWith('src/test/'))
  .reduce((sum, file) => sum + (statSync(file, { throwIfNoEntry: false })?.size ?? 0), 0);
console.log(`Production source: ${bytes} bytes (2.48.0: ${limit})`);
if (bytes > limit) process.exitCode = 1;
