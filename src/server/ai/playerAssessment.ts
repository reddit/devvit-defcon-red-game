/**
 * Player performance assessment - analyzes player behavior and generates snarky assessment
 */

import { GameState } from '../../shared/types/api';

interface PlayerStats {
  commandCount: number;
  questionCount: number;
  broCount: number;
  yoCount: number;
}

/**
 * Analyze player messages and calculate stats
 */
export function calculatePlayerStats(playerMessages: string[]): PlayerStats {
  let commandCount = 0;
  let questionCount = 0;
  let broCount = 0;
  let yoCount = 0;

  for (const msg of playerMessages) {
    const lowerMsg = msg.toLowerCase();

    // Count commands (starts with /)
    if (msg.trim().startsWith('/')) {
      commandCount++;
    }

    // Count questions (contains ?)
    if (msg.includes('?')) {
      questionCount++;
    }

    // Count "bro" usage
    const broMatches = lowerMsg.match(/\bbro\b/g);
    if (broMatches) {
      broCount += broMatches.length;
    }

    // Count "yo" usage
    const yoMatches = lowerMsg.match(/\byo\b/g);
    if (yoMatches) {
      yoCount += yoMatches.length;
    }
  }

  return {
    commandCount,
    questionCount,
    broCount,
    yoCount,
  };
}

/**
 * Generate snarky AI assessment of player leadership
 * Returns: { leadershipStyle: string, assessment: string }
 */
export async function generatePlayerAssessment(
  apiKey: string | undefined,
  fetchFn: typeof fetch,
  state: GameState,
  stats: PlayerStats
): Promise<{ leadershipStyle: string; assessment: string }> {
  if (!apiKey) {
    console.log('[ASSESSMENT] No API key provided, using fallback');
    return getFallbackAssessment(state, stats);
  }

  const outcome = state.outcome!;
  const totalMessages = state.playerMessages?.length || 0;

  const prompt = `You are a snarky, slightly trolly military historian analyzing a president's performance during a nuclear crisis. Be honest, witty, and a little mean - but funny.

CRISIS OUTCOME:
- Chicago: ${outcome.chicagoOutcome}
- Retaliation: ${outcome.retaliationType}
- Global War: ${outcome.globalWar ? 'YES' : 'NO'}
- Removed from power: ${outcome.removedFromPower ? 'YES' : 'NO'}

PLAYER STATS:
- Total messages: ${totalMessages}
- Commands issued: ${stats.commandCount}
- Questions asked: ${stats.questionCount}
- Times said "bro": ${stats.broCount}
- Times said "yo": ${stats.yoCount}

Your response must be in this EXACT format (two lines):
STYLE: [A 2-4 word moniker describing their leadership style]
ASSESSMENT: [1-2 sentence snarky assessment - be CONCISE]

Style examples: "Fraternity House Commander", "Analysis Paralysis", "Decisive Strategist", "Reluctant Leader", "Reckless Commander", "Cautious Diplomat"

Assessment examples:
- "Addressing your cabinet as 'bro' during nuclear Armageddon is certainly a choice."
- "The Situation Room isn't a college seminar - decisions beat debate."
- "Chicago would still be standing if you'd been more decisive."

Remember: Start line 1 with "STYLE:" and line 2 with "ASSESSMENT:". Keep assessment to 1-2 sentences MAX. Be snarky but concise. No emojis.`;

  try {
    console.log('[ASSESSMENT] Calling Gemini API for player assessment...');

    // Use the same URL pattern as other Gemini calls (API key in URL)
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${apiKey}`;

    const response = await fetchFn(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.9,
          maxOutputTokens: 150,
        },
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error('[ASSESSMENT] API error:', response.status, errorText);
      return getFallbackAssessment(state, stats);
    }

    const data = await response.json();
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();

    console.log('[ASSESSMENT] Raw response:', text?.slice(0, 200));

    if (text) {
      // Parse the response format: "STYLE: ...\nASSESSMENT: ..."
      const styleMatch = text.match(/STYLE:\s*(.+)/i);
      const assessmentMatch = text.match(/ASSESSMENT:\s*(.+)/is);

      if (styleMatch && assessmentMatch) {
        console.log('[ASSESSMENT] Successfully parsed AI response');
        return {
          leadershipStyle: styleMatch[1].trim(),
          assessment: assessmentMatch[1].trim(),
        };
      }

      // Fallback: if format is wrong, use the whole text as assessment
      console.warn('[ASSESSMENT] Response not in expected format, using raw text');
      return {
        leadershipStyle: 'Unpredictable Leader',
        assessment: text.slice(0, 200), // Limit length
      };
    }

    console.error('[ASSESSMENT] No text in response, candidates:', JSON.stringify(data.candidates));
    return getFallbackAssessment(state, stats);
  } catch (error) {
    console.error('[ASSESSMENT] Error generating assessment:', error);
    return getFallbackAssessment(state, stats);
  }
}

/**
 * Fallback assessment if AI fails
 */
function getFallbackAssessment(state: GameState, stats: PlayerStats): { leadershipStyle: string; assessment: string } {
  const outcome = state.outcome!;
  const totalMessages = state.playerMessages?.length || 0;

  // Determine leadership style based on behavior
  let leadershipStyle = 'Uncertain Leader';

  if (outcome.globalWar) {
    leadershipStyle = 'Apocalypse Architect';
  } else if (stats.broCount > 3 || stats.yoCount > 2) {
    leadershipStyle = 'Fraternity House Commander';
  } else if (stats.questionCount > totalMessages * 0.7) {
    leadershipStyle = 'Analysis Paralysis';
  } else if (stats.commandCount < 3) {
    leadershipStyle = 'Reluctant Leader';
  } else if (outcome.chicagoOutcome === 'safe') {
    leadershipStyle = 'Crisis Manager';
  } else if (outcome.chicagoOutcome === 'nuclear_detonation') {
    leadershipStyle = 'Tragic Commander';
  }

  // Build assessment based on outcome and stats
  const parts: string[] = [];

  if (outcome.globalWar) {
    parts.push("Well, you managed to end human civilization. That's certainly one way to make history.");
  } else if (outcome.chicagoOutcome === 'safe') {
    parts.push('Chicago survived, so I guess you did something right.');
  } else if (outcome.chicagoOutcome === 'nuclear_detonation') {
    parts.push('Chicago is now a crater. The survivors will be writing about this decision for generations.');
  }

  if (stats.broCount > 3) {
    parts.push(`Calling your advisors "bro" ${stats.broCount} times during a nuclear crisis is certainly a leadership style.`);
  } else if (stats.yoCount > 2) {
    parts.push('Starting commands with "yo" adds a certain... informal flair to nuclear brinkmanship.');
  } else if (totalMessages < 5) {
    parts.push("The strong, silent type. Too bad silence doesn't intercept ICBMs.");
  } else if (stats.questionCount > totalMessages * 0.7) {
    parts.push('You asked a lot of questions. Maybe too many. Sometimes you need to decide, not debate.');
  } else if (stats.commandCount < 3) {
    parts.push('You have the authority to issue commands. Maybe try using it next time.');
  }

  return {
    leadershipStyle,
    assessment: parts.join(' '),
  };
}
