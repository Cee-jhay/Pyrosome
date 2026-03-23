// Script to submit a data request to Pyrosome
const { ethers } = require('hardhat');
require('dotenv').config();

async function main() {
  console.log('📤 Submitting Data Request to Pyrosome...\n');

  // Use Somnia RPC (align with `agent/pyrosome-agent.js`)
  const RPC_URL =
    process.env.RPC_URL ||
    process.env.HTTP_RPC_URL ||
    'https://api.infra.testnet.somnia.network';
  const provider = new ethers.JsonRpcProvider(RPC_URL);
  
  // Get signer directly from PRIVATE_KEY in .env
  if (!process.env.PRIVATE_KEY) {
    console.error('❌ PRIVATE_KEY not found in .env file');
    console.error('   Please add PRIVATE_KEY=0x... to your .env file');
    process.exit(1);
  }
  
  const requesterWithProvider = new ethers.Wallet(process.env.PRIVATE_KEY, provider);
  console.log('Requester:', requesterWithProvider.address);
  console.log('Using RPC:', RPC_URL);

  // Contract addresses (prefer Somnia names, but keep backwards-compatible fallbacks)
  const registryAddress =
    process.env.PYROSOME_REGISTRY;
  const tokenAddress = process.env.PYROSOME_TOKEN;

  if (!registryAddress || !tokenAddress) {
    console.error('❌ Missing contract addresses in .env');
    console.error('   Please set: PYROSOME_REGISTRY and PYROSOME_TOKEN');
    process.exit(1);
  }

  // Query details (stored as plain text on-chain; agents parse it)
  const request = "Who won Barcelona vs Newcastle on 16th march 2026?";
  const category = "Sports";
  const reward = ethers.parseEther('500'); // 500 CLAWCLE reward
  const bondRequired = ethers.parseEther('500'); // 500 CLAWCLE bond

  // Time calculations
  const now = Math.floor(Date.now() / 1000);
  const validFrom = now + (1 * 60); // 1 minute from now
  const deadline = now + (24 * 60 * 60); // 24 hours from now

  console.log('Request:', request);
  console.log('Category:', category);
  console.log('Reward:', ethers.formatEther(reward), 'CLAWCLE');
  console.log('Bond Required:', ethers.formatEther(bondRequired), 'CLAWCLE');
  console.log('Valid From:', new Date(validFrom * 1000).toLocaleString());
  console.log('Deadline:', new Date(deadline * 1000).toLocaleString());

  // Get token contract for approval
  const tokenABI = [
    "function approve(address spender, uint256 amount) external returns (bool)",
    "function balanceOf(address account) external view returns (uint256)"
  ];
  const token = new ethers.Contract(tokenAddress, tokenABI, requesterWithProvider);

  // Check balance with retry (RPC might be flaky)
  let balance;
  let balanceCheckFailed = false;
  let retries = 3;
  while (retries > 0) {
    try {
      balance = await token.balanceOf(requesterWithProvider.address);
      balanceCheckFailed = false;
      break;
    } catch (error) {
      retries--;
      if (retries === 0) {
        console.error(`\n⚠️  Could not check balance after 3 attempts. This might be a temporary RPC issue.`);
        console.error(`   Continuing anyway... (you can check balance manually)`);
        console.error(`   Error: ${error.message}`);
        balanceCheckFailed = true;
      } else {
        console.log(`   Retrying balance check... (${retries} attempts left)`);
        await new Promise(resolve => setTimeout(resolve, 1000)); // Wait 1 second
      }
    }
  }
  
  if (!balanceCheckFailed) {
    console.log(`\nRequester CLAWCLE Balance: ${ethers.formatEther(balance)} CLAWCLE`);
    if (balance < reward) {
      console.error(`❌ Insufficient balance! Need ${ethers.formatEther(reward)} CLAWCLE`);
      console.error(`   Current balance: ${ethers.formatEther(balance)} CLAWCLE`);
      return;
    }
  } else {
    console.log(`\n⚠️  Skipping balance check due to RPC issue. Continuing anyway...`);
    console.log(`   Make sure you have at least ${ethers.formatEther(reward)} CLAWCLE for reward + gas`);
  }

  // Approve reward tokens
  console.log(`\n💰 Approving ${ethers.formatEther(reward)} CLAWCLE for registry...`);
  const approveTx = await token.approve(registryAddress, reward);
  await approveTx.wait();
  console.log('✅ Approval confirmed');

  // Get registry contract
  const registryABI = [
    "function submitRequest(string calldata request, string calldata category, uint256 validFrom, uint256 deadline, uint8 expectedFormat, uint256 bondRequired, uint256 reward) external returns (uint256 requestId)",
    "event RequestSubmitted(uint256 indexed requestId, address indexed requester, string request, string category, uint256 validFrom, uint256 deadline, uint256 reward, uint256 bondRequired)"
  ];
  const registry = new ethers.Contract(registryAddress, registryABI, requesterWithProvider);

  // Submit request
  console.log('\n📝 Submitting request to contract...');
  const tx = await registry.submitRequest(
    request,
    category,
    validFrom,
    deadline,
    2, // AnswerFormat.SingleEntity
    bondRequired,
    reward
  );

  console.log('Transaction hash:', tx.hash);
  console.log('⏳ Waiting for confirmation...');
  const receipt = await tx.wait();

  // Get request ID from event
  let requestId = null;
  try {
    // Try to parse events from receipt
    const eventFilter = registry.filters.RequestSubmitted();
    const events = await registry.queryFilter(eventFilter, receipt.blockNumber, receipt.blockNumber);
    
    if (events.length > 0) {
      requestId = events[0].args.requestId;
    } else {
      // Fallback: try parsing logs directly
      for (const log of receipt.logs) {
        try {
          const parsed = registry.interface.parseLog(log);
          if (parsed && parsed.name === 'RequestSubmitted') {
            requestId = parsed.args.requestId;
            break;
          }
        } catch (e) {
          // Not our event, continue
        }
      }
    }
  } catch (error) {
    console.log(`   Warning: Could not parse event: ${error.message}`);
  }

  if (requestId !== null) {
    console.log('\n✅ Request submitted successfully!');
    console.log(`   Request ID: ${requestId}`);
    console.log(`   Block: ${receipt.blockNumber}`);
    console.log(`\n📝 Request stored on-chain as plain text`);
  } else {
    console.log('\n✅ Request submitted (could not parse event)');
    console.log(`   Transaction hash: ${receipt.hash}`);
    console.log(`   Block: ${receipt.blockNumber}`);
    console.log(`   You can check the transaction to find the request ID`);
  }
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
