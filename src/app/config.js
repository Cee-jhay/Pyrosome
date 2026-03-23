import { getDefaultConfig } from 'connectkit'
import { defineChain } from 'viem'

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

// Get WalletConnect project ID from environment
const walletConnectProjectId = process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID || ''

// Create config with SSR support
const defaultConfig = getDefaultConfig({
  appName: 'Pyrosome Oracle',
  appDescription: 'Decentralized AI Oracle Protocol on Somnia',
  appUrl: 'https://pyrosome.xyz',
  appIcon: 'https://pyrosome.xyz/logo.png',
  chains: [somniaTestnet],
  walletConnectProjectId: walletConnectProjectId,
})

// Ensure SSR is enabled
export const config = {
  ...defaultConfig,
  ssr: true,
}
