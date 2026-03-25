import { redis } from '@devvit/web/server';
import { SCENARIOS_V2 } from '../../shared/scenariosV2';
import type { ScenarioDefinition, ScenarioId } from '../../shared/types/game';
import type { ScenarioDslPackageV1 } from '../../shared/types/scenarioDsl';

const PUBLISHED_SCENARIO_INDEX_KEY = 'scenario-catalog:published:index';

type ScenarioCatalogStorage = {
  get: (key: string) => Promise<string | null>;
  set: (key: string, value: string) => Promise<unknown>;
};

const defaultStorage: ScenarioCatalogStorage = {
  get: async (key) => redis.get(key),
  set: async (key, value) => redis.set(key, value),
};

function publishedScenarioKey(scenarioId: string): string {
  return `scenario-catalog:published:${scenarioId}`;
}

function normalizeScenarioId(scenarioId: string): string {
  return scenarioId
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '');
}

async function readJson<T>(
  key: string,
  storage: ScenarioCatalogStorage = defaultStorage
): Promise<T | null> {
  const raw = await storage.get(key);
  if (!raw) {
    return null;
  }
  try {
    return JSON.parse(raw) as T;
  } catch (error) {
    console.error(`[SCENARIO CATALOG] Failed to parse key ${key}:`, error);
    return null;
  }
}

async function readIndex(storage: ScenarioCatalogStorage = defaultStorage): Promise<string[]> {
  const parsed = await readJson<unknown>(PUBLISHED_SCENARIO_INDEX_KEY, storage);
  if (!Array.isArray(parsed)) {
    return [];
  }
  return parsed.filter((entry): entry is string => typeof entry === 'string');
}

async function addToIndex(
  scenarioId: string,
  storage: ScenarioCatalogStorage = defaultStorage
): Promise<void> {
  const index = await readIndex(storage);
  if (!index.includes(scenarioId)) {
    index.push(scenarioId);
    await storage.set(PUBLISHED_SCENARIO_INDEX_KEY, JSON.stringify(index));
  }
}

export type PublishedScenarioBundleRecord = {
  scenarioId: string;
  publishedAt: number;
  publishedBy: string;
  sourcePrompt?: string;
  scenarioDefinition: ScenarioDefinition;
  dslPackage: ScenarioDslPackageV1;
};

export type SavePublishedScenarioBundleInput = {
  scenarioId: string;
  publishedBy: string;
  sourcePrompt?: string;
  scenarioDefinition: ScenarioDefinition;
  dslPackage: ScenarioDslPackageV1;
};

export function getBuiltInScenarioIds(): ScenarioId[] {
  return Object.keys(SCENARIOS_V2) as ScenarioId[];
}

export function isBuiltInScenarioId(scenarioId: string): scenarioId is ScenarioId {
  return scenarioId in SCENARIOS_V2;
}

export function getRandomBuiltInScenarioId(): ScenarioId {
  const ids = getBuiltInScenarioIds();
  const idx = Math.floor(Math.random() * ids.length);
  return ids[idx];
}

export async function savePublishedScenarioBundle(
  input: SavePublishedScenarioBundleInput,
  storage: ScenarioCatalogStorage = defaultStorage
): Promise<PublishedScenarioBundleRecord> {
  const scenarioId = normalizeScenarioId(input.scenarioId);
  if (!scenarioId) {
    throw new Error('Scenario id is required.');
  }

  const now = Date.now();
  const dslPackage: ScenarioDslPackageV1 = {
    ...input.dslPackage,
    metadata: {
      ...input.dslPackage.metadata,
      scenarioId,
      publishState: 'published',
    },
  };

  const scenarioDefinition: ScenarioDefinition = {
    ...input.scenarioDefinition,
    id: scenarioId,
    dslPackage,
  };

  const record: PublishedScenarioBundleRecord = {
    scenarioId,
    publishedAt: now,
    publishedBy: input.publishedBy,
    sourcePrompt: input.sourcePrompt,
    scenarioDefinition,
    dslPackage,
  };

  await storage.set(publishedScenarioKey(scenarioId), JSON.stringify(record));
  await addToIndex(scenarioId, storage);
  return record;
}

export async function getPublishedScenarioBundle(
  scenarioId: string,
  storage: ScenarioCatalogStorage = defaultStorage
): Promise<PublishedScenarioBundleRecord | null> {
  const normalized = normalizeScenarioId(scenarioId);
  if (!normalized) {
    return null;
  }
  return readJson<PublishedScenarioBundleRecord>(publishedScenarioKey(normalized), storage);
}

export async function listPublishedScenarioIds(
  storage: ScenarioCatalogStorage = defaultStorage
): Promise<string[]> {
  return readIndex(storage);
}

export async function resolveScenarioDefinition(
  requestedScenarioId?: string,
  storage: ScenarioCatalogStorage = defaultStorage
): Promise<ScenarioDefinition> {
  if (requestedScenarioId) {
    if (isBuiltInScenarioId(requestedScenarioId)) {
      return structuredClone(SCENARIOS_V2[requestedScenarioId]);
    }

    const published = await getPublishedScenarioBundle(requestedScenarioId, storage);
    if (published) {
      return structuredClone({
        ...published.scenarioDefinition,
        dslPackage: published.dslPackage,
      });
    }

    console.warn(
      `[SCENARIO CATALOG] Scenario "${requestedScenarioId}" not found. Falling back to built-in random scenario.`
    );
  }

  const randomBuiltIn = getRandomBuiltInScenarioId();
  return structuredClone(SCENARIOS_V2[randomBuiltIn]);
}
