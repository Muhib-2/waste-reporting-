# Smart Community Waste Reporting System - Implementation Plan

CDE2333 Cloud Computing, Albukhary International University (AIU), Kedah.
Follow this file step by step. Tick each box as you finish it (`- [x]`).

## Table of contents

1. Summary and scope
2. Tech stack
3. Architecture
4. Phase 0: Setup
5. Phase 1: Database
6. Phase 2: Backend API
   - Phase 2b: Role hierarchy
7. Phase 3: Frontend
8. Phase 4: Integration and features
9. Phase 5: Testing
10. Phase 6: Deploy to the cloud
11. Phase 7: Improvements
12. Schedule, demo, deliverables and risks

---

## 1. Summary and scope

You will build one small cloud-hosted web app where residents report waste problems with a photo and a map pin, and admins track each report until it is resolved. Three people can finish it in about 14 days if you follow the phases in order.

**In scope (the prototype):**

- Register and log in (resident or admin)
- Submit a report: category, description, photo, location pin
- Public map and list of reports with status
- Admin dashboard: filter, change status, see simple statistics

**Out of scope (say so in the report and slides):** real-time push notifications, mobile app, payment, AI waste detection, integration with the council's real systems.

**How to use this plan**

1. Do the phases in order: 0 Setup, 1 Database, 2 Backend, 3 Frontend, 4 Integration, 5 Testing, 6 Deployment, 7 Improvements.
2. Every phase ends with a **Done when** line. Do not start the next phase until it is true.
3. Tick the checkboxes in this file as you go.
4. If time runs short, cut from the bottom of the improvements list, never from the core features.

**Assumption to check:** the feature list follows the topic (Smart Community Waste Reporting System, Kedah). Compare it with your 7-slide proposal and rename or remove anything that does not match, so the slides and the prototype tell the same story.

---

## 2. Tech stack

Use React for the frontend, Node.js with Express for the backend, and **PostgreSQL hosted on Supabase** as the database. Photos go into a Supabase Storage bucket. Every piece has a free tier, deploys from GitHub, and maps directly to cloud computing concepts you can discuss in the paper.

| Layer | Choice | Why this one |
| --- | --- | --- |
| Frontend | React + Vite, Tailwind CSS, React Router | Quick to start, many tutorials, builds to static files |
| Map | Leaflet + OpenStreetMap tiles | No API key, no billing card |
| Charts | Chart.js (react-chartjs-2) | Admin statistics in about 20 lines |
| Backend | Node.js + Express (REST API) | Same language as the frontend, simple to explain |
| Authentication | JWT + bcrypt | Stateless, works on any host |
| Database | PostgreSQL on Supabase | Managed cloud database, real SQL for statistics |
| File storage | Supabase Storage bucket | Cloud object storage with public photo URLs |
| Frontend hosting | Vercel | Deploys on every git push, built-in CDN |
| Backend hosting | Render (web service) | Deploys from GitHub, environment variables, HTTPS |
| Testing | Jest + Supertest, Vitest, Postman | Covers API, UI logic and manual API checks |
| Source control | GitHub (one repo, two folders) | Shared by all three members and used by both hosts |

**Why PostgreSQL and not a NoSQL database:** reports have clear relations (user, category, status history) and the admin dashboard needs counts by status, category and date. SQL does that in one query. Firebase Firestore would also work, but statistics are harder.

**Fallback if React is too heavy for the group:** plain HTML, CSS and JavaScript pages that call the same API. The backend and database stay identical.

**Check at signup:** free-tier limits change. Read the current limits on the Supabase, Render and Vercel pricing pages before relying on them.

---

## 3. Architecture

Every request follows one path: the user's browser, the React app, the REST API, then the database or the storage bucket.

```text
 Resident (phone browser) --+
                            |        HTTPS               SQL
 Admin (laptop browser) ----+--> React app <------> REST API <------> PostgreSQL (Supabase)
                                 React + Vite       Node + Express    users, categories,
                                 Vercel             Render            reports, report_updates
                                    ^                  ^   ^
                                    |                  |   |  upload
        OpenStreetMap (map tiles) --+                  |   +----------> Storage bucket (Supabase)
                                                       |                report-photos
        GitHub repo: a push redeploys both the --------+
        React app (Vercel) and the REST API (Render)
```

Residents and admins use the same React app. Only the API touches the database and storage, so passwords and keys never reach the browser. A push to GitHub redeploys both the frontend and the API.

**Structure rules that keep it clean**

