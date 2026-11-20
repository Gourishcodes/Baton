# BATON — ROUND 3 COMPREHENSIVE PROJECT REPORT & PRESENTATION BLUEPRINT

**Team Name:** I Ship Regrets  
**Lead Author:** Gourish Kuppast  
**Date:** November 20, 2026  
**Application:** Baton — Evidence-Linked, Clearance-Aware Engineering Handover Platform  
**Target Environment:** Python 3.11.9 | FastAPI 0.162.6 | Google GenAI SDK (v1.75.0) | SQLite  

---

## Executive Summary

Baton is a high-assurance, fail-closed engineering handover platform designed to capture, structure, and verify critical organizational knowledge when engineers leave a company. 

In traditional enterprise transitions, vital operational context is scattered across fragmented Slack chats, Jira boards, and scratchpad notes. Standard generative AI summarizers fail in this domain because they hallucinate facts, lack line-level traceability, and critically **leak restricted information** across organizational silos (e.g., exposing executive payroll, legal disputes, or severance terms to incoming engineers).

Baton solves this by enforcing an architectural invariant: **Language models propose; deterministic code verifies; cryptographic clearance isolates.**

- In **Round 2**, Baton proved its core deterministic verification pipeline on a synthetic 4-persona benchmark dataset.
- In **Round 3**, Baton expanded into a complete, production-hardened platform delivering the **Three Core Promises**:
  1. **Bring Your Own Data & Live LLM Synthesis:** Real file ingestion with label-partitioned Google Gemini API extraction.
  2. **Real Authentication, Clearances & Audit Logging:** Scrypt-secured accounts, dynamic multi-tenant clearances, and privacy-preserving access logs.
  3. **Permission-Safe Handover Export:** Single-source Markdown and Print exports with zero redaction leakage and verified equivalence.

---

## 1. Round 2 Foundation: The Deterministic Engine

Round 2 established the core offline proof-of-concept for Baton, anchored around a synthetic scenario simulating the handover of "Pingwire" (a microservice notification routing system for food delivery).

### 1.1 Source Ingestion & Line Numbering Engine
To eliminate ambiguity, all uploaded source files pass through `parsers.number_text`, which generates immutable, 1-based line identifiers:
- `C1:001` — Chat line 1
- `T1:005` — Task-board CSV row 5
- `N1:012` — Notes Markdown line 12

Every claim extracted by an LLM is required to cite these exact line IDs.

### 1.2 The Deterministic Rule Engine (`app/verify.py`)
Unlike standard generative systems where the model evaluates its own accuracy, Baton utilizes plain Python code (zero AI involvement) for post-extraction verification:
- **Citation Validation:** Asserts that every cited line ID physically exists in the database and belongs strictly to the call’s authorized clearance label set. Hallucinated line IDs are invalidated immediately.
- **Evidence Basis Assignment:** Claims with at least one verified citation receive a `Sourced` badge. Claims generated without direct line evidence are flagged as `Inferred`.
- **Supersession Engine:** Uses token overlap and temporal tracking to identify when newer facts override older assertions (e.g., an updated SLA or revised contract price). Superseded claims are marked `(Superseded)` and relegated strictly to a collapsible *History* section.
- **Cross-Label Conflict Detection:** Analyzes subject-attribute-value tuples to identify contradictory statements across different departments (e.g., team chat claiming a vendor renewal was approved at $400k, while a confidential finance sheet caps the budget at $300k).
- **Deterministic Gap Generation:** Automatically parses task-board rows to detect tickets without assignees or incomplete deliverables, formulating targeted questions for the departing engineer.

### 1.3 Baseline Access Control & Canary Protection
- Implemented 4 persona profiles: **Leaver** (Meera), **Successor** (Arjun), **Lead / Approver** (Divya), and **Viewer / Finance Ops** (Sameer).
- Developed `WireCheckMiddleware`: an ASGI response filter that scans outgoing HTML response streams for 9 planted canary strings (e.g., secret payroll numbers, confidential severance disputes), failing closed with a blank screen if unauthorized text leaks to an unauthorized persona.

---

## 2. Round 3: The Three Core Promises

Round 3 evolved Baton into a full multi-tenant, production-grade application.

