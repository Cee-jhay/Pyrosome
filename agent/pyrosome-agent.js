// Pyrosome Agent - Listens for requests and resolves them using OpenAI + APIs
const { ethers } = require('ethers');
const { defineChain, createPublicClient, webSocket } = require('viem');
const { SDK: ReactivitySDK } = require('@somnia-chain/reactivity');
const axios = require('axios');
const fs = require('fs');
const OpenAI = require('openai');
require('dotenv').config();

// Configuration
const STORAGE_FILE = './agent-storage.json';

// Load API config from multiple possible locations
function loadAPIConfig() {
  const configPaths = [
    './api-config.json',
    './developement/Pyrosome/api-config.json',
    './guide/api-config.json'
  ];
  
  for (const path of configPaths) {
    try {
      return JSON.parse(fs.readFileSync(path, 'utf8'));
    } catch (error) {
      continue;
    }
  }
  
  throw new Error('Could not find api-config.json in any expected location');
}

// Initialize OpenAI (if API key is provided)
let openai = null;
if (process.env.OPENAI_API_KEY) {
  openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
}

// Load storage
function loadStorage() {
  try {
    if (fs.existsSync(STORAGE_FILE)) {
      return JSON.parse(fs.readFileSync(STORAGE_FILE, 'utf8'));
    }
  } catch (error) {
    console.error('Error loading storage:', error);
  }
  return { trackedRequests: {} };
}

// Save storage
function saveStorage(storage) {
  try {
    fs.writeFileSync(STORAGE_FILE, JSON.stringify(storage, null, 2));
  } catch (error) {
    console.error('Error saving storage:', error);
  }
}

let storage = loadStorage();
console.log(`Loaded ${Object.keys(storage.trackedRequests).length} tracked requests`);

// Lock to prevent concurrent execution of resolveQuery for the same request
const processingLocks = new Set();

// Lock to prevent nonce collisions across *different* requests.
// Ethers wallet nonces are shared per account; if we broadcast txs for multiple
// requests concurrently, we can hit "nonce too low / already been used".
let walletTxInFlight = false;

// Setup blockchain connection (Somnia Testnet)
const HTTP_RPC_URL = process.env.RPC_URL || 'https://api.infra.testnet.somnia.network';
const WS_RPC_URL = process.env.SOMNIA_WS_RPC_URL || 'wss://api.infra.testnet.somnia.network/ws';

// HTTP provider for transactions (ethers)
const httpProvider = new ethers.JsonRpcProvider(HTTP_RPC_URL);
const wallet = new ethers.Wallet(process.env.PYROSOME_AGENT_KEY, httpProvider);

console.log('🤖 Pyrosome Agent Starting...');
console.log(`Wallet: ${wallet.address}`);

// Contract addresses (Somnia Testnet)
const registryAddress = process.env.PYROSOME_REGISTRY;
const tokenAddress = process.env.PYROSOME_TOKEN;
const routerAddress = process.env.PYROSOME_ROUTER;

// Contract ABIs
const registryABI = [
  "event RequestSubmitted(uint256 indexed requestId, address indexed requester, string request, string category, uint256 validFrom, uint256 deadline, uint256 reward, uint256 bondRequired)",
  "event AnswerProposed(uint256 indexed requestId, uint256 indexed answerId, address indexed agent, uint256 agentId, bytes answer, uint256 bond)",
  "event AnswerDisputed(uint256 indexed requestId, uint256 indexed answerId, address indexed disputer, uint256 disputerAgentId, bytes disputedAnswer, uint256 bond, uint256 originalAnswerId)",
  "event RequestFinalized(uint256 indexed requestId, uint256 indexed winningAnswerId, address indexed winner, uint256 reward)",
  "function getQuery(uint256 requestId) external view returns (tuple(uint256 requestId, string request, uint256 validFrom, uint256 deadline, address requester, string category, uint8 expectedFormat, uint256 bondRequired, uint256 reward, uint8 status, uint256 createdAt, uint256 resolvedAt))",
  "function resolveRequest(uint256 requestId, uint256 agentId, bytes calldata answer, string calldata source, bool isPrivateSource) external",
  "function getAnswers(uint256 requestId) external view returns (tuple(uint256 answerId, uint256 requestId, address agent, uint256 agentId, bytes answer, string source, bool isPrivateSource, uint256 bond, uint256 validations, uint256 disputes, uint256 timestamp, bool isOriginal)[])",
  "function finalizeRequest(uint256 requestId) external"
];

const tokenABI = [
  "function approve(address spender, uint256 amount) external returns (bool)",
  "function balanceOf(address account) external view returns (uint256)"
];

const routerABI = [
  "function publishAnswerToStreams(uint256 requestId, uint256 answerId) external"
];

// Use ethers Contract for writes, Reactivity for event streaming
const registryIface = new ethers.Interface(registryABI);
const registryWithWallet = new ethers.Contract(registryAddress, registryABI, wallet); // For transactions
const token = new ethers.Contract(tokenAddress, tokenABI, wallet);
const router =
  routerAddress && routerAddress !== ""
    ? new ethers.Contract(routerAddress, routerABI, wallet)
    : null;

// No IPFS – requests are plain text on-chain

// Somnia Testnet chain for Reactivity (viem)
const somniaTestnet = defineChain({
  id: 50312,
  name: 'Somnia Testnet',
  nativeCurrency: { name: 'Somnia Test Token', symbol: 'STT', decimals: 18 },
  rpcUrls: {
    default: {
      http: [HTTP_RPC_URL],
      webSocket: [WS_RPC_URL]
    }
  }
});

// Public client for Reactivity SDK (must use WebSocket transport)
const publicClient = createPublicClient({
  chain: somniaTestnet,
  transport: webSocket(WS_RPC_URL)
});

const reactivitySdk = new ReactivitySDK({
  public: publicClient
});

