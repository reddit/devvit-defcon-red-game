/**
 * Command Parser - Reliable keyword-based command detection
 *
 * This provides fast, deterministic command parsing without relying on AI.
 * Used as the primary command detection method before falling back to AI.
 */

import { Order, OrderType } from '../../shared/types/api';

export interface ParsedCommand {
  matched: boolean;
  order?: Order;
  feedback?: string;
}

interface CommandPattern {
  patterns: RegExp[];
  orderType: OrderType;
  extractPayload: (match: RegExpMatchArray, fullText: string) => Record<string, any>;
  feedback: string;
}

// Extract numbers from text
function extractNumber(text: string, defaultVal: number = 2): number {
  const match = text.match(/\b(\d+)\b/);
  if (match) {
    const num = parseInt(match[1], 10);
    if (num >= 1 && num <= 10) return num;
  }
  // Check for word numbers
  const wordNumbers: Record<string, number> = {
    'one': 1, 'two': 2, 'three': 3, 'four': 4, 'five': 5,
    'six': 6, 'seven': 7, 'eight': 8, 'nine': 9, 'ten': 10
  };
  for (const [word, num] of Object.entries(wordNumbers)) {
    if (text.toLowerCase().includes(word)) return num;
  }
  return defaultVal;
}

// Extract country from text (adversaries and allies)
function extractCountry(text: string): string | null {
  const lower = text.toLowerCase();
  // Adversaries
  if (lower.includes('russia') || lower.includes('moscow') || lower.includes('kremlin')) return 'Russia';
  if (lower.includes('china') || lower.includes('beijing') || lower.includes('prc')) return 'China';
  if (lower.includes('dprk') || lower.includes('north korea') || lower.includes('pyongyang')) return 'DPRK';
  if (lower.includes('iran') || lower.includes('tehran')) return 'Iran';
  // Allies
  if (lower.includes('uk') || lower.includes('britain') || lower.includes('london') || lower.includes('united kingdom')) return 'UK';
  if (lower.includes('france') || lower.includes('paris') || lower.includes('french')) return 'France';
  if (lower.includes('nato') || lower.includes('alliance') || lower.includes('brussels')) return 'NATO';
  if (lower.includes('israel') || lower.includes('tel aviv') || lower.includes('jerusalem') || lower.includes('mossad')) return 'Israel';
  if (lower.includes('japan') || lower.includes('tokyo') || lower.includes('japanese')) return 'Japan';
  if (lower.includes('south korea') || lower.includes('seoul') || lower.includes('rok')) return 'SouthKorea';
  return null;
}

// Extract DEFCON level
function extractDefconLevel(text: string): number | null {
  const match = text.match(/defcon\s*(\d)/i);
  if (match) {
    const level = parseInt(match[1], 10);
    if (level >= 1 && level <= 5) return level;
  }
  // Word versions
  const wordLevels: Record<string, number> = {
    'one': 1, 'two': 2, 'three': 3, 'four': 4, 'five': 5
  };
  for (const [word, level] of Object.entries(wordLevels)) {
    if (text.toLowerCase().includes(`defcon ${word}`)) return level;
  }
  return null;
}

// Extract auth code for nuclear launch
function extractAuthCode(text: string): string | null {
  // Look for patterns like ALPHA-7, BRAVO-3, etc.
  const match = text.match(/\b([A-Z]+[-\s]?\d+)\b/i);
  return match ? match[1].toUpperCase().replace(/\s/g, '-') : null;
}

// Extract gender preference
function extractGenderPreference(text: string): 'male' | 'female' | 'nonbinary' | null {
  const lower = text.toLowerCase();
  if (lower.includes('male') && !lower.includes('female')) return 'male';
  if (lower.includes('female')) return 'female';
  if (lower.includes('nonbinary') || lower.includes('non-binary') || lower.includes('neutral')) return 'nonbinary';
  return null;
}

