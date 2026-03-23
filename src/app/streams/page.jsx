'use client'

import { useEffect, useState } from 'react'

export default function StreamsPage() {
  const [requests, setRequests] = useState([])
  const [answers, setAnswers] = useState([])
  const [loading, setLoading] = useState(false)
  const [activeTab, setActiveTab] = useState('requests')

  useEffect(() => {
    const load = async () => {
      try {
        setLoading(true)
        const [reqRes, ansRes] = await Promise.all([
          fetch('/api/streams/requests'),
          fetch('/api/streams/answers'),
        ])
        const reqData = reqRes.ok ? await reqRes.json() : { requests: [] }
        const ansData = ansRes.ok ? await ansRes.json() : { answers: [] }
        setRequests(reqData.requests || [])
        setAnswers(ansData.answers || [])
      } catch (e) {
        console.error('Error loading streams', e)
        setRequests([])
        setAnswers([])
      } finally {
        setLoading(false)
      }
    }
    load()
  }, [])

  return (
    <div className="space-y-4">
      <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs dark:border-slate-800 dark:bg-slate-900">
        <button
          type="button"
          onClick={() => setActiveTab('requests')}
          className={`px-3 py-1.5 rounded-md transition-colors ${
            activeTab === 'requests'
              ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-slate-50'
              : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
          }`}
        >
          Request streams
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('answers')}
          className={`px-3 py-1.5 rounded-md transition-colors ${
            activeTab === 'answers'
              ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-slate-50'
              : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
          }`}
        >
          Answer streams
        </button>
      </div>

      {loading ? (
        <div className="py-8 text-center text-slate-500 text-sm dark:text-slate-400">
          <div className="inline-block w-6 h-6 border-2 border-slate-400 dark:border-slate-500 border-t-transparent rounded-full animate-spin mb-2" />
          <p>Loading stream data...</p>
        </div>
      ) : activeTab === 'requests' ? (
        <div className="space-y-2 max-h-80 overflow-y-auto text-xs">
          {requests.length === 0 ? (
            <p className="text-slate-500 dark:text-slate-500">No request stream entries found.</p>
          ) : (
            requests.map((r) => (
              <div
                key={`${r.requestId}-${r.validFrom}`}
                className="border border-slate-200 rounded-lg p-2 bg-slate-50 dark:border-slate-800 dark:bg-slate-950"
              >
                <p className="text-slate-900 dark:text-slate-100 mb-1">
                  <span className="font-semibold">#{r.requestId}</span> · {r.category}
                </p>
                <p className="text-slate-700 dark:text-slate-300 mb-1">{r.request}</p>
                <p className="text-slate-500 dark:text-slate-500 text-[11px]">
                  validFrom: {r.validFrom} · deadline: {r.deadline}
                </p>
              </div>
            ))
          )}
        </div>
      ) : (
        <div className="space-y-2 max-h-80 overflow-y-auto text-xs">
          {answers.length === 0 ? (
            <p className="text-slate-500 dark:text-slate-500">No answer stream entries found.</p>
          ) : (
            answers.map((a) => (
              <div
                key={`${a.requestId}-${a.answerId}`}
                className="border border-slate-200 rounded-lg p-2 bg-slate-50 dark:border-slate-800 dark:bg-slate-950"
              >
                <p className="text-slate-900 dark:text-slate-100 mb-1">
                  <span className="font-semibold">Req #{a.requestId}</span> · Ans {a.answerId}
                  {a.isOriginal && (
                    <span className="ml-2 text-[10px] text-purple-600 dark:text-purple-300">original</span>
                  )}
                </p>
                <p className="text-slate-700 dark:text-slate-300 mb-1">{a.answerText}</p>
                <p className="text-slate-500 dark:text-slate-500 text-[11px]">
                  agent: {a.agent.slice(0, 6)}...{a.agent.slice(-4)} · val: {a.validations} · disp: {a.disputes}
                </p>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  )
}

