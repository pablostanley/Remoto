#!/usr/bin/env node

// Check for Bun runtime - node-pty doesn't work with Bun
if (typeof Bun !== 'undefined') {
  console.error('\n  Remoto requires Node.js to run.');
  console.error('  Please use: npx remotosh');
  console.error('  (bunx is not supported due to native module limitations)\n');
  process.exit(1);
}

import os from 'os';
import fs from 'fs';
import path from 'path';
import pty from 'node-pty';
import qrcode from 'qrcode-terminal';
import WebSocket from 'ws';
import chalk from 'chalk';
import { createRequire } from 'module';
import { RealtimeClient } from '@supabase/realtime-js';
import { connectChannel, createSecret } from '../lib/channel.js';
import { createHost } from '../lib/host.js';

// Configuration
const WEB_APP_URL = process.env.REMOTO_WEB_URL || 'https://remoto.pablostanley.com';
const MAX_SESSION_MS = 60 * 60 * 1000; // 1 hour
const WARN_BEFORE_MS = 5 * 60 * 1000;

// Sensitive environment variable patterns to filter out
const SENSITIVE_ENV_PATTERNS = [
  /^AWS_/i, /^AZURE_/i, /^GCP_/i, /^GOOGLE_/i,
  /^GITHUB_TOKEN$/i, /^GH_TOKEN$/i, /^GITLAB_/i,
  /^NPM_TOKEN$/i, /^DOCKER_/i, /^KUBERNETES_/i, /^K8S_/i,
  /SECRET/i, /PASSWORD/i, /PRIVATE_KEY/i, /API_KEY/i,
  /AUTH_TOKEN/i, /ACCESS_TOKEN/i, /REFRESH_TOKEN/i,
  /DATABASE_URL/i, /DB_PASSWORD/i, /POSTGRES_/i, /MYSQL_/i, /MONGO_/i, /REDIS_/i,
  /STRIPE_/i, /TWILIO_/i, /SENDGRID_/i, /MAILGUN_/i,
  /SUPABASE_/i, /FIREBASE_/i, /OPENAI_/i, /ANTHROPIC_/i, /SLACK_/i, /DISCORD_/i,
];

// Create sanitized environment for PTY
function getSanitizedEnv() {
  const env = { ...process.env };
  for (const key of Object.keys(env)) {
    if (SENSITIVE_ENV_PATTERNS.some(pattern => pattern.test(key))) {
      delete env[key];
    }
  }
  return env;
}

// Where messages travel. Asked for at startup so it can move without a new CLI release.
async function loadRealtimeConfig() {
  const response = await fetch(`${WEB_APP_URL}/api/realtime`, { signal: AbortSignal.timeout(10000) });
  if (!response.ok) throw new Error(`server returned ${response.status}`);
  const { url, key } = await response.json();
  if (!url || !key) throw new Error('server sent an incomplete answer');
  return { url, key };
}

// Detect shell
const shell = process.env.SHELL || (os.platform() === 'win32' ? 'powershell.exe' : 'zsh');

// node-pty ships its macOS spawn-helper without the executable bit and fixes it
// in an install script, which newer npm versions skip. Fix it at startup instead.
function ensureSpawnHelperExecutable() {
  if (os.platform() !== 'darwin') return;
  try {
    const require = createRequire(import.meta.url);
    const root = path.dirname(require.resolve('node-pty/package.json'));
    const helper = path.join(root, 'prebuilds', `darwin-${os.arch()}`, 'spawn-helper');
    const { mode } = fs.statSync(helper);
    if ((mode & 0o111) !== 0o111) fs.chmodSync(helper, mode | 0o111);
  } catch (e) {
    // Built from source, or not writable: checkPtyAvailable reports any real problem
  }
}

// Early check for node-pty native bindings
function checkPtyAvailable() {
  ensureSpawnHelperExecutable();
  try {
    const testPty = pty.spawn(shell, ['-c', 'exit 0'], {
      cols: 80,
      rows: 24,
      cwd: os.homedir(),
    });
    testPty.kill();
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err };
  }
}

