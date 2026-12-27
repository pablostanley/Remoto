import type { Metadata } from 'next';
import Link from 'next/link';
import { TacoLogo } from '@/components/TacoLogo';

export const metadata: Metadata = { title: 'Update Remoto' };

// Older CLI versions send people here to log in or open a session.
export default function UpdatePage() {
  return (
    <main className="min-h-[100dvh] flex flex-col items-center justify-center p-6 text-center">
      <TacoLogo size={64} />
      <h1 className="text-2xl font-medium mt-6 mb-2">Remoto has a new version</h1>
      <p className="text-muted-foreground mb-6 max-w-sm">
        There are no accounts anymore. Update on your computer, run it, and scan the code.
      </p>
      <code className="bg-card border border-border rounded-lg px-4 py-3 font-mono text-sm">
        npx remotosh@latest
      </code>
      <Link href="/" className="mt-8 py-3 text-sm text-muted-foreground hover:text-foreground transition-colors">
        How it works
      </Link>
    </main>
  );
}
