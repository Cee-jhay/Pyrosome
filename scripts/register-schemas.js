require('dotenv').config();
const viem = require('viem');
const { privateKeyToAccount } = require('viem/accounts');
const { waitForTransactionReceipt } = require('viem/actions');
const { SDK, zeroBytes32 } = require('@somnia-chain/streams');

// Request / Answer schemas must match PyrosomeRouter encoding
const REQUEST_SCHEMA =
  'uint256 requestId, string request, string category, uint8 expectedFormat, uint64 validFrom, uint64 deadline';

const ANSWER_SCHEMA =
  'uint256 requestId, uint256 answerId, address agent, uint256 agentId, string answerText, string source, bool isPrivateSource, uint256 bond, uint256 validations, uint256 disputes, uint256 timestamp, bool isOriginal';

async function main() {
  const rpcUrl = process.env.RPC_URL || 'https://api.infra.testnet.somnia.network';
  let privateKey = process.env.PRIVATE_KEY;

  if (!privateKey) {
    throw new Error('PRIVATE_KEY not found in .env');
  }
  if (!privateKey.startsWith('0x')) {
    privateKey = '0x' + privateKey;
  }

  const somniaTestnet = viem.defineChain({
    id: 50312,
    name: 'Somnia Testnet',
    nativeCurrency: {
      decimals: 18,
      name: 'Somnia Test Token',
      symbol: 'STT',
    },
    rpcUrls: {
      default: {
        http: [rpcUrl],
      },
    },
  });

  const account = privateKeyToAccount(privateKey);

  const publicClient = viem.createPublicClient({
    chain: somniaTestnet,
    transport: viem.http(rpcUrl),
  });

  const walletClient = viem.createWalletClient({
    account,
    chain: somniaTestnet,
    transport: viem.http(rpcUrl),
  });

  const sdk = new SDK({
    public: publicClient,
    wallet: walletClient,
  });

  console.log('📋 Computing schema IDs...\n');

  const requestSchemaId = await sdk.streams.computeSchemaId(REQUEST_SCHEMA);
  const answerSchemaId = await sdk.streams.computeSchemaId(ANSWER_SCHEMA);

  console.log('Request schema: ', REQUEST_SCHEMA);
  console.log('Request schemaId:', requestSchemaId);
  console.log('');
  console.log('Answer schema:  ', ANSWER_SCHEMA);
  console.log('Answer schemaId:', answerSchemaId);
  console.log('');

  const isRequestRegistered = await sdk.streams.isDataSchemaRegistered(requestSchemaId);
  const isAnswerRegistered = await sdk.streams.isDataSchemaRegistered(answerSchemaId);

  if (isRequestRegistered && isAnswerRegistered) {
    console.log('✅ Both schemas already registered on-chain.');
    return;
  }

  console.log('📤 Registering missing schemas on-chain...');

  const schemasToRegister = [];
  if (!isRequestRegistered) {
    schemasToRegister.push({
      schemaName: 'pyrosome-request',
      schema: REQUEST_SCHEMA,
      parentSchemaId: zeroBytes32,
    });
  }
  if (!isAnswerRegistered) {
    schemasToRegister.push({
      schemaName: 'pyrosome-answer',
      schema: ANSWER_SCHEMA,
      parentSchemaId: zeroBytes32,
    });
  }

  const txHash = await sdk.streams.registerDataSchemas(schemasToRegister, true);
  if (!txHash) {
    throw new Error('Failed to register schemas - no transaction hash returned');
  }

  console.log('⏳ Transaction hash:', txHash);
  console.log('⏳ Waiting for confirmation...');

  const receipt = await waitForTransactionReceipt(publicClient, {
    hash: txHash,
  });

  console.log(`✅ Schemas registered in block ${receipt.blockNumber}`);
  console.log('');
  console.log('🔑 Use these in your .env:');
  console.log(`PYROSOME_REQUEST_SCHEMA_ID=${requestSchemaId}`);
  console.log(`PYROSOME_ANSWER_SCHEMA_ID=${answerSchemaId}`);
}

main()
  .then(() => {
    console.log('\n✅ Done registering Pyrosome schemas.');
    process.exit(0);
  })
  .catch((error) => {
    console.error('\n❌ Error registering schemas:', error);
    process.exit(1);
  });

