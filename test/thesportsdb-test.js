// Test script for TheSportsDB API
const axios = require('axios');

// Free API key
const API_KEY = '123';
const BASE_URL_V1 = 'https://www.thesportsdb.com/api/v1/json';
const TEAMS_TO_TEST = ['Arsenal', 'Barcelona', 'Newcastle'];
const PREMIER_LEAGUE_ID = 4328; // Premier League (from TheSportsDB docs)
const PREMIER_LEAGUE_NAME = 'English Premier League';
const CHAMPIONS_LEAGUE_ID = 4480; // UEFA Champions League (commonly used in TheSportsDB)
const CHAMPIONS_LEAGUE_NAME = 'UEFA Champions League';

async function testSportsDB() {
  console.log('🧪 Testing TheSportsDB API...\n');

  try {
    // Test 1: Search for multiple teams
    console.log('1️⃣ Testing: Search Teams (multiple)');
    const teamIds = {};
    for (const teamName of TEAMS_TO_TEST) {
      console.log(`   - Search: ${teamName}`);
      const teamResponse = await axios.get(`${BASE_URL_V1}/${API_KEY}/searchteams.php?t=${encodeURIComponent(teamName)}`);
      const first = teamResponse.data.teams?.[0];
      console.log(`     Found ${teamResponse.data.teams?.length || 0} teams`);
      if (first) {
        console.log(`     First team: ${first.strTeam}`);
        console.log(`     Team ID: ${first.idTeam}`);
        teamIds[teamName] = first.idTeam;
      } else {
        console.log('     ❌ No teams found');
      }
    }
    console.log('');

    // Test 2: Lookup League for each team via idLeague from lookupteam.php
    console.log('2️⃣ Testing: Lookup League (per team)');
    for (const teamName of TEAMS_TO_TEST) {
      const idTeam = teamIds[teamName];
      if (!idTeam) continue;

      const teamLookupResponse = await axios.get(`${BASE_URL_V1}/${API_KEY}/lookupteam.php?id=${encodeURIComponent(idTeam)}`);
      const team = teamLookupResponse.data.teams?.[0];
      const idLeague = team?.idLeague;

      console.log(`   - ${teamName}:`);
      if (!team) {
        console.log('     ❌ lookupteam returned no team data');
        continue;
      }
      if (!idLeague) {
        console.log(`     League (name): ${team.strLeague || 'N/A'} (idLeague missing, skipping lookupleague)`);
        continue;
      }

      const leagueResponse = await axios.get(`${BASE_URL_V1}/${API_KEY}/lookupleague.php?id=${encodeURIComponent(idLeague)}`);
      const league = leagueResponse.data.leagues?.[0];
      if (league) {
        console.log(`     League: ${league.strLeague}`);
        console.log(`     Sport: ${league.strSport}`);
        console.log(`     Country: ${league.strCountry}`);
      } else {
        console.log('     ❌ lookupleague returned no league data');
      }
    }
    console.log('');

    // Test 3: Search Events (Arsenal vs Chelsea)
    console.log('3️⃣ Testing: Search Events (Arsenal vs Chelsea)');
    const eventResponse = await axios.get(`${BASE_URL_V1}/${API_KEY}/searchevents.php?e=Arsenal_vs_Chelsea`);
    console.log('✅ Success!');
    console.log(`   Found ${eventResponse.data.event?.length || 0} events`);
    if (eventResponse.data.event && eventResponse.data.event.length > 0) {
      const event = eventResponse.data.event[0];
      console.log(`   Event: ${event.strEvent}`);
      console.log(`   Date: ${event.dateEvent}`);
      console.log(`   Result: ${event.strResult || 'N/A'}`);
    }
    console.log('');

    // Test 3d: Premier League fixtures/results for a few known dates (avoid rate limiting)
    console.log('3️⃣d Testing: Premier League matches (eventsday with l=4328)');
    const dateCandidates = ['2026-03-17', '2026-03-16', '2026-03-18'];

    let foundEpl = false;
    for (const date of dateCandidates) {
      try {
        // TheSportsDB docs are inconsistent: `l` may be league name or id depending on endpoint implementation.
        // Try league id first, then league name if no events come back.
        const dayUrlById = `${BASE_URL_V1}/${API_KEY}/eventsday.php?d=${encodeURIComponent(date)}&l=${encodeURIComponent(PREMIER_LEAGUE_ID)}`;
        let dayResp = await axios.get(dayUrlById);
        let events = (dayResp.data?.events || dayResp.data?.event || []).filter(Boolean);

        if (!events.length) {
          const dayUrlByName = `${BASE_URL_V1}/${API_KEY}/eventsday.php?d=${encodeURIComponent(date)}&l=${encodeURIComponent(PREMIER_LEAGUE_NAME)}`;
          dayResp = await axios.get(dayUrlByName);
          events = (dayResp.data?.events || dayResp.data?.event || []).filter(Boolean);
        }
        if (events.length > 0) {
          foundEpl = true;
          console.log(`   ✅ EPL events on ${date}: ${events.length}`);
          events.slice(0, 5).forEach((ev, idx) => {
            const home = ev.strHomeTeam || 'N/A';
            const away = ev.strAwayTeam || 'N/A';
            const hs = ev.intHomeScore !== null && ev.intHomeScore !== undefined ? ev.intHomeScore : 'N/A';
            const as = ev.intAwayScore !== null && ev.intAwayScore !== undefined ? ev.intAwayScore : 'N/A';
            const res = ev.strResult || 'N/A';
            console.log(`     ${idx + 1}. ${home} vs ${away} | score ${hs}-${as} | result ${res}`);
          });
          break; // stop after first date that returns results
        }
      } catch (e) {
        // ignore and continue
      }
    }

    if (!foundEpl) {
      console.log('   ⚠️ No EPL events found in the candidate dates list.');
    }
    console.log('');

    // Test 3e: UEFA Champions League fixtures/results for a few known dates
    console.log('3️⃣e Testing: UEFA Champions League matches (eventsday with l=4480)');
    const uclDateCandidates = ['2026-03-17', '2026-03-16', '2026-03-18'];

    let foundUcl = false;
    for (const date of uclDateCandidates) {
      try {
        // Try by league id first
        const dayUrlById = `${BASE_URL_V1}/${API_KEY}/eventsday.php?d=${encodeURIComponent(date)}&l=${encodeURIComponent(CHAMPIONS_LEAGUE_ID)}`;
        let dayResp = await axios.get(dayUrlById);
        let events = (dayResp.data?.events || dayResp.data?.event || []).filter(Boolean);

        // Fallback by league name
        if (!events.length) {
          const dayUrlByName = `${BASE_URL_V1}/${API_KEY}/eventsday.php?d=${encodeURIComponent(date)}&l=${encodeURIComponent(CHAMPIONS_LEAGUE_NAME)}`;
          dayResp = await axios.get(dayUrlByName);
          events = (dayResp.data?.events || dayResp.data?.event || []).filter(Boolean);
        }

        if (events.length > 0) {
          foundUcl = true;
          console.log(`   ✅ UCL events on ${date}: ${events.length}`);
          events.slice(0, 5).forEach((ev, idx) => {
            const home = ev.strHomeTeam || 'N/A';
            const away = ev.strAwayTeam || 'N/A';
            const hs = ev.intHomeScore !== null && ev.intHomeScore !== undefined ? ev.intHomeScore : 'N/A';
            const as = ev.intAwayScore !== null && ev.intAwayScore !== undefined ? ev.intAwayScore : 'N/A';
            const res = ev.strResult || 'N/A';
            console.log(`     ${idx + 1}. ${home} vs ${away} | score ${hs}-${as} | result ${res}`);
          });
          break;
        }
      } catch (e) {
        // ignore and continue
      }
    }

    if (!foundUcl) {
      console.log('   ⚠️ No UCL events found in the candidate dates list.');
    }
    console.log('');

    // Test 3c: Same question as the oracle request
    const queryTeamA = 'Barcelona';
    const queryTeamB = 'Newcastle';
    const queryDate = '2026-03-18';
    const queryEventName = `${queryTeamA}_vs_${queryTeamB}`;

    console.log('3️⃣c Testing: Winner (Barcelona vs Newcastle on 2026-03-18)');

    const searchUrl = `${BASE_URL_V1}/${API_KEY}/searchevents.php?e=${encodeURIComponent(queryEventName)}&d=${encodeURIComponent(queryDate)}`;
    const searchResponse = await axios.get(searchUrl);
    const eventsFromSearch = (searchResponse.data.event || searchResponse.data.events || []).filter(Boolean);
    console.log(`   searchevents: ${eventsFromSearch.length} event(s) (totalResults=${searchResponse.data.totalResults})`);
    if (eventsFromSearch.length > 0) {
      const first = eventsFromSearch[0];
      console.log(`   First event: ${first.idEvent} - ${first.strEvent} @ ${first.dateEvent}`);
    }

    console.log('   Fallback: eventsday for date (Soccer)');
    const dayUrl = `${BASE_URL_V1}/${API_KEY}/eventsday.php?d=${encodeURIComponent(queryDate)}&s=Soccer`;
    const dayResponse = await axios.get(dayUrl);
    const eventsFromDay = (dayResponse.data.events || dayResponse.data.event || []).filter(Boolean);
    console.log(`   eventsday: ${eventsFromDay.length} event(s)`);
    if (eventsFromDay.length > 0) {
      console.log('   eventsday matches:');
      eventsFromDay.slice(0, 5).forEach((ev, idx) => {
        const date = ev.dateEvent || ev.date || queryDate;
        const home = ev.strHomeTeam || 'N/A';
        const away = ev.strAwayTeam || 'N/A';
        const hs = ev.intHomeScore !== undefined && ev.intHomeScore !== null ? ev.intHomeScore : 'N/A';
        const as = ev.intAwayScore !== undefined && ev.intAwayScore !== null ? ev.intAwayScore : 'N/A';
        const res = ev.strResult || 'N/A';
        console.log(`   ${idx + 1}. ${date} - ${home} vs ${away} | score ${hs}-${as} | result ${res}`);
      });
    }

    const normalizeTeam = (s) =>
      (s || '')
        .toLowerCase()
        .replace(/[_\s\.,'"\\-]+/g, '')
        .trim();

    const normA = normalizeTeam(queryTeamA);
    const normB = normalizeTeam(queryTeamB);
    const namesMatch = (x, y) => x === y || x.includes(y) || y.includes(x);
    const fuzzyMatchTeams = (ev) => {
      const home = normalizeTeam(ev.strHomeTeam);
      const away = normalizeTeam(ev.strAwayTeam);
      return (namesMatch(home, normA) && namesMatch(away, normB)) || (namesMatch(home, normB) && namesMatch(away, normA));
    };

    const allCandidateEvents = [...eventsFromSearch, ...eventsFromDay];
    const matched = allCandidateEvents.filter(fuzzyMatchTeams);
    console.log(`   Matched by fuzzy teams: ${matched.length} event(s)`);

    const chosen = (matched.find((m) => m.idEvent) || matched[0] || eventsFromSearch.find((m) => m.idEvent) || eventsFromSearch[0]);

    if (!chosen) {
      console.log('   ❌ No matching event found for that teams/date combo.');
      console.log('   (This likely explains the agent failing to extract an answer.)');
    } else {
      console.log(`   Chosen event: ${chosen.idEvent} - ${chosen.strEvent || 'N/A'}`);

      const lookupUrl = `${BASE_URL_V1}/${API_KEY}/lookupevent.php?id=${encodeURIComponent(chosen.idEvent)}`;
      const lookupResp = await axios.get(lookupUrl);
      const eventObj = Array.isArray(lookupResp.data.event) ? lookupResp.data.event[0] : lookupResp.data.event;

      const resultsUrl = `${BASE_URL_V1}/${API_KEY}/eventresults.php?id=${encodeURIComponent(chosen.idEvent)}`;
      const resultsResp = await axios.get(resultsUrl);
      const resultObj =
        (Array.isArray(resultsResp.data.event) ? resultsResp.data.event[0] : resultsResp.data.event) ||
        resultsResp.data.results?.[0] ||
        null;

      const homeTeam = resultObj?.strHomeTeam || eventObj?.strHomeTeam || 'N/A';
      const awayTeam = resultObj?.strAwayTeam || eventObj?.strAwayTeam || 'N/A';
      const homeScore = resultObj?.intHomeScore ?? eventObj?.intHomeScore ?? null;
      const awayScore = resultObj?.intAwayScore ?? eventObj?.intAwayScore ?? null;
      const strResult = resultObj?.strResult || eventObj?.strResult;

      console.log('   ✅ Winner/score extraction:');
      if (typeof homeScore === 'number' && typeof awayScore === 'number') {
        if (homeScore === awayScore) {
          console.log(`   Draw: ${homeTeam} ${homeScore}-${awayScore} ${awayTeam}`);
        } else if (homeScore > awayScore) {
          console.log(`   ${homeTeam} won: ${homeScore}-${awayScore} vs ${awayTeam}`);
        } else {
          console.log(`   ${awayTeam} won: ${awayScore}-${homeScore} vs ${homeTeam}`);
        }
      } else {
        console.log(`   Could not extract numeric scores. strResult=${strResult || 'N/A'}`);
      }
    }

    // Test 3b: Get Recent Arsenal Events (Last 30 days)
    console.log('3️⃣b Testing: Recent Arsenal Events (Last 30 days)');
    const today = new Date();
    const thirtyDaysAgo = new Date(today);
    thirtyDaysAgo.setDate(today.getDate() - 30);
    
    // Try to get events from recent dates
    const recentDates = [];
    for (let i = 0; i < 30; i++) {
      const date = new Date(today);
      date.setDate(today.getDate() - i);
      recentDates.push(date.toISOString().split('T')[0]); // YYYY-MM-DD
    }
    
    let foundRecentMatch = false;
    for (const date of recentDates.slice(0, 3)) { // Check only a few days (avoid rate limit)
      try {
        const dayEventsResponse = await axios.get(`${BASE_URL_V1}/${API_KEY}/eventsday.php?d=${date}`);
        if (dayEventsResponse.data.events && dayEventsResponse.data.events.length > 0) {
          // Find Arsenal events
          const arsenalEvents = dayEventsResponse.data.events.filter(e => 
            e.strEvent && (
              e.strEvent.toLowerCase().includes('arsenal') ||
              e.strHomeTeam?.toLowerCase().includes('arsenal') ||
              e.strAwayTeam?.toLowerCase().includes('arsenal')
            )
          );
          
          if (arsenalEvents.length > 0) {
            const match = arsenalEvents[0];
            console.log(`   ✅ Found recent Arsenal match on ${date}:`);
            console.log(`   Event: ${match.strEvent || match.strHomeTeam + ' vs ' + match.strAwayTeam}`);
            console.log(`   Date: ${match.dateEvent || date}`);
            console.log(`   Home: ${match.strHomeTeam || 'N/A'}`);
            console.log(`   Away: ${match.strAwayTeam || 'N/A'}`);
            console.log(`   Score: ${match.intHomeScore || 'N/A'} - ${match.intAwayScore || 'N/A'}`);
            console.log(`   Result: ${match.strResult || match.strThumb || 'N/A'}`);
            
            // If we have an event ID, get detailed results
            if (match.idEvent) {
              try {
                const detailedResponse = await axios.get(`${BASE_URL_V1}/${API_KEY}/eventresults.php?id=${match.idEvent}`);
                if (detailedResponse.data.results) {
                  console.log(`   📊 Detailed Results Available`);
                }
              } catch (e) {
                // Ignore if detailed results not available
              }
            }
            
            foundRecentMatch = true;
            break;
          }
        }
      } catch (e) {
        // Continue to next date
      }
    }
    
    if (!foundRecentMatch) {
      console.log('   ⚠️  No recent Arsenal matches found in last 10 days');
      console.log('   💡 Trying alternative: Search all Arsenal events...');
      
      // Alternative: Search for Arsenal team events
      try {
        const arsenalTeamId = 133604; // Arsenal team ID from test 1
        const teamEventsResponse = await axios.get(`${BASE_URL_V1}/${API_KEY}/eventslast.php?id=${arsenalTeamId}`);
        if (teamEventsResponse.data.results && teamEventsResponse.data.results.length > 0) {
          const recentEvent = teamEventsResponse.data.results[0];
          console.log(`   ✅ Found recent Arsenal event:`);
          console.log(`   Event: ${recentEvent.strEvent || recentEvent.strHomeTeam + ' vs ' + recentEvent.strAwayTeam}`);
          console.log(`   Date: ${recentEvent.dateEvent || 'N/A'}`);
          console.log(`   Score: ${recentEvent.intHomeScore || 'N/A'} - ${recentEvent.intAwayScore || 'N/A'}`);
        }
      } catch (e) {
        console.log('   ⚠️  Could not fetch team events');
      }
    }
    console.log('');

    // Test 4: List All Sports
    console.log('4️⃣ Testing: List All Sports');
    const sportsResponse = await axios.get(`${BASE_URL_V1}/${API_KEY}/all_sports.php`);
    console.log('✅ Success!');
    console.log(`   Total sports: ${sportsResponse.data.sports?.length || 0}`);
    if (sportsResponse.data.sports && sportsResponse.data.sports.length > 0) {
      console.log(`   First 5 sports:`);
      sportsResponse.data.sports.slice(0, 5).forEach(sport => {
        console.log(`     - ${sport.strSport}`);
      });
    }
    console.log('');

    // Test 5: Lookup Team for multiple teams
    console.log('5️⃣ Testing: Lookup Team (multiple)');
    for (const teamName of TEAMS_TO_TEST) {
      const idTeam = teamIds[teamName];
      if (!idTeam) continue;
      console.log(`   - Lookup: ${teamName} (id=${idTeam})`);
      const teamLookupResponse = await axios.get(`${BASE_URL_V1}/${API_KEY}/lookupteam.php?id=${encodeURIComponent(idTeam)}`);
      const team = teamLookupResponse.data.teams?.[0];
      if (team) {
        console.log(`     Team: ${team.strTeam}`);
        console.log(`     League: ${team.strLeague}`);
        console.log(`     Stadium: ${team.strStadium}`);
      } else {
        console.log('     ❌ No team returned');
      }
    }
    console.log('');

    // Test 6: Get Arsenal's Last Events (Recent Matches)
    console.log('6️⃣ Testing: Arsenal Last Events (Recent Matches)');
    const arsenalTeamId = 133604; // Arsenal team ID from test 1
    try {
      const lastEventsResponse = await axios.get(`${BASE_URL_V1}/${API_KEY}/eventslast.php?id=${arsenalTeamId}`);
      console.log('✅ Success!');
      if (lastEventsResponse.data.results && lastEventsResponse.data.results.length > 0) {
        console.log(`   Found ${lastEventsResponse.data.results.length} recent events`);
        const recentMatch = lastEventsResponse.data.results[0];
        console.log(`   📅 Most Recent Match:`);
        console.log(`   Event: ${recentMatch.strEvent || recentMatch.strHomeTeam + ' vs ' + recentMatch.strAwayTeam}`);
        console.log(`   Date: ${recentMatch.dateEvent || 'N/A'}`);
        console.log(`   Home Team: ${recentMatch.strHomeTeam || 'N/A'}`);
        console.log(`   Away Team: ${recentMatch.strAwayTeam || 'N/A'}`);
        console.log(`   Home Score: ${recentMatch.intHomeScore !== null ? recentMatch.intHomeScore : 'N/A'}`);
        console.log(`   Away Score: ${recentMatch.intAwayScore !== null ? recentMatch.intAwayScore : 'N/A'}`);
        console.log(`   Result: ${recentMatch.strResult || recentMatch.strThumb || 'N/A'}`);
        
        // Try to get detailed results if event ID exists
        if (recentMatch.idEvent) {
          try {
            const detailedResponse = await axios.get(`${BASE_URL_V1}/${API_KEY}/eventresults.php?id=${recentMatch.idEvent}`);
            if (detailedResponse.data && Object.keys(detailedResponse.data).length > 0) {
              console.log(`   📊 Detailed results available for event ID: ${recentMatch.idEvent}`);
            }
          } catch (e) {
            // Detailed results might not be available
          }
        }
      } else {
        console.log('   ⚠️  No recent events found');
      }
    } catch (error) {
      console.log(`   ⚠️  Error fetching last events: ${error.message}`);
      // Try alternative endpoint
      try {
        console.log('   💡 Trying alternative: eventsnext.php...');
        const nextEventsResponse = await axios.get(`${BASE_URL_V1}/${API_KEY}/eventsnext.php?id=${arsenalTeamId}`);
        if (nextEventsResponse.data.results && nextEventsResponse.data.results.length > 0) {
          console.log(`   Found ${nextEventsResponse.data.results.length} upcoming events`);
        }
      } catch (e) {
        console.log('   ⚠️  Alternative also failed');
      }
    }
    console.log('');

    console.log('✅ All tests completed successfully!');

  } catch (error) {
    console.error('❌ Error:', error.message);
    if (error.response) {
      console.error('   Status:', error.response.status);
      console.error('   Data:', error.response.data);
    }
  }
}

// Run tests
testSportsDB();
