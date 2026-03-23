import './globals.css'
import { Providers } from './providers'
import DashboardShell from './dashboard-shell'

export const metadata = {
  title: 'Pyrosome Oracle',
  description: 'Pyrosome – decentralized AI oracle protocol on Somnia',
}

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>
        <Providers>
          <DashboardShell>{children}</DashboardShell>
        </Providers>
      </body>
    </html>
  )
}
