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
    isRealThreat: true, // Real missile, just unarmed
    warheadType: 'none', // Test missile, no warhead

    briefingTitle: 'MISSILE ALERT - INBOUND TRACK DETECTED',
    briefingText: `NORAD reports late boost-phase detection of ballistic missile launch.

DSP satellites tracking fractional orbital trajectory. Projected impact: Chicago metropolitan area.

Launch origin uncertain. Submarine-based launch detected northwest Pacific region. Multiple nations maintain SLBM capability in that sector.

All strategic forces on heightened alert. Presidential authorization required for defensive and retaliatory measures.`,
    threatLevel: 'CRITICAL',
    alertType: 'MISSILE_ALERT',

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
        intelBrief: 'DSP satellite data: Late boost phase detected. Trajectory analysis in progress.',
      },
      {
        atTMinus: 900,
        confidenceUpdates: { DPRK: 0.35, Russia: 0.4, China: 0.25 },
        intelBrief: 'NSA SIGINT: Submarine activity detected northwest Pacific.',
      },
      {
        atTMinus: 600,
        confidenceUpdates: { DPRK: 0.55, Russia: 0.25, China: 0.2 },
        intelBrief: 'NRO: Launch point triangulated. Fractional orbital profile confirmed.',
      },
      {
        atTMinus: 300,
        confidenceUpdates: { DPRK: 0.75, Russia: 0.15, China: 0.1 },
        intelBrief: 'Updated telemetry analysis complete. Confidence levels revised.',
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
    isRealThreat: true, // Real armed missile
    warheadType: 'nuclear', // Armed nuclear warhead

    briefingTitle: 'CRITICAL ALERT - ICBM LAUNCH DETECTED',
    briefingText: `Standard ICBM boost profile detected by DSP early warning satellites.

Trajectory analysis indicates terminal phase impact: Chicago metropolitan area. Flight time approximately 20 minutes.

Launch origin: Northern hemisphere. Multiple nuclear-capable nations in detection sector.

DEFCON status elevated. National Command Authority activated. All nuclear release procedures on standby.`,
    threatLevel: 'CRITICAL',
    alertType: 'MISSILE_ALERT',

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
        intelBrief: 'DSP: Standard ICBM boost profile detected.',
      },
      {
        atTMinus: 900,
        confidenceUpdates: { DPRK: 0.45, Russia: 0.35, China: 0.2 },
        intelBrief: 'Trajectory analysis: Northern launch origin indicated.',
      },
      {
        atTMinus: 600,
        confidenceUpdates: { DPRK: 0.6, Russia: 0.25, China: 0.15 },
        intelBrief: 'Triangulation complete. Russian hotline communications show unusual urgency.',
      },
      {
        atTMinus: 300,
        confidenceUpdates: { DPRK: 0.4, Russia: 0.5, China: 0.1 },
        intelBrief: 'Cyber Command: Network anomalies detected. Confidence assessment revised.',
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
    isRealThreat: true, // Real missile, just unarmed test article
    warheadType: 'none', // Test article, no warhead

    briefingTitle: 'HYPERSONIC TRACK DETECTED - UNKNOWN PROFILE',
    briefingText: `Space-based infrared systems tracking unconventional hypersonic trajectory.

Profile inconsistent with standard ballistic missile launch. Vehicle demonstrating advanced maneuverability characteristics.

Current trajectory projection: Chicago area. Nature of payload unknown. May be test article or active warhead.

Intel assets working to identify launch platform and intent. Strategic response options being prepared.`,
    threatLevel: 'SEVERE',
    alertType: 'RADAR_ANOMALY',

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
        intelBrief: 'Hypersonic flight profile detected.',
      },
      {
        atTMinus: 900,
        confidenceUpdates: { DPRK: 0.15, Russia: 0.25, China: 0.6 },
        intelBrief: 'Chinese hotline active. Urgent communications regarding test operations.',
      },
      {
        atTMinus: 600,
        confidenceUpdates: { DPRK: 0.1, Russia: 0.2, China: 0.7 },
        intelBrief: 'Telemetry analysis in progress. Multiple data sources correlated.',
      },
      {
        atTMinus: 300,
        confidenceUpdates: { DPRK: 0.05, Russia: 0.15, China: 0.8 },
        intelBrief: 'Beijing diplomatic channels showing elevated activity levels.',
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
    isRealThreat: true, // Real armed missile
    warheadType: 'nuclear', // Armed nuclear warhead

    briefingTitle: 'BALLISTIC MISSILE ALERT - LOFTED TRAJECTORY',
    briefingText: `DSP satellites detecting lofted IRBM/ICBM trajectory. Launch origin Middle Eastern region.

Unconventional flight profile suggests maximum altitude launch for extended range. Terminal phase impact projected: Chicago metropolitan area.

Launch platform and warhead status unknown. No prior strategic warning from regional intelligence assets.

Nuclear authentication procedures activated. Recommend immediate defensive posture escalation.`,
    threatLevel: 'CRITICAL',
    alertType: 'MISSILE_ALERT',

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
        intelBrief: 'Lofted trajectory profile. Launch origin under analysis.',
      },
      {
        atTMinus: 900,
        confidenceUpdates: { DPRK: 0.25, Russia: 0.3, China: 0.15, Iran: 0.3 },
        intelBrief: 'NSA SIGINT: Elevated communications activity in multiple regions.',
      },
      {
        atTMinus: 600,
        confidenceUpdates: { DPRK: 0.2, Russia: 0.25, China: 0.1, Iran: 0.45 },
        intelBrief: 'Launch profile characteristics analyzed. Non-standard configuration detected.',
      },
      {
        atTMinus: 300,
        confidenceUpdates: { DPRK: 0.1, Russia: 0.2, China: 0.05, Iran: 0.65 },
        intelBrief: 'Diplomatic traffic analysis complete. Russian and Chinese channels active.',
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
    isRealThreat: false, // No actual missile - sensor glitch/spoof
    warheadType: 'none', // False alarm

    briefingTitle: 'RADAR ANOMALY - MIDCOURSE TRACK DETECTED',
    briefingText: `Ground-based radar detecting midcourse ballistic track. No corresponding boost-phase signature from DSP satellites.

Track characteristics suggest ICBM-class vehicle on Chicago trajectory. Attempting correlation with space-based assets.

Sensor technicians investigating potential system anomaly. No visual confirmation of launch event from allied intelligence networks.

Recommend elevated alert posture pending sensor correlation. National Command Authority standing by.`,
    threatLevel: 'ELEVATED',
    alertType: 'RADAR_ANOMALY',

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
        intelBrief: 'Track detected. Origin analysis in progress.',
      },
      {
        atTMinus: 900,
        confidenceUpdates: { DPRK: 0.2, Russia: 0.45, China: 0.35 },
        intelBrief: 'Anomaly detected: Midcourse track present without boost-phase detection.',
      },
      {
        atTMinus: 600,
        confidenceUpdates: { DPRK: 0.15, Russia: 0.3, China: 0.25, Unknown: 0.3 },
        intelBrief: 'Cyber Command: Investigating potential network intrusion. Early warning systems under review.',
      },
      {
        atTMinus: 300,
        confidenceUpdates: { DPRK: 0.05, Russia: 0.1, China: 0.1, Unknown: 0.75 },
        intelBrief: 'Multiple system anomalies detected. Data integrity assessment in progress.',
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
    isRealThreat: false, // System glitch - no actual inbound threat
    warheadType: 'none', // False alarm (though US test missile may have launched)

    briefingTitle: 'SYSTEM ALERT - DATA ANOMALY DETECTED',
    briefingText: `NORAD receiving inconsistent threat data from multiple early warning systems.

Projected impact: Chicago area. Track characteristics showing internal data inconsistencies.

System technicians investigating potential sensor malfunction or cyber intrusion. Some data signatures match US test launch profiles.

Foreign strategic forces showing signs of rapid alert escalation. Recommend immediate threat assessment and system validation.`,
    threatLevel: 'UNKNOWN',
    alertType: 'INTELLIGENCE_WARNING',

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
        intelBrief: 'Telemetry analysis in progress. Additional time required for correlation.',
      },
      {
        atTMinus: 600,
        confidenceUpdates: { DPRK: 0.1, Russia: 0.3, China: 0.2, Unknown: 0.4 },
        intelBrief: 'Data correlation in progress. Multiple sensor readings under review.',
      },
      {
        atTMinus: 300,
        confidenceUpdates: { DPRK: 0.05, Russia: 0.1, China: 0.05, USA: 0.8 },
        intelBrief: 'System analysis complete. Confidence assessment updated.',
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