- The frontend never touches the database or the storage keys.
- All secrets live in `.env` on the backend only.
- Roles are checked on the server, not just hidden in the UI.
- Every backend call from the frontend goes through one file, `src/api.js`.

**Data relationships**

- A user has many reports.
- A category has many reports.
- A report has many status updates in `report_updates`.

---

## 4. Phase 0: Setup (Day 1)

Get accounts, the repository and the team roles settled in one sitting, so nobody waits on anyone later.

**Team roles (three members)**

| Member | Owns | Also does |
| --- | --- | --- |
| A: Frontend | React app, map, forms, admin pages | Screenshots for slides |
| B: Backend and database | Express API, SQL schema, auth | API tests |
| C: Cloud and quality | Supabase, Render, Vercel, GitHub, testing | Paper sections on architecture and results |

**Steps**

- [ ] Install Node.js (LTS), Git and VS Code on every laptop; check with `node -v` and `git -v`
- [ ] Member C creates a GitHub repo `waste-reporting` and adds the other two as collaborators
- [ ] Create the folder layout below and commit it
- [ ] Member C creates a Supabase project, a Render account and a Vercel account (sign in with GitHub)
- [ ] Agree on branch rules: `main` is always working; everyone works on `feature/<name>` and merges by pull request
- [ ] Create a shared group chat thread for daily 10-minute check-ins

```text
waste-reporting/
  frontend/            React + Vite app
    src/pages/         Login, Register, SubmitReport, MyReports, ReportDetail, MapView, AdminDashboard
    src/components/    Navbar, ReportCard, StatusBadge, MapPicker
    src/api.js         all calls to the backend in one file
  backend/
    src/routes/        auth.js, reports.js, categories.js, stats.js
    src/middleware/    auth.js (verify JWT), role.js (admin only), upload.js
    src/db.js          database connection
    src/server.js      starts Express
    tests/             Jest + Supertest
  database/
    schema.sql         tables
    seed.sql           sample data
  docs/                diagrams, test report, screenshots
  README.md
```

**Done when:** all three can clone the repo, run `npm install` in both folders, and see an empty page and an empty server start without errors.

---

## 5. Phase 1: Database (Day 2)

The database has four tables: users, categories, reports and report_updates (the status history). Build it first because the backend and frontend both depend on it.

**Steps**

- [ ] In Supabase open **SQL Editor**, paste `schema.sql` below and run it
- [ ] Run `seed.sql` to add the categories, one admin user and 5 to 10 sample reports around Kedah
- [ ] In **Storage** create a bucket named `report-photos` and set it to public read
- [ ] Copy the connection string and the project URL into a private `.env` file (never commit it; add `.env` to `.gitignore`)

```sql
CREATE TABLE users (
  id SERIAL PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  email VARCHAR(150) UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  role VARCHAR(10) NOT NULL DEFAULT 'resident' CHECK (role IN ('resident','admin')),
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE categories (
  id SERIAL PRIMARY KEY,
  name VARCHAR(60) UNIQUE NOT NULL
);

CREATE TABLE reports (
  id SERIAL PRIMARY KEY,
  user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  category_id INT NOT NULL REFERENCES categories(id),
  title VARCHAR(120) NOT NULL,
  description TEXT,
  latitude DOUBLE PRECISION NOT NULL,
  longitude DOUBLE PRECISION NOT NULL,
  address_text VARCHAR(200),
  photo_url TEXT,
  status VARCHAR(15) NOT NULL DEFAULT 'submitted'
    CHECK (status IN ('submitted','verified','in_progress','resolved','rejected')),
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE report_updates (
  id SERIAL PRIMARY KEY,
  report_id INT NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
  admin_id INT NOT NULL REFERENCES users(id),
  old_status VARCHAR(15),
  new_status VARCHAR(15) NOT NULL,
  note TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX idx_reports_status ON reports(status);
CREATE INDEX idx_reports_category ON reports(category_id);
CREATE INDEX idx_reports_created ON reports(created_at);

INSERT INTO categories (name) VALUES
  ('Illegal dumping'), ('Overflowing bin'), ('Missed collection'),
  ('Hazardous waste'), ('River or drain litter'), ('Other');
```

**Status flow:** submitted, then verified, then in_progress, then resolved. An admin can also mark a report rejected (spam or duplicate).

**Done when:** you can run `SELECT * FROM reports;` in the SQL Editor and see your sample rows, and the `report-photos` bucket exists.

---