// Use OpenAI to understand query and extract information
async function understandQuery(query) {
  if (!openai) {
    console.log('⚠️  OpenAI not configured, using basic parsing');
    return { teams: extractTeamsBasic(query), date: extractDateBasic(query) };
  }

  // Get model from env or use default
  const model = process.env.OPENAI_MODEL || 'gpt-4o';
  const currentYear = new Date().getUTCFullYear();
  
  try {
    let response;
    let useJsonMode = false;
    
    // Try with JSON mode first (for models that support it)
    try {
      response = await openai.chat.completions.create({
        model: model,
        messages: [
          {
            role: 'system',
            content: 'You are a query parser for a sports oracle. Extract teams, dates, and question type from queries. Return ONLY valid JSON with: teams (array), date (YYYY-MM-DD or null), questionType (score, winner, etc). Do not include any text outside the JSON object.'
          },
          {
            role: 'user',
            content: `Parse this query and return JSON: ${query}`
          }
        ],
        response_format: { type: 'json_object' },
        temperature: 0.1
      });
      useJsonMode = true;
    } catch (jsonError) {
      // Fallback: try without JSON mode (for models that don't support it)
      console.log(`   JSON mode not supported, trying without...`);
      try {
        response = await openai.chat.completions.create({
          model: model,
          messages: [
            {
              role: 'system',
              content: 'You are a query parser for a sports oracle. Extract teams, dates, and question type from queries. You MUST return ONLY valid JSON, no other text. Format: {"teams": ["team1", "team2"], "date": "YYYY-MM-DD or null", "questionType": "score|winner|etc"}'
            },
            {
              role: 'user',
              content: `Parse this query and return ONLY JSON: ${query}`
            }
          ],
          temperature: 0.1
        });
      } catch (fallbackError) {
        console.error('OpenAI API error:', fallbackError.message);
        return { teams: extractTeamsBasic(query), date: extractDateBasic(query) };
      }
    }

    const content = response.choices[0].message.content.trim();
    
    // Robust JSON extraction - handle any format
    let jsonStr = content;
    
    // Remove markdown code blocks if present
    jsonStr = jsonStr.replace(/```json\s*/g, '').replace(/```\s*/g, '');
    
    // Extract JSON object (handles text before/after)
    const jsonMatch = jsonStr.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      jsonStr = jsonMatch[0];
    }
    
    // Try to parse
    try {
      const parsed = JSON.parse(jsonStr);
      
      // Validate structure
      if (!parsed.teams || !Array.isArray(parsed.teams)) {
        parsed.teams = extractTeamsBasic(query);
      }
      if (!parsed.date) {
        parsed.date = extractDateBasic(query);
      }
      if (!parsed.questionType) {
        parsed.questionType = 'score';
      }
      
      return parsed;
    } catch (parseError) {
      console.error('JSON parse error:', parseError.message);
      console.error('   Content:', content.substring(0, 200));
      // Fallback to basic extraction
      return { teams: extractTeamsBasic(query), date: extractDateBasic(query) };
    }
  } catch (error) {
    console.error('OpenAI error:', error.message);
    return { teams: extractTeamsBasic(query), date: extractDateBasic(query) };
  }
}

// Basic extraction fallback
function extractTeamsBasic(query) {
  const queryLower = query.toLowerCase();
  const teams = [];
  const commonTeams = ['arsenal', 'chelsea', 'sunderland', 'liverpool', 'manchester united', 'manchester city'];
  for (const team of commonTeams) {
    if (queryLower.includes(team)) {
      teams.push(team);
    }
  }
  return teams.length >= 2 ? teams : null;
}

function extractDateBasic(query) {
  const dateMatch = query.match(/(\d{4}-\d{2}-\d{2})/);
  return dateMatch ? dateMatch[1] : null;
}

