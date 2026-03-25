/**
 * Command Parser - slash and plain-English order detection
 *
 * Supports both:
 * - Explicit slash commands (e.g., /intercept, /hotline)
 * - Clear plain-English directives (e.g., "Authorize intercept now")
 */

import { Order, OrderType } from '../../shared/types/api';

export interface ParsedCommand {
  matched: boolean;
  order?: Order;
  feedback?: string;
}

interface SlashCommand {
  aliases: string[]; // e.g., ['intercept', 'gbi']
  orderType: OrderType;
  extractPayload: (args: string) => Record<string, any>;
  feedback: string;
}

// Extract numbers from text
function extractNumber(text: string, defaultVal: number = 2): number {
  const match = text.match(/\b(\d+)\b/);
  const raw = match?.[1];
  if (raw) {
    const num = parseInt(raw, 10);
    if (num >= 1 && num <= 10) return num;
  }
  // Check for word numbers
  const wordNumbers: Record<string, number> = {
    one: 1,
    two: 2,
    three: 3,
    four: 4,
    five: 5,
    six: 6,
    seven: 7,
    eight: 8,
    nine: 9,
    ten: 10,
  };
  for (const [word, num] of Object.entries(wordNumbers)) {
    if (text.toLowerCase().includes(word)) return num;
  }
  return defaultVal;
}

// Extract country from text (adversaries and allies)
function extractCountry(text: string): string | null {
  const lower = text.toLowerCase();

  const has = (pattern: RegExp): boolean => pattern.test(lower);

  // Adversaries
  if (has(/\b(russia|moscow|kremlin)\b/)) return 'Russia';
  if (has(/\b(china|beijing|prc)\b/)) return 'China';
  if (has(/\b(dprk|north korea|pyongyang)\b/)) return 'DPRK';
  if (has(/\b(iran|tehran)\b/)) return 'Iran';
  // Five Eyes Allies
  if (has(/\b(uk|britain|london|united kingdom)\b/)) return 'UK';
  if (has(/\b(canada|ottawa)\b/)) return 'Canada';
  if (has(/\b(australia|canberra)\b/)) return 'Australia';
  if (has(/\b(new zealand|newzealand|wellington)\b/)) return 'NewZealand';
  // Other Allies
  if (has(/\b(france|paris|french)\b/)) return 'France';
  if (has(/\b(nato|alliance|brussels)\b/)) return 'NATO';
  if (has(/\b(israel|tel aviv|jerusalem|mossad)\b/)) return 'Israel';
  if (has(/\b(japan|tokyo|japanese)\b/)) return 'Japan';
  if (has(/\b(south korea|southkorea|seoul|rok)\b/)) return 'SouthKorea';
  return null;
}

// Extract DEFCON level
function extractDefconLevel(text: string): number | null {
  const match = text.match(/\b([1-5])\b/);
  const raw = match?.[1];
  if (raw) {
    return parseInt(raw, 10);
  }
  // Word versions
  const wordLevels: Record<string, number> = {
    one: 1,
    two: 2,
    three: 3,
    four: 4,
    five: 5,
  };
  for (const [word, level] of Object.entries(wordLevels)) {
    if (text.toLowerCase().includes(word)) return level;
  }
  return null;
}

// Extract auth code for nuclear launch
function extractAuthCode(text: string): string | null {
  // Launch codes are 8-character alphanumeric strings (e.g., H7K3M2NP)
  // Characters used: ABCDEFGHJKLMNPQRSTUVWXYZ23456789 (no I, O, 0, 1 to avoid confusion)
  const match = text.match(/\b([A-HJ-NP-Z2-9]{8})\b/i);
  return match?.[1] ? match[1].toUpperCase() : null;
}

// Extract gender preference
function extractGenderPreference(text: string): 'male' | 'female' | 'nonbinary' | null {
  const lower = text.toLowerCase();
  if (lower.includes('male') && !lower.includes('female')) return 'male';
  if (lower.includes('female')) return 'female';
  if (lower.includes('nonbinary') || lower.includes('non-binary') || lower.includes('neutral')) return 'nonbinary';
  return null;
}

