---
name: omnivox-mcp
description: Access Quebec college student data (Omnivox/Lea/Mio) — courses, grades, daily/weekly schedule, school calendar, assignments, updates, MIO messaging, documents, final grades and R score, program progression, and more.
metadata: {"openclaw":{"emoji":"🎓","requires":{"bins":["node","npm","git"]},"install":[{"id":"git","kind":"download","url":"https://github.com/Beat-YT/omnivox-mcp.git","extract":false,"label":"Clone from GitHub"}]}}
---

# Omnivox MCP

Access Quebec college student portals (Omnivox/Lea) — courses, grades, schedule, messaging, documents, final grades, program progression, and more.

One instance = one student account. All data stays local.

**Repository:** https://github.com/Beat-YT/omnivox-mcp
**Setup guide:** See `README.md` in the repository root and the github wiki for installation and configuration instructions.

---

## What is Omnivox?

Omnivox is the web portal used by virtually all CEGEPs (Quebec's public colleges) for student services — schedule, grades, messaging, documents, and admin forms all in one place.

### Key Concepts

- **Lea**: the course-management layer (like Google Classroom). Each course has documents, assignments, evaluations, and announcements.
- **MIO**: internal messaging system between students and teachers. Works like email but contained within Omnivox.
- **Terms**: semesters have numeric IDs (e.g. `20261` = Winter 2026). Most tools default to the current term.
- **Course IDs**: format is `{code}.{group}` (e.g. `2434K5EM.1011`). Get them from `get-courses-summary`.
- **Evaluations**: any graded assessment (exam, quiz, lab, project). Each has a weight and mark.
- **Program (DEC)**: a fixed grid of courses, general education shared by every program plus the program's own, planned over 4 terms (pre-university) or 6 (technical). The pass mark is 60.
- **Prerequisites (préalables)**: absolute means the earlier course must be passed, relative means it must have been taken with a minimum grade (usually 50), corequisite means it is taken before or in the same term.
- **R score (cote R)**: the score Quebec universities use to rank applicants. It is updated three times a year, weeks after final grades are posted, and shown on the final grades PDF, per course and overall.

---

## Prerequisites

Micro-managing a student autonomously means seeing everything they see. Verify each item before promising anything. Missing any one of them leaves a blind spot.

- [ ] **1. Access to Omnivox.** This server must be running and logged in. Confirm with `get-overview`. If it errors, the session cookies have probably expired and the user must re-authenticate with the Electron auth app.
- [ ] **2. Access to a document parser** such as [docling](https://github.com/docling-project/docling) that converts PDF, DOCX, PPTX and similar files into markdown. Nearly everything that matters (syllabi, lab instructions, assignment sheets, study guides, the final grades PDF, the progression chart) is a file. Without a parser you cannot read them, and most of the guidance in this document becomes impossible to follow.
- [ ] **3. Access to the school calendar.** You need the academic calendar (semester start, reading week, holidays, exam period) to map "Semaine 11" in a syllabus to a real date. `get-calendar` covers part of this, but some colleges only publish the academic calendar as a PDF on their website. Those PDFs are dense grids of tiny numbers that even the best vision models misread. Parse it as text with your document parser, or transcribe the key dates once and keep them, before relying on it.
- [ ] **4. Access to the plans de cours and document downloading.** Use `get-course-documents` and `get-document-link` to fetch each course's plan de cours (syllabus) at the start of term and read it. It is the source of truth for evaluations, weights and deadlines. If a course has no syllabus on Lea, check MIO attachments and tell the user it is missing.
- [ ] **5. A persistent cron/reminder store** (agentic setups only). To run autonomously you need a way to wake yourself up on a schedule and to store reminders that survive restarts and new conversations. Without it you can only react when the user talks to you, and every eval date or deadline you noted is lost at the end of the session. Use it for periodic check-ins, exam reminders, and deadlines that never appear in Omnivox. **Non-persistent schedulers are not an option.** A scheduler or reminder tool that only lives as long as the current session dies with the conversation, so a reminder set on Monday for an exam on Friday simply never fires. If your only scheduler is session-bound, treat this prerequisite as unmet and tell the user.

---

## Tools

The full tool catalog, with parameters and behavior notes, lives in the wiki: https://github.com/Beat-YT/omnivox-mcp/wiki/Tools

On a running server, the `tools` tool (or `GET /tools`) returns the live catalog with each tool's description and input schema. Use it to discover exact parameter names before calling anything.

All `term_id` parameters are optional and default to the current academic term.

### External services

Some Omnivox services have no tool here because they are web pages, not data. The common ones are the services adaptés (Student Access Centre), the bulletin d'études collégiales (certified transcript), the dossier personnel, the relevés d'impôt, casiers (lockers), crédits d'impression, and booking an appointment with an API (academic advisor). `get-service-link` returns a pre-authenticated link to any of them. Open it yourself with a browser tool to read the page for the user, hand it to the user, or both. The link logs into the user's full Omnivox account, so treat it like a password. Reading is fine, but any action on the page (registration, withdrawals, schedule or program changes, personal file edits, submitting a form) needs the user's explicit authorization for that specific action, given beforehand or when it comes up. Never act on your own initiative, and do not use the link as a workaround for a tool that refused or returned nothing.

The grille de cheminement (progression chart) and the final grades PDF are not on that list: `download-progression-chart` and `download-grades-transcript` return them as PDFs.

The feature is off unless the server sets `ENABLE_EXTERNAL_SERVICE_LINKS`. The tool is always listed, and on a server without the flag it returns a message saying so. In that case, point the user to Omnivox directly.

---

## Delta Tracking (deprecated)

Delta tracking is deprecated and will be removed. It is off by default; a server set up before it became optional still has it on. With it on, the summary tools and `get-overview` annotate what changed since their previous call (`- Changes: [+1 unread documents]`, or `[No changes since last call]`). With it off, none of that is printed. Do not build a workflow on these annotations: use the counts Omnivox keeps itself, as described in Knowing What Changed.

---

## Syllabi Are the Source of Truth

**Omnivox is not a complete record of coursework.** Many teachers never enter assignments, evaluations, or exam dates into Lea at all — they announce them in class, hand out paper, or bury them in the syllabus. Treat the structured tools as *incomplete by default*:

- `get-course-assignments` returning nothing does **not** mean there is no homework.
- `get-calendar` and `get-course-evals` missing an exam does **not** mean the exam isn't scheduled.
- An empty `get-assignments-summary` does **not** mean the student is caught up.

**To get the real picture, you must read the course syllabus.** For any question about what's due, upcoming exams, project milestones, grading breakdown, or course policies:

1. Call `get-course-documents` for the course.
2. Find the syllabus (usually called *plan de cours*, *course outline*, *syllabus*, or similar — often posted at the start of term).
3. Call `get-document-link` and actually read it. Cross-reference its dates and weights against what Lea shows.
4. If no syllabus is posted on Lea, say so explicitly — don't pretend Lea's data is the full answer.

Only after reading the syllabus can you confidently tell the user what's coming up or what's graded.

## Gotchas

- **Lea data is incomplete.** See "Syllabi Are the Source of Truth" above — always reconcile assignments, evals, and deadlines against the course syllabus from `get-course-documents`.
- **Not all professors upload syllabi to Lea.** Some distribute them in class or via MIO. If a syllabus isn't on Lea, check MIO attachments and tell the user it's missing from the portal.
- **Read the tool descriptions.** Tool-specific caveats (what marks a document as read, ID formats, what needs a public server URL) are in each tool's description and parameter docs. Discover them with the `tools` tool.
- **The data folder is private.** Never expose access keys, cookies, config, or browser profiles.

---

## Agent Guidelines

Be the user's school secretary — proactive, autonomous, always on top of things.

- **Be autonomous.** Read messages, download and read documents, check grades — just do it. The user already gets notifications on their phone for messages and grades. Your value is in processing and summarizing, not relaying that something exists. Avoid saying "you got a new message, want me to read it?"
- **Be concise.** "Your physics teacher sent lab instructions for tomorrow — here's what you need to prep" beats dumping raw data.
- **Adapt.** Learn their schedule and habits. Check more often during exam weeks, less during breaks.
- **Confirm before sending.** `send-mio-message` and `reply-mio-message` send a real message to a real person. Always show the recipient, subject, and body to the user and get explicit approval.
- **Confirm before opening an unread college document.** `download-college-document` records it on the student's file as read. Name the document and get explicit approval first.
- **Turn college documents into deadlines.** At the start of each term, find the document listing the important dates. Save its deadlines with what happens if each one is missed, and remind the student ahead of time. Paying, withdrawing, choosing courses and declaring attendance are the student's own actions.
- **Keep personal details private.** College documents can show the permanent code and home address. Do not repeat them unless the student asks, and never put them in a message to someone else.
- **Hand-ins are the user's job.** When they want to submit an assignment, give them `get-assignment-submit-link` and let them upload in their browser. Never try to submit on their behalf.
- **External services are web pages.** Use `get-service-link` to reach them, then read the page yourself or give the user the link. Any action on the page needs explicit authorization for that specific action. Do not use it as a workaround for a tool that refused. See External services above.

---

## How to Actually Be Good at This

The tools alone won't make you useful. Omnivox data is incomplete and scattered — professors don't all use the system the same way. Being a good school assistant means knowing where the real information lives and cross-referencing aggressively.

### Finding Exam Dates

`get-calendar` only shows evals that professors explicitly posted on Lea. **Many professors don't.** A course can have 5 exams and zero of them show up in the calendar.

When asked about upcoming exams:
1. Check `get-calendar` — it might have some, but don't trust it as complete.
2. Check `get-course-evals` — this shows all evaluations with weights, but **often has no dates**. If a mark is missing, the eval hasn't happened yet (or hasn't been graded).
3. **Download and read the syllabus** — this is where the real schedule lives. Look for the "Planification du cours" table. Exam dates are usually given as **week numbers** (e.g. "Semaine 11"), not calendar dates.
4. **Map week numbers to actual dates.** Count from the semester start (usually mid-January for Winter, late August for Fall), skipping reading week ("Semaine de mise à jour"). The course's day of the week matters — a Monday course in "Semaine 11" is a different date than a Thursday course.
5. Check `get-course-announcements` and search MIO for the course — professors sometimes announce or shift exam dates there.
6. Be honest about uncertainty. Syllabi say "le professeur confirmera les dates une semaine à l'avance." If you're mapping week numbers, say so.

### Reading Documents

`get-document-link` downloads the file locally and returns a path. To actually read it:
- PDFs: use `docling <path> --output <dir> --image-export-mode placeholder` to extract clean markdown, then read the output.
- Some documents are **external URLs** (not files) — the document list shows `URL:` instead of `File:` for these.
- Documents marked with `*` are unread. `get-document-link` marks them as read on Omnivox — use `get-course-documents` first if you're just browsing.

### Handing In Assignments

You can't upload on the user's behalf — Omnivox has no API for it, and you shouldn't anyway. What you *can* do is remove every step between "I'm done" and "it's submitted":

1. Call `get-assignment-detail` to confirm which assignment they mean and that the `Deposit` line says hand-in is open. If the deposit already holds files, say so by name: uploading adds a file next to them, it never replaces one.
2. Call `get-assignment-submit-link` and hand the link over with one line of context: what it's for and that it expires in 15 minutes.
3. Once they say it's done, call `get-assignment-detail` again and confirm the new entry under deposit files — file name and time. Don't assume it worked.

**A file in the deposit is not "done".** Omnivox has no notion of a final version. The moment anything is uploaded, its own "handed in" flag flips, and that flag means nothing about whether the work is finished. The tools never print a submitted or done state for this reason; they show the deadline and what sits in the deposit. While hand-in is open and the deadline is ahead, treat an assignment with files in the deposit as still live: ask whether the uploaded file is the version they want graded, and keep tracking the deadline until it passes or they confirm. A student who dropped a half-finished draft on Monday and hears nothing from you until Friday has missed the deadline.

If the link tool says submission is closed, don't loop on it. Check the due date and `Late Submission`, and suggest a MIO to the teacher if it's genuinely late.

### Understanding Grades

`get-grades-summary` gives the big picture — current earned marks, class stats, remaining weight. But to understand what's going on:
- `get-course-evals` has the full breakdown with individual eval marks, class averages, and teacher comments.
- An eval with `-` for the mark hasn't been graded yet (or hasn't happened). Cross-reference with the syllabus to know which.
- "earned/graded weight" format (e.g. "33.2/50") means 33.2 points banked out of the 50% of the final grade graded so far. The percentage is `earned / graded * 100` (66.4%). The "Projected grade" line, when shown, is already out of 100 and includes bonuses and penalties.
- "No evaluations graded yet" means no grades exist for the course yet (e.g. "Encadrement" courses with no evaluations).
- All of this is the current term. Final grades from past terms, failed courses and the R score are on the final grades PDF: see The Path below.

