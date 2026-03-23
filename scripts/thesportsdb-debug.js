const axios = require('axios')

const API_KEY = '123'
const BASE = 'https://www.thesportsdb.com/api/v1/json'

const pairs = [
  ['Chelsea', 'Barcelona'],
  ['Bayer Leverkusen', 'Arsenal'],
]

const d = '2026-03-17'

const norm = (s) => s.replace(/\s+/g, '_')
const firstWord = (s) => (s.split(/\s+/)[0] || '').toLowerCase()

const getEventsArr = (data) => data?.events || data?.event || data?.results || []

async function main() {
  for (const [a, b] of pairs) {
    const e = `${norm(a)}_vs_${norm(b)}`
    console.log(`\n=== ${a} vs ${b} (event param: ${e}) on ${d} ===`)

    const urlWithDate = `${BASE}/${API_KEY}/searchevents.php?e=${encodeURIComponent(e)}&d=${d}`
    const urlNoDate = `${BASE}/${API_KEY}/searchevents.php?e=${encodeURIComponent(e)}`
    const urlDay = `${BASE}/${API_KEY}/eventsday.php?d=${d}&s=Soccer`

    try {
      const r1 = await axios.get(urlWithDate)
      console.log('searchevents WITH date totalResults=', r1.data?.totalResults)
    } catch (err) {
      console.log('searchevents WITH date error=', err.response?.status, err.response?.data || err.message)
    }

    try {
      const r2 = await axios.get(urlNoDate)
      const arr = getEventsArr(r2.data)
      console.log('searchevents NO date count=', arr.length, 'sample dateEvent=', arr[0]?.dateEvent || arr[0]?.date || 'N/A')
      if (arr[0]) {
        console.log('searchevents[0] keys=', Object.keys(arr[0]))
        console.log('searchevents[0] score fields=', {
          intHomeScore: arr[0].intHomeScore,
          intAwayScore: arr[0].intAwayScore,
          strHomeTeam: arr[0].strHomeTeam,
          strAwayTeam: arr[0].strAwayTeam,
          idEvent: arr[0].idEvent,
          dateEvent: arr[0].dateEvent || arr[0].date,
          strResult: arr[0].strResult,
        })
      }
    } catch (err) {
      console.log('searchevents NO date error=', err.response?.status, err.response?.data || err.message)
    }

    try {
      const r3 = await axios.get(urlDay)
      const evs = getEventsArr(r3.data)
      const ha = firstWord(a)
      const hb = firstWord(b)
      const hits = evs.filter((ev) => {
        const home = (ev.strHomeTeam || '').toLowerCase()
        const away = (ev.strAwayTeam || '').toLowerCase()
        return (
          (home.includes(ha) && away.includes(hb)) ||
          (home.includes(hb) && away.includes(ha))
        )
      })
      console.log('eventsday count=', evs.length, 'hits=', hits.length)
      if (hits[0]) {
        const h0 = hits[0]
        console.log('first hit=', {
          home: h0.strHomeTeam,
          away: h0.strAwayTeam,
          hs: h0.intHomeScore,
          as: h0.intAwayScore,
          idEvent: h0.idEvent,
          date: h0.dateEvent || h0.date,
        })
      }
    } catch (err) {
      console.log('eventsday error=', err.response?.status, err.response?.data || err.message)
    }
  }
}

main().catch((e) => {
  console.error('Fatal:', e?.message || e)
  process.exit(1)
})

