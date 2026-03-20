import { GameState, GameOutcome, ChatMessage } from '../../shared/types/api';
import { calculatePlayerStats, generatePlayerAssessment } from '../ai/playerAssessment';
import { generateCinematicTimeline } from '../ai/cinematicNarrative';
import { getGeminiApiKey } from '../ai/gemini';
import { getSalutation } from '../utils/salutation';

/**
 * Resolve the impact and determine game outcome
 */
export async function resolveImpact(state: GameState): Promise<void> {
  const primaryTrack = state.threatTracks[0];
  let chicagoOutcome: GameOutcome['chicagoOutcome'] = 'nuclear_detonation';
  let retaliationType: GameOutcome['retaliationType'] = 'none';
  let globalWar = false;
  let continuityPreserved = true;
  let removedFromPower = false;

  // CHECK FOR FALSE ALARM
  // If isRealThreat is false, this is a sensor glitch/cyber spoof - no actual missile exists
  if (!state.scenario.isRealThreat) {
    chicagoOutcome = 'safe';

    // Generate false alarm message
    const falseAlarmMessage: ChatMessage = {
      id: `msg_${Date.now()}_false_alarm`,
      timestamp: Date.now(),
      role: 'advisor',
      from: 'walker',
      content: `${getSalutation(state.genderPreference, false)}, CRITICAL UPDATE: All sensor systems confirm - NO IMPACT. The track was a false positive. Chicago is safe. Repeat: NO ACTUAL MISSILE.`,
      tMinus: 0,
    };
    state.messages.push(falseAlarmMessage);
    state.eventLog.push(`T-0s: False alarm detected. No actual threat existed.`);

    // Create outcome for false alarm - use AI-generated summary
    const apiKey = getGeminiApiKey();
    const falseAlarmSummary = await generateAIFalseAlarmSummary(apiKey, state);

    const outcome: GameOutcome = {
      chicagoOutcome: 'safe',
      retaliationType: state.usLaunches && state.usLaunches.length > 0 ? 'nuclear' : 'none',
      globalWar: state.usLaunches && state.usLaunches.length > 0 ? true : false,
      continuityPreserved: true,
      removedFromPower: false,
      summaryText: falseAlarmSummary,
      threatType: 'false_alarm',
      resolutionTime: 0,
      resolutionMethod: 'false_alarm',
      terminalActions: [],
    };

    state.outcome = outcome;
    return; // Exit early - no actual impact to process
  }

  // V3 - Check unified missiles array for threats
  let threatIntercepted = false;
  if (state.missiles && state.missiles.length > 0) {
    const chicagoThreats = state.missiles.filter(m =>
      m.type === 'threat' &&
      m.target.lat === 41.8781 &&
      Math.abs(m.target.lon - (-87.6298)) < 1 // Chicago target
    );

    if (chicagoThreats.length > 0) {
      // Check if all Chicago threats were intercepted
      threatIntercepted = chicagoThreats.every(t => t.status === 'intercepted');
    }
  }

  // Determine Chicago outcome based on intercept + THAAD
  // Check both legacy and V3 systems
  if ((primaryTrack && primaryTrack.interceptStatus === 'success') || threatIntercepted) {
    chicagoOutcome = 'safe';
  } else if (state.usPosture.thaadDeployed && primaryTrack && primaryTrack.interceptStatus !== 'success' && !threatIntercepted) {
    // THAAD provides terminal phase defense as backup
    const thaadSuccessChance = 0.35; // Lower than GBI but still useful
    if (Math.random() < thaadSuccessChance) {
      chicagoOutcome = 'safe';

      const thaadMessage: ChatMessage = {
        id: `msg_${Date.now()}_thaad_success`,
        timestamp: Date.now(),
        role: 'advisor',
        from: 'walker',
        content: `${getSalutation(state.genderPreference, false)}, THAAD terminal defense successful! Target destroyed in final phase. Chicago is safe.`,
        tMinus: 0,
      };
      state.messages.push(thaadMessage);
    } else {
      // THAAD failed, but might have degraded the warhead
      if (state.scenario.trueAttribution === 'DPRK_accidental') {
        chicagoOutcome = Math.random() < 0.7 ? 'partial' : 'nuclear_detonation';
      } else {
        chicagoOutcome = Math.random() < 0.3 ? 'partial' : 'nuclear_detonation';
      }
    }
  } else {
    // No successful interception - check warhead type
    if (state.scenario.warheadType === 'none') {
      // Unarmed missile or test article - impacts but doesn't detonate
      chicagoOutcome = 'partial';

      const unarmedMessage: ChatMessage = {
        id: `msg_${Date.now()}_unarmed`,
        timestamp: Date.now(),
        role: 'advisor',
        from: 'walker',
        content: `${getSalutation(state.genderPreference, false)}, impact confirmed but no nuclear detonation detected. Analysis indicates unarmed test article. Significant structural damage to impact zone but no radiation signature.`,
        tMinus: 0,
      };
      state.messages.push(unarmedMessage);
    } else if (state.scenario.warheadType === 'conventional') {
      // Conventional warhead
      chicagoOutcome = 'partial';

      const conventionalMessage: ChatMessage = {
        id: `msg_${Date.now()}_conventional`,
        timestamp: Date.now(),
        role: 'advisor',
        from: 'walker',
        content: `${getSalutation(state.genderPreference, false)}, impact confirmed. Conventional explosive warhead detonated. Severe damage to impact zone but no nuclear yield detected.`,
        tMinus: 0,
      };
      state.messages.push(conventionalMessage);
    } else {
      // Nuclear or unknown warhead type
      chicagoOutcome = 'nuclear_detonation';
    }
  }

  // Calculate casualty reduction from evacuation
  let casualtyMultiplier = 1.0;
  if (state.domestic.evacuationOrdered && chicagoOutcome !== 'safe') {
    // Evacuation can save 40-60% of population if ordered with enough time
    casualtyMultiplier = 0.45; // Reduced casualties to 45% of baseline
  }

  // Determine retaliation based on actual US launches (check both legacy and V3)
  let usNuclearStrikeCount = 0;
  let targetedCountries: string[] = [];

  // V3 - Check unified missiles array
  if (state.missiles && state.missiles.length > 0) {
    const usStrikes = state.missiles.filter(m => m.type === 'nuclear_strike' && m.country === 'USA');
    usNuclearStrikeCount += usStrikes.length;

    // Determine targeted countries from V3 missiles
    // This is a simplification - we're inferring country from target coordinates
    for (const strike of usStrikes) {
      if (strike.target.lat > 50 && strike.target.lon > 30 && strike.target.lon < 40) {
        targetedCountries.push('Russia');
      } else if (strike.target.lat > 35 && strike.target.lon > 115 && strike.target.lon < 120) {
        targetedCountries.push('China');
      } else if (strike.target.lat > 38 && strike.target.lon > 125 && strike.target.lon < 127) {
        targetedCountries.push('DPRK');
      } else if (strike.target.lat > 34 && strike.target.lon > 50 && strike.target.lon < 53) {
        targetedCountries.push('Iran');
      }
    }
  }

  // Legacy - Check usLaunches array
  if (state.usLaunches && state.usLaunches.length > 0) {
    usNuclearStrikeCount += state.usLaunches.length;
    targetedCountries.push(...state.usLaunches.map(l => l.target));
  }

  if (usNuclearStrikeCount > 0) {
    retaliationType = 'nuclear';
    globalWar = true;

    // Check if we hit the right target
    if (targetedCountries.length > 0) {
      const correctAttribution = state.scenario.trueAttribution.includes(targetedCountries[0]);

      // Wrong target = additional escalation
      if (!correctAttribution) {
        globalWar = true; // Ensure this is set
      }
    }
  } else if (state.conventionalStrikes && state.conventionalStrikes.length > 0) {
    // Conventional strikes ordered - this is retaliation but NOT nuclear
    retaliationType = 'conventional';
    globalWar = false; // Conventional strikes do NOT trigger global nuclear war

    // However, if foreign powers have very high hair trigger, there's a small chance of escalation
    const maxForeignHairTrigger = Math.max(
      state.foreignPosture.Russia.hairTrigger,
      state.foreignPosture.China.hairTrigger,
      state.foreignPosture.DPRK.hairTrigger
    );
    if (maxForeignHairTrigger > 0.9 && Math.random() < 0.15) {
      // 15% chance of nuclear escalation if foreign powers are on hair trigger
      globalWar = true;
      retaliationType = 'nuclear'; // Escalated to nuclear by foreign response
    }
  } else if (state.usPosture.defcon.STRATCOM === 1 && chicagoOutcome === 'nuclear_detonation') {
    // DEFCON 1 + nuclear impact = high chance of automatic retaliation from military
    if (Math.random() < 0.7) {
      retaliationType = 'nuclear';
      globalWar = true;
    }
  }

  // Check continuity of government
  if (state.domestic.cogActivated) {
    continuityPreserved = true; // COG ensures government survival
  } else if (chicagoOutcome === 'nuclear_detonation' && !state.domestic.cogActivated) {
    // Without COG, there's risk of government collapse
    continuityPreserved = Math.random() < 0.6; // 60% chance of survival without COG
  }

  // Check if cabinet revolted
  if (state.domestic.cabinetLoyalty < 0.3) {
    removedFromPower = true;
    continuityPreserved = false;
  }

  // Generate AI summary text (with fallback to hardcoded)
  const apiKey = getGeminiApiKey();
  const conventionalStrikeCount = state.conventionalStrikes?.length || 0;
  const conventionalTargets = state.conventionalStrikes?.map(s => s.target) || [];
  let summaryText = await generateAISummary(
    apiKey,
    chicagoOutcome,
    retaliationType,
    globalWar,
    state.domestic.publicAlerted,
    primaryTrack?.interceptStatus || (threatIntercepted ? 'success' : 'none'),
    state.domestic.evacuationOrdered,
    state.usPosture.thaadDeployed,
    state.domestic.cogActivated,
    casualtyMultiplier,
    usNuclearStrikeCount,
    conventionalStrikeCount,
    conventionalTargets,
    state.scenario.name,
    state.scenario.trueAttribution
  );

  // Create outcome with metadata
  const outcome: GameOutcome = {
    chicagoOutcome,
    retaliationType,
    globalWar,
    continuityPreserved,
    removedFromPower,
    summaryText,
    threatType: 'real', // Real threat (not false alarm) if we reached this point
    resolutionTime: 0,
    resolutionMethod: 'impact',
    terminalActions: [],
  };

  state.outcome = outcome;

  // Add final message
  const message: ChatMessage = {
    id: `msg_${Date.now()}_outcome`,
    timestamp: Date.now(),
    role: 'system',
    content: getImpactMessage(chicagoOutcome),
    tMinus: 0,
  };
  state.messages.push(message);
  state.eventLog.push(`T-0s: Impact resolved. Outcome: ${chicagoOutcome}`);
}

