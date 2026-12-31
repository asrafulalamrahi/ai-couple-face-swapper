import { Sparkles, Cpu } from 'lucide-react'
import type { BackendHealth } from '../types'

interface HeaderProps {
  backendHealth: BackendHealth
}

export default function Header({ backendHealth }: HeaderProps) {
  const statusLabel = backendHealth.available
    ? `${backendHealth.engine} Connected`
    : 'Browser AI Ready • Private'

  return (
    <header className="w-full border-b border-[rgba(99,102,241,0.12)] bg-[var(--color-void)]/60 backdrop-blur-md sticky top-0 z-40">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex items-center justify-between gap-3">
        {/* Logo */}
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[var(--color-uv-start)] via-[var(--color-uv-mid)] to-[var(--color-plasma-start)] flex items-center justify-center shadow-lg shadow-[var(--color-uv-start)]/20 flex-shrink-0">
            <Sparkles className="w-5 h-5 text-white" />
          </div>
          <div className="min-w-0">
            <h1
              className="text-lg font-bold tracking-tight bg-gradient-to-r from-[var(--color-uv-start)] via-[var(--color-uv-mid)] to-[var(--color-cyan-mid)] bg-clip-text text-transparent truncate"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              CoupleSwap Studio
            </h1>
            <p className="text-xs text-[var(--color-ghost)] -mt-0.5 truncate">
              AI Couple Face Swapper
            </p>
          </div>
        </div>

        {/* Status Badge */}
        <div className="flex items-center gap-2.5 flex-shrink-0">
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-full bg-emerald-500/10 text-emerald-300 border border-emerald-500/25">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
            <Cpu className="w-3.5 h-3.5 hidden sm:inline" />
            <span>{statusLabel}</span>
          </span>
        </div>
      </div>
    </header>
  )
}
