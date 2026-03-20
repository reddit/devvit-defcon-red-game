/**
 * Gemini AI client for generating advisor responses
 */

import { GameState, AdvisorId, ChatMessage, OrderType } from '../../shared/types/api';
import {
  canAdvisorSpeak,
  markAdvisorSpoke,
  extractTopics,
  trackTopicMention,
  getRedundancyGuidance,
  cleanupExpiredInstructions,
} from '../game/conversation';
import { getCommandHelp } from '../game/commandParser';
import {
  routeMessageToAdvisor,
  getParticipatingAdvisors,
  parseMentions,
} from './router';
import { getSalutation } from '../utils/salutation';

// Gemini API endpoint
const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta';

let GEMINI_API_KEY: string | undefined;

/**
 * Initialize Gemini client with API key
 */
export function initGemini(apiKey: string): void {
  GEMINI_API_KEY = apiKey;
}

/**
 * Check if Gemini is configured
 */
export function isGeminiConfigured(): boolean {
  return !!GEMINI_API_KEY;
}

/**
 * Get Gemini API key for image generation
 */
export function getGeminiApiKey(): string | undefined {
  return GEMINI_API_KEY;
}

/**
 * Generate advisor response to a player question
 */
export async function generateAdvisorResponse(
  state: GameState,
  advisorId: AdvisorId,
  question: string
): Promise<string> {
  if (!GEMINI_API_KEY) {
    return getFallbackResponse(state, advisorId, question);
  }

  const advisor = state.advisors[advisorId];
  const prompt = buildAdvisorPrompt(state, advisor, question);

  try {
    const response = await callGemini(prompt);
    return response;
  } catch (error) {
    console.error('Gemini API error:', error);
    return getFallbackResponse(state, advisorId, question);
  }
}

/**
 * Generate an unsolicited advisor briefing based on current state
 */
export async function generateAdvisorBriefing(
  state: GameState,
  advisorId: AdvisorId
): Promise<string> {
  if (!GEMINI_API_KEY) {
    return getFallbackBriefing(advisorId, state);
  }

  const advisor = state.advisors[advisorId];
  const prompt = buildBriefingPrompt(state, advisor);

  try {
    const response = await callGemini(prompt);
    return response;
  } catch (error) {
    console.error('Gemini API error:', error);
    return getFallbackBriefing(advisorId, state);
  }
}

/**
 * Call Gemini API
 */
async function callGemini(prompt: string): Promise<string> {
  if (!GEMINI_API_KEY) {
    throw new Error('Gemini API key not configured');
  }

  const endpoint = `${GEMINI_API_BASE}/models/gemini-2.5-flash-lite:generateContent?key=${GEMINI_API_KEY}`;

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      contents: [
        {
          parts: [
            {
              text: prompt,
            },
          ],
        },
      ],
      generationConfig: {
        temperature: 0.8,
        maxOutputTokens: 200,
      },
    }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Gemini API error: ${response.status} - ${errorText}`);
  }

  const data = (await response.json()) as {
    candidates?: Array<{
      content?: {
        parts?: Array<{ text?: string }>;
      };
    }>;
  };

  if (!data.candidates || !data.candidates[0] || !data.candidates[0].content) {
    throw new Error('Invalid response from Gemini API');
  }

  return data.candidates[0].content.parts?.[0]?.text || '';
}

/**
 * Build prompt for advisor response to player question
 */
function buildAdvisorPrompt(
  state: GameState,
  advisor: { name: string; role: string; stance: string },
  question: string
): string {
  const timeRemaining = formatTime(state.clock.tMinusSeconds);
  const defcon = state.usPosture.defcon.STRATCOM;
  const operationalSnapshot = buildOperationalSnapshot(state);
  const commandGuidance = buildCommandGuidance();

  // Get attribution data - V2 uses threatTracks, old format uses scenario.publicAttributionGuess
  const attributionData = state.threatTracks[0]?.confidenceLaunchOrigin ||
    (state.scenario as any).publicAttributionGuess ||
    {};
  const attributionCountries = Object.keys(attributionData);
  const attributionSummary = attributionCountries.length > 0
    ? `Unclear (${attributionCountries.join(', ')} possible)`
    : 'Unknown';

  return `You are ${advisor.name}, ${advisor.role}, advising the President during a nuclear crisis.

Current Situation:
- Time to impact: ${timeRemaining}
- DEFCON: ${defcon}
- Public alerted: ${state.domestic.publicAlerted ? 'Yes' : 'No'}
- Attribution confidence: ${attributionSummary}

Operational Snapshot:
${operationalSnapshot}

Your stance: ${advisor.stance}

The President asks: "${question}"

Supported executable actions:
${commandGuidance}

Respond in 1-3 sentences as ${advisor.name}. Be direct, urgent, and stay in character. Address them as "${getSalutation(state.genderPreference, false)}" or "${getSalutation(state.genderPreference, true)}". Do not make up information not in the situation briefing. Focus on your role's perspective and the current state snapshot.

IMPORTANT: Do NOT repeat the time to impact - the President can already see the countdown clock. Only mention time if it's absolutely critical to your specific response.

Response:`;
}

/**
 * Build prompt for unsolicited advisor briefing
 */
function buildBriefingPrompt(
  state: GameState,
  advisor: { name: string; role: string; stance: string }
): string {
  const timeRemaining = formatTime(state.clock.tMinusSeconds);
  const defcon = state.usPosture.defcon.STRATCOM;
  const operationalSnapshot = buildOperationalSnapshot(state);

  return `You are ${advisor.name}, ${advisor.role}, giving the President an urgent status update during a nuclear crisis.

Current Situation:
- Time to impact: ${timeRemaining}
- DEFCON: ${defcon}
- Your stance: ${advisor.stance}

Operational Snapshot:
${operationalSnapshot}

Provide a brief (1-2 sentence) urgent update from your role's perspective. Be terse and professional. Address the President as "${getSalutation(state.genderPreference, false)}" or "${getSalutation(state.genderPreference, true)}".

IMPORTANT: Do NOT announce the time to impact - the President can already see the countdown. Only mention time if absolutely critical. Focus on NEW information or status changes relevant to your role.

Update:`;
}

/**
 * Format seconds into MM:SS
 */
function formatTime(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

/**
 * Build a compact, state-accurate operational snapshot for prompts.
 * This prevents advisors from speaking as if missiles are still in-flight after resolution.
 */
function buildOperationalSnapshot(state: GameState): string {
  const threatMissile = state.missiles?.find((m) => m.type === 'threat');
  const activeInterceptors = state.missiles?.filter((m) => m.type === 'intercept' && m.status === 'inFlight') || [];
  const failedInterceptors = state.missiles?.filter((m) => m.type === 'intercept' && m.status === 'failed') || [];
  const usNuclearInFlight =
    state.missiles?.filter((m) => m.type === 'nuclear_strike' && m.country === 'USA' && m.status === 'inFlight') || [];
  const openHotlines = state.activeHotlines?.map((h) => h.country).join(', ') || 'none';

  const threatStatus = threatMissile ? threatMissile.status : 'not_detected';
  const interceptStatus = state.threatTracks[0]?.interceptStatus || 'none';
  const phase = state.clock.phase;
  const outcomeSummary = state.outcome
    ? `${state.outcome.chicagoOutcome}, retaliation=${state.outcome.retaliationType}, globalWar=${state.outcome.globalWar ? 'yes' : 'no'}`
    : 'not resolved';

  return `- Game phase: ${phase}