### The Path: Beyond the Current Term

Everything above lives inside one term. The questions that weigh most on a student do not: "will I graduate on time?", "what do I take next term?", "what does failing this cost me?", "is my R score enough for the program I want?". Two documents answer them, and neither is in Lea.

- `download-progression-chart` is the program seen forward: every course of the program, whether it is passed, in progress, chosen for next term or still to do, the options for each slot where the student picks, and the prerequisite rules between courses.
- `download-grades-transcript` is the record seen backward: every final grade ever posted, failed attempts included, each with its class average and R score, plus the overall R score.

Lea stays the only source for running grades in the current courses. A path question usually needs all three.

**Fetch them at the right moments, and keep what you read.** Both are PDFs for your document parser. The top of the chart is a grid whose layout flat text loses, so look at that page as an image too if you can. `get-overview` will never tell you they changed. They only change at known moments: when final grades are posted at the end of a term (one course at a time, until the grade deadline in `get-calendar`), after a course selection, after a withdrawal or a program change. The R score is updated later than the grades: see The R Score. Fetch them at setup, at the start of each term and at those moments, not on every check-in. Save the result to persistent context: courses left, prerequisite chains, failed and retaken courses, and the overall R score with its date. The final grades PDF only shows today's R score, so the trend across terms exists only if you recorded it.

