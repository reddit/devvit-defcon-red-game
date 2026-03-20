import { GameState } from '../../shared/types/api';
import { HotlineDialogue, HotlineCountry } from '../../shared/types/game';
import { getSalutation } from '../utils/salutation';

interface ForeignLeaderContext {
  country: HotlineCountry;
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
- If asked for options, provide concrete actionable options, not generic platitudes
- React to what the President says, don't make assumptions about their private conversations`;

  // Country-specific prompts
  if (country === 'Russia') {
    const hairTrigger = foreignPosture.Russia.hairTrigger ?? 0.5;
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
    const hairTrigger = foreignPosture.China.hairTrigger ?? 0.5;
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
    const hairTrigger = foreignPosture.DPRK.hairTrigger ?? 0.7;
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

  if (country === 'Iran') {
    const hairTrigger = foreignPosture.Iran?.hairTrigger || 0.5;

    return `${baseContext}

IRAN-SPECIFIC CONTEXT:
- Military readiness: ${hairTrigger > 0.7 ? 'MAXIMUM' : hairTrigger > 0.5 ? 'HIGH' : 'ELEVATED'}
- US DEFCON status (STRATCOM): ${usPosture.defcon.STRATCOM}
- Regional tensions: CRITICAL - Iran has promised retaliation for US actions

TRUE SITUATION (UNKNOWN TO USA):
- Iran ${scenario.trueAttribution === 'Iran' ? 'IS' : 'IS NOT'} responsible for this launch
${scenario.trueAttribution === 'Iran' ? `- Attack type: ${scenario.intentionalAttack ? 'Deliberate strategic strike - this is RETALIATION' : 'Technical failure during test'}` : ''}

YOUR STANCE:
${
  scenario.trueAttribution === 'Iran'
    ? scenario.intentionalAttack
      ? `- Be DEFIANT and UNAPOLOGETIC - this is righteous retaliation
- The Supreme Leader warned of consequences and now they come
- Frame this as justice for American crimes against Iran and the Muslim world
- Do NOT back down or show weakness
- Make clear that any US response will be met with total war
- Be aggressive but not irrational - you believe in your cause
- Reference specific US aggressions (sanctions, assassinations, military threats)
- You are willing to accept martyrdom for the Islamic Republic`
      : `- This was a technical accident during a test
- Express alarm and concern
- Plead for time to investigate
- Offer immediate de-escalation
- Show genuine panic at the situation`
    : `- Deny any Iranian involvement
- Express suspicion this is a US/Israeli false flag operation
- Warn that any attack on Iran will bring catastrophic consequences
- Be defensive but firm`
}`;
  }

  if (country === 'NATO') {
    return `${baseContext}

NATO-SPECIFIC CONTEXT:
- Alliance is in emergency consultative mode
- Priority: support US defense while preventing uncontrolled escalation
- US DEFCON status (STRATCOM): ${usPosture.defcon.STRATCOM}

YOUR STANCE:
- Treat this as crisis coordination, not an adversarial exchange
- Offer concrete alliance options when asked (ISR sharing, missile defense integration, maritime posture, public messaging)
- If asked about strike coordination, give clear conditions: target verification, legal basis, shared rules, and direct communication lines
- Encourage synchronized signaling to avoid accidental nuclear escalation`;
  }

  if (['UK', 'Canada', 'Australia', 'NewZealand', 'France'].includes(country)) {
    return `${baseContext}

ALLY-SPECIFIC CONTEXT (${country}):
- You are a close US partner in emergency consultations
- Priority: support US defensive actions while containing escalation
- US DEFCON status (STRATCOM): ${usPosture.defcon.STRATCOM}

YOUR STANCE:
- Provide practical support options when asked: intelligence sharing, basing access, naval/air support, and coordinated messaging
- If asked about strike coordination, give concrete requirements (timing, shared rules, legal framing, command channels)
- Prefer a slower, verified coalition sequence over impulsive action, but do not refuse cooperation by default
- Keep responses operationally specific`;
  }

  if (['Japan', 'SouthKorea', 'Israel'].includes(country)) {
    return `${baseContext}

REGIONAL PARTNER CONTEXT (${country}):
- You are a high-readiness regional partner with direct exposure to escalation risk
- Priority: stabilize the theater while avoiding wider war
- US DEFCON status (STRATCOM): ${usPosture.defcon.STRATCOM}

YOUR STANCE:
- Offer concrete military/intelligence coordination options when asked
- For strike discussions, explain feasibility, timing, and escalation pathways clearly
- Emphasize direct communication channels and likely consequences, not vague reassurance
- Remain cooperative with US leadership while protecting your regional security interests`;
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
  country: HotlineCountry,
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

    const data = (await response.json()) as {
      candidates?: Array<{
        content?: {
          parts?: Array<{ text?: string }>;
        };
      }>;
    };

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
  const isAlly = ['UK', 'Canada', 'Australia', 'NewZealand', 'France', 'NATO', 'Israel', 'Japan', 'SouthKorea'].includes(
    country
  );

  if (msg.includes('responsible') || msg.includes('launch')) {
    if (isAlly) {
      return `${country} has no indication this launch originated from allied forces. We are sharing ISR and command-channel data now.`;
    }
    return `${country} categorically denies any involvement in this incident. We are monitoring the situation closely.`;
  }

  if (msg.includes('attack') || msg.includes('strike') || msg.includes('retaliat')) {
    if (isAlly) {
      return `${country} can coordinate a conventional support package if requested, but we need target verification, shared rules, and direct communication channels before execution.`;
    }
    return `Any military action against ${country} will be considered an act of war and met with the full force of our strategic arsenal. We urge restraint.`;
  }

  if (msg.includes('help') || msg.includes('cooperat') || msg.includes('work together')) {
    if (isAlly) {
      return `${country} is prepared to coordinate immediately - intelligence fusion, maritime posture, and public messaging can be synchronized on your signal.`;
    }
    return `${country} is willing to share intelligence to determine the true source of this threat. Time is critical.`;
  }

  if (msg.includes('stand down') || msg.includes('alert') || msg.includes('forces')) {
    if (isAlly) {
      return `${country} will adjust readiness in coordination with US command channels. We recommend a phased posture change tied to verified threat updates.`;
    }
    return `Our forces remain at current readiness. We will not lower our guard while the situation remains unclear.`;
  }

  return `We acknowledge your message, ${mrPresident}. ${country} maintains its position and urges careful deliberation before any action is taken.`;
}
