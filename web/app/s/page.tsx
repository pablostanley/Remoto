'use client';

export const dynamic = 'force-dynamic';

import { useEffect, useRef, useState, useCallback } from 'react';
import nextDynamic from 'next/dynamic';
import {
  Drawer,
  DrawerContent,
  DrawerHeader,
  DrawerTitle,
} from '@/components/ui/drawer';
import { RealtimeClient } from '@supabase/realtime-js';
import { connectChannel, isSecret } from '@/lib/channel.js';
import { createPhone, type PhoneState } from '@/lib/phone';
import { TacoLogo } from '@/components/TacoLogo';
import type { TerminalHandle } from '@/components/Terminal';
import { DotsThreeVertical, XSquare, Link, ArrowClockwise, Power } from '@phosphor-icons/react';

// Dynamic import to avoid SSR issues with xterm
const Terminal = nextDynamic(() => import('@/components/Terminal'), {
  ssr: false,
  loading: () => (
    <div className="flex items-center justify-center h-full">
      <div className="text-muted-foreground">Loading terminal...</div>
    </div>
  ),
});

type Phone = Awaited<ReturnType<typeof createPhone>>;
type Status = PhoneState | 'invalid';

const STATUS_TEXT: Record<Status, string> = {
  connecting: 'connecting',
  connected: 'connected',
  'no-answer': 'no answer',
  ended: 'ended',
  invalid: 'invalid link',
};

const ENDED_TEXT: Record<string, string> = {
  expired: 'It reached the one hour limit. Run remoto again to start a new one.',
  exit: 'The terminal was closed on your computer.',
};

