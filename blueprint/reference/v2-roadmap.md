# Jobmigo version 2: roadmap

**Status:** idea, not approved. Each item gets its own spec in `context/current-feature.md`
before any code, following `workflow.md`.
**Written:** 12 December 2026. Start after the production deploy on Contabo is live.

## Goal

Make Jobmigo feel AI-native for job seekers, and show real AI engineering: retrieval,
evaluation, agents, observability and safety. Every item must still keep today's rule:
the AI only states what a confirmed fact or a saved source supports, and nothing is sent
without the user's tap.

## Order

1. Evaluation harness
2. Proof library with RAG and citations
3. Today briefing and streaming drafts
4. Job search plan interview (agent)
5. Semantic job matching
6. Command bar
7. Reasoning views, learning from feedback, edit by words
8. Tracing and model routing
9. Safety tests

The harness comes first so every later change is measured.

## 1. Evaluation harness

- A fixed set of postings, CVs and expected results kept in the repo (no real users' data).
- Scored automatically per prompt version: faithfulness (no invented skills or numbers),
  retrieval hit rate, format checks, cost and latency. Model-as-judge where a rule cannot
  decide, with the judge prompt versioned too.
- Runs in CI on prompt or model changes; fails when a score drops below its baseline.
- Admin page: scores by prompt version, so two versions can be compared on real numbers.

## 2. Proof library with RAG

- Users save proofs: case studies, project notes, metrics, links. Each proof is confirmed
  by the user before the AI may use it.
- Chunks with embeddings in **pgvector** in the existing Postgres (no new database).
- Hybrid retrieval (keyword and vector), then a rerank, top 3 to 5 chunks per task.
- Cover letters, CV bullets and outreach cite their sources: each claim shows which proof
  it came from. No source, no claim.
- Cost and quota through the existing AI gateway; embeddings counted like other AI tasks.

## 3. Today briefing and streaming drafts

- Today opens with what was done since the last visit: new matches, follow-ups due with
  drafts ready, replies with suggested answers. One-tap Send (copy and open), Edit, Skip,
  Not for me.
- Drafts and research stream as they are written, with visible steps ("Reading the
  posting", "Checking the company", "Matching your proof").

## 4. Job search plan interview

- Already planned: see the memory note and the build plan. A multi-turn interview that
  starts from confirmed CV facts and asks only what the CV cannot answer: role, level,
  work environment (mode, company size, engagement type), skills, salary, each marked
  preferred, open or non-negotiable. Suggests adjacent titles with posting links as
  evidence. The user reviews the plan before it is saved into the track.
- Free plan: the same questions as a plain form. Paid plans: the AI interview, with
  monthly run limits. Check the real cost per interview before changing prices.
- Decide in the spec whether to use Pydantic AI for the agent loop or keep the gateway
  only. If Pydantic AI is used, its calls must still go through the gateway's cost and
  quota tracking.

## 5. Semantic job matching

- Embed postings and the user's plan; rank by meaning, filtered by hard rules first
  (salary floor, eligibility, dealbreakers).
- "More like this" on a job, and "roles you might not search for".
- Each match explains why it ranked, with the posting lines that matched.

## 6. Command bar

- Cmd+K (and a button on phone): plain-language requests such as "find remote payments
  roles over $4k" or "draft a follow-up for Palladium". Answers come back as actions and
  links, not only text. Only actions the user could already take by hand.

## 7. Reasoning, learning and editing

- Fit scores open into reasons, each linked to the posting text and the user's facts;
  "not sure" shown when evidence is missing.
- "Not for me" asks one tap of why (pay, location, stack, seniority) and updates the plan,
  with a visible note of what was learned. The user can undo it.
- Drafts edit by chips (Shorter, Warmer, More technical, Mention a proof) or free text,
  shown as a diff to accept.

## 8. Tracing and model routing

- A trace per AI request on the admin side: prompt version, retrieved chunks, tokens,
  cost, latency, result. No CV text in logs beyond what is already allowed.
- Route by task: a small model for classifying and extracting, a strong model for
  writing. Cache repeat work (same posting, same prompt version).

## 9. Safety

- Posting text and web pages are untrusted input: prompt-injection cases in the eval set.
- Personal data handling for CVs and proofs stays as today; embeddings deleted with the
  account.

## Not in scope

- Sending messages or applications automatically.
- Any claim the user has not confirmed.