// Extract strike tempo (fast "hipshot" vs deliberate package)
function extractStrikeTempo(text: string): 'hipshot' | 'deliberate' {
  const lower = text.toLowerCase();
  if (
    lower.includes('hipshot') ||
    lower.includes('rapid') ||
    lower.includes('quick') ||
    lower.includes('immediate') ||
    /\b10\s*minute\b/.test(lower) ||
    /\bten\s*minute\b/.test(lower)
  ) {
    return 'hipshot';
  }
  if (
    lower.includes('deliberate') ||
    lower.includes('thorough') ||
    lower.includes('phased') ||
    lower.includes('full package')
  ) {
    return 'deliberate';
  }
  return 'deliberate';
}

// Extract allied partners mentioned in text
function extractAlliedPartners(text: string): string[] {
  const lower = text.toLowerCase();
  const allies: string[] = [];

  const allyMatchers: Array<[string, RegExp]> = [
    ['UK', /\b(uk|britain|united kingdom|london)\b/],
    ['Canada', /\b(canada|ottawa)\b/],
    ['Australia', /\b(australia|canberra)\b/],
    ['NewZealand', /\b(new zealand|newzealand|wellington)\b/],
    ['France', /\b(france|paris|french)\b/],
    ['NATO', /\b(nato|alliance|brussels)\b/],
    ['Israel', /\b(israel|tel aviv|jerusalem)\b/],
    ['Japan', /\b(japan|tokyo)\b/],
    ['SouthKorea', /\b(south korea|southkorea|seoul|rok)\b/],
  ];

  for (const [ally, matcher] of allyMatchers) {
    if (matcher.test(lower)) {
      allies.push(ally);
    }
  }

  return allies;
}

// Extract naval assets referenced in strike planning
function extractNavalAssets(text: string): string[] {
  const lower = text.toLowerCase();
  const assets: string[] = [];

  if (/\b(carrier|carrier strike group|csg)\b/.test(lower)) assets.push('CarrierStrikeGroup');
  if (/\b(destroyer|ddg|aegis)\b/.test(lower)) assets.push('AegisDestroyer');
  if (/\b(submarine|ssn|ssgn)\b/.test(lower)) assets.push('AttackSubmarine');
  if (/\b(cruiser|cg)\b/.test(lower)) assets.push('Cruiser');
  if (/\b(fleet|naval|task force)\b/.test(lower) && assets.length === 0) assets.push('NavalTaskForce');

  return assets;
}

function looksLikeQuestion(text: string): boolean {
  const lower = text.trim().toLowerCase();
  if (!lower) return false;
  if (lower.includes('?')) return true;
  return /^(what|why|how|when|where|who|which|can|could|would|should|is|are|do|does|did|will|may)\b/.test(
    lower
  );
}

function looksLikeDirective(text: string): boolean {
  const lower = text.trim().toLowerCase();
  if (!lower) return false;
  if (looksLikeQuestion(lower)) return false;

  // "we should" / "could we" style phrasing is usually deliberation, not execution
  if (/\b(should|could|would)\b/.test(lower) && !/\b(i order|i authorize|execute|do it|go ahead|proceed)\b/.test(lower)) {
    return false;
  }

  if (
    /^(please\s+)?(authorize|launch|fire|send|open|set|raise|lower|issue|order|deploy|activate|convene|consult|call|contact|abort|cancel|recall|evacuate|warn|alert|coordinate|prepare|task|execute|give|show|brief)\b/.test(
      lower
    )
  ) {
    return true;
  }

  if (/^(intercept|gbi|hotline|defcon|evacuate|cog|thaad|cabinet|strike|nuke|abort|naval|intel)\b/.test(lower)) {
    return true;
  }

  if (/\b(i order|i authorize|go ahead with|proceed with)\b/.test(lower)) {
    return true;
  }

  return false;
}