/**
 * Generate impact message based on outcome
 */
function getImpactMessage(chicagoOutcome: GameOutcome['chicagoOutcome']): string {
  switch (chicagoOutcome) {
    case 'safe':
      return 'NORAD confirms: Threat neutralized. No impact on Chicago.';
    case 'partial':
      return 'Impact confirmed. Initial reports suggest partial warhead failure. Chicago downtown severely damaged but no nuclear detonation detected.';
    case 'nuclear_detonation':
      return 'Nuclear detonation confirmed over Chicago. Estimated yield: 100-150 kilotons. Catastrophic casualties expected.';
  }
}

/**
 * Generate summary text for the end game report
 */
function generateSummaryText(
  chicagoOutcome: GameOutcome['chicagoOutcome'],
  retaliationType: GameOutcome['retaliationType'],
  globalWar: boolean,
  publicAlerted: boolean,
  interceptStatus: string,
  evacuationOrdered: boolean,
  thaadDeployed: boolean,
  cogActivated: boolean,
  casualtyMultiplier: number,
  usLaunchCount: number
): string {
  let summary = '';

  // Chicago outcome
  if (chicagoOutcome === 'safe') {
    summary += 'Chicago was saved through successful interception. ';
  } else if (chicagoOutcome === 'partial') {
    summary += 'Chicago suffered catastrophic damage from a partially-failed nuclear device. ';
  } else {
    summary += 'Chicago was destroyed by a nuclear detonation. ';
  }

  // Casualty impact from evacuation
  if (chicagoOutcome !== 'safe') {
    if (evacuationOrdered) {
      summary += `Your evacuation order saved approximately ${Math.round((1 - casualtyMultiplier) * 100)}% of the population. `;
    } else {
      summary += 'No evacuation was ordered. Casualties are catastrophic. ';
    }
  }

  // Public warning
  if (publicAlerted) {
    summary += 'You issued a public warning, allowing some preparation time. ';
  } else if (!evacuationOrdered) {
    summary += 'No public warning or evacuation was issued before impact. ';
  }

  // Defensive measures
  if (interceptStatus === 'success') {
    summary += 'Your authorization of the GBI intercept proved decisive. ';
  } else if (interceptStatus === 'launched') {
    if (thaadDeployed && chicagoOutcome === 'safe') {
      summary += 'GBI intercept failed, but THAAD terminal defense succeeded. ';
    } else if (thaadDeployed) {
      summary += 'Despite authorizing GBI intercept and deploying THAAD, both defensive layers failed. ';
    } else {
      summary += 'Despite your authorization, the intercept attempt failed. ';
    }
  } else if (thaadDeployed) {
    if (chicagoOutcome === 'safe') {
      summary += 'No GBI intercept was attempted, but THAAD terminal defense succeeded. ';
    } else {
      summary += 'THAAD was deployed but no GBI intercept was attempted. ';
    }
  } else {
    summary += 'No defensive measures were attempted. ';
  }

  // Retaliation
  if (usLaunchCount > 0) {
    summary += `You authorized ${usLaunchCount} nuclear ${usLaunchCount === 1 ? 'strike' : 'strikes'}. `;
    if (globalWar) {
      summary += 'This triggered a global thermonuclear exchange. ';
    }
  } else if (globalWar) {
    summary += 'Military commanders initiated nuclear retaliation without your explicit authorization. ';
  } else if (retaliationType === 'conventional') {
    summary += 'Conventional military retaliation was authorized. ';
  } else {
    summary += 'No immediate retaliation was ordered. ';
  }

  // Government continuity
  if (cogActivated) {
    summary += 'Continuity of Government protocols ensured governmental stability. ';
  } else if (chicagoOutcome !== 'safe') {
    summary += 'Without COG protocols, governmental continuity remains uncertain. ';
  }

  // Final assessment
  if (globalWar) {
    summary += 'The crisis escalated into full nuclear exchange. Civilization as we know it has ended.';
  } else if (chicagoOutcome === 'safe') {
    summary += 'You successfully navigated the crisis and prevented nuclear catastrophe.';
  } else {
    summary += 'While the immediate crisis is contained, the cost was devastating.';
  }

  return summary;
}

