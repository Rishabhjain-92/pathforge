# ForgeAI career mentor

Open **ForgeAI Mentor** in the signed-in web sidebar, or visit **/forgeai**. A Job Finder listing’s **Discuss with ForgeAI** link prepares a question about that specific opening. Ask about a decision, a particular opening or the next task on a roadmap. The context panel shows the records behind the advice. Clicking **Apply change** saves the exact preview. **Decline** records the decision.

## Setup

1. Use the existing PathForge Express API, React client and MongoDB database. The server reads `MONGO_URI`, `JWT_SECRET` and `GROQ_API_KEY`. The client uses its existing `VITE_API_URL`. The optional `FORGEAI_MODEL` overrides the existing Groq model family. Choose a chat model supporting streamed text and function calls. The default is `openai/gpt-oss-120b`.
2. Use MongoDB Atlas or a transaction-capable replica set for confirmed proposals. The decision and the corresponding career-data change commit together. A single-node replica set works for local development. Plain standalone MongoDB supports chat and evidence reads, and reports a configuration error on transactional decisions.
3. Mongoose creates the new collections and indexes using the application's usual settings. For deployments with automatic index creation disabled, run `node scripts/forgeai-indexes.js` from `server/` with the deployment database configured. This additive migration creates declared indexes. Existing users and roadmaps need no backfill.
4. Start the server and client using the existing project commands. Both the local and Docker deployments use the same routes. If a reverse proxy sits in front of Express, allow streamed POST responses, disable response buffering for the message endpoint and allow at least 100 seconds for a request.

Opening the page, reading history, reviewing evidence, editing a memory and confirming a preview make no model calls. Sending a message makes one streamed request and, when the model selects tools, one follow-up request. The adapter permits one retry for transient provider failures within the turn deadline. The usual Job Finder catalog refresh runs independently.

## Career evidence

| Source | How ForgeAI uses it |
|---|---|
| PathForge profile | Target role, company, timeline and skills. Skills may have been entered by the user or extracted during resume upload. A profile match measures overlap with listed requirements. |
| Current roadmap | Completion is checked tasks divided by all tasks, rounded to the nearest percent. The earliest unfinished month supplies eligible next steps. Configurable weights account for week order, role requirements missing from the profile, low-scoring interview topics, short study sessions and an approaching interview-preparation deadline. |
| Recorded activity | Rolling 1-, 7- and 30-day counts use timestamps on currently completed roadmap and mentor tasks. Older checked tasks with unknown dates still count toward total completion. Unchecking a task removes its completion timestamp. |
| Interviews | Up to twelve recent evaluated sessions. An answer needs a recorded evaluation and a score to count. Weak-question evidence uses the configurable threshold. A score trend requires two scorecards for the same role, interview type and difficulty. |
| Resume and projects | Selected fields from the saved resume analysis, roadmap project tasks, and previously suggested projects or resources. The mentor omits raw resume files, resume text and contact fields from its profile queries. |
| Jobs and internships | The existing employer catalog, authenticity assessment, risk gate, skills match and application tracker. Opening cards recheck the employer application using the existing Job Finder route. A specific listing can be reviewed by its stored employer URL or board and listing ID. |
| Career memory | Confirmed preferences, decisions, daily study minutes and a career deadline. The context panel supports correction and deletion. Historical chats are separately removable. |
| Earlier conversations | Bounded recent discussion, relevant earlier turns and extractive summaries from the same user's conversations. Current records take precedence. |

The daily quiz currently stores a question without a server-side answer history. Historical hours studied, formal topic dependencies, and an independent inventory of delivered projects are also unavailable. ForgeAI uses the roadmap's month/week order and asks for missing information. Study-plan cards distribute suggested work within the selected period and a known deadline. Daily minutes come from an explicit budget. A resume score, a profile match and a roadmap completion percentage describe different evidence.

## Actions and storage

Read tools retrieve roadmap priorities, assessments, learning activity, resume analysis, resources, tracker records, matching openings, individual listings and relevant chat history. The study-plan tool assembles a daily, weekly or monthly schedule. Action tools prepare the following previews.

- Add a task to a roadmap month or revise an existing pending task.
- Change the profile's target role.
- Create a learning task, optionally with a dated in-app reminder.
- Save a career memory.
- Bookmark a current employer opening in the existing Job Finder workspace.

A preview carries its reason, proposed values and applicable prior values. The server binds every operation to the JWT owner, checks structure and values, and rechecks roadmap or goal versions at confirmation. Old previews receive a conflict if the underlying plan changed. Confirming twice returns the same decision. Feedback, memory edits and task checkboxes are direct user actions.

