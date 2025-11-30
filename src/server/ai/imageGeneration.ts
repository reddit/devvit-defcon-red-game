/**
 * Image generation service using Gemini 2.5 Flash
 * Generates cinematic images based on game outcome
 */

import { GameOutcome } from '../../shared/types/game';

// Timeline entries that need images
const TIMELINE_PERIODS = ['next_day', 'one_week', 'one_month', 'one_year', 'five_years'] as const;
type TimelinePeriod = (typeof TIMELINE_PERIODS)[number];

interface GeneratedImage {
  period: TimelinePeriod;
  imageData: string; // Base64 encoded image
  prompt: string;
}

/**
 * Generate a cinematic prompt based on game outcome and timeline period
 */
function generatePrompt(outcome: GameOutcome, period: TimelinePeriod): string {
  const baseStyle = 'Photorealistic cinematic still, 16:9 aspect ratio, dramatic lighting, film grain, documentary style photography';

  const isFalseAlarm = outcome.threatType === 'false_alarm';
  const isNuclearWar = outcome.globalWar;
  const chicagoDestroyed = outcome.chicagoOutcome === 'nuclear_detonation';
  const chicagoDamaged = outcome.chicagoOutcome === 'partial';
  const chicagoSafe = outcome.chicagoOutcome === 'safe';
  const playerLaunchedNukes = outcome.retaliationType === 'nuclear';

  // FALSE ALARM scenarios
  if (isFalseAlarm && !playerLaunchedNukes) {
    switch (period) {
      case 'next_day':
        return `${baseStyle}. News broadcast control room, multiple monitors showing "FALSE ALARM" headlines, exhausted journalists, emergency services standing down, relief mixed with confusion, dawn light through windows, American flag in background`;
      case 'one_week':
        return `${baseStyle}. Congressional hearing room, senators questioning military officials, early warning system diagrams on displays, tense atmosphere, American flags, C-SPAN style coverage`;
      case 'one_month':
        return `${baseStyle}. NORAD command center undergoing upgrades, technicians installing new sensor equipment, military personnel reviewing procedures, high-tech displays, cold war bunker aesthetic`;
      case 'one_year':
        return `${baseStyle}. Presidential press conference, leader addressing improved defense systems, reporters with cameras, White House briefing room, confident atmosphere`;
      case 'five_years':
        return `${baseStyle}. Modern missile defense facility, gleaming technology, international cooperation flags, scientists at workstations, hopeful technological future`;
    }
  }

  // FALSE ALARM but player launched nukes - catastrophic mistake
  if (isFalseAlarm && playerLaunchedNukes) {
    switch (period) {
      case 'next_day':
        return `${baseStyle}. Destroyed foreign city skyline, mushroom cloud aftermath, smoke and ash covering the sky, devastation, burning buildings, no people visible, apocalyptic atmosphere`;
      case 'one_week':
        return `${baseStyle}. Nuclear winter beginning, dark sky over ruined cityscape, ash falling like snow, abandoned vehicles, gray desolate landscape, haunting emptiness`;
      case 'one_month':
        return `${baseStyle}. International war crimes tribunal preparation, empty courtroom, flags of nations, harsh fluorescent lighting, documents on tables, solemn atmosphere`;
      case 'one_year':
        return `${baseStyle}. Memorial wall with millions of names, flowers and candles, grieving people silhouettes, overcast sky, solemn remembrance`;
      case 'five_years':
        return `${baseStyle}. Rebuilt city with memorial at center, glass monument reflecting sky, people walking past somberly, mix of new buildings and scars of destruction`;
    }
  }

  // NUCLEAR WAR - worst outcome
  if (isNuclearWar) {
    switch (period) {
      case 'next_day':
        return `${baseStyle}. Multiple mushroom clouds on horizon, destroyed modern city, fires burning, smoke filling sky, apocalyptic devastation, no survivors visible, ash and debris everywhere`;
      case 'one_week':
        return `${baseStyle}. Nuclear winter landscape, dark orange sky, abandoned highway with frozen vehicles, snow mixed with ash, dead trees, post-apocalyptic desolation`;
      case 'one_month':
        return `${baseStyle}. Underground bunker survivors, dim emergency lighting, people in radiation suits, makeshift living quarters, despair and exhaustion visible`;
      case 'one_year':
        return `${baseStyle}. Ruined cityscape covered in snow and ice, nuclear winter in full effect, frozen wasteland, collapsed buildings barely visible through eternal twilight`;
      case 'five_years':
        return `${baseStyle}. Small group of survivors around campfire in cave, primitive conditions, hope mixed with hardship, last remnants of humanity, haunting and somber`;
    }
  }

  // CHICAGO DESTROYED but no global war
  if (chicagoDestroyed) {
    switch (period) {
      case 'next_day':
        return `${baseStyle}. Chicago skyline with massive mushroom cloud, Lake Michigan in foreground reflecting the explosion, devastating destruction, emergency vehicles on distant roads`;
      case 'one_week':
        return `${baseStyle}. Refugee camp outside Chicago, tents and emergency shelters, displaced families, National Guard presence, Red Cross supplies, grief and shock`;
      case 'one_month':
        return `${baseStyle}. Chicago exclusion zone perimeter, hazmat-suited workers, radiation warning signs, destroyed city visible in distance through haze, military checkpoint`;
      case 'one_year':
        return `${baseStyle}. Memorial ceremony for Chicago, thousands of people gathered, eternal flame monument, American flags at half-staff, solemn remembrance`;
      case 'five_years':
        return `${baseStyle}. New Chicago being built miles from exclusion zone, construction cranes, modern architecture, mix of hope and memorial, old destroyed city visible on horizon`;
    }
  }

  // CHICAGO DAMAGED but survived (partial warhead failure)
  if (chicagoDamaged) {
    switch (period) {
      case 'next_day':
        return `${baseStyle}. Downtown Chicago with severe structural damage, collapsed buildings, emergency responders, smoke and dust, rescue operations underway, devastation without nuclear blast`;
      case 'one_week':
        return `${baseStyle}. Chicago recovery efforts, construction equipment clearing debris, workers in hardhats, damaged but standing buildings in background, organized chaos`;
      case 'one_month':
        return `${baseStyle}. Chicago memorial service, thousands gathered in Grant Park, temporary structures, American flags, city skyline showing reconstruction scaffolding`;
      case 'one_year':
        return `${baseStyle}. Chicago partially rebuilt, mix of new construction and repaired buildings, Willis Tower standing tall, resilient cityscape, signs of recovery`;
      case 'five_years':
        return `${baseStyle}. Thriving Chicago skyline, new memorial park where impact occurred, modern architecture mixed with restored landmarks, hopeful urban renewal`;
    }
  }

  // CHICAGO SAFE - best outcome
  if (chicagoSafe) {
    switch (period) {
      case 'next_day':
        return `${baseStyle}. Chicago streets with relieved citizens, news vans with "CRISIS AVERTED" headlines, people hugging, morning light on city skyline, hope and relief`;
      case 'one_week':
        return `${baseStyle}. Military ceremony honoring missile defense operators, medals being awarded, American flags, proud soldiers, NORAD command center in background`;
      case 'one_month':
        return `${baseStyle}. President signing defense funding bill, congressional leaders present, American flags, Oval Office, pens and documents, diplomatic optimism`;
      case 'one_year':
        return `${baseStyle}. New missile defense installation unveiling, military officials and press, advanced radar equipment, American technological pride, clear blue sky`;
      case 'five_years':
        return `${baseStyle}. International summit on nuclear de-escalation, world leaders at round table, flags of many nations, hopeful diplomatic atmosphere, modern conference hall`;
    }
  }

  // Default fallback
  return `${baseStyle}. Dramatic scene of crisis aftermath, American resilience, documentary photography style`;
}

