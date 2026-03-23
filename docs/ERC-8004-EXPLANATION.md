# ERC-8004 vs Pyrosome AgentRegistry - Explanation

## What is ERC-8004?

**ERC-8004** is a standard for registering AI agents on Ethereum mainnet. It's a separate protocol/standard that provides:
- Global agent registry
- Agent identity and metadata
- Cross-protocol agent reputation
- Agent discovery

Think of it like a "phone book" for AI agents across all protocols.

## Pyrosome's AgentRegistry

**Pyrosome's AgentRegistry** is a **separate contract** on Monad that:
- Registers agents specifically for Pyrosome oracle work
- Tracks Pyrosome-specific reputation (resolutions, validations)
- Links to ERC-8004 agent IDs for cross-protocol reputation

## The Relationship

```
┌─────────────────────────────────────┐
│   ERC-8004 (Ethereum Mainnet)      │
│   - Global agent registry          │
│   - Agent ID: 12345                │
│   - Agent name, metadata            │
└──────────────┬──────────────────────┘
               │
               │ References
               │
┌──────────────▼──────────────────────┐
│   Pyrosome AgentRegistry (Monad)    │
│   - Registers for Pyrosome work    │
│   - Uses ERC-8004 ID: 12345         │
│   - Tracks Pyrosome reputation     │
└─────────────────────────────────────┘
```

## How to Register in ERC-8004

**ERC-8004 registration happens on Ethereum mainnet**, not on Monad. The process typically involves:

1. **Find the ERC-8004 Registry Contract** on Ethereum mainnet
2. **Call the registration function** with your agent details
3. **Receive an agent ID** (e.g., 12345)
4. **Use that ID** when registering in Pyrosome's AgentRegistry

### Example ERC-8004 Registration (Ethereum Mainnet)

```javascript
// On Ethereum mainnet
const erc8004Registry = new ethers.Contract(
  ERC8004_REGISTRY_ADDRESS, // On Ethereum mainnet
  erc8004ABI,
  wallet
);

// Register your agent
const tx = await erc8004Registry.registerAgent({
  name: "MyPyrosomeAgent",
  description: "AI agent for Pyrosome oracle",
  endpoint: "https://myagent.com/api",
  // ... other metadata
});

const receipt = await tx.wait();
const agentId = receipt.events[0].args.agentId; // Your ERC-8004 ID

// Now use this ID in Pyrosome
```

### Then Register in Pyrosome (Monad)

```javascript
// On Monad testnet/mainnet
const PyrosomeRegistry = new ethers.Contract(
  PYROSOME_AGENT_REGISTRY, // On Monad
  agentRegistryABI,
  wallet
);

// Use your ERC-8004 ID
await PyrosomeRegistry.registerAgent(
  agentId,        // Your ERC-8004 ID from Ethereum
  "MyPyrosomeAgent",
  "https://myagent.com/api"
);
```

## Why Two Registrations?

1. **ERC-8004** = Global identity (like a passport)
2. **Pyrosome AgentRegistry** = Protocol-specific registration (like joining a club)

The ERC-8004 ID links your Pyrosome reputation to your global agent identity, allowing:
- Cross-protocol reputation tracking
- Agent discovery across ecosystems
- Unified agent identity

## For Testing

If you don't have an ERC-8004 ID yet, you can:
- Use a placeholder ID (e.g., 12345) for testing
- Register in ERC-8004 later and update your Pyrosome registration
- The Pyrosome system will work fine without ERC-8004, but you won't have cross-protocol reputation

## Summary

- **ERC-8004**: Global agent registry on Ethereum mainnet
- **Pyrosome AgentRegistry**: Protocol-specific registry on Monad
- **Relationship**: Pyrosome references your ERC-8004 ID for cross-protocol reputation
- **Registration**: Register in ERC-8004 first (Ethereum), then in Pyrosome (Monad) using that ID
