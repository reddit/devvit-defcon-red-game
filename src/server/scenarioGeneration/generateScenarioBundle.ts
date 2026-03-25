import { getGeminiApiKey } from '../ai/gemini';
import {
  validateScenarioBundleCandidate,
  type ScenarioBundleValidationSummary,
} from '../game/scenarioValidator';
import {
  buildScenarioBundleGenerationPrompt,
  type ScenarioBundlePromptInput,
} from './promptTemplate';
import type { ScenarioDefinition } from '../../shared/types/game';
import type { ScenarioDslPackageV1 } from '../../shared/types/scenarioDsl';

const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta';
const DEFAULT_GENERATION_MODEL = 'gemini-2.5-flash-lite';

type GeminiGenerateContentResponse = {
  candidates?: Array<{
    content?: {
      parts?: Array<{ text?: string }>;
    };
  }>;
};

export type GeneratedScenarioBundle = {
  scenarioDefinition: ScenarioDefinition;
  dslPackage: ScenarioDslPackageV1;
};

export type ScenarioBundleGenerationResult = {
  success: boolean;
  rawText: string;
  bundle?: GeneratedScenarioBundle;
  validation: ScenarioBundleValidationSummary;
  error?: string;
};

function extractFirstJsonObject(text: string): string | null {
  const start = text.indexOf('{');
  if (start < 0) {
    return null;
  }

  let depth = 0;
  let inString = false;
  let escaping = false;
  for (let i = start; i < text.length; i += 1) {
    const ch = text[i];
    if (escaping) {
      escaping = false;
      continue;
    }
    if (ch === '\\') {
      escaping = true;
      continue;
    }
    if (ch === '"') {
      inString = !inString;
      continue;
    }
    if (inString) {
      continue;
    }
    if (ch === '{') {
      depth += 1;
    } else if (ch === '}') {
      depth -= 1;
      if (depth === 0) {
        return text.slice(start, i + 1);
      }
    }
  }

  return null;
}

async function callGeminiForScenarioBundle(prompt: string): Promise<string> {
  const apiKey = getGeminiApiKey();
  if (!apiKey) {
    throw new Error('Gemini API key is not configured.');
  }

  const endpoint = `${GEMINI_API_BASE}/models/${DEFAULT_GENERATION_MODEL}:generateContent?key=${apiKey}`;
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0.35,
        maxOutputTokens: 8192,
      },
    }),
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Gemini generation failed (${response.status}): ${body}`);
  }

  const data = (await response.json()) as GeminiGenerateContentResponse;
  const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) {
    throw new Error('Gemini did not return text output.');
  }
  return text;
}

function normalizeScenarioId(scenarioId: string): string {
  return scenarioId
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '');
}

export function parseScenarioBundleFromRawText(rawText: string): {
  parsed: unknown | null;
  parseError?: string;
} {
  const jsonBlock = extractFirstJsonObject(rawText);
  if (!jsonBlock) {
    return {
      parsed: null,
      parseError: 'No JSON object detected in model output.',
    };
  }

  try {
    return { parsed: JSON.parse(jsonBlock) };
  } catch (error) {
    return {
      parsed: null,
      parseError: error instanceof Error ? error.message : 'Unknown JSON parse error',
    };
  }
}

function enforceBundleIds(
  candidate: unknown,
  scenarioId: string,
  input: ScenarioBundlePromptInput
): unknown {
  if (typeof candidate !== 'object' || candidate === null) {
    return candidate;
  }

  const bundle = candidate as {
    scenarioDefinition?: Record<string, unknown>;
    dslPackage?: Record<string, unknown>;
  };
  if (!bundle.scenarioDefinition || !bundle.dslPackage) {
    return candidate;
  }

  const next = structuredClone(candidate) as {
    scenarioDefinition: Record<string, unknown>;
    dslPackage: {
      metadata?: Record<string, unknown>;
    } & Record<string, unknown>;
  };
  next.scenarioDefinition.id = scenarioId;

  if (!next.scenarioDefinition.name && input.title) {
    next.scenarioDefinition.name = input.title;
  }
  if (!next.scenarioDefinition.summary && input.summary) {
    next.scenarioDefinition.summary = input.summary;
  }

  if (!next.dslPackage.metadata || typeof next.dslPackage.metadata !== 'object') {
    next.dslPackage.metadata = {};
  }
  next.dslPackage.metadata.scenarioId = scenarioId;
  if (!next.dslPackage.metadata.title) {
    next.dslPackage.metadata.title = input.title;
  }
  if (!next.dslPackage.metadata.summary) {
    next.dslPackage.metadata.summary = input.summary;
  }
  next.dslPackage.metadata.publishState = 'published';

  return next;
}

function invalidValidation(message: string): ScenarioBundleValidationSummary {
  return {
    valid: false,
    errors: [{ path: '$', message }],
    warnings: [],
    templateValidation: {
      valid: false,
      errors: [{ path: '$', message: 'Scenario template validation did not run.' }],
      warnings: [],
    },
    dslValidation: {
      valid: false,
      version: undefined,
      errors: [{ path: '$', message: 'DSL validation did not run.' }],
      warnings: [],
    },
  };
}

export async function generateScenarioBundle(
  input: ScenarioBundlePromptInput
): Promise<ScenarioBundleGenerationResult> {
  const normalizedScenarioId = normalizeScenarioId(input.scenarioId);
  if (!normalizedScenarioId) {
    return {
      success: false,
      rawText: '',
      validation: invalidValidation('scenarioId is required.'),
      error: 'scenarioId is required.',
    };
  }

  const normalizedInput: ScenarioBundlePromptInput = {
    ...input,
    scenarioId: normalizedScenarioId,
  };

  try {
    const prompt = buildScenarioBundleGenerationPrompt(normalizedInput);
    const rawText = await callGeminiForScenarioBundle(prompt);

    const { parsed, parseError } = parseScenarioBundleFromRawText(rawText);
    if (!parsed) {
      return {
        success: false,
        rawText,
        validation: invalidValidation(parseError || 'Model output could not be parsed.'),
        error: parseError || 'Model output could not be parsed.',
      };
    }

    const normalizedBundle = enforceBundleIds(parsed, normalizedScenarioId, normalizedInput);
    const validation = validateScenarioBundleCandidate(normalizedBundle);
    if (!validation.valid) {
      return {
        success: false,
        rawText,
        validation,
        error: 'Generated scenario bundle failed validation.',
      };
    }

    const bundle = normalizedBundle as GeneratedScenarioBundle;
    return {
      success: true,
      rawText,
      bundle,
      validation,
    };
  } catch (error) {
    return {
      success: false,
      rawText: '',
      validation: invalidValidation('Scenario generation request failed.'),
      error: error instanceof Error ? error.message : 'Unknown generation error',
    };
  }
}
