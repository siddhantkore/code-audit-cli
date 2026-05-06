
# 📄 Software Requirements Specification (SRS)

## 🧠 Project Title

**Code Audit & Trust Report Generator**

* This will be a NPM package so make sure it is efficient and small in size.
* Name: code-audit (suggestions welcome)

---

## 1. 📌 Introduction

### 1.1 Purpose

The purpose of this system is to **analyze codebases (especially AI-generated code)** and generate a **detailed audit report** fully offline NO AI integration anywhere focusing on highlighting risks such as:

* hardcoded/mock data
* hallucinated logic
* fragile implementations
* weak or fake tests
* hidden side effects

The system **does NOT modify code**, only provides insights and reports.
ONLY command line interface for now, no IDE integration or web UI as of now. So make sure to use best user friendly commands to use the tool.

---

### 1.2 Scope

The tool will:

* Scan source code (JavaScript/TypeScript (jsx/tsx) initially)
* Analyze test files
* Perform static and optional runtime checks
* Generate structured reports (CLI, JSON, HTML)

The tool will **NOT**:

* auto-fix bugs
* rewrite code
* act as a compiler or linter replacement

---

### 1.3 Intended Users

* Students using AI for coding
* Developers using tools like Copilot/ChatGPT
* QA engineers
* Code reviewers

---

### 1.4 Definitions

* **AI-generated code**: Code produced fully/partially by AI tools
* **Hallucination**: Fabricated logic/data that appears valid but isn’t real
* **Fragile logic**: Code that fails outside narrow inputs
* **Trust Score**: Numerical representation of code reliability

---

## 2. 🏗️ System Overview

The system acts as a **post-development audit layer**.

### Workflow:

```text
Codebase → Analysis Engine → Issue Detection → Report Generation
```

---

## 3. ⚙️ Functional Requirements

---

## 3.1 Code Scanning

### FR-1: Project Input

* Accept a directory path
* Identify:

  * source files
  * test files
  * config files

---

### FR-2: Language Support

* JavaScript / TypeScript & React (jsx/tsx)
---

## 3.2 Static Analysis Module

### FR-3: Hardcoded Data Detection

Detect:

* constant return values
* static arrays/objects
* absence of external data sources

---

### FR-4: Hallucination Pattern Detection

Detect:

* sequential fake data (user1, user2...)
* synthetic emails/IDs
* unrealistic datasets

---

### FR-5: Dead/Trivial Logic Detection

Detect:

* unused branches
* constant conditions (`if(true)`)

---

## 3.3 Runtime Analysis Module (Optional but recommended)

### FR-6: Fuzz Input Testing

* Generate varied inputs:

  * null, empty, random, edge values
* execute functions

---

### FR-7: Fragility Detection

* Identify functions that:

  * fail for multiple inputs
  * only pass for specific values

---

### FR-8: Side Effect Detection

* Detect:

  * global state mutation
  * unexpected variable changes

---

## 3.4 Test Analysis Module

### FR-9: Fake Test Detection

Detect:

* `assert(true)`
* constant expectations
* no assertions

---

### FR-10: Test Effectiveness

* Check if test fails when logic changes (basic mutation idea)

---

### FR-11: Coverage Awareness (optional)

* Identify untested functions

---

## 3.5 Regression Risk Analysis

### FR-12: Behavior Snapshot

* Store input-output mapping

---

### FR-13: Change Detection

* Compare behavior across runs

---

## 3.6 Scoring System

### FR-14: Trust Score Calculation

* Score range: 0–100

Sub-scores:

* Data Integrity
* Test Reliability
* Logic Robustness
* Side Effect Safety

---

### FR-15: Risk Classification

* Low
* Medium
* High

---

## 3.7 Reporting System

---

### FR-16: CLI Report

Command:

```bash
npx code-audit scan
```

Output:

* summary
* issue list
* recommendations

---

### FR-17: JSON Report

Machine-readable format:

```json
{
  "score": 62,
  "issues": [],
  "risk": "medium"
}
```

---

### FR-18: HTML Report

* Visual dashboard
* file-level highlighting
* severity indicators

---

### FR-19: Issue Details

Each issue must include:

* type
* severity
* file location
* description
* confidence score

---

## 4. 🔍 Non-Functional Requirements

---

### NFR-1: Performance

* Should handle medium projects (<10k LOC) efficiently we dont want large projects as of now

---

### NFR-2: Scalability

* Modular design for adding languages

---

### NFR-3: Accuracy

* Minimize false positives
* Provide confidence levels

---

### NFR-4: Usability

* Simple CLI interface
* readable reports

---

### NFR-5: Extensibility

* Plugin-based architecture

---

### NFR-6: Security

* No execution of unsafe code without sandboxing

---

## 5. 🏗️ System Architecture

### Components:

* CLI Interface (Node.js)
* Analysis Engine (core logic)
* Static Analyzer (AST-based)
* Runtime Profiler
* Test Analyzer
* Report Generator

---

### Data Flow:

```text
Input Code → Parser → Analysis Modules → Scoring Engine → Report Generator
```

---

## 6. 📦 Technology Stack

### Core:

* Node.js (CLI)
* TypeScript (main logic)

### Libraries:

* AST parsers (Babel / TypeScript compiler)
* Test parsers (Jest/Vitest support)

---

## 7. 🧪 Constraints

* Cannot guarantee 100% accuracy
* Cannot fully detect developer intent
* Runtime analysis may be limited

---

## 8. 🚀 Future Enhancements

* IDE plugin (VS Code)

---

## 9. 📊 Example Output (Simplified)

```text
Code Audit Report

Trust Score: 62/100 (Medium Risk)

Issues:
- Hardcoded dataset in userService.js
- Fragile function parseInput()
- Weak tests in auth.test.js

Recommendations:
- Replace static data with real sources
- Add edge case tests
```

---

## 10. ✅ Acceptance Criteria

The system is considered complete if:

* It scans a project successfully
* Detects at least:

  * hardcoded data
  * weak tests
  * fragile logic
* Generates CLI + JSON report
* Provides a trust score

---