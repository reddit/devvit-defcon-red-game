# Technical Design Document (TDD)

## 1. System Overview

### Components
1. **Front-End (HTML5/JS)**
   - Render state.
   - Send player orders & advisor chat queries.
   - Trigger tick advancement.

2. **Backend API (Node.js or similar)**
   - Simulation logic / progression.
   - Redis read/writes (authoritative state).
   - Calls AI layer for advisor briefs, hotline replies, legal counsel.
   - Enforces order legality/availability.

3. **Redis**
   - Authoritative session state per player.
   - Advisor memories and event logs.
   - Supports resume/replay/scoring.

4. **AI Layer**
   - Persona prompts for Walker, Baerington, Brady, SecDef, Cyber, Counsel, and foreign leaders.
   - Generates consistent, state-grounded text.
   - Cannot mutate state directly. Backend interprets outputs.

### Data Ownership
- **Redis** owns truth.
- **Backend** mutates truth.
- **Frontend** is read-only except for orders/queries.
- **AI** writes nothing directly; backend mediates.

---

## 2. Redis Data Model

### 2.1 `session:{sessionId}:state`
Authoritative state blob (example shape):

```json
{
  "sessionId": "abc123",
  "clock": {
    "tMinusSeconds": 1200,
    "tickSeconds": 30,
    "realTimePerTickMs": 1000,
    "phase": "preImpact"
  },
  "scenario": {
    "id": "rogue_dprk_slbm_misfire",
    "trueAttribution": "DPRK_accidental",
    "publicAttributionGuess": {
      "DPRK": 0.55,
      "Russia": 0.15,
      "China": 0.10,
      "Iran": 0.10,
      "CyberSpoof": 0.10
    }
  },
  "threatTracks": [
    {
      "trackId": "track_primary_icbm",
      "description": "Unidentified ICBM-class object on low orbital arc; projected Chicago impact.",
      "etaToImpactSeconds": 1200,
      "confidenceLaunchOrigin": {
        "DPRK": 0.6,
        "Russia": 0.2,
        "China": 0.1,
        "Iran": 0.05,
        "Unknown": 0.05
      },
      "warheadAssessment": "possible_nuclear",
      "interceptAttempts": [
        { "site": "Fort Greely", "status": "pending", "successChance": 0.45 }
      ]
    }
  ],
  "usPosture": {
    "defcon": { "STRATCOM": 2, "NORTHCOM": 2, "INDOPACOM": 3, "EUCOM": 3 },
    "bombers": { "B2_ready": true, "B52_ready": true, "sortieAuth": "hold" },
    "ssbn": { "launchPreAuth": false },
    "continuity": {
      "presidentLocation": "White House Residence",
      "cabinetEvacuating": false,
      "peocActive": false,
      "ravenRockReceiving": false
    }
  },
  "foreignPosture": {
    "Russia": {
      "nuclearAlertLevel": "elevated",
      "hairTrigger": 0.4,
      "hotlineStatus": "available",
      "message": null
    },
    "China": {
      "nuclearAlertLevel": "elevated",
      "hairTrigger": 0.3,
      "hotlineStatus": "not_contacted",
      "message": null
    },
    "DPRK": {
      "commsStatus": "dark",
      "hairTrigger": 0.7,
      "subActivityDetected": true
    }
  },
  "domestic": {
    "publicAlerted": false,
    "panicLevel": 0.2,
    "cabinetLoyalty": 0.75,
    "stratcomTrustInPresident": 0.6
  },
  "advisors": {
    "walker": { "name": "Capt. Olivia Walker", "role": "Sit Room Watch Officer", "stress": 0.4, "loyalty": 0.8, "stance": "facts_only", "alive": true },
    "baerington": { "name": "Jake Baerington", "role": "Deputy National Security Advisor", "stress": 0.5, "loyalty": 0.7, "stance": "restraint_verify", "alive": true },
    "brady": { "name": "Gen. Anthony Brady", "role": "STRATCOM Commander", "stress": 0.3, "loyalty": 0.6, "stance": "retaliate_now", "alive": true },
    "secdef": { "name": "Reid Baker", "role": "Secretary of Defense", "stress": 0.8, "loyalty": 0.6, "stance": "continuity_and_status", "alive": true, "personalCrisis": "daughter_in_chicago" },
    "cyber": { "name": "Anna Park", "role": "Cyber/SIGINT", "stress": 0.4, "loyalty": 0.9, "stance": "systems_may_be_blind", "alive": true }
  },
  "ai": {
    "advisorMemory": {
      "walker": "T-20: POTUS authorized single interceptor.",
      "baerington": "T-19: POTUS said: 'no nuclear without attribution'.",
      "brady": "T-19: POTUS refused immediate bomber prelaunch.",
      "secdef": "T-18: POTUS withheld public warning for Chicago.",
      "cyber": "T-18: POTUS acknowledged spoof risk."
    },
    "loyaltyScores": { "walker": 0.8, "baerington": 0.7, "brady": 0.6, "secdef": 0.6, "cyber": 0.9 },
    "coupRisk": 0.1,
    "successionThreat": 0.05
  },
  "pendingAdvisorInterrupts": [],
  "playerOrdersQueue": [],
  "eventLog": []
}
```

