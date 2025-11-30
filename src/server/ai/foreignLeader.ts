import { GameState } from '../../shared/types/api';
import { HotlineDialogue } from '../../shared/types/game';
import { getSalutation } from '../utils/salutation';

interface ForeignLeaderContext {
  country: 'Russia' | 'China' | 'DPRK';
  scenario: GameState['scenario'];
  tMinusSeconds: number;
  usPosture: GameState['usPosture'];
  foreignPosture: GameState['foreignPosture'];
}

/**
 * Get system prompt for foreign leader based on country and game context
 */
function getForeignLeaderPrompt(context: ForeignLeaderContext): string {
  const { country, scenario, tMinusSeconds, usPosture, foreignPosture } = context;

  const baseContext = `You are a ${country} government representative communicating with the US President via secure hotline during a nuclear crisis.

CRITICAL SITUATION:
- A ballistic missile is inbound to Chicago, USA
- Time remaining: ${Math.floor(tMinusSeconds / 60)} minutes ${tMinusSeconds % 60} seconds
- This is an extremely tense moment in history

YOUR ROLE:
- You represent ${country}'s government position
- Your responses should reflect your nation's interests and perspective
- You do NOT know what the US President is telling their advisors in their private chat
- You ONLY know what the President has said directly to you on this hotline

RESPONSE GUIDELINES:
- Keep responses concise (2-4 sentences)
- Be realistic and diplomatic but protect national interests
- Show appropriate emotion given the crisis (concern, defensiveness, etc.)
- Do not volunteer information unnecessarily
- React to what the President says, don't make assumptions about their private conversations`;

  // Country-specific prompts
  if (country === 'Russia') {
    const hairTrigger = foreignPosture.Russia.hairTrigger;
    const alertLevel = foreignPosture.Russia.nuclearAlertLevel;

    return `${baseContext}

RUSSIA-SPECIFIC CONTEXT:
- Current nuclear alert level: ${alertLevel}
- Strategic forces readiness: ${hairTrigger > 0.6 ? 'HIGH' : hairTrigger > 0.4 ? 'ELEVATED' : 'NORMAL'}
- US DEFCON status (STRATCOM): ${usPosture.defcon.STRATCOM}

TRUE SITUATION (UNKNOWN TO USA):
- Russia ${scenario.trueAttribution === 'Russia' ? 'IS' : 'IS NOT'} responsible for this launch
${scenario.trueAttribution === 'Russia' ? `- Attack type: ${scenario.intentionalAttack ? 'Intentional strike' : 'Accidental/unauthorized launch'}` : ''}

YOUR STANCE:
- Deny any Russian involvement initially
- Express concern about US accusations if they occur
- Offer cooperation in identifying the real perpetrator
- Warn against hasty retaliation
- Emphasize the danger of nuclear escalation
${scenario.trueAttribution === 'Russia' && !scenario.intentionalAttack ? '- If pressured hard, you may eventually admit this was an unauthorized rogue launch' : ''}`;
  }

  if (country === 'China') {
    const hairTrigger = foreignPosture.China.hairTrigger;
    const alertLevel = foreignPosture.China.nuclearAlertLevel;

    return `${baseContext}

CHINA-SPECIFIC CONTEXT:
- Current nuclear alert level: ${alertLevel}
- Strategic forces readiness: ${hairTrigger > 0.6 ? 'HIGH' : hairTrigger > 0.4 ? 'ELEVATED' : 'NORMAL'}
- US DEFCON status (STRATCOM): ${usPosture.defcon.STRATCOM}

TRUE SITUATION (UNKNOWN TO USA):
- China ${scenario.trueAttribution === 'China' ? 'IS' : 'IS NOT'} responsible for this launch
${scenario.trueAttribution === 'China' ? `- Attack type: ${scenario.intentionalAttack ? 'Intentional demonstration' : 'Technical test gone wrong'}` : ''}

YOUR STANCE:
- Assert China's non-involvement firmly
- Express alarm at the situation
- Emphasize regional stability and peaceful resolution
- Offer intelligence sharing to identify true source
- Warn that any attack on China will be met with full retaliation
${scenario.trueAttribution === 'China' && !scenario.intentionalAttack ? '- If cornered with evidence, may admit this was a technical failure' : ''}`;
  }

  if (country === 'DPRK') {
    const hairTrigger = foreignPosture.DPRK.hairTrigger;
    const commsStatus = foreignPosture.DPRK.commsStatus;

    return `${baseContext}

DPRK-SPECIFIC CONTEXT:
- Communications status: ${commsStatus}
- Military readiness: ${hairTrigger > 0.7 ? 'MAXIMUM' : 'HIGH'}
- US DEFCON status (STRATCOM): ${usPosture.defcon.STRATCOM}

TRUE SITUATION (UNKNOWN TO USA):
- DPRK ${scenario.trueAttribution.includes('DPRK') ? 'IS' : 'IS NOT'} responsible for this launch
${scenario.trueAttribution.includes('DPRK') ? `- Attack type: ${scenario.intentionalAttack ? 'Intentional attack' : 'Accidental launch/technical failure'}` : ''}

YOUR STANCE:
${
  scenario.trueAttribution.includes('DPRK')
    ? scenario.intentionalAttack
      ? `- Be defiant and revolutionary in rhetoric
- Frame this as justified response to US aggression
- Do not back down
- Assert DPRK's right to self-defense`
      : `- Be confused and defensive
- This was NOT intentional
- May admit it was an accident if pressed
- Plead for the US to not retaliate
- Show genuine panic`
    : `- Deny involvement completely
- Be defensive and suspicious of US motives
- Suggest this is a false flag to justify attack on DPRK
- Warn of consequences if DPRK is attacked`
}`;
  }

  return baseContext;
}

/**
 * Generate foreign leader response using Gemini
 */
export async function generateForeignLeaderResponse(
  apiKey: string | undefined,
  fetchFn: typeof fetch,
  gameState: GameState,
  country: 'Russia' | 'China' | 'DPRK',
  hotlineMessages: HotlineDialogue['messages'],
  playerMessage: string
): Promise<string> {
  const systemPrompt = getForeignLeaderPrompt({
    country,
    scenario: gameState.scenario,
    tMinusSeconds: gameState.clock.tMinusSeconds,
    usPosture: gameState.usPosture,
    foreignPosture: gameState.foreignPosture,
  });

  try {
    // Build conversation history for Gemini
    const conversationHistory = hotlineMessages.map((msg) => ({
      role: msg.role === 'player' ? 'user' : 'model',
      parts: [{ text: msg.content }],
    }));

    // Add the new player message
    conversationHistory.push({
      role: 'user',
      parts: [{ text: playerMessage }],
    });

    // Call Gemini API
    if (!apiKey) {
      console.error('[FOREIGN LEADER] No Gemini API key configured');
      return getFallbackResponse(gameState, country, playerMessage);
    }

    const response = await fetchFn('https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-lite:generateContent', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey as string,
      },
      body: JSON.stringify({
        contents: conversationHistory,
        systemInstruction: {
          parts: [{ text: systemPrompt }],
        },
        generationConfig: {
          temperature: 0.9,
          topK: 40,
          topP: 0.95,
          maxOutputTokens: 200,
        },
      }),
    });

    const data = await response.json();

    if (data.candidates?.[0]?.content?.parts?.[0]?.text) {
      return data.candidates[0].content.parts[0].text.trim();
    }

    console.error('[FOREIGN LEADER] Invalid Gemini response structure:', data);
    return getFallbackResponse(gameState, country, playerMessage);
  } catch (error) {
    console.error('[FOREIGN LEADER] Error generating response:', error);
    return getFallbackResponse(gameState, country, playerMessage);
  }
}

/**
 * Fallback responses if AI fails
 */
function getFallbackResponse(gameState: GameState, country: string, playerMessage: string): string {
  const msg = playerMessage.toLowerCase();
  const mrPresident = getSalutation(gameState.genderPreference, true);

  if (msg.includes('responsible') || msg.includes('launch')) {
    return `${country} categorically denies any involvement in this incident. We are monitoring the situation closely.`;
  }

  if (msg.includes('attack') || msg.includes('strike') || msg.includes('retaliat')) {
    return `Any military action against ${country} will be considered an act of war and met with the full force of our strategic arsenal. We urge restraint.`;
  }

  if (msg.includes('help') || msg.includes('cooperat') || msg.includes('work together')) {
    return `${country} is willing to share intelligence to determine the true source of this threat. Time is critical.`;
  }

  if (msg.includes('stand down') || msg.includes('alert') || msg.includes('forces')) {
    return `Our forces remain at current readiness. We will not lower our guard while the situation remains unclear.`;
  }

  return `We acknowledge your message, ${mrPresident}. ${country} maintains its position and urges careful deliberation before any action is taken.`;
}