/**
 * Call Gemini 2.5 Flash API to generate an image
 * Uses native image generation capability
 */
async function callGeminiImageGeneration(
  apiKey: string,
  fetchFn: typeof fetch,
  prompt: string
): Promise<string | null> {
  const startTime = Date.now();
  console.log('[IMAGE GEN] Starting API call...');
  console.log('[IMAGE GEN] Prompt:', prompt.slice(0, 200) + '...');

  try {
    const requestBody = {
      contents: [
        {
          parts: [
            {
              text: `Generate a photorealistic image for a documentary about a nuclear crisis. ${prompt}. Do not include any text, watermarks, or logos in the image. The image should be dramatic and cinematic.`,
            },
          ],
        },
      ],
      generationConfig: {
        responseModalities: ['image', 'text'],
        responseMimeType: 'text/plain',
      },
    };

    console.log('[IMAGE GEN] Request body:', JSON.stringify(requestBody).slice(0, 300) + '...');

    const response = await fetchFn(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-05-20:generateContent',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify(requestBody),
      }
    );

    console.log('[IMAGE GEN] Response status:', response.status);
    console.log('[IMAGE GEN] Response headers:', JSON.stringify(Object.fromEntries(response.headers.entries())));

    if (!response.ok) {
      const errorText = await response.text();
      console.error('[IMAGE GEN] API error:', response.status, errorText);
      return null;
    }

    const data = await response.json();
    const elapsed = Date.now() - startTime;
    console.log('[IMAGE GEN] Response received in', elapsed, 'ms');
    console.log('[IMAGE GEN] Response structure:', JSON.stringify({
      hasCandidates: !!data.candidates,
      candidatesLength: data.candidates?.length,
      hasContent: !!data.candidates?.[0]?.content,
      partsLength: data.candidates?.[0]?.content?.parts?.length,
      partTypes: data.candidates?.[0]?.content?.parts?.map((p: any) => ({
        hasText: !!p.text,
        hasInlineData: !!p.inlineData,
        mimeType: p.inlineData?.mimeType,
        dataLength: p.inlineData?.data?.length,
      })),
    }));

    // Extract image from response
    const parts = data.candidates?.[0]?.content?.parts;
    if (parts) {
      for (const part of parts) {
        if (part.inlineData?.mimeType?.startsWith('image/')) {
          const dataUrl = `data:${part.inlineData.mimeType};base64,${part.inlineData.data}`;
          console.log('[IMAGE GEN] SUCCESS - Image generated, data URL length:', dataUrl.length);
          return dataUrl;
        }
      }
    }

    console.error('[IMAGE GEN] No image in response. Full response:', JSON.stringify(data).slice(0, 1000));
    return null;
  } catch (error) {
    const elapsed = Date.now() - startTime;
    console.error('[IMAGE GEN] Error after', elapsed, 'ms:', error);
    return null;
  }
}

