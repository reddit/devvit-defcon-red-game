/**
 * Gemini AI client for generating advisor responses
 */

import { GameState, AdvisorId, ChatMessage, Order, OrderType } from '../../shared/types/api';
import {
  canAdvisorSpeak,
  markAdvisorSpoke,
  extractTopics,
  trackTopicMention,
  getRedundancyGuidance,
  cleanupExpiredInstructions,
} from '../game/conversation';
import {
  routeMessageToAdvisor,
  getParticipatingAdvisors,
  parseMentions,
} from './router';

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
 * Generate advisor response to a player question
 */
export async function generateAdvisorResponse(
  state: GameState,
  advisorId: AdvisorId,
  question: string
): Promise<string> {
  if (!GEMINI_API_KEY) {
    return getFallbackResponse(advisorId, question);
  }

  const advisor = state.advisors[advisorId];
  const prompt = buildAdvisorPrompt(state, advisor, question);

  try {
    const response = await callGemini(prompt);
    return response;
  } catch (error) {
    console.error('Gemini API error:', error);
    return getFallbackResponse(advisorId, question);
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

  const endpoint = `${GEMINI_API_BASE}/models/gemini-2.0-flash-exp:generateContent?key=${GEMINI_API_KEY}`;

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
  const interceptStatus = state.threatTracks[0]?.interceptStatus || 'none';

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
- Intercept status: ${interceptStatus}
- Public alerted: ${state.domestic.publicAlerted ? 'Yes' : 'No'}
- Attribution confidence: ${attributionSummary}

Your stance: ${advisor.stance}

The President asks: "${question}"

Respond in 1-3 sentences as ${advisor.name}. Be direct, urgent, and stay in character. Address them as "Sir" or "Mr. President". Do not make up information not in the situation briefing. Focus on your role's perspective.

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

  return `You are ${advisor.name}, ${advisor.role}, giving the President an urgent status update during a nuclear crisis.

Current Situation:
- Time to impact: ${timeRemaining}
- DEFCON: ${defcon}
- Your stance: ${advisor.stance}

Provide a brief (1-2 sentence) urgent update from your role's perspective. Be terse and professional. Address the President as "Sir" or "Mr. President".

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
 * Fallback responses when Gemini is unavailable
 */
function getFallbackResponse(advisorId: AdvisorId, _question: string): string {
  const responses: Record<AdvisorId, string> = {
    walker: `Sir, I'm monitoring all tactical channels. We're tracking the inbound object with maximum precision available.`,
    baerington: `Mr. President, we need more time to verify attribution before any irreversible action. This could be a mistake.`,
    brady: `Sir, every second we wait, we lose deterrence capability. We need to show strength or face catastrophic consequences.`,
    secdef: `Mr. President, we need to ensure continuity of government. Constitutional authority must be preserved regardless of the outcome.`,
    park: `Sir, I'm analyzing all SIGINT and cyber intelligence for attribution. The digital signatures are still inconclusive.`,
    counsel: `Mr. President, we must operate within the bounds of the War Powers Resolution. Any action requires proper legal justification.`,
    fema: `Sir, we need to focus on saving civilian lives. Emergency protocols should be activated immediately for the target area.`,
    foreign: `Mr. President, de-escalation is critical. International miscalculation could turn this into a global catastrophe.`,
  };

  return responses[advisorId] || 'Stand by, sir.';
}

/**
 * Fallback briefings when Gemini is unavailable
 */
