# BATON: High-Assurance Knowledge Transfer & Handover Synthesis Engine
## Round 3 Engineering Specification, Audit Dossier & Final Submission Report

---

### Document Control & Attribution
* **Project Name:** Baton (Round 3 Final Implementation)
* **Team Name:** I Ship Regrets
* **Lead Author & Engineer:** Gourish Kuppast
* **Date of Submission:** November 20, 2026
* **Classification:** Production-Grade Technical Report & Formal Submission Document
* **Runtime Environment:** Python 3.11.9 | FastAPI 0.162.6 | Google GenAI SDK (v1.75.0) | SQLite 3 | Uvicorn 0.42.0

---

## 1. Executive Summary & Design Philosophy

Baton is an enterprise knowledge transfer platform engineered to eliminate knowledge attrition when key technical personnel leave an organization. In modern engineering teams, operational knowledge, architectural decisions, and vendor dependencies are scattered across unstructured communication channels—Slack chats, Jira boards, scratchpad Markdown notes, and emails. 

Standard generative AI tools fail catastrophically in this problem space:
1. **Hallucination & Fabrication:** Large Language Models invent facts, misattribute responsibilities, and synthesize unsubstantiated timelines.
2. **Lack of Auditability:** Extracted summaries cannot be mapped back to specific source sentences or line-level evidence.
3. **Cross-Departmental Data Leakage:** Unpartitioned LLM summarization indiscriminately merges sensitive records, exposing executive compensation, confidential severance negotiations, or proprietary contract terms to general staff.

Baton resolves this through a foundational, fail-closed invariant:
> **Language models propose claims; deterministic rule engines verify citations; and cryptographic clearances isolate data.**

In **Round 2**, Baton proved this core deterministic verification pipeline on a synthetic 4-persona benchmark dataset.  
In **Round 3**, Baton expanded into a production-grade multi-tenant architecture delivering three core promises:
* **Promise 1: Bring Your Own Data & Live LLM Synthesis:** Ingestion of user archives with label-partitioned Google Gemini API extraction.
* **Promise 2: Enterprise Authentication, Dynamic Clearances & Privacy-Preserving Access Logs:** Scrypt-secured accounts, dynamic multi-tenant clearances, sole-owner invariants, and an access audit log tracking delivered IDs only.
* **Promise 3: Permission-Safe Handover Export:** Single-source Markdown and Print exports with zero redaction leakage and verified equivalence.

---

## 2. System Architecture & End-to-End Pipeline

Baton is built as a single-process, low-overhead service backed by SQLite and rendered via server-side Jinja2/HTMX templates styled with a strictly tokenized 10-color stylesheet (zero npm or Node.js dependencies).

```
 +--------------------------------------------------------------------------+
 |                      RAW USER ARCHIVE INGESTION                          |
 |            Plaintext Chats (.txt) | Task Boards (.csv) | Notes (.md)     |
 +--------------------------------------------------------------------------+
                                      |
                     [ Line Numbering Parser Engine ]
                      (Immutable 1-based Line IDs)
                                      |
        +-----------------------------+-----------------------------+
        | (team label)                | (finance label)             | (hr label)
        v                             v                             v
  [Gemini Call 1]               [Gemini Call 2]               [Gemini Call 3]
  (team lines only)             (finance lines only)          (hr lines only)
        |                             |                             |
        +-----------------------------+-----------------------------+
                                      |
                       [ Structured JSON Claim Pydantic ]
                                      |
                    +------------------------------------+
                    |   Deterministic Verification       |
                    |   (Plain Python, Zero AI)          |
                    |   1. Line Citation Validation      |
                    |   2. Evidence Basis Assignment     |
                    |   3. Cross-Label Conflicts         |
                    |   4. Temporal Supersession         |
                    |   5. Deterministic Gap Creation    |
                    +------------------------------------+
                                      |
                +---------------------+---------------------+
                |                                           |
                v                                           v
       [ Interactive Web UI ]                    [ Export Subsystem ]
    - Multi-Tenant RBAC Clearances             - Permission-Safe Markdown (.md)
    - Live Async HTMX Polling                  - Clean Print-to-PDF View
    - Owner-Only Access Audit Log              - Zero Redaction Markup
    - Byte-Identical Fail-Closed 404           - Mandatory Cryptographic Footer
```

### 2.1 The Ingestion and Numbering Engine
All ingested files pass through `parsers.number_text`, generating permanent line anchors:
* `C1:001` — Chat export 1, line 1
* `T1:005` — Task-board CSV row 5
* `N1:012` — Notes Markdown line 12

