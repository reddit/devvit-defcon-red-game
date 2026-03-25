export type ScenarioDslPromptInput = {
  scenarioId: string;
  title: string;
  summary?: string;
  era?: string;
  playerRole?: string;
  creatorPrompt: string;
};

export function buildScenarioDslGenerationPrompt(input: ScenarioDslPromptInput): string {
  return `You are generating a STRICT JSON object for DEFCON RED scenario DSL v1.

Output requirements:
- Return JSON only. No markdown fences. No prose.
- Must conform to version "1.0".
- One focused decision only.
- maxDurationSeconds must be <= 1200.
- Use only effect types: STATE_PATCH, MESSAGE, SCHEDULE_ACTION, VIS_EVENT.
- STATE_PATCH paths must start with one of:
  - clock.
  - domestic.
  - foreignPosture.
  - usPosture.
  - advisors.
  - threatTracks.
- Include exactly one action with isPrimaryDecision=true.
- Include at least one delayed effect (time-based consequence).
- Include at least one VIS_EVENT effect for visualization pipeline.

Requested scenario context:
- scenarioId: ${input.scenarioId}
- title: ${input.title}
- summary: ${input.summary || 'N/A'}
- era: ${input.era || 'modern'}
- playerRole: ${input.playerRole || 'President'}
- design brief: ${input.creatorPrompt}

Target shape:
{
  "version": "1.0",
  "metadata": {
    "scenarioId": "string",
    "title": "string",
    "summary": "string",
    "era": "string",
    "playerRole": "string",
    "maxDurationSeconds": 1200,
    "singleDecisionFocus": true,
    "publishState": "draft"
  },
  "roles": [
    { "id": "player_president", "kind": "player", "displayName": "President" },
    { "id": "system", "kind": "system", "displayName": "System" },
    { "id": "ops", "kind": "advisor", "displayName": "Operations Advisor" }
  ],
  "actions": [
    {
      "id": "string",
      "label": "string",
      "actorRoleId": "player_president",
      "aliases": ["string"],
      "isPrimaryDecision": true,
      "canExecute": { "type": "ALWAYS" },
      "immediateEffects": [],
      "delayedEffects": []
    }
  ],
  "timeline": [],
  "visualization": {
    "defaultTheme": "string",
    "channels": [{ "id": "map", "description": "string" }]
  }
}

Generate the JSON object now.`;
}

export type ScenarioBundlePromptInput = {
  scenarioId: string;
  title: string;
  summary: string;
  era?: string;
  playerRole?: string;
  creatorPrompt: string;
};

export function buildScenarioBundleGenerationPrompt(input: ScenarioBundlePromptInput): string {
  return `You are generating a STRICT JSON object for DEFCON RED scenario bundles.

Return JSON only. No markdown fences. No prose.

Output must include BOTH:
1) scenarioDefinition template (briefing metadata + timeline events)
2) dslPackage (versioned action/effect runtime package)

Hard constraints:
- dslPackage.version must be "1.0".
- dslPackage.metadata.maxDurationSeconds must be <= 1200.
- dslPackage.metadata.singleDecisionFocus must be true.
- Include exactly one action with isPrimaryDecision=true.
- Include at least one delayed effect with delaySeconds > 0.
- Include at least one VIS_EVENT effect.
- Use only STATE_PATCH paths that start with:
  clock.
  domestic.
  foreignPosture.
  usPosture.
  advisors.
  threatTracks.
- scenarioDefinition.id MUST match dslPackage.metadata.scenarioId exactly.

Scenario request context:
- scenarioId: ${input.scenarioId}
- title: ${input.title}
- summary: ${input.summary}
- era: ${input.era || 'modern'}
- playerRole: ${input.playerRole || 'President'}
- design brief: ${input.creatorPrompt}

Return shape:
{
  "scenarioDefinition": {
    "id": "string",
    "name": "string",
    "summary": "string",
    "trueAttribution": "DPRK|Russia|China|Iran|None|USA",
    "intentionalAttack": true,
    "warheadArmed": true,
    "isRealThreat": true,
    "warheadType": "nuclear|conventional|none|unknown",
    "briefingTitle": "string",
    "briefingText": "string",
    "preamble": "string",
    "threatLevel": "CRITICAL|SEVERE|ELEVATED|UNKNOWN",
    "alertType": "MISSILE_ALERT|RADAR_ANOMALY|INTELLIGENCE_WARNING",
    "radarSignature": "string",
    "commsPatterns": {
      "DPRK": "string",
      "Russia": "string",
      "China": "string"
    },
    "foreignPostureModifiers": {
      "Russia": { "alertBias": 0, "hairTriggerMod": 0 },
      "China": { "alertBias": 0, "hairTriggerMod": 0 },
      "DPRK": { "hairTriggerMod": 0 }
    },
    "attributionTimeline": [
      {
        "atTMinus": 900,
        "confidenceUpdates": { "DPRK": 0.4, "Russia": 0.3, "China": 0.3 },
        "intelBrief": "string"
      }
    ],
    "events": [
      {
        "atTMinus": 600,
        "description": "string"
      }
    ]
  },
  "dslPackage": {
    "version": "1.0",
    "metadata": {
      "scenarioId": "string",
      "title": "string",
      "summary": "string",
      "era": "string",
      "playerRole": "string",
      "maxDurationSeconds": 1200,
      "singleDecisionFocus": true,
      "publishState": "published"
    },
    "roles": [
      { "id": "player_president", "kind": "player", "displayName": "President" },
      { "id": "system", "kind": "system", "displayName": "System" },
      { "id": "ops", "kind": "advisor", "displayName": "Operations Advisor" }
    ],
    "actions": [
      {
        "id": "string",
        "label": "string",
        "actorRoleId": "player_president",
        "aliases": ["string"],
        "isPrimaryDecision": true,
        "canExecute": { "type": "ALWAYS" },
        "immediateEffects": [],
        "delayedEffects": []
      }
    ],
    "timeline": [],
    "visualization": {
      "defaultTheme": "string",
      "channels": [{ "id": "ops", "description": "string" }]
    }
  }
}

Generate the JSON object now.`;
}