```
       +-------------------------------------------------------------+
       |                     RAW USER SOURCES                        |
       |             (.txt chats, .csv tasks, .md notes)             |
       +-------------------------------------------------------------+
                                      |
                         [ Line Numbering Parser ]
                                      |
         +----------------------------+----------------------------+
         | (team)                     | (finance)                  | (hr)
         v                            v                            v
  [Gemini Call 1]              [Gemini Call 2]              [Gemini Call 3]
  (team lines only)            (finance lines only)         (hr lines only)
         |                            |                            |
         +----------------------------+----------------------------+
                                      |
                      [ Structured Claims & Gaps ]
                                      |
                    +-----------------------------------+
                    |   Deterministic Verification      |
                    |   - Citation Existence Check      |
                    |   - Evidence Basis (Sourced)      |
                    |   - Cross-Label Conflicts         |
                    |   - Temporal Supersession         |
                    +-----------------------------------+
                                      |
                  +-------------------+-------------------+
                  |                                       |
                  v                                       v
         [ Interactive Web UI ]                 [ Multi-Format Export ]
      - Live HTMX Status Polling             - Permission-Safe Markdown
      - Approver Decision Review             - Clean Print-to-PDF
      - Owner Access Audit Log               - Zero Redaction Markup
```

---

### Promise 1: Bring Your Own Data & Live LLM Synthesis

Users can upload their own raw operational archives and build a verified handover dossier in seconds.

#### A. Source Upload Ingestion Boundaries
Baton accepts real files via `POST /case/{case_id}/sources` with strict guardrails:
- Supported extensions: Plaintext Chat (`.txt`), Task Board (`.csv`), and Documentation Notes (`.md`).
- Strict limits enforced in `app/main.py`: Maximum 5 sources per case, 200 KB per file, and a maximum of 1,500 non-blank lines per case.
- Binary files and PDFs are explicitly rejected (`Binary PDF files are not allowed`) to maintain 100% deterministic text parsing and prevent binary payload attacks.

#### B. Google Gemini API Integration
- Built in `app/llm/gemini.py` utilizing the official `google-genai` SDK (v1.75.0) targeting `gemini-3.5-flash-lite`.
- Configured with `temperature=0.0` and enforced by typed Pydantic output schemas (`ExtractionResult`).
- Model calls are strictly sharded via **Isolation Call Partitioning**: team files are sent in one call, finance in another, and HR in a third. Prompts never combine disjoint clearance tiers.

#### C. Asynchronous HTMX Polling UI
- Extraction executes asynchronously in a background daemon thread.
- The UI polls `/case/{case_id}/run/status` via HTMX every second, rendering clear human-readable status (*"Reading 1 of 3 label groups"*) without arbitrary spinners or progress bars.
- Concludes with exact summary metrics: claims found, cited lines checked, conflicts flagged, and gaps identified.

#### D. Production Caching & Rate Throttling
- Results are cached by SHA256 key in `RUNTIME_CACHE_DIR`. Re-running identical files makes **zero outbound provider calls**.
- Rate limiters in `app/limits.py`: 3 runs per user per day, 1 concurrent run per case, 4.5-second minimum throttle between provider calls, and an emergency master kill-switch (`LIVE_ENABLED=0`).

---

### Promise 2: Real Authentication, Clearances & Audit Logging

Replaced demo toggles with an enterprise security and access audit boundary.

#### A. Real User Authentication
- Complete signup (`/signup`) and sign-in (`/login`) flows.
- Passwords hashed using Python standard library `hashlib.scrypt` with unique salts.
- Sessions managed via randomized tokens stored in SQLite and transmitted over `HttpOnly`, `SameSite=Lax`, `Secure` cookies.
- CSRF defense: `Origin` and `Referer` headers validated on all POST operations.

#### B. Multi-Tenant Case Scoping & Sole-Owner Protection
- Multi-tenancy enforced at the database query layer: every request resolves a `Principal` object bound to `case_id`.
- Memberships dynamically re-queried from SQLite on every request—clearance changes take effect immediately on the user's next request without session caching.
- **Sole-Owner Invariant:** A case must maintain at least one owner at all times. The system strictly refuses any role downgrade or invite redemption that would leave a case ownerless.

#### C. Owner Access Audit Log (`/case/{case_id}/access`)
- Every response delivering labelled items logs an event to the `access_log` table.
- **Privacy Guarantee:** The log records only who, when, the route, item IDs, kinds, and labels (e.g., `{"kind": "claim", "id": 14, "labels": ["team"]}`). **No claim text or line content is ever stored in the log.**
- Owner-only query tool answers: *"Who has seen items labelled [team/finance/hr]?"*, listing distinct viewers, item counts, and timestamps.
- Non-owners requesting `/access` receive a byte-identical 404 response.

