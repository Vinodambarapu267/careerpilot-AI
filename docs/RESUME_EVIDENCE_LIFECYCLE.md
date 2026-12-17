# Resume Evidence Lifecycle Specification

Defined in `packages/contracts/src/jd-nlp.ts` (`EvidenceStrengthEnum` & `evaluateCandidateEvidence`):

| Strength | Verification Status | Meaning | Final Resume Rule |
|---|---|---|---|
| `STRONG` | `VERIFIED` | Direct evidence in verified employment or verified skills + projects | Eligible for proposal review & insertion |
| `MODERATE` | `PARTIALLY_SUPPORTED` / `VERIFIED` | Indirect or project-only / verified-skill-only evidence | Candidate review/confirmation required |
| `SUGGESTED` | `NEEDS_CONFIRMATION` | Unconfirmed extraction or JD mention without verified profile evidence | Explicit candidate approval & confirmation required |
| `MISSING` | `MISSING` | No supporting evidence anywhere in candidate data | **Never inserted** |
| `CONFLICTING` | `NEEDS_CONFIRMATION` | Candidate data conflicts (e.g., present in `excludedSkills`) | **Never inserted** until resolved |

Every proposal stores `section`, `originalText`, `proposedText`, `evidenceSource`, `evidenceIds`, and `status` (`PENDING`, `ACCEPTED`, `REJECTED`, `EDITED`, `RESTORED`).
