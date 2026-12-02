<div align="center">

# Access Hub

**Multi-Tenant SaaS Employee Access Management & IT Governance Platform**

*Standardise employee software access across **Joiner**, **Mover**, and **Leaver** lifecycle events — keeping workflows effortless for People & Culture (HR) and Managers while giving IT & Tool Admins full control over connectors, approvals, and audit trails.*

<p>
  <a href="https://access-hub-cloud.netlify.app"><img src="https://img.shields.io/badge/Live_App-access--hub--cloud.netlify.app-0F172A?style=for-the-badge&logo=netlify&logoColor=00C7B7" alt="Live App" /></a>
  <a href="https://github.com/Trevqoo/access-hub/actions/workflows/ci.yml"><img src="https://github.com/Trevqoo/access-hub/actions/workflows/ci.yml/badge.svg" alt="CI Status" /></a>
  <img src="https://img.shields.io/badge/SaaS_Catalog-95_Tools_Across_16_Categories-2563EB?style=for-the-badge" alt="95 SaaS Tools" />
  <img src="https://img.shields.io/badge/Security-RBAC_+_AES--256--GCM_Vault-16A34A?style=for-the-badge" alt="Security" />
  <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-0EA5E9?style=for-the-badge" alt="MIT License" /></a>
</p>

<p>
  <img src="https://img.shields.io/badge/Next.js_16-000000?style=flat-square&logo=nextdotjs&logoColor=white" alt="Next.js 16" />
  <img src="https://img.shields.io/badge/React_19-61DAFB?style=flat-square&logo=react&logoColor=black" alt="React 19" />
  <img src="https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Tailwind_CSS_v4-38B2AC?style=flat-square&logo=tailwindcss&logoColor=white" alt="Tailwind CSS v4" />
  <img src="https://img.shields.io/badge/PostgreSQL-4169E1?style=flat-square&logo=postgresql&logoColor=white" alt="PostgreSQL" />
  <img src="https://img.shields.io/badge/Vitest-6E9F18?style=flat-square&logo=vitest&logoColor=white" alt="Vitest" />
</p>

</div>

---

## Live Platform Preview

<p align="center">
  <a href="https://access-hub-cloud.netlify.app">
    <img src="./docs/assets/access-hub-preview.png" alt="Access Hub Live SaaS Governance Platform" width="100%" />
  </a>
</p>

---

## Core Product Principle

> **HR manages PEOPLE. Connectors and Tool Admins manage SYSTEMS.**

- **People Lifecycle:** `PERSON -> ROLE -> RECOMMENDED ACCESS -> REVIEW -> PROVISION -> COMPLETE`
- **Systems Governance:** `TOOLS -> INTEGRATIONS -> CONNECTORS -> CAPABILITIES -> SECURITY`

**Live Production App:** [access-hub-cloud.netlify.app](https://access-hub-cloud.netlify.app)

---

## Architecture Overview

```mermaid
flowchart LR
    HR["People & Culture / Managers\nJoiner · Mover · Leaver\nReplacement Baselines"] --> ENG["Deterministic Lifecycle Engine\nRole Access Profiles\nRole/Dept Delta Calculator\nScheduled Access Reviews"]
    ENG --> GOV["Approvals & Governance\nRole-Based Approval Rules\nDay-7 Checks · Offboarding\nOwnership Transfers"]
    GOV --> CONN["Connector & Fallback Layer\n95 SaaS Tools · 16 Categories\nDEMO/LIVE Adapters\nManual Task Queue Fallback"]
    CONN --> DB["PostgreSQL Multi-Tenant DB\nWorkspace Isolation · RBAC\nAES-256-GCM Credential Vault\nImmutable Audit Logs"]
```

---

## Key Capabilities

- **Multi-Tenant Workspace Security:** PostgreSQL-backed isolation via `@netlify/database`, RBAC sessions (`Global Admin`, `Tool Admin`, `HR`, `Manager`), invitation flows, and an **AES-256-GCM encrypted credential vault** (`src/lib/security/vault.ts`).
- **Deterministic JML Lifecycle Engine (`src/lib/lifecycle/engine.ts`):**
  - **Joiner:** 6-step onboarding with role-recommended access profiles and Day 7 verification checks.
  - **Mover:** Role/department delta calculation, exception review queues, and privilege cleanup.
  - **Leaver:** 4-step offboarding with revocation tracking and account/asset ownership transfer.
  - **Replacement Baseline:** Clone reference access bundles safely for backfill hires.
- **95-Tool Verified SaaS Catalogue (`src/lib/catalogue/`):** 95 SaaS products across 16 categories with explicit capability matrices (`DEMO` / `LIVE` connector modes) and structured manual provisioning queues where APIs are unavailable.
- **Compliance & Auditability:** Complete audit trail logging every grant, approval, modification, and revocation with CSV/JSON exports.

---

## Local Development & Verification

```bash
npm install
npm run typecheck
npm run lint
npm test
npm run build
npm run dev
```