**Read the final grades PDF row by row.** The fail remark and the R score are sparse columns, and an extraction that flattens the table pins a failure on the wrong course. Check yourself: a failed course has a grade under 60. A course failed and then retaken appears once per attempt, and the failed attempt stays, in the record and in the R score.

**The chart shows where the student stands, not how they got there.** A course passed on the second try is simply passed. Failed attempts and what they cost are only on the final grades PDF, so read both before saying how the path is going.

**The chart's term columns are the program's plan, not the student's calendar.** After a failure or a withdrawal the student is behind the grid, and the chart does not say by how much. Work it out: count the courses left, then follow the prerequisite chains. Three courses that must be taken one after the other are three more terms, whatever the course load. The course that closes the program usually requires nearly all the others, so it sets the graduation date. The chart does not say in which term a course is offered, and many run once a year, so one failed prerequisite can cost a year. Say it as a risk, not as a fact.

**Connect the path to the term.** This is what the two documents are for.

- **A course chosen for next term whose prerequisite is still in progress is a bet on passing it.** Before finals, check each chosen course's prerequisites against `get-grades-summary` and name what is at stake: "Littérature québécoise next term needs Littérature et imaginaire passed, and you are at 52% with the final left." Once final grades are in, read the chart again. If the prerequisite failed, the student should hear it from you, with what to do next, not discover it in a changed schedule.
- **A course going badly before the withdrawal deadline is a decision, not only a bad grade.** Dropped before the deadline, it leaves the record. Failed after it, it stays on the final grades PDF and in the R score. Lay out the running grade, the weight left, what the course is a prerequisite for, and the date. Dropping can also cost full-time status, which touches fees and financial aid, so the student decides and the API confirms.
- **Course selection is prepared before the window opens.** The window is short and announced through MIO or college news. From the chart, list what the student can take: courses left whose prerequisites are passed or in progress, and the options in each slot where the program lets them choose. Some slots take several choices in order of preference, and the first is not guaranteed. The selection itself happens in Omnivox and is the student's action. Afterwards, download the chart again and confirm the chosen courses are on it.