## 6. Phase 2: Backend API (Days 3 to 5)

Build the Express REST API in this order: server and health check, auth, reports, admin actions, statistics. Test every endpoint in Postman before the frontend uses it.

**Steps**

- [ ] In `backend/` run `npm init -y`, then install `express cors dotenv pg bcrypt jsonwebtoken multer @supabase/supabase-js helmet express-rate-limit`; dev tools: `nodemon jest supertest`
- [ ] Write `db.js` (connect with the Supabase connection string from `.env`) and `server.js` (JSON parsing, CORS, helmet)
- [ ] Add `GET /api/health` returning `{status:"ok"}`. Test it first; you will reuse it after deployment
- [ ] Build auth: hash passwords with bcrypt on register, sign a JWT on login (expires in 1 day), and write `middleware/auth.js` to verify it
- [ ] Build `role.js` middleware that rejects non-admins with 403
- [ ] Build report endpoints; use parameterised queries only (`$1`, `$2`), never string concatenation
- [ ] Build photo upload with `multer` (memory storage): accept only JPG or PNG, max 5 MB, then upload to the `report-photos` bucket and save the public URL
- [ ] Build the admin status change so it updates `reports.status` and inserts a row into `report_updates` in one transaction
- [ ] Build `GET /api/stats` with `GROUP BY` queries
- [ ] Save every working request as a Postman collection and export it to `docs/`

**Endpoints**

| Method and path | Who | What it does |
| --- | --- | --- |
| `GET /api/health` | Anyone | Server is alive |
| `POST /api/auth/register` | Anyone | Create a resident account |
| `POST /api/auth/login` | Anyone | Return JWT and user info |
| `GET /api/auth/me` | Logged in | Current user |
| `GET /api/categories` | Anyone | List categories for the form |
| `POST /api/reports` | Logged in | Create report (multipart: fields + photo) |
| `GET /api/reports` | Anyone | List reports; filters `status`, `category`, `mine=true` |
| `GET /api/reports/:id` | Anyone | One report with its status history |
| `PATCH /api/reports/:id/status` | Admin | Change status, add a note |
| `DELETE /api/reports/:id` | Admin | Remove spam |
| `GET /api/stats` | Admin | Counts by status, category and day |

**Rules to build in from the start**

- Return clear errors: 400 bad input, 401 not logged in, 403 not allowed, 404 not found
- Validate every input (title length, latitude between -90 and 90, longitude between -180 and 180)
- Never return `password_hash`
- Keep secrets (`DATABASE_URL`, `JWT_SECRET`, Supabase service key) in `.env` only

**Done when:** the whole Postman collection passes against your local server, and a resident cannot call the admin endpoints.

---

## Phase 2b: Role hierarchy

Kedah has 12 districts, and one person cannot manage every report. Phase 2b splits the work by area and adds three roles.

| Role | Who | Can do |
| --- | --- | --- |
| `resident` | Anyone who registers | Submit reports (choosing an area) and track their own |
| `admin` | Area admin, one district | Verify, update and delete reports **in their own area only**; send escalations to the administrator; see their area's stats |
| `superadmin` | The administrator | Everything, in all areas, plus: manage areas, create and disable admins, assign reports, answer escalations, read the audit log and per-admin stats |

**New tables** (`database/migration_002_roles.sql`; `database/schema.sql` already includes them for a fresh setup):