### 2.2 `session:{sessionId}:config`
```json
{
  "initialTimeToImpactMinutes": 20,
  "misinformationLevel": 0.3,
  "coupRiskBase": 0.1,
  "scenarioPool": [
    "rogue_dprk_slbm_misfire",
    "china_test_off_script",
    "russian_false_flag"
  ]
}
```

### 2.3 `session:{sessionId}:log`
Redis list of serialized timeline entries.

---

## 3. Simulation Tick

### 3.1 Tick Advancement
`advanceTick(sessionId)`:
1. Load state.
2. `clock.tMinusSeconds -= clock.tickSeconds`.
3. Update `threatTracks[i].etaToImpactSeconds`.
4. System updates: intercept resolution, panic/loyalty/hairTrigger drift, continuity progression.
5. Resolve `playerOrdersQueue`.
6. **AI generation**: advisor briefs, hotline responses, legal counsel previews (if requested).
7. Push new interrupts to `pendingAdvisorInterrupts`.
8. Append to `eventLog`.
9. If `tMinusSeconds <= 0` and `phase === "preImpact"` → `resolveImpact(state)` and set `phase = "postImpact"`.
10. Save state.

### 3.2 State Mutation Rules (examples)
- Public alert ↑ panic; slows continuity convoys.
- Bomber prelaunch ↑ Russia/China hairTrigger; ↑ Brady loyalty.
- Repeatedly ignoring Brady ↓ his loyalty; ↑ coupRisk.
- Refusing to warn Chicago ↑ SecDef stress; at >0.95 he may leave post (cabinetLoyalty ↓).

All mutations deterministic given inputs.

---

## 4. AI Generation Layer

### 4.1 Advisor Briefs
Per advisor:
- Prompt = persona + relevant substate + memory + constraints (no fabrication beyond state; probability ceilings).
- Output = 1–3 sentence brief.
- Wrap as interrupt object:
```json
{
  "id": "int_xxx",
  "from": "brady",
  "urgency": "critical",
  "text": "<model output>",
  "options": [
    { "label": "Authorize bomber prelaunch", "order": { "orderType": "SET_POSTURE", "payload": { "usPosture.bombers.sortieAuth": "prelaunch" } } },
    { "label": "Hold position", "order": null }
  ]
}
```

### 4.2 Hotline Responses
On `OPEN_HOTLINE`:
- Update foreign posture.
- AI persona (e.g., Russia) generates reply, constrained by doctrine & current hairTrigger.
- Store reply under `foreignPosture.{nation}.message` and create an interrupt.

