// scripts/debug-streams-requests.js
require('dotenv').config();
const { createPublicClient, http, defineChain, decodeAbiParameters } = require('viem');
const { SDK: StreamsSDK } = require('@somnia-chain/streams');

const REQUEST_SCHEMA =
  'uint256 requestId, string request, string category, uint8 expectedFormat, uint64 validFrom, uint64 deadline';

async function main() {
  const rpcUrl = process.env.RPC_URL || 'https://api.infra.testnet.somnia.network';
  const routerAddress = process.env.PYROSOME_ROUTER;

  if (!routerAddress) {
    console.error('PYROSOME_ROUTER not set in .env');
    process.exit(1);
  }

  console.log('🔍 Debugging Streams requests');
  console.log('RPC_URL:', rpcUrl);
  console.log('Router:', routerAddress);
  console.log('REQUEST_SCHEMA_ID (env):', process.env.PYROSOME_REQUEST_SCHEMA_ID);
  console.log('');

  const somniaTestnet = defineChain({
    id: 50312,
    name: 'Somnia Testnet',
    nativeCurrency: { decimals: 18, name: 'Somnia Test Token', symbol: 'STT' },
    rpcUrls: { default: { http: [rpcUrl] } },
  });

  const publicClient = createPublicClient({
    chain: somniaTestnet,
    transport: http(),
  });

  const streamsSDK = new StreamsSDK({ public: publicClient });

  // Compute schemaId from the same schema string used on deploy
  const schemaId = await streamsSDK.streams.computeSchemaId(REQUEST_SCHEMA);
  console.log('Computed schemaId:', schemaId);
  console.log('');

  // Fetch all rows for this publisher + schema
  const rows = await streamsSDK.streams.getAllPublisherDataForSchema(
    schemaId,
    routerAddress
  );

  console.log(`Raw rows length: ${Array.isArray(rows) ? rows.length : 0}`);
  console.dir(rows, { depth: 5 });
  console.log('');

  if (!rows || !Array.isArray(rows) || rows.length === 0) {
    console.log('❌ No request rows found for this schema + router');
    return;
  }

  const getValue = (item) => {
    if (item === null || item === undefined) return null;
    if (
      typeof item === 'bigint' ||
      typeof item === 'string' ||
      typeof item === 'number' ||
      typeof item === 'boolean'
    )
      return item;
    if (item?.value?.value !== undefined) return item.value.value;
    if (item?.value !== undefined) return item.value;
    return item;
  };

  console.log('✅ Decoded requests:');
  for (const row of rows) {
    try {
      let decoded;

      if (Array.isArray(row)) {
        decoded = row;
      } else if (Array.isArray(row?.decoded)) {
        decoded = row.decoded;
      } else {
        const hex =
          typeof row === 'string' && row.startsWith('0x')
            ? row
            : typeof row?.data === 'string' && row.data.startsWith('0x')
              ? row.data
              : null;

        if (!hex) {
          console.log('  – Skipping row with no hex payload');
          continue;
        }

        decoded = decodeAbiParameters(
          [
            { type: 'uint256', name: 'requestId' },
            { type: 'string', name: 'request' },
            { type: 'string', name: 'category' },
            { type: 'uint8', name: 'expectedFormat' },
            { type: 'uint64', name: 'validFrom' },
            { type: 'uint64', name: 'deadline' },
          ],
          hex
        );
      }

      if (!decoded || !Array.isArray(decoded) || decoded.length < 6) {
        console.log('  – Decoded row has unexpected shape:', decoded);
        continue;
      }

      const requestId = Number(getValue(decoded[0]));
      const request = String(getValue(decoded[1]) || '');
      const category = String(getValue(decoded[2]) || '');
      const expectedFormat = Number(getValue(decoded[3]) || 0);
      const validFrom = Number(getValue(decoded[4]) || 0);
      const deadline = Number(getValue(decoded[5]) || 0);

      console.log({
        requestId,
        request,
        category,
        expectedFormat,
        validFrom,
        deadline,
      });
    } catch (err) {
      console.error('  – Error decoding row:', err.message);
    }
  }
}

main().catch((err) => {
  console.error('Fatal error in debug-streams-requests:', err);
  process.exit(1);
});