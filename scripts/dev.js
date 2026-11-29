const { spawn } = require('child_process');
const path = require('path');

const rootDir = path.resolve(__dirname, '..');

function runProcess(name, command, args, cwd) {
  const child = spawn(command, args, {
    cwd,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });

  child.on('exit', (code) => {
    if (code !== null && code !== 0) {
      console.error(`[${name}] exited with code ${code}`);
    }
  });

  return child;
}

const serverProc = runProcess('server', 'npm', ['run', 'dev'], path.join(rootDir, 'server'));
const clientProc = runProcess('client', 'npm', ['run', 'dev'], path.join(rootDir, 'client'));

function cleanup() {
  serverProc.kill('SIGINT');
  clientProc.kill('SIGINT');
  process.exit(0);
}

process.on('SIGINT', cleanup);
process.on('SIGTERM', cleanup);