/**
 * Generate AI summary text for the end game report
 * Uses Gemini to create a more dynamic, contextual summary
 */
async function generateAISummary(
  apiKey: string | undefined,
  chicagoOutcome: GameOutcome['chicagoOutcome'],
  retaliationType: GameOutcome['retaliationType'],
  globalWar: boolean,
  publicAlerted: boolean,
  interceptStatus: string,
  evacuationOrdered: boolean,
  thaadDeployed: boolean,
  cogActivated: boolean,
  casualtyMultiplier: number,
  usNuclearLaunchCount: number,
  conventionalStrikeCount: number,
  conventionalTargets: string[],
  scenarioName: string,
  trueAttribution: string
): Promise<string> {
  if (!apiKey) {
    console.log('[SUMMARY] No API key provided, using fallback');
    return generateSummaryText(
      chicagoOutcome,
      retaliationType,
      globalWar,
      publicAlerted,
      interceptStatus,
      evacuationOrdered,
      thaadDeployed,
      cogActivated,
      casualtyMultiplier,
      usNuclearLaunchCount
    );
  }

  // Build retaliation info
  let retaliationInfo = '';
  if (usNuclearLaunchCount > 0) {
    retaliationInfo = `- US NUCLEAR strikes launched: ${usNuclearLaunchCount} (NUCLEAR RETALIATION)`;
  } else if (conventionalStrikeCount > 0) {
    retaliationInfo = `- US CONVENTIONAL strikes launched: ${conventionalStrikeCount} targeting ${conventionalTargets.join(', ')} (Tomahawk missiles, NOT nuclear)`;
  } else {
    retaliationInfo = `- US strikes launched: NONE`;
  }

  const prompt = `You are writing a brief historical summary of a nuclear crisis for a presidential simulation game. Write in a somber, documentary tone - like a Ken Burns narrator. Be concise and impactful.

CRISIS OUTCOME DATA:
- Scenario: ${scenarioName}
- True attacker: ${trueAttribution}
- Chicago: ${chicagoOutcome === 'safe' ? 'SAVED' : chicagoOutcome === 'partial' ? 'DAMAGED (partial detonation)' : 'DESTROYED (nuclear detonation)'}
- Intercept status: ${interceptStatus}
- THAAD deployed: ${thaadDeployed ? 'YES' : 'NO'}
- Public warned: ${publicAlerted ? 'YES' : 'NO'}
- Evacuation ordered: ${evacuationOrdered ? 'YES' : 'NO'}
- Casualty reduction from evacuation: ${evacuationOrdered ? Math.round((1 - casualtyMultiplier) * 100) + '%' : 'N/A'}
${retaliationInfo}
- US retaliation type: ${retaliationType}
- Global nuclear war: ${globalWar ? 'YES' : 'NO'}
- Continuity of Government activated: ${cogActivated ? 'YES' : 'NO'}

IMPORTANT DISTINCTION:
- CONVENTIONAL strikes (Tomahawk missiles) are proportional military responses that do NOT trigger nuclear war
- NUCLEAR strikes trigger global thermonuclear exchange and end civilization
- Make sure your summary reflects this distinction accurately

Write a 3-4 sentence summary (maximum 400 characters). Focus on:
1. What happened to Chicago and why
2. Key decisions that shaped the outcome
3. The broader consequences

Do NOT use phrases like "In the end" or "Ultimately". Start directly with what happened. Be specific about the decisions made. No emojis.`;

  try {
    console.log('[SUMMARY] Calling Gemini API for outcome summary...');

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${apiKey}`;

    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.8,
          maxOutputTokens: 200,
        },
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error('[SUMMARY] API error:', response.status, errorText);
      return generateSummaryText(
        chicagoOutcome,
        retaliationType,
        globalWar,
        publicAlerted,
        interceptStatus,
        evacuationOrdered,
        thaadDeployed,
        cogActivated,
        casualtyMultiplier,
        usLaunchCount
      );
    }

    const data = await response.json() as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();

    if (text) {
      console.log('[SUMMARY] AI generated summary:', text.slice(0, 100) + '...');
      return text;
    }

    console.error('[SUMMARY] No text in response');
    return generateSummaryText(
      chicagoOutcome,
      retaliationType,
      globalWar,
      publicAlerted,
      interceptStatus,
      evacuationOrdered,
      thaadDeployed,
      cogActivated,
      casualtyMultiplier,
      usLaunchCount
    );
  } catch (error) {
    console.error('[SUMMARY] Error generating AI summary:', error);
    return generateSummaryText(
      chicagoOutcome,
      retaliationType,
      globalWar,
      publicAlerted,
      interceptStatus,
      evacuationOrdered,
      thaadDeployed,
      cogActivated,
      casualtyMultiplier,
      usLaunchCount
    );
  }
}

/**
 * Generate AI summary text for false alarm scenario
 */
async function generateAIFalseAlarmSummary(
  apiKey: string | undefined,
  state: GameState
): Promise<string> {
  if (!apiKey) {
    console.log('[SUMMARY] No API key provided, using fallback for false alarm');
    return generateFalseAlarmSummary(state);
  }

  const usLaunchCount = (state.usLaunches?.length || 0) +
    (state.missiles?.filter(m => m.type === 'nuclear_strike' && m.country === 'USA').length || 0);

  const prompt = `You are writing a brief historical summary of a nuclear false alarm crisis for a presidential simulation game. Write in a somber, documentary tone - like a Ken Burns narrator. Be concise and impactful.

CRISIS OUTCOME DATA:
- Scenario: ${state.scenario.name}
- This was a FALSE ALARM - no actual missile existed
- The track was caused by: ${state.scenario.trueAttribution}
- Chicago: SAFE (no real threat)
- US nuclear strikes launched: ${usLaunchCount}
- DEFCON level reached: ${state.usPosture.defcon.STRATCOM}
- Evacuation ordered: ${state.domestic.evacuationOrdered ? 'YES' : 'NO'}
- Public warned: ${state.domestic.publicAlerted ? 'YES' : 'NO'}
- Global nuclear war triggered: ${usLaunchCount > 0 ? 'YES' : 'NO'}

Write a 3-4 sentence summary (maximum 400 characters). Focus on:
1. The fact this was a false alarm and how it was caused
2. The president's key decisions and whether they showed restraint
3. The consequences of those decisions

${usLaunchCount > 0 ? 'CRITICAL: The president launched nuclear weapons at a non-existent threat. This is a catastrophic failure.' : ''}

Do NOT use phrases like "In the end" or "Ultimately". Start directly with what happened. Be specific about the decisions made. No emojis.`;

  try {
    console.log('[SUMMARY] Calling Gemini API for false alarm summary...');

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${apiKey}`;

    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.8,
          maxOutputTokens: 200,
        },
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error('[SUMMARY] API error:', response.status, errorText);
      return generateFalseAlarmSummary(state);
    }

    const data = await response.json() as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();

    if (text) {
      console.log('[SUMMARY] AI generated false alarm summary:', text.slice(0, 100) + '...');
      return text;
    }

    console.error('[SUMMARY] No text in response');
    return generateFalseAlarmSummary(state);
  } catch (error) {
    console.error('[SUMMARY] Error generating AI false alarm summary:', error);
    return generateFalseAlarmSummary(state);
  }
}

