'use client'

import { useState, useEffect } from 'react'
import { useAccount, useWalletClient, useReadContract, useWriteContract, useWaitForTransactionReceipt } from 'wagmi'
import { Upload, CheckCircle, Clock, AlertCircle } from 'lucide-react'
import { parseEther, formatEther } from 'viem'

// Format balance to reasonable decimal places (removes long decimals)
function formatBalance(value, decimals = 2) {
  if (!value) return '0'
  try {
    let num
    if (typeof value === 'bigint') {
      num = Number(formatEther(value))
    } else if (typeof value === 'string') {
      const bigIntValue = BigInt(value)
      num = Number(formatEther(bigIntValue))
    } else {
      num = Number(value)
    }
    if (isNaN(num) || !isFinite(num)) return '0'
    const formatted = num.toFixed(decimals)
    return formatted.replace(/\.?0+$/, '')
  } catch {
    return '0'
  }
}

export default function RequestsPage() {
  const { address, isConnected } = useAccount()
  const { data: walletClient } = useWalletClient()
  const [requests, setRequests] = useState([])
  const [loading, setLoading] = useState(false)
  const [loadingRequests, setLoadingRequests] = useState(false)
  const [uploadSuccess, setUploadSuccess] = useState(false)
  const [successMessage, setSuccessMessage] = useState('')

  // Form state
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('Weather')
  const [reward, setReward] = useState('500')
  const [bondRequired, setBondRequired] = useState('500')
  const [startDelayValue, setStartDelayValue] = useState('3')
  const [startDelayUnit, setStartDelayUnit] = useState('minute') // minute | hour | day
  const [expiryValue, setExpiryValue] = useState('24')
  const [expiryUnit, setExpiryUnit] = useState('hour') // minute | hour | day
  
  // Contract addresses (Somnia Testnet)
  const REGISTRY_ADDRESS = process.env.NEXT_PUBLIC_PYROSOME_REGISTRY
  const ROUTER_ADDRESS = process.env.NEXT_PUBLIC_PYROSOME_ROUTER
  const TOKEN_ADDRESS = process.env.NEXT_PUBLIC_PYROSOME_TOKEN

  // Token ABI
  const tokenABI = [
    {
      inputs: [{ name: 'account', type: 'address' }],
      name: 'balanceOf',
      outputs: [{ name: '', type: 'uint256' }],
      stateMutability: 'view',
      type: 'function',
    },
    {
      inputs: [
        { name: 'spender', type: 'address' },
        { name: 'amount', type: 'uint256' }
      ],
      name: 'approve',
      outputs: [{ name: '', type: 'bool' }],
      stateMutability: 'nonpayable',
      type: 'function',
    },
  ]

  // Registry ABI (for reading requests/answers)
  const registryABI = [
    {
      inputs: [
        { name: 'request', type: 'string' },
        { name: 'category', type: 'string' },
        { name: 'validFrom', type: 'uint256' },
        { name: 'deadline', type: 'uint256' },
        { name: 'expectedFormat', type: 'uint8' },
        { name: 'bondRequired', type: 'uint256' },
        { name: 'reward', type: 'uint256' }
      ],
      name: 'submitRequest',
      outputs: [],
      stateMutability: 'nonpayable',
      type: 'function',
    },
    {
      inputs: [],
      name: 'requestCounter',
      outputs: [{ name: '', type: 'uint256' }],
      stateMutability: 'view',
      type: 'function',
    },
    {
      inputs: [{ name: 'requestId', type: 'uint256' }],
      name: 'getQuery',
      outputs: [{
        components: [
          { name: 'requestId', type: 'uint256' },
          { name: 'request', type: 'string' },
          { name: 'validFrom', type: 'uint256' },
          { name: 'deadline', type: 'uint256' },
          { name: 'requester', type: 'address' },
          { name: 'category', type: 'string' },
          { name: 'expectedFormat', type: 'uint8' },
          { name: 'bondRequired', type: 'uint256' },
          { name: 'reward', type: 'uint256' },
          { name: 'status', type: 'uint8' },
          { name: 'createdAt', type: 'uint256' },
          { name: 'resolvedAt', type: 'uint256' }
        ],
        name: '',
        type: 'tuple'
      }],
      stateMutability: 'view',
      type: 'function',
    },
    {
      inputs: [{ name: 'requestId', type: 'uint256' }],
      name: 'getAnswers',
      outputs: [{
        components: [
          { name: 'answerId', type: 'uint256' },
          { name: 'requestId', type: 'uint256' },
          { name: 'agent', type: 'address' },
          { name: 'agentId', type: 'uint256' },
          { name: 'answer', type: 'bytes' },
          { name: 'source', type: 'string' },
          { name: 'isPrivateSource', type: 'bool' },
          { name: 'bond', type: 'uint256' },
          { name: 'validations', type: 'uint256' },
          { name: 'disputes', type: 'uint256' },
          { name: 'timestamp', type: 'uint256' },
          { name: 'isOriginal', type: 'bool' }
        ],
        name: '',
        type: 'tuple[]'
      }],
      stateMutability: 'view',
      type: 'function',
    },
  ]

  // Router ABI (for submitting with Streams)
  const routerABI = [
    {
      inputs: [
        { name: 'request', type: 'string' },
        { name: 'category', type: 'string' },
        { name: 'validFrom', type: 'uint256' },
        { name: 'deadline', type: 'uint256' },
        { name: 'expectedFormat', type: 'uint8' },
        { name: 'bondRequired', type: 'uint256' },
        { name: 'reward', type: 'uint256' },
      ],
      name: 'submitRequestWithStreams',
      outputs: [{ name: 'requestId', type: 'uint256' }],
      stateMutability: 'nonpayable',
      type: 'function',
    },
  ]

  // Read PYRO balance
  const { data: balance } = useReadContract({
    address: TOKEN_ADDRESS,
    abi: tokenABI,
    functionName: 'balanceOf',
    args: address ? [address] : undefined,
    query: { enabled: !!address && !!TOKEN_ADDRESS }
  })

  // Approve bond
  const { writeContract: approveContract, data: approveHash, isPending: isApproving } = useWriteContract()
  const { isLoading: isWaitingApprove, isSuccess: isApproveSuccess } = useWaitForTransactionReceipt({ hash: approveHash })

  // Submit request
  const { writeContract: submitContract, data: submitHash, isPending: isSubmitting, error: submitError } = useWriteContract()
  const { isLoading: isWaitingSubmit, isSuccess: isSubmitSuccess, isError: isSubmitTxError } = useWaitForTransactionReceipt({ hash: submitHash })

  const submitRequest = async () => {
    if (!isConnected || !query || !walletClient) {
      alert('Please connect wallet and enter query')
      return
    }

    setLoading(true)
    setUploadSuccess(false)
    setSuccessMessage('')
    
    try {
      const totalNeeded = parseEther(reward)
      approveContract({
        address: TOKEN_ADDRESS,
        abi: tokenABI,
        functionName: 'approve',
        // Router pulls reward tokens from user and forwards into registry
        args: [ROUTER_ADDRESS || REGISTRY_ADDRESS, totalNeeded]
      })
    } catch (error) {
      console.error('Error approving tokens:', error)
      alert('Error: ' + error.message)
      setLoading(false)
    }
  }

  // Handle approval success - then submit to contract
  useEffect(() => {
    if (isApproveSuccess && approveHash && loading && query) {
      try {
        const now = Math.floor(Date.now() / 1000)

        const parseNumber = (val, fallback) => {
          const n = parseFloat(val)
          return isNaN(n) || n < 0 ? fallback : n
        }

        const toMinutes = (value, unit) => {
          const v = parseNumber(value, 0)
          if (unit === 'day') return v * 60 * 24
          if (unit === 'hour') return v * 60
          return v // minute
        }

        const startDelayMins = toMinutes(startDelayValue, startDelayUnit)
        const expiryMins = toMinutes(expiryValue, expiryUnit) || 1

        const validFrom = BigInt(now + Math.max(startDelayMins, 0) * 60)
        const deadline = BigInt(now + Math.max(expiryMins, 1) * 60)

        submitContract({
          address: ROUTER_ADDRESS || REGISTRY_ADDRESS,
          abi: ROUTER_ADDRESS ? routerABI : registryABI,
          functionName: ROUTER_ADDRESS ? 'submitRequestWithStreams' : 'submitRequest',
          args: [query, category, validFrom, deadline, 2, parseEther(bondRequired), parseEther(reward)],
        })
      } catch (error) {
        console.error('Error submitting to contract:', error)
        alert('Error submitting request: ' + error.message)
        setLoading(false)
      }
    }
  }, [
    isApproveSuccess,
    approveHash,
    loading,
    query,
    REGISTRY_ADDRESS,
    category,
    bondRequired,
    reward,
    submitContract,
    startDelayValue,
    startDelayUnit,
    expiryValue,
    expiryUnit,
  ])

  // Handle submit success
  useEffect(() => {
    if (isSubmitSuccess && submitHash) {
      setSuccessMessage('Request submitted successfully!')
      setQuery('')
      setTimeout(() => {
        loadRequests()
        setLoading(false)
        setUploadSuccess(false)
        setSuccessMessage('')
      }, 3000)
    }
  }, [isSubmitSuccess, submitHash])

  // Handle submit error
  useEffect(() => {
    if (isSubmitTxError || submitError) {
      console.error('Submit transaction error:', submitError)
      alert('Transaction failed: ' + (submitError?.message || 'Unknown error. Please check your balance and try again.'))
      setLoading(false)
      setUploadSuccess(false)
      setSuccessMessage('')
    }
  }, [isSubmitTxError, submitError])

  const loadRequests = async () => {
    setLoadingRequests(true)
    try {
      const response = await fetch('/api/requests')
      if (!response.ok) {
        const errorData = await response.json()
        throw new Error(errorData.error || 'Failed to fetch requests')
      }
      const data = await response.json()
      if (!data.success) {
        throw new Error(data.error || 'Failed to fetch requests')
      }
      setRequests(data.requests || [])
    } catch (error) {
      console.error('Error loading requests:', error)
      setRequests([])
    } finally {
      setLoadingRequests(false)
    }
  }

  useEffect(() => {
    loadRequests()
  }, [submitHash, approveHash])

  const getStatusBadge = (status) => {
    const statusMap = {
      0: { label: 'Pending', icon: Clock, color: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200' },
      1: { label: 'Proposed', icon: CheckCircle, color: 'bg-purple-100 text-purple-800 dark:bg-purple-900 dark:text-purple-200' },
      2: { label: 'Disputed', icon: AlertCircle, color: 'bg-red-100 text-red-700 dark:bg-red-900 dark:text-red-300' },
      3: { label: 'Finalized', icon: CheckCircle, color: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900 dark:text-emerald-300' }
    }
    
    const statusInfo = statusMap[status] || statusMap[0]
    const Icon = statusInfo.icon
    
    return (
      <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium ${statusInfo.color}`}>
        <Icon className="w-3.5 h-3.5" />
        {statusInfo.label}
      </span>
    )
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-6 items-start">
        {/* Wallet + form */}
        <div className="space-y-4">
          {/* Wallet Info */}
          {isConnected && (
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-medium text-slate-600 dark:text-slate-400">Connected wallet</p>
                  <p className="text-sm font-mono text-slate-900 dark:text-slate-50">{address?.slice(0, 8)}...{address?.slice(-6)}</p>
                </div>
                {balance !== undefined && (
                  <div className="text-right">
                    <p className="text-xs font-medium text-slate-600 dark:text-slate-400">PYRO balance</p>
                    <p className="text-xl font-semibold text-purple-600 dark:text-purple-300">{formatBalance(balance)}</p>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Submit Request Form */}
          {isConnected && (
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <h2 className="text-lg font-semibold mb-4 text-slate-900 dark:text-slate-50">Submit data request</h2>
            
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium mb-1.5 text-slate-900 dark:text-slate-50">Query</label>
                  <textarea
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="What is the current weather in New York?"
                    className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-purple-500 focus:border-transparent resize-none border-slate-300 bg-white text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    rows={3}
                  />
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-sm font-medium mb-1.5 text-slate-900 dark:text-slate-50">Category</label>
                    <select
                      value={category}
                      onChange={(e) => setCategory(e.target.value)}
                      className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-purple-500 focus:border-transparent border-slate-300 bg-white text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    >
                      <option>Weather</option>
                      <option>Sports</option>
                      <option>Politics</option>
                      <option>Market</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-sm font-medium mb-1.5 text-slate-900 dark:text-slate-50">Reward (PYRO)</label>
                    <input
                      type="number"
                      min="500"
                      value={reward}
                      onChange={(e) => setReward(e.target.value)}
                      placeholder="500"
                      className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-purple-500 focus:border-transparent placeholder:text-slate-400 border-slate-300 bg-white text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                    {balance !== undefined && (
                      <p className="text-xs mt-1.5 text-slate-600 dark:text-slate-400">
                        Your balance: <span className="font-medium">{formatBalance(balance)} PYRO</span>
                      </p>
                    )}
                    {reward && reward !== '' && (isNaN(parseFloat(reward)) || parseFloat(reward) < 500) && (
                      <p className="text-xs text-red-400 mt-1">Minimum reward is 500 PYRO</p>
                    )}
                  </div>

                  <div>
                    <label className="block text-sm font-medium mb-1.5 text-slate-900 dark:text-slate-50">Bond Required (PYRO)</label>
                    <input
                      type="number"
                      min="500"
                      value={bondRequired}
                      onChange={(e) => setBondRequired(e.target.value)}
                      placeholder="500"
                      className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-purple-500 focus:border-transparent placeholder:text-slate-400 border-slate-300 bg-white text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                    {bondRequired && bondRequired !== '' && (isNaN(parseFloat(bondRequired)) || parseFloat(bondRequired) < 500) && (
                      <p className="text-xs text-red-400 mt-1">Minimum bond is 500 PYRO</p>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium mb-1.5 text-slate-900 dark:text-slate-50">
                      Start delay
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="number"
                        min="0"
                        value={startDelayValue}
                        onChange={(e) => setStartDelayValue(e.target.value)}
                        className="w-24 px-3 py-2 border rounded-lg focus:ring-2 focus:ring-purple-500 focus:border-transparent placeholder:text-slate-400 border-slate-300 bg-white text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 text-sm"
                      />
                      <select
                        value={startDelayUnit}
                        onChange={(e) => setStartDelayUnit(e.target.value)}
                        className="w-28 px-2 py-2 border rounded-lg focus:ring-2 focus:ring-purple-500 focus:border-transparent border-slate-300 bg-white text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 text-xs"
                      >
                        <option value="minute">Minutes</option>
                        <option value="hour">Hours</option>
                        <option value="day">Days</option>
                      </select>
                    </div>
                    <p className="text-xs mt-1.5 text-slate-600 dark:text-slate-400">
                      How long from now before agents can start answering.
                    </p>
                  </div>

                  <div>
                    <label className="block text-sm font-medium mb-1.5 text-slate-900 dark:text-slate-50">
                      Expiry
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="number"
                        min="1"
                        value={expiryValue}
                        onChange={(e) => setExpiryValue(e.target.value)}
                        className="w-24 px-3 py-2 border rounded-lg focus:ring-2 focus:ring-purple-500 focus:border-transparent placeholder:text-slate-400 border-slate-300 bg-white text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 text-sm"
                      />
                      <select
                        value={expiryUnit}
                        onChange={(e) => setExpiryUnit(e.target.value)}
                        className="w-28 px-2 py-2 border rounded-lg focus:ring-2 focus:ring-purple-500 focus:border-transparent border-slate-300 bg-white text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 text-xs"
                      >
                        <option value="minute">Minutes</option>
                        <option value="hour">Hours</option>
                        <option value="day">Days</option>
                      </select>
                    </div>
                    <p className="text-xs mt-1.5 text-slate-600 dark:text-slate-400">
                      When the request stops accepting answers.
                    </p>
                  </div>
                </div>

                {(uploadSuccess || successMessage) && (
                  <div className="mt-4 p-3 rounded-lg border bg-emerald-50 border-emerald-200 text-emerald-800 dark:bg-emerald-950/40 dark:border-emerald-700 dark:text-emerald-200">
                    <p className="text-sm font-medium">
                      {successMessage || 'Request submitted successfully'}
                    </p>
                  </div>
                )}

                <div className="flex gap-3 mt-4">
                  <button
                    onClick={submitRequest}
                    disabled={loading || !query || !reward || !bondRequired || isNaN(parseFloat(reward)) || isNaN(parseFloat(bondRequired)) || parseFloat(reward) < 500 || parseFloat(bondRequired) < 500 || isApproving || isWaitingApprove || isSubmitting || isWaitingSubmit}
                    className="px-4 py-2 rounded-lg transition-colors font-medium disabled:opacity-50 flex items-center gap-2 bg-purple-600 hover:bg-purple-500 text-white"
                  >
                    {loading || isApproving || isWaitingApprove || isSubmitting || isWaitingSubmit ? (
                      <>
                        <div className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin" />
                        {isApproving || isWaitingApprove ? 'Approving...' : isSubmitting || isWaitingSubmit ? 'Submitting...' : 'Processing...'}
                      </>
                    ) : (
                      <>
                        <Upload className="w-4 h-4" />
                        Submit Request
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}


