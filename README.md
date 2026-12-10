# PathForge 🔥
> **Forge Your Path to Your Dream Role**

<div align="center">

![PathForge Banner](https://img.shields.io/badge/PathForge-AI%20Career%20Copilot-orange?style=for-the-badge&logo=rocket)
[![Live Demo](https://img.shields.io/badge/Live%20Demo-pathforge.duckdns.org-brightgreen?style=for-the-badge&logo=amazonaws)](https://pathforge.duckdns.org/)
[![GitHub](https://img.shields.io/badge/GitHub-Rishabhjain--92-black?style=for-the-badge&logo=github)](https://github.com/Rishabhjain-92/pathforge)

**An AI-powered Career Navigation Platform built for students and job seekers who want a clear, personalized, week-by-week path to their dream role — not just generic advice.**

</div>

---

## 🌐 Live Demo

**🚀 Production (AWS + Docker):** [https://pathforge.duckdns.org/](https://pathforge.duckdns.org/)  
**Backend API:** Running on the same AWS instance via Docker Compose (`port 5000`)  
**n8n Automation:** Running on the same AWS instance (`port 5678`)

---

## ✨ Features

### 🗺️ Dream Role Roadmap Generator
Enter your target role and dream company. PathForge reverse-engineers a personalized **month-by-month learning roadmap** with checkable tasks, progress tracking, and weekly recalibration via n8n automation.

### 📊 Skill Gap Analyzer
Compares your current skills against what top companies actually require. Gives you a **readiness score**, a categorized breakdown of matched vs. missing skills, and actionable next steps.

### 📝 AI Resume Analyzer
Upload your resume (PDF) and get an **instant ATS compatibility score**, missing skill detection, keyword analysis, and AI-generated improvement suggestions — powered by **Gemini AI**.

### 🎙️ ForgeInterview AI

Prepare for a role or a specific Job Finder opening with an adaptive interview. Practice mode offers coaching and retries. Real mode saves feedback for the final report. Both use the signed-in user’s available profile, roadmap and assessment evidence. Reports link assessed topics to revision tasks and targeted retakes. The web workspace supports optional voice interaction and isolated coding exercises. [Configuration, API and operator checks](docs/forgeinterview.md)

### 💡 Smart Recommendations
AI-generated personalized recommendations for **courses, projects, and internships** matched to your exact skill gaps. Organized by difficulty and category.

### 📈 Analytics Dashboard
Comprehensive visual analytics with **Area Charts, Radar Charts, Pie Charts, and Bar Charts** (via Recharts) — track interview score history, roadmap task completion, and skill growth over time.

### 🧠 Daily Quiz
A fresh AI-generated tech trivia question every day with a streak tracker to keep you sharp and engaged.

### 🔄 Weekly Recalibration (n8n Automation)
A backend automation pipeline (via **n8n**) that runs weekly, fetches active users, and automatically recalibrates each user's roadmap based on their actual task completion progress.

---

## 🛠️ Tech Stack

### Frontend
| Technology | Purpose |
|---|---|
| **React 19** | UI Framework |
| **Vite 6** | Build Tool & Dev Server |
| **Tailwind CSS v4** | Styling |
| **Framer Motion** | Animations & Micro-interactions |
| **Recharts** | Data Visualization (Area, Radar, Pie, Bar charts) |
| **Axios** | HTTP Client with dynamic baseURL |
| **React Router v7** | Client-side Routing |
| **React Hot Toast** | Notifications |
| **Lucide React** | Icon Library |

### Backend
| Technology | Purpose |
|---|---|
| **Node.js** | Runtime |
| **Express.js** | REST API Framework |
| **MongoDB Atlas** | Primary Application Database |
| **Mongoose** | ODM |
| **PostgreSQL 16** | n8n Workflow & State Persistence (via Docker) |
| **JWT** | Authentication |
| **Cloudinary** | Resume / File Storage |
| **Gemini AI** | Resume Analysis & Recommendations |
| **Groq AI (Llama 3)** | Fast Roadmap & Interview Generation |
| **n8n** | Weekly Roadmap Recalibration Automation |
| **bcryptjs** | Password Hashing |
| **Multer** | File Upload Middleware |

### DevOps & Infrastructure
| Technology | Purpose |
|---|---|
| **AWS** | Cloud Hosting (EC2 / compute) |
| **Docker** | Containerization of all services |
| **Docker Compose** | Multi-container orchestration |
| **Nginx** | Reverse proxy & React SPA routing |

### Deployment
| Platform | Service |
|---|---|
| **AWS** | Full-stack production hosting |
| **Docker Compose** | Orchestrates 4 containers (client, server, n8n, postgres) |
| **MongoDB Atlas** | Cloud Database |
| **Cloudinary** | File Storage CDN |

---

## 🏗️ Project Structure

```
PathForge/
├── client/                     # React Frontend
│   ├── src/
│   │   ├── pages/
│   │   │   ├── Landing.jsx         # Home / Marketing Page
│   │   │   ├── Dashboard.jsx       # User Dashboard + Daily Quiz
│   │   │   ├── Roadmap.jsx         # AI Roadmap Generator & Task Tracker
│   │   │   ├── SkillGap.jsx        # Skill Gap Analyzer
│   │   │   ├── Resume.jsx          # AI Resume ATS Scorer
│   │   │   ├── MockInterview.jsx   # AI Mock Interview + Voice Input
│   │   │   ├── Recommendations.jsx # Personalized Course/Project Suggestions
│   │   │   ├── Analytics.jsx       # Charts & Progress Analytics
│   │   │   ├── Profile.jsx         # User Profile Management
│   │   │   ├── Settings.jsx        # Account Settings
│   │   │   ├── About.jsx           # About Page
│   │   │   ├── Contact.jsx         # Contact Page
│   │   │   ├── Login.jsx           # Authentication
│   │   │   └── Register.jsx        # Authentication
│   │   ├── components/
│   │   │   ├── Layout.jsx          # App Shell with Sidebar
│   │   │   ├── Sidebar.jsx         # Navigation Sidebar
│   │   │   ├── Navbar.jsx          # Top Navigation Bar
│   │   │   └── ProtectedRoute.jsx  # Auth Guard
│   │   ├── context/
│   │   │   ├── AuthContext.jsx     # Global Auth State
│   │   │   └── ThemeContext.jsx    # Dark / Light Mode
│   │   └── main.jsx                # Entry Point + Axios baseURL config
│   ├── Dockerfile                  # Multi-stage build → Nginx:alpine
│   ├── nginx.conf                  # Nginx config for React Router SPA support
│   ├── vercel.json                 # SPA Routing Fallback for Vercel
│   └── vite.config.js
│
├── server/                     # Node.js Backend
│   ├── routes/
│   │   ├── authRoutes.js           # Register / Login
│   │   ├── userRoutes.js           # Profile CRUD
│   │   ├── roadmapRoutes.js        # Generate, Get, Update roadmap tasks
│   │   ├── skillGapRoutes.js       # Skill Gap Analysis
│   │   ├── resumeRoutes.js         # Resume Upload & ATS Analysis
│   │   ├── interviewRoutes.js      # Start, Submit, Feedback, History
│   │   ├── aiRoutes.js             # Resume AI, Daily Quiz, Recommendations
│   │   └── automationRoutes.js     # n8n Recalibration Webhook
│   ├── controllers/                # Route Handler Logic
│   ├── models/                     # Mongoose Schemas
│   ├── middleware/
│   │   ├── authMiddleware.js       # JWT Protect
│   │   └── automationMiddleware.js # n8n Secret Key Guard
│   ├── config/
│   │   └── db.js                   # MongoDB Connection
│   ├── Dockerfile                  # node:20-alpine production image
│   └── server.js                   # Express App Entry Point
│
├── docs/
│   └── n8n/
│       └── weekly-recalibration.json  # Exported n8n workflow definition
│
└── docker-compose.yml          # Orchestrates 4 containers: client, server, n8n, postgres
```

---

## 🚀 Getting Started (Local Development)

### Prerequisites
- Node.js v18+
- MongoDB Atlas account (or local MongoDB)
- Gemini API Key
- Groq API Key
- Cloudinary account
- Docker & Docker Compose (for containerized setup)
- AWS account (for production deployment)

### 1. Clone the Repository
```bash
git clone https://github.com/Rishabhjain-92/pathforge.git
cd pathforge
```

### 2. Setup the Backend
```bash
cd server
npm install
```

Create a `.env` file in the `server/` directory:
```env
MONGO_URI=your_mongodb_atlas_uri
JWT_SECRET=your_jwt_secret_key
PORT=5000
CLOUDINARY_CLOUD_NAME=your_cloudinary_cloud_name
CLOUDINARY_API_KEY=your_cloudinary_api_key
CLOUDINARY_API_SECRET=your_cloudinary_api_secret
GEMINI_API_KEY=your_gemini_api_key
GROQ_API_KEY=your_groq_api_key
```

Start the backend:
```bash
npm run dev
```

### 3. Setup the Frontend
```bash
cd client
npm install
```

Create a `.env` file in the `client/` directory:
```env
VITE_API_URL=http://localhost:5000
```

Start the frontend:
```bash
npm run dev
```

### 4. Open in Browser
```
http://localhost:5173
```

---

## 🌍 Deployment Guide

### 🐳 Docker + AWS (Production — Recommended)

This project is fully containerized and runs as **4 Docker services** via Docker Compose:

| Container | Image | Port |
|---|---|---|
| `pathforge_client` | `nginx:alpine` (React SPA) | `8080:80` |
| `pathforge_server` | `node:20-alpine` (Express API) | `5000:5000` |
| `pathforge_n8n` | `n8nio/n8n:latest` | `5678:5678` |
| `pathforge_n8n_db` | `postgres:16-alpine` | Internal only |

**Steps to deploy on AWS:**
1. SSH into your AWS EC2 instance
2. Install Docker & Docker Compose
3. Clone the repository
4. Create a `.env` file in the root directory with all required secrets:
```env
MONGO_URI=your_mongodb_atlas_uri
JWT_SECRET=your_jwt_secret_key
GROQ_API_KEY=your_groq_api_key
GEMINI_API_KEY=your_gemini_api_key
CLOUDINARY_CLOUD_NAME=your_cloudinary_cloud_name
CLOUDINARY_API_KEY=your_cloudinary_api_key
CLOUDINARY_API_SECRET=your_cloudinary_api_secret
AUTOMATION_API_KEY=your_n8n_secret_key
N8N_DB_USER=n8n
N8N_DB_PASSWORD=your_secure_db_password
N8N_DB_NAME=n8n
```
5. Start all containers:
```bash
docker-compose up -d --build
```
6. Access the app at `http://<your-aws-ip>:8080` ✅
7. Access n8n at `http://<your-aws-ip>:5678` ✅

> **Note:** PostgreSQL is only accessible within the Docker internal network. It is **not** exposed externally, ensuring database security.

---

### Frontend → Vercel (Alternative)
1. Push to GitHub
2. Import repo into [vercel.com](https://vercel.com)
3. Set **Root Directory** to `client`
4. Set **Build Command** to `npm run build`
5. Set **Output Directory** to `dist`
6. Add environment variable: `VITE_API_URL=https://your-backend-url.com`
7. Deploy ✅

### Backend → Render (Alternative)
1. Create a new **Web Service** on [render.com](https://render.com)
2. Connect your GitHub repo
3. Set **Root Directory** to `server`
4. Set **Build Command** to `npm install`
5. Set **Start Command** to `npm start`
6. Add all environment variables from your `.env` file
7. Deploy ✅

---

## 🔌 API Endpoints

| Method | Endpoint | Description | Auth |
|---|---|---|---|
| POST | `/api/auth/register` | Register new user | ❌ |
| POST | `/api/auth/login` | Login & get JWT | ❌ |
| GET | `/api/user/profile` | Get user profile | ✅ |
| PUT | `/api/user/profile` | Update profile | ✅ |
| POST | `/api/roadmap/generate` | Generate AI roadmap | ✅ |
| GET | `/api/roadmap` | Get current roadmap | ✅ |
| PUT | `/api/roadmap/task` | Update task completion | ✅ |
| GET | `/api/skill-gap` | Get skill gap analysis | ✅ |
| POST | `/api/resume/upload` | Upload & analyze resume | ✅ |
| POST | `/api/interview/start` | Start mock interview | ✅ |
| POST | `/api/interview/submit` | Submit answer | ✅ |
| GET | `/api/interview/feedback/:id` | Get interview scorecard | ✅ |
| GET | `/api/interview/history` | Get past interviews | ✅ |
| POST | `/api/ai/analyze-resume` | AI resume ATS scoring | ✅ |
| GET | `/api/ai/daily-quiz` | Get daily quiz question | ✅ |
| POST | `/api/ai/generate-recommendations` | AI recommendations | ✅ |
| GET | `/api/automation/active-users` | n8n: Get active users | 🔑 |
| POST | `/api/automation/recalibrate` | n8n: Recalibrate roadmap | 🔑 |

> ✅ = JWT Bearer Token required &nbsp;&nbsp; 🔑 = n8n Automation Secret required

---

## 📸 Screenshots

> Visit the live app at [pathforge-pi.vercel.app](https://pathforge-pi.vercel.app/) to see PathForge in action.

---

## 🤝 Contributing

Contributions are welcome! Feel free to:
- Open an issue for bug reports or feature requests
- Fork the repo and submit a pull request

---

## 👨‍💻 Developer

**Rishabh Jain**  
Full Stack Developer  
[![GitHub](https://img.shields.io/badge/GitHub-Rishabhjain--92-black?logo=github)](https://github.com/Rishabhjain-92)

---

## 📄 License

This project is open source and available under the [MIT License](LICENSE).

---


## ForgeAI career mentor

Open **ForgeAI Mentor** in the web sidebar for guidance based on your saved roadmap, interview results, resume analysis and current opportunities. You can review study plans, keep private career memories and confirm proposed changes directly in chat. The mentor uses the existing Groq key. Confirming changes requires MongoDB Atlas or a replica set. See the [ForgeAI setup, API and verification guide](docs/forgeai.md).

## Jobs and internships

Open **Jobs & internships** in the web sidebar or on the mobile dashboard. The finder starts with the signed-in user's target role and **India first**. Matching India-based openings at Indian employers come first, followed by other India-based openings, then the rest of the catalog. The selected sort applies within each group. **India only** limits the search to India-based work locations. **Worldwide** applies the selected sort across every location. The **Indian companies** chip independently filters by employer, including overseas openings at those companies. Saved searches and alerts use the same rules. Clear the role to browse the catalog, or try “Find remote React developer internships for freshers.” Search filters use employer-supplied information. Salary comparisons require a shared currency and pay period. A bare dollar sign retains its own currency category.

### What the scores mean

The **authenticity score** combines the configured employer source, application URL, last successful board check and evidence found in the posting. Scores of 85–100 indicate low risk, 50–84 need verification, and 0–49 indicate high risk. An unconfirmed posting can remain unscored. Serious payment or credential requests override positive signals and block direct application. A low-risk label estimates risk from the available evidence. The sender of a forwarded message still needs independent confirmation. Weights are in [opportunityScoring.json](server/config/opportunityScoring.json).

**Profile match** measures the fraction of recognized posting skills present in the user's PathForge profile. Missing inputs display a dash. **View Details** includes a separate, on-demand resume comparison with excerpts from the posting and resume, plus a cover letter draft, interview practice and a learning roadmap. The existing Resume page accepts PDF and DOCX uploads. Review generated material before using it.

Optional graduation year, degree and years of experience in Profile power the placement checks. The details show the employer wording alongside each comparison. The graduation filter can include listings with an unspecified batch. Indian compensation supports lakh/LPA ranges, CTC and separate fixed and incentive amounts. Pay filters require a comparable pay period.

Saved jobs record up to twelve changes to location, work mode, published pay, deadline or availability. The tracker and in-app alerts show the old and new values. A successful board snapshot supplies the evidence for removal. MongoDB's `opportunitysearchdays` collection retains daily first-page request counts, empty-result counts and the latest active India entry-level opening count for 90 days.

### Finding, verifying and tracking openings

- Use the quick filters for internships, remote work and low risk. Collections include latest openings, best matches and closing soon. Web users can open **Browse collections** and mobile users can open **Filters**.
- **Verify a Job Post** accepts a link, pasted text, an exported text/email message, or a PNG/JPEG screenshot. OCR extracts editable English and Hindi text before verification. The report distinguishes matching employer URLs, similar postings, unconfirmed links and individual warnings. Messages and screenshots are processed in memory. Selecting the AI review sends the supplied text to Groq. The optional private history keeps the risk label, score, indicator names and referenced employer posting for 60 days. The most recent ten summaries appear in the verification screen.
- A bookmark saves an opening. **Application tracker** records status changes, notes, interviews and reminders. Apply Now rechecks the current employer posting before opening it. Tracker status changes only when the user edits it.
- **Job alerts** saves the current search. Choose a daily summary or new matches checked every six hours. The first new-match alert includes current matches. Subsequent alerts use the first discovery time on each board. Digests include up to five examples. When enabled, alerts also flag saved openings approaching a published deadline. In-app notices expire after 60 days.
- The opportunity navigation includes saved jobs, the tracker, comparisons and alerts. In **Job alerts**, the data deletion control removes the user's opportunity records. Resume data belongs to the separate Resume feature.

### Deployment and data sources

The Express service uses PathForge's existing MongoDB and JWT authentication. It reads public Greenhouse boards for Razorpay, InMobi, Zinnov, Groww, CloudSEK, Glance, Karya and CommerceIQ as well as Cloudflare, GitLab, Grafana Labs, MongoDB and Rubrik. The Indian companies filter covers configured employers founded or headquartered in India. Job geography comes from the employer’s posted work location, including Indian cities and common city aliases. A generic remote or APAC location supplies insufficient evidence for the India-only filter. [Razorpay openings](https://job-boards.greenhouse.io/razorpaysoftwareprivatelimited), [InMobi openings](https://job-boards.greenhouse.io/inmobi), [Zinnov openings](https://job-boards.greenhouse.io/zinnov). Public board discovery requires no provider account. Fields such as salary, deadline and internship duration depend on what those employers publish. Discovery covers these configured sources.

After MongoDB connects, a worker checks every five minutes for boards due for refresh and requests at most two feeds concurrently. Successful snapshots refresh after six hours. A complete snapshot retires removed openings. After an upstream failure, the last successful snapshot remains available for up to 48 hours with its last check time. Explicit deadlines take effect between refreshes. MongoDB leases coordinate refreshes across API instances. Optional n8n scheduling uses the same leases. Import [the refresh workflow](docs/n8n/opportunities-refresh.json) and set its HTTP Header Auth credential to `x-automation-key` with the existing `AUTOMATION_API_KEY`.

| Setting | Use |
|---|---|
| `VITE_API_URL` / `EXPO_PUBLIC_API_URL` | Point the web or mobile build at the updated Express deployment. |
| `GROQ_API_KEY` | Enables AI interpretation, optional verification explanations and career tools. Core discovery and rule-based checks work independently. Resume comparisons strip email and phone patterns before transmission. |
| Tesseract with English and Hindi language data | Required on the API host for screenshot OCR. Included in the server Dockerfile with the Alpine English and Hindi data packages. Self-hosted Node deployments need the `tesseract` executable on the path and both the `eng` and `hin` language datasets. Accepts PNG or JPEG up to 3 MB and 8 megapixels, with one worker per API process. |
| `WEB_RISK_API_KEY` | Optional Google Cloud Web Risk Lookup API key. When configured, the server submits up to three links from a verification request to the provider. Lookup failures and unconfigured coverage appear in the report. |
| `OPPORTUNITY_EMAIL_WEBHOOK` / `OPPORTUNITY_EMAIL_SECRET` | Optional HTTPS delivery endpoint and bearer secret. Email requires user opt-in. The endpoint receives JSON with `id`, `to`, `subject` and `text`. Deduplicate by the `Idempotency-Key` header and return a successful status after accepting delivery. Failed deliveries are retried. |

### Main API routes

All routes below use the `/api/opportunities` prefix and the signed-in user's bearer token.

| Method | Route | Purpose |
|---|---|---|
| GET | `/` | Filter and paginate openings, with source timestamps. Optional `market` values are `India first` (default), `India only` and `Worldwide`. Add `indianEmployer=true` to select Indian companies. Omit `role` to start with the profile, or pass an empty string to browse all. |
| GET | `/:board/:id/details` | Current employer description, available pay ranges and office details. |
| GET | `/:board/:id/application` | Recheck the current employer posting and return its approved HTTPS application link. |
| POST | `/tools/intent`, `/tools/verify`, `/tools/ocr` | Interpret a query, verify supplied evidence or extract screenshot text. |
| POST | `/:board/:id/match`, `/tools/career/:board/:id` | Compare resume excerpts or generate career material for an active listing. |
| POST | `/check`, `/:board/:id/check` | Lightweight local checks on forwarded text. |
| GET / DELETE | `/workspace` | Read or erase the current user's opportunity data. |
| PUT / PATCH / DELETE | `/workspace/:board/:id` | Save, edit or remove a tracker entry. Updates include the last-seen `updatedAt` as `version` for conflict detection. |
| PUT | `/workspace/:board/:id/report`, `/workspace/alert` | Submit a suspicious-listing report or configure alerts. |
| POST / PATCH | `/workspace/history` (POST), `/workspace/notices` (PATCH) | Record a search or mark notifications as read. |

### Checks for a local release

When ready, run `npm test` in `server/` for the opportunity checks. Set `MONGODB_TEST_URI` to a disposable MongoDB instance to include the authenticated API and tracker lifecycle checks. The integration suite creates and removes a uniquely named database.

The opt-in end-to-end API check targets a running deployment via `OPPORTUNITY_E2E_BASE` and a disposable account's `OPPORTUNITY_E2E_TOKEN`. It reads real openings and submits a text-only verification. Keep the token out of source control.

For a manual walkthrough, search for an active role, inspect its evidence, save it, open its employer application and confirm that the tracker still says **Saved**. Change the status to **Applied** and reload to confirm persistence. Use **Verify a Job Post** with a plain-text payment request and confirm that it shows the quoted warning. Repeat the discovery, detail and tracker flow at a narrow viewport or on mobile.