These line identifiers serve as immutable citation anchors for the lifetime of the case.

### 2.2 The Isolation Call Partitioning Pattern
To guarantee that sensitive data never enters the prompt context of unauthorized clearance levels, `app/extract.py` groups source files strictly by disjoint label sets before invoking the language model:
* Sources labelled `team` are processed in Call 1.
* Sources labelled `finance` are processed in Call 2.
* Sources labelled `hr` are processed in Call 3.

No prompt ever contains text from more than one clearance tier.

---

## 3. Round 2 Foundation: The Deterministic Core (Recap)

Round 2 established the core offline proof-of-concept for Baton, anchored around a synthetic benchmark simulating the departure of a lead engineer from "Pingwire" (a microservice notification routing system for food delivery).

### 3.1 The Deterministic Rule Engine (`app/verify.py`)
Baton strips the language model of any authority over verification. Verification is executed entirely by deterministic Python code:
* **Citation Validation:** Validates that every cited line ID physically exists in the database and belongs strictly to the call’s authorized label set. Fabricated or cross-label citations are immediately marked invalid.
* **Evidence Basis Assignment:** Claims with at least one verified citation receive an immutable `Sourced` badge. Claims generated without direct line evidence are flagged as `Inferred`.
* **Temporal Supersession Engine:** Identifies when newer statements override older facts (e.g., an updated SLA or revised contract price). Superseded claims are marked `(Superseded)` and relegated strictly to a collapsible *History* section.
* **Cross-Label Conflict Detection:** Analyzes subject-attribute-value tuples to identify contradictory statements across different departments (e.g., team chat claiming a vendor renewal was approved at $400k, while a confidential finance sheet caps the budget at $300k).
* **Deterministic Gap Generation:** Automatically parses task-board rows to detect tickets without assignees or incomplete deliverables, formulating targeted questions for the departing engineer to resolve.

### 3.2 Baseline Access Control & Canary Protection
* Established 4 persona profiles: **Leaver** (Meera), **Successor** (Arjun), **Lead / Approver** (Divya), and **Viewer / Finance Ops** (Sameer).
* Developed `WireCheckMiddleware`: an ASGI response filter that scans outgoing HTML response streams for 9 planted canary strings (e.g., secret payroll numbers, confidential severance disputes), failing closed with a blank screen if unauthorized text leaks to an unauthorized persona.

---

## 4. Round 3 Scope: The Three Core Promises

Round 3 transitioned Baton into a multi-tenant, production-hardened platform delivering the three core competition promises:

---

### PROMISE 1: BRING YOUR OWN DATA & LIVE LLM EXTRACTION

#### 1. Ingestion Boundaries & Format Enforcement
Users upload operational files via `POST /case/{case_id}/sources` under strict guardrails enforced in `app/main.py`:
* **Accepted Formats:** Plaintext Chat (`.txt`), Task Board (`.csv`), and Documentation Notes (`.md`).
* **Strict Resource Limits:** Maximum 5 sources per case, 200 KB per file, and a maximum of 1,500 non-blank lines per case.
* **Binary Payload Defense:** Binary files and PDFs are explicitly rejected (`Binary PDF files are not allowed`) to maintain 100% deterministic text parsing and prevent binary payload attacks.

#### 2. Google Gemini API Integration (`app/llm/gemini.py`)
* Implemented using the official modern Google GenAI SDK (`google-genai` v1.75.0) targeting `gemini-3.5-flash-lite`.
* Enforced with `temperature=0.0` and structured Pydantic schema validation (`ExtractionResult`).
* Outbound calls are sharded via **Isolation Call Partitioning**, preventing prompt cross-contamination.

#### 3. Reactive Asynchronous Polling UI
* Live extraction executes in a background daemon thread.
* The frontend polls `/case/{case_id}/run/status` via HTMX every second, rendering clear human-readable status (*"Reading 1 of 3 label groups"*) without arbitrary spinners or progress bars.
* Concludes with exact summary counts: claims found, cited lines checked, conflicts flagged, and gaps identified.

#### 4. Deterministic Caching & Rate Limiting
* Extraction results are cached by SHA256 key in `RUNTIME_CACHE_DIR`. Re-running identical files makes **zero outbound provider calls**.
* Rate limiters in `app/limits.py`: 3 runs per user per day, 1 concurrent run per case, 4.5-second minimum throttle between provider calls, and an emergency master kill-switch (`LIVE_ENABLED=0`).

