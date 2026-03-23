'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import { usePathname } from 'next/navigation'
import { ConnectButton } from '@rainbow-me/rainbowkit'
import { LayoutDashboard, Users, Activity, Sun, Moon, ChevronLeft, ChevronRight } from 'lucide-react'
import { useDisconnect } from 'wagmi'

function Sidebar({ collapsed, onToggle }) {
  const pathname = usePathname()
  const nav = [
    { href: '/', label: 'Dashboard', icon: LayoutDashboard },
    { href: '/requests', label: 'Requests', icon: Activity },
    { href: '/agents', label: 'Agents', icon: Users },
    { href: '/streams', label: 'Streams', icon: Activity },
  ]

  return (
    <aside
      className={`relative h-screen border-r border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col transition-all duration-200 ${
        collapsed ? 'w-20' : 'w-60'
      }`}
    >
      <div className={`flex items-center justify-between px-3 py-4 ${collapsed ? 'flex-col gap-2' : ''}`}>
        {!collapsed && (
          <Link href="/" className="flex items-center gap-2">
            <Image
              src="/logo.png"
              alt="Pyrosome"
              width={42}
              height={42}
              className="rounded-lg"
              priority
            />
            <span className="text-base font-semibold tracking-tight">Pyrosome</span>
          </Link>
        )}
        {collapsed && (
          <Link
            href="/"
            className="flex items-center justify-center h-12 w-12 rounded-xl bg-white/80 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 shadow-sm"
          >
            <Image
              src="/logo.png"
              alt="Pyrosome"
              width={32}
              height={32}
              className="rounded-lg"
              priority
            />
          </Link>
        )}
      </div>
      <nav className={`flex-1 space-y-1 ${collapsed ? 'px-3' : 'px-2'}`}>
        {nav.map((item) => {
          const Icon = item.icon
          const active = pathname === item.href
          return (
              <Link
                key={item.href}
                href={item.href}
                title={collapsed ? item.label : undefined}
                className={`flex items-center rounded-lg text-sm transition-colors border-l-2 ${
                  collapsed ? 'justify-center px-0 py-2.5' : 'gap-3 px-3 py-2'
                } ${
                  active
                    ? 'bg-purple-50 text-purple-800 border-purple-500 dark:bg-purple-600/20 dark:text-purple-100'
                    : 'text-slate-700 hover:bg-slate-100 border-transparent dark:text-slate-300 dark:hover:bg-slate-900'
                }`}
              >
              <Icon className={`${collapsed ? 'w-5 h-5' : 'w-4 h-4'}`} />
              {!collapsed && <span>{item.label}</span>}
            </Link>
          )
        })}
      </nav>
      {!collapsed && (
        <div className="px-3 py-3 border-t border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-500">
          <p>Pyrosome · Somnia Testnet</p>
        </div>
      )}
      <button
        onClick={onToggle}
        className="absolute -right-3 top-1/2 -translate-y-1/2 inline-flex items-center justify-center w-7 h-14 rounded-full border border-slate-300 bg-slate-100 text-slate-600 shadow-sm hover:bg-slate-200 hover:border-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 dark:hover:border-slate-500 transition-colors"
        aria-label="Toggle sidebar"
      >
        {collapsed ? <ChevronRight className="w-3 h-3" /> : <ChevronLeft className="w-3 h-3" />}
      </button>
    </aside>
  )
}

export default function DashboardShell({ children }) {
  const pathname = usePathname()
  const [collapsed, setCollapsed] = useState(false)
  // Start with a fixed theme on both server and initial client render to avoid hydration mismatch
  const [theme, setTheme] = useState('dark')

  // On mount, sync theme state with stored preference / DOM
  useEffect(() => {
    if (typeof window === 'undefined') return

    const root = window.document.documentElement
    const stored = window.localStorage.getItem('theme')
    const initial = stored === 'light' || stored === 'dark' ? stored : 'dark'

    // Apply stored/initial theme once on mount
    root.classList.remove('light', 'dark')
    root.classList.add(initial)
    setTheme(initial)
  }, [])

  // Whenever theme state changes, update the root classes
  useEffect(() => {
    if (typeof window === 'undefined') return
    const root = window.document.documentElement
    root.classList.remove('light', 'dark')
    root.classList.add(theme)
  }, [theme])

  const toggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark'
    window.localStorage.setItem('theme', next)
    setTheme(next)
  }

  const { disconnect, isPending: disconnecting } = useDisconnect()

  const pageMeta = (() => {
    if (pathname.startsWith('/requests')) {
      return {
        title: 'Requests',
        subtitle: 'Create and monitor Pyrosome oracle requests.',
      }
    }
    if (pathname.startsWith('/agents')) {
      return {
        title: 'Agents',
        subtitle: 'Registered Pyrosome agents and their reputation.',
      }
    }
    if (pathname.startsWith('/streams')) {
      return {
        title: 'Streams',
        subtitle: 'Requests and answers as written into Somnia Data Streams.',
      }
    }
    // default dashboard meta
    return {
      title: 'Dashboard',
      subtitle:
        'Overview of recent Pyrosome requests and answers. Use the Requests page to submit new queries.',
    }
  })()

  return (
    <div className="flex h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100 overflow-hidden">
      <Sidebar collapsed={collapsed} onToggle={() => setCollapsed((v) => !v)} />
      <main className="flex-1 flex flex-col min-w-0">
        <header className="border-b border-slate-200 dark:border-slate-800 px-4 py-3 bg-slate-50 dark:bg-slate-950/80">
          <div className="max-w-6xl mx-auto w-full flex items-center justify-between gap-4">
            <div>
              <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-50">
                {pageMeta.title}
              </h1>
              <p className="text-xs text-slate-600 dark:text-slate-400">{pageMeta.subtitle}</p>
            </div>
            <div className="flex items-center gap-3">
              <button
                onClick={toggleTheme}
                className="inline-flex items-center justify-center w-9 h-9 rounded-full border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900/80 dark:text-slate-300 dark:hover:bg-slate-800 transition-colors"
                aria-label="Toggle theme"
              >
                {theme === 'dark' ? (
                  <Sun className="w-4 h-4" />
                ) : (
                  <Moon className="w-4 h-4" />
                )}
              </button>
              <ConnectButton.Custom>
                {({ account, chain, openConnectModal, mounted }) => {
                  const connected = mounted && account && chain

                  return (
                    <button
                      type="button"
                      disabled={!!(connected && disconnecting)}
                      onClick={connected ? () => disconnect() : openConnectModal}
                      className="inline-flex items-center gap-2 rounded-full border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 hover:bg-slate-100 disabled:opacity-60 disabled:cursor-not-allowed dark:border-slate-700 dark:bg-slate-900/80 dark:text-slate-100 dark:hover:bg-slate-800 transition-colors"
                    >
                      {connected ? (
                        <>
                          <span className="max-w-[120px] truncate">{account.displayName}</span>
                          <span className="text-[10px] text-slate-400 hidden sm:inline">
                            {chain.name}
                          </span>
                          <span className="text-[10px] text-purple-700 dark:text-purple-300">
                            Disconnect
                          </span>
                        </>
                      ) : (
                        <span>Connect wallet</span>
                      )}
                    </button>
                  )
                }}
              </ConnectButton.Custom>
            </div>
          </div>
        </header>
        <div className="flex-1 overflow-y-auto">
          <div className="max-w-6xl mx-auto w-full px-4 py-4 space-y-6">{children}</div>
        </div>
      </main>
    </div>
  )
}