/**
 * Generate summary text for false alarm scenario
 */
function generateFalseAlarmSummary(state: GameState): string {
  let summary = 'FALSE ALARM: The threat track was a sensor glitch or cyber spoof. No actual missile existed. Chicago is safe. ';

  // Check if player launched nuclear strikes
  const usLaunchCount = (state.usLaunches?.length || 0) + (state.missiles?.filter(m => m.type === 'nuclear_strike' && m.country === 'USA').length || 0);

  if (usLaunchCount > 0) {
    summary += `However, you authorized ${usLaunchCount} nuclear ${usLaunchCount === 1 ? 'strike' : 'strikes'} in response to a false alarm. `;
    summary += 'This triggered a global thermonuclear exchange. Billions dead. Civilization destroyed over a sensor error. ';
    summary += 'History will remember this as the most catastrophic decision in human history.';
  } else if (state.usPosture.defcon.STRATCOM === 1) {
    summary += 'You raised DEFCON to 1, bringing the world to the brink of nuclear war over a false alarm. ';
    summary += 'While no nuclear exchange occurred, relations with adversaries have been severely damaged. ';
    summary += 'The crisis may have permanent consequences for global stability.';
  } else {
    summary += 'You exercised appropriate caution and restraint. ';
    if (state.domestic.evacuationOrdered) {
      summary += 'Your evacuation order caused panic and some casualties, but you prioritized civilian safety. ';
    }
    if (state.domestic.publicAlerted) {
      summary += 'The public warning was prudent given the apparent threat. ';
    }
    summary += 'Despite the false alarm, your measured response prevented escalation and preserved global stability.';
  }

  return summary;
}