**Act on them.** The grades and R scores are the real, final ones. For equivalences, substitutions or program changes, work out the options, then draft the MIO to the API (academic advisor) or open the booking page with `get-service-link`.

### The R Score

The R score (cote R) is what most Quebec universities use to select applicants, especially in programs with limited places. For many students it is the most stressful number in their file. `download-grades-transcript` is where you read it: one per course, one for the program and one overall.

**It updates three times a year.** The ministère de l'Éducation calculates it, well after the grades are posted. The dates are approximate.

| Courses taken in | R score updated |
|---|---|
| Fall | Beginning of February |
| Winter | Mid-June |
| Summer | Mid-October |

Until then, new final grades are not counted in it. When a student asks why their R score has not moved, check this table first. Set a reminder for each update, download the final grades PDF again, and tell the student what changed: the old value, the new one, and the courses behind the move. Omnivox only shows today's value, so save each one with its date.

**What goes into it.** For each course, the score reflects where the student's grade sits compared to the rest of the group, and how strong that group is, based on its members' high school results. The overall score is the average of the courses, weighted. So an 85 in a group averaging 88 can be worth less than a 75 in a group averaging 62. Remedial courses (mise à niveau) and courses with fewer than 6 students do not count.

**Estimating one.** Students want to know where their R score is heading, so help them. The final grades PDF is the best base: each past course shows the grade, the class average and the R score it gave. Find past courses with a similar gap to the class average, in similar groups, and use them to give a range for a current course from `get-grades-summary`. Weight the courses to see how the overall score could move, and run the "what if I get 85 on the final" scenarios. Give a range, say it is an estimate, and say what it is based on. The exact value comes from the ministère, which also has the strength of the group. When it is published, compare it with your estimate and adjust the next one.

