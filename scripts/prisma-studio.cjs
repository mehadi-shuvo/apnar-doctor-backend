#!/usr/bin/env node

const { spawn } = require('node:child_process');

const prismaBin =
  process.platform === 'win32'
    ? 'node_modules\\.bin\\prisma.cmd'
    : 'node_modules/.bin/prisma';

const userArgs = process.argv.slice(2);
const hasBrowserOption = userArgs.some(
  (arg) => arg === '--browser' || arg === '-b' || arg.startsWith('--browser='),
);

// Let Studio serve the UI without managing a browser child process. Some Linux
// browser launchers close their inherited stream immediately, which Prisma
// currently reports as ERR_STREAM_PREMATURE_CLOSE even though Studio is healthy.
const args = [
  'studio',
  ...(hasBrowserOption ? [] : ['--browser', 'none']),
  ...userArgs,
];
const child = spawn(prismaBin, args, {
  cwd: process.cwd(),
  env: process.env,
  stdio: ['inherit', 'pipe', 'pipe'],
});

child.stdout.pipe(process.stdout);

let stderrBuffer = '';
let skippingPrematureClose = false;

function flushStderr() {
  const lines = stderrBuffer.split(/\r?\n/);
  stderrBuffer = lines.pop() ?? '';

  for (const line of lines) {
    if (line.includes('[Prisma Studio] Error [ERR_STREAM_PREMATURE_CLOSE]')) {
      skippingPrematureClose = true;
      continue;
    }

    if (skippingPrematureClose) {
      if (line.trim() === '}') {
        skippingPrematureClose = false;
      }
      continue;
    }

    process.stderr.write(`${line}\n`);
  }
}

child.stderr.on('data', (chunk) => {
  stderrBuffer += chunk.toString();
  flushStderr();
});

child.on('close', (code, signal) => {
  if (stderrBuffer && !skippingPrematureClose) {
    process.stderr.write(stderrBuffer);
  }

  if (signal) {
    process.kill(process.pid, signal);
    return;
  }

  process.exit(code ?? 0);
});