#### D. The Byte-Identical 404 Invariant
To prevent timing, enumeration, and authorization probing attacks, the exact same 404 HTML body is returned for:
1. Non-existent items or cases.
2. Items existing outside the user's clearance.
3. Access requests by non-members.
4. Expired or reused invite links.

---

### Promise 3: Permission-Safe Handover Export

Baton guarantees that departing knowledge can be exported cleanly for stakeholders without accidental data exposure.

#### A. Unified Single Handover Builder
- The interactive screen, Markdown export (`/case/{case_id}/handover.md`), and Print view (`/case/{case_id}/handover/print`) are all powered by the single repository function `repo.build_handover(case_id, principal)`.
- Eliminates drift between what the user reviews on screen and what is written to disk.

#### B. Zero Redaction Markup
- Lower-clearance exports (e.g., for incoming Successors) **completely omit** restricted claims and citations.
- The exported dossier contains **zero** black redaction bars, zero hidden-item counts, and zero label tags. The document reads as a cohesive, complete document without revealing that higher-clearance items exist.

#### C. Export Hardening & Neutralization
- Markdown and HTML control characters are escaped in all claim texts and filenames.
- XSS injection payloads like `<script>` and `[x](javascript:alert(1))` are neutralized in both Markdown and HTML print stylesheets.
- Mandatory audit footer stamped on every export: Handover version, approver name, approval UTC timestamp, recipient username, and export timestamp.

---

## 3. Key Challenges & Engineering Solutions

### Challenge 1: Cross-Label Prompt Contamination
* **Problem:** Feeding an entire archive into one large prompt causes the LLM to absorb confidential HR/finance details and inadvertently leak them when drafting team-level claims.
* **Solution:** Developed **Isolation Call Partitioning** in `app/extract.py`. Source lines are segmented strictly by distinct label groups. The model is called independently for each label tier. Proved by unit test `test_isolation_call_partitioning` using a spy provider to verify that zero restricted tokens cross label boundaries.

### Challenge 2: Invite Privilege Escalation & Account Overwrite
* **Problem:** When an existing case owner clicked an invite link intended for a viewer, the system replaced their membership row, demoting them from owner and leaving the case without an administrator.
* **Solution:** Re-engineered `auth.redeem_invite` to be strictly idempotent. If an authenticated user is already a member of the case, the system displays an inline notice (*"You are already a member of this case"*) and leaves the invite token unconsumed. Enforced database checks prohibiting the demotion or deletion of the last owner.

### Challenge 3: Exception Safety Without Information Disclosure
* **Problem:** Outbound network timeouts, API rate limits, or malformed JSON from an external provider could crash the application or expose internal stack traces, system paths, and raw prompt texts to the client.
* **Solution:** Implemented route-boundary exception mapping in `app/limits.py`. All provider exceptions are caught and mapped to a fixed set of plain-language alerts (e.g., *"No API key is configured on the host. The demo case still works."*). Server logs capture technical details while client responses remain sanitized.

### Challenge 4: Runtime Environment Variable Isolation on Cloud Hosts
* **Problem:** When deploying to containerized hosts (such as Render), `.env` files are correctly excluded via `.gitignore`. The application booted with empty credentials, cleanly triggering the missing-key guardrail.
* **Solution:** Documented environment variable deployment patterns. Verified live Gemini generation with `gemini-3.5-flash-lite`, successfully validating live **Run #35 on Case 12** with 14 claims, 3 gaps, and 14 citation checks.

### Challenge 5: Responsive Mobile Usability (390px Viewport)
* **Problem:** On mobile screens (390px width), clearance tags wrapped onto multiple lines, user email addresses collided with the Sign Out button, and tables clipped horizontally.
* **Solution:** Engineered targeted CSS additions using pure design-system tokens: clearance badges collapse gracefully on small viewports, usernames truncate with an ellipsis on one line, and secondary table columns hide to prevent horizontal overflow.

---

## 4. Verification & QA Evidence Matrix

