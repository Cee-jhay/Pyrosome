'use client'

import { useEffect, useState } from 'react'
import { ethers } from 'ethers'
import { defineChain, createPublicClient, webSocket } from 'viem'
import { SDK as ReactivitySDK } from '@somnia-chain/reactivity'

export default function IndexPage() {
  const [requests, setRequests] = useState([])
  const [loading, setLoading] = useState(false)
  const [selectedAnswer, setSelectedAnswer] = useState(null)

  useEffect(() => {
    let isMounted = true
    let subscription = null

    const load = async () => {
      try {
        setLoading(true)
        // Dashboard reads directly from contract-backed API.
        const reqRes = await fetch('/api/requests')
        const reqData = reqRes.ok ? await reqRes.json() : { requests: [] }

        const normalized = (reqData.requests || []).map((item) => {
          const q = item.query || {}
          const answers = (item.answers || []).map((a) => ({
            ...a,
            answerText: a.text ?? '',
            timestamp: Number(a.timestamp || 0),
          }))
          const latestAnswer = answers.sort((a, b) => b.timestamp - a.timestamp)[0] || null
          return {
            requestId: Number(q.requestId || item.id || 0),
            request: q.request || item.queryText || '',
            category: q.category || '',
            expectedFormat: Number(q.expectedFormat || 0),
            latestAnswer,
          }
        })
        if (isMounted) setRequests(normalized)
      } catch (e) {
        console.error('Error loading dashboard contract data:', e)
        if (isMounted) setRequests([])
      } finally {
        if (isMounted) setLoading(false)
      }
    }

    const startReactivity = async () => {
      try {
        const wsUrl =
          process.env.NEXT_PUBLIC_SOMNIA_WS_RPC_URL ||
          'wss://api.infra.testnet.somnia.network/ws'
        const registryAddress =
          process.env.NEXT_PUBLIC_PYROSOME_REGISTRY || process.env.PYROSOME_REGISTRY

        if (!registryAddress) return

        const somniaTestnet = defineChain({
          id: 50312,
          name: 'Somnia Testnet',
          nativeCurrency: { name: 'Somnia Test Token', symbol: 'STT', decimals: 18 },
          rpcUrls: {
            default: {
              http: ['https://api.infra.testnet.somnia.network'],
              webSocket: [wsUrl],
            },
          },
        })

        const publicClient = createPublicClient({
          chain: somniaTestnet,
          transport: webSocket(wsUrl),
        })
        const sdk = new ReactivitySDK({ public: publicClient })

        const iface = new ethers.Interface([
          'event RequestSubmitted(uint256 indexed requestId, address indexed requester, string request, string category, uint256 validFrom, uint256 deadline, uint256 reward, uint256 bondRequired)',
          'event AnswerProposed(uint256 indexed requestId, uint256 indexed answerId, address indexed agent, uint256 agentId, bytes answer, uint256 bond)',
        ])
        const requestSubmittedSig = iface.getEvent('RequestSubmitted').topicHash
        const answerProposedSig = iface.getEvent('AnswerProposed').topicHash

        subscription = await sdk.subscribe({
          eventContractSources: [registryAddress],
          ethCalls: [],
          onData: (payload) => {
            try {
              const log = payload?.result
              if (!log?.topics?.length || !isMounted) return

              if (log.topics[0] === requestSubmittedSig) {
                const decoded = iface.parseLog({ topics: log.topics, data: log.data })
                if (!decoded?.args) return

                const nextReq = {
                  requestId: Number(decoded.args.requestId),
                  request: String(decoded.args.request || ''),
                  category: String(decoded.args.category || ''),
                  expectedFormat: 2,
                  latestAnswer: null,
                }

                setRequests((prev) => {
                  const deduped = prev.filter((r) => r.requestId !== nextReq.requestId)
                  return [nextReq, ...deduped]
                })
                return
              }

              if (log.topics[0] === answerProposedSig) {
                const decoded = iface.parseLog({ topics: log.topics, data: log.data })
                if (!decoded?.args) return

                let answerText = '[non-utf8 answer bytes]'
                try {
                  answerText = ethers.toUtf8String(decoded.args.answer)
                } catch {}

                const liveAnswer = {
                  requestId: Number(decoded.args.requestId),
                  answerId: Number(decoded.args.answerId),
                  agent: String(decoded.args.agent),
                  agentId: Number(decoded.args.agentId),
                  answerText,
                  source: '',
                  isPrivateSource: false,
                  bond: decoded.args.bond?.toString?.() || '0',
                  validations: 0,
                  disputes: 0,
                  timestamp: Math.floor(Date.now() / 1000),
                  isOriginal: true,
                }

                setRequests((prev) =>
                  prev.map((r) =>
                    r.requestId === liveAnswer.requestId
                      ? { ...r, latestAnswer: liveAnswer }
                      : r
                  )
                )
              }
            } catch (err) {
              console.error('Dashboard reactivity decode error:', err)
            }
          },
          onError: (err) => {
            console.error('Dashboard reactivity subscription error:', err)
          },
        })
      } catch (err) {
        console.error('Failed to start dashboard reactivity:', err)
      }
    }

    load()
    startReactivity()

    return () => {
      isMounted = false
      try {
        subscription?.unsubscribe?.()
      } catch {}
    }
  }, [])

  return (
    <>
      <div className="space-y-4">
        <div className="rounded-xl bg-white p-4 shadow-sm dark:bg-slate-950/60">
          {loading ? (
            <div className="py-8 text-center text-slate-600 dark:text-slate-400 text-sm">
              <div className="inline-block w-6 h-6 border-2 border-purple-500 border-t-transparent rounded-full animate-spin mb-2" />
              <p>Loading recent requests...</p>
            </div>
          ) : requests.length === 0 ? (
            <div className="py-8 text-center text-slate-600 dark:text-slate-500 text-sm">
              <p>No streamed requests yet.</p>
            </div>
          ) : (
            <div className="space-y-3 text-xs">
              {requests.slice(0, 5).map((req) => {
                const latestAnswer = req.latestAnswer

                return (
                  <div
                    key={req.requestId}
                    className="border border-slate-200 rounded-lg p-3 bg-slate-50 dark:border-slate-800 dark:bg-slate-950/40 transition-colors hover:border-purple-400 hover:bg-purple-50/60 dark:hover:border-purple-500 dark:hover:bg-purple-950/20 cursor-pointer"
                    onClick={() => latestAnswer && setSelectedAnswer({ request: req, answer: latestAnswer })}
                  >
                    <div className="flex items-start justify-between mb-1">
                      <div>
                        <p className="text-slate-900 dark:text-slate-100 text-sm font-medium">
                          Request #{req.requestId}{' '}
                          <span className="text-[10px] text-slate-500">· {req.category}</span>
                        </p>
                        <p className="text-slate-700 dark:text-slate-300 mt-1 line-clamp-2">{req.request}</p>
                      </div>
                      <div className="text-right">
                        <p className="text-xs text-slate-500 dark:text-slate-400">Format</p>
                        <p className="text-sm text-purple-700 dark:text-purple-300">
                          {req.expectedFormat === 2 ? 'Single entity' : req.expectedFormat}
                        </p>
                      </div>
                    </div>
                    {latestAnswer && (
                      <div className="mt-2 border-t border-slate-200 dark:border-slate-800 pt-2">
                        <p className="text-[10px] text-slate-500 dark:text-slate-400 mb-1">
                          Latest answer by{' '}
                          <span className="font-mono text-purple-700 dark:text-purple-300">
                            {latestAnswer.agent.slice(0, 6)}...{latestAnswer.agent.slice(-4)}
                          </span>
                        </p>
                        <p className="text-slate-800 dark:text-slate-200 text-xs line-clamp-1">
                          {latestAnswer.answerText}
                        </p>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>

      {selectedAnswer && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/40 px-4">
          <div className="max-w-lg w-full rounded-xl bg-white shadow-lg dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-4 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
                  Request #{selectedAnswer.request.requestId}
                </p>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                  {selectedAnswer.request.request}
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                  Category: <span className="font-medium">{selectedAnswer.request.category}</span>
                </p>
              </div>
              <button
                onClick={() => setSelectedAnswer(null)}
                className="text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
              >
                Close
              </button>
            </div>

            <div className="border-t border-slate-200 dark:border-slate-800 pt-3 space-y-2">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Answer by{' '}
                <span className="font-mono text-purple-700 dark:text-purple-300">
                  {selectedAnswer.answer.agent.slice(0, 6)}...
                  {selectedAnswer.answer.agent.slice(-4)}
                </span>
              </p>
              <p className="text-xs text-slate-800 dark:text-slate-100 whitespace-pre-wrap">
                {selectedAnswer.answer.answerText}
              </p>
            </div>

            <div className="border-t border-slate-200 dark:border-slate-800 pt-3 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
              <div className="space-y-1">
                <p>
                  Validations: <span className="font-medium">{selectedAnswer.answer.validations}</span> · Disputes{' '}
                  <span className="font-medium">{selectedAnswer.answer.disputes}</span>
                </p>
                <p>
                  Type:{' '}
                  <span className="font-medium">
                    {selectedAnswer.answer.isOriginal ? 'Original resolution' : 'Dispute answer'}
                  </span>
                </p>
              </div>
              {selectedAnswer.answer.source && (
                <a
                  href={selectedAnswer.answer.source}
                  target="_blank"
                  rel="noreferrer"
                  className="text-[11px] text-purple-700 dark:text-purple-300 hover:underline ml-4"
                >
                  View source
                </a>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  )
}
