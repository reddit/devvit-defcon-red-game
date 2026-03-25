import type { ScenarioDslPackageV1 } from '../../shared/types/scenarioDsl';
import { getGeminiApiKey } from '../ai/gemini';
import {
  validateScenarioDslPackage,
  type ScenarioDslValidationSummary,
} from '../game/scenarioValidator';
import {
  buildScenarioDslGenerationPrompt,
  type ScenarioDslPromptInput,
} from './promptTemplate';

const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta';
const DEFAULT_GENERATION_MODEL = 'gemini-2.5-flash-lite';

export type ScenarioDslGenerationResult = {
  success: boolean;
  rawText: string;
  scenarioDsl?: ScenarioDslPackageV1;
  validation: ScenarioDslValidationSummary;
  error?: string;
};

type GeminiGenerateContentResponse = {
  candidates?: Array<{
    content?: {
      parts?: Array<{ text?: string }>;
    };
  }>;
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

async function callGeminiForScenarioDsl(prompt: string): Promise<string> {
  const apiKey = getGeminiApiKey();
  if (!apiKey) {
    throw new Error('Gemini API key is not configured.');
  }

  const endpoint = `${GEMINI_API_BASE}/models/${DEFAULT_GENERATION_MODEL}:generateContent?key=${apiKey}`;
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      contents: [
        {
          parts: [{ text: prompt }],
        },
      ],
      generationConfig: {
        temperature: 0.3,
        maxOutputTokens: 4096,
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

export async function generateScenarioDsl(
  input: ScenarioDslPromptInput
): Promise<ScenarioDslGenerationResult> {
  const prompt = buildScenarioDslGenerationPrompt(input);

  try {
    const rawText = await callGeminiForScenarioDsl(prompt);
    const jsonBlock = extractFirstJsonObject(rawText);
    if (!jsonBlock) {
      return {
        success: false,
        rawText,
        validation: {
          valid: false,
          version: undefined,
          errors: [{ path: '$', message: 'No JSON object detected in model output.' }],
          warnings: [],
        },
        error: 'Model output did not contain a parseable JSON object.',
      };
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(jsonBlock);
    } catch (parseError) {
      return {
        success: false,
        rawText,
        validation: {
          valid: false,
          version: undefined,
          errors: [{ path: '$', message: 'Generated JSON could not be parsed.' }],
          warnings: [],
        },
        error: parseError instanceof Error ? parseError.message : 'Unknown JSON parse error',
      };
    }

    const validation = validateScenarioDslPackage(parsed);
    if (!validation.valid) {
      return {
        success: false,
        rawText,
        validation,
        error: 'Generated scenario DSL failed validation.',
      };
    }

    return {
      success: true,
      rawText,
      scenarioDsl: parsed as ScenarioDslPackageV1,
      validation,
    };
  } catch (error) {
    return {
      success: false,
      rawText: '',
      validation: {
        valid: false,
        version: undefined,
        errors: [{ path: '$', message: 'Scenario generation request failed.' }],
        warnings: [],
      },
      error: error instanceof Error ? error.message : 'Unknown generation error',
    };
  }
}