/**
 * Generate all timeline images for the endgame cinematic
 * Returns a map of period -> base64 image data URL
 */
export async function generateCinematicImages(
  apiKey: string | undefined,
  fetchFn: typeof fetch,
  outcome: GameOutcome
): Promise<Record<TimelinePeriod, string | null>> {
  const overallStart = Date.now();
  console.log('[IMAGE GEN] ========================================');
  console.log('[IMAGE GEN] Starting cinematic image generation');
  console.log('[IMAGE GEN] Outcome:', JSON.stringify({
    chicagoOutcome: outcome.chicagoOutcome,
    retaliationType: outcome.retaliationType,
    globalWar: outcome.globalWar,
    threatType: outcome.threatType,
  }));

  const results: Record<TimelinePeriod, string | null> = {
    next_day: null,
    one_week: null,
    one_month: null,
    one_year: null,
    five_years: null,
  };

  if (!apiKey) {
    console.error('[IMAGE GEN] ERROR: No API key configured!');
    return results;
  }

  console.log('[IMAGE GEN] API key present (length:', apiKey.length, ')');
  console.log('[IMAGE GEN] Starting generation for', TIMELINE_PERIODS.length, 'periods in parallel');

  // Generate images in parallel for speed
  const promises = TIMELINE_PERIODS.map(async (period, index) => {
    const periodStart = Date.now();
    console.log(`[IMAGE GEN] [${index + 1}/${TIMELINE_PERIODS.length}] Starting ${period}...`);

    const prompt = generatePrompt(outcome, period);
    console.log(`[IMAGE GEN] [${period}] Prompt generated (${prompt.length} chars)`);

    const imageData = await callGeminiImageGeneration(apiKey, fetchFn, prompt);
    const periodElapsed = Date.now() - periodStart;

    if (imageData) {
      console.log(`[IMAGE GEN] [${period}] SUCCESS in ${periodElapsed}ms - data length: ${imageData.length}`);
    } else {
      console.log(`[IMAGE GEN] [${period}] FAILED after ${periodElapsed}ms`);
    }

    return { period, imageData };
  });

  console.log('[IMAGE GEN] All promises created, waiting for completion...');
  const generated = await Promise.all(promises);
  const overallElapsed = Date.now() - overallStart;

  let successCount = 0;
  for (const { period, imageData } of generated) {
    results[period] = imageData;
    if (imageData) successCount++;
  }

  console.log('[IMAGE GEN] ========================================');
  console.log(`[IMAGE GEN] COMPLETE: ${successCount}/${TIMELINE_PERIODS.length} images generated in ${overallElapsed}ms`);
  console.log('[IMAGE GEN] ========================================');

  return results;
}

/**
 * Generate a single image for a specific timeline period
 * Useful for retrying failed generations
 */
export async function generateSingleImage(
  apiKey: string | undefined,
  fetchFn: typeof fetch,
  outcome: GameOutcome,
  period: TimelinePeriod
): Promise<string | null> {
  if (!apiKey) {
    console.error('[IMAGE GEN] No API key configured');
    return null;
  }

  const prompt = generatePrompt(outcome, period);
  return callGeminiImageGeneration(apiKey, fetchFn, prompt);
}

export type { TimelinePeriod, GeneratedImage };