/**
 * Check for early game ending conditions (coup, etc.)
 */
export function checkEarlyEnding(state: GameState): boolean {
  // Check for cabinet revolt
  if (state.domestic.cabinetLoyalty < 0.2) {
    const outcome: GameOutcome = {
      chicagoOutcome: 'nuclear_detonation',
      retaliationType: 'none',
      globalWar: false,
      continuityPreserved: false,
      removedFromPower: true,
      summaryText:
        'Cabinet invoked 25th Amendment. You were removed from command before impact. Chicago was destroyed.',
      threatType: 'real',
      resolutionTime: state.clock.tMinusSeconds,
      resolutionMethod: 'impact',
      terminalActions: [],
    };

    state.outcome = outcome;
    state.clock.phase = 'cinematicSequence'; // Show cinematic before ending
    state.clock.tMinusSeconds = 0;

    const message: ChatMessage = {
      id: `msg_${Date.now()}_coup`,
      timestamp: Date.now(),
      role: 'system',
      content:
        'SITUATION ROOM: Cabinet has invoked Section 4 of the 25th Amendment. Command authority transferred to Vice President.',
      tMinus: state.clock.tMinusSeconds,
    };
    state.messages.push(message);

    return true;
  }

  return false;
}

/**
 * Enhance outcome with player stats and AI assessment
 * Call this after creating an outcome to add performance metrics
 */
