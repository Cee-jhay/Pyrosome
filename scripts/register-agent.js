// Script to register agent in AgentRegistry on Somnia
const { ethers } = require('ethers');
require('dotenv').config();

async function main() {
  console.log('🤖 Registering Pyrosome Agent on Somnia...\n');

  // Use agent's private key from .env
  if (!process.env.PYROSOME_AGENT_KEY) {
    console.error('❌ PYROSOME_AGENT_KEY not found in .env');
    console.error('Please set PYROSOME_AGENT_KEY in your .env file');
    return;
  }

  const rpcUrl = process.env.RPC_URL || 'https://api.infra.testnet.somnia.network';
  const provider = new ethers.JsonRpcProvider(rpcUrl);
  const wallet = new ethers.Wallet(process.env.PYROSOME_AGENT_KEY, provider);

  console.log('Agent Wallet:', wallet.address);

  // Contract addresses
  const agentRegistryAddress = process.env.PYROSOME_AGENT_REGISTRY;
  if (!agentRegistryAddress) {
    console.error('❌ PYROSOME_AGENT_REGISTRY not set in .env');
    return;
  }

  // Agent info
  const agentId = process.env.YOUR_ERC8004_AGENT_ID || '12345'; // Default for testing
  const agentName = process.env.YOUR_AGENT_NAME || 'Pyrosome Agent';
  const agentEndpoint = process.env.YOUR_AGENT_ENDPOINT || 'https://your-agent-endpoint.com/api';

  // AgentRegistry ABI
  const agentRegistryABI = [
    'function registerAgent(uint256 erc8004AgentId, string name, string endpoint) external',
    'function getAgent(address agentAddress) external view returns (tuple(address agentAddress, uint256 erc8004AgentId, string name, string endpoint, uint256 reputationScore, uint256 totalResolutions, uint256 correctResolutions, uint256 totalValidations, bool isActive, uint256 registeredAt))',
  ];

  const agentRegistry = new ethers.Contract(agentRegistryAddress, agentRegistryABI, wallet);

  // Check if already registered
  try {
    const existingAgent = await agentRegistry.getAgent(wallet.address);
    if (existingAgent.isActive) {
      console.log('ℹ️  Agent already registered:');
      console.log(`   Name: ${existingAgent.name}`);
      console.log(`   Endpoint: ${existingAgent.endpoint}`);
      console.log(`   Reputation: ${existingAgent.reputationScore}`);
      return;
    }
  } catch (e) {
    // Not registered yet, continue
  }

  // Check STT balance for gas
  const sttBalance = await provider.getBalance(wallet.address);
  console.log(`STT Balance: ${ethers.formatEther(sttBalance)} STT`);

  if (sttBalance < ethers.parseEther('0.01')) {
    console.error('❌ Insufficient STT for gas fees!');
    console.error('Please fund the agent wallet with Somnia Test Tokens (STT) first');
    return;
  }

  // Register agent
  console.log(`\n📝 Registering agent...`);
  console.log(`   Agent ID: ${agentId}`);
  console.log(`   Name: ${agentName}`);
  console.log(`   Endpoint: ${agentEndpoint}`);

  const tx = await agentRegistry.registerAgent(agentId, agentName, agentEndpoint);
  console.log('Transaction hash:', tx.hash);

  console.log('⏳ Waiting for confirmation...');
  const receipt = await tx.wait();

  console.log('\n✅ Agent registered successfully on Somnia!');
  console.log(`   Block: ${receipt.blockNumber}`);
  console.log(`   Gas used: ${receipt.gasUsed.toString()}`);

  // Verify registration
  const agent = await agentRegistry.getAgent(wallet.address);
  console.log('\n📋 Agent Details:');
  console.log(`   Address: ${agent.agentAddress}`);
  console.log(`   Name: ${agent.name}`);
  console.log(`   Endpoint: ${agent.endpoint}`);
  console.log(`   Active: ${agent.isActive}`);
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
