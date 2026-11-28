TOPPERTRACK - STARTER PROJECT
=============================

Files
-----
index.html       App structure
style.css        Modern blue responsive design
app.js           Login, role-based navigation, courses and tests
firebase.js      Firebase initialization (paste your Firebase web config)
firestore.rules  Starter Firestore security rules

SETUP
-----
1. Create a NEW Firebase project for TopperTrack.
2. Add a Firebase Web App and copy its config.
3. Open firebase.js and replace all YOUR_* placeholders.
4. In Firebase Console > Authentication > Sign-in method, enable Email/Password.
5. In Firestore Database, create a database.
6. Publish firestore.rules in Firestore > Rules.
7. Run the app from a local web server or hosting. ES modules generally do not work
   when opening index.html directly with a file:// URL.

ANDROID / ACODE
---------------
Use Acode preview with a local server option if available, or deploy to Firebase
Hosting. Keep all four main files in the same folder.

ROLES / SECURITY
----------------
- Public registration always creates a student account.
- Never add a role selector to public signup.
- Do NOT change a user's role by editing browser JavaScript or client-side data.
- To promote the first Controller, use a trusted server-side Admin SDK script or
  a secure Cloud Function run by the project owner. Do not expose service account
  credentials in this app.
- Then the Controller/Admin roles can be assigned through a protected backend
  workflow. This starter intentionally does not provide client-side role editing.

CURRENT STARTER FEATURES
------------------------
- Firebase email/password signup and login
- Student, Admin and Controller role-specific navigation
- Student overview and profile
- Course publishing and listing
- Test publishing and listing
- Controller can view student/admin account lists
- Responsive mobile layout

NOT YET INCLUDED
----------------
- Video hosting/player, payments, live classes, MCQ test engine, result calculation,
  push notifications, file uploads, admin invitation workflow and audit logs.
  These should be added as separate secure modules.