// Generic LLM-driven data fetching - NO HARDCODED API LOGIC
async function fetchDataForQuery(query, category, apiConfig) {
  if (!openai) {
    console.error('   OpenAI not configured - cannot fetch data dynamically');
    return null;
  }

  // Find API for this category
  const api = apiConfig.apis.find(a => a.category.toLowerCase() === category.toLowerCase());
  if (!api) {
    console.error(`   No API configured for category "${category}"`);
    return null;
  }

  // Read API documentation
  const docsPaths = [
    api.docsFile,
    `./${api.docsFile}`,
    `./developement/Pyrosome/${api.docsFile}`,
    `./guide/${api.docsFile}`
  ];
  
  let apiDocs = '';
  for (const docsPath of docsPaths) {
    try {
      apiDocs = fs.readFileSync(docsPath, 'utf8');
      console.log(`   Loaded API docs from ${docsPath}`);
      break;
    } catch (error) {
      continue;
    }
  }

  if (!apiDocs) {
    console.error(`   Could not read API docs for ${api.name}`);
    return null;
  }

  // Get API key - use env var, then free key if available, then error if required
  let apiKey = process.env[api.apiKeyEnvVar];
  if (!apiKey) {
    if (api.freeApiKey) {
      apiKey = api.freeApiKey;
      console.log(`   Using free API key: ${apiKey}`);
    } else if (api.apiKeyRequired) {
      console.error(`   API key required but not found: ${api.apiKeyEnvVar}`);
      return null;
    }
  }

  // Use LLM to construct API call based on docs
  const model = process.env.OPENAI_MODEL || 'gpt-4o';
  const currentYear = new Date().getUTCFullYear();
  
  try {
    console.log(`   Using LLM to construct API call for ${api.name}...`);
    
    const response = await openai.chat.completions.create({
      model: model,
      messages: [
        {
          role: 'system',
          content: `You are an API integration assistant. Your job is to:
1. Understand the user's query - extract CORE keywords (not every word)
2. Read the API documentation provided
3. Construct the appropriate API call(s) to answer the query
4. Return a JSON object with the API call details

CRITICAL RULES FOR QUERY CONSTRUCTION:
1. Extract CORE keywords only (main subjects, key topics) - avoid including every word:
   - Good: "Trump midterm plans" (core: person + topic)
   - Bad: "Trump announce his midterm plans on February" (too many words)
   - Good: "White House ICE polling" (core entities)
   - Bad: "White House deny plans for ICE at polling places" (too specific)

2. DATE HANDLING - ALWAYS use separate date parameters, NEVER put date in query string:
   - If query mentions a date (e.g., "February 9, 2026"), extract it and use "from" and "to" parameters
   - Format: from=YYYY-MM-DD&to=YYYY-MM-DD (use same date for both if single day)
   - NEVER include date in the "q" parameter - dates go in "from"/"to" only
   - Example: Query "Did X happen on Feb 9, 2026?" → q=X&from=2026-02-09&to=2026-02-09

3. Keyword selection:
   - Include main subjects (people, organizations, topics)
   - Include key actions/topics if relevant (e.g., "midterm", "election", "score")
   - Skip common words: "did", "the", "for", "at", "on", "his", "her", etc.
   - Use 3-5 core keywords maximum for better search results

IMPORTANT PRIORITIES:
- If query asks "what was" or "who won", prioritize MOST RECENT match
- If query mentions a specific date, ALWAYS use from/to parameters (not in query string)
- For sports queries, prefer endpoints that return recent/completed matches
- Use endpoints that filter by date when available

API Configuration:
- Name: ${api.name}
- Base URL: ${api.baseUrl}
- API Key Location: ${api.apiKeyLocation}
- API Key: ${apiKey || 'Not required'}
- Free API Key Available: ${api.freeApiKey ? `Yes (${api.freeApiKey})` : 'No'}
- Category: ${api.category}
${api.defaultParams ? `- Default Parameters: ${JSON.stringify(api.defaultParams)} (ALWAYS include these in API calls)` : ''}

API Documentation:
${apiDocs}

Return JSON with this structure:
{
  "method": "GET" or "POST",
  "url": "full URL with parameters",
  "headers": {},
  "body": null or object for POST,
  "steps": ["step1", "step2"] // if multiple API calls needed
}

If multiple API calls are needed, return the first one in "url" and list all steps in "steps" array.
Prioritize endpoints that return recent/completed matches first.`
        },
        {
          role: 'user',
          content: `Query: "${query}"

Construct the API call(s) needed to answer this query using the API documentation above.`
        }
      ],
      response_format: { type: 'json_object' },
      temperature: 0.1
    });

    const apiCallPlan = JSON.parse(response.choices[0].message.content);

    // Sports safeguard: if query has no explicit year, keep inferred dates in current year.
    if (category.toLowerCase() === 'sports' && typeof apiCallPlan.url === 'string') {
      const queryHasExplicitYear = /\b(19|20)\d{2}\b/.test(query);
      if (!queryHasExplicitYear) {
        apiCallPlan.url = apiCallPlan.url
          .replace(/([?&]d=)(\d{4})-(\d{2})-(\d{2})/gi, (_m, prefix, _y, mm, dd) => `${prefix}${currentYear}-${mm}-${dd}`)
          .replace(/([?&](?:from|to)=)(\d{4})-(\d{2})-(\d{2})/gi, (_m, prefix, _y, mm, dd) => `${prefix}${currentYear}-${mm}-${dd}`);
      }
    }

    console.log(`   API call plan: ${apiCallPlan.method} ${apiCallPlan.url}`);

    // Execute the API call
    let apiResponse;
    if (apiCallPlan.method === 'POST') {
      apiResponse = await axios.post(apiCallPlan.url, apiCallPlan.body || {}, {
        headers: apiCallPlan.headers || {}
      });
    } else {
      apiResponse = await axios.get(apiCallPlan.url, {
        headers: apiCallPlan.headers || {}
      });
    }

    // TheSportsDB sports fallback:
    // If the LLM planned a `searchevents.php` lookup and it returned zero events,
    // handle "fixture winner on a specific day" by:
    //  1) fetching `searchevents.php?e=...` without the date and filtering by month/day,
    //  2) if still nothing, trying `eventsday.php` for the candidate date (plus/minus a few days).
    if (
      api.name === 'TheSportsDB' &&
      category.toLowerCase() === 'sports' &&
      /\/searchevents\.php/i.test(apiCallPlan.url) &&
      (!Array.isArray(apiResponse?.data?.event) || apiResponse.data.event.length === 0)
    ) {
      try {
        console.log('   Sports fallback: searchevents returned 0 events, trying smarter strategies...');
        const authBase = `${api.baseUrl}/${apiKey}`;

        const urlObj = new URL(apiCallPlan.url);
        const d = urlObj.searchParams.get('d'); // expected YYYY-MM-DD
        const e = urlObj.searchParams.get('e'); // expected TeamA_vs_TeamB

        if (!d || !e) throw new Error('missing d or e');

        const teamsFromE = (() => {
          const parts = e.split(/_vs_/i);
          if (parts.length < 2) return null;
          const a = parts[0].replace(/_/g, ' ').trim();
          const b = parts[1].replace(/_/g, ' ').trim();
          return a && b ? { a, b } : null;
        })();

        if (!teamsFromE) throw new Error('could not parse teams from e');

        const normalizeTeam = (s) =>
          (s || '')
            .toLowerCase()
            .replace(/\d+/g, '')
            .replace(/[^a-z]/g, '')
            .trim();

        const namesMatch = (x, y) => {
          const nx = normalizeTeam(x);
          const ny = normalizeTeam(y);
          if (!nx || !ny) return false;
          if (nx === ny) return true;
          return nx.includes(ny) || ny.includes(nx);
        };

        const normA = normalizeTeam(teamsFromE.a);
        const normB = normalizeTeam(teamsFromE.b);

        const baseDate = new Date(`${d}T00:00:00Z`);
        const mm = baseDate.getUTCMonth();
        const dd = baseDate.getUTCDate();
        const cutoffTs = baseDate.getTime() + 86400000 - 1; // end of cutoff day
        // Treat these as "last match up to the cutoff date" questions even if
        // the user doesn't literally write "last".
        const isLastMatchQuery =
          /\blast\s+(match|game|fixture)\b/i.test(query) ||
          (/\b(won|win)\b/i.test(query) && /\b(match|game|fixture)\b/i.test(query));

        const getEvents = async (url) => {
          const resp = await axios.get(url);
          // TheSportsDB uses different top-level arrays:
          // - eventsday: `events` or `event`
          // - eventresults: `results` (often), sometimes `event`
          return (resp?.data?.events || resp?.data?.event || resp?.data?.results || []).filter(Boolean);
        };

        // Strategy 1: matchup search without date, then pick the most recent
        // match that occurred on the same month/day.
        try {
          const aNorm = normalizeTeam(teamsFromE.a)
          const bNorm = normalizeTeam(teamsFromE.b)

          // TheSportsDB sometimes requires full club names in the `e=` parameter
          // (e.g. "Leverkusen" may not work, but "Bayer Leverkusen" does).
          const toEventParam = (s) => (s || '').trim().replace(/\s+/g, '_')
          const aAlt = [teamsFromE.a]
          if (aNorm === 'leverkusen') aAlt.push('Bayer Leverkusen')
          if (aNorm === 'bayerleverkusen') aAlt.push('Bayer Leverkusen')

          const bAlt = [teamsFromE.b]
          if (bNorm === 'asernal') bAlt.push('Arsenal')

          const eCandidates = []
          for (const aa of aAlt) {
            for (const bb of bAlt) {
              const cand = `${toEventParam(aa)}_vs_${toEventParam(bb)}`
              eCandidates.push(cand)
            }
          }

          const uniqueECandidates = [...new Set(eCandidates)]

          let allEvents = []
          let usedECandidate = e
          let usedSeareventsUrl = null
          for (const candE of uniqueECandidates) {
            const candUrl = `${authBase}/searchevents.php?e=${encodeURIComponent(candE)}`
            console.log(`   Sports fallback: trying searchevents without date (${candUrl})`)
            allEvents = await getEvents(candUrl)
            console.log(`   Sports fallback: searchevents returned ${allEvents.length} events total (e=${candE})`)
            if (allEvents.length > 0) {
              usedECandidate = candE
              usedSeareventsUrl = candUrl
              break
            }
          }

          if (!allEvents.length) {
            console.log(`   Sports fallback: no searchevents results even after aliases (e=${usedECandidate})`)
          }

          const parsedEvents = allEvents
            .map((ev) => {
              const dateStr = ev?.dateEvent || ev?.date;
              const datePart =
                typeof dateStr === 'string' ? dateStr.match(/\d{4}-\d{2}-\d{2}/)?.[0] : null;
              const parsed = datePart ? new Date(`${datePart}T00:00:00Z`) : null;
              return { ev, parsed };
            })
            .filter((x) => x.parsed);

          const teamMatches = (ev) => {
            const home = ev?.strHomeTeam;
            const away = ev?.strAwayTeam;
            return (
              (namesMatch(home, teamsFromE.a) && namesMatch(away, teamsFromE.b)) ||
              (namesMatch(home, teamsFromE.b) && namesMatch(away, teamsFromE.a))
            );
          };

          let matched = null;
          if (isLastMatchQuery) {
            const beforeCutoff = parsedEvents
              .filter(({ parsed }) => parsed.getTime() <= cutoffTs)
              .filter(({ ev }) => teamMatches(ev))
              .sort((a, b) => b.parsed.getTime() - a.parsed.getTime());

            console.log(`   Sports fallback: last-match candidates before cutoff = ${beforeCutoff.length}`);
            matched = beforeCutoff[0]?.ev || null;
          } else {
            const candidates = parsedEvents.filter(({ parsed }) => parsed.getUTCMonth() === mm && parsed.getUTCDate() === dd);
            console.log(`   Sports fallback: candidates matching month/day = ${candidates.length}`);

            const teamMatched = candidates
              .filter(({ ev }) => teamMatches(ev))
              .sort((a, b) => b.parsed.getTime() - a.parsed.getTime());

            matched = teamMatched[0]?.ev || null;
          }

          if (matched) {
            console.log(
              `   Sports fallback: matched on ${matched.dateEvent || matched.date || d} via searchevents`
            );
            const homeTeam = matched.strHomeTeam;
            const awayTeam = matched.strAwayTeam;
            const hs = Number(matched.intHomeScore);
            const as = Number(matched.intAwayScore);

            // If searchevents already includes scores, use them.
            if (Number.isFinite(hs) && Number.isFinite(as) && homeTeam && awayTeam) {
              const answer =
                hs === as ? `Draw (${hs}-${as})` : `${hs > as ? homeTeam : awayTeam} won (${hs}-${as})`;
              console.log(`   Sports fallback answer: ${answer}`);
              return {
                answer,
                source: usedSeareventsUrl || `${authBase}/searchevents.php?e=${encodeURIComponent(usedECandidate)}`,
                isPrivate: false
              };
            }

            // Otherwise, fetch detailed results by idEvent.
            if (matched.idEvent) {
              const resultsUrl = `${authBase}/eventresults.php?id=${encodeURIComponent(matched.idEvent)}`;
              try {
                const resultsEvents = await getEvents(resultsUrl);
                const resultRow = resultsEvents[0];
                const rHome = resultRow?.strHomeTeam || homeTeam;
                const rAway = resultRow?.strAwayTeam || awayTeam;
                const rHs = Number(resultRow?.intHomeScore);
                const rAs = Number(resultRow?.intAwayScore);
                if (Number.isFinite(rHs) && Number.isFinite(rAs) && rHome && rAway) {
                  const answer = rHs === rAs ? `Draw (${rHs}-${rAs})` : `${rHs > rAs ? rHome : rAway} won (${rHs}-${rAs})`;
                  console.log(`   Sports fallback answer (eventresults): ${answer}`);
                  return { answer, source: resultsUrl, isPrivate: false };
                }
                console.log('   Sports fallback: eventresults matched event but scores missing', {
                  idEvent: matched.idEvent,
                  rHs,
                  rAs,
                  rHome,
                  rAway
                });
              } catch {}
            }
          }
        } catch {}

        // Strategy 2: eventsday for candidate date +/- 1 day (keep low to avoid rate limits)
        const toISODate = (date) => date.toISOString().slice(0, 10);
        const candidatesDays = [0, -1, 1].map((offsetDays) => new Date(baseDate.getTime() + offsetDays * 86400000));

        for (const candidateDate of candidatesDays) {
          const candidateDateStr = toISODate(candidateDate);
          const dayUrl = `${authBase}/eventsday.php?d=${encodeURIComponent(candidateDateStr)}&s=Soccer`;
          const evs = await getEvents(dayUrl);

          const matched = evs.find((ev) => {
            const home = normalizeTeam(ev?.strHomeTeam);
            const away = normalizeTeam(ev?.strAwayTeam);
            return (
              (home === normA && away === normB) ||
              (home === normB && away === normA) ||
              (home.includes(normA) && away.includes(normB)) ||
              (home.includes(normB) && away.includes(normA))
            );
          });

          if (!matched) continue;

          console.log(`   Sports fallback: matched on ${candidateDateStr} via eventsday`);

          const homeScore = matched.intHomeScore;
          const awayScore = matched.intAwayScore;
          const homeTeam = matched.strHomeTeam;
          const awayTeam = matched.strAwayTeam;

          const hs = Number(homeScore);
          const as = Number(awayScore);
          if (!Number.isFinite(hs) || !Number.isFinite(as) || !homeTeam || !awayTeam) continue;

          const answer = hs === as ? `Draw (${hs}-${as})` : `${hs > as ? homeTeam : awayTeam} won (${hs}-${as})`;
          console.log(`   Sports fallback answer: ${answer}`);
          return { answer, source: dayUrl, isPrivate: false };
        }
      } catch (fallbackErr) {
        console.log(`   TheSportsDB fallback failed: ${fallbackErr.message}`);
      }
    }

    // Use LLM to extract answer from API response
    console.log(`   Extracting answer from API response...`);
    
    // Limit response size - only send first 10 articles/results to LLM (to avoid token limits)
    let limitedResponse = apiResponse.data;
    if (apiResponse.data.articles && Array.isArray(apiResponse.data.articles)) {
      limitedResponse = {
        ...apiResponse.data,
        articles: apiResponse.data.articles.slice(0, 10), // Only first 10 articles
        totalResults: apiResponse.data.totalResults // Keep total for context
      };
    } else if (apiResponse.data.event && Array.isArray(apiResponse.data.event)) {
      limitedResponse = {
        ...apiResponse.data,
        event: apiResponse.data.event.slice(0, 10)
      };
    }
    
    const extractResponse = await openai.chat.completions.create({
      model: model,
      messages: [
        {
          role: 'system',
          content: `You are a precise data extraction assistant. Extract ONLY the most relevant answer to the user's query from the API response.

CRITICAL RULES:
1. If multiple matches exist, prioritize:
   - The MOST RECENT match (latest date/publishedAt)
   - If query mentions a specific date, prioritize that exact date
   - If query asks "did X happen" or "what did X do", check if it happened
2. Return ONLY ONE answer - be concise and direct
3. For "did X do Y" queries, answer "Yes" or "No" with brief context
4. For "what did X do" queries, return the action/event
5. Do NOT include multiple matches or explanations unless specifically asked
6. Be brief - answer the question directly without extra context

Original Query: "${query}"
API Response: ${JSON.stringify(limitedResponse, null, 2)}

Return JSON:
{
  "answer": "the single most relevant answer (concise, direct)",
  "source": "URL or source of the data",
  "confidence": "high|medium|low"
}

If the API response doesn't contain the answer, return null for answer.`
        },
        {
          role: 'user',
          content: `Extract the SINGLE most relevant answer to: "${query}"

Remember: Prioritize most recent match, be concise, return only one answer.`
        }
      ],
      response_format: { type: 'json_object' },
      temperature: 0.1
    });

    // Robust JSON parsing with fallback
    let extracted;
    try {
      const content = extractResponse.choices[0].message.content;
      // Try direct parse first
      extracted = JSON.parse(content);
    } catch (parseError) {
      // If JSON mode fails, try to extract JSON from text
      const content = extractResponse.choices[0].message.content;
      const jsonMatch = content.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        try {
          extracted = JSON.parse(jsonMatch[0]);
        } catch (e) {
          console.log('   Could not parse LLM response as JSON');
          console.log('   LLM response:', content.substring(0, 200));
          return null;
        }
      } else {
        console.log('   Could not find JSON in LLM response');
        return null;
      }
    }
    
    if (!extracted.answer || extracted.answer === 'null' || extracted.answer === null) {
      console.log('   Could not extract answer from API response');
      const articleCount = apiResponse.data.articles?.length || 0;
      const articles = apiResponse.data.articles?.slice(0, 3).map(a => a.title) || [];
      console.log('   Response summary:', {
        status: apiResponse.data.status,
        totalResults: apiResponse.data.totalResults || articleCount,
        articlesReturned: articleCount,
        firstArticles: articles.length > 0 ? articles : ['N/A']
      });
      return null;
    }

    return {
      answer: extracted.answer,
      source: extracted.source || apiCallPlan.url,
      isPrivate: false
    };

  } catch (error) {
    console.error(`   Error in LLM-driven API call: ${error.message}`);
    return null;
  }
}