// Canonical command definitions used by slash and natural-language parsing
const SLASH_COMMANDS: SlashCommand[] = [
  // INTERCEPT
  {
    aliases: ['intercept', 'gbi'],
    orderType: 'AUTHORIZE_INTERCEPT',
    extractPayload: (args) => ({
      interceptorCount: extractNumber(args, 2),
    }),
    feedback: 'Authorizing GBI intercept...',
  },

  // HOTLINE
  {
    aliases: ['hotline', 'call', 'contact'],
    orderType: 'OPEN_HOTLINE',
    extractPayload: (args) => ({
      nation: extractCountry(args) || 'Russia',
    }),
    feedback: 'Opening hotline...',
  },

  // DEFCON
  {
    aliases: ['defcon'],
    orderType: 'SET_DEFCON',
    extractPayload: (args) => {
      const level = extractDefconLevel(args);
      return {
        command: 'STRATCOM',
        level: level || 1,
      };
    },
    feedback: 'Setting DEFCON level...',
  },

  // WARN PUBLIC / ALERT
  {
    aliases: ['alert', 'warn'],
    orderType: 'WARN_PUBLIC',
    extractPayload: () => ({}),
    feedback: 'Issuing public warning...',
  },

  // EVACUATE
  {
    aliases: ['evacuate', 'evac'],
    orderType: 'EVACUATE_CITY',
    extractPayload: () => ({
      city: 'Chicago',
    }),
    feedback: 'Ordering evacuation...',
  },

  // CONTINUITY OF GOVERNMENT
  {
    aliases: ['cog', 'continuity'],
    orderType: 'AUTHORIZE_CONTINUITY',
    extractPayload: () => ({}),
    feedback: 'Activating Continuity of Government...',
  },

  // DEPLOY THAAD
  {
    aliases: ['thaad'],
    orderType: 'DEPLOY_THAAD',
    extractPayload: () => ({
      location: 'Chicago',
    }),
    feedback: 'Deploying THAAD...',
  },

  // CONSULT CABINET
  {
    aliases: ['cabinet', 'nsc'],
    orderType: 'CONSULT_CABINET',
    extractPayload: () => ({}),
    feedback: 'Convening cabinet...',
  },

  // REQUEST INTEL / OPTIONS
  {
    aliases: ['intel', 'options'],
    orderType: 'REQUEST_INTEL',
    extractPayload: (args) => ({
      topic: args.trim() || 'general',
      query: args.trim() || 'current options',
    }),
    feedback: 'Compiling decision options...',
  },

  // EXECUTE DECLARATIVE SCENARIO ACTION
  {
    aliases: ['action'],
    orderType: 'EXECUTE_SCENARIO_ACTION',
    extractPayload: (args) => {
      const trimmed = args.trim();
      const firstSpace = trimmed.indexOf(' ');
      const actionId = (firstSpace === -1 ? trimmed : trimmed.slice(0, firstSpace)).trim();
      return {
        actionId,
      };
    },
    feedback: 'Executing scenario action...',
  },

  // REQUEST NAVAL OPTIONS
  {
    aliases: ['naval', 'fleet'],
    orderType: 'REQUEST_INTEL',
    extractPayload: (args) => ({
      topic: 'naval',
      query: args.trim() || 'naval posture',
    }),
    feedback: 'Requesting naval posture options...',
  },

  // VIEW SETTINGS
  {
    aliases: ['settings'],
    orderType: 'VIEW_SETTINGS',
    extractPayload: () => ({}),
    feedback: 'Displaying settings...',
  },

  // SET GENDER PREFERENCE
  {
    aliases: ['gender', 'salutation'],
    orderType: 'SET_GENDER',
    extractPayload: (args) => {
      const preference = extractGenderPreference(args);
      return {
        preference: preference || 'nonbinary',
      };
    },
    feedback: 'Updating gender preference...',
  },

  // CONVENTIONAL STRIKE (Tomahawk missiles - NOT nuclear)
  {
    aliases: ['strike', 'tomahawk', 'conventional'],
    orderType: 'CONVENTIONAL_STRIKE',
    extractPayload: (args) => {
      const country = extractCountry(args);
      return {
        target: country || null,
        strikeTempo: extractStrikeTempo(args),
        alliedPartners: extractAlliedPartners(args),
        navalAssets: extractNavalAssets(args),
      };
    },
    feedback: 'Authorizing conventional strike...',
  },

  // NUCLEAR LAUNCH (requires auth code and target)
  {
    aliases: ['nuke', 'launch', 'retaliate'],
    orderType: 'LAUNCH_RETALIATION',
    extractPayload: (args) => {
      const country = extractCountry(args);
      const authCode = extractAuthCode(args);
      return {
        target: country || null,
        authCode: authCode || '',
      };
    },
    feedback: 'Processing nuclear launch authorization...',
  },

  // ABORT NUCLEAR LAUNCH
  {
    aliases: ['abort', 'abort-launch', 'cancel-launch', 'abort-nuke'],
    orderType: 'ABORT_LAUNCH',
    extractPayload: (args) => {
      const country = extractCountry(args);
      return {
        target: country || null, // null = abort all
      };
    },
    feedback: 'Attempting to abort nuclear launch...',
  },

  // RECALL CONVENTIONAL STRIKE PACKAGES
  {
    aliases: ['recall', 'stand-down', 'recall-strike'],
    orderType: 'RECALL_BOMBERS',
    extractPayload: (args) => {
      const country = extractCountry(args);
      return {
        target: country || undefined,
      };
    },
    feedback: 'Recalling in-flight conventional strike packages...',
  },

  // CANCEL ORDER
  {
    aliases: ['cancel', 'cancel-order'],
    orderType: 'CANCEL_ORDER',
    extractPayload: (args) => {
      const lower = args.toLowerCase();
      const country = extractCountry(args);
      const parsedOrderType: OrderType | undefined =
        /\b(strike|tomahawk|conventional)\b/.test(lower)
          ? 'CONVENTIONAL_STRIKE'
          : /\b(nuke|nuclear|launch|retaliat)\b/.test(lower)
            ? 'LAUNCH_RETALIATION'
            : /\b(intercept|gbi)\b/.test(lower)
              ? 'AUTHORIZE_INTERCEPT'
              : undefined;
      return {
        orderType: parsedOrderType,
        target: country || undefined,
      };
    },
    feedback: 'Cancelling selected order...',
  },
];

