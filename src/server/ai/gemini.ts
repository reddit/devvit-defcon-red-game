/**
 * Gemini AI client for generating advisor responses
 */

import { GameState, AdvisorId, ChatMessage, Order, OrderType } from '../../shared/types/api';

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
  };

  return responses[advisorId] || 'Stand by, sir.';
}

/**
 * Fallback briefings when Gemini is unavailable
 */
function getFallbackBriefing(advisorId: AdvisorId, state: GameState): string {
  const timeRemaining = formatTime(state.clock.tMinusSeconds);

  const briefings: Record<AdvisorId, string> = {
    walker: `Sir, T-minus ${timeRemaining} to projected impact. Threat track still inbound.`,
    baerington: `Mr. President, ${timeRemaining} remaining. We still lack definitive attribution.`,
    brady: `Sir, ${timeRemaining} until impact. Nuclear posture at DEFCON ${state.usPosture.defcon.STRATCOM}.`,
  };

  return briefings[advisorId] || `T-minus ${timeRemaining}.`;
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

  const advisorIds: AdvisorId[] = ['walker', 'baerington', 'brady'];
  const recentMessages = getRecentMessages(state.messages, 10);

  // Detect player intent for order execution
  const detectedIntents = await detectPlayerIntent(playerMessage, state);

  // Generate response from each advisor independently (parallel calls)
  const responsePromises = advisorIds.map(async (advisorId) => {
    const advisor = state.advisors[advisorId];
    if (!advisor.alive) {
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

  return { responses, detectedIntents };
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

  // Format conversation history
  const conversationHistory = recentMessages
    .slice(-6)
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

DECISION: Should you respond to this message?
- Respond if: You're directly addressed, this is critical to your role, you disagree with another advisor, or you have urgent new information
- DON'T respond if: Someone else already covered it adequately, it's not relevant to your role, or you have nothing to add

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
          description: 'Authorize nuclear retaliation strike',
          parameters: {
            type: 'object',
            properties: {
              target: {
                type: 'string',
                description: 'Target country for retaliation',
              },
            },
            required: ['target'],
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
      ],
    },
  ];

  try {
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

    if (!response.ok) {
      return [];
    }

    const data = (await response.json()) as any;
    const functionCalls = data.candidates?.[0]?.content?.parts?.filter((p: any) => p.functionCall) || [];

    return functionCalls.map((fc: any) => ({
      orderType: convertFunctionToOrderType(fc.functionCall.name),
      params: fc.functionCall.args || {},
      confidence: 0.8,
    }));
  } catch (error) {
    console.error('Error detecting intent:', error);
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

  // Walker responds to tactical questions
  if (
    lowerMessage.includes('track') ||
    lowerMessage.includes('intercept') ||
    lowerMessage.includes('status')
  ) {
    responses.push({
      advisorId: 'walker',
      shouldRespond: true,
      message: `Sir, ${timeRemaining} to impact. Tracking systems nominal. Standing by for your orders.`,
    });
  }

  // Brady responds to military/retaliation questions
  if (
    lowerMessage.includes('strike') ||
    lowerMessage.includes('retaliate') ||
    lowerMessage.includes('launch')
  ) {
    responses.push({
      advisorId: 'brady',
      shouldRespond: true,
      message: `Sir, STRATCOM is at DEFCON ${state.usPosture.defcon.STRATCOM}. Nuclear forces are ready. Your call, Mr. President.`,
    });
  }

  // Baerington responds to diplomatic questions
  if (
    lowerMessage.includes('china') ||
    lowerMessage.includes('russia') ||
    lowerMessage.includes('hotline') ||
    lowerMessage.includes('diplomatic')
  ) {
    responses.push({
      advisorId: 'baerington',
      shouldRespond: true,
      message: `Mr. President, I can open the secure hotline immediately. We need to verify before any irreversible action.`,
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