- `areas`: the 12 Kedah districts, seeded by `database/seed_areas.sql`
- `users` gains `area_id` (an admin's district) and `is_active` (the superadmin can disable an account; the change takes effect immediately)
- `reports` gains `area_id` (required on new reports) and `assigned_to` (an admin of that area)
- `audit_log`: who did what and when (logins of admins, status changes, deletions, assignments, admin and area changes, escalations)
- `escalations`: messages from an area admin to the administrator, with a status (`open`, `reviewed`, `closed`) and a response

**Automatic routing:** the resident only drops a pin on the map. The form finds the district from the address lookup (OpenStreetMap), so a report from Langkawi goes straight to the Langkawi admin and never reaches another district. The resident can correct the district if it's wrong, and points outside Kedah are refused. `database/migration_003_area_towns.sql` adds each district's main town and map position, which the backend uses as a fallback (the nearest main town).

**Making accounts:** residents register in the app. The superadmin creates area admins with `POST /api/admins`. A superadmin is created from `backend/` with `node scripts/create-admin.js --role superadmin`, or `node scripts/make-admin.js <email> --role superadmin` for an existing account. All endpoints and rules are in `docs/api.md`.

**Done when:** an area admin cannot touch reports outside their area, a disabled admin is locked out, and the superadmin can see the audit log, escalations and per-admin stats.

---

## 7. Phase 3: Frontend (Days 3 to 7, in parallel with the backend)

Member A starts with fake data so the frontend does not wait for the backend. Once the API works, swap the fake data for real calls in `src/api.js`.

**Steps**

- [ ] In `frontend/` run `npm create vite@latest . -- --template react`, then install `react-router-dom leaflet react-leaflet chart.js react-chartjs-2` and set up Tailwind
- [ ] Build the layout: Navbar (Home, Map, Submit, My Reports, Admin, Login or Logout) and routes for every page below
- [ ] Put every backend call in `src/api.js` and read the base URL from `import.meta.env.VITE_API_URL`
- [ ] Store the JWT in `localStorage`; add a `ProtectedRoute` wrapper that redirects to Login, and an admin-only version
- [ ] Build the pages in the order shown in the table
- [ ] Make every page usable on a phone screen (residents will report from their phones)
- [ ] Add loading states, error messages and empty states ("No reports yet") to every page

**Pages**

| Order | Page | Main parts |
| --- | --- | --- |
| 1 | Register and Login | Forms with validation messages |
| 2 | Submit Report | Category dropdown, title, description, photo picker with preview, map where the user taps to drop a pin, button "Use my current location" |
| 3 | Map View (public) | Leaflet map with a marker per report, colour by status, popup with title, category, photo and status |
| 4 | Report List and Detail | Filter by status and category; detail page shows the photo, location and a status timeline |
| 5 | My Reports | Only the logged-in user's reports and their current status |
| 6 | Admin Dashboard | Table of all reports with filters, status dropdown plus note, delete button, and charts: reports per status, per category, per day |

**Design rules**

- Use one colour per status everywhere (for example grey submitted, blue verified, orange in progress, green resolved, red rejected) through a single `StatusBadge` component
- Keep forms short; only category, location and photo are essential
- If the browser blocks GPS, the user can still tap the map to place the pin

**Done when:** every page renders with fake data, looks acceptable on a phone and a laptop, and the Submit Report form produces the exact fields the API expects.

---

## 8. Phase 4: Integration and features (Days 7 to 9)

Connect the real frontend to the real backend locally, then lock the feature list. Features are split into three tiers so you always know what to cut.

**Steps**

- [ ] Run backend on port 5000 and frontend on port 5173; set `VITE_API_URL=http://localhost:5000/api`
- [ ] Replace the fake data with real calls, one page at a time, in the order of the Pages table
- [ ] Walk the full story once as a resident: register, log in, submit a report with a photo, see it on the map, see it in My Reports
- [ ] Walk the full story as an admin: log in, open the report, change status to verified, then resolved, and confirm the resident sees the new status and the timeline
- [ ] Fix every bug you find and note it in `docs/bug-log.md` (bug, cause, fix); this feeds the testing section of the paper
- [ ] Merge to `main` only when the whole story works

**Feature tiers**

| Tier | Features | Rule |
| --- | --- | --- |
| Must have (core) | Register and login, submit report with photo and pin, map, list, detail, My Reports, admin status change, basic statistics | Required for the demo |
| Should have | Filters on list and map, status timeline, status history notes, input validation messages, mobile-friendly layout | Do after core works |
| Nice to have | See Phase 7 | Only if time remains |

**Done when:** both full stories (resident and admin) run from start to end locally with no errors in the browser console or the server log.

---

## 9. Phase 5: Testing (Days 9 to 11)

Test in four layers: automated API tests, manual test cases, security checks and a small usability test. Record every result in a test report, because it becomes your Results section.

**Steps**

- [ ] Member B writes Jest + Supertest tests for auth and reports (see the list below) and runs them with `npm test`
- [ ] Member A writes a few Vitest tests for form validation and the `StatusBadge` component
- [ ] Member C runs the manual test cases in the table on a phone and on a laptop and fills in Pass or Fail
- [ ] Run the security checks
- [ ] Run a quick load test after deployment (Phase 6) and note the results
- [ ] Ask 3 to 5 classmates to submit a report without help; note where they hesitate
- [ ] Fix all Fail items, re-run, and save the final results in `docs/test-report.md`

**Automated API tests to write**

- Register with a new email returns 201; with a duplicate email returns 400
- Login with a wrong password returns 401
- Creating a report without a token returns 401
- Creating a report with latitude 200 returns 400
- A resident calling `PATCH /api/reports/:id/status` returns 403
- An admin status change returns 200 and adds a row to `report_updates`

**Manual test cases**

| ID | Scenario | Expected result | Pass or Fail |
| --- | --- | --- | --- |
| T01 | Register with valid details | Account created, redirected to login | |
| T02 | Log in with a wrong password | Clear error, no login | |
| T03 | Submit report with photo and pin | Appears on map and in My Reports as "submitted" | |
| T04 | Submit report with no category | Form blocks and shows a message | |
| T05 | Upload a 10 MB file or a PDF | Rejected with a message | |
| T06 | Deny GPS permission | User can still tap the map to set the pin | |
| T07 | Resident opens the admin page by URL | Redirected or shown "not allowed" | |
| T08 | Admin changes status to resolved | Resident sees the new status and the timeline entry | |
| T09 | Filter list by status "resolved" | Only resolved reports shown | |
| T10 | Open the site on a phone | No horizontal scrolling, buttons tappable | |
| T11 | Refresh a protected page while logged in | User stays logged in | |
| T12 | Log out, press browser Back | Protected pages do not show data | |

**Security checks**

- Try `' OR 1=1 --` in the login email and in the search filter; nothing unexpected should happen
- Confirm `.env` is not in the GitHub repository and no key appears in the frontend code
- Confirm uploads accept only JPG and PNG up to 5 MB
- Confirm passwords in the database are hashes, not plain text

**Load test (after deployment):** run `npx autocannon -c 20 -d 15 https://<your-backend>/api/reports` and record requests per second and errors. This gives you a real scalability and performance number to discuss.

**Done when:** all automated tests pass, every manual case is Pass (or has a logged reason and a fix plan), and `docs/test-report.md` exists.

---

## 10. Phase 6: Deploy to the cloud (Days 10 to 11)

Deploy backend first, then frontend, then point the frontend at the live backend. Member C leads; the others watch and take notes, because the deployment is the heart of a cloud computing project.

**Steps**

- [ ] Push `main` to GitHub
- [ ] **Render:** New, Web Service, pick the repo, set root directory `backend`, build command `npm install`, start command `node src/server.js`
- [ ] On Render add environment variables: `DATABASE_URL`, `JWT_SECRET`, `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`, `FRONTEND_URL`
- [ ] Open `https://<your-service>.onrender.com/api/health` and confirm `{status:"ok"}`
- [ ] **Vercel:** New Project, pick the repo, set root directory `frontend`, framework Vite, build `npm run build`, output `dist`
- [ ] On Vercel add `VITE_API_URL=https://<your-service>.onrender.com/api`
- [ ] In the backend CORS settings allow only your Vercel URL (read it from `FRONTEND_URL`)
- [ ] Re-run manual tests T01 to T12 on the live URLs, from a phone on mobile data
- [ ] Run the load test from Phase 5 and save the numbers
- [ ] Take screenshots of the live app, the Render dashboard, the Supabase tables and the Vercel deployment for the report and slides
- [ ] Write the final `README.md` for the repo: what the app does, live links, how to run locally, environment variable names (no values), test accounts

**Cloud concepts to name in your paper and slides**

| What you did | Cloud concept |
| --- | --- |
| Render runs the API without you managing a server | PaaS (platform as a service) |
| Supabase runs PostgreSQL and storage for you | Managed database and object storage |
| Vercel serves the frontend from edge locations | CDN and static hosting |
| Push to GitHub triggers a new deploy | Continuous deployment |
| Environment variables hold secrets | Secure configuration |
| Free tiers scale to a paid plan without code changes | Elasticity and pay as you go |

**Known limits to mention honestly:** free web services can sleep after inactivity, so the first request after a pause may take several seconds. Free database projects can also pause when unused.

**Done when:** a person who is not in your group opens the Vercel link on their phone, registers, submits a report with a photo, and you see it appear in Supabase.

---

## 11. Phase 7: Improvements (Days 12 to 13, only if the core is deployed and tested)

Pick improvements from the top of this list. Each one is small, visible in a demo, and easy to explain in the paper. Do not start any of them before Phase 6 is done.

| Priority | Improvement | Effort | What to do |
| --- | --- | --- | --- |
| 1 | Rate limiting and login lockout | 1 hour | `express-rate-limit` on login and report creation |
| 2 | Report "me too" button (upvote) | 3 hours | New table `report_votes(user_id, report_id)`; show the count on the map popup |
| 3 | Duplicate warning | 3 hours | On submit, query reports within about 50 metres with the same category and ask "Is this the same problem?" |
| 4 | Heatmap or marker clusters | 2 hours | `leaflet.markercluster` or `leaflet.heat` on the public map |
| 5 | CSV export for admins | 2 hours | `GET /api/reports/export` returns CSV |
| 6 | Email on status change | 3 hours | Nodemailer or a transactional email service; send when status becomes resolved |
| 7 | Malay and English toggle | 3 hours | A small translations object and a language button |
| 8 | Collector role | 4 hours | Add role `collector`, assign reports, collectors update only their own |
| 9 | CI pipeline | 2 hours | GitHub Actions runs `npm test` on every pull request |
| 10 | Installable web app (PWA) | 2 hours | Manifest and service worker so residents can add it to the home screen |

**Each improvement follows the same loop**

1. Create a `feature/<name>` branch
2. Change the database first if needed, then the API, then the page
3. Add at least one automated test
4. Add a row to the manual test table and run it
5. Merge, let Render and Vercel redeploy, and re-check on the live site

**Future work (write it in the paper, do not build it):** AI photo classification of waste type, SMS or WhatsApp reporting, integration with the council's collection schedule, and IoT bin sensors.

---

## 12. Schedule, demo, deliverables and risks

The schedule below runs 14 days from the day you start. If your deadline is shorter, compress Phase 7 first, then shorten testing, and never skip deployment.

**14-day schedule**

| Days | Phase | A: Frontend | B: Backend and DB | C: Cloud and quality |
| --- | --- | --- | --- | --- |
| 1 | 0 Setup | Install tools, Vite app | Install tools, Express app | Repo, accounts, folder layout |
| 2 | 1 Database | Fake data file | Run schema and seed | Storage bucket, `.env` template |
| 3 to 5 | 2 and 3 | Layout, auth pages, Submit form | Auth, reports, upload | Postman collection, test plan |
| 6 to 7 | 3 | Map, list, detail, My Reports | Admin endpoints, stats | Draft README, bug log |
| 7 to 9 | 4 Integration | Swap fake data for API | Fix API issues | Walk both user stories |
| 9 to 11 | 5 Testing | Vitest, mobile fixes | Jest + Supertest | Manual tests, security, usability test |
| 10 to 11 | 6 Deploy | Vercel setup | Render setup | Lead deploy, load test, screenshots |
| 12 to 13 | 7 Improvements | Picked items | Picked items | Test report, slides update |
| 14 | Finish | Demo rehearsal | Demo rehearsal | Final README, tag release `v1.0` |

**Five-minute demo script**

1. One slide: the problem in Kedah and the goal (30 seconds)
2. On a phone: register, submit a report with a photo and a pin (90 seconds)
3. On a laptop as admin: open the new report, change status, add a note (60 seconds)
4. Show the resident's view updating, then the public map and the statistics charts (60 seconds)
5. Show the architecture diagram, Render, Supabase and Vercel dashboards, and the test results (60 seconds)

Before the demo: open the live site 5 minutes early so the free-tier services are awake, and keep a screen recording as backup.

**Deliverables checklist**

- [ ] GitHub repository with clear commit history from all three members
- [ ] Live frontend URL and live backend health URL
- [ ] `README.md` with setup steps and test accounts
- [ ] Architecture diagram (from section 3) saved in `docs/`
- [ ] `docs/test-report.md` and `docs/bug-log.md`
- [ ] Screenshots: every page, cloud dashboards, test results
- [ ] Slides updated with real screenshots and the cloud concepts table
- [ ] Paper sections for implementation and results, if the lecturer asks for them, using the test report and load test numbers

**Risks and fallbacks**

| Risk | Fallback |
| --- | --- |
| Render free service is slow after sleeping | Open `/api/health` before the demo; mention it as a free-tier limit |
| Supabase project paused | Open the dashboard a day before and resume it if needed |
| Map or GPS fails on a phone | Tap-to-place pin always works |
| Photo upload fails | Make the photo optional for the demo while you debug |
| A member falls behind | Drop items from the bottom of Phase 7, then from Should have; core stays |
| Merge conflicts | Small pull requests, pull `main` every morning |
| Secret key pushed to GitHub | Rotate the key immediately in Supabase or Render and remove it from the code |

**Open question:** confirm the CDE2333 submission or presentation date and fit the 14-day schedule to the real deadline.