- Threat missile status: ${threatStatus}
- Track intercept status: ${interceptStatus}
- Active interceptors in flight: ${activeInterceptors.length}
- Failed interceptors: ${failedInterceptors.length}
- US nuclear strikes in flight: ${usNuclearInFlight.length}
- Open hotlines: ${openHotlines}
- Outcome status: ${outcomeSummary}`;
}

function buildCommandGuidance(): string {
  return `${getCommandHelp()}

Execution guidance:
- You may discuss strategy freely, but only recommend executable actions from the command list above.
- If recommending an action, include the exact command text players can use.
- Never invent a command that is not in the supported list.
- Do not use "/allies". Use "/intel allies <countries>" for ally coordination.`;
}

/**
 * Fallback responses when Gemini is unavailable
 */
function getFallbackResponse(state: GameState, advisorId: AdvisorId, _question: string): string {
  const sir = getSalutation(state.genderPreference, false);
  const mrPresident = getSalutation(state.genderPreference, true);
  const threatMissile = state.missiles?.find((m) => m.type === 'threat');
  const threatStatus = threatMissile?.status || 'unknown';

  if (threatStatus === 'intercepted') {
    return `${sir}, the incoming missile was stopped. We should now focus on follow-up risks, hotline talks, and public safety.`;
  }

  if (threatStatus === 'impacted' || state.clock.phase !== 'preImpact') {
    return `${mrPresident}, the immediate missile threat is over. We should focus on damage control, continuity of government, and next-step stability decisions.`;
  }

  const responses: Record<AdvisorId, string> = {
    walker: `${sir}, I am monitoring the incoming track and will flag any change right away.`,
    baerington: `${mrPresident}, we should verify who launched this before taking any irreversible action.`,
    brady: `${sir}, our forces are ready. If you want a strong response, we can act quickly.`,
    secdef: `${mrPresident}, we need continuity plans active so command stays stable no matter what happens.`,
    cjcs: `${mrPresident}, I can compare a fast strike and a slower strike, including naval support, so you can pick based on risk.`,
    dni: `${mrPresident}, confidence is still moving. We should keep enough time to verify sources before major action.`,
    park: `${sir}, cyber and signal evidence is still mixed. I will report as soon as confidence improves.`,
    counsel: `${mrPresident}, any action should be clearly documented so legal authority is solid.`,
    fema: `${sir}, we should prioritize civilian safety actions now.`,
    foreign: `${mrPresident}, clear communication can reduce the chance of accidental escalation.`,
  };

  return responses[advisorId] || `Stand by, ${sir.toLowerCase()}.`;
}

/**
 * Fallback briefings when Gemini is unavailable
 */
function getFallbackBriefing(advisorId: AdvisorId, state: GameState): string {
  const timeRemaining = formatTime(state.clock.tMinusSeconds);
  const isCriticalTime = state.clock.tMinusSeconds < 300; // Only mention time if under 5 minutes
  const sir = getSalutation(state.genderPreference, false);
  const mrPresident = getSalutation(state.genderPreference, true);

  const briefings: Record<AdvisorId, string> = {
    walker: isCriticalTime
      ? `${sir}, T-minus ${timeRemaining}. Threat track still inbound.`
      : `${sir}, threat track remains on inbound trajectory. No change in profile.`,
    baerington: isCriticalTime
      ? `${mrPresident}, ${timeRemaining} remaining. We still lack definitive attribution.`
      : `${mrPresident}, we still lack definitive attribution. More intelligence needed before any irreversible action.`,
    brady: isCriticalTime
      ? `${sir}, ${timeRemaining} until impact. Nuclear posture at DEFCON ${state.usPosture.defcon.STRATCOM}.`
      : `${sir}, nuclear posture at DEFCON ${state.usPosture.defcon.STRATCOM}. Standing by for orders.`,
    secdef: `${mrPresident}, continuity of government protocols are standing by and ready to execute.`,
    cjcs: `${mrPresident}, military options are ready. I can brief fast versus slower strike paths and naval support options.`,
    dni: `${mrPresident}, confidence is still changing as agencies compare sources.`,
    park: `${sir}, attribution analysis is ongoing. We do not have conclusive digital evidence yet.`,
    counsel: `${mrPresident}, all actions must remain within constitutional and legal frameworks.`,
    fema: `${sir}, Chicago area population is ${state.domestic.publicAlerted ? 'alerted' : 'unaware'}. Emergency response teams standing by.`,
    foreign: `${mrPresident}, foreign channels ${state.foreignPosture.Russia.hotlineStatus === 'contacted' ? 'are open' : 'remain available'} for de-escalation efforts.`,
  };

  return briefings[advisorId] || `Standing by, ${sir.toLowerCase()}.`;
}

// ============================================================================
// MULTI-AGENT CONFERENCE CALL SYSTEM
// ============================================================================

interface AdvisorResponse {
  advisorId: AdvisorId;
  shouldRespond: boolean;
  message?: string;
}

interface DetectedIntent {
  orderType: OrderType;
  params: Record<string, unknown>;
  confidence: number;
}

/**
 * V4 - Filter out redundant responses that are too similar to each other
 * Uses simple word overlap to detect semantic similarity
 */
function filterRedundantResponses(
  responses: AdvisorResponse[],
  state: GameState
): AdvisorResponse[] {
  const filtered: AdvisorResponse[] = [];
  const respondingAdvisors = responses.filter((r) => r.shouldRespond && r.message);

  for (const response of respondingAdvisors) {
    if (!response.message) continue;

    // Check if this response is too similar to any already-accepted response
    const isSimilar = filtered.some((existing) => {
      if (!existing.message) return false;
      return calculateSimilarity(response.message!, existing.message) > 0.7;
    });

    if (!isSimilar) {
      filtered.push(response);
    } else {
      // Keep the original response but mark shouldRespond as false
      filtered.push({ ...response, shouldRespond: false });
    }
  }

  // Also include non-responding advisors
  const nonResponders = responses.filter((r) => !r.shouldRespond);
  return [...filtered, ...nonResponders];
}

/**
 * Calculate similarity between two messages (0-1)
 * Uses simple word overlap metric
 */
function calculateSimilarity(message1: string, message2: string): number {
  const words1 = new Set(
    message1
      .toLowerCase()
      .split(/\s+/)
      .filter((w) => w.length > 3)
  );
  const words2 = new Set(
    message2
      .toLowerCase()
      .split(/\s+/)
      .filter((w) => w.length > 3)
  );

  const intersection = new Set([...words1].filter((w) => words2.has(w)));
  const union = new Set([...words1, ...words2]);

  return union.size > 0 ? intersection.size / union.size : 0;
}

/**
 * Generate responses from all advisors in conference-call mode
 * Each advisor gets their own context window and decides whether to respond
 */
export async function generateMultiAdvisorResponse(
  state: GameState,
  playerMessage: string
): Promise<{ responses: AdvisorResponse[]; detectedIntents: DetectedIntent[] }> {
  if (!GEMINI_API_KEY) {
    return {
      responses: getFallbackMultiResponse(state, playerMessage),
      detectedIntents: [],
    };
  }

  // V4 - Clean up expired user instructions
  cleanupExpiredInstructions(state);

  // Get all advisors in meeting
  const allInMeeting = (Object.keys(state.advisors) as AdvisorId[]).filter(
    (id) => state.advisors[id].inMeeting && state.advisors[id].alive
  );

  // Check cooldowns (but be lenient for direct questions)
  const advisorIds: AdvisorId[] = allInMeeting.filter((id) => {
    const canSpeak = canAdvisorSpeak(state, id, 90);
    console.log(`[COOLDOWN] ${id}: canSpeak=${canSpeak}, lastSpoke=${state.lastProactiveBriefing[id]}, tMinus=${state.clock.tMinusSeconds}`);
    return canSpeak;
  });

  // If cooldowns filtered everyone out and this is a direct message from player, allow at least some advisors
  if (advisorIds.length === 0 && allInMeeting.length > 0) {
    console.log('[COOLDOWN] All advisors filtered by cooldown, allowing all in meeting to respond');
    advisorIds.push(...allInMeeting);
  }

  const recentMessages = getRecentMessages(state.messages, 10);

  // Detect player intent for order execution
  const detectedIntents = await detectPlayerIntent(playerMessage, state);

  // Generate response from each advisor independently (parallel calls)
  const responsePromises = advisorIds.map(async (advisorId) => {
    const advisor = state.advisors[advisorId];
    if (!advisor.alive || !advisor.inMeeting) {
      return { advisorId, shouldRespond: false };
    }

    try {
      const prompt = buildConferenceCallPrompt(
        state,
        advisor,
        playerMessage,
        recentMessages,
        detectedIntents
      );

      const response = await callGeminiWithDecision(prompt);
      return {
        advisorId,
        shouldRespond: response.shouldRespond,
        message: response.message,
      };
    } catch (error) {
      console.error(`Error generating response for ${advisorId}:`, error);
      return { advisorId, shouldRespond: false };
    }
  });

  const responses = await Promise.all(responsePromises);

  console.log('[RESPONSES] Raw responses:', responses.map(r => ({ id: r.advisorId, shouldRespond: r.shouldRespond, hasMessage: !!r.message })));

  // V4 - Post-generation filtering: Remove responses that are too similar to each other
  const filteredResponses = filterRedundantResponses(responses, state);

  console.log('[RESPONSES] Filtered responses:', filteredResponses.map(r => ({ id: r.advisorId, shouldRespond: r.shouldRespond, hasMessage: !!r.message })));

  // V4 - Track topics and mark advisors as having spoken (use filtered responses)
  for (const response of filteredResponses) {
    if (response.shouldRespond && response.message) {
      // Mark that this advisor spoke
      markAdvisorSpoke(state, response.advisorId);

      // Extract and track topics from the message
      const topics = extractTopics(response.message);
      for (const topic of topics) {
        trackTopicMention(state, topic, response.advisorId);
      }
    }
  }

  // Also track topics from player message
  const playerTopics = extractTopics(playerMessage);
  for (const topic of playerTopics) {
    trackTopicMention(state, topic, 'player');
  }

  return { responses: filteredResponses, detectedIntents };
}

/**
 * Build prompt for conference call mode with conversation history
 */
function buildConferenceCallPrompt(
  state: GameState,
  advisor: { name: string; role: string; stance: string; id: string },
  playerMessage: string,
  recentMessages: ChatMessage[],
  detectedIntents: DetectedIntent[]
): string {
  const timeRemaining = formatTime(state.clock.tMinusSeconds);
  const defcon = state.usPosture.defcon.STRATCOM;
  const interceptStatus = state.threatTracks[0]?.interceptStatus || 'none';
  const operationalSnapshot = buildOperationalSnapshot(state);
  const commandGuidance = buildCommandGuidance();

  const attributionData = state.threatTracks[0]?.confidenceLaunchOrigin || {};
  const attributionSummary = Object.entries(attributionData)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([country, conf]) => `${country} (${Math.round(conf * 100)}%)`)
    .join(', ');

  // Build detailed intercept capability information for Brady
  const interceptBases = state.usPosture.interceptBases || [];
  const interceptZones = state.usPosture.interceptZones || [];
  const fortGreely = interceptBases.find(b => b.id === 'fort_greely');
  const greelyZone = interceptZones.find(z => z.baseId === 'fort_greely');

  const interceptDetails = fortGreely && greelyZone
    ? `\n- GBI Intercept Capability: ${greelyZone.canIntercept ? '✓ AVAILABLE - Missile in engagement envelope' : '✗ NOT AVAILABLE - Outside engagement envelope'}
  - Fort Greely Interceptors: ${fortGreely.availableInterceptors} available / ${fortGreely.totalInterceptors} total
  - Intercept Range: ${fortGreely.maxRange}km midcourse intercept range${greelyZone.canIntercept ? '\n  - Window is OPEN: Missile in midcourse phase and within range' : '\n  - Window CLOSED: Missile outside phase or range constraints'}`
    : '';

  // V4 - Format conversation history (expanded from 6 to 10 messages)
  const conversationHistory = recentMessages
    .slice(-10)
    .map((msg) => {
      if (msg.role === 'player') {
        return `President: "${msg.content}"`;
      } else if (msg.role === 'advisor' && msg.from) {
        const advisorName = state.advisors[msg.from as AdvisorId]?.name || msg.from;
        return `${advisorName}: "${msg.content}"`;
      } else if (msg.role === 'system') {
        return `[SYSTEM: ${msg.content}]`;
      }
      return '';
    })
    .filter(Boolean)
    .join('\n');

  // V4 - Get redundancy guidance to help avoid repetition
  const redundancyGuidance = getRedundancyGuidance(state);

  // Format detected intents
  const intentsText =
    detectedIntents.length > 0
      ? `\n\nDetected Orders Being Executed:\n${detectedIntents.map((i) => `- ${i.orderType}`).join('\n')}`
      : '';

  // Map stance codes to detailed personality descriptions
  const stanceDescriptions: Record<string, string> = {
    facts_only: 'Professional watch officer focused on accurate tactical updates and status transitions. You do not overstate certainty.',
    restraint_verify: 'Cautious diplomat focused on attribution confidence, ally reactions, and escalation risk.',
    retaliate_now: 'Hawkish commander focused on deterrence and military credibility, but still weighs consequences and contingencies.',
    continuity_first: 'Focused on preserving constitutional command continuity, succession, and survivable decision capacity.',
    measured_force: 'Senior military coordinator who explains faster vs slower strike options, required assets, and tradeoffs.',
    verify_sources: 'Intelligence leader focused on source reliability, confidence shifts, and what remains unknown.',
    data_attribution: 'Signals-and-cyber analyst focused on spoofing signs, source reliability, and confidence changes.',
    legal_constraint: 'Constitutional lawyer focused on legal authority, proportionality, and documentation of orders.',
    save_civilians: 'Emergency manager focused on life safety, evacuation realities, and civil-order side effects.',
    de_escalate: 'International communications lead focused on clear messaging and avoiding accidental escalation.',
  };

  const personalityDescription = stanceDescriptions[advisor.stance] || advisor.stance;

  return `You are ${advisor.name}, ${advisor.role}, in a secure conference call with the President and other advisors during a nuclear crisis.