// Resolve a query
async function resolveQuery(requestId) {
  const requestIdStr = requestId.toString();
  
  // Prevent concurrent execution
  if (processingLocks.has(requestIdStr)) {
    return; // Already processing
  }
  
  // Check if already submitted
  const requestData = storage.trackedRequests[requestIdStr];
  if (!requestData) return;
  
  if (requestData.status === 'PROPOSED' || requestData.status === 'FINALIZED') {
    return; // Already handled
  }
  
  try {
    processingLocks.add(requestIdStr);
    
    // Check timing
    const now = Math.floor(Date.now() / 1000);
    if (now < requestData.validFrom) {
      console.log(`⏳ Too early - validFrom is ${new Date(requestData.validFrom * 1000).toLocaleString()}`);
      processingLocks.delete(requestIdStr);
      return;
    }
    if (now > requestData.deadline) {
      console.log(`❌ Deadline passed`);
      delete storage.trackedRequests[requestIdStr];
      saveStorage(storage);
      processingLocks.delete(requestIdStr);
      return;
    }

    // We already have the plain text request on-chain / in storage
    console.log(`Query: "${requestData.request}"`);

    // Load API config
    const apiConfig = loadAPIConfig();
    
    // Fetch data using LLM-driven generic function (works for ANY category/API)
    console.log(`   Fetching data for category: ${requestData.category}`);
    const result = await fetchDataForQuery(requestData.request, requestData.category, apiConfig);

    if (!result) {
      console.log('❌ Could not fetch data');
      requestData.fetchAttempts = Number(requestData.fetchAttempts || 0) + 1;
      if (requestData.fetchAttempts >= 2) {
        requestData.status = 'FAILED';
        console.log(`❌ Marking Request #${requestId} as FAILED after ${requestData.fetchAttempts} attempts`);
      } else {
        console.log(`   Will retry later (attempt ${requestData.fetchAttempts}/2)`);
      }
      saveStorage(storage);
      return;
    }

    console.log(`✅ Found answer: "${result.answer}"`);

    // Approve bond
    const bondAmount = BigInt(requestData.bondRequired);
    const balance = await token.balanceOf(wallet.address);
    if (balance < bondAmount) {
      console.error('❌ Insufficient PYRO balance for bond');
      return;
    }

    console.log('💰 Approving bond...');
    const approveTx = await token.approve(registryAddress, bondAmount);
    await approveTx.wait();

    // Submit answer
    const encodedAnswer = ethers.toUtf8Bytes(result.answer);
    const agentId = process.env.YOUR_ERC8004_AGENT_ID || '12345';
    
    console.log('📝 Submitting resolution...');
    const resolveTx = await registryWithWallet.resolveRequest(
      requestId,
      agentId,
      encodedAnswer,
      result.source,
      result.isPrivate || false
    );

    console.log('⏳ Waiting for confirmation... tx:', resolveTx.hash);
    const receipt = await resolveTx.wait();

    // Get answer ID
    const answers = await registryWithWallet.getAnswers(requestId);
    const myAnswerId = answers.length - 1;

    // Publish answer into Somnia Data Streams via PyrosomeRouter
    if (router) {
      try {
        console.log('🌊 Publishing answer to Somnia Data Streams...');
        const streamTx = await router.publishAnswerToStreams(requestId, myAnswerId);
        console.log('   Streams tx:', streamTx.hash);
        await streamTx.wait();
        console.log('✅ Answer published to Streams');
      } catch (err) {
        console.error('⚠️ Failed to publish answer to Streams (continuing):', err.message);
      }
    } else {
      console.log('ℹ️ No PYROSOME_ROUTER configured, skipping Streams publish');
    }

    // Update storage
    requestData.myAnswerId = myAnswerId;
    requestData.status = 'PROPOSED';
    requestData.fetchAttempts = 0;
    requestData.resolvedAt = Math.floor(Date.now() / 1000);
    requestData.finalizationTime = requestData.resolvedAt + 300; // 5 minutes
    saveStorage(storage);

    console.log(`✅ Resolution submitted! Answer ID: ${myAnswerId}`);
  } catch (error) {
    console.error('Error resolving query:', error.message);
  } finally {
    processingLocks.delete(requestIdStr);
  }
}

