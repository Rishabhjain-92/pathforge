# ForgeInterview AI

Open **ForgeInterview AI** in the PathForge sidebar, or select **Prepare for this job** in an opening’s details. Setup recommends a role, company, experience level, starting difficulty and topics from the signed-in user’s records. Every configuration opens for review before the interview starts.

## Setup and dependencies

The existing Express server, React client, MongoDB connection, JWT authentication and Groq account power the feature. The interview engine uses JSON object mode and validates each result locally. [Groq output formats](https://console.groq.com/docs/structured-outputs) No additional package installation or local model is required. Follow the existing PathForge startup instructions for the web client and server.

| Setting | Purpose |
| --- | --- |
| `MONGO_URI`, `JWT_SECRET` | Existing database and authentication configuration |
| `GROQ_API_KEY` | Generates interview questions and evaluates answers |
| `INTERVIEW_MODEL` | Optional Groq chat model that supports streaming and JSON object output. Falls back to `FORGEAI_MODEL`, then `openai/gpt-oss-120b` |
| `INTERVIEW_JUDGE_URL` | Optional HTTPS base URL for a separately isolated Judge0 CE deployment supporting asynchronous submissions |
| `INTERVIEW_JUDGE_TOKEN` | Optional Judge0 `X-Auth-Token` for that deployment |
| `EXPO_PUBLIC_API_URL` | Existing Expo setting. Point it at the upgraded API when using a local or staging backend |

For Docker Compose, put server values in the project environment or root `.env`. For a locally started Express server, use `server/.env`. Keep provider credentials on the server.

The existing `MockInterview` collection gains optional configuration, context, plan, rubric version, question metadata, rubric evidence, deadlines, receipts, events and report fields. New indexes support owner-scoped history, expiry and unique start requests. Mongoose normally creates indexes. If production disables automatic indexing, run `node scripts/forgeai-indexes.js` from `server` with the deployment’s `MONGO_URI` before rollout. No history rewrite or data migration is required. Existing reports remain readable. Older unfinished sessions gain planning metadata on their next action. Mixed and historical rubrics form separate comparison groups.

## Interview behavior

- Technical, coding, HR, resume, project, system design, company, communication, job-specific and placement interviews share one session engine. Placement reserves primary questions for aptitude, coding, technical, project and HR rounds.
- Each plan records topic priorities, competencies, time allocation, question limits, follow-up depth and difficulty bounds. The model receives a bounded context packet and recent evidence. A normal answer uses one streamed structured request for grading and next-question selection. The application validates the completed response before publishing a turn. Translation of a coding exercise can require an additional request.
- The server allows one follow-up per primary question, with a session-wide cap of four and a time check. A follow-up refers to its parent. A strong or weak assessed answer changes the next difficulty by at most one level within the configured range. Fixing the difficulty still permits relevant follow-ups.
- Practice offers hints, immediate feedback, a sample answer and up to three retries after the first submission. Continuing commits the reviewed turn to the sequence. Real mode accepts one answer per question and releases evaluation at completion.
- The session clock runs during an active interview. Pausing freezes the remaining time. Closing the page leaves the clock running. Deadlines are checked during reads and writes, including after a refresh. A timed-out interview is finalized from committed answers. History reopens configured, active or paused sessions.
- The server claims each mutating turn, validates its version and question ID, and commits the answer, grade and next state together. A retried request with the same identifier is replayable. Failed model or runner calls leave the turn available to retry. The client cancels outstanding requests when leaving the interview page. Model and code requests share an owner-specific hourly budget.

## Evidence and reports

Context readers use the existing profile, roadmap, confirmed ForgeAI preferences, saved projects, optional resume text, earlier assessed interviews, recommended courses and selected employer listing. Resume and project statements are user-reported. The daily quiz stores the generated question without a graded attempt history. Missing quiz scores, prerequisites, project experience and study time stay unavailable. A source limitation appears in the live workspace when applicable.

Each rubric dimension receives a numeric grade backed by a quote from the submitted answer or code, or an unassessed value. Executed coding correctness is the test pass fraction. The backend calculates the weighted mean across assessed dimensions, groups follow-ups with their primary and averages the assessed primary groups. Skipped and unanswered questions are counted separately. The report includes dimensions, round and topic breakdowns, actual answers, evidence, example answers, revision activities and recurring mistakes. JSON export is available on the web report.

Analytics group comparable scores by role, type, starting difficulty, rubric, mode, language and adaptive settings. Job-based groups also account for the selected employer and description. Timing totals include sessions with recorded active time. The latest comparable group supplies the score and topic trends. Earlier reports and plans remain accessible from History.

The Skill Gap page shows separately stored interview evidence beside profile skill matching. ForgeAI can read completed assessments and improvement plans, prepare an editable interview setup card and use its existing task proposal tools. A report offers topic revision, a targeted assessment, and a suggested retake date. The roadmap preview checks for overlapping tasks and requires explicit confirmation and an unchanged roadmap version before appending. Learning tasks and practice reminders use existing ForgeAI task records. Each report action is repeatable without creating another copy of the same task.

## Voice and coding

Use HTTPS or localhost for microphone access. On a supported browser, choose voice in setup and select **Dictate** to request microphone access. Web Speech recognition provides incremental transcripts and end-of-speech events. Speech synthesis reads questions aloud. Automatic playback and answer submission are optional. A Web Audio analyser draws the live waveform. Pausing, navigation, interruption and microphone failures release capture and allow typed responses. Browser speech services may process audio externally. PathForge retains the submitted text and derived timing metrics. It does not save audio or video.

Pace and filler counts are available for English dictation with measured timing. Manually changing the transcript clears timing evidence. Device and browser support determine available languages and voices. Expo uses the text interview flow. The full voice controls, analytics, export and roadmap preview are available on the web.

Coding uses a version-controlled collection of 36 exercises with distinct inputs and expected outputs. Each difficulty supports the full primary-question limit. All programs read JSON from stdin and write JSON to stdout. The web workspace supports example and custom inputs for Python, JavaScript and C++. Submitting code runs the example and private cases on the configured runner. Only evidence from the resulting pass count affects the correctness dimension. With execution disabled, the interviewer can assess the submitted approach and reasoning.

Deploy Judge0 on separate isolated workers with working OS sandboxing, outbound network access disabled for submissions and no application secrets or host filesystem mounts accessible to programs. Configure CE language IDs 71 (Python), 63 (JavaScript) and 54 (C++) or update the server allowlist for your instance. The adapter enforces bounded input, CPU, wall time, memory and file size, and requests asynchronous base64 submissions. A runner failure leaves the answer retryable. The PathForge process never compiles or executes submitted code. [Judge0 CE API](https://ce.judge0.com/)

## Authenticated API

All paths below start with `/api/interview`. A bearer JWT identifies the owner. Every live read uses the same public projection. Private prompts, context snapshots, pending questions, stored rubric weights and hidden test inputs stay on the server.

| Method and path | Behavior |
| --- | --- |
| GET `/setup` | Personalized defaults and upcoming practice. Optional `opening=board/id` resolves a verified catalog entry and reads its employer description. |
| POST `/start` | Validates configuration and creates or reopens the session associated with `requestId`. |
| GET `/history` | Recent sessions with optional `before` cursor. |
| GET `/:id` | Recovers current state or a completed report. |
| POST `/:id/action` | Accepts `begin`, `answer`, `skip`, `advance`, `pause`, `resume` or `end`. Include the current `version`, a unique `requestId` and the server-issued `questionId` for question actions. |
| POST `/submit` | Compatibility endpoint for earlier clients. Updated clients use the versioned action route. |
| POST `/:id/code` | Runs the active coding problem’s example or custom JSON input on the isolated runner. |
| GET `/feedback/:id` | Returns a completed report. An active interview returns HTTP 409. |
| GET `/analytics` | Filters by `type`, `role`, `difficulty`, `mode`, `topic`, `from` and `to`. |
| POST `/:id/learning` | Previews an indexed revision task or accepts a confirmed roadmap addition, learning task or scheduled retake. |
| DELETE `/:id` | Deletes the owner’s interview, transcript, stored context and report. |

## Implementation map

| Area | Files |
| --- | --- |
| Session state and HTTP contract | `server/models/MockInterview.js`, `server/controllers/interviewController.js`, `server/routes/interviewRoutes.js`, `server/services/interview/sessions.js` |
| Planning, prompts and grading | `server/services/interview/context.js`, `plan.js`, `engine.js`, `coding.js` |
| Reporting and learning | `server/services/interview/report.js`, `analytics.js`, `learning.js`, `server/controllers/skillGapController.js` |
| ForgeAI | `server/services/forgeai/{context,intelligence,toolkit,agent,prompt}.js`, `client/src/components/forgeai/Cards.jsx` |
| Web | `client/src/pages/MockInterview.jsx`, `MockInterview.css`, `SkillGap.jsx`, `client/src/components/interview/`, sidebar and Job Finder detail |
| Mobile | `mobile/src/screens/interview/MockInterviewScreen.js`, `mobile/src/screens/opportunities/Tools.js` |

## Optional verification

These checks are provided for the operator to run independently.

| Check | Requirements and coverage |
| --- | --- |
| `node --test test/forgeinterview.test.js` from `server` | Pure planning, fixed difficulty, coding coverage, evidence scoring, real-mode redaction and reporting. No provider requests. |
| `node --test test/forgeinterview-api.test.js` | Explicit `INTERVIEW_TEST_MONGO_URI` for a disposable database. Exercises authenticated creation, isolation, duplicate requests, pause, recovery, expiry and deletion through Express. Creates and drops a uniquely named test database. |
| `node --test test/forgeinterview-end-to-end.test.js` | Explicit `INTERVIEW_E2E_BASE` and a dedicated test user’s `INTERVIEW_E2E_TOKEN`. Uses the live model, revisits the saved session, retries an answer, reads the report and removes the test interview. This consumes provider tokens. |
| Browser and device acceptance | With microphone permission, check live transcription, playback, stopping, editing and text fallback. With Judge0 configured, check example, custom and hidden-case grading. Cross-check job text, report suggestions and confirmation against the actual account and opening. |
