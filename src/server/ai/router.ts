/**
 * Intelligent routing system for advisor conversation flow
 * Determines who should speak based on message content and context
 */

import { GameState, AdvisorId } from '../../shared/types/game';

/**
 * Parse @mentions from player message
 * Returns array of mentioned advisor IDs
 */
export function parseMentions(message: string): AdvisorId[] {
  const mentions: AdvisorId[] = [];
  const lowerMessage = message.toLowerCase();

  // Map of mention patterns to advisor IDs
  const mentionPatterns: Record<string, AdvisorId> = {
    '@walker': 'walker',
    '@olivia': 'walker',
    '@captain': 'walker',
    '@baerington': 'baerington',
    '@jake': 'baerington',
    '@brady': 'brady',
    '@general': 'brady',
    '@anthony': 'brady',
    '@secdef': 'secdef',
    '@hayes': 'secdef',
    '@raymond': 'secdef',
    '@secretary': 'secdef',
    '@park': 'park',
    '@anna': 'park',
    '@cyber': 'park',
    '@counsel': 'counsel',
    '@chen': 'counsel',
    '@michael': 'counsel',
    '@lawyer': 'counsel',
    '@fema': 'fema',
    '@martinez': 'fema',
    '@sarah': 'fema',
    '@foreign': 'foreign',
  };

  for (const [pattern, advisorId] of Object.entries(mentionPatterns)) {
    if (lowerMessage.includes(pattern)) {
      if (!mentions.includes(advisorId)) {
        mentions.push(advisorId);
      }
    }
  }

  return mentions;
}

/**
 * Detect role keywords and suggest relevant advisors
 * Returns array of suggested advisor IDs based on role keywords
 */
export function detectRoleKeywords(message: string): AdvisorId[] {
  const suggestions: AdvisorId[] = [];
  const lowerMessage = message.toLowerCase();

  // Military/tactical keywords → Brady (STRATCOM)
  if (
    lowerMessage.match(/\b(military|stratcom|nuclear|bomber|icbm|missile|strike|retaliat|attack|defense|tactical)\b/)
  ) {
    suggestions.push('brady');
  }

  // Watch officer/tracking keywords → Walker
  if (
    lowerMessage.match(/\b(track|radar|satellite|norad|sensor|trajectory|eta|time|inbound|detect)\b/)
  ) {
    suggestions.push('walker');
  }

  // Diplomatic/foreign policy → Baerington
  if (
    lowerMessage.match(/\b(diplomatic|russia|china|moscow|beijing|hotline|embassy|foreign|international|ally)\b/)
  ) {
    suggestions.push('baerington');
  }

  // Continuity/government → SecDef
  if (
    lowerMessage.match(/\b(continuity|cabinet|succession|government|bunker|relocate|cog|protocol)\b/)
  ) {
    suggestions.push('secdef');
  }

  // Cyber/attribution → Park
  if (
    lowerMessage.match(/\b(cyber|hack|attribution|sigint|forensic|evidence|digital|intel|analysis)\b/)
  ) {
    suggestions.push('park');
  }

  // Legal/constitutional → Counsel
  if (
    lowerMessage.match(/\b(legal|law|constitutional|authority|power|authorization|lawyer)\b/)
  ) {
    suggestions.push('counsel');
  }

  // Civilian/evacuation → FEMA
  if (
    lowerMessage.match(/\b(civilian|evacuate|evacuation|chicago|population|warning|alert|casualties|emergency)\b/)
  ) {
    suggestions.push('fema');
  }

  return suggestions;
}

/**
 * Route message to determine primary speaker
 * Uses AI to analyze intent and select best advisor
 */
export async function routeMessageToAdvisor(
  message: string,
  state: GameState,
  geminiApiKey?: string
): Promise<AdvisorId> {
  // Check for explicit @mentions first
  const mentions = parseMentions(message);
  if (mentions.length > 0) {
    return mentions[0]; // Return first mentioned advisor
  }

  // Use role keyword detection as fallback
  const keywordSuggestions = detectRoleKeywords(message);
  if (keywordSuggestions.length > 0) {
    return keywordSuggestions[0];
  }

  // If no keywords match, use AI routing (if available)
  if (geminiApiKey) {
    try {
      const routed = await routeWithAI(message, state, geminiApiKey);
      return routed;
    } catch (error) {
      console.error('AI routing failed:', error);
    }
  }

  // Final fallback: default to Walker (situation room watch officer)
  return 'walker';
}

/**
 * Use AI to route message to best advisor
 */
async function routeWithAI(
  message: string,
  state: GameState,
  apiKey: string
): Promise<AdvisorId> {
  const timeRemaining = Math.floor(state.clock.tMinusSeconds / 60);
  const defcon = state.usPosture.defcon.STRATCOM;

  const prompt = `You are routing a message from the President to the most appropriate advisor during a nuclear crisis.

Current situation:
- Time to impact: ${timeRemaining} minutes
- DEFCON: ${defcon}
- Threat status: ${state.threatTracks[0]?.description || 'Unknown'}

Available advisors:
- walker: Situation Room Watch Officer (tracking, sensors, tactical updates)
- brady: STRATCOM Commander (military response, nuclear forces)
- baerington: Deputy National Security Advisor (diplomacy, foreign policy)
- secdef: Secretary of Defense (continuity, government operations)
- park: Cyber Intelligence Director (attribution, cyber analysis)
- counsel: White House Counsel (legal authority, constitutional issues)
- fema: FEMA Administrator (civilian safety, evacuation)

President's message: "${message}"

Which advisor is best suited to answer this question? Consider:
1. Topic expertise
2. Urgency of the situation
3. Who would naturally speak in this context

Respond with JSON:
{
  "advisor": "advisor_id",
  "reasoning": "Brief explanation"
}`;

  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash-exp:generateContent?key=${apiKey}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.3,
          response_mime_type: 'application/json',
        },
      }),
    }
  );

  const data = await response.json();
  const text = data.candidates?.[0]?.content?.parts?.[0]?.text;

  if (text) {
    const parsed = JSON.parse(text);
    console.log(`[ROUTING] AI selected ${parsed.advisor}: ${parsed.reasoning}`);
    return parsed.advisor as AdvisorId;
  }

  return 'walker'; // Fallback
}

/**
 * Get all advisors who should participate (for @mentions or continuous flow)
 */
export function getParticipatingAdvisors(
  message: string,
  state: GameState
): AdvisorId[] {
  const mentions = parseMentions(message);

  // If @mentions present, ONLY those advisors participate
  if (mentions.length > 0) {
    return mentions.filter((id) => state.advisors[id].inMeeting && state.advisors[id].alive);
  }

  // Otherwise, all advisors in meeting can participate
  return (Object.keys(state.advisors) as AdvisorId[]).filter(
    (id) => state.advisors[id].inMeeting && state.advisors[id].alive
  );
}
