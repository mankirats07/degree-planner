# Degree Planner — Mechanical Engineering (Mechatronics)

A personal planner for the UofM Mechanical Engineering degree. It knows every prerequisite, the real class
timetable and the program rules, and helps you decide what to take each term.

**Open it:** `https://<your-github-username>.github.io/degree-planner/` (works on phone and laptop, and offline).

| Tab | What it's for |
|---|---|
| **Terms** | Your plan, term by term. Drag courses in (on a phone: the ⋯ menu). Problems are explained in plain words. "Week view" shows the timetable and lets you pin sections. |
| **Auto-plan** | Finds the earliest graduation that really fits the timetable, and shows 2–3 alternatives side by side. |
| **Electives** | Pick your 5 technical electives and track the Mechatronics stream (at least 3). |
| **Models** | The department's Model A / Model B / 4-year plans laid over the real timetable, showing where they break. |
| **Graph** | Every course and its prerequisites. Tap one to see what it unlocks. |
| **Priority** | Which courses matter most to take early, with the reasons. |

**Put it on your phone's home screen:** open the link in Safari (iPhone: Share → *Add to Home Screen*) or
Chrome (Android: ⋮ → *Install app*). It then opens like an app and works without internet.

**Where your plan is saved:** in the browser on each device. If you sign in with Google (Sync menu, top
right), it's also saved to your own Firebase database and stays the same on all your devices. The Sync menu
can also download your plan as a file and load it back.

---

## Each July: update the schedule

The Registrar publishes next year's timetable (Fall and Winter) in the summer. Until you add it, the app
*guesses* future terms by reusing the latest timetable for the same season, and labels those terms
**"Forecast times"**. Doing this once a year takes about 15 minutes. You don't need to know any programming.

### 1. Download the timetable files

1. On the University of Manitoba website, find the Registrar's **class schedule** page (search
   *"UManitoba class schedule"*). Look for the public Excel files (`.xlsx`) for the **Fall** and **Winter**
   terms of the next school year.
2. Download both. They are usually named after the **term code**, for example
   `202790-class-schedule-public.xlsx`.
3. Move both files into this project folder (the folder that has `package.json` in it). They won't be
   uploaded anywhere; the project ignores `.xlsx` files.

**Term codes** are the year, then `10` for Winter, `50` for Summer or `90` for Fall:

| Term | Code |
|---|---|
| Fall 2027 | `202790` |
| Winter 2028 | `202810` |
| Summer 2028 | `202850` |
| Fall 2028 | `202890` |

Careful: the Winter term of the 2027–28 school year is **2028**10.

### 2. Open a terminal in the project folder

- **Windows:** open the project folder in File Explorer, right-click an empty spot → *Open in Terminal*.
- **VS Code:** *Terminal* menu → *New Terminal*.

The first time on a new computer, run `npm install` (it downloads the tools; takes a minute).

### 3. Import each file

Type this, with your file name and term code, and press Enter:

```
npm run import-schedule -- 202790-class-schedule-public.xlsx 202790
```

Then the same for Winter:

```
npm run import-schedule -- 202810-class-schedule-public.xlsx 202810
```

(The `--` matters; it passes the file name through to the script.)

Each run writes `data/sections/<code>.json` and prints a short report. **Read it**:

- **"Missing compared with …"**: courses that were in last year's timetable but not this one. Usually that
  means the course isn't offered this year, and the app will now say so. If it's a course you need, check the
  Registrar's site to be sure.
- **"In these subjects but not in courses.json"**: new MECH 3000/4000 courses. If one is a new technical
  elective you might want, add it to `data/courses.json` and to `technicalElectives.pool` in
  `data/program.json` (copy an existing elective's entry and change it).
- If it says it **couldn't find the header row**, the Registrar changed the spreadsheet's column names. Open
  `scripts/schedule-parser.ts` and add the new name to the list in `COLUMNS` (instructions are at the top of
  that file).

### 4. Check everything

```
npm run validate
```

This checks all the data files. It must end with **"All data OK."** (warnings are fine). If it shows
**ERROR** lines, each one says which file and course is wrong.

```
npm test
```

All tests should pass. If a test about the **graduation term** fails, the new timetable really changed what's
possible (a course moved or a clash appeared). Open the app (next step), run Auto-plan and look. Then
update the expected term in `tests/solver.test.ts` to match.

### 5. Update your record

Open `data/me.json` and:

- move courses you finished into the `"done"` list;
- under `"terms"`, add the terms you've registered for, with `"status": "registered"`, and the sections you
  got (`"sections": ["A01", "B02"]`) so the week view pins them.

Run `npm run validate` again after editing; it catches typos in course codes.

### 6. Look at it

```
npm run dev
```

Open the address it prints (`http://localhost:5173/degree-planner/`). The new terms should no longer say
"Forecast times". Press `Ctrl+C` in the terminal to stop it.

### 7. Publish

```
git add -A
git commit -m "Timetable for 2027-28"
git push
```

GitHub checks and publishes the site in about two minutes. On github.com, the **Actions** tab shows a green
tick when it's done, or a red cross if a check failed (GitHub also emails you; nothing changes on the live site
until it passes). Then open the app. When it says **"New version available"**, tap **Update**.

