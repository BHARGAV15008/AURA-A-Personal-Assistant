import type { Metadata } from 'next';
import './globals.css';
import { initObservabilityStack } from '@/lib/observability-init';

if (typeof window === 'undefined') {
  initObservabilityStack();
}

export const metadata: Metadata = {
  title: 'AURA — Autonomous Universal Reasoning Assistant',
  description:
    'Local-first voice intelligence, living memory network, grounded RAG, background agents, and ROE-gated security copilot.',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <body
        suppressHydrationWarning
        className="min-h-screen bg-[#07090f] text-slate-200 antialiased selection:bg-indigo-500/30"
      >
        {children}
      </body>
    </html>
  );
}