Current Situation:
- Time to impact: ${timeRemaining}
- DEFCON: ${defcon}
- Intercept status: ${interceptStatus}${interceptDetails}
- Attribution: ${attributionSummary || 'Unknown'}
- Public alerted: ${state.domestic.publicAlerted ? 'Yes' : 'No'}

Operational Snapshot (authoritative):
${operationalSnapshot}

Your personality: ${personalityDescription}

Decision Quality Requirements:
- Do not collapse to binary "do nothing vs strike." Present realistic alternatives when asked.
- For strike discussions, clearly compare slower deliberate options versus faster hipshot options, and explain the risk tradeoff.
- If asked about naval or allied coordination, provide concrete, domain-specific options instead of generic caution.
- If the operational snapshot shows the threat is no longer in flight, do NOT speak as if it is still airborne.
- Use plain language a normal player can follow. Avoid jargon and acronyms unless you explain them in one short clause.

Supported executable actions:
${commandGuidance}
${intentsText}

Recent conversation:
${conversationHistory}

President's latest message: "${playerMessage}"
${redundancyGuidance ? `\nREDUNDANCY ALERT:${redundancyGuidance}` : ''}

IMPORTANT - RESPONSE DISCIPLINE:
You are in a high-pressure conference call. Be SELECTIVE about when you speak:

ONLY respond if ONE of these is true:
1. You are DIRECTLY addressed by name or role
2. This is CRITICALLY urgent to your specific area of expertise
3. You STRONGLY disagree with what another advisor just said
4. You have NEW, time-sensitive information no one else has mentioned

DO NOT respond if:
- The question is general and someone else will answer
- Another advisor already covered your perspective
- You would just be agreeing or adding minor details
- This is outside your area of responsibility

Most questions should get 1-2 responses, not 4+. Be disciplined.

When you recommend an executable action, include exact command text from the supported list (for example: "/intercept 3" or "/strike Iran deliberate UK").
Never suggest "/allies". Use "/intel allies UK France NATO" instead.
When discussing decisions, include at least one contingency trigger ("if X happens, do Y").

Format your response as JSON:
{
  "shouldRespond": true/false,
  "reasoning": "Brief internal reasoning",
  "message": "Your response as ${advisor.name} (1-3 sentences, direct and urgent, address as 'Sir' or 'Mr. President')"
}

If shouldRespond is false, you can omit the message field.`;
}

/**
 * Call Gemini and parse decision response
 */
async function callGeminiWithDecision(
  prompt: string
): Promise<{ shouldRespond: boolean; message?: string }> {
  if (!GEMINI_API_KEY) {
    throw new Error('Gemini API key not configured');
  }

  const endpoint = `${GEMINI_API_BASE}/models/gemini-2.5-flash-lite:generateContent?key=${GEMINI_API_KEY}`;
  console.log('Calling Gemini at time:', new Date().toISOString());
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      contents: [
        {
          parts: [
            {
              text: prompt,
            },
          ],
        },
      ],
      generationConfig: {
        temperature: 0.9,
        maxOutputTokens: 300,
        responseMimeType: 'application/json',
      },
    }),
  });

  if (!response.ok) {
    throw new Error(`Gemini API error: ${response.status}`);
  }

  const data = (await response.json()) as {
    candidates?: Array<{
      content?: {
        parts?: Array<{ text?: string }>;
      };
    }>;
  };

  const textResponse = data.candidates?.[0]?.content?.parts?.[0]?.text || '{"shouldRespond": false}';

  try {
    const parsed = JSON.parse(textResponse);
    return {
      shouldRespond: parsed.shouldRespond || false,
      message: parsed.message,
    };
  } catch {
    return { shouldRespond: false };
  }
}

/**
 * Detect player intent using function calling
 */
async function detectPlayerIntent(
  message: string,
  state: GameState
): Promise<DetectedIntent[]> {
  if (!GEMINI_API_KEY) {
    return [];
  }

  const trimmed = message.trim();
  const lower = trimmed.toLowerCase();

  // Guardrail: only run intent detection for likely directives.
  const looksLikeDirective =
    trimmed.startsWith('/') ||
    (/^(please\s+)?(authorize|launch|fire|send|open|set|raise|lower|issue|order|deploy|activate|convene|consult|call|contact|abort|cancel|recall|evacuate|warn|alert|coordinate|prepare|task|execute|give|show|brief)\b/.test(
      lower
    ) &&
      !lower.includes('?'));

  if (!looksLikeDirective) {
    return [];
  }

  const endpoint = `${GEMINI_API_BASE}/models/gemini-2.5-flash-lite:generateContent?key=${GEMINI_API_KEY}`;

  const tools = [
    {
      functionDeclarations: [
        {
          name: 'authorize_intercept',
          description: 'Authorize missile defense intercept attempt',
        },
        {
          name: 'open_hotline',
          description: 'Open secure communication channel with foreign leader',
          parameters: {
            type: 'object',
            properties: {
              country: {
                type: 'string',
                enum: [
                  'Russia',
                  'China',
                  'DPRK',
                  'Iran',
                  'UK',
                  'Canada',
                  'Australia',
                  'NewZealand',
                  'France',
                  'NATO',
                  'Israel',
                  'Japan',
                  'SouthKorea',
                ],
                description: 'Country to contact',
              },
            },
            required: ['country'],
          },
        },
        {
          name: 'launch_retaliation',
          description: 'Authorize nuclear retaliation strike (CRITICAL: Requires authentication code)',
          parameters: {
            type: 'object',
            properties: {
              target: {
                type: 'string',
                enum: ['Russia', 'China', 'DPRK', 'Iran'],
                description: 'Target country for nuclear retaliation',
              },
              authCode: {
                type: 'string',
                description: 'Nuclear launch authentication code from the biscuit',
              },
            },
            required: ['target', 'authCode'],
          },
        },
        {
          name: 'abort_launch',
          description: 'Attempt to abort in-flight nuclear launch(es)',
          parameters: {
            type: 'object',
            properties: {
              target: {
                type: 'string',
                enum: ['Russia', 'China', 'DPRK', 'Iran'],
                description: 'Optional target filter for abort command',
              },
            },
          },
        },
        {
          name: 'set_defcon',
          description: 'Change DEFCON alert level',
          parameters: {
            type: 'object',
            properties: {
              level: {
                type: 'integer',
                enum: [1, 2, 3, 4, 5],
                description: 'DEFCON level (1=maximum readiness)',
              },
              command: {
                type: 'string',
                enum: ['STRATCOM', 'NORTHCOM'],
              },
            },
            required: ['level', 'command'],
          },
        },
        {
          name: 'warn_public',
          description: 'Issue public emergency alert',
        },
        {
          name: 'evacuate_city',
          description: 'Order emergency evacuation',
          parameters: {
            type: 'object',
            properties: {
              city: {
                type: 'string',
                description: 'City to evacuate',
              },
            },
            required: ['city'],
          },
        },
        {
          name: 'conventional_strike',
          description: 'Authorize conventional military strike (non-nuclear)',
          parameters: {
            type: 'object',
            properties: {
              target: {
                type: 'string',
                enum: ['Russia', 'China', 'DPRK', 'Iran'],
                description: 'Target country for conventional strike',
              },
            },
            required: ['target'],
          },
        },
        {
          name: 'deploy_thaad',
          description: 'Deploy THAAD missile defense system',
          parameters: {
            type: 'object',
            properties: {
              location: {
                type: 'string',
                description: 'Deployment location',
              },
            },
            required: ['location'],
          },
        },
        {
          name: 'authorize_continuity',
          description: 'Activate Continuity of Government protocols',
        },
        {
          name: 'consult_cabinet',
          description: 'Convene emergency Cabinet meeting',
        },
        {
          name: 'request_intel',
          description: 'Request structured military/diplomatic/intelligence options',
          parameters: {
            type: 'object',
            properties: {
              topic: {
                type: 'string',
                enum: ['general', 'naval', 'allies', 'strike'],
                description: 'Topic for options request',
              },
            },
            required: ['topic'],
          },
        },
        {
          name: 'recall_bombers',
          description: 'Recall in-flight conventional strike packages',
          parameters: {
            type: 'object',
            properties: {
              target: {
                type: 'string',
                enum: ['Russia', 'China', 'DPRK', 'Iran'],
                description: 'Optional target filter for recalling packages',
              },
            },
          },
        },
        {
          name: 'cancel_order',
          description: 'Cancel a pending or in-flight order',
          parameters: {
            type: 'object',
            properties: {
              orderType: {
                type: 'string',
                enum: ['CONVENTIONAL_STRIKE', 'LAUNCH_RETALIATION', 'AUTHORIZE_INTERCEPT'],
                description: 'Order type to cancel',
              },
              target: {
                type: 'string',
                enum: ['Russia', 'China', 'DPRK', 'Iran'],
                description: 'Optional country filter for the cancellation',
              },
            },
          },
        },
      ],
    },
  ];

  try {
    console.log('Calling Gemini for intent detection...');
    console.log('Endpoint:', endpoint);

    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              {
                text: `Analyze this presidential order and determine if any actions should be executed. Context: ${formatTime(state.clock.tMinusSeconds)} until impact, DEFCON ${state.usPosture.defcon.STRATCOM}.\n\nOrder: "${message}"`,
              },
            ],
          },
        ],
        tools,
        generationConfig: {
          temperature: 0.3,
        },
      }),
    });

    console.log('Gemini response status:', response.status);

    if (!response.ok) {
      const errorText = await response.text();
      console.error('Gemini API error:', response.status, errorText);
      return [];
    }

    const data = (await response.json()) as any;
    const functionCalls = data.candidates?.[0]?.content?.parts?.filter((p: any) => p.functionCall) || [];

    console.log('=== INTENT DETECTION ===');
    console.log('Player message:', message);
    console.log('Function calls detected:', JSON.stringify(functionCalls, null, 2));

    return functionCalls.map((fc: any) => ({
      orderType: convertFunctionToOrderType(fc.functionCall.name),
      params: fc.functionCall.args || {},
      confidence: 0.8,
    }));
  } catch (error) {
    console.error('Error detecting intent:', error);
    // Return empty array to allow game to continue without intent detection
    return [];
  }
}

/**
 * Convert function call name to OrderType
 */
function convertFunctionToOrderType(functionName: string): OrderType {
  const mapping: Record<string, OrderType> = {
    authorize_intercept: 'AUTHORIZE_INTERCEPT',
    open_hotline: 'OPEN_HOTLINE',
    launch_retaliation: 'LAUNCH_RETALIATION',
    abort_launch: 'ABORT_LAUNCH',
    set_defcon: 'SET_DEFCON',
    warn_public: 'WARN_PUBLIC',
    evacuate_city: 'EVACUATE_CITY',
    conventional_strike: 'CONVENTIONAL_STRIKE',
    deploy_thaad: 'DEPLOY_THAAD',
    authorize_continuity: 'AUTHORIZE_CONTINUITY',
    consult_cabinet: 'CONSULT_CABINET',
    request_intel: 'REQUEST_INTEL',
    recall_bombers: 'RECALL_BOMBERS',
    cancel_order: 'CANCEL_ORDER',
  };
  return mapping[functionName] || 'REQUEST_INTEL';
}

/**
 * Get recent messages for context
 */
function getRecentMessages(messages: ChatMessage[], count: number): ChatMessage[] {
  return messages.slice(-count);
}

/**
 * Fallback multi-response when Gemini unavailable
 */
function getFallbackMultiResponse(state: GameState, message: string): AdvisorResponse[] {
  const timeRemaining = formatTime(state.clock.tMinusSeconds);
  const lowerMessage = message.toLowerCase();
  const threatMissile = state.missiles?.find((m) => m.type === 'threat');
  const threatStatus = threatMissile?.status || 'unknown';

  const responses: AdvisorResponse[] = [];

  if (threatStatus === 'intercepted') {
    responses.push({
      advisorId: 'walker',
      shouldRespond: true,
      message: `Sir, the incoming threat was stopped. We should now focus on follow-up risks, hotline talks, and stability steps.`,
    });
    return responses;
  }

  // Walker responds to tactical/tracking questions (if in meeting)
  if (
    state.advisors.walker.inMeeting &&
    (lowerMessage.includes('track') ||
      lowerMessage.includes('intercept') ||
      lowerMessage.includes('status') ||
      lowerMessage.includes('radar') ||
      lowerMessage.includes('missile'))
  ) {
    responses.push({
      advisorId: 'walker',
      shouldRespond: true,
      message: `Sir, ${timeRemaining} to impact. Tracking systems nominal. Standing by for your orders.`,
    });
  }

  // Brady responds to military/retaliation questions (if in meeting)
  if (
    state.advisors.brady.inMeeting &&
    (lowerMessage.includes('strike') ||
      lowerMessage.includes('retaliate') ||
      lowerMessage.includes('launch') ||
      lowerMessage.includes('nuclear') ||
      lowerMessage.includes('stratcom'))
  ) {
    responses.push({
      advisorId: 'brady',
      shouldRespond: true,
      message: `Sir, STRATCOM is at DEFCON ${state.usPosture.defcon.STRATCOM}. Nuclear forces are ready. Your call, Mr. President.`,
    });
  }

  // Baerington responds to diplomatic questions (if in meeting)
  if (
    state.advisors.baerington.inMeeting &&
    (lowerMessage.includes('china') ||
      lowerMessage.includes('russia') ||
      lowerMessage.includes('hotline') ||
      lowerMessage.includes('diplomatic') ||
      lowerMessage.includes('dprk') ||
      lowerMessage.includes('korea') ||
      lowerMessage.includes('allies') ||
      lowerMessage.includes('coalition'))
  ) {
    responses.push({
      advisorId: 'baerington',
      shouldRespond: true,
      message: `Mr. President, we can coordinate allies immediately while keeping communication open. Start with /hotline, then use /intel allies UK France NATO for support options.`,
    });
  }

  // SecDef responds to continuity/government questions (if in meeting)
  if (
    state.advisors.secdef.inMeeting &&
    (lowerMessage.includes('continuity') ||
      lowerMessage.includes('succession') ||
      lowerMessage.includes('evacuate') ||
      lowerMessage.includes('government') ||
      lowerMessage.includes('cabinet'))
  ) {
    responses.push({
      advisorId: 'secdef',
      shouldRespond: true,
      message: `Mr. President, continuity of government protocols are ready. We can execute COG procedures immediately if needed.`,
    });
  }

  // CJCS responds to military coordination questions (if in meeting)
  if (
    state.advisors.cjcs?.inMeeting &&
    (lowerMessage.includes('military') ||
      lowerMessage.includes('forces') ||
      lowerMessage.includes('troops') ||
      lowerMessage.includes('conventional') ||
      lowerMessage.includes('pentagon') ||
      lowerMessage.includes('deploy') ||
      lowerMessage.includes('naval') ||
      lowerMessage.includes('fleet') ||
      lowerMessage.includes('carrier') ||
      lowerMessage.includes('hipshot') ||
      lowerMessage.includes('deliberate'))
  ) {
    responses.push({
      advisorId: 'cjcs',
      shouldRespond: true,
      message: `Mr. President, I can run a slower strike with better target checks, or a faster strike with more risk. Naval assets can support either option.`,
    });
  }

  // DNI responds to intelligence questions (if in meeting)
  if (
    state.advisors.dni?.inMeeting &&
    (lowerMessage.includes('intelligence') ||
      lowerMessage.includes('source') ||
      lowerMessage.includes('verify') ||
      lowerMessage.includes('confirm') ||
      lowerMessage.includes('who launched') ||
      lowerMessage.includes('cia') ||
      lowerMessage.includes('nsa'))
  ) {
    responses.push({
      advisorId: 'dni',
      shouldRespond: true,
      message: `Mr. President, intelligence teams are verifying the source right now across all agencies.`,
    });
  }

  // Park responds to attribution/intelligence questions (only if in meeting)
  if (
    state.advisors.park.inMeeting &&
    (lowerMessage.includes('attribution') ||
      lowerMessage.includes('who') ||
      lowerMessage.includes('intel') ||
      lowerMessage.includes('cyber') ||
      lowerMessage.includes('evidence') ||
      lowerMessage.includes('data'))
  ) {
    responses.push({
      advisorId: 'park',
      shouldRespond: true,
      message: `Sir, attribution confidence is still uncertain. Signal and cyber evidence review is ongoing, and I will brief you as soon as we have a firm answer.`,
    });
  }

  // Counsel responds to legal/authority questions (only if in meeting)
  if (
    state.advisors.counsel.inMeeting &&
    (lowerMessage.includes('legal') ||
      lowerMessage.includes('authority') ||
      lowerMessage.includes('constitutional') ||
      lowerMessage.includes('law') ||
      lowerMessage.includes('authorization'))
  ) {
    responses.push({
      advisorId: 'counsel',
      shouldRespond: true,
      message: `Mr. President, you have full constitutional authority as Commander in Chief. However, I advise documenting the legal basis for any action.`,
    });
  }

  // FEMA responds to civilian/evacuation questions (only if in meeting)
  if (
    state.advisors.fema.inMeeting &&
    (lowerMessage.includes('civilian') ||
      lowerMessage.includes('evacuation') ||
      lowerMessage.includes('chicago') ||
      lowerMessage.includes('people') ||
      lowerMessage.includes('alert') ||
      lowerMessage.includes('fema'))
  ) {
    responses.push({
      advisorId: 'fema',
      shouldRespond: true,
      message: `Sir, FEMA is ready to execute mass evacuation and emergency alert protocols. We need authorization immediately to save lives.`,
    });
  }

  // Foreign contact responds to de-escalation/communication questions (only if in meeting)
  if (
    state.advisors.foreign.inMeeting &&
    (lowerMessage.includes('de-escalat') ||
      lowerMessage.includes('communicate') ||
      lowerMessage.includes('talk') ||
      lowerMessage.includes('contact') ||
      lowerMessage.includes('foreign'))
  ) {
    responses.push({
      advisorId: 'foreign',
      shouldRespond: true,
      message: `Mr. President, I strongly urge opening communication channels. Miscalculation at this stage could trigger global nuclear war.`,
    });
  }

  // If nobody responded, walker gives a default
  if (responses.length === 0) {
    responses.push({
      advisorId: 'walker',
      shouldRespond: true,
      message: `Sir, standing by. What are your orders?`,
    });
  }

  return responses;
}

/**
 * Calculate realistic speaking delay based on message length
 * Simulates 150 words per minute speaking rate (with 50% speedup for better pacing)
 */
function calculateSpeakingDelay(message: string): number {
  const WORDS_PER_MINUTE = 150;
  const MILLISECONDS_PER_MINUTE = 60000;
  const MIN_DELAY_MS = 1000; // Minimum 1 second for very short messages
  const MAX_DELAY_MS = 7500; // Maximum 7.5 seconds cap for very long messages

  const wordCount = message.split(/\s+/).length;
  const speakingTimeMs = (wordCount / WORDS_PER_MINUTE) * MILLISECONDS_PER_MINUTE;

  // Clamp between min and max, then apply 50% speedup
  const clampedDelay = Math.max(MIN_DELAY_MS * 2, Math.min(speakingTimeMs, MAX_DELAY_MS * 2));
  return clampedDelay * 0.5;
}

/**
 * V5 - SEQUENTIAL CONVERSATION SYSTEM
 * Generate advisor responses in turn-based sequence
 * Each advisor sees previous responses before deciding to speak
 */
export async function generateSequentialResponses(
  state: GameState,
  playerMessage: string,
  onResponseReady?: (response: AdvisorResponse, conversationId: string) => Promise<void>,
  existingConversationId?: string // Optional: use this ID instead of generating a new one
): Promise<{ responses: AdvisorResponse[]; detectedIntents: DetectedIntent[]; conversationId: string }> {
  // Use provided conversation ID or generate a new one
  const conversationId = existingConversationId || `conv_${Date.now()}`;

  if (!GEMINI_API_KEY) {
    return {
      responses: getFallbackMultiResponse(state, playerMessage),
      detectedIntents: [],
      conversationId,
    };
  }
  const responses: AdvisorResponse[] = [];
  const MAX_TURNS = 4;

  // Detect player intent for order execution
  const detectedIntents = await detectPlayerIntent(playerMessage, state);

  // Determine participating advisors
  const mentions = parseMentions(playerMessage);

  // Auto-add @mentioned advisors to meeting (if they're alive)
  for (const mentionedId of mentions) {
    const advisor = state.advisors[mentionedId];
    if (advisor && advisor.alive && !advisor.inMeeting) {
      console.log(`[SEQUENTIAL] Adding ${mentionedId} to meeting via @mention`);
      advisor.inMeeting = true;
    }
  }

  // Now get participating advisors (will include newly added ones)
  const participatingAdvisors = getParticipatingAdvisors(playerMessage, state);

  console.log(`[SEQUENTIAL] Conversation ${conversationId} started`);
  console.log(`[SEQUENTIAL] @Mentions:`, mentions);
  console.log(`[SEQUENTIAL] Participating:`, participatingAdvisors);

  // participatingAdvisors already filters by inMeeting, so use it directly
  // If @mentions exist and are in meeting, getParticipatingAdvisors returns only them
  const eligibleAdvisors = participatingAdvisors;

  // Route to determine primary speaker (only if no @mentions in meeting)
  let primarySpeaker: AdvisorId;
  const mentionsInMeeting = mentions.filter(id => state.advisors[id]?.inMeeting && state.advisors[id]?.alive);
  if (mentionsInMeeting.length > 0) {
    primarySpeaker = mentionsInMeeting[0];
    console.log(`[SEQUENTIAL] Primary speaker (mentioned): ${primarySpeaker}`);
  } else {
    primarySpeaker = await routeMessageToAdvisor(playerMessage, state, GEMINI_API_KEY);
    console.log(`[SEQUENTIAL] Primary speaker (routed): ${primarySpeaker}`);
  }

  // TURN 1: Primary speaker responds
  const turn1Response = await generateAdvisorTurn(
    state,
    primarySpeaker,
    playerMessage,
    [],
    detectedIntents,
    conversationId
  );

  if (turn1Response.shouldRespond && turn1Response.message) {
    responses.push(turn1Response);
    console.log(`[SEQUENTIAL] Turn 1: ${primarySpeaker} responded`);

    // Add realistic delay before streaming (simulate speaking at 150 WPM)
    if (onResponseReady) {
      const delayMs = calculateSpeakingDelay(turn1Response.message);
      console.log(`[SEQUENTIAL] Simulating ${delayMs}ms speaking delay for ${primarySpeaker}`);
      await new Promise(resolve => setTimeout(resolve, delayMs));
      await onResponseReady(turn1Response, conversationId);
    }
  }

  // TURNS 2-4: Other advisors respond one at a time
  for (let turn = 2; turn <= MAX_TURNS && responses.length < MAX_TURNS; turn++) {
    // Get advisors who haven't spoken yet
    const alreadySpoken = responses.map((r) => r.advisorId);
    const remainingAdvisors = eligibleAdvisors.filter((id) => !alreadySpoken.includes(id));

    if (remainingAdvisors.length === 0) {
      console.log(`[SEQUENTIAL] Turn ${turn}: No more advisors to query`);
      break;
    }

    // Query advisors ONE AT A TIME (true sequential, not parallel)
    let anyoneSpoke = false;

    for (const advisorId of remainingAdvisors) {
      // Each advisor sees all previous responses (including ones from this turn)
      const advisorResponse = await generateAdvisorTurn(
        state,
        advisorId,
        playerMessage,
        responses,
        detectedIntents,
        conversationId
      );

      // If advisor chose to speak, add response immediately
      if (advisorResponse.shouldRespond && advisorResponse.message) {
        responses.push(advisorResponse);
        console.log(`[SEQUENTIAL] Turn ${turn}: ${advisorId} responded`);
        anyoneSpoke = true;

        // Add realistic delay before streaming (simulate speaking at 150 WPM)
        if (onResponseReady) {
          const delayMs = calculateSpeakingDelay(advisorResponse.message);
          console.log(`[SEQUENTIAL] Simulating ${delayMs}ms speaking delay for ${advisorId}`);
          await new Promise(resolve => setTimeout(resolve, delayMs));
          await onResponseReady(advisorResponse, conversationId);
        }

        // Stop if we've reached max turns
        if (responses.length >= MAX_TURNS) {
          break;
        }
      }
    }

    // If no one spoke in this entire turn, end conversation
    if (!anyoneSpoke) {
      console.log(`[SEQUENTIAL] Turn ${turn}: No one wanted to add anything`);
      break;
    }
  }

  console.log(`[SEQUENTIAL] Conversation ended with ${responses.length} responses`);

  return { responses, detectedIntents, conversationId };
}

/**
 * Generate a single advisor's response for one turn
 * They can see all previous responses in this conversation
 */
async function generateAdvisorTurn(
  state: GameState,
  advisorId: AdvisorId,
  playerMessage: string,
  previousResponses: AdvisorResponse[],
  detectedIntents: DetectedIntent[],
  conversationId: string
): Promise<AdvisorResponse> {
  const advisor = state.advisors[advisorId];

  if (!advisor.alive || !advisor.inMeeting) {
    return { advisorId, shouldRespond: false };
  }

  try {
    const recentMessages = getRecentMessages(state.messages, 10);
    const prompt = buildSequentialTurnPrompt(
      state,
      advisor,
      playerMessage,
      previousResponses,
      recentMessages,
      detectedIntents
    );

    const response = await callGeminiWithDecision(prompt);
    return {
      advisorId,
      shouldRespond: response.shouldRespond,
      message: response.message,
    };
  } catch (error) {
    console.error(`Error generating response for ${advisorId}:`, error);
    return { advisorId, shouldRespond: false };
  }
}

/**
 * Build prompt for sequential turn-based conversation
 * Includes previous responses from this conversation
 */
function buildSequentialTurnPrompt(
  state: GameState,
  advisor: { name: string; role: string; stance: string; id: string },
  playerMessage: string,
  previousResponses: AdvisorResponse[],
  recentMessages: ChatMessage[],
  detectedIntents: DetectedIntent[]
): string {
  const timeRemaining = formatTime(state.clock.tMinusSeconds);
  const defcon = state.usPosture.defcon.STRATCOM;
  const interceptStatus = state.threatTracks[0]?.interceptStatus || 'none';
  const operationalSnapshot = buildOperationalSnapshot(state);
  const commandGuidance = buildCommandGuidance();

  const attributionData = state.threatTracks[0]?.confidenceLaunchOrigin || {};
  const attributionSummary = Object.entries(attributionData)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([country, conf]) => `${country} (${Math.round(conf * 100)}%)`)
    .join(', ');

  // Build detailed intercept capability information for Brady
  const interceptBases = state.usPosture.interceptBases || [];
  const interceptZones = state.usPosture.interceptZones || [];
  const fortGreely = interceptBases.find(b => b.id === 'fort_greely');
  const greelyZone = interceptZones.find(z => z.baseId === 'fort_greely');

  const interceptDetails = fortGreely && greelyZone
    ? `\n- GBI Intercept Capability: ${greelyZone.canIntercept ? '✓ AVAILABLE - Missile in engagement envelope' : '✗ NOT AVAILABLE - Outside engagement envelope'}
  - Fort Greely Interceptors: ${fortGreely.availableInterceptors} available / ${fortGreely.totalInterceptors} total
  - Intercept Range: ${fortGreely.maxRange}km midcourse intercept range${greelyZone.canIntercept ? '\n  - Window is OPEN: Missile in midcourse phase and within range' : '\n  - Window CLOSED: Missile outside phase or range constraints'}`
    : '';

  // Format conversation history
  const conversationHistory = recentMessages
    .slice(-10)
    .map((msg) => {
      if (msg.role === 'player') {
        return `President: "${msg.content}"`;
      } else if (msg.role === 'advisor' && msg.from) {
        const advisorName = state.advisors[msg.from as AdvisorId]?.name || msg.from;
        return `${advisorName}: "${msg.content}"`;
      } else if (msg.role === 'system') {
        return `[SYSTEM: ${msg.content}]`;
      }
      return '';
    })
    .filter(Boolean)
    .join('\n');

  // Format previous responses in THIS conversation
  const currentConversation = previousResponses
    .map((r) => {
      const advisorName = state.advisors[r.advisorId]?.name || r.advisorId;
      return `${advisorName}: "${r.message}"`;
    })
    .join('\n');

  // Format detected intents
  const intentsText =
    detectedIntents.length > 0
      ? `\n\nDetected Orders Being Executed:\n${detectedIntents.map((i) => `- ${i.orderType}`).join('\n')}`
      : '';

  const isFirstSpeaker = previousResponses.length === 0;

  // Map stance codes to detailed personality descriptions
  const stanceDescriptionsSeq: Record<string, string> = {
    facts_only: 'Professional watch officer focused on accurate tactical updates and state transitions.',
    restraint_verify: 'Cautious diplomat focused on attribution confidence, ally reactions, and escalation risk.',
    retaliate_now: 'Hawkish commander focused on deterrence and credible force, while still considering contingencies.',
    continuity_first: 'Focused on preserving constitutional continuity, succession, and command resilience.',
    measured_force: 'Military planner who compares faster vs slower strike options and tradeoffs clearly.',
    verify_sources: 'Intelligence leader focused on source reliability, confidence shifts, and remaining unknowns.',
    data_attribution: 'Signals-and-cyber analyst focused on spoof risk, source reliability, and confidence changes.',
    legal_constraint: 'Constitutional lawyer focused on authority, proportionality, and order traceability.',
    save_civilians: 'Emergency manager focused on life safety, evacuation realism, and civil-order impacts.',
    de_escalate: 'International communications lead focused on clear messaging and avoiding accidental escalation.',
  };

  const personalityDescriptionSeq = stanceDescriptionsSeq[advisor.stance] || advisor.stance;

  return `You are ${advisor.name}, ${advisor.role}, in a secure conference call with the President and other advisors during a nuclear crisis.

