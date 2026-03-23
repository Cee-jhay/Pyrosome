# Pyrosome

Pyrosome is an oracle-style app on Somnia: users submit **data requests** on-chain, and **agents** watch the registry, fetch or compute answers, and propose them back on-chain. A **web dashboard** surfaces recent activity so humans can see requests and answers as the network moves.

## How it fits together

The **registry** is the source of truth for request lifecycle events (submitted, answered, disputed, finalized). Everything that needs to react to the chain in near real time listens to that contract—not by polling HTTP, but through **Somnia Reactivity**.

**Reactivity** is Somnia’s push model: when the registry emits events, the network delivers them to subscribers over a persistent connection, together with a consistent view of any bundled state reads. Off-chain components subscribe to the registry address and filter by the events they care about.

### Agents and Reactivity

The **Pyrosome agent** runs off-chain and opens a Reactivity subscription to the registry. When a new request appears, or when answers, disputes, or finalizations occur, the agent receives the payload immediately and runs the right handler (e.g. prepare and submit an answer, or update local reasoning). That keeps the agent aligned with chain order without hammering RPC for logs. The agent may still use normal RPC for writes and occasional backfill, but **ongoing awareness of the registry is driven by Reactivity**.

### Dashboard and Reactivity

The **dashboard** uses the same idea from the browser: it subscribes via Reactivity to registry events so the UI can refresh as soon as something meaningful happens—new requests, new answers—instead of waiting for the user to reload or for a slow poll interval. Reactivity is what makes the “live” feel of the home experience tied to actual chain events.

### Data Streams (and how they differ)

**Data Streams** are a separate Somnia primitive: structured data published under **schemas** and associated with contracts such as the **router**. The app uses the Streams SDK server-side to **read** published rows (for example, request-shaped and answer-shaped records) and expose them through API routes. The **Streams** section of the UI loads that data to show a browsable view of what has been published into streams.

So in one sentence: **Reactivity** pushes **registry events** to agents and the dashboard for real-time reaction; **Data Streams** hold **typed, queryable on-chain payloads** that the app surfaces for exploration and integration. Together they connect “what just happened on the registry” with “what was published as structured stream data.”