function showPtyError(err) {
  console.error(chalk.red(`\n  native module error: ${err.message}\n`));

  if (err.message.includes('posix_spawnp') || err.message.includes('spawn-helper')) {
    console.log(chalk.yellow('  node-pty needs to be rebuilt for your system.\n'));
    console.log(chalk.white('  quick fix:\n'));
    console.log(chalk.cyan('    npm uninstall -g remotosh && npm install -g remotosh\n'));
    console.log(chalk.dim('  if that doesn\'t work, you may need build tools:'));
    if (os.platform() === 'darwin') {
      console.log(chalk.cyan('    xcode-select --install'));
    } else if (os.platform() === 'linux') {
      console.log(chalk.cyan('    sudo apt install build-essential  # debian/ubuntu'));
    }
    console.log(chalk.dim('\n  run `remoto doctor` for full diagnostics\n'));
  } else {
    console.log(chalk.dim('  run `remoto doctor` to diagnose the issue\n'));
  }
}

// Terminal dimensions
let cols = process.stdout.columns || 80;
let rows = process.stdout.rows || 24;

// Version
const VERSION = '2.0.0';

// Show help
function showHelp() {
  console.log(chalk.bold.white('\n  remoto') + chalk.dim(` v${VERSION}`));
  console.log(chalk.dim('  control your terminal from your phone\n'));
  console.log('  ' + chalk.bold('Usage:'));
  console.log('    remoto              Start a new session');
  console.log('    remoto doctor       Diagnose common issues');
  console.log('    remoto help         Show this help message');
  console.log('    remoto --version    Show version\n');
  console.log('  ' + chalk.bold('More info:'));
  console.log(chalk.dim('    https://remoto.pablostanley.com\n'));
}

// Show version
function showVersion() {
  console.log(`remotosh v${VERSION}`);
}

// Run diagnostics
async function runDoctor() {
  console.log(chalk.bold.white('\n  remoto doctor\n'));
  let issues = 0;

  // Check Node version
  const nodeVersion = process.version;
  const majorVersion = parseInt(nodeVersion.slice(1).split('.')[0], 10);
  if (majorVersion >= 20) {
    console.log(chalk.green(`  ✓ Node.js ${nodeVersion}`));
  } else {
    console.log(chalk.red(`  ✗ Node.js ${nodeVersion} (need v20+)`));
    issues++;
  }

  // Check platform/architecture
  console.log(chalk.green(`  ✓ platform: ${os.platform()} ${os.arch()}`));

  // Check shell
  console.log(chalk.green(`  ✓ shell: ${shell}`));

  // Check node-pty
  const ptyCheck = checkPtyAvailable();
  if (ptyCheck.ok) {
    console.log(chalk.green('  ✓ node-pty working'));
  } else {
    const errMsg = ptyCheck.error.message;
    console.log(chalk.red('  ✗ node-pty failed: ' + errMsg));
    issues++;

    // Provide specific fix based on error
    if (errMsg.includes('posix_spawnp') || errMsg.includes('spawn-helper')) {
      console.log(chalk.dim('    └─ native module not built for your system'));
      console.log(chalk.dim('    fix: npm uninstall -g remotosh && npm install -g remotosh'));
      if (os.platform() === 'darwin') {
        console.log(chalk.dim('    if that fails: xcode-select --install'));
      } else if (os.platform() === 'linux') {
        console.log(chalk.dim('    if that fails: sudo apt install build-essential'));
      }
    } else if (errMsg.includes('ENOENT')) {
      console.log(chalk.dim(`    └─ shell "${shell}" not found`));
      console.log(chalk.dim('    check your SHELL environment variable'));
    }
  }

  // Check network connectivity
  try {
    await loadRealtimeConfig();
    console.log(chalk.green('  ✓ network connectivity'));
  } catch (err) {
    console.log(chalk.red(`  ✗ network: cannot reach ${new URL(WEB_APP_URL).host} (${err.message})`));
    issues++;
  }

  console.log('');
  if (issues === 0) {
    console.log(chalk.green('  all good!\n'));
  } else {
    console.log(chalk.yellow(`  found ${issues} issue${issues > 1 ? 's' : ''}\n`));
  }
}