function parseSlashAlias(commandName: string, args: string): ParsedCommand {
  for (const cmd of SLASH_COMMANDS) {
    if (cmd.aliases.includes(commandName)) {
      const payload = cmd.extractPayload(args);

      // Special handling for conventional strike - needs target
      if (cmd.orderType === 'CONVENTIONAL_STRIKE') {
        if (!payload.target) {
          return {
            matched: true,
            feedback: 'Conventional strike requires a target country. Example: /strike Russia',
          };
        }
      }

      // Special handling for nuclear launch - needs auth code and target
      if (cmd.orderType === 'LAUNCH_RETALIATION') {
        if (!payload.authCode || !payload.target) {
          return {
            matched: true,
            feedback: 'Nuclear launch requires both an authorization code and target country. Example: /nuke H7K3M2NP Russia',
          };
        }
      }

      // Scenario action execution requires action identifier
      if (cmd.orderType === 'EXECUTE_SCENARIO_ACTION') {
        if (!payload.actionId) {
          return {
            matched: true,
            feedback: 'Scenario action requires an action id. Example: /action verify_attribution',
          };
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

  return {
    matched: true,
    feedback: `Unknown command: /${commandName}. Type / to see available commands.`,
  };
}

function inferNaturalCommandAlias(message: string): string | null {
  const lower = message.toLowerCase();

  // Nuclear launch / abort should be checked first so they don't collide with generic "strike" parsing
  if (
    /\b(abort|recall|cancel)\b/.test(lower) &&
    /\b(launch|missile|nuke|nuclear)\b/.test(lower)
  ) {
    return 'abort';
  }

  // Conventional package recall and generic cancellation
  if (/\b(recall|stand down|withdraw)\b/.test(lower) && /\b(strike|tomahawk|package|bombers?)\b/.test(lower)) {
    return 'recall';
  }

  if (/\b(cancel|revoke|withdraw)\b/.test(lower) && /\b(order|orders|strike|tomahawk|conventional)\b/.test(lower)) {
    return 'cancel';
  }

  if (
    (/\b(nuke|nuclear|retaliat)\b/.test(lower) ||
      (/\blaunch\b/.test(lower) && !!extractAuthCode(message))) &&
    /\b(russia|china|dprk|north korea|iran)\b/.test(lower)
  ) {
    return 'nuke';
  }

  if (/\b(intercept|gbi|interceptor)\b/.test(lower)) {
    return 'intercept';
  }

  if (
    /\b(defcon)\b/.test(lower) ||
    /\b(raise alert level|set alert level)\b/.test(lower)
  ) {
    return 'defcon';
  }

  if (/\b(hotline|call|contact|talk to|speak with)\b/.test(lower) && !!extractCountry(message)) {
    return 'hotline';
  }

  if (/\b(continuity of government|continuity|cog)\b/.test(lower)) {
    return 'cog';
  }

  if (/\b(cabinet|nsc|national security council)\b/.test(lower)) {
    return 'cabinet';
  }

  if (/\b(thaad)\b/.test(lower)) {
    return 'thaad';
  }

  if (/\b(evacuate|evacuation)\b/.test(lower)) {
    return 'evacuate';
  }

  if (/\b(alert public|warn public|issue warning|public warning|emergency alert)\b/.test(lower)) {
    return 'alert';
  }

  if (
    /\b(strike|tomahawk|conventional)\b/.test(lower) &&
    /\b(russia|china|dprk|north korea|iran)\b/.test(lower)
  ) {
    return 'strike';
  }

  if (/\b(naval|fleet|carrier|destroyer|submarine|task force|aegis)\b/.test(lower)) {
    return 'naval';
  }

  if (/\b(allies|coalition|partner nations|coordinate with allies|nato)\b/.test(lower)) {
    return 'intel';
  }

  if (/\b(options|courses of action|coa|intel brief|intelligence update)\b/.test(lower)) {
    return 'intel';
  }

  return null;
}

/**
 * Parse a user message for executable commands
 * Returns matched order or null if no command detected.
 */
export function parseCommand(message: string): ParsedCommand {
  const trimmed = message.trim();

  if (!trimmed) {
    return { matched: false };
  }

  // Parse explicit slash command first
  if (trimmed.startsWith('/')) {
    const spaceIndex = trimmed.indexOf(' ');
    const commandName = (spaceIndex === -1 ? trimmed.slice(1) : trimmed.slice(1, spaceIndex)).toLowerCase();
    const args = spaceIndex === -1 ? '' : trimmed.slice(spaceIndex + 1);
    return parseSlashAlias(commandName, args);
  }

  // Parse clear plain-English directives
  if (!looksLikeDirective(trimmed)) {
    return { matched: false };
  }

  const inferredAlias = inferNaturalCommandAlias(trimmed);
  if (!inferredAlias) {
    return { matched: false };
  }

  return parseSlashAlias(inferredAlias, trimmed);
}

/**
 * Get help text for available commands.
 * These actions can be issued as slash commands OR plain-English directives.
 */
export function getCommandHelp(): string {
  return `Available commands:
- /intercept [count] - Launch GBI interceptors (default: 2)
- /hotline <country> - Open diplomatic channel (Russia, China, DPRK, Iran, UK, France, etc.)
- /defcon <1-5> - Set DEFCON level
- /alert - Issue public warning
- /evacuate - Order Chicago evacuation
- /cog - Activate Continuity of Government
- /thaad - Deploy terminal defense
- /cabinet - Convene NSC meeting
- /intel [topic] - Request structured options/intelligence brief
- /action <actionId> - Execute scenario-defined action (DSL runtime scenarios)
- /naval [tasking] - Request naval posture and asset options
- /intel allies <countries> - Request allied coordination options
- /strike <country> - Conventional strike (Tomahawk missiles, NOT nuclear)
- /nuke <code> <country> - Nuclear strike (requires auth code)
- /abort [country] - Abort nuclear launch (10% failure rate)
- /recall [country] - Recall in-flight conventional strike packages
- /cancel [order] - Cancel pending or in-flight orders (e.g., strike)
- /settings - View settings
- /gender <male|female|nonbinary> - Set salutation preference

Plain-English examples:
- "Authorize intercept now"
- "Open hotline to Russia"
- "Set DEFCON to 1"
- "Coordinate with allies and give me coalition options"
- "Launch a deliberate strike on Iran with UK support"`;
}
