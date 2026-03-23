import { NextResponse } from 'next/server'
import { createPublicClient, http, defineChain } from 'viem'
import { SDK as StreamsSDK } from '@somnia-chain/streams'

// EXACTLY match the debug script: same chain + same schema string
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

const REQUEST_SCHEMA =
  'uint256 requestId, string request, string category, uint8 expectedFormat, uint64 validFrom, uint64 deadline'

export async function GET() {
  // Debug: confirm server-side env values that Streams is using
  console.log('PYROSOME ROUTER FROM API:', process.env.PYROSOME_ROUTER)
  console.log('REQ SCHEMA FROM API:', process.env.PYROSOME_REQUEST_SCHEMA_ID)

  try {
    const routerAddress = process.env.PYROSOME_ROUTER
    if (!routerAddress) {
      return NextResponse.json({ requests: [] })
    }

    const publicClient = createPublicClient({
      chain: somniaTestnet,
      transport: http(),
    })

    const streamsSDK = new StreamsSDK({ public: publicClient })

    // Prefer explicit on-chain schema ID from env; fall back to computing from schema string
    const schemaId =
      process.env.PYROSOME_REQUEST_SCHEMA_ID ||
      (await streamsSDK.streams.computeSchemaId(REQUEST_SCHEMA))

    const rows = await streamsSDK.streams.getAllPublisherDataForSchema(
      schemaId,
      routerAddress
    )

    if (!rows || !Array.isArray(rows) || rows.length === 0) {
      return NextResponse.json({ requests: [] })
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

    const requests = []

    for (const decoded of rows) {
      try {
        if (!decoded || !Array.isArray(decoded) || decoded.length < 6) continue

        const requestId = Number(getValue(decoded[0]))
        const request = String(getValue(decoded[1]) || '')
        const category = String(getValue(decoded[2]) || '')
        const expectedFormat = Number(getValue(decoded[3]) || 0)
        const validFrom = Number(getValue(decoded[4]) || 0)
        const deadline = Number(getValue(decoded[5]) || 0)

        if (!requestId || !request) continue

        requests.push({
          requestId,
          request,
          category,
          expectedFormat,
          validFrom,
          deadline,
        })
      } catch (err) {
        console.error('Error decoding request stream row:', err)
      }
    }

    requests.sort((a, b) => b.validFrom - a.validFrom)

    return NextResponse.json({ requests })
  } catch (error) {
    console.error('Error fetching Pyrosome request streams:', error)
    return NextResponse.json(
      { error: error.message || 'Failed to fetch Pyrosome request streams' },
      { status: 500 }
    )
  }
}

