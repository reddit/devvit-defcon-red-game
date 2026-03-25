import { validateScenarioDslV1 } from '../../shared/scenarioDslSchema';
import type {
  ScenarioDslPackageV1,
  ScenarioDslVersion,
} from '../../shared/types/scenarioDsl';
import type { ScenarioDefinition } from '../../shared/types/game';

export type ScenarioDslValidationSummary = {
  valid: boolean;
  version?: ScenarioDslVersion;
  errors: Array<{ path: string; message: string }>;
  warnings: Array<{ path: string; message: string }>;
};

export type ScenarioTemplateValidationSummary = {
  valid: boolean;
  errors: Array<{ path: string; message: string }>;
  warnings: Array<{ path: string; message: string }>;
};

export type ScenarioBundleValidationSummary = {
  valid: boolean;
  errors: Array<{ path: string; message: string }>;
  warnings: Array<{ path: string; message: string }>;
  templateValidation: ScenarioTemplateValidationSummary;
  dslValidation: ScenarioDslValidationSummary;
};

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function pushIssue(
  collection: Array<{ path: string; message: string }>,
  path: string,
  message: string
): void {
  collection.push({ path, message });
}

export function validateScenarioDslPackage(candidate: unknown): ScenarioDslValidationSummary {
  const version =
    typeof candidate === 'object' &&
    candidate !== null &&
    'version' in candidate &&
    typeof (candidate as { version?: unknown }).version === 'string'
      ? ((candidate as { version: ScenarioDslVersion }).version as ScenarioDslVersion)
      : undefined;

  if (version !== '1.0') {
    return {
      valid: false,
      version,
      errors: [{ path: 'version', message: 'Unsupported scenario DSL version.' }],
      warnings: [],
    };
  }

  const result = validateScenarioDslV1(candidate);
  return {
    valid: result.valid,
    version,
    errors: result.errors,
    warnings: result.warnings,
  };
}

export function validateScenarioTemplateDefinition(
  candidate: unknown
): ScenarioTemplateValidationSummary {
  const errors: Array<{ path: string; message: string }> = [];
  const warnings: Array<{ path: string; message: string }> = [];

  if (!isObject(candidate)) {
    return {
      valid: false,
      errors: [{ path: '$', message: 'Scenario definition must be an object.' }],
      warnings,
    };
  }

  const scenario = candidate as ScenarioDefinition;

  if (!isNonEmptyString(scenario.id)) {
    pushIssue(errors, 'id', 'Scenario id is required.');
  }
  if (!isNonEmptyString(scenario.name)) {
    pushIssue(errors, 'name', 'Scenario name is required.');
  }
  if (!isNonEmptyString(scenario.summary)) {
    pushIssue(errors, 'summary', 'Scenario summary is required.');
  }
  if (!isNonEmptyString(scenario.briefingTitle)) {
    pushIssue(errors, 'briefingTitle', 'Briefing title is required.');
  }
  if (!isNonEmptyString(scenario.briefingText)) {
    pushIssue(errors, 'briefingText', 'Briefing text is required.');
  }
  if (!isNonEmptyString(scenario.radarSignature)) {
    pushIssue(errors, 'radarSignature', 'Radar signature is required.');
  }

  if (
    !['DPRK', 'Russia', 'China', 'Iran', 'None', 'USA'].includes(
      String(scenario.trueAttribution)
    )
  ) {
    pushIssue(errors, 'trueAttribution', 'Unsupported trueAttribution value.');
  }
  if (
    !['CRITICAL', 'SEVERE', 'ELEVATED', 'UNKNOWN'].includes(String(scenario.threatLevel))
  ) {
    pushIssue(errors, 'threatLevel', 'Unsupported threatLevel value.');
  }
  if (
    !['MISSILE_ALERT', 'RADAR_ANOMALY', 'INTELLIGENCE_WARNING'].includes(
      String(scenario.alertType)
    )
  ) {
    pushIssue(errors, 'alertType', 'Unsupported alertType value.');
  }

  if (typeof scenario.intentionalAttack !== 'boolean') {
    pushIssue(errors, 'intentionalAttack', 'intentionalAttack must be boolean.');
  }
  if (typeof scenario.warheadArmed !== 'boolean') {
    pushIssue(errors, 'warheadArmed', 'warheadArmed must be boolean.');
  }
  if (typeof scenario.isRealThreat !== 'boolean') {
    pushIssue(errors, 'isRealThreat', 'isRealThreat must be boolean.');
  }

  if (
    !['nuclear', 'conventional', 'none', 'unknown'].includes(String(scenario.warheadType))
  ) {
    pushIssue(errors, 'warheadType', 'Unsupported warheadType value.');
  }

  const comms = scenario.commsPatterns as unknown;
  if (!isObject(comms)) {
    pushIssue(errors, 'commsPatterns', 'commsPatterns is required.');
  } else {
    if (!isNonEmptyString(comms.DPRK)) {
      pushIssue(errors, 'commsPatterns.DPRK', 'DPRK comms pattern is required.');
    }
    if (!isNonEmptyString(comms.Russia)) {
      pushIssue(errors, 'commsPatterns.Russia', 'Russia comms pattern is required.');
    }
    if (!isNonEmptyString(comms.China)) {
      pushIssue(errors, 'commsPatterns.China', 'China comms pattern is required.');
    }
  }

  const modifiers = scenario.foreignPostureModifiers as unknown;
  if (!isObject(modifiers)) {
    pushIssue(errors, 'foreignPostureModifiers', 'foreignPostureModifiers is required.');
  } else {
    const russia = modifiers.Russia as unknown;
    const china = modifiers.China as unknown;
    const dprk = modifiers.DPRK as unknown;
    if (
      !isObject(russia) ||
      typeof russia.alertBias !== 'number' ||
      typeof russia.hairTriggerMod !== 'number'
    ) {
      pushIssue(
        errors,
        'foreignPostureModifiers.Russia',
        'Russia modifiers must include numeric alertBias and hairTriggerMod.'
      );
    }
    if (
      !isObject(china) ||
      typeof china.alertBias !== 'number' ||
      typeof china.hairTriggerMod !== 'number'
    ) {
      pushIssue(
        errors,
        'foreignPostureModifiers.China',
        'China modifiers must include numeric alertBias and hairTriggerMod.'
      );
    }
    if (!isObject(dprk) || typeof dprk.hairTriggerMod !== 'number') {
      pushIssue(
        errors,
        'foreignPostureModifiers.DPRK',
        'DPRK modifiers must include numeric hairTriggerMod.'
      );
    }
  }

  if (!Array.isArray(scenario.attributionTimeline)) {
    pushIssue(errors, 'attributionTimeline', 'attributionTimeline must be an array.');
  } else if (scenario.attributionTimeline.length === 0) {
    pushIssue(
      warnings,
      'attributionTimeline',
      'attributionTimeline is empty; gameplay may feel static without confidence updates.'
    );
  }

  if (!Array.isArray(scenario.events)) {
    pushIssue(errors, 'events', 'events must be an array.');
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  };
}

