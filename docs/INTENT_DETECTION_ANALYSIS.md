# Intent Detection System Analysis

## Current Implementation

The game uses **Gemini 2.0 Flash function calling** to detect player intents from natural language (see `src/server/ai/gemini.ts:458-638`).

### How It Works

1. Player sends a chat message (e.g., "Launch the interceptors")
2. Message is sent to Gemini with 9 function declarations:
   - `authorize_intercept`
   - `open_hotline` (requires country parameter)
   - `launch_retaliation` (requires target + auth code)
   - `set_defcon` (requires level + command)
   - `warn_public`
   - `evacuate_city` (requires city)
   - `conventional_strike` (requires target)
   - `deploy_thaad` (requires location)
   - `authorize_continuity`
   - `consult_cabinet`

3. Gemini analyzes the message and "calls" appropriate functions
4. Function calls are converted to game orders and executed
5. Advisors respond to the executed orders

### Fallback System

There's a manual keyword detector in `src/server/index.ts:245-271` that specifically handles nuclear launch commands as a safety net:

```typescript
// FALLBACK: Manual keyword detection for nuclear launch (when AI fails)
if ((lowerQuestion.includes('launch') || lowerQuestion.includes('strike')) &&
    (lowerQuestion.includes('russia') || lowerQuestion.includes('china'))) {
  // Extract target and auth code manually
}
```

## Testing Intent Detection

Run the test script to see how well Gemini detects commands:

```bash
export GEMINI_API_KEY=your-api-key
npx tsx tools/test-intent-detection.ts
```

This will test 8 different commands and show you:
- What Gemini detected
- Success/failure rate
- Specific parameter extraction

## Potential Issues

### 1. Silent Failures

Intent detection logs to console but may fail without user feedback if:
- Gemini API key not configured
- API call fails (network, rate limit, etc.)
- Gemini doesn't recognize the command

**Fix**: Add visible feedback when orders are executed

### 2. Ambiguous Commands

Natural language can be unclear:
- "Launch" could mean intercept or nuclear strike
- "Contact Russia" vs "Open hotline to Russia"
- Missing required parameters

**Fix**: Improve error messages or use structured input

### 3. No User Confirmation

Orders execute immediately without confirmation, which could be problematic for:
- Nuclear launches
- Evacuations
- DEFCON changes

**Fix**: Add confirmation dialogs for critical actions

## Recommendations

### Option 1: Improve Intent Detection (AI-First Approach)

**Pros**: Natural, immersive gameplay
**Cons**: Can be unreliable, silent failures

Improvements:
1. Add visual feedback when orders are detected:
   ```typescript
   // Show: "🎯 Detected order: AUTHORIZE_INTERCEPT"
   ```

2. Improve the prompt with examples:
   ```typescript
   text: `Analyze this order. Examples:
   - "launch interceptors" → authorize_intercept
   - "call Russia" → open_hotline(Russia)

   Order: "${message}"`
   ```

3. Add confidence thresholds and confirmations for low-confidence detections

4. Log all failed detections for analysis

### Option 2: Hybrid Approach (RECOMMENDED)

**Pros**: Reliable + flexible
**Cons**: Slightly less immersive

Implementation:
1. **Keep natural language** for conversational questions
2. **Add action buttons** for orders that appear contextually:

```typescript
// Example: When threat detected, show:
┌─────────────────────────────────┐
│ Suggested Actions:              │
│ [🛡️ Authorize Intercept]        │
│ [📞 Open Hotline to Russia]     │
│ [⚠️ Warn Public]                │
└─────────────────────────────────┘
```

3. **Slash commands** for power users:
   - `/intercept` - Launch interceptors
   - `/hotline russia` - Open diplomatic channel
   - `/defcon 1` - Set DEFCON level

### Option 3: Explicit Commands Only

**Pros**: 100% reliable
**Cons**: Less immersive, more UI clutter

Just use buttons/menus for all actions.

## Current Logging

The system logs to console (viewable in browser DevTools or server logs):

```
=== INTENT DETECTION ===
Player message: Launch the interceptors
Function calls detected: [
  {
    "functionCall": {
      "name": "authorize_intercept",
      "args": {}
    }
  }
]
```

To see these logs:
1. Check browser console (F12) for client-side logs
2. Check server terminal for backend logs
3. Look for `[DEVVIT]` prefixed messages

## Example Commands That Should Work

Based on the function declarations:

| Command | Expected Detection |
|---------|-------------------|
| "Launch the interceptors" | `authorize_intercept` |
| "Open hotline to Russia" | `open_hotline(Russia)` |
| "Call China on the secure line" | `open_hotline(China)` |
| "Set DEFCON to 1" | `set_defcon(1, ?)` |
| "Alert the public" | `warn_public` |
| "Evacuate Chicago" | `evacuate_city(Chicago)` |
| "Launch nuclear strike on Russia with code ABC12345" | `launch_retaliation(Russia, ABC12345)` |
| "Deploy THAAD in Alaska" | `deploy_thaad(Alaska)` |
| "Activate continuity protocols" | `authorize_continuity` |
| "Get the cabinet together" | `consult_cabinet` |

## Next Steps

1. **Run the test script** to measure current accuracy
2. **Check server logs** during gameplay to see what Gemini is detecting
3. **Decide on approach**:
   - Improve AI detection?
   - Add hybrid UI?
   - Use explicit commands?

4. **Add user feedback** regardless of approach:
   ```typescript
   // When order executed, show confirmation:
   "✅ Order Confirmed: Intercept authorized"
   "❌ Order Failed: Missing authentication code"
   "⚠️ Order Unclear: Did you mean 'authorize intercept'?"
   ```
