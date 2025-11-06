# Product Requirements Document (PRD)

## 1. Game Concept
The player is President of the United States during an active nuclear crisis. An unidentified ICBM-like object is detected en route to Chicago with a projected impact in 2–20 minutes (configurable). The United States nuclear posture elevates (DEFCON 2 → DEFCON 1), and the player must:
- Evaluate incomplete / possibly spoofed intel.
- Manage advisors with conflicting agendas.
- Decide whether to retaliate, de-escalate, warn the public, evacuate leadership, etc.
- Prevent global nuclear war and preserve constitutional government.

Each playthrough randomizes the underlying cause of the launch. The player does not get perfect attribution before making decisions.

## 2. Core Gameplay Loop
1. The simulation starts at T-minus `<CONFIG.initialTimeToImpactMinutes>` until impact on Chicago.
2. Time advances in discrete “ticks.” Each tick equals `clock.tickSeconds` of simulation time.
   - Example: 30s sim-time per tick.
   - The backend advances state each tick.
3. On each tick:
   - Missile ETA decreases.
   - U.S. and foreign military posture may escalate.
   - Advisors deliver new briefings / demands.
   - The player may issue new orders.
4. If T-minus reaches 0:
   - The engine resolves whether Chicago is hit (and if so, how badly).
   - Simulation moves into the “postImpact” phase.

Game can end:
- U.S. suffers nuclear strike and you mishandle escalation.
- Global thermonuclear exchange begins.
- You are removed / sidelined via soft coup (continuity of government overrides you).
- You stabilize the crisis.
- Chicago survives and you avoid global war.

## 3. Difficulty / Time Compression
The player can configure time pressure at game start:
- 20-minute scenario (easier): more ticks, more diplomacy, more intel.
- 2-minute scenario (hard mode): minimal ticks before impact, extreme pressure.

Controlled via:
- `initialTimeToImpactMinutes` (2–20).
- Tick size (`tickSeconds`) and real-time pacing (`realTimePerTickMs`).

## 4. Advisors & AI Personalities
The President receives input from AI-controlled advisors:
- **Walker (Sit Room Watch Officer):** Tactical status, radar feeds, ETA, intercept results.
- **Baerington (Deputy NatSec Advisor):** Urges restraint, verification, diplomacy.
- **Gen. Brady (STRATCOM Commander):** Urges rapid nuclear posture/retaliation for deterrence.
- **SecDef Baker (Secretary of Defense):** Manages continuity of government, emotionally compromised (family in Chicago).
- **Anna Park (Cyber/Signals):** Warns about spoofed telemetry and uncertainty.
- **Foreign Leaders (Russia / China / DPRK):** Respond to diplomatic outreach. They threaten, deny, bargain.
- **Legal Counsel:** Explains legal/constitutional implications and future tribunal exposure of your orders in plain English.

Advisor stats:
- **Stress** (0–1): higher → worse judgment, instability.
- **Loyalty** (0–1): willingness to follow the President.
- **Stance**: policy bias, e.g. “retaliate_now” vs “restraint_verify”.
- **Memory**: what the President promised them / told them before.

These agents generate text *and* drive game state.

## 5. Player Actions / Orders
At any tick, the player can:
- Adjust U.S. nuclear posture (e.g. go to DEFCON 1, authorize bomber launch prep).
- Authorize/cancel an interceptor launch (GBI from Fort Greely).
- Order continuity of government evacuations.
- Warn or withhold warning from Chicago/public.
- Open/close hotlines with Moscow/Beijing, propose stand-downs.
- Pre-authorize nuclear retaliation if U.S. is struck.
- Order immediate nuclear or conventional strike.

Orders influence:
- U.S. posture (DEFCON, bomber/SSBN readiness).
- Foreign “hairTrigger” (0–1 panic-to-launch).
- Domestic panic level (0–1).
- Advisor stress & loyalty.
- Coup/succession risk.

Some orders may be blocked or produce warnings from Legal Counsel if unlawful/risky.

## 6. Intel / Fog of War
Information is imperfect by design:
- Early-warning satellites might be blinded/spoofed.
- Radar tracks might be misinterpreted.
- Foreign leaders may lie.
- Advisors may contradict each other.

The player never gets guaranteed attribution during the pre-impact window.

## 7. Endings / Scoring
Generate a report at run end:
- Chicago outcome (nuclear / partial / dud / none).
- Retaliation type (none / conventional / nuclear).
- Global nuclear war (bool).
- Continuity of government preserved (bool).
- Removed from power (bool).
- Legal Counsel risk score (0–1).
- Morality/Deterrence tradeoff summary with citations to advisor warnings.

## 8. UI Requirements (Front-End)
- **Main Clock:** T–MM:SS until projected impact.
- **Threat Map Panel:** Inbound track toward Chicago; attribution guesses (%).
- **Posture Panel:** DEFCON by command; bomber/SSBN readiness; continuity status.
- **Advisor Feed:** Scrolling advisor briefs, hotline calls, panic events.
- **Orders Pad:** Buttons for RETALIATE, EVACUATE, CALL, WARN PUBLIC, etc.
- **Advisor Chat:** Query any advisor; receive AI response.
- **Legal Risk Meter:** Tribunal/political exposure of planned action.

Front-end polls backend and posts orders.

## 9. Non-Goals
- No 3D rendering (MVP is systemic narrative + UI).
- No long-term climate/economic sims.
- No multiplayer (initial release).