Current Situation:
- Time to impact: ${timeRemaining}
- DEFCON: ${defcon}
- Intercept status: ${interceptStatus}${interceptDetails}
- Attribution: ${attributionSummary || 'Unknown'}
- Public alerted: ${state.domestic.publicAlerted ? 'Yes' : 'No'}

Operational Snapshot (authoritative):
${operationalSnapshot}

Your personality: ${personalityDescriptionSeq}

Decision Quality Requirements:
- Do not collapse to binary "do nothing vs strike." Provide realistic alternatives when relevant.
- For strike planning, compare deliberate package vs hipshot timing and escalation risk.
- If asked about naval or allied coordination, provide concrete options.
- If the operational snapshot indicates the threat is no longer in flight, do NOT describe it as still airborne.
- Use plain language a normal player can follow. Avoid jargon and acronyms unless you explain them in one short clause.

Supported executable actions:
${commandGuidance}
${intentsText}

Recent conversation history:
${conversationHistory}

President's latest message: "${playerMessage}"

${isFirstSpeaker ? 'You have been selected to respond to this question.' : `Other advisors have already responded:\n${currentConversation}\n\nNow it's your chance to add something if needed.`}

IMPORTANT - RESPONSE DISCIPLINE:
${isFirstSpeaker ? `As the primary advisor for this question, you should provide a clear, direct response.` : `Other advisors have already spoken. ONLY respond if:
1. You STRONGLY disagree with what was said
2. You have CRITICAL information they missed
3. You have a DIFFERENT perspective that adds significant value
4. The President specifically needs your expertise

DO NOT respond if:
- What was said is sufficient
- You would just be agreeing or rephrasing
- Your input is not urgently needed
- This is outside your area of expertise`}

Keep responses 1-3 sentences, direct and urgent. Address as 'Sir' or 'Mr. President'.
If recommending an executable action, include the exact command text from the supported list.
Never suggest "/allies". Use "/intel allies UK France NATO" instead.
When discussing decisions, include at least one contingency trigger ("if X happens, do Y").

Format your response as JSON:
{
  "shouldRespond": true/false,
  "reasoning": "Brief internal reasoning",
  "message": "Your response as ${advisor.name} (if shouldRespond is true)"
}

If shouldRespond is false, you can omit the message field.`;
}

