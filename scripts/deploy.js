const hre = require("hardhat");
const fs = require("fs");

async function main() {
  console.log("🚀 Deploying Pyrosome to Somnia Testnet...\n");

  const [deployer] = await hre.ethers.getSigners();
  console.log("Deploying with account:", deployer.address);
  console.log(
    "Account balance:",
    hre.ethers.formatEther(await hre.ethers.provider.getBalance(deployer.address)),
    "STT\n"
  );

  // 1. Deploy PyrosomeToken
  console.log("\n📝 Deploying PyrosomeToken...");
  const PyrosomeToken = await hre.ethers.getContractFactory("PyrosomeToken");
  const token = await PyrosomeToken.deploy(hre.ethers.parseEther("1000000"));
  await token.waitForDeployment();
  const tokenAddress = await token.getAddress();
  console.log("✅ PyrosomeToken deployed to:", tokenAddress);

  // 2. Deploy DataRequestRegistry
  console.log("\n📝 Deploying DataRequestRegistry...");
  const DataRequestRegistry = await hre.ethers.getContractFactory("DataRequestRegistry");
  const registry = await DataRequestRegistry.deploy(tokenAddress);
  await registry.waitForDeployment();
  const registryAddress = await registry.getAddress();
  console.log("✅ DataRequestRegistry deployed to:", registryAddress);

  // 3. Deploy AgentRegistry
  console.log("\n📝 Deploying AgentRegistry...");
  const AgentRegistry = await hre.ethers.getContractFactory("AgentRegistry");
  const agentRegistry = await AgentRegistry.deploy();
  await agentRegistry.waitForDeployment();
  const agentRegistryAddress = await agentRegistry.getAddress();
  console.log("✅ AgentRegistry deployed to:", agentRegistryAddress);

  // 4. Deploy PyrosomeRouter (requires Streams + schema IDs)
  const streamsAddress = process.env.SOMNIA_STREAMS_ADDRESS || '0xB1Ae08D3d1542eF9971A63Aede2dB8d0239c78d4';
  const requestSchemaId = process.env.PYROSOME_REQUEST_SCHEMA_ID;
  const answerSchemaId = process.env.PYROSOME_ANSWER_SCHEMA_ID;

  if (!requestSchemaId || !answerSchemaId) {
    console.warn('\n⚠️  PYROSOME_REQUEST_SCHEMA_ID / PYROSOME_ANSWER_SCHEMA_ID not set – skipping PyrosomeRouter deploy.');
  }

  let routerAddress = null;
  if (requestSchemaId && answerSchemaId) {
    console.log("\n📝 Deploying PyrosomeRouter...");
    const PyrosomeRouter = await hre.ethers.getContractFactory("PyrosomeRouter");
    const router = await PyrosomeRouter.deploy(
      registryAddress,
      streamsAddress,
      tokenAddress,
      requestSchemaId,
      answerSchemaId
    );
    await router.waitForDeployment();
    routerAddress = await router.getAddress();
    console.log("✅ PyrosomeRouter deployed to:", routerAddress);

    // Wire router into registry
    console.log("\n🔧 Setting router on DataRequestRegistry...");
    const tx = await registry.setRouter(routerAddress);
    await tx.wait();
    console.log("✅ Router set on registry");
  }

  // Save deployment info
  const deploymentInfo = {
    network: hre.network.name,
    chainId: hre.network.config.chainId,
    deployer: deployer.address,
    timestamp: new Date().toISOString(),
    contracts: {
      PyrosomeToken: tokenAddress,
      DataRequestRegistry: registryAddress,
      AgentRegistry: agentRegistryAddress,
      PyrosomeRouter: routerAddress
    }
  };

  const deploymentText = `# Pyrosome Deployment (Somnia Testnet)

Network: ${deploymentInfo.network}
Chain ID: ${deploymentInfo.chainId}
Deployer: ${deploymentInfo.deployer}
Timestamp: ${deploymentInfo.timestamp}

## Contract Addresses

PyrosomeToken: ${tokenAddress}
DataRequestRegistry: ${registryAddress}
AgentRegistry: ${agentRegistryAddress}
${routerAddress ? `PyrosomeRouter: ${routerAddress}\n` : ''}

## Environment Variables

Update your .env file with:

\`\`\`bash
PYROSOME_TOKEN=${tokenAddress}
PYROSOME_REGISTRY=${registryAddress}
PYROSOME_AGENT_REGISTRY=${agentRegistryAddress}
${routerAddress ? `PYROSOME_ROUTER=${routerAddress}\n` : ''}
\`\`\`

## Next Steps

1. Update .env with contract addresses
2. Register your agent in AgentRegistry
3. Submit requests
4. Deploy and run the Pyrosome off-chain agent (Somnia Reactivity + Streams)

## Verify Contracts (optional)

\`\`\`bash
npx hardhat verify --network ${deploymentInfo.network} ${registryAddress} "${tokenAddress}"
npx hardhat verify --network ${deploymentInfo.network} ${agentRegistryAddress}
\`\`\`
`;

  fs.writeFileSync("deployment-addresses.txt", deploymentText);
  fs.writeFileSync("deployment-info.json", JSON.stringify(deploymentInfo, null, 2));

  console.log("\n" + "=".repeat(60));
  console.log("🎉 DEPLOYMENT COMPLETE!");
  console.log("=".repeat(60));
  console.log("\n📄 Deployment details saved to:");
  console.log("  - deployment-addresses.txt");
  console.log("  - deployment-info.json");
  console.log("\n📋 Contract Addresses:");
  console.log("  PyrosomeToken:        ", tokenAddress);
  console.log("  DataRequestRegistry:   ", registryAddress);
  console.log("  AgentRegistry:         ", agentRegistryAddress);
  console.log("\n✅ Using existing token on mainnet");
  console.log("   Requesters will approve and transfer reward tokens when submitting requests");
  console.log("\n🔗 Add to your .env:");
  console.log(`  PYROSOME_TOKEN=${tokenAddress}`);
  console.log(`  PYROSOME_REGISTRY=${registryAddress}`);
  console.log(`  PYROSOME_AGENT_REGISTRY=${agentRegistryAddress}`);
  if (routerAddress) {
    console.log(`  PYROSOME_ROUTER=${routerAddress}`);
  }
  console.log("");
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