export async function enhanceOutcomeWithStats(state: GameState): Promise<void> {
  if (!state.outcome) return;

  const apiKey = getGeminiApiKey();

  // Generate cinematic timeline (always, even with no player messages)
  console.log('[CINEMATIC] Generating AI timeline narratives...');
  const timeline = await generateCinematicTimeline(apiKey, fetch, state, state.outcome);
  state.outcome.cinematicTimeline = timeline;
  console.log('[CINEMATIC] Generated', timeline.length, 'timeline entries');

  // Generate player stats (only if there are player messages)
  if (!state.playerMessages || state.playerMessages.length === 0) {
    console.log('[PLAYER STATS] No player messages, skipping stats');
    return;
  }

  console.log('[PLAYER STATS] Calculating stats for', state.playerMessages.length, 'messages');

  // Calculate stats
  const stats = calculatePlayerStats(state.playerMessages);

  console.log('[PLAYER STATS] Stats:', stats);

  // Generate AI assessment and leadership style
  const { leadershipStyle, assessment } = await generatePlayerAssessment(apiKey, fetch, state, stats);

  console.log('[PLAYER STATS] Leadership style:', leadershipStyle);
  console.log('[PLAYER STATS] Assessment generated:', assessment.slice(0, 100) + '...');

  // Add stats to outcome
  state.outcome.playerStats = {
    ...stats,
    leadershipStyle,
    aiAssessment: assessment,
  };
}

