'use client'

import { useEffect, useState } from 'react'

export default function AgentsPage() {
  const [agents, setAgents] = useState([])
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    const load = async () => {
      try {
        setLoading(true)
        const res = await fetch('/api/agents')
        if (!res.ok) {
          throw new Error('Failed to load agents')
        }
        const data = await res.json()
        setAgents(data.agents || [])
      } catch (e) {
        console.error('Error loading agents', e)
        setAgents([])
      } finally {
        setLoading(false)
      }
    }
    load()
  }, [])

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-950/60">
        {loading ? (
          <div className="py-8 text-center text-slate-500 text-sm dark:text-slate-400">
            <div className="inline-block w-6 h-6 border-2 border-slate-500 border-t-transparent rounded-full animate-spin mb-2" />
            <p>Loading agents...</p>
          </div>
        ) : agents.length === 0 ? (
          <div className="py-8 text-center text-slate-500 text-sm dark:text-slate-400">
            <p>No agents registered yet.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-xs">
              <thead className="border-b border-slate-200 text-slate-600 dark:border-slate-800 dark:text-slate-400">
                <tr>
                  <th className="py-2 pr-4 text-left font-medium">Agent</th>
                  <th className="py-2 px-4 text-left font-medium">ERC-8004 ID</th>
                  <th className="py-2 px-4 text-left font-medium">Reputation</th>
                  <th className="py-2 px-4 text-left font-medium">Resolutions</th>
                  <th className="py-2 px-4 text-left font-medium">Validations</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {agents.map((agent) => {
                  const rep = agent.reputationScore || 0
                  const repColor =
                    rep >= 150 ? 'bg-emerald-900 text-emerald-200' : rep >= 100 ? 'bg-slate-800 text-slate-200' : 'bg-red-900 text-red-200'
                  return (
                    <tr key={agent.address}>
                      <td className="py-2 pr-4">
                        <div className="flex flex-col gap-0.5">
                          <span className="text-slate-900 dark:text-slate-100 font-medium">
                            {agent.name || 'Unnamed agent'}
                          </span>
                          <span className="font-mono text-[10px] text-slate-500 dark:text-slate-500">
                            {agent.address.slice(0, 8)}...{agent.address.slice(-6)}
                          </span>
                        </div>
                      </td>
                      <td className="py-2 px-4 text-slate-700 dark:text-slate-200">{agent.erc8004AgentId}</td>
                      <td className="py-2 px-4">
                        <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-medium ${repColor}`}>
                          {rep}
                        </span>
                      </td>
                      <td className="py-2 px-4 text-slate-700 dark:text-slate-200">
                        {agent.correctResolutions}/{agent.totalResolutions}
                      </td>
                      <td className="py-2 px-4 text-slate-700 dark:text-slate-200">{agent.totalValidations}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}