function getFallbackBriefing(advisorId: AdvisorId, state: GameState): string {
  const timeRemaining = formatTime(state.clock.tMinusSeconds);
  const isCriticalTime = state.clock.tMinusSeconds < 300; // Only mention time if under 5 minutes

  const briefings: Record<AdvisorId, string> = {
    walker: isCriticalTime
      ? `Sir, T-minus ${timeRemaining}. Threat track still inbound.`
      : `Sir, threat track remains on inbound trajectory. No change in profile.`,
    baerington: isCriticalTime
      ? `Mr. President, ${timeRemaining} remaining. We still lack definitive attribution.`
      : `Mr. President, we still lack definitive attribution. More intelligence needed before any irreversible action.`,
    brady: isCriticalTime
      ? `Sir, ${timeRemaining} until impact. Nuclear posture at DEFCON ${state.usPosture.defcon.STRATCOM}.`
      : `Sir, nuclear posture at DEFCON ${state.usPosture.defcon.STRATCOM}. Standing by for orders.`,
    secdef: `Mr. President, continuity of government protocols are standing by and ready to execute.`,
    park: `Sir, attribution analysis ongoing. No conclusive digital evidence from SIGINT or cyber intelligence yet.`,
    counsel: `Mr. President, all actions must remain within constitutional and legal frameworks.`,
    fema: `Sir, Chicago area population is ${state.domestic.publicAlerted ? 'alerted' : 'unaware'}. Emergency response teams standing by.`,
    foreign: `Mr. President, foreign channels ${state.foreignPosture.Russia.hotlineStatus === 'contacted' ? 'are open' : 'remain available'} for de-escalation efforts.`,
  };

  return briefings[advisorId] || `Standing by, sir.`;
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

  const attributionData = state.threatTracks[0]?.confidenceLaunchOrigin || {};
  const attributionSummary = Object.entries(attributionData)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([country, conf]) => `${country} (${Math.round(conf * 100)}%)`)
    .join(', ');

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

  return `You are ${advisor.name}, ${advisor.role}, in a secure conference call with the President and other advisors during a nuclear crisis.

Current Situation:
- Time to impact: ${timeRemaining}
- DEFCON: ${defcon}
- Intercept status: ${interceptStatus}
- Attribution: ${attributionSummary || 'Unknown'}
- Public alerted: ${state.domestic.publicAlerted ? 'Yes' : 'No'}

Your personality: ${advisor.stance}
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

  const endpoint = `${GEMINI_API_BASE}/models/gemini-2.0-flash-exp:generateContent?key=${GEMINI_API_KEY}`;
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

  const endpoint = `${GEMINI_API_BASE}/models/gemini-2.0-flash-exp:generateContent?key=${GEMINI_API_KEY}`;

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
                enum: ['Russia', 'China', 'DPRK'],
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
    set_defcon: 'SET_DEFCON',
    warn_public: 'WARN_PUBLIC',
    evacuate_city: 'EVACUATE_CITY',
    conventional_strike: 'CONVENTIONAL_STRIKE',
    deploy_thaad: 'DEPLOY_THAAD',
    authorize_continuity: 'AUTHORIZE_CONTINUITY',
    consult_cabinet: 'CONSULT_CABINET',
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

  const responses: AdvisorResponse[] = [];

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
      lowerMessage.includes('korea'))
  ) {
    responses.push({
      advisorId: 'baerington',
      shouldRespond: true,
      message: `Mr. President, I can open the secure hotline immediately. We need to verify before any irreversible action.`,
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
      message: `Sir, attribution confidence remains uncertain. SIGINT and cyber forensics are ongoing. I'll brief you the moment we have conclusive data.`,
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
  onResponseReady?: (response: AdvisorResponse, conversationId: string) => Promise<void>
): Promise<{ responses: AdvisorResponse[]; detectedIntents: DetectedIntent[]; conversationId: string }> {
  if (!GEMINI_API_KEY) {
    return {
      responses: getFallbackMultiResponse(state, playerMessage),
      detectedIntents: [],
      conversationId: `conv_${Date.now()}`,
    };
  }

  // Start new conversation thread
  const conversationId = `conv_${Date.now()}`;
  const responses: AdvisorResponse[] = [];
  const MAX_TURNS = 4;

  // Detect player intent for order execution
  const detectedIntents = await detectPlayerIntent(playerMessage, state);

  // Determine participating advisors
  const mentions = parseMentions(playerMessage);
  const participatingAdvisors = getParticipatingAdvisors(playerMessage, state);

  console.log(`[SEQUENTIAL] Conversation ${conversationId} started`);
  console.log(`[SEQUENTIAL] @Mentions:`, mentions);
  console.log(`[SEQUENTIAL] Participating:`, participatingAdvisors);

  // If @mentions exist, only they can speak (exclusive mode)
  const eligibleAdvisors = mentions.length > 0 ? mentions : participatingAdvisors;

  // Route to determine primary speaker (only if no @mentions)
  let primarySpeaker: AdvisorId;
  if (mentions.length > 0) {
    primarySpeaker = mentions[0];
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

  const attributionData = state.threatTracks[0]?.confidenceLaunchOrigin || {};
  const attributionSummary = Object.entries(attributionData)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([country, conf]) => `${country} (${Math.round(conf * 100)}%)`)
    .join(', ');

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

  return `You are ${advisor.name}, ${advisor.role}, in a secure conference call with the President and other advisors during a nuclear crisis.

Current Situation:
- Time to impact: ${timeRemaining}
- DEFCON: ${defcon}
- Intercept status: ${interceptStatus}
- Attribution: ${attributionSummary || 'Unknown'}
- Public alerted: ${state.domestic.publicAlerted ? 'Yes' : 'No'}

Your personality: ${advisor.stance}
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

Format your response as JSON:
{
  "shouldRespond": true/false,
  "reasoning": "Brief internal reasoning",
  "message": "Your response as ${advisor.name} (if shouldRespond is true)"
}

If shouldRespond is false, you can omit the message field.`;
}

