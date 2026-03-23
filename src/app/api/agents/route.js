import { NextResponse } from 'next/server'
import { ethers } from 'ethers'

const AGENT_REGISTRY_ABI = [
  'function getAllAgents() external view returns (address[])',
  'function getAgent(address) external view returns (tuple(address agentAddress,uint256 erc8004AgentId,string name,string endpoint,uint256 reputationScore,uint256 totalResolutions,uint256 correctResolutions,uint256 totalValidations,bool isActive,uint256 registeredAt))',
]

const RPC_URL = process.env.RPC_URL
const AGENT_REGISTRY_ADDRESS = process.env.PYROSOME_AGENT_REGISTRY

export async function GET() {
  try {
    if (!RPC_URL || !AGENT_REGISTRY_ADDRESS) {
      return NextResponse.json({ agents: [] })
    }

    const provider = new ethers.JsonRpcProvider(RPC_URL)
    const registry = new ethers.Contract(AGENT_REGISTRY_ADDRESS, AGENT_REGISTRY_ABI, provider)

    const addrs = await registry.getAllAgents()
    const agents = await Promise.all(
      addrs.map(async (addr) => {
        const a = await registry.getAgent(addr)
        return {
          address: a.agentAddress,
          erc8004AgentId: Number(a.erc8004AgentId),
          name: a.name,
          endpoint: a.endpoint,
          reputationScore: Number(a.reputationScore),
          totalResolutions: Number(a.totalResolutions),
          correctResolutions: Number(a.correctResolutions),
          totalValidations: Number(a.totalValidations),
          isActive: a.isActive,
          registeredAt: Number(a.registeredAt),
        }
      })
    )

    return NextResponse.json({ agents })
  } catch (e) {
    console.error('Error loading agents:', e)
    return NextResponse.json({ error: e.message || 'Failed to load agents' }, { status: 500 })
  }
}