New collections are `forgeconversations`, `forgememories`, `forgelearningtasks`, `forgeinsights` and `forgeusages`. Conversations embed their bounded turns, evidence cards, summaries, feedback and proposal receipts. Deleting a conversation removes its history and pending proposals. Applied career changes and explicitly saved memories belong to their own stores. A TTL index expires rate-limit counters. A compound interview index supports owner-scoped retrieval. Personal evidence is cached only within a turn. The existing public board cache remains shared.

The mentor presents grounded milestones, comparable interview improvements, an approaching career deadline and gaps between dated completions. Each insight has a stable event key and a persistent dismissal. Reminder dates use UTC. The mentor activates due reminders when the context panel data is loaded. For background activation, import [the hourly n8n workflow](n8n/forgeai-reminders.json), select the same HTTP Header Auth credential used for PathForge automation (`x-automation-key`) and activate it. The workflow marks each due task once and uses no model tokens. Reminders appear inside ForgeAI.

## HTTP interface

The routes below share `/api/forgeai` and require the existing bearer JWT.

| Method | Route | Result |
|---|---|---|
| GET | `/context` | Current profile, roadmap, assessment evidence, learning tasks, memories, insights and reminders |
| GET, POST | `/conversations` | List or create chats. GET accepts `q`, `before` and `beforeId` for title search and pagination |
| GET, PATCH, DELETE | `/conversations/:chat` | Read history, rename with `title`, or delete the chat |
| POST | `/conversations/:chat/messages` | Stream a turn with `requestId` and `message`, or regenerate with `requestId` and the latest turn ID in `regenerate` |
| PATCH | `/conversations/:chat/turns/:turn/feedback` | Set `feedback` to `up`, `down` or null |
| POST | `/conversations/:chat/proposals/:proposal` | Submit `decision` as `accepted` or `rejected` |
| PATCH, DELETE | `/memories/:memory` | Correct the stored `value` or forget a memory |
| PATCH | `/tasks/:task` | Set `completed` to true or false |
| POST | `/insights/:insight/dismiss`, `/reminders/:task/dismiss` | Dismiss an insight or reminder |

The separately authenticated scheduler route is `POST /api/automation/forgeai/reminders`.

The message endpoint returns newline-delimited JSON. Events are `start`, `text`, optional `reset` for provisional text preceding tool use, and `done` or `error`. A terminal `done` includes the persisted turn. Closing the stream cancels provider generation. A lease recovers interrupted processes. A repeated request ID replays the stored result. Regeneration adds a new turn so earlier evidence and decisions remain accessible. Rate limits, conversation size and priority weights live in [forgeAI.json](../server/config/forgeAI.json).

## Verification

Run these from `server/` when you are ready.

| Command | Requirements |
|---|---|
| `node --test test/forgeai.test.js` | Unit checks for ranking, dated progress, evidence, planning, tool validation and interrupted streams |
| `node --test test/forgeai-api.test.js` | Set `FORGEAI_TEST_MONGO_URI` to a disposable transaction-capable MongoDB deployment. The suite creates and removes a uniquely named database. It checks actual JWT isolation, preview/confirm, stale data, simultaneous confirmation, memory editing and deletion. No provider call is made. |
| `node --test test/forgeai-end-to-end.test.js` | Opt in with `FORGEAI_E2E_BASE` and `FORGEAI_E2E_TOKEN` for a disposable account on a running deployment. This makes a real model request, checks streaming, replay and history, then deletes its own chat. |

For manual evaluation, ask two users with different target roles the same career question. Verify that each answer cites its own evidence. Mark a roadmap task complete and ask about progress again. Try a learner with no interviews, a confirmed and a declined proposal, a specific active opening and a stopped reply. For UI checks include a narrow viewport and both themes.

## Portfolio, comparisons and recommendation evidence

**Portfolio** in the ForgeAI toolbar lets you add, edit, delete and review a project. Save your contribution and optional HTTPS GitHub repository and demo links. Choose up to three local text files or paste excerpts. The editor shows the exact text to save, up to 3,000 characters per file. Repository and demo links serve as references. ForgeAI reviews the saved excerpts when you send a question. A targeted review can use the selected project’s full excerpts. General career and job questions can use shorter excerpts from the four most recently updated projects. The existing index setup script includes the new owner-scoped ForgeProject collection.

Select two openings under **Jobs & internships → Compare jobs → Compare with ForgeAI**, then send the prepared question. ForgeAI looks up both listing IDs and compares the current job records with your profile. The table preserves the selected order, including unavailable openings.

Select an inline **Why?** citation to see the recorded question, task, listing or project excerpt supporting that recommendation. **Source records for this reply** also opens the dated evidence captured for the turn. A source with no recorded date is labeled accordingly. Saved replies retain their snapshots after a source changes or is deleted. Deleting the chat removes its snapshots.

The authenticated portfolio API provides GET and POST on `/api/forgeai/projects` and GET, PUT and DELETE on `/api/forgeai/projects/:project`. PUT includes the last-seen update timestamp in `version`.