---

### PROMISE 2: ENTERPRISE AUTHENTICATION, DYNAMIC CLEARANCES & ACCESS AUDIT LOGGING

#### 1. Production Authentication & Session Hardening
* Complete user registration (`/signup`) and sign-in (`/login`).
* Passwords hashed using Python standard library `hashlib.scrypt` with unique salts.
* Sessions managed via randomized tokens stored in SQLite and transmitted over `HttpOnly`, `SameSite=Lax`, `Secure` cookies.
* CSRF defense: `Origin` and `Referer` headers validated on all POST operations.

#### 2. Multi-Tenant Case Scoping & Sole-Owner Protection
* Multi-tenancy enforced at the database query layer: every request resolves a `Principal` object bound to `case_id`.
* Memberships dynamically re-queried from SQLite on every request—clearance changes take effect immediately on the user's next request without session caching.
* **Sole-Owner Invariant:** A case must maintain at least one owner at all times. The system strictly refuses any role downgrade or invite redemption that would leave a case ownerless.

#### 3. Privacy-Preserving Access Audit Log (`/case/{case_id}/access`)
* Every response delivering labelled items logs an event to the `access_log` table.
* **Privacy Guarantee:** The log records only who, when, the route, item IDs, kinds, and labels (e.g., `{"kind": "claim", "id": 14, "labels": ["team"]}`). **No claim text or line content is ever stored in the log.**
* Owner-only query tool answers: *"Who has seen items labelled [team/finance/hr]?"*, listing distinct viewers, item counts, and timestamps.
* Non-owners requesting `/access` receive a byte-identical 404 response.

#### 4. The Byte-Identical 404 Invariant
To prevent timing, enumeration, and authorization probing attacks, the exact same 404 HTML body is returned for:
1. Non-existent items or cases.
2. Items existing outside the user's clearance.
3. Access requests by non-members.
4. Expired or reused invite links.

---

### PROMISE 3: PERMISSION-SAFE HANDOVER EXPORT

#### 1. Unified Single Handover Builder
* The interactive screen, Markdown export (`/case/{case_id}/handover.md`), and Print view (`/case/{case_id}/handover/print`) are all powered by the single repository function `repo.build_handover(case_id, principal)`.
* Eliminates drift between what the user reviews on screen and what is written to disk.

#### 2. Zero Redaction Markup
* Lower-clearance exports (e.g., for incoming Successors) **completely omit** restricted claims and citations.
* The exported dossier contains **zero** black redaction bars, zero hidden-item counts, and zero label tags. The document reads as a cohesive, complete document without revealing that higher-clearance items exist.

#### 3. Export Hardening & Neutralization
* Markdown and HTML control characters are escaped in all claim texts and filenames.
* XSS injection payloads like `<script>` and `[x](javascript:alert(1))` are neutralized in both Markdown and HTML print stylesheets.
* Mandatory audit footer stamped on every export: Handover version, approver name, approval UTC timestamp, recipient username, and export timestamp.

---

## 5. Technical Challenges & Engineering Solutions

### Challenge 1: Cross-Label Information Leakage in LLM Prompts
* **Problem:** Feeding an entire archive into one large prompt causes the LLM to absorb confidential HR/finance details and inadvertently leak them when drafting team-level claims.
* **Solution:** Developed **Isolation Call Partitioning** in `app/extract.py`. Source lines are segmented strictly by distinct label groups. The model is called independently for each label tier. Proved by unit test `test_isolation_call_partitioning` using a spy provider to verify that zero restricted tokens cross label boundaries.

### Challenge 2: Invite Privilege Escalation & Account Overwrite
* **Problem:** When an existing case owner clicked an invite link intended for a viewer, the system replaced their membership row, demoting them from owner and leaving the case without an administrator.
* **Solution:** Re-engineered `auth.redeem_invite` to be strictly idempotent. If an authenticated user is already a member of the case, the system displays an inline notice (*"You are already a member of this case"*) and leaves the invite token unconsumed. Enforced database checks prohibiting the demotion or deletion of the last owner.

### Challenge 3: Exception Safety Without Information Disclosure
* **Problem:** Outbound network timeouts, API rate limits, or malformed JSON from an external provider could crash the application or expose internal stack traces, system paths, and raw prompt texts to the client.
* **Solution:** Implemented route-boundary exception mapping in `app/limits.py`. All provider exceptions are caught and mapped to a fixed set of plain-language alerts (e.g., *"No API key is configured on the host. The demo case still works."*). Server logs capture technical details while client responses remain sanitized.

