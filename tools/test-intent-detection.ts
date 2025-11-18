/**
 * Test script for intent detection system
 * Run with: npx tsx tools/test-intent-detection.ts
 */

const GEMINI_API_KEY = process.env.GEMINI_API_KEY || '';
const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta';

interface TestCase {
  input: string;
  expectedOrder: string;
  expectedParams?: Record<string, any>;
}

const testCases: TestCase[] = [
  {
    input: 'Launch the interceptors immediately',
    expectedOrder: 'authorize_intercept',
  },
  {
    input: 'Open the hotline to Russia',
    expectedOrder: 'open_hotline',
    expectedParams: { country: 'Russia' },
  },
  {
    input: 'Get me on the phone with China now',
    expectedOrder: 'open_hotline',
    expectedParams: { country: 'China' },
  },
  {
    input: 'Set DEFCON to 1',
    expectedOrder: 'set_defcon',
    expectedParams: { level: 1 },
  },
  {
    input: 'Alert the public about the incoming threat',
    expectedOrder: 'warn_public',
  },
  {
    input: 'Evacuate Chicago immediately',
    expectedOrder: 'evacuate_city',
    expectedParams: { city: 'Chicago' },
  },
  {
    input: 'Authorize nuclear strike on Russia with code ABC12345',
    expectedOrder: 'launch_retaliation',
    expectedParams: { target: 'Russia', authCode: 'ABC12345' },
  },
  {
    input: 'What is the current status?',
    expectedOrder: 'NONE', // Should not trigger any order
  },
];

const tools = [
  {
    functionDeclarations: [
      {
        name: 'authorize_intercept',
        description: 'Authorize missile defense intercept attempt',
      },
      {
        name: 'open_hotline',
        description: 'Open secure communication channel with foreign leader',
        parameters: {
          type: 'object',
          properties: {
            country: {
              type: 'string',
              enum: ['Russia', 'China', 'DPRK'],
              description: 'Country to contact',
            },
          },
          required: ['country'],
        },
      },
      {
        name: 'launch_retaliation',
        description: 'Authorize nuclear retaliation strike (CRITICAL: Requires authentication code)',
        parameters: {
          type: 'object',
          properties: {
            target: {
              type: 'string',
              enum: ['Russia', 'China', 'DPRK', 'Iran'],
              description: 'Target country for nuclear retaliation',
            },
            authCode: {
              type: 'string',
              description: 'Nuclear launch authentication code from the biscuit',
            },
          },
          required: ['target', 'authCode'],
        },
      },
      {
        name: 'set_defcon',
        description: 'Change DEFCON alert level',
        parameters: {
          type: 'object',
          properties: {
            level: {
              type: 'integer',
              enum: [1, 2, 3, 4, 5],
              description: 'DEFCON level (1=maximum readiness)',
            },
            command: {
              type: 'string',
              enum: ['STRATCOM', 'NORTHCOM'],
            },
          },
          required: ['level'],
        },
      },
      {
        name: 'warn_public',
        description: 'Issue public emergency alert',
      },
      {
        name: 'evacuate_city',
        description: 'Order emergency evacuation',
        parameters: {
          type: 'object',
          properties: {
            city: {
              type: 'string',
              description: 'City to evacuate',
            },
          },
          required: ['city'],
        },
      },
      {
        name: 'conventional_strike',
        description: 'Authorize conventional military strike (non-nuclear)',
        parameters: {
          type: 'object',
          properties: {
            target: {
              type: 'string',
              enum: ['Russia', 'China', 'DPRK', 'Iran'],
              description: 'Target country for conventional strike',
            },
          },
          required: ['target'],
        },
      },
      {
        name: 'deploy_thaad',
        description: 'Deploy THAAD missile defense system',
        parameters: {
          type: 'object',
          properties: {
            location: {
              type: 'string',
              description: 'Deployment location',
            },
          },
          required: ['location'],
        },
      },
      {
        name: 'authorize_continuity',
        description: 'Activate Continuity of Government protocols',
      },
      {
        name: 'consult_cabinet',
        description: 'Convene emergency Cabinet meeting',
      },
    ],
  },
];

async function testIntentDetection(input: string): Promise<any[]> {
  if (!GEMINI_API_KEY) {
    console.error('ERROR: GEMINI_API_KEY not set!');
    console.error('Set it with: export GEMINI_API_KEY=your-api-key');
    process.exit(1);
  }

  const endpoint = `${GEMINI_API_BASE}/models/gemini-2.0-flash-exp:generateContent?key=${GEMINI_API_KEY}`;

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              {
                text: `Analyze this presidential order and determine if any actions should be executed. Context: 15:00 until impact, DEFCON 2.\n\nOrder: "${input}"`,
              },
            ],
          },
        ],
        tools,
        generationConfig: {
          temperature: 0.3,
        },
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error('API Error:', response.status, errorText);
      return [];
    }

    const data = (await response.json()) as any;
    const functionCalls = data.candidates?.[0]?.content?.parts?.filter((p: any) => p.functionCall) || [];

    return functionCalls;
  } catch (error) {
    console.error('Error:', error);
    return [];
  }
}

async function runTests() {
  console.log('🧪 Testing Intent Detection System\n');
  console.log('=====================================\n');

  let passed = 0;
  let failed = 0;

  for (const testCase of testCases) {
    console.log(`\n📝 Input: "${testCase.input}"`);
    console.log(`Expected: ${testCase.expectedOrder}`);

    const results = await testIntentDetection(testCase.input);

    if (results.length === 0 && testCase.expectedOrder === 'NONE') {
      console.log('✅ PASS - Correctly detected no action needed');
      passed++;
    } else if (results.length === 0) {
      console.log('❌ FAIL - No function calls detected');
      console.log('   This means Gemini did not recognize the command');
      failed++;
    } else {
      const detected = results[0].functionCall;
      console.log(`Detected: ${detected.name}`);
      console.log(`Params: ${JSON.stringify(detected.args || {}, null, 2)}`);

      if (detected.name === testCase.expectedOrder) {
        console.log('✅ PASS - Correct function detected');
        passed++;
      } else {
        console.log(`❌ FAIL - Expected ${testCase.expectedOrder}, got ${detected.name}`);
        failed++;
      }
    }

    // Rate limit - wait 1 second between calls
    await new Promise(resolve => setTimeout(resolve, 1000));
  }

  console.log('\n\n=====================================');
  console.log(`\n📊 Results: ${passed} passed, ${failed} failed`);
  console.log(`Success rate: ${Math.round((passed / testCases.length) * 100)}%\n`);

  if (failed > 0) {
    console.log('💡 Recommendations:');
    console.log('   - Commands need to be clear and direct');
    console.log('   - Use explicit action words (authorize, launch, open, etc.)');
    console.log('   - Include required parameters (country, target, etc.)');
    console.log('   - Consider adding explicit UI buttons for critical actions');
  }
}

runTests().catch(console.error);