// Reactivity subscription handlers
async function handleRequestSubmitted(log) {
  let decoded;
  try {
    decoded = registryIface.parseLog({ topics: log.topics, data: log.data });
  } catch (err) {
    console.error('Failed to decode RequestSubmitted log:', err.message);
    console.error('Log payload:', { topics: log.topics, data: log.data });
    return;
  }

  const { requestId, requester, request, category, validFrom, deadline, reward, bondRequired } = decoded.args;

  console.log(`\n🔔 New Request #${requestId}`);
  console.log(`Category: ${category}`);
  console.log(`Reward: ${ethers.formatEther(reward)} PYRO`);
  console.log(`Valid From: ${new Date(Number(validFrom) * 1000).toLocaleString()}`);
  console.log(`Deadline: ${new Date(Number(deadline) * 1000).toLocaleString()}`);

  const apiConfig = loadAPIConfig();
  const api = apiConfig.apis.find(a => a.category.toLowerCase() === category.toLowerCase());
  
  if (api) {
    console.log(`✅ I can answer this! (${api.name} API configured)`);
    console.log('   Storing for processing...');
    storage.trackedRequests[requestId.toString()] = {
      requestId: Number(requestId),
      category: category,
      validFrom: Number(validFrom),
      deadline: Number(deadline),
      reward: reward.toString(),
      bondRequired: bondRequired.toString(),
      request: request,
      status: 'PENDING',
        fetchAttempts: 0,
      myAnswerId: null,
      resolvedAt: null,
      finalizationTime: null,
      isDisputed: false
    };
    saveStorage(storage);
  } else {
    console.log(`❌ Cannot answer - no API configured for category "${category}"`);
  }
}

