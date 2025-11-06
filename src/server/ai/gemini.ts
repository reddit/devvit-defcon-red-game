/**
 * Gemini AI client for generating advisor responses
 */

import { GameState, AdvisorId } from '../../shared/types/api';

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