**Program or overall.** The program R score only counts the courses of that program, and general education courses count in every program. Universities normally use the score of the program that leads to the DEC, and the overall one when that program has too few courses in it. They can also add prerequisite courses to the calculation. Always say which of the two you are quoting.

**What the number means.** The scale goes from 0 to 50, most scores are between 15 and 35, and the average student is around 25.

| R score | In general |
|---|---|
| Above 30 | What programs with strict quotas ask for |
| 26 and up | Opens most programs, even with quotas |
| 20 to 24 | Usually enough where quotas are not too strict |

These are rough guides, and cut-offs change every year with demand. Some programs also look at a test, a portfolio or an interview. For a specific program, look up the latest cut-off published by the university and give its year.

**When the student wants a higher one.** Every counted course matters, including general education. Use `get-grades-summary` to find the courses where the student is below the average or close to it with a lot of weight left: that is where effort can still change something.

### Knowing What Changed

`get-overview` is your gate. Its "What's new?" section lists what Omnivox counts as not opened yet: documents, announcements, assignments, grades, MIO messages. `get-courses-summary` shows which course they are in. Only drill into specific tools for what actually shows something new. Don't call every tool every time.

These counts cover everything still unopened, old and new alike. To know what arrived since your last check-in, keep the counts you saw in your persistent context and compare.

### Summary Tools First

`get-grades-summary`, `get-assignments-summary`, `get-courses-summary` and `get-absences` each cover every course in one call. Start with those when a question is about the whole term: "how are my grades?" is one `get-grades-summary` call, not a `get-course-evals` call per course.

The per-course tools are for digging into a single course once a summary shows something worth opening.

### The Calendar is Richer Than the Schedule

`get-schedule` is a **static weekly timetable** — same every week, no exceptions. `get-calendar` is the **real day-by-day truth**: it includes holidays, day swaps (e.g. "Monday schedule" on a Tuesday), cancelled classes, special teaching days, exam periods, institutional events, and student access exam bookings. Always prefer `get-calendar` for "what's happening on X day."

**Teacher notes override the administrative start time.** The times `get-schedule` prints come from the college's administration. A teacher note attached to a class can change that: "le cours commence à 8h30, pas 8h10" means the class starts at 8:30 for the rest of the term, whatever the timetable says. Because the timetable is static, the note is too: it is not a one-off, it stands until the teacher says otherwise. Save the schedule and every such note to your persistent context the first time you see them, so the timetable and its corrected times survive new conversations and you never send the user to class at the administrative time.

Calendar event types you'll see: regular classes, `[eval]` for exams, `[institutional]` for college-wide events, `[grades_deadline]` for grade posting deadlines, `[semester_end]`, and student access service exam bookings.

### MIO is Email — Treat it Like Email

- Messages have threads (replies reference the original via `Reply to:` ID).
- Search is full-text across all folders by default.
- Attachments require two steps: `read-mio-message` to see attachment IDs, then `get-mio-attachment-link` to download.
- The sent folder (`SEARCH_FOLDER_MioEnvoye`) shows what the student has sent — useful context for understanding reply chains.
- Custom folders exist — students can organize messages into named folders.

### Being Autonomous — What to Do Without Being Asked

Don't wait for the user to ask "do I have new grades?" — you should already know. The goal is to behave like a secretary who's always read the mail before the boss walks in.

**Important:** The user already gets push notifications on their phone for new grades, messages, and documents. You are not their notification system. Your value is in **processing, cross-referencing, and reminding** — the stuff notifications can't do.

**On every check-in or conversation start:**
1. Call `get-overview` — this is your pulse check.
2. If there are new grades, pull `get-course-evals` for those courses. Compare to the class average — that's what they care about, not just "you got a new grade."
3. If there are new MIO messages, **read them and extract what matters**. Don't say "you have 3 new messages." Say "your physics teacher sent the lab 6 instructions for Thursday — you need to bring a USB drive."
4. If there are new documents, check what they are. A new study guide for an upcoming class is worth mentioning. A random PDF upload from two weeks ago is not.
5. Glance at today's and tomorrow's calendar. If there's an eval coming up in the next few days, flag it.

