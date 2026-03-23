'use client'

import { useEffect, useState } from 'react'
import { WagmiProvider } from 'wagmi'
import { RainbowKitProvider, getDefaultConfig, darkTheme, lightTheme } from '@rainbow-me/rainbowkit'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { defineChain } from 'viem'
import '@rainbow-me/rainbowkit/styles.css'

// Somnia Testnet chain
const somniaTestnet = defineChain({
  id: 50312,
  name: 'Somnia Testnet',
  nativeCurrency: {
    decimals: 18,
    name: 'Somnia Test Token',
    symbol: 'STT',
  },
  rpcUrls: {
    default: {
      http: ['https://api.infra.testnet.somnia.network'],
    },
  },
  blockExplorers: {
    default: { name: 'Somnia Explorer', url: 'https://shannon-explorer.somnia.network' },
  },
})

// Create RainbowKit config with SSR support
// WalletConnect is optional - use dummy ID if not provided (will show warnings but still work)
const walletConnectProjectId = process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID || '00000000000000000000000000000000'

const wagmiConfig = getDefaultConfig({
  appName: 'Pyrosome Oracle',
  projectId: walletConnectProjectId,
  chains: [somniaTestnet],
  ssr: true,
})

export function Providers({ children, initialState }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            refetchOnWindowFocus: false,
            staleTime: 1000 * 60 * 5, // 5 minutes
          },
        },
      }),
  )

  const [rkTheme, setRkTheme] = useState(() =>
    lightTheme({
      accentColor: '#9333ea',
      accentColorForeground: '#ffffff',
      borderRadius: 'large',
    }),
  )

  useEffect(() => {
    const getMode = () => {
      if (typeof window === 'undefined') return 'light'
      const stored = window.localStorage.getItem('theme')
      if (stored === 'dark' || stored === 'light') return stored
      const root = window.document.documentElement
      return root.classList.contains('dark') ? 'dark' : 'light'
    }

    const apply = () => {
      const mode = getMode()
      if (mode === 'dark') {
        setRkTheme(
          darkTheme({
            accentColor: '#9333ea',
            accentColorForeground: '#ffffff',
            borderRadius: 'large',
          }),
        )
      } else {
        setRkTheme(
          lightTheme({
            accentColor: '#9333ea',
            accentColorForeground: '#ffffff',
            borderRadius: 'large',
          }),
        )
      }
    }

    apply()

    const onStorage = (e) => {
      if (e.key === 'theme') apply()
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  return (
    <WagmiProvider config={wagmiConfig} initialState={initialState}>
      <QueryClientProvider client={queryClient}>
        <RainbowKitProvider theme={rkTheme}>
          {children}
        </RainbowKitProvider>
      </QueryClientProvider>
    </WagmiProvider>
  )
}