export default function SessionPage() {
  const [status, setStatus] = useState<Status>('connecting');
  const [reason, setReason] = useState<string>();
  const [notice, setNotice] = useState('');
  const [showMenu, setShowMenu] = useState(false);
  const phoneRef = useRef<Phone | null>(null);
  const terminalRef = useRef<TerminalHandle | null>(null);
  const earlyOutputRef = useRef('');
  const sizeRef = useRef<[number, number] | null>(null);

  const sendCommand = useCallback((data: string) => phoneRef.current?.input(data) ?? false, []);

  const sendResize = useCallback((cols: number, rows: number) => {
    sizeRef.current = [cols, rows];
    phoneRef.current?.resize(cols, rows);
  }, []);

  const handleReady = useCallback((terminal: TerminalHandle | null) => {
    terminalRef.current = terminal;
    if (terminal && earlyOutputRef.current) {
      terminal.write(earlyOutputRef.current);
      earlyOutputRef.current = '';
    }
  }, []);

  useEffect(() => {
    // The secret is in the #fragment, so it never reaches the server.
    const secret = window.location.hash.slice(1);
    if (!isSecret(secret)) {
      setStatus('invalid');
      return;
    }

    let stopped = false;
    let phone: Phone | null = null;
    let retry: ReturnType<typeof setTimeout>;

    const start = async () => {
      try {
        const response = await fetch('/api/realtime');
        if (!response.ok) throw new Error(`server returned ${response.status}`);
        const config = await response.json();
        if (stopped) return;
        phone = await createPhone({
          secret,
          connect: (handlers) => connectChannel({ RealtimeClient, config, ...handlers }),
          onState: (next, why) => {
            if (stopped) return;
            setStatus(next);
            setReason(why);
          },
          onOutput: (data, replace) => {
            const terminal = terminalRef.current;
            if (terminal) {
              if (replace) terminal.reset();
              terminal.write(data);
            } else {
              earlyOutputRef.current = replace ? data : earlyOutputRef.current + data;
            }
          },
          onWarn: (minutes) => setNotice(`This session ends in ${minutes} minute${minutes === 1 ? '' : 's'}`),
        });
        if (stopped) {
          phone.close();
          return;
        }
        phoneRef.current = phone;
        if (sizeRef.current) phone.resize(...sizeRef.current);
      } catch {
        if (!stopped) retry = setTimeout(start, 3000);
      }
    };
    start();

    // Phones cut connections in the background, so check as soon as we're back.
    const onVisible = () => {
      if (document.visibilityState === 'visible') phoneRef.current?.wake();
    };
    const onOnline = () => phoneRef.current?.reconnect();
    // Scanning a new code can reuse this tab, which only changes the #fragment.
    const onHashChange = () => window.location.reload();
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', onOnline);
    window.addEventListener('hashchange', onHashChange);

    return () => {
      stopped = true;
      clearTimeout(retry);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('hashchange', onHashChange);
      phoneRef.current = null;
      phone?.close();
    };
  }, []);

  // Session actions
  const handleClearTerminal = () => {
    // Send clear screen sequence
    sendCommand('\x0c');
    setShowMenu(false);
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setShowMenu(false);
    } catch {
      // Fallback - select and copy
      const input = document.createElement('input');
      input.value = window.location.href;
      document.body.appendChild(input);
      input.select();
      document.execCommand('copy');
      document.body.removeChild(input);
      setShowMenu(false);
    }
  };

  const handleEndSession = () => {
    setShowMenu(false);
    phoneRef.current?.end();
  };

  const handleReconnect = () => {
    setShowMenu(false);
    phoneRef.current?.reconnect();
  };

  if (status === 'invalid' || status === 'ended') {
    const invalid = status === 'invalid';
    return (
      <main className="flex min-h-[100dvh] flex-col items-center justify-center p-8 text-center">
        <TacoLogo size={56} />
        <h1 className="text-foreground text-xl mt-6 mb-2">
          {invalid ? 'This link is incomplete' : 'Session ended'}
        </h1>
        <p className="text-muted-foreground mb-8 max-w-xs">
          {invalid
            ? 'Scan the QR code on your computer again.'
            : ENDED_TEXT[reason ?? ''] ?? 'Run remoto on your computer to start a new one.'}
        </p>
        <a href="/" className="bg-secondary hover:bg-secondary/80 px-6 py-3 rounded-lg transition-colors">
          Go home
        </a>
      </main>
    );
  }

  return (
    <main className="flex flex-col h-[100dvh] bg-[#0a0a0a] overflow-hidden">
      {/* Header bar */}
      <div className="shrink-0 flex items-center justify-between px-2 py-2 bg-background safe-area-top">
        {/* Logo button */}
        <button
          type="button"
          aria-label="Remoto home"
          onClick={() => window.location.href = '/'}
          className="w-11 h-11 flex items-center justify-center rounded-full hover:bg-secondary active:bg-secondary/80 transition-colors"
        >
          <TacoLogo className="w-6 h-6" />
        </button>

        {/* Terminal name + status */}
        <div className="flex flex-col items-center">
          <span className="text-xs text-foreground">remoto</span>
          <div className="flex items-center gap-1.5">
            <div
              className={`w-1.5 h-1.5 rounded-full ${
                status === 'connected'
                  ? 'bg-green-500'
                  : status === 'connecting'
                  ? 'bg-yellow-500 animate-pulse'
                  : 'bg-destructive'
              }`}
            />
            <span className="text-[10px] text-muted-foreground">
              {STATUS_TEXT[status]}
            </span>
          </div>
        </div>

        {/* Menu button */}
        <button
          type="button"
          aria-label="Session menu"
          onClick={() => setShowMenu(true)}
          className="w-11 h-11 flex items-center justify-center rounded-full hover:bg-secondary active:bg-secondary/80 transition-colors"
        >
          <DotsThreeVertical size={20} weight="bold" className="text-muted-foreground" />
        </button>
      </div>

      {notice && (
        <button
          type="button"
          onClick={() => setNotice('')}
          className="shrink-0 min-h-11 px-4 bg-yellow-500/10 text-yellow-500 text-xs"
        >
          {notice}
        </button>
      )}

      {/* Terminal. It stays on screen while reconnecting, so you don't lose your place. */}
      <div className="flex-1 min-h-0 overflow-hidden relative">
        <Terminal onData={sendCommand} onResize={sendResize} onReady={handleReady} />
        {status !== 'connected' && (
          <div className="absolute inset-x-4 top-4 z-10 rounded-xl border border-border bg-card p-4 text-sm" role="status">
            {status === 'connecting' ? (
              <span className="text-muted-foreground">Connecting to your computer...</span>
            ) : (
              <div className="flex items-center justify-between gap-4">
                <span className="text-muted-foreground">
                  Your computer isn&apos;t answering. Check that it&apos;s awake and remoto is still running.
                </span>
                <button
                  type="button"
                  onClick={handleReconnect}
                  className="shrink-0 h-11 px-4 rounded-full bg-primary text-primary-foreground active:bg-primary/80"
                >
                  Retry
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Session menu drawer */}
      <Drawer open={showMenu} onOpenChange={setShowMenu}>
        <DrawerContent className="bg-background border-border">
          <DrawerHeader className="border-b border-border">
            <DrawerTitle className="text-foreground text-center">Session Options</DrawerTitle>
          </DrawerHeader>

          <div className="p-4 space-y-2">
            {/* Clear terminal */}
            <button
              onClick={handleClearTerminal}
              className="w-full flex items-center gap-4 px-4 py-4 bg-card hover:bg-card/80 active:bg-card/60 border border-border rounded-xl text-left"
            >
              <XSquare size={20} className="text-muted-foreground" />
              <div>
                <div className="text-foreground text-sm font-medium">Clear Terminal</div>
                <div className="text-muted-foreground text-xs">Clear the screen</div>
              </div>
            </button>

            {/* Copy link */}
            <button
              onClick={handleCopyLink}
              className="w-full flex items-center gap-4 px-4 py-4 bg-card hover:bg-card/80 active:bg-card/60 border border-border rounded-xl text-left"
            >
              <Link size={20} className="text-muted-foreground" />
              <div>
                <div className="text-foreground text-sm font-medium">Copy Session Link</div>
                <div className="text-muted-foreground text-xs">Anyone with it can control your terminal</div>
              </div>
            </button>

            {/* Reconnect - only show when not connected */}
            {status !== 'connected' && (
              <button
                onClick={handleReconnect}
                className="w-full flex items-center gap-4 px-4 py-4 bg-card hover:bg-card/80 active:bg-card/60 border border-border rounded-xl text-left"
              >
                <ArrowClockwise size={20} className="text-muted-foreground" />
                <div>
                  <div className="text-foreground text-sm font-medium">Reconnect</div>
                  <div className="text-muted-foreground text-xs">Try to reconnect to the session</div>
                </div>
              </button>
            )}

            {/* End session. Only when connected, since the computer has to hear it. */}
            {status === 'connected' && (
              <button
                onClick={handleEndSession}
                className="w-full flex items-center gap-4 px-4 py-4 bg-destructive/10 hover:bg-destructive/20 active:bg-destructive/30 border border-destructive/30 rounded-xl text-left mt-4"
              >
                <Power size={20} className="text-destructive" />
                <div>
                  <div className="text-destructive text-sm font-medium">End Session</div>
                  <div className="text-destructive/60 text-xs">Close the terminal on your computer</div>
                </div>
              </button>
            )}
          </div>
        </DrawerContent>
      </Drawer>
    </main>
  );
}