export function validateScenarioBundleCandidate(
  candidate: unknown
): ScenarioBundleValidationSummary {
  const bundle = isObject(candidate) ? candidate : {};
  const scenarioCandidate =
    (bundle.scenarioDefinition as unknown) ??
    (bundle.scenario as unknown) ??
    (bundle.template as unknown);
  const dslCandidate =
    (bundle.dslPackage as unknown) ??
    (bundle.scenarioDsl as unknown) ??
    (bundle.dsl as unknown);

  const templateValidation = validateScenarioTemplateDefinition(scenarioCandidate);
  const dslValidation = validateScenarioDslPackage(dslCandidate);
  const errors: Array<{ path: string; message: string }> = [
    ...templateValidation.errors.map((issue) => ({
      path: `scenarioDefinition.${issue.path}`,
      message: issue.message,
    })),
    ...dslValidation.errors.map((issue) => ({
      path: `dslPackage.${issue.path}`,
      message: issue.message,
    })),
  ];
  const warnings: Array<{ path: string; message: string }> = [
    ...templateValidation.warnings.map((issue) => ({
      path: `scenarioDefinition.${issue.path}`,
      message: issue.message,
    })),
    ...dslValidation.warnings.map((issue) => ({
      path: `dslPackage.${issue.path}`,
      message: issue.message,
    })),
  ];

  if (
    templateValidation.valid &&
    dslValidation.valid &&
    isObject(scenarioCandidate) &&
    isObject(dslCandidate)
  ) {
    const scenarioId = String((scenarioCandidate as { id?: unknown }).id || '');
    const dslScenarioId = String(
      (dslCandidate as { metadata?: { scenarioId?: unknown } }).metadata?.scenarioId || ''
    );
    if (scenarioId !== dslScenarioId) {
      pushIssue(
        errors,
        'bundle.scenarioId',
        `Scenario id mismatch between scenarioDefinition.id (${scenarioId}) and dslPackage.metadata.scenarioId (${dslScenarioId}).`
      );
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    templateValidation,
    dslValidation,
  };
}

export function assertValidScenarioDslPackage(candidate: unknown): ScenarioDslPackageV1 {
  const result = validateScenarioDslPackage(candidate);
  if (!result.valid) {
    const detail = result.errors.map((issue) => `${issue.path}: ${issue.message}`).join('; ');
    throw new Error(`Invalid scenario DSL package. ${detail}`);
  }
  return candidate as ScenarioDslPackageV1;
}

export function assertValidScenarioBundleCandidate(candidate: unknown): {
  scenarioDefinition: ScenarioDefinition;
  dslPackage: ScenarioDslPackageV1;
} {
  const result = validateScenarioBundleCandidate(candidate);
  if (!result.valid) {
    const detail = result.errors.map((issue) => `${issue.path}: ${issue.message}`).join('; ');
    throw new Error(`Invalid scenario bundle. ${detail}`);
  }

  const bundle = candidate as {
    scenarioDefinition: ScenarioDefinition;
    dslPackage: ScenarioDslPackageV1;
  };
  return {
    scenarioDefinition: bundle.scenarioDefinition,
    dslPackage: bundle.dslPackage,
  };
}