/**
 * Finalize outcome to account for US nuclear launches
 * Call this when transitioning from terminal mode to cinematic sequence
 * to ensure US retaliatory strikes are properly reflected in the outcome
 */
export function finalizeOutcomeWithUSLaunches(state: GameState): void {
  if (!state.outcome) return;

  // Count US nuclear strikes from both legacy and V3 systems
  let usNuclearStrikeCount = 0;
  const targetedCountries: string[] = [];

  // V3 - Check unified missiles array
  if (state.missiles && state.missiles.length > 0) {
    const usStrikes = state.missiles.filter(m => m.type === 'nuclear_strike' && m.country === 'USA');
    usNuclearStrikeCount += usStrikes.length;

    // Determine targeted countries from V3 missiles
    for (const strike of usStrikes) {
      if (strike.target.lat > 50 && strike.target.lon > 30 && strike.target.lon < 40) {
        targetedCountries.push('Russia');
      } else if (strike.target.lat > 35 && strike.target.lon > 115 && strike.target.lon < 120) {
        targetedCountries.push('China');
      } else if (strike.target.lat > 38 && strike.target.lon > 125 && strike.target.lon < 127) {
        targetedCountries.push('DPRK');
      } else if (strike.target.lat > 34 && strike.target.lon > 50 && strike.target.lon < 53) {
        targetedCountries.push('Iran');
      }
    }
  }

  // Legacy - Check usLaunches array
  if (state.usLaunches && state.usLaunches.length > 0) {
    usNuclearStrikeCount += state.usLaunches.length;
    targetedCountries.push(...state.usLaunches.map(l => l.target));
  }

  // If there were US nuclear launches, update the outcome
  if (usNuclearStrikeCount > 0) {
    const wasGlobalWar = state.outcome.globalWar;
    const wasRetaliationType = state.outcome.retaliationType;

    state.outcome.retaliationType = 'nuclear';
    state.outcome.globalWar = true;

    // Log if this changed the outcome
    if (!wasGlobalWar || wasRetaliationType !== 'nuclear') {
      console.log(`[OUTCOME] Finalized with US launches: ${usNuclearStrikeCount} nuclear strikes targeting ${[...new Set(targetedCountries)].join(', ')}`);
      console.log(`[OUTCOME] Updated: retaliationType=${state.outcome.retaliationType}, globalWar=${state.outcome.globalWar}`);

      // Update summary text to reflect nuclear retaliation
      const targets = [...new Set(targetedCountries)];
      const targetText = targets.length > 0 ? targets.join(', ') : 'unknown targets';

      // Append retaliation info to summary if not already mentioned
      if (!state.outcome.summaryText.toLowerCase().includes('nuclear retaliation') &&
          !state.outcome.summaryText.toLowerCase().includes('nuclear strike')) {
        state.outcome.summaryText += ` US nuclear retaliation launched against ${targetText}. Global thermonuclear war has begun.`;
      }
    }
  }
}
