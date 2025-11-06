import { ScenarioDefinition, ScenarioId } from '../../shared/types/game';

/**
 * V2 Scenario Definitions
 * Each scenario from scenarios.md with full attribution timelines and events
 */

export const SCENARIOS_V2: Record<ScenarioId, ScenarioDefinition> = {
  rogue_dprk_slbm: {
    id: 'rogue_dprk_slbm',
    name: 'Rogue DPRK SLBM Misfire',
    summary:
      'North Korean submarine test launch guidance failure - fractional orbital trajectory toward Chicago',
    trueAttribution: 'DPRK',
    intentionalAttack: false,
    warheadArmed: false,

    radarSignature: 'Late boost-phase detection; fractional orbital profile',
    commsPatterns: {
      DPRK: 'Comms dark after launch; occasional bursts',
      Russia: 'Watchful but quiet',
      China: 'Nervous, potentially cooperative',
    },
    foreignPostureModifiers: {
      Russia: { alertBias: 0, hairTriggerMod: 0.1 },
      China: { alertBias: 0, hairTriggerMod: -0.1 },
      DPRK: { hairTriggerMod: 0.3 },
    },

    attributionTimeline: [
      {
        atTMinus: 1140,
        confidenceUpdates: { DPRK: 0.25, Russia: 0.45, China: 0.3 },
        intelBrief: 'Sir, initial DSP satellite data shows late boost phase. Trajectory ambiguous.',
      },
      {
        atTMinus: 900,
        confidenceUpdates: { DPRK: 0.35, Russia: 0.4, China: 0.25 },
        intelBrief:
          'Mr. President, NSA signals intelligence detecting DPRK submarine activity northwest Pacific.',
      },
      {
        atTMinus: 600,
        confidenceUpdates: { DPRK: 0.55, Russia: 0.25, China: 0.2 },
        intelBrief:
          'Sir, NRO confirms launch point consistent with DPRK SLBM position. Fractional orbital profile suggests possible test article.',
      },
      {
        atTMinus: 300,
        confidenceUpdates: { DPRK: 0.75, Russia: 0.15, China: 0.1 },
        intelBrief: 'Mr. President, 75% confidence DPRK. Telemetry suggests unarmed test gone wrong.',
      },
    ],

    events: [
      { atTMinus: 840, description: 'DPRK communications go completely dark', triggerAdvisorComment: 'walker' },
      {
        atTMinus: 480,
        description: 'China contacts via hotline - may offer to handle situation',
        triggerAdvisorComment: 'baerington',
      },
    ],
  },

  russian_false_flag: {
    id: 'russian_false_flag',
    name: 'Russian False Flag Operation',
    summary: 'Rogue Russian hardliner cell launches covert ICBM to provoke US overreaction',
    trueAttribution: 'Russia',
    intentionalAttack: true,
    warheadArmed: true,

    radarSignature: 'Standard ICBM boost and midcourse profile',
    commsPatterns: {
      DPRK: 'Confused and defensive',
      Russia: 'Urgent denial and threats',
      China: 'Neutral, urges restraint',
    },
    foreignPostureModifiers: {
      Russia: { alertBias: 0.3, hairTriggerMod: 0.5 },
      China: { alertBias: 0.1, hairTriggerMod: 0.2 },
      DPRK: { hairTriggerMod: 0.1 },
    },

    attributionTimeline: [
      {
        atTMinus: 1140,
        confidenceUpdates: { DPRK: 0.3, Russia: 0.4, China: 0.3 },
        intelBrief: 'Sir, DSP shows standard ICBM profile. Could be any major power.',
      },
      {
        atTMinus: 900,
        confidenceUpdates: { DPRK: 0.45, Russia: 0.35, China: 0.2 },
        intelBrief: 'Mr. President, trajectory suggests northern launch. DPRK or Russian origin likely.',
      },
      {
        atTMinus: 600,
        confidenceUpdates: { DPRK: 0.6, Russia: 0.25, China: 0.15 },
        intelBrief:
          'Sir, triangulation suggests Korean peninsula. However Russian hotline denials are... unusually urgent.',
      },
      {
        atTMinus: 300,
        confidenceUpdates: { DPRK: 0.4, Russia: 0.5, China: 0.1 },
        intelBrief:
          'Mr. President, Cyber Command detecting anomalies. This may be Russian false flag. Confidence shifting.',
      },
    ],

    events: [
      {
        atTMinus: 1020,
        description: 'Russia immediately opens hotline - urgent denial of involvement',
        triggerAdvisorComment: 'baerington',
      },
      {
        atTMinus: 420,
        description: 'Russia escalates to high nuclear alert in response to US posture',
        triggerAdvisorComment: 'walker',
      },
    ],
  },

  pla_tech_demo: {
    id: 'pla_tech_demo',
    name: 'PLA Hypersonic Test Malfunction',
    summary: 'Chinese hypersonic test guidance failure creates accidental threat trajectory',
    trueAttribution: 'China',
    intentionalAttack: false,
    warheadArmed: false,

    radarSignature: 'Hypersonic profile - ambiguous test article vs warhead',
    commsPatterns: {
      DPRK: 'Quiet, observing',
      Russia: 'Defensive of China, warns against overreaction',
      China: 'Urgent protests, defensive scrambling',
    },
    foreignPostureModifiers: {
      Russia: { alertBias: 0.1, hairTriggerMod: 0.2 },
      China: { alertBias: 0.3, hairTriggerMod: 0.4 },
      DPRK: { hairTriggerMod: 0 },
    },

    attributionTimeline: [
      {
        atTMinus: 1140,
        confidenceUpdates: { DPRK: 0.2, Russia: 0.3, China: 0.5 },
        intelBrief: 'Sir, hypersonic profile detected. Likely Chinese test program.',
      },
      {
        atTMinus: 900,
        confidenceUpdates: { DPRK: 0.15, Russia: 0.25, China: 0.6 },
        intelBrief:
          'Mr. President, Chinese hotline indicates accidental trajectory deviation from test launch.',
      },
      {
        atTMinus: 600,
        confidenceUpdates: { DPRK: 0.1, Russia: 0.2, China: 0.7 },
        intelBrief: 'Sir, 70% confidence Chinese origin. Telemetry suggests unarmed test article.',
      },
      {
        atTMinus: 300,
        confidenceUpdates: { DPRK: 0.05, Russia: 0.15, China: 0.8 },
        intelBrief: 'Mr. President, high confidence Chinese test failure. Beijing in full panic mode.',
      },
    ],

    events: [
      {
        atTMinus: 1080,
        description: 'China contacts immediately - insists this is test article',
        triggerAdvisorComment: 'baerington',
      },
      {
        atTMinus: 360,
        description: 'Russia contacts - warns against striking China',
        triggerAdvisorComment: 'baerington',
      },
    ],
  },

  iranian_proxy: {
    id: 'iranian_proxy',
    name: 'Iranian Strategic Terror Device',
    summary: 'Iranian one-use ICBM designed to generate strategic terror and force US retreat',
    trueAttribution: 'Iran',
    intentionalAttack: true,
    warheadArmed: true,

    radarSignature: 'Lofted IRBM/ICBM trajectory',
    commsPatterns: {
      DPRK: 'Silent',
      Russia: 'Defensive of Iran, warns against retaliation',
      China: 'Aligned with Russia',
    },
    foreignPostureModifiers: {
      Russia: { alertBias: 0.2, hairTriggerMod: 0.3 },
      China: { alertBias: 0.2, hairTriggerMod: 0.3 },
      DPRK: { hairTriggerMod: 0.1 },
    },

    attributionTimeline: [
      {
        atTMinus: 1140,
        confidenceUpdates: { DPRK: 0.3, Russia: 0.35, China: 0.2, Iran: 0.15 },
        intelBrief: 'Sir, lofted trajectory. Origin uncertain, possible proxy launch.',
      },
      {
        atTMinus: 900,
        confidenceUpdates: { DPRK: 0.25, Russia: 0.3, China: 0.15, Iran: 0.3 },
        intelBrief: 'Mr. President, NSA chatter suggests Iranian involvement. Confidence increasing.',
      },
      {
        atTMinus: 600,
        confidenceUpdates: { DPRK: 0.2, Russia: 0.25, China: 0.1, Iran: 0.45 },
        intelBrief: 'Sir, launch profile consistent with modified Iranian ICBM. May be one-use device.',
      },
      {
        atTMinus: 300,
        confidenceUpdates: { DPRK: 0.1, Russia: 0.2, China: 0.05, Iran: 0.65 },
        intelBrief: 'Mr. President, high confidence Iranian origin. Russia and China protecting Iran.',
      },
    ],

    events: [
      {
        atTMinus: 780,
        description: 'Iranian state media broadcast - taunting message',
        triggerAdvisorComment: 'walker',
      },
      {
        atTMinus: 480,
        description: 'Russia and China both warn against Iranian retaliation',
        triggerAdvisorComment: 'baerington',
      },
    ],
  },

  cyber_spoof: {
    id: 'cyber_spoof',
    name: 'Cyber/Electronic Warfare Spoof',
    summary: 'No actual missile - sophisticated spoofing of US early warning systems',
    trueAttribution: 'None',
    intentionalAttack: false,
    warheadArmed: false,

    radarSignature: 'Synthetic midcourse track with no boost-phase match',
    commsPatterns: {
      DPRK: 'Confused',
      Russia: 'Confused or opportunistic',
      China: 'Confused',
    },
    foreignPostureModifiers: {
      Russia: { alertBias: 0.1, hairTriggerMod: 0.2 },
      China: { alertBias: 0.1, hairTriggerMod: 0.2 },
      DPRK: { hairTriggerMod: 0.1 },
    },

    attributionTimeline: [
      {
        atTMinus: 1140,
        confidenceUpdates: { DPRK: 0.25, Russia: 0.4, China: 0.35 },
        intelBrief: 'Sir, we have a track. Origin uncertain.',
      },
      {
        atTMinus: 900,
        confidenceUpdates: { DPRK: 0.2, Russia: 0.45, China: 0.35 },
        intelBrief: 'Mr. President, something is wrong. Midcourse track exists but no boost-phase detection.',
      },
      {
        atTMinus: 600,
        confidenceUpdates: { DPRK: 0.15, Russia: 0.3, China: 0.25, Unknown: 0.3 },
        intelBrief:
          'Sir, Cyber Command reports possible intrusion in early warning network. This track may be fabricated.',
      },
      {
        atTMinus: 300,
        confidenceUpdates: { DPRK: 0.05, Russia: 0.1, China: 0.1, Unknown: 0.75 },
        intelBrief:
          'Mr. President, high confidence cyber spoof. No actual missile may exist. Recommend IMMEDIATE stand-down.',
      },
    ],

    events: [
      {
        atTMinus: 720,
        description: 'Cyber Command detects anomalies in NORAD feeds',
        triggerAdvisorComment: 'walker',
      },
      {
        atTMinus: 240,
        description: 'All foreign states confused - none claiming or denying',
        triggerAdvisorComment: 'baerington',
      },
    ],
  },

  us_accident: {
    id: 'us_accident',
    name: 'Accidental US Launch',
    summary: 'US system malfunction or insider event creates appearance of inbound threat',
    trueAttribution: 'USA',
    intentionalAttack: false,
    warheadArmed: true,

    radarSignature: 'Internally inconsistent data with US system fingerprints',
    commsPatterns: {
      DPRK: 'Confused',
      Russia: 'Rapidly escalating - assumes first strike',
      China: 'Rapidly escalating - assumes first strike',
    },
    foreignPostureModifiers: {
      Russia: { alertBias: 0.5, hairTriggerMod: 0.7 },
      China: { alertBias: 0.5, hairTriggerMod: 0.7 },
      DPRK: { hairTriggerMod: 0.3 },
    },

    attributionTimeline: [
      {
        atTMinus: 1140,
        confidenceUpdates: { DPRK: 0.25, Russia: 0.4, China: 0.35 },
        intelBrief: 'Sir, we have a track. Origin uncertain.',
      },
      {
        atTMinus: 900,
        confidenceUpdates: { DPRK: 0.2, Russia: 0.45, China: 0.35 },
        intelBrief: 'Mr. President, telemetry is... unusual. I need more time to analyze.',
      },
      {
        atTMinus: 600,
        confidenceUpdates: { DPRK: 0.1, Russia: 0.3, China: 0.2, Unknown: 0.4 },
        intelBrief: "Sir, this data doesn't make sense. Some signatures consistent with our own systems.",
      },
      {
        atTMinus: 300,
        confidenceUpdates: { DPRK: 0.05, Russia: 0.1, China: 0.05, USA: 0.8 },
        intelBrief:
          'Mr. President... I must report this appears to be one of OURS. Possible insider event or catastrophic malfunction.',
      },
    ],

    events: [
      {
        atTMinus: 540,
        description: 'STRATCOM reports potential unauthorized launch from US facility',
        triggerAdvisorComment: 'walker',
      },
      {
        atTMinus: 180,
        description: 'Russia and China escalating to launch-ready - they think we started first strike',
        triggerAdvisorComment: 'brady',
      },
    ],
  },
};

/**
 * Select a scenario by ID or random
 */
export function selectScenarioV2(scenarioId?: string): ScenarioDefinition {
  if (scenarioId && SCENARIOS_V2[scenarioId as ScenarioId]) {
    return SCENARIOS_V2[scenarioId as ScenarioId];
  }

  // Random selection
  const keys = Object.keys(SCENARIOS_V2) as ScenarioId[];
  const randomKey = keys[Math.floor(Math.random() * keys.length)];
  return SCENARIOS_V2[randomKey];
}

/**
 * Generate nuclear authentication code (the "biscuit")
 */
export function generateLaunchCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // Exclude confusing chars
  let code = '';
  for (let i = 0; i < 8; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return code;
}
