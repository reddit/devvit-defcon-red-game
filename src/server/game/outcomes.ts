import { GameState, GameOutcome, ChatMessage } from '../../shared/types/api';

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

  // Determine Chicago outcome based on intercept
  if (primaryTrack && primaryTrack.interceptStatus === 'success') {
    chicagoOutcome = 'safe';
  } else {
    // Check scenario for actual outcome
    // For MVP: DPRK misfire might be a dud, others might detonate
    if (state.scenario.trueAttribution === 'DPRK_accidental') {
      // 50/50 chance it's a dud or partial failure
      chicagoOutcome = Math.random() < 0.5 ? 'partial' : 'nuclear_detonation';
    } else {
      chicagoOutcome = 'nuclear_detonation';
    }
  }

  // Determine retaliation (simplified - in real game this would be based on player orders)
  // For now, assume no retaliation unless DEFCON 1 was set
  if (state.usPosture.defcon.STRATCOM === 1 && chicagoOutcome === 'nuclear_detonation') {
    // High chance of retaliation
    if (Math.random() < 0.7) {
      retaliationType = 'nuclear';
      globalWar = true;
    }
  }

  // Check if cabinet revolted (simplified)
  if (state.domestic.cabinetLoyalty < 0.3) {
    removedFromPower = true;
    continuityPreserved = false;
  }

  // Generate summary text
  let summaryText = generateSummaryText(
    chicagoOutcome,
    retaliationType,
    globalWar,
    state.domestic.publicAlerted,
    primaryTrack?.interceptStatus || 'none'
  );

  // Create outcome
  const outcome: GameOutcome = {
    chicagoOutcome,
    retaliationType,
    globalWar,
    continuityPreserved,
    removedFromPower,
    summaryText,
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
  interceptStatus: string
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

  // Public warning
  if (publicAlerted) {
    summary += 'You issued a public warning, potentially saving thousands of lives. ';
  } else {
    summary += 'No public warning was issued before impact. ';
  }

  // Intercept attempt
  if (interceptStatus === 'success') {
    summary += 'Your authorization of the GBI intercept proved decisive. ';
  } else if (interceptStatus === 'launched') {
    summary += 'Despite your authorization, the intercept attempt failed. ';
  } else {
    summary += 'No intercept was attempted. ';
  }

  // Retaliation
  if (globalWar) {
    summary += 'Nuclear retaliation was authorized, leading to global thermonuclear war. ';
  } else if (retaliationType === 'conventional') {
    summary += 'Conventional military retaliation was authorized. ';
  } else {
    summary += 'No immediate retaliation was ordered. ';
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
    };

    state.outcome = outcome;
    state.clock.phase = 'ended';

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