### Challenge 4: Runtime Environment Variable Isolation on Cloud Hosts
* **Problem:** When deploying to containerized cloud hosts (like Render), `.env` files are correctly excluded via `.gitignore`. The application booted with empty credentials, cleanly triggering the missing-key guardrail.
* **Solution:** Documented environment variable deployment patterns. Verified live Gemini generation with `gemini-3.5-flash-lite`, successfully validating live **Run #35 on Case 12** with 14 claims, 3 gaps, and 14 citation checks live.

### Challenge 5: Responsive Mobile Usability (390px Viewport)
* **Problem:** On mobile screens (390px width), clearance tags wrapped onto multiple lines, user email addresses collided with the Sign Out button, and tables clipped horizontally.
* **Solution:** Engineered targeted CSS additions using pure design-system tokens: clearance badges collapse gracefully on small viewports, usernames truncate with an ellipsis on one line, and secondary table columns hide to prevent horizontal overflow.

---

## 6. Comprehensive Verification, Audit & Test Matrix

| Verification Vector | Tool / Command | Result | Evidence / Quantitative Scope |
| :--- | :--- | :---: | :--- |
| **Automated Test Suite** | `pytest -q` | **PASS** | **172 passed**, 1 warning in 293.33s across all unit, integration, and security tests. |
| **Canary Leak Detection** | `python -m app.leaktest` | **PASS** | **0 leaks** across 6,283 strings, 255 views, and 10 exports. 8 negative attack cases and 48 positive controls passed. |
| **Offline Accuracy Benchmark** | `python -m app.eval` | **PASS** | **100% recall and precision** on demo benchmark fixtures; zero hallucinated citations. |
| **Live Gemini Generation** | `extract_for_case` | **PASS** | **Run #35 on Case 12** extracted 14 claims, 3 gaps, and 14 validated citations using `gemini-3.5-flash-lite`. |
| **Authentication & RBAC** | `test_round3_auth.py` | **PASS** | Scrypt hashing, dynamic clearance enforcement, byte-identical 404s, and CSRF protection verified. |
| **Export Equivalence** | `test_round3_export.py` | **PASS** | Ordered claim texts and citation IDs match identically between HTML screen and Markdown export. |

---

## 7. Deployment & Operational Runbook

### 7.1 Local Development Quickstart
```bash
# 1. Setup virtual environment
python -m venv .venv
source .venv/bin/activate  # On Windows: .\.venv\Scripts\activate

# 2. Install dependencies
pip install -r requirements.txt

# 3. Configure environment
export SECRET_KEY="a-random-32-character-secret-key"
export GEMINI_API_KEY="your-google-gemini-api-key"
export LLM_PROVIDER="gemini"
export LLM_MODE="cache_then_live"
export LLM_MODEL="gemini-3.5-flash-lite"

# 4. Start local server
python -m uvicorn app.main:app --port 8000
```

### 7.2 Containerized Cloud Deployment (Render / Docker)
Baton includes a production-ready `Dockerfile`. When deploying on Render:
1. Connect GitHub repository and select Docker runtime.
2. Configure Environment Variables in the Render Dashboard:
   * `GEMINI_API_KEY`: Active Google Gemini API Key.
   * `LLM_PROVIDER`: `gemini`
   * `LLM_MODE`: `cache_then_live`
   * `LLM_MODEL`: `gemini-3.5-flash-lite`
   * `SECRET_KEY`: High-entropy 32+ character random string.
   * `LIVE_ENABLED`: `1`
   * `LIVE_DAILY_CALL_CAP`: `100`

---

## 8. Formal Submission Attestation & Team Declaration

* **Lead Engineer:** Gourish Kuppast  
* **Team Name:** I Ship Regrets  
* **Submission Date:** November 20, 2026  
* **Declaration:**  
  The Baton codebase has been audited, verified, and hardened in strict accordance with the Round 3 Specification. All three core promises—Bring Your Own Data with live Gemini extraction, Real Authentication with privacy-preserving access logs, and Permission-Safe Multi-Format Exports—are operational, backed by 172 automated regression tests, zero detected leaks across 6,283 scanned strings, and verified live LLM generation. 

Baton is submitted in a **FULLY FUNCTIONAL** state, ready for judge evaluation.