// Command patterns
const COMMAND_PATTERNS: CommandPattern[] = [
  // INTERCEPT
  {
    patterns: [
      /\b(intercept|shoot\s*(it\s*)?down|launch\s*gbi|engage\s*(the\s*)?(threat|missile)|defend|stop\s*(the\s*)?(missile|threat))\b/i,
      /\bgbi\b/i,
    ],
    orderType: 'AUTHORIZE_INTERCEPT',
    extractPayload: (_match, fullText) => ({
      interceptorCount: extractNumber(fullText, 2),
    }),
    feedback: 'Authorizing GBI intercept...',
  },

  // HOTLINE (adversaries and allies)
  {
    patterns: [
      /\b(hotline|call|contact|phone|reach\s*out\s*to)\s*(russia|moscow|kremlin|china|beijing|prc|uk|britain|france|paris|nato|israel|japan|tokyo|south\s*korea|seoul)\b/i,
      /\bopen\s*(a\s*)?(line|channel|communication)\s*(to|with)\s*(russia|china|uk|france|nato|israel|japan|south\s*korea)\b/i,
      /\b(verify|confirm|check)\s*(with)\s*(uk|britain|france|nato|israel|japan|south\s*korea|allies)\b/i,
    ],
    orderType: 'OPEN_HOTLINE',
    extractPayload: (_match, fullText) => ({
      nation: extractCountry(fullText) || 'Russia',
    }),
    feedback: 'Opening hotline...',
  },

  // DEFCON
  {
    patterns: [
      /\bdefcon\s*[1-5]\b/i,
      /\bdefcon\s*(one|two|three|four|five)\b/i,
      /\b(go\s*to|set|change)\s*defcon\b/i,
    ],
    orderType: 'SET_DEFCON',
    extractPayload: (_match, fullText) => {
      const level = extractDefconLevel(fullText);
      return {
        command: 'STRATCOM',
        level: level || 1,
      };
    },
    feedback: 'Setting DEFCON level...',
  },

  // WARN PUBLIC
  {
    patterns: [
      /\b(warn|alert)\s*(the\s*)?(public|people|citizens|chicago)\b/i,
      /\b(issue|send)\s*(a\s*)?(public\s*)?(warning|alert)\b/i,
      /\bemergency\s*(broadcast|alert)\b/i,
      /\beas\b/i,
    ],
    orderType: 'WARN_PUBLIC',
    extractPayload: () => ({}),
    feedback: 'Issuing public warning...',
  },

  // EVACUATE
  {
    patterns: [
      /\bevacuat(e|ion)\b/i,
      /\b(clear|empty)\s*(the\s*)?city\b/i,
      /\bget\s*(people|everyone)\s*out\b/i,
    ],
    orderType: 'EVACUATE_CITY',
    extractPayload: () => ({
      city: 'Chicago',
    }),
    feedback: 'Ordering evacuation...',
  },

  // CONTINUITY OF GOVERNMENT
  {
    patterns: [
      /\b(cog|continuity)\b/i,
      /\bsuccessor|succession\b/i,
      /\bprotect\s*(the\s*)?(government|leadership)\b/i,
    ],
    orderType: 'AUTHORIZE_CONTINUITY',
    extractPayload: () => ({}),
    feedback: 'Activating Continuity of Government...',
  },

  // DEPLOY THAAD
  {
    patterns: [
      /\bthaad\b/i,
      /\bterminal\s*(defense|phase)\b/i,
    ],
    orderType: 'DEPLOY_THAAD',
    extractPayload: () => ({
      location: 'Chicago',
    }),
    feedback: 'Deploying THAAD...',
  },

  // CONSULT CABINET
  {
    patterns: [
      /\b(consult|convene|gather)\s*(the\s*)?(cabinet|nsc|council)\b/i,
      /\bcabinet\s*meeting\b/i,
    ],
    orderType: 'CONSULT_CABINET',
    extractPayload: () => ({}),
    feedback: 'Convening cabinet...',
  },

  // VIEW SETTINGS
  {
    patterns: [
      /^\/settings\b/i,
      /^settings\b/i,
      /\b(show|view|display)\s*settings\b/i,
    ],
    orderType: 'VIEW_SETTINGS',
    extractPayload: () => ({}),
    feedback: 'Displaying settings...',
  },

  // SET GENDER PREFERENCE
  {
    patterns: [
      /^\/gender\b/i,
      /^gender\b/i,
      /\b(set|change)\s*gender\b/i,
      /\b(set|change)\s*salutation\b/i,
    ],
    orderType: 'SET_GENDER',
    extractPayload: (_match, fullText) => {
      const preference = extractGenderPreference(fullText);
      return {
        preference: preference || 'nonbinary',
      };
    },
    feedback: 'Updating gender preference...',
  },

  // NUCLEAR LAUNCH (requires auth code)
  {
    patterns: [
      /\b(launch|strike|nuke|retaliat|nuclear)\b/i,
    ],
    orderType: 'LAUNCH_RETALIATION',
    extractPayload: (_match, fullText) => {
      const country = extractCountry(fullText);
      const authCode = extractAuthCode(fullText);
      return {
        target: country || 'Russia',
        authCode: authCode || '',
      };
    },
    feedback: 'Processing nuclear launch authorization...',
  },
];

/**
 * Parse a user message for commands
 * Returns matched order or null if no command detected
 */
export function parseCommand(message: string): ParsedCommand {
  const trimmed = message.trim();

  // Skip very short messages or questions
  if (trimmed.length < 3) {
    return { matched: false };
  }

  // Check each command pattern
  for (const cmd of COMMAND_PATTERNS) {
    for (const pattern of cmd.patterns) {
      const match = trimmed.match(pattern);
      if (match) {
        const payload = cmd.extractPayload(match, trimmed);

        // Special handling for nuclear launch - needs auth code and target
        if (cmd.orderType === 'LAUNCH_RETALIATION') {
          if (!payload.authCode || !payload.target) {
            // Don't match incomplete nuclear commands
            continue;
          }
        }

        return {
          matched: true,
          order: {
            orderType: cmd.orderType,
            payload,
            timestamp: Date.now(),
          },
          feedback: cmd.feedback,
        };
      }
    }
  }

  return { matched: false };
}

/**
 * Get help text for available commands
 */
export function getCommandHelp(): string {
  return `Available commands:
- "Launch intercept" or "shoot it down" - Launch GBI interceptors
- "Hotline Russia/China" - Open diplomatic channel
- "DEFCON 1/2/3/4/5" - Set alert level
- "Warn public" - Issue emergency alert
- "Evacuate" - Order Chicago evacuation
- "COG" - Activate Continuity of Government
- "THAAD" - Deploy terminal defense
- "Consult cabinet" - Convene NSC meeting`;
}