| Verification Vector | Tool / Command | Result | Evidence / Details |
| :--- | :--- | :---: | :--- |
| **Automated Test Suite** | `pytest -q` | **PASS** | **172 passed**, 1 warning in 293.33s across all modules. |
| **Canary Leak Detection** | `python -m app.leaktest` | **PASS** | **0 leaks** across 6,283 strings, 255 views, and 10 exports. 8 negative attack cases and 48 positive controls passed. |
| **Offline Accuracy Benchmark** | `python -m app.eval` | **PASS** | **100% recall and precision** on demo benchmark fixtures; zero hallucinated citations. |
| **Live Gemini Generation** | `extract_for_case` | **PASS** | **Run #35 on Case 12** extracted 14 claims, 3 gaps, and 14 validated citations using `gemini-3.5-flash-lite`. |
| **Authentication & RBAC** | `test_round3_auth.py` | **PASS** | Scrypt hashing, dynamic clearance enforcement, byte-identical 404s, and CSRF protection verified. |
| **Export Equivalence** | `test_round3_export.py` | **PASS** | Ordered claim texts and citation IDs match identically between HTML screen and Markdown export. |

---

## 5. Slide-by-Slide Presentation Blueprint

Use this 8-slide blueprint to build your pitch deck:

### Slide 1: Title & The Mission
* **Slide Title:** Baton: High-Assurance Engineering Knowledge Handovers
* **Team:** I Ship Regrets (Gourish Kuppast)
* **Subtitle:** Zero-Hallucination, Evidence-Linked Knowledge Transfer with Clearance Isolation
* **Core Message:** Turning chaotic engineer offboarding into structured, citation-verified, multi-level handover dossiers.

### Slide 2: The Problem: The Cost of Engineer Offboarding
* **Bullet 1:** Engineering departures create massive blind spots: context is lost in Slack chats, Jira tickets, and undocumented notes.
* **Bullet 2:** Standard AI summarizers hallucinate, make unsubstantiated claims, and cannot provide line-level audit trails.
* **Bullet 3:** Critical Security Risk: Generative AI summarization leaks sensitive data (executive compensation, pending litigation, proprietary vendor terms) across departmental boundaries.

### Slide 3: The Baton Architecture: Three Invariants
* **Point 1: Language Models Propose:** Google Gemini parses source documents and extracts structured claims constrained by Pydantic JSON schemas.
* **Point 2: Plain Code Verifies:** Deterministic Python rule engines verify every citation, detect contradictions, and assign evidence basis with zero AI hallucination.
* **Point 3: Cryptographic Clearances Isolate:** Role-based clearance tags (`team`, `finance`, `hr`) guarantee that users only see facts they are authorized to access.

### Slide 4: Round 2 Proof-of-Concept: The Deterministic Core
* **Point 1:** Synthetic "Pingwire" benchmark simulating real-world engineering handovers.
* **Point 2:** Deterministic rule engine (`verify.py`) computing citation validity, evidence ratings, and temporal supersessions.
* **Point 3:** Automated cross-label conflict detection flagging contradictory assertions across departments.
* **Point 4:** 9-Canary WireCheck middleware guaranteeing fail-closed security.

### Slide 5: Round 3: The Three Core Promises
* **Promise 1 (Bring Your Own Data):** Upload `.txt`, `.csv`, and `.md` files; live Gemini extraction sharded by label set with async HTMX polling.
* **Promise 2 (Real Auth & Access Logs):** Scrypt password hashing, dynamic multi-tenant clearances, sole-owner protection, and a privacy-preserving `/access` audit log.
* **Promise 3 (Permission-Safe Export):** Single-source Markdown and Print exports with zero redaction leakage and verified section equivalence.

### Slide 6: Engineering Triumphs & Hardening
* **Triumph 1:** Isolation Call Partitioning preventing cross-label prompt leakage in LLM contexts.
* **Triumph 2:** Idempotent invite redemption eliminating privilege escalation and preserving case ownership.
* **Triumph 3:** Boundary exception mapping preventing secret, prompt, or stack trace exposure during external API failures.
* **Triumph 4:** Pure-token responsive styling maintaining usability on 390px mobile viewports.

### Slide 7: Verification & Quality Metrics
* **Metric 1:** 172/172 Automated Unit & Integration Tests Passing.
* **Metric 2:** 0 Canary Leaks across 6,283 strings, 255 views, and 10 exports.
* **Metric 3:** 100% Benchmark Accuracy on offline evaluation fixtures.
* **Metric 4:** Live Google Gemini Run Verified: 14 claims, 3 gaps, and 14 citation checks on live case.

### Slide 8: Conclusion & Production Readiness
* **Bullet 1:** Fully operational, standalone architecture backed by lightweight SQLite storage.
* **Bullet 2:** Fail-closed security architecture designed for enterprise compliance and auditability.
* **Bullet 3:** Tested, verified, and ready for deployment.