async function handleAnswerProposed(log) {
  let decoded;
  try {
    decoded = registryIface.parseLog({ topics: log.topics, data: log.data });
  } catch (err) {
    console.error('Failed to decode AnswerProposed log:', err.message);
    console.error('Log payload:', { topics: log.topics, data: log.data });
    return;
  }

  const { requestId, answerId, agent } = decoded.args;
  const requestData = storage.trackedRequests[requestId.toString()];
  if (!requestData) return;

  if (agent.toLowerCase() === wallet.address.toLowerCase()) {
    requestData.myAnswerId = Number(answerId);
    requestData.status = 'PROPOSED';
    requestData.resolvedAt = Math.floor(Date.now() / 1000);
    requestData.finalizationTime = requestData.resolvedAt + 300;
    saveStorage(storage);
    console.log(`✅ My answer #${answerId} proposed`);
  }
}

async function handleAnswerDisputed(log) {
  let decoded;
  try {
    decoded = registryIface.parseLog({ topics: log.topics, data: log.data });
  } catch (err) {
    console.error('Failed to decode AnswerDisputed log:', err.message);
    console.error('Log payload:', { topics: log.topics, data: log.data });
    return;
  }

  const { requestId, disputer } = decoded.args;
  const requestData = storage.trackedRequests[requestId.toString()];
  if (!requestData) return;

  requestData.status = 'DISPUTED';
  requestData.isDisputed = true;
  if (requestData.resolvedAt) {
    requestData.finalizationTime = requestData.resolvedAt + 300 + 300;
  }
  saveStorage(storage);
  console.log(`⚠️  Request #${requestId} disputed by ${disputer}`);
}

