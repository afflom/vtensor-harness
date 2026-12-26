import { execFileSync } from 'node:child_process';
import { closeSync, openSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

// Emscripten prints through synchronous writes. Capture the full word stream
// in the private fixture directory so no pipe capacity limits the comparison.
export function fixtureOutput(cwd) {
  const path = join(cwd, 'words');
  return (command, args) => {
    const fd = openSync(path, 'w');
    try {
      execFileSync(command, args, { cwd, stdio: ['ignore', fd, 'inherit'] });
    } finally {
      closeSync(fd);
    }
    return readFileSync(path, 'utf8');
  };
}
