import { NextResponse } from 'next/server'
import { createPublicClient, http, defineChain } from 'viem'
import { SDK as StreamsSDK } from '@somnia-chain/streams'

// Match debug script chain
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
})

// Must match PyrosomeRouter.publishAnswerToStreams encoding
const ANSWER_SCHEMA =
  'uint256 requestId, uint256 answerId, address agent, uint256 agentId, string answerText, string source, bool isPrivateSource, uint256 bond, uint256 validations, uint256 disputes, uint256 timestamp, bool isOriginal'

export async function GET() {
  try {
    const routerAddress = process.env.PYROSOME_ROUTER
    if (!routerAddress) {
      return NextResponse.json({ answers: [] })
    }

    const publicClient = createPublicClient({
      chain: somniaTestnet,
      transport: http(),
    })

    const streamsSDK = new StreamsSDK({ public: publicClient })

    // Prefer explicit on-chain schema ID from env; fall back to computing from schema string
    const schemaId =
      process.env.PYROSOME_ANSWER_SCHEMA_ID ||
      (await streamsSDK.streams.computeSchemaId(ANSWER_SCHEMA))

    const rows = await streamsSDK.streams.getAllPublisherDataForSchema(
      schemaId,
      routerAddress
    )

    if (!rows || !Array.isArray(rows) || rows.length === 0) {
      return NextResponse.json({ answers: [] })
    }

    const getValue = (item) => {
      if (item === null || item === undefined) return null
      if (
        typeof item === 'bigint' ||
        typeof item === 'string' ||
        typeof item === 'number' ||
        typeof item === 'boolean'
      )
        return item
      if (item?.value?.value !== undefined) return item.value.value
      if (item?.value !== undefined) return item.value
      return item
    }

    const answers = []

    for (const decoded of rows) {
      try {
        if (!decoded || !Array.isArray(decoded) || decoded.length < 12) continue

        const requestId = Number(getValue(decoded[0]))
        const answerId = Number(getValue(decoded[1]))
        const agent = String(getValue(decoded[2]))
        const agentId = Number(getValue(decoded[3]))
        const answerText = String(getValue(decoded[4]) || '')
        const source = String(getValue(decoded[5]) || '')
        const isPrivateSource = Boolean(getValue(decoded[6]))
        const bondRaw = getValue(decoded[7])
        const validations = Number(getValue(decoded[8]) || 0)
        const disputes = Number(getValue(decoded[9]) || 0)
        const timestamp = Number(getValue(decoded[10]) || 0)
        const isOriginal = Boolean(getValue(decoded[11]))

        const bond = bondRaw?.toString?.() ?? String(bondRaw || '0')

        answers.push({
          requestId,
          answerId,
          agent,
          agentId,
          answerText,
          source,
          isPrivateSource,
          bond,
          validations,
          disputes,
          timestamp,
          isOriginal,
        })
      } catch (err) {
        console.error('Error decoding answer stream row:', err)
      }
    }

    answers.sort((a, b) => b.timestamp - a.timestamp)

    return NextResponse.json({ answers })
  } catch (error) {
    console.error('Error fetching Pyrosome answer streams:', error)
    return NextResponse.json(
      { error: error.message || 'Failed to fetch Pyrosome answer streams' },
      { status: 500 }
    )
  }
}