// Main
async function main() {
  const command = process.argv[2];

  // Handle commands
  switch (command) {
    case 'help':
    case '--help':
    case '-h':
      showHelp();
      process.exit(0);

    case '--version':
    case '-v':
      showVersion();
      process.exit(0);

    case 'status':
    case 'logout':
    case 'open':
      console.log(chalk.dim('\n  remoto has no accounts anymore, so there is nothing to log in to.'));
      console.log(chalk.dim('  run `remoto` to start a session\n'));
      process.exit(0);

    case 'doctor':
      await runDoctor();
      process.exit(0);

    case undefined:
      // No command - start session (fall through)
      break;

    default:
      // Unknown command
      console.log(chalk.red(`\n  unknown command: ${command}\n`));
      showHelp();
      process.exit(1);
  }

  // Start session
  console.clear();
  console.log(chalk.bold.white('\n  remoto'));
  console.log(chalk.dim('  control your terminal from your phone\n'));

  // Check node-pty before doing anything else
  const ptyCheck = checkPtyAvailable();
  if (!ptyCheck.ok) {
    showPtyError(ptyCheck.error);
    process.exit(1);
  }

  if (!process.stdin.isTTY) {
    console.error(chalk.red('  remoto needs an interactive terminal\n'));
    process.exit(1);
  }

  console.log(chalk.dim('  connecting...'));

  let config;
  try {
    config = await loadRealtimeConfig();
  } catch (err) {
    console.error(chalk.red(`\n  could not reach ${new URL(WEB_APP_URL).host}: ${err.message}`));
    console.log(chalk.dim('  check your internet connection, or run `remoto doctor`\n'));
    process.exit(1);
  }

  const secret = createSecret();
  let ptyProcess = null;
  let ending = false;

  // The secret goes after the #, which browsers keep to themselves.
  const connectionUrl = `${WEB_APP_URL}/s#${secret}`;

  const host = await createHost({
    secret,
    connect: (handlers) =>
      connectChannel({ RealtimeClient, transport: WebSocket, config, ...handlers }),
    onInput: (data) => ptyProcess?.write(data),
    onResize: (nextCols, nextRows) => ptyProcess?.resize(nextCols, nextRows),
    onPhones: (count, change) => {
      if (change > 0) {
        console.log(chalk.green(`\n  phone connected`) + (count > 1 ? chalk.dim(` (${count} devices)`) : '') + '\n');
      } else {
        console.log(chalk.yellow(`\n  phone disconnected${count > 0 ? ` (${count} remaining)` : ''}\n`));
      }
    },
    onEnd: () => finish('ended', 'session ended from your phone'),
    onLink: (up) => {
      if (up && !ptyProcess) {
        clearTimeout(connectTimeout);
        showQRCode();
        startPTY();
        startClock();
      }
    },
  });

  const connectTimeout = setTimeout(() => {
    console.error(chalk.red('\n  could not open a connection. try again in a minute\n'));
    process.exit(1);
  }, 20000);

  async function finish(reason, note, code = 0) {
    if (ending) return;
    ending = true;
    console.log(chalk.dim(`\n  ${note}\n`));
    await host.close(reason);
    ptyProcess?.kill();
    process.exit(code);
  }

  // Goes by the clock, since timers stop while the computer sleeps.
  function startClock() {
    const endsAt = Date.now() + MAX_SESSION_MS;
    let warned = false;
    setInterval(() => {
      const left = endsAt - Date.now();
      if (left <= 0) {
        finish('expired', 'session expired (1 hour limit)');
      } else if (left <= WARN_BEFORE_MS && !warned) {
        warned = true;
        const minutes = Math.ceil(left / 60000);
        console.log(chalk.yellow(`\n  session expiring in ${minutes} minute${minutes === 1 ? '' : 's'}\n`));
        host.warn(minutes);
      }
    }, 5000);
  }

  function showQRCode() {
    console.clear();
    console.log(chalk.bold.white('\n  remoto'));
    console.log(chalk.dim('  control your terminal from your phone\n'));

    qrcode.generate(connectionUrl, { small: true }, (qr) => {
      const indentedQr = qr.split('\n').map(line => '  ' + line).join('\n');
      console.log(indentedQr);
      console.log(chalk.dim(`\n  ${connectionUrl}\n`));
      console.log(chalk.dim('  scan the qr code or open the link on your phone'));
      console.log(chalk.dim('  end-to-end encrypted, expires in 60 minutes'));
      console.log(chalk.yellow('  ⚠ keep this link private - anyone with it can control your terminal'));
      console.log(chalk.dim('  tip: press Cmd+K (mac) or Ctrl+L (linux) to clear the screen\n'));
      console.log(chalk.dim('  waiting for connection...\n'));
      console.log(chalk.dim('─'.repeat(Math.min(cols, 60))));
    });
  }

  function startPTY() {
    try {
      const sanitizedEnv = getSanitizedEnv();
      ptyProcess = pty.spawn(shell, [], {
        name: 'xterm-256color',
        cols,
        rows,
        cwd: process.cwd(),
        env: sanitizedEnv,
      });
    } catch (err) {
      console.error(chalk.red(`\n  failed to start shell: ${err.message}\n`));

      // Provide helpful guidance for common errors
      if (err.message.includes('posix_spawnp') || err.message.includes('spawn-helper')) {
        console.log(chalk.yellow('  this usually means node-pty needs to be rebuilt for your system.\n'));
        console.log(chalk.white('  try these fixes:\n'));
        console.log(chalk.dim('    1. reinstall globally:'));
        console.log(chalk.cyan('       npm uninstall -g remotosh && npm install -g remotosh\n'));
        console.log(chalk.dim('    2. if that fails, install build tools first:'));
        if (os.platform() === 'darwin') {
          console.log(chalk.cyan('       xcode-select --install'));
        } else if (os.platform() === 'linux') {
          console.log(chalk.cyan('       sudo apt install build-essential  # debian/ubuntu'));
          console.log(chalk.cyan('       sudo dnf groupinstall "Development Tools"  # fedora'));
        }
        console.log(chalk.dim('\n    3. then reinstall remotosh\n'));
        console.log(chalk.dim('  run `remoto doctor` for more diagnostics\n'));
      } else if (err.message.includes('ENOENT')) {
        console.log(chalk.yellow(`  shell not found: ${shell}`));
        console.log(chalk.dim('  check your SHELL environment variable\n'));
      }

      process.exit(1);
    }

    ptyProcess.onData((data) => {
      process.stdout.write(data);
      host.output(data);
    });

    ptyProcess.onExit(({ exitCode }) => finish('exit', 'session ended', exitCode));

    process.stdout.on('resize', () => {
      cols = process.stdout.columns;
      rows = process.stdout.rows;
      if (ptyProcess) {
        ptyProcess.resize(cols, rows);
      }
    });

    process.stdin.setRawMode(true);
    process.stdin.resume();
    process.stdin.on('data', (data) => {
      if (ptyProcess) {
        ptyProcess.write(data.toString());
      }
    });
  }

  process.on('SIGINT', () => finish('ended', 'session ended'));
  process.on('SIGTERM', () => finish('ended', 'session ended'));
  process.on('SIGHUP', () => finish('ended', 'session ended'));
}

main().catch(err => {
  console.error(chalk.red(`  error: ${err.message}`));
  process.exit(1);
});
