# Contributing to Remoto

Thanks for your interest in contributing to Remoto! This guide will help you get started.

## Project Structure

```
remoto/
├── cli/          # Node.js CLI (npm: remotosh)
└── web/          # Next.js web app (Vercel)
```

## Local Development Setup

### Prerequisites

- Node.js 18+
- npm
- A Supabase project (free tier works)

### 1. Clone the repo

```bash
git clone https://github.com/pablostanley/Remoto.git
cd Remoto
```

### 2. Set up the web app

```bash
npm install
cp web/.env.example web/.env.local
```

Put your Supabase project's URL and publishable key in `web/.env.local`. Remoto only uses
Realtime, so there are no tables to create.

```bash
npm run dev
```

### 3. Run the CLI against it

```bash
REMOTO_WEB_URL=http://localhost:3000 npm run dev:cli
```

### Tests

```bash
npm test
```

## How a session works

The CLI makes a random secret and puts it after the `#` in the link. The channel name and the
encryption keys come from that secret, on both ends. Supabase Realtime carries the messages but
can't read them. `cli/lib/channel.js` has the encryption and connection, `cli/lib/host.js` is the
computer's end and `web/lib/phone.ts` is the phone's. `web/lib/channel.js` is a copy: run
`npm run sync:channel` after changing the original.

## Common Issues

### `posix_spawnp failed` or `spawn-helper` errors

This means node-pty needs to be rebuilt for your system:

```bash
npm uninstall -g remotosh && npm install -g remotosh
```

If that doesn't work, install build tools:
- **macOS**: `xcode-select --install`
- **Linux**: `sudo apt install build-essential`

Run `remoto doctor` for diagnostics.

## Pull Requests

1. Fork the repo
2. Create a feature branch (`git checkout -b feature/cool-thing`)
3. Make your changes
4. Test locally
5. Commit with a descriptive message
6. Push and open a PR

## Security

- Never commit `.env` files or secrets
- The CLI filters sensitive environment variables (see `SENSITIVE_ENV_PATTERNS` in `cli/bin/remoto.js`)
- Report security issues privately to [Pablo on X](https://x.com/pablostanley)

## Questions?

Open an issue or reach out on Twitter [@pablostanley](https://twitter.com/pablostanley).
