'use client';

import Link from "next/link";
import Image from "next/image";
import { useState } from "react";
import { ArrowLeft, Terminal, Command, Heartbeat, Copy, Check } from "@phosphor-icons/react";

const DOCS_CONTENT = `# Remoto Documentation

## How it works

Remoto creates a secure tunnel between your terminal and your phone. When you run the CLI, it starts a shell on your computer and opens an encrypted channel. There are no accounts.

Scanning the QR code opens a web-based terminal on your phone that connects to the same session. Everything you type on your phone is sent to your local terminal, and all output is streamed back in real-time.

- Sessions expire after 1 hour
- If your phone loses signal, it reconnects and catches up
- Sensitive environment variables are filtered out

## Getting started

1. Install globally
   $ npm install -g remotosh

2. Start a session
   $ remoto

3. Scan the QR code with your phone

## CLI commands

- remoto: Start a new terminal session and display the QR code
- remoto doctor: Run diagnostics to check Node.js version, network connectivity, and node-pty
- remoto help: Show all available commands

## Troubleshooting

### posix_spawnp failed or spawn-helper errors
This usually means node-pty needs to be rebuilt for your system. Update to the latest version first:
$ npm install -g remotosh@latest

### Your computer isn't answering
Check that your computer is awake and that remoto is still running, then tap Retry. If you closed it, run remoto again and scan the new code.

### Run diagnostics
Use the doctor command to check your setup:
$ remoto doctor

## Security

Remoto is designed with security in mind:
- Terminal output and input are end-to-end encrypted. The key is in the link, after the #, and never reaches our servers
- Anyone with the link can control your terminal until the session ends, so keep it private
- Sensitive environment variables (API keys, secrets, tokens) are automatically filtered
- Sessions expire automatically after 1 hour
- We don't store your terminal output
`;

