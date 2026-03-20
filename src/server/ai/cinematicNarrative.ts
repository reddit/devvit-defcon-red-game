/**
 * AI-generated cinematic narrative - generates personalized timeline based on player actions
 */

import { GameState, GameOutcome } from '../../shared/types/api';

interface TimelineEntry {
  title: string;
  description: string;
  period: 'next_day' | 'one_week' | 'one_month' | 'one_year' | 'five_years';
}

/**
 * Generate personalized cinematic timeline using AI
 * Includes context about player's actual messages and decisions
 */
export async function generateCinematicTimeline(
  apiKey: string | undefined,
  fetchFn: typeof fetch,
  state: GameState,
  outcome: GameOutcome
): Promise<TimelineEntry[]> {
  if (!apiKey) {
    console.warn('[CINEMATIC] No API key, using fallback timeline');
    return getFallbackTimeline(outcome);
  }

  // Extract key player messages (last 15 messages or commands)
  const playerMessages = state.playerMessages || [];
  const recentMessages = playerMessages.slice(-15);

  // Build comprehensive context
  const prompt = `You are a dramatic narrator writing the aftermath of a nuclear crisis. Write realistic, compelling narratives for 5 time periods after the crisis.

CRISIS OUTCOME:
- Chicago: ${outcome.chicagoOutcome}
- Retaliation authorized: ${outcome.retaliationType}
- Global thermonuclear war: ${outcome.globalWar ? 'YES' : 'NO'}
- Threat was: ${outcome.threatType || 'real'}
- Resolution method: ${outcome.resolutionMethod || 'unknown'}
- President removed from power: ${outcome.removedFromPower ? 'YES' : 'NO'}

PRESIDENT'S ACTIONS:
${recentMessages.length > 0 ? recentMessages.map((msg, i) => `${i + 1}. "${msg}"`).join('\n') : 'No messages recorded'}

KEY DECISIONS:
- Commands issued: ${outcome.playerStats?.commandCount || 0}
- Questions asked: ${outcome.playerStats?.questionCount || 0}
- Leadership style: ${outcome.playerStats?.leadershipStyle || 'Unknown'}

Write 5 timeline entries in this EXACT format:

NEXT DAY:
[1-2 concise sentences about immediate aftermath. Reference specific actions if relevant. Be vivid and direct.]

ONE WEEK:
[1-2 concise sentences about developments one week later. Show key consequences.]

ONE MONTH:
[1-2 concise sentences about the situation one month later. Political fallout or rebuilding.]

ONE YEAR:
[1-2 concise sentences about long-term impacts. Historical perspective.]

FIVE YEARS:
[1-2 concise sentences about ultimate legacy and consequences. Final judgment.]

IMPORTANT:
- Keep each entry to 1-2 sentences MAXIMUM - be concise
- Reference specific actions when relevant (intercept, hotline, retaliation)
- Vary tone based on outcome (hopeful for success, grim for catastrophe)
- Be realistic and direct, not melodramatic
- Use second person ("you", "your") for the president
- Do NOT use emojis or special characters

Start each section with the exact headers shown above (NEXT DAY:, ONE WEEK:, etc.)`;

  try {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${apiKey}`;

    const response = await fetchFn(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.8,
          maxOutputTokens: 600,
        },
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error('[CINEMATIC] API error:', response.status, errorText);
      return getFallbackTimeline(outcome);
    }

    const data = await response.json() as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();

    if (text) {
      console.log('[CINEMATIC] AI response received, parsing...');
      const timeline = parseTimelineResponse(text);

      if (timeline.length === 5) {
        console.log('[CINEMATIC] Successfully generated 5 timeline entries');
        return timeline;
      } else {
        console.warn('[CINEMATIC] Parsed timeline incomplete, using fallback');
        return getFallbackTimeline(outcome);
      }
    }

    console.error('[CINEMATIC] No text in AI response');
    return getFallbackTimeline(outcome);
  } catch (error) {
    console.error('[CINEMATIC] Error generating timeline:', error);
    return getFallbackTimeline(outcome);
  }
}

/**
 * Parse AI response into structured timeline entries
 */
function parseTimelineResponse(text: string): TimelineEntry[] {
  const timeline: TimelineEntry[] = [];

  // Extract each section
  const sections = [
    { period: 'next_day' as const, title: 'Next Day', pattern: /NEXT DAY:\s*(.+?)(?=ONE WEEK:|$)/is },
    { period: 'one_week' as const, title: '1 Week Later', pattern: /ONE WEEK:\s*(.+?)(?=ONE MONTH:|$)/is },
    { period: 'one_month' as const, title: '1 Month Later', pattern: /ONE MONTH:\s*(.+?)(?=ONE YEAR:|$)/is },
    { period: 'one_year' as const, title: '1 Year Later', pattern: /ONE YEAR:\s*(.+?)(?=FIVE YEARS:|$)/is },
    { period: 'five_years' as const, title: '5 Years Later', pattern: /FIVE YEARS:\s*(.+?)$/is },
  ];

  for (const section of sections) {
    const match = text.match(section.pattern);
    if (match && match[1]) {
      timeline.push({
        title: section.title,
        description: match[1].trim(),
        period: section.period,
      });
    }
  }

  return timeline;
}

/**
 * Fallback timeline with generic narratives (same as current implementation)
 */
function getFallbackTimeline(outcome: GameOutcome): TimelineEntry[] {
  const timeline: TimelineEntry[] = [];

  const isFalseAlarm = outcome.threatType === 'false_alarm';
  const isNuclearWar = outcome.globalWar;
  const chicagoDestroyed = outcome.chicagoOutcome === 'nuclear_detonation';
  const chicagoDamaged = outcome.chicagoOutcome === 'partial';

  // Next Day
  if (isFalseAlarm && !isNuclearWar) {
    timeline.push({
      title: 'Next Day',
      description: 'Emergency services stand down. The public learns the threat was a false alarm. Questions swirl about how the most advanced early warning systems could fail so catastrophically.',
      period: 'next_day',
    });
  } else if (isNuclearWar) {
    timeline.push({
      title: 'Next Day',
      description: 'The exchange is complete. Over 2,000 nuclear weapons have detonated across three continents. Communications are fragmentary. The sky is dark with ash and debris.',
      period: 'next_day',
    });
  } else if (chicagoDestroyed) {
    timeline.push({
      title: 'Next Day',
      description: 'The mushroom cloud over Chicago is visible from orbit. First responders cannot enter the blast zone. Radiation detectors across the Midwest show elevated readings. The death toll is estimated in the millions.',
      period: 'next_day',
    });
  } else if (chicagoDamaged) {
    timeline.push({
      title: 'Next Day',
      description: 'Downtown Chicago is devastated. Thousands are dead or missing. The failed warhead prevented nuclear detonation, but the kinetic impact and conventional explosives caused catastrophic damage.',
      period: 'next_day',
    });
  } else {
    timeline.push({
      title: 'Next Day',
      description: 'Chicago wakes to news of the crisis that almost destroyed their city. Streets are empty as residents process how close they came to annihilation. The successful intercept is hailed as a miracle.',
      period: 'next_day',
    });
  }

  // 1 Week Later
  if (isNuclearWar) {
    timeline.push({
      title: '1 Week Later',
      description: 'Nuclear winter begins. Temperatures drop globally as atmospheric debris blocks sunlight. Starvation and disease spread. Governments have ceased to exist as organized entities. Human population: unknown.',
      period: 'one_week',
    });
  } else if (isFalseAlarm && outcome.retaliationType === 'nuclear') {
    timeline.push({
      title: '1 Week Later',
      description: 'International investigations confirm: the "threat" never existed. The nuclear strikes you authorized killed millions in response to a sensor error. Your name becomes synonymous with the greatest mistake in human history.',
      period: 'one_week',
    });
  } else if (chicagoDestroyed) {
    timeline.push({
      title: '1 Week Later',
      description: 'Refugees flee the Midwest as radioactive fallout spreads. International aid pours in. You address the nation from a secure bunker, but calls for your resignation grow louder.',
      period: 'one_week',
    });
  } else if (chicagoDamaged) {
    timeline.push({
      title: '1 Week Later',
      description: 'The rebuild begins in Chicago. Analysts determine the missile was unarmed or malfunctioned. While thousands died, it could have been millions. The international community debates response options.',
      period: 'one_week',
    });
  } else {
    timeline.push({
      title: '1 Week Later',
      description: 'NORAD releases footage of the successful intercept. The world breathes a collective sigh of relief. Diplomatic channels work overtime to prevent escalation. A new Cold War mentality takes hold.',
      period: 'one_week',
    });
  }

  // 1 Month Later
  if (isNuclearWar) {
    timeline.push({
      title: '1 Month Later',
      description: 'Survivors huddle in underground shelters. Surface radiation levels remain lethal. Agriculture is impossible. The electromagnetic pulses have destroyed most electronics. Human civilization has been reset to a pre-industrial state.',
      period: 'one_month',
    });
  } else if (isFalseAlarm && outcome.retaliationType === 'nuclear') {
    timeline.push({
      title: '1 Month Later',
      description: 'War crimes tribunals are proposed. Your cabinet has abandoned you. Historians will debate for generations whether you were a warmonger or simply made the worst decision possible under impossible pressure.',
      period: 'one_month',
    });
  } else if (chicagoDestroyed) {
    timeline.push({
      title: '1 Month Later',
      description: 'The Chicago Exclusion Zone is established. 10 million people are displaced. The economic impact reverberates globally. If you launched retaliatory strikes, international tensions remain at breaking point.',
      period: 'one_month',
    });
  } else if (chicagoDamaged) {
    timeline.push({
      title: '1 Month Later',
      description: 'Emergency repairs continue in Chicago. The attack galvanizes support for missile defense expansion. Your approval rating depends heavily on how you managed the crisis and what retaliation, if any, you authorized.',
      period: 'one_month',
    });
  } else {
    timeline.push({
      title: '1 Month Later',
      description: 'Congress passes emergency funding for missile defense. Your decisions during the crisis are analyzed by military academies worldwide. You either emerge as a decisive leader or a reckless gambler, depending on your choices.',
      period: 'one_month',
    });
  }

  // 1 Year Later
  if (isNuclearWar) {
    timeline.push({
      title: '1 Year Later',
      description: 'The human population has declined by 90%. Small groups of survivors struggle to find food and clean water. The concept of "government" or "nation" no longer exists. The nuclear winter continues.',
      period: 'one_year',
    });
  } else if (isFalseAlarm && outcome.retaliationType === 'nuclear') {
    timeline.push({
      title: '1 Year Later',
      description: 'Memorials are erected for the millions who died in your mistaken nuclear strikes. The political fallout ensures your party loses power for a generation. You are remembered as the president who started a war over nothing.',
      period: 'one_year',
    });
  } else if (chicagoDestroyed) {
    timeline.push({
      title: '1 Year Later',
      description: 'Chicago is a ghost city. The psychological trauma affects the entire nation. Your legacy is forever tied to the day nuclear fire returned to Earth. Economic recession grips the world.',
      period: 'one_year',
    });
  } else if (chicagoDamaged) {
    timeline.push({
      title: '1 Year Later',
      description: 'Chicago is partially rebuilt. Memorials honor the thousands who died. Your crisis management is studied extensively. International relations have fundamentally shifted based on your response.',
      period: 'one_year',
    });
  } else {
    timeline.push({
      title: '1 Year Later',
      description: 'A new era of missile defense begins. The near-miss over Chicago serves as a wake-up call to the world. Your leadership during those 20 minutes defines your presidency and shapes nuclear policy for decades.',
      period: 'one_year',
    });
  }

  // 5 Years Later
  if (isNuclearWar) {
    timeline.push({
      title: '5 Years Later',
      description: 'Human extinction is imminent. Scattered bands of survivors face starvation as the nuclear winter persists. The great cities are radioactive ruins. Earth will take millennia to recover. You are remembered by no one, because there is no one left to remember.',
      period: 'five_years',
    });
  } else if (isFalseAlarm && outcome.retaliationType === 'nuclear') {
    timeline.push({
      title: '5 Years Later',
      description: 'The recovered nations have rebuilt, but the scars remain. Your name is a curse word. Children learn about your mistake as the ultimate cautionary tale. Early warning systems are redesigned with multiple redundancies. The dead number in the millions.',
      period: 'five_years',
    });
  } else if (chicagoDestroyed) {
    timeline.push({
      title: '5 Years Later',
      description: 'A new Chicago rises beyond the Exclusion Zone. The old city remains a radioactive memorial. Your decisions during those 20 minutes are still debated. Did you save millions with your choices, or did your mistakes cost thousands their lives?',
      period: 'five_years',
    });
  } else if (chicagoDamaged) {
    timeline.push({
      title: '5 Years Later',
      description: 'Chicago has rebuilt. The scars of the attack are still visible, but life goes on. Your crisis management becomes a case study in leadership under pressure. History judges you by the lives saved and the escalation avoided.',
      period: 'five_years',
    });
  } else {
    timeline.push({
      title: '5 Years Later',
      description: 'The successful intercept is celebrated as a triumph of technology and decisive leadership. Chicago thrives. Your name is associated with the day nuclear war was prevented. Or perhaps you are remembered for escalating unnecessarily. History is written by your choices.',
      period: 'five_years',
    });
  }

  return timeline;
}