async function handleRequestFinalized(log) {
  let decoded;
  try {
    decoded = registryIface.parseLog({ topics: log.topics, data: log.data });
  } catch (err) {
    console.error('Failed to decode RequestFinalized log:', err.message);
    console.error('Log payload:', { topics: log.topics, data: log.data });
    return;
  }

  const { requestId, winner, reward } = decoded.args;

  if (winner.toLowerCase() === wallet.address.toLowerCase()) {
    console.log(`\n🎉 YOU WON Request #${requestId}!`);
    console.log(`💰 Reward: ${ethers.formatEther(reward)} PYRO`);
  }
  delete storage.trackedRequests[requestId.toString()];
  saveStorage(storage);
}

// Backfill recent RequestSubmitted events from the last N blocks
async function backfillRecentRequests(lookbackBlocks = 100) {
  try {
    const latestBlock = await httpProvider.getBlockNumber();
    const fromBlock = latestBlock > lookbackBlocks ? latestBlock - lookbackBlocks : 0;

    console.log(`\n📦 Backfilling RequestSubmitted events from blocks ${fromBlock} to ${latestBlock}...`);

    const filter = registryWithWallet.filters.RequestSubmitted();
    const events = await registryWithWallet.queryFilter(filter, fromBlock, latestBlock);

    if (events.length === 0) {
      console.log('   No recent RequestSubmitted events found in lookback window.');
      return;
    }

    let added = 0;
    for (const ev of events) {
      const { requestId } = ev.args;
      const idStr = requestId.toString();

      // Skip if we already track this request
      if (storage.trackedRequests[idStr]) continue;

      // Read full query from chain to check status
      const query = await registryWithWallet.getQuery(requestId);
      const status = Number(query.status); // 0=Pending,1=Proposed,2=Disputed,3=Finalized

      // Only track requests that are still active (Pending/Proposed/Disputed)
      if (status === 3) continue;

      storage.trackedRequests[idStr] = {
        requestId: Number(query.requestId),
        category: query.category,
        validFrom: Number(query.validFrom),
        deadline: Number(query.deadline),
        reward: query.reward.toString(),
        bondRequired: query.bondRequired.toString(),
        request: query.request,
        status: status === 0 ? 'PENDING' : status === 1 ? 'PROPOSED' : 'DISPUTED',
        fetchAttempts: 0,
        myAnswerId: null,
        resolvedAt: query.resolvedAt ? Number(query.resolvedAt) : null,
        finalizationTime: null,
        isDisputed: status === 2,
      };
      added++;
    }

    if (added > 0) {
      saveStorage(storage);
      console.log(`   ✅ Backfilled ${added} active request(s) from recent blocks.`);
    } else {
      console.log('   No new active requests to backfill.');
    }
  } catch (err) {
    console.error('Error during backfill of recent requests:', err.message);
  }
}