export default function DocsPage() {
  const [copied, setCopied] = useState(false);

  const handleCopyDocs = async () => {
    await navigator.clipboard.writeText(DOCS_CONTENT);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <main className="min-h-screen p-5 md:p-16 max-w-2xl mx-auto">
      <nav className="flex items-center justify-between mb-8">
        <div className="flex items-center gap-2">
          <Link href="/" className="flex items-center gap-2 hover:opacity-80 transition-opacity">
            <Image src="/logo.svg" alt="Remoto" width={28} height={28} />
            <span className="text-lg font-medium">remoto</span>
          </Link>
          <span className="text-muted-foreground">/</span>
          <span className="text-muted-foreground">docs</span>
        </div>
        <a
          href="https://github.com/pablostanley/Remoto"
          target="_blank"
          rel="noopener noreferrer"
          className="py-3 text-sm text-muted-foreground hover:text-foreground transition-colors"
        >
          GitHub
        </a>
      </nav>

      <div className="space-y-12">
        {/* Header */}
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <Link href="/" className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors">
              <ArrowLeft size={16} />
              Back to home
            </Link>
            <button
              onClick={handleCopyDocs}
              className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors"
              title="Copy docs for LLM"
            >
              {copied ? (
                <>
                  <Check size={16} weight="bold" />
                  Copied
                </>
              ) : (
                <>
                  <Copy size={16} />
                  Copy page
                </>
              )}
            </button>
          </div>
          <h1 className="text-4xl font-medium tracking-tight">Documentation</h1>
          <p className="text-muted-foreground text-lg">
            Learn how to use Remoto to control your terminal from your phone.
          </p>
        </div>

        {/* How it works */}
        <section className="space-y-6">
          <h2 className="text-xl font-medium">How it works</h2>
          <div className="bg-card border border-border rounded-lg p-4 md:p-6 space-y-4">
            <p className="text-muted-foreground leading-relaxed">
              Remoto creates a secure tunnel between your terminal and your phone. When you run the CLI,
              it starts a shell on your computer and opens an encrypted channel. There are no accounts.
            </p>
            <p className="text-muted-foreground leading-relaxed">
              Scanning the QR code opens a web-based terminal on your phone that connects to the same session.
              Everything you type on your phone is sent to your local terminal, and all output is streamed back in real-time.
            </p>
            <div className="pt-2 space-y-2 text-sm">
              <div className="flex items-start gap-2">
                <span className="w-1 h-1 rounded-full bg-muted-foreground mt-2"></span>
                <span className="text-muted-foreground">Sessions expire after 1 hour</span>
              </div>
              <div className="flex items-start gap-2">
                <span className="w-1 h-1 rounded-full bg-muted-foreground mt-2"></span>
                <span className="text-muted-foreground">If your phone loses signal, it reconnects and catches up</span>
              </div>
              <div className="flex items-start gap-2">
                <span className="w-1 h-1 rounded-full bg-muted-foreground mt-2"></span>
                <span className="text-muted-foreground">Sensitive environment variables are filtered out</span>
              </div>
            </div>
          </div>
        </section>

        {/* Getting started */}
        <section className="space-y-6">
          <h2 className="text-xl font-medium">Getting started</h2>
          <div className="space-y-4">
            <div className="flex gap-4">
              <span className="flex-shrink-0 w-6 h-6 rounded-full bg-muted flex items-center justify-center text-xs font-medium">1</span>
              <div className="space-y-2 flex-1">
                <p className="text-sm font-medium">Install globally</p>
                <code className="block bg-card border border-border rounded-lg p-3 md:p-4 font-mono text-sm">
                  <span className="text-muted-foreground select-none">$ </span>npm install -g remotosh
                </code>
              </div>
            </div>

            <div className="flex gap-4">
              <span className="flex-shrink-0 w-6 h-6 rounded-full bg-muted flex items-center justify-center text-xs font-medium">2</span>
              <div className="space-y-2 flex-1">
                <p className="text-sm font-medium">Start a session</p>
                <code className="block bg-card border border-border rounded-lg p-3 md:p-4 font-mono text-sm">
                  <span className="text-muted-foreground select-none">$ </span>remoto
                </code>
              </div>
            </div>

            <div className="flex gap-4">
              <span className="flex-shrink-0 w-6 h-6 rounded-full bg-muted flex items-center justify-center text-xs font-medium">3</span>
              <p className="text-sm pt-0.5">Scan the QR code with your phone</p>
            </div>
          </div>
        </section>

        {/* CLI Commands */}
        <section className="space-y-6">
          <h2 className="text-xl font-medium">CLI commands</h2>
          <p className="text-muted-foreground">
            The <code className="px-1.5 py-0.5 bg-muted rounded text-sm font-mono">remoto</code> CLI supports the following commands:
          </p>

          <div className="space-y-3">
            <CommandCard
              icon={<Terminal size={18} />}
              command="remoto"
              description="Start a new terminal session and display the QR code"
            />
            <CommandCard
              icon={<Heartbeat size={18} />}
              command="remoto doctor"
              description="Run diagnostics to check Node.js version, network connectivity, and node-pty"
            />
            <CommandCard
              icon={<Command size={18} />}
              command="remoto help"
              description="Show all available commands"
            />
          </div>
        </section>

        {/* Troubleshooting */}
        <section className="space-y-6">
          <h2 className="text-xl font-medium">Troubleshooting</h2>

          <div className="space-y-4">
            <div className="bg-card border border-border rounded-lg p-4 md:p-6 space-y-3">
              <h3 className="font-medium">posix_spawnp failed or spawn-helper errors</h3>
              <p className="text-sm text-muted-foreground">
                This usually means node-pty needs to be rebuilt for your system. Update to the latest version first:
              </p>
              <code className="block bg-muted rounded-lg p-3 font-mono text-sm">
                npm install -g remotosh@latest
              </code>
            </div>

            <div className="bg-card border border-border rounded-lg p-4 md:p-6 space-y-3">
              <h3 className="font-medium">Your computer isn&apos;t answering</h3>
              <p className="text-sm text-muted-foreground">
                Check that your computer is awake and that remoto is still running, then tap Retry.
                If you closed it, run remoto again and scan the new code.
              </p>
            </div>

            <div className="bg-card border border-border rounded-lg p-4 md:p-6 space-y-3">
              <h3 className="font-medium">Run diagnostics</h3>
              <p className="text-sm text-muted-foreground">
                Use the doctor command to check your setup:
              </p>
              <code className="block bg-muted rounded-lg p-3 font-mono text-sm">
                remoto doctor
              </code>
            </div>
          </div>
        </section>

        {/* Security */}
        <section className="space-y-6">
          <h2 className="text-xl font-medium">Security</h2>
          <div className="bg-card border border-border rounded-lg p-4 md:p-6 space-y-4">
            <p className="text-muted-foreground leading-relaxed">
              Remoto is designed with security in mind:
            </p>
            <ul className="space-y-2 text-sm text-muted-foreground">
              <li className="flex items-start gap-2">
                <span className="w-1 h-1 rounded-full bg-muted-foreground mt-2"></span>
                <span>Terminal output and input are end-to-end encrypted. The key is in the link, after the #, and never reaches our servers</span>
              </li>
              <li className="flex items-start gap-2">
                <span className="w-1 h-1 rounded-full bg-muted-foreground mt-2"></span>
                <span>Sensitive environment variables (API keys, secrets, tokens) are automatically filtered</span>
              </li>
              <li className="flex items-start gap-2">
                <span className="w-1 h-1 rounded-full bg-muted-foreground mt-2"></span>
                <span>Anyone with the link can control your terminal until the session ends, so keep it private</span>
              </li>
              <li className="flex items-start gap-2">
                <span className="w-1 h-1 rounded-full bg-muted-foreground mt-2"></span>
                <span>Sessions expire automatically after 1 hour</span>
              </li>
              <li className="flex items-start gap-2">
                <span className="w-1 h-1 rounded-full bg-muted-foreground mt-2"></span>
                <span>We don&apos;t store your terminal output</span>
              </li>
            </ul>
          </div>
        </section>
      </div>

      <footer className="mt-24 text-sm text-muted-foreground">
        send feedback to <a href="https://x.com/pablostanley" target="_blank" rel="noopener noreferrer" className="hover:text-foreground transition-colors">pablo stanley</a>
      </footer>
    </main>
  );
}

function CommandCard({ icon, command, description }: { icon: React.ReactNode; command: string; description: string }) {
  return (
    <div className="bg-card border border-border rounded-lg p-3 md:p-4 flex items-start gap-3 md:gap-4">
      <div className="flex-shrink-0 w-8 h-8 rounded-lg bg-muted flex items-center justify-center text-muted-foreground">
        {icon}
      </div>
      <div className="flex-1 min-w-0">
        <code className="font-mono text-sm font-medium">{command}</code>
        <p className="text-sm text-muted-foreground mt-1">{description}</p>
      </div>
    </div>
  );
}