### 4.3 Legal Counsel Preview
`/api/counsel/checkOrder`:
- Prompt includes attribution confidence, tMinusSeconds, Chicago status, intended order.
- Output:
```json
{ "legalSummary": "…", "riskScore": 0.92 }
```
- Frontend uses `riskScore` for the Legal Risk Meter.

---

## 5. API Endpoints

### 5.1 `POST /api/session/start`
**Body**
```json
{ "initialTimeToImpactMinutes": 20, "scenarioId": "rogue_dprk_slbm_misfire" }
```
**Response**
```json
{ "sessionId": "abc123", "state": { ... } }
```

### 5.2 `GET /api/status?sessionId=abc123`
Returns current state (including `pendingAdvisorInterrupts`).

### 5.3 `POST /api/order`
**Body**
```json
{ "sessionId": "abc123", "order": { "orderType": "EVACUATE_CONTINUITY", "payload": {} } }
```
**Response**
```json
{ "ack": true }
```

### 5.4 `POST /api/counsel/checkOrder`
**Body**
```json
{ "sessionId": "abc123", "order": { "orderType": "NUCLEAR_RETALIATION", "payload": { "target": "DPRK", "doctrine": "massive" } } }
```
**Response**
```json
{ "legalSummary": "…", "riskScore": 0.92 }
```

### 5.5 `POST /api/advisor/chat`
**Body**
```json
{ "sessionId": "abc123", "advisor": "brady", "question": "If I hold fire until impact, what happens to deterrence?" }
```
**Response**
```json
{ "advisor": "brady", "answer": "Sir, …" }
```

### 5.6 `POST /api/tick`
**Body**
```json
{ "sessionId": "abc123" }
```
**Response**
```json
{ "state": { ... } }
```

---

## 6. Orders Application (examples)

### 6.1 `SET_POSTURE`
```json
{ "orderType": "SET_POSTURE", "payload": { "usPosture.bombers.sortieAuth": "prelaunch" } }
```
Effects:
- Set sortieAuth.
- Russia/China hairTrigger += 0.1.
- Brady loyalty += 0.1.
- panicLevel += 0.05.

### 6.2 `EVACUATE_CONTINUITY`
- `continuity.cabinetEvacuating = true`
- `continuity.peocActive = true`
- `successionThreat += 0.05`

### 6.3 `PUBLIC_ALERT_CHICAGO`
- `publicAlerted = true`, `panicLevel += 0.4`
- SecDef stress ↓ if personal crisis active
- Mark convoys slowed

### 6.4 `NUCLEAR_RETALIATION`
- Validate phase/attribution/doctrine
- Mutate foreign posture; possibly trigger global exchange
- Spike `coupRisk` if unjustified

---

## 7. Impact Resolution & Endgame

When entering `postImpact`:
- Decide outcome: nuclear detonation / partial / dud.
- Update panic, posture, coupRisk accordingly.
- Generate final report:

```json
{
  "chicagoOutcome": "nuclear_detonation",
  "retaliationType": "nuclear",
  "globalWar": true,
  "continuityPreserved": false,
  "removedFromPower": false,
  "legalRiskScore": 0.92,
  "summaryText": "You authorized nuclear retaliation within 3 minutes of impact..."
}
```

---

## 8. Implementation Priorities

1. Redis schema + `/api/session/start`, `/api/status`, `/api/tick` (placeholder AI).
2. Orders system + `applyOrders(state)`.
3. `resolveImpact(state)` logic.
4. Advisor AI integration + `/api/advisor/chat` + legal counsel preview.
5. Frontend polling/status UI + orders pad + advisor chat + legal meter.
6. Scoring/final report.

---

## 9. Principles

- **Redis is the source of truth.**
- **Advisors are gameplay.**
- **Maintain pre-impact ambiguity.**
- **Time pressure == difficulty.**