// Periodic check for pending requests and finalization
setInterval(async () => {
  try {
    const now = Math.floor(Date.now() / 1000);
    for (const requestId in storage.trackedRequests) {
      const requestData = storage.trackedRequests[requestId];
      
      // Check if request needs finalization
      if (requestData.status === 'PROPOSED' || requestData.status === 'DISPUTED') {
        if (requestData.resolvedAt && requestData.finalizationTime) {
          const DISPUTE_PERIOD = 300; // 5 minutes
          const VALIDATION_PERIOD = 300; // 5 minutes
          
          // Calculate when finalization is allowed
          let finalizationAllowedAt = requestData.resolvedAt + DISPUTE_PERIOD + 1; // strict `>`
          if (requestData.status === 'DISPUTED') {
            finalizationAllowedAt += VALIDATION_PERIOD; // Add validation period for disputed requests
          }
          
          if (now >= finalizationAllowedAt && !processingLocks.has(requestId + '_finalize') && !walletTxInFlight) {
            console.log(`\n🔔 Attempting finalization for Request #${requestId}...`);
            // Check on-chain status first before attempting to finalize
            processingLocks.add(requestId + '_finalize');
            walletTxInFlight = true;
            try {
              console.log(`   Checking on-chain status...`);
              const query = await registryWithWallet.getQuery(Number(requestId));
              const onChainStatus = Number(query.status); // Convert BigInt to Number: 0=Pending, 1=Proposed, 2=Disputed, 3=Finalized
              console.log(`   On-chain status: ${onChainStatus} (0=Pending, 1=Proposed, 2=Disputed, 3=Finalized)`);
              
              if (onChainStatus === 3) {
                // Already finalized on-chain
                console.log(`✅ Request #${requestId} already finalized on-chain`);
                requestData.status = 'FINALIZED';
                saveStorage(storage);
                processingLocks.delete(requestId + '_finalize');
                continue;
              }
              
              // The contract uses strict `>` comparisons, so we must wait for
              // `block.timestamp > resolvedAt + DISPUTE_PERIOD (+ VALIDATION_PERIOD)`
              // not just `>=`.
              const resolvedAtOnChain = Number(query.resolvedAt);
              const latestBlock = await httpProvider.getBlock('latest');
              const latestTimestamp = Number(latestBlock?.timestamp);
              const requiredTimestamp =
                resolvedAtOnChain +
                DISPUTE_PERIOD +
                (onChainStatus === 2 ? VALIDATION_PERIOD : 0) +
                1; // +1s buffer to satisfy strict `>`

              if (latestTimestamp < requiredTimestamp) {
                console.log(
                  `   ⏳ Not ready yet: block.timestamp=${latestTimestamp}, required >= ${requiredTimestamp}`
                );
                processingLocks.delete(requestId + '_finalize');
                continue;
              }

              if (onChainStatus !== 1 && onChainStatus !== 2) {
                // Not in Proposed or Disputed state, skip
                console.log(`   ⏭️  Skipping - status is ${onChainStatus}, not Proposed (1) or Disputed (2)`);
                processingLocks.delete(requestId + '_finalize');
                continue;
              }
              
              console.log(`\n⏰ Finalization time reached for Request #${requestId}`);
              console.log(`   Attempting to finalize...`);
              
              const finalizeTx = await registryWithWallet.finalizeRequest(Number(requestId));
              console.log(`   Transaction hash: ${finalizeTx.hash}`);
              await finalizeTx.wait();
              
              console.log(`✅ Request #${requestId} finalized`);
              requestData.status = 'FINALIZED';
              saveStorage(storage);
            } catch (error) {
              if (error.message.includes('Already finalized') || 
                  error.message.includes('already finalized')) {
                // Already finalized, update local status
                console.log(`✅ Request #${requestId} already finalized`);
                requestData.status = 'FINALIZED';
                saveStorage(storage);
              } else if (error.message.includes('Dispute period not ended') || 
                  error.message.includes('Validation period not ended')) {
                // Not ready yet, will retry
                console.log(`   ⏳ Not ready yet: ${error.message}`);
              } else {
                console.error(`   ❌ Error finalizing: ${error.message}`);
              }
            } finally {
              processingLocks.delete(requestId + '_finalize');
              walletTxInFlight = false;
            }
            await new Promise(resolve => setTimeout(resolve, 1000));
          }
        }
      }
      
      // Only process PENDING requests that haven't been submitted yet
      if (requestData.status === 'PENDING' &&
          now >= requestData.validFrom &&
          now <= requestData.deadline &&
          (requestData.myAnswerId === null || requestData.myAnswerId === undefined) &&
          !processingLocks.has(requestId) && !walletTxInFlight) {
        // Don't await - let it run in background, lock prevents duplicates
        walletTxInFlight = true;
        resolveQuery(Number(requestId)).catch(err => {
          console.error(`Error in resolveQuery for ${requestId}:`, err.message);
          // Release lock on error
          processingLocks.delete(requestId.toString());
        }).finally(() => {
          walletTxInFlight = false;
        });
        await new Promise(resolve => setTimeout(resolve, 1000)); // Small delay between checks
      }

    }
  } catch (error) {
    console.error('Error in periodic check:', error.message);
    // Don't crash - continue checking
  }
}, 2000); // Check every 2 seconds

// Start Somnia Reactivity subscription
(async () => {
  try {
    // First, backfill any recent RequestSubmitted events we might have missed
    await backfillRecentRequests(100);

    console.log('\n👂 Subscribing to Pyrosome registry via Somnia Reactivity...');
    await reactivitySdk.subscribe({
      eventContractSources: [registryAddress],
      ethCalls: [],
      onData: async (payload) => {
        try {
          const log = payload.result;
          const topic0 = log.topics[0];
          // Match against known event signatures
          const requestSubmittedSig = registryIface.getEvent('RequestSubmitted').topicHash;
          const answerProposedSig = registryIface.getEvent('AnswerProposed').topicHash;
          const answerDisputedSig = registryIface.getEvent('AnswerDisputed').topicHash;
          const requestFinalizedSig = registryIface.getEvent('RequestFinalized').topicHash;

          if (topic0 === requestSubmittedSig) {
            await handleRequestSubmitted(log);
          } else if (topic0 === answerProposedSig) {
            await handleAnswerProposed(log);
          } else if (topic0 === answerDisputedSig) {
            await handleAnswerDisputed(log);
          } else if (topic0 === requestFinalizedSig) {
            await handleRequestFinalized(log);
          }
        } catch (err) {
          console.error('Error handling reactivity payload:', err.message);
        }
      },
      onError: (err) => {
        console.error('Reactivity subscription error:', err.message);
      }
    });
    console.log('✅ Reactivity subscription established. Listening for Pyrosome registry events...\n');
  } catch (err) {
    console.error('Failed to start Reactivity subscription:', err.message);
  }
})();

// Graceful shutdown
process.on('SIGINT', () => {
  console.log('\n👋 Shutting down Pyrosome agent...');
  process.exit(0);
});

process.on('uncaughtException', (error) => {
  console.error('Uncaught error:', error.message);
  // Don't exit - continue running
});