---

## One-time setup

### Publish on GitHub Pages

The workflow in `.github/workflows/deploy.yml` checks the data, runs the tests, builds the site and publishes
it on every push to `main`.

1. Create a repository called `degree-planner` on GitHub and push this folder to it.
2. On GitHub: the repository → **Settings** → **Pages** → under *Build and deployment*, set **Source** to
   **GitHub Actions**.
3. Push (or Actions tab → *Check and deploy* → *Run workflow*). The site appears at
   `https://<your-github-username>.github.io/degree-planner/`.

If you rename the repository, change `base` in `vite.config.ts` (and `start_url`/`scope` there) to match.

### Set up sign-in and sync (Firebase)

This is free (Firebase's "Spark" plan; it never asks for a card). The Firebase console changes its menus now
and then, so if a name below doesn't match exactly, look for the closest one.

1. **Create the project.** Go to <https://console.firebase.google.com> and sign in with your Google account.
   Click **Create a new Firebase project**. Name it `degree-planner` → **Continue**. Turn **off** Google
   Analytics (not needed) → **Create project** → wait → **Continue**.
2. **Register the web app.** On the project's home page click the **Web** icon (`</>`, under "Get started by
   adding Firebase to your app"). App nickname: `degree-planner-web`. Leave "Also set up Firebase Hosting"
   **unticked**. Click **Register app**.
3. **Copy the settings into the app.** The next screen shows code with `const firebaseConfig = { apiKey: …,
   authDomain: …, projectId: …, … };`. Copy just the `{ … }` part. Open `src/sync/config.ts` and replace
   `null` with it, so the line reads
   `export const firebaseConfig: FirebaseOptions | null = { apiKey: "…", … };`. Save. Back in the browser,
   click **Continue to console**. (You can find these values again later under ⚙ **Project settings** →
   **General** → *Your apps*.) They are not secret; step 5 is what keeps your plan private.
4. **Turn on Google sign-in.** Left menu: **Build** → **Authentication** (it may be under **Security**) →
   **Get started** → **Sign-in method** tab → **Google** → switch **Enable** on → choose your email as the
   *project support email* → **Save**.
   Then the **Settings** tab → **Authorized domains** → **Add domain** → type
   `<your-github-username>.github.io` → **Add**. (`localhost` is already there, for `npm run dev`.)
5. **Create the database.** Left menu: **Build** → **Firestore Database** → **Create database**. If
   asked for an edition, choose **Standard**. Keep the Database ID `(default)`. Location:
   **northamerica-northeast2 (Toronto)** → **Next** → **Start in production mode** → **Create**.
   When it's ready, open the **Rules** tab, delete everything there, paste in the whole contents of
   `firestore.rules` from this project, and click **Publish**.
6. **Try it.** Run `npm run dev`, open the app, click **Sync** (top right) → **Sign in with Google**. The dot
   turns green and says *Synced*. Then push (`git add -A`, `git commit -m "Turn on sync"`, `git push`) so the
   live site has it too.

**If something goes wrong,** the Sync menu shows the reason:
- *"This website address is not allowed to sign in"*: redo the *Authorized domains* part of step 4.
- *"The cloud refused access"*: redo the *Rules* part of step 5.
- If both devices changed the plan while apart, the app asks which to keep, and saves the other as a
  backup (Sync menu → *Restore backup*).

---

## For reference

### Commands

| Command | What it does |
|---|---|
| `npm install` | Downloads the tools (once per computer). |
| `npm run dev` | Runs the app on your computer at `http://localhost:5173/degree-planner/`. |
| `npm run validate` | Checks all data files. GitHub runs this on every push. |
| `npm test` | Runs the tests (including the timetable facts the app relies on). |
| `npm run import-schedule -- <file.xlsx> <code>` | Imports a Registrar timetable spreadsheet. |
| `npm run build` | Builds the website into `dist/` (GitHub does this for you). |

### Where things are

| Path | What's in it |
|---|---|
| `data/courses.json` | Every course: title, credit hours, prerequisites (`pre`), co-requisites (`co`), how heavy it is (`weight` 1–5), notes. |
| `data/program.json` | Degree rules: required courses, technical electives and the Mechatronics stream, co-op, the official model plans. |
| `data/sections/<code>.json` | One timetable per term (made by `import-schedule`). |
| `data/me.json` | Your record: courses done, terms in progress and registered, pinned sections. |
| `src/` | The app. `model/` reads the data, `sched/` finds clash-free sections, `plan/` has the rules and the auto-planner, `ui/` is the screens, `sync/` is sign-in and cloud saving. |
| `scripts/` | `validate`, `import-schedule` and `make-icons`. |
| `tests/` | Automatic checks. |
| `firestore.rules` | The database security rule (paste it into Firebase, setup step 5). |

### Privacy

The website is public, and it includes the files in `data/`. That means anyone with the link could see which
courses `data/me.json` says you've done. It holds no name, student number or grades. The changes you make in
the app (your plan) are stored only in your browser and in your own Firestore database, which only your
Google account can read.