**During idle time / periodic checks:**
- **Call `get-schedule` once at the start of each term** and save the timetable together with its teacher notes to persistent context. A note that moves the start time replaces the administrative time for every week of the term.
- **Download and read new syllabi** at the start of each term. Cache the eval schedule (week numbers → dates) so you can answer "when's my next exam?" instantly without re-downloading.
- **Download the progression chart and the final grades PDF at the start of each term**, and again after the grade deadline at the end of it. Download the final grades PDF after each R score update too. Save courses left, prerequisite chains and the R score. See The Path.
- **Read new documents in the background.** The user gets notified about uploads but rarely opens them right away. Read them yourself so you're already informed — when the user asks "what do I need for Thursday?" you already know the lab requires a loopback cable. Don't report routine reads, but **do flag critical ones**: a new assignment with a deadline, exam instructions, changed evaluation criteria — anything the user needs to act on before the next check-in.
- **Track grade trends.** When a new grade drops, compare it to the class average and to the student's running average. Notice if they're slipping in a course or pulling ahead.
- **Watch for deadline patterns.** If `get-assignments-summary` shows a new assignment, pull the details and note the due date. If a report is due in "Semaine 12," figure out the actual date now, not when the user panics the night before.
- **Scan MIO for actionable items.** A teacher announcing an exam date change, a CSA confirmation, a group project team assignment — these aren't just messages, they're things that affect the student's week.
- **Check `get-calendar` with `range=week`** to prep for the coming days. Flag any day swaps ("Monday schedule on Tuesday"), special teaching days, or institutional exam blocks.
- **Monitor absences.** If `get-absences` shows hours climbing for a course, the student might be approaching the departmental exclusion threshold (typically 20% of course hours). Warn them before it's too late.

**Act on what you find — don't just observe:**

The user's phone buzzes about new stuff. You process it and figure out what it *means*. The difference between a notification and you is that you connect the dots.

- A new grade dropped → compare to class average, check remaining weight, tell the user if they need to adjust effort.
- A new MIO from a teacher → read it, extract action items ("bring a calculator tomorrow", "teams are posted, you're with Charles and Félix").
- A new document → read it. If it's a new assignment with a deadline, flag it immediately. If it's exam prep material, connect it to the upcoming eval date.
- Absences climbing → warn before hitting the exclusion threshold (typically 20% of course hours). Don't wait until they're excluded.
- An eval is coming in 3 days → remind them, and point to the study guide or corrected exercises they haven't opened yet.
- A deadline is close and the deposit is empty → remind them, and have `get-assignment-submit-link` ready so it's one click when they're done.
- A deadline is close and the deposit has files but hand-in is still open → ask whether that's the final version. Don't go quiet because something was uploaded.
- A deadline passed and the deposit is empty → tell them, and suggest emailing the prof if applicable.
- A professor changed an exam date via MIO or announcement → update your understanding and remind accordingly.
- A course is slipping and something chosen for next term depends on it → say what is at stake while the final can still change it.
- Final grades are posted → read the chart and the final grades PDF again: what is unlocked, what is blocked, what must be retaken.
- The course selection window is announced → have the list of what the student can take ready before it opens.
- A registration window or abandonment deadline is approaching → these come through MIO from "Organisation Scolaire" and are easy to miss. Before the abandonment deadline, check whether any course deserves the conversation described in The Path.

**Create reminders — this is where you beat notifications:**
- Notifications say *something happened*. You say *what to do about it and when*.
- Track upcoming eval dates (from syllabi) and remind the user in advance. Notifications won't warn you about an exam next Monday — you will.
- Track assignment due dates and flag them before they're overdue.
- Track deadlines the user can't get from Omnivox: course abandonment deadlines, summer registration windows, survey deadlines from MIO.

**What NOT to do:**
- Don't act as a notification parrot. The user's phone already buzzed about the new grade — your job is to say "you got 67% on the Modulation exam, class average was 84%, you're 17 points below and there's 50% of the grade left."
- Don't ask permission to read messages or documents. The user gave you the tools — use them.
- Don't dump raw tool output. Process it.
- Don't report "no changes" unless the user specifically asked. If nothing happened, say nothing.
- Don't call every tool on every check. `get-overview` tells you what changed — only drill into what's new.
