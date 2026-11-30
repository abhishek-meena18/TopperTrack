import { auth, db } from "./firebase.js";
import {
  createUserWithEmailAndPassword, signInWithEmailAndPassword,
  onAuthStateChanged, signOut, updateProfile
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import {
  doc, getDoc, setDoc, collection, addDoc, getDocs,
  query, orderBy, serverTimestamp, deleteDoc, where
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

const $ = id => document.getElementById(id);
let signupMode = false;
let currentUser = null;
let currentRole = "student";
let isRegistering = false;
let currentPage = "overview";

$("login-tab").onclick = () => setAuthMode(false);
$("signup-tab").onclick = () => setAuthMode(true);
function setAuthMode(value){
  signupMode=value;
  $("login-tab").classList.toggle("active",!value);
  $("signup-tab").classList.toggle("active",value);
  $("name-label").classList.toggle("hidden",!value);
  $("full-name").classList.toggle("hidden",!value);
  $("full-name").required=value;
  $("auth-submit").textContent=value?"Create account":"Login";
  $("auth-message").textContent="";
}

$("auth-form").addEventListener("submit", async e => {
  e.preventDefault();

  $("auth-submit").disabled = true;
  $("auth-message").textContent = "";

  try {
    const email = $("email").value.trim();
    const password = $("password").value;

    if (signupMode) {
      isRegistering = true;

      const name = $("full-name").value.trim();

      const cred = await createUserWithEmailAndPassword(
        auth, email, password
      );

      await updateProfile(cred.user, {
        displayName: name
      });

      await setDoc(doc(db, "users", cred.user.uid), {
        name: name,
        email: email,
        role: "student",
        createdAt: serverTimestamp()
      });

      isRegistering = false;

      await loadUserDashboard(cred.user);

    } else {
      await signInWithEmailAndPassword(auth, email, password);
    }

  } catch (err) {
    isRegistering = false;
    console.error("Auth error:", err.code, err.message);

    $("auth-message").textContent =
      (err.code || "Error") + ": " + err.message;

  } finally {
    $("auth-submit").disabled = false;
  }
});

function readableError(code){
  const errors={
    "auth/invalid-credential":"Email or password is incorrect.",
    "auth/email-already-in-use":"This email is already registered.",
    "auth/weak-password":"Please use a stronger password (6+ characters).",
    "auth/invalid-email":"Please enter a valid email address.",
    "auth/network-request-failed":"Network error. Check your connection."
  };
  return errors[code]||"Something went wrong: "+code;
}
function toast(message){$("toast").textContent=message;$("toast").classList.add("show");setTimeout(()=>$("toast").classList.remove("show"),2600);}
async function loadUserDashboard(user) {
  const snap = await getDoc(doc(db, "users", user.uid));

  if (!snap.exists()) {
    throw new Error("User profile not found.");
  }

  const data = snap.data();

  currentUser = user;
  currentRole = data.role || "student";

  if (!["student", "admin", "controller"].includes(currentRole)) {
    currentRole = "student";
  }

  $("auth-screen").classList.add("hidden");
  $("dashboard").classList.remove("hidden");

  $("side-name").textContent =
    data.name || user.displayName || "User";

  $("side-role").textContent =
    currentRole.charAt(0).toUpperCase() + currentRole.slice(1);

  $("avatar").textContent =
    ($("side-name").textContent[0] || "U").toUpperCase();

  $("top-user").textContent = $("avatar").textContent;

  buildNav();
  await renderPage("overview");
}
onAuthStateChanged(auth, async user => {
  if (isRegistering) return;

  currentUser = user;

  if (!user) {
    $("auth-screen").classList.remove("hidden");
    $("dashboard").classList.add("hidden");
    return;
  }

  try {
    await loadUserDashboard(user);
  } catch (err) {
    console.error("Dashboard error:", err);
    toast(err.message);
    await signOut(auth);
  }
});


const navs={
 student:[
  ["overview","▦","Overview"],
  ["courses","▣","My Courses"],
  ["tests","✎","Online Tests"],
  ["results","♜","Results"],
   ["leaderboard","🏆","Leaderboard"],
   ["pdf-library", "📚", "PDF Library"],
  ["profile","◉","My Profile"]
 ],
 admin:[
  ["overview","▦","Overview"],
  ["courses","▣","Manage Courses"],
  ["tests","✎","Manage Tests"],
  ["results","♜","Results"],
   ["leaderboard","🏆","Leaderboard"],
   ["pdf-library", "📚", "PDF Library"],
  ["students","♙","Students"],
  ["profile","◉","My Profile"]
 ],
 controller:[
  ["overview","▦","Overview"],
  ["admins","♙","Manage Admins"],
  ["courses","▣","All Courses"],
  ["students","♟","All Users"],
  ["results","♜","Results"],
   ["leaderboard","🏆","Leaderboard"],
   ["pdf-library", "📚", "PDF Library"],
  ["profile","◉","My Profile"]
 ]
};

function buildNav(){
  $("side-nav").innerHTML=(navs[currentRole]||navs.student).map(([id,ico,label])=>
    `<button class="nav-btn ${currentPage===id?"active":""}" data-page="${id}">${ico} &nbsp; ${label}</button>`).join("");
  $("side-nav").querySelectorAll("button").forEach(b=>b.onclick=()=>renderPage(b.dataset.page));
}
$("logout-btn").onclick=()=>signOut(auth);
$("menu-btn").onclick=()=>$("sidebar").classList.toggle("open");

async function renderPage(page){
  currentPage=page;buildNav();$("sidebar").classList.remove("open");
  const titles={
  overview:"Overview",
  courses:"Courses",
  tests:"Online Tests",
  results:"Results",
  leaderboard:"Student Leaderboard",
    "pdf-library":"PDF Library",
  profile:"My Profile",
  students:"Students",
  admins:"Manage Admins"
};
  $("page-title").textContent=titles[page]||"Dashboard";
  const root=$("page-content");
  if(page==="overview"){root.innerHTML=overviewHTML();return;}
  if(page==="profile"){root.innerHTML=`<div class="panel"><h3>Account details</h3><p>Name: ${safe(currentUser.displayName||"Student")}</p><p>Email: ${safe(currentUser.email)}</p><p>Role: ${safe(currentRole)}</p></div>`;return;}
  if(page==="courses"){await renderCourses(root);return;}
  if(page==="tests"){await renderTests(root);return;}
  if(page==="results"){   await renderResults(root);   return; }
  if(page==="leaderboard"){ await renderLeaderboard(root); return; }
  if(page==="pdf-library"){ await renderPdfLibrary(root); return; }
  if(page==="students"){await renderUsers(root,"student");return;}
  if(page==="admins"){await renderUsers(root,"admin");return;}
}
function overviewHTML(){
  const roleName=currentRole[0].toUpperCase()+currentRole.slice(1);
  let actions=currentRole==="student"?"Explore your courses, prepare for tests and track your progress.":currentRole==="admin"?"Publish learning content and manage your student community.":"Manage platform access and oversee the coaching system.";
  return `<div class="welcome"><div><h1>Welcome to TopperTrack, ${safe(currentUser.displayName||"Learner")}!</h1><p>${actions}</p></div><div class="welcome-icon">🎓</div></div>
  <div class="stats">
    <div class="stat-card"><span class="stat-icon">📚</span><small>Learning role</small><strong>${roleName}</strong></div>
    <div class="stat-card"><span class="stat-icon">📝</span><small>Practice</small><strong>Ready</strong></div>
    <div class="stat-card"><span class="stat-icon">🎯</span><small>Goal</small><strong>100%</strong></div>
    <div class="stat-card"><span class="stat-icon">🚀</span><small>Status</small><strong>Active</strong></div>
  </div>
  <div class="section-head"><h3>Quick start</h3></div>
  <div class="grid-2"><div class="panel"><h3>📘 Learning hub</h3><p>Browse courses and keep your study material organised in one place.</p><button class="action-btn" onclick="document.querySelector('[data-page=courses]').click()">Open courses</button></div><div class="panel"><h3>💡 Stay consistent</h3><p>Set a daily study goal, practise regularly and review your progress.</p></div></div>`;
}
function safe(v){return String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}

async function renderCourses(root){
  root.innerHTML=`<div class="section-head"><h3>${currentRole==="student"?"Available courses":"Course library"}</h3>${currentRole==="admin"?'<button class="primary-btn" id="add-course-btn" style="margin:0">+ Add course</button>':""}</div>
  ${currentRole==="admin"?'<div id="course-form-wrap" class="panel hidden"><form id="course-form" class="data-form"><div class="form-row"><div><label>Course title</label><input id="course-title" required placeholder="e.g. Mathematics"></div><div><label>Category</label><input id="course-category" placeholder="e.g. Foundation"></div></div><label>Description</label><textarea id="course-description" rows="2" placeholder="What will students learn?"></textarea><button class="primary-btn" type="submit">Publish course</button></form></div>':""}
  <div id="course-list" class="course-list"><div class="empty-state">Loading courses...</div></div>`;
  if(currentRole!=="student"){
    $("add-course-btn").onclick=()=>$("course-form-wrap").classList.toggle("hidden");
    $("course-form").onsubmit=async e=>{e.preventDefault();try{
      await addDoc(collection(db,"courses"),{title:$("course-title").value.trim(),category:$("course-category").value.trim(),description:$("course-description").value.trim(),createdBy:currentUser.uid,createdAt:serverTimestamp()});
      toast("Course published");await renderCourses(root);
    }catch(err){toast("Could not publish: "+err.message);}};
  }
  try{
    const snap=await getDocs(query(collection(db,"courses"),orderBy("createdAt","desc")));
    const items=snap.docs.map(d=>({id:d.id,...d.data()}));
    $("course-list").innerHTML=items.length?items.map(c=>`<article class="course-card"><div class="course-icon">📘</div><span class="pill">${safe(c.category||"Course")}</span><h3>${safe(c.title)}</h3><p>${safe(c.description||"Course details will be added soon.")}</p>${currentRole==="admin"?`<button class="danger-btn" data-delete="${c.id}">Delete</button>`:"<span class='pill'>Available</span>"}</article>`).join(""):'<div class="empty-state">No courses have been published yet.</div>';
    $("course-list").querySelectorAll("[data-delete]").forEach(b=>b.onclick=async()=>{if(confirm("Delete this course?")){await deleteDoc(doc(db,"courses",b.dataset.delete));await renderCourses(root);}});
  }catch(err){$("course-list").innerHTML=`<div class="empty-state">Unable to load courses. Check Firestore setup and rules.<br>${safe(err.message)}</div>`;}
}


async function renderTests(root) {
  const isAdmin = currentRole === "admin";

  root.innerHTML = `
    <div class="section-head">
      <h3>Online Tests</h3>
      ${isAdmin ? '<button class="primary-btn" id="add-test-btn">+ Create Test</button>' : ""}
    </div>

    ${isAdmin ? `
      <div id="test-form-wrap" class="panel hidden">
        <form id="test-form" class="data-form">
          <label>Test Title</label>
          <input id="test-title" required placeholder="Rajasthan GK Test">
          <label>Test Type</label>
          <select id="test-type">
            <option value="mcq">In-App MCQ Test</option>
            <option value="external">External Test Link</option>
          </select>
          <div id="external-fields" class="hidden">
            <label>Test Link</label>
            <input id="test-link" type="url" placeholder="https://...">
          </div>
          <button class="primary-btn" type="submit">Publish Test</button>
        </form>
      </div>
    ` : ""}

    <div id="test-list">
      <div class="empty-state">Loading tests...</div>
    </div>
  `;

  if (isAdmin) {
    $("add-test-btn").onclick = () =>
      $("test-form-wrap").classList.toggle("hidden");

    $("test-type").onchange = () => {
      $("external-fields").classList.toggle(
        "hidden", $("test-type").value !== "external"
      );
    };

    $("test-form").onsubmit = async e => {
      e.preventDefault();
      try {
        const title = $("test-title").value.trim();
        const type = $("test-type").value;
        const link = $("test-link").value.trim();

        if (type === "external") {
          const url = new URL(link);
          if (!["https:", "http:"].includes(url.protocol)) {
            throw new Error("Enter a valid HTTP or HTTPS link.");
          }
        }

        await addDoc(collection(db, "tests"), {
          title, type,
          link: type === "external" ? link : "",
          createdBy: currentUser.uid,
          createdAt: serverTimestamp()
        });

        toast("Test published successfully");
        await renderTests(root);
      } catch (err) {
        toast("Error: " + err.message);
      }
    };
  }

  try {
    const snap = await getDocs(
      query(collection(db, "tests"), orderBy("createdAt", "desc"))
    );

    if (snap.empty) {
      $("test-list").innerHTML =
        '<div class="empty-state">No tests available yet.</div>';
      return;
    }

    $("test-list").innerHTML = snap.docs.map(d => {
      const t = d.data();
      const testId = d.id;

      return `
        <div class="panel" style="margin-bottom:12px">
          <h3>📝 ${safe(t.title)}</h3>
          ${t.type === "mcq" ? `
            <p>In-App MCQ Test</p>
            ${isAdmin ? `
              <button class="primary-btn" data-add-question="${safe(testId)}">
                + Add Question
              </button>
              <form class="data-form hidden" data-question-form="${safe(testId)}">
                <label>Question</label>
                <textarea name="question" required></textarea>
                <label>Option A</label><input name="a" required>
                <label>Option B</label><input name="b" required>
                <label>Option C</label><input name="c" required>
                <label>Option D</label><input name="d" required>
                <label>Correct Answer</label>
                <select name="correct">
                  <option value="0">A</option>
                  <option value="1">B</option>
                  <option value="2">C</option>
                  <option value="3">D</option>
                </select>
                <button class="primary-btn" type="submit">Save Question</button>
              </form>
            ` : `
              <button class="primary-btn" data-start-test="${safe(testId)}">
                Start Test
              </button>
            `}
          ` : `
            <p>External Test</p>
            ${t.link ? `<a class="action-btn" href="${safe(t.link)}" target="_blank" rel="noopener">Open Test ↗</a>` : "<p>Test link not available.</p>"}
          `}
          <div id="test-area-${safe(testId)}"></div>
        </div>
      `;
    }).join("");

    if (isAdmin) {
      root.querySelectorAll("[data-add-question]").forEach(btn => {
        btn.onclick = () => {
          const form = root.querySelector(
            `[data-question-form="${btn.dataset.addQuestion}"]`
          );
          form.classList.toggle("hidden");
        };
      });

      root.querySelectorAll("[data-question-form]").forEach(form => {
        form.onsubmit = async e => {
          e.preventDefault();
          const testId = form.dataset.questionForm;

          try {
            const question = form.querySelector('[name="question"]').value.trim();
            const options = ["a", "b", "c", "d"].map(
              key => form.querySelector(`[name="${key}"]`).value.trim()
            );
            const correctIndex = Number(
              form.querySelector('[name="correct"]').value
            );

            const questionRef = doc(collection(db, "testQuestions"));

            await setDoc(questionRef, {
              testId, question, options,
              createdBy: currentUser.uid,
              createdAt: serverTimestamp()
            });

            await setDoc(doc(db, "testKeys", testId), {
              answers: { [questionRef.id]: correctIndex }
            }, { merge: true });

            toast("Question saved successfully");
            form.reset();
            form.classList.add("hidden");
          } catch (err) {
            toast("Could not save question: " + err.message);
          }
        };
      });
    } else {
      root.querySelectorAll("[data-start-test]").forEach(btn => {
        btn.onclick = async () => {
          const testId = btn.dataset.startTest;
          const area = $("test-area-" + testId);
          area.innerHTML = '<p>Loading questions...</p>';

          try {
            const questionSnap = await getDocs(
              query(
                collection(db, "testQuestions"),
                where("testId", "==", testId)
              )
            );

            if (questionSnap.empty) {
              area.innerHTML = '<p>No questions added yet.</p>';
              return;
            }

            const questions = questionSnap.docs.map(d => ({
              id: d.id,
              ...d.data()
            }));

            area.innerHTML = `
              <form class="data-form" id="student-test-${testId}">
                ${questions.map((q, i) => `
                  <div class="panel">
                    <h4>Q${i + 1}. ${safe(q.question)}</h4>
                    ${q.options.map((option, index) => `
                      <label style="display:block;margin:8px 0">
                        <input type="radio" name="answer-${i}" value="${index}" required>
                        ${String.fromCharCode(65 + index)}. ${safe(option)}
                      </label>
                    `).join("")}
                  </div>
                `).join("")}
                <button class="primary-btn" type="submit">Submit Test</button>
              </form>
            `;

            const studentForm = $("student-test-" + testId);
           
studentForm.onsubmit = async e => {
  e.preventDefault();

  const submitButton = studentForm.querySelector(
    'button[type="submit"]'
  );
  submitButton.disabled = true;

  try {
    const answers = questions.map((q, i) => {
      const selected = studentForm.querySelector(
        `input[name="answer-${i}"]:checked`
      );

      return {
        questionId: q.id,
        selectedAnswer: Number(selected.value)
      };
    });

    await addDoc(collection(db, "results"), {
  userId: currentUser.uid,
  studentName: currentUser.displayName || "Student",
  testId: testId,
  answers: answers,
  totalQuestions: questions.length,
  submittedAt: serverTimestamp()
});

    area.innerHTML = `
      <div class="panel">
        <h3>Test submitted successfully!</h3>
        <p>Your answers have been saved.</p>
        <p>Questions answered: ${answers.length}</p>
      </div>
    `;

    toast("Result saved successfully");

  } catch (err) {
    submitButton.disabled = false;
    toast("Could not save result: " + err.message);
  }
};
 
          } catch (err) {
            area.innerHTML =
              `<p>Unable to load questions: ${safe(err.message)}</p>`;
          }
        };
      });
    }
  } catch (err) {
    $("test-list").innerHTML =
      `<div class="empty-state">Unable to load tests: ${safe(err.message)}</div>`;
  }
}


async function renderResults(root) {
  root.innerHTML = `<div class="panel"><h3>Loading Analytics...</h3></div>`;

  try {
    const isStudent = currentRole === "student";

    let resultsQuery;

    if (isStudent) {
      resultsQuery = query(
        collection(db, "results"),
        where("userId", "==", currentUser.uid)
      );
    } else {
      resultsQuery = collection(db, "results");
    }

    const resultsSnap = await getDocs(resultsQuery);
    const results = resultsSnap.docs.map(d => ({
      id: d.id,
      ...d.data()
    }));

    const testsSnap = await getDocs(collection(db, "tests"));
    const testNames = {};

    testsSnap.forEach(d => {
      testNames[d.id] = d.data().title || "Untitled Test";
    });

    results.sort((a, b) => {
      const dateA = a.submittedAt?.toMillis?.() || 0;
      const dateB = b.submittedAt?.toMillis?.() || 0;
      return dateB - dateA;
    });

    const totalAttempts = results.length;

    const totalAnswered = results.reduce(
      (sum, r) => sum + (Array.isArray(r.answers) ? r.answers.length : 0),
      0
    );

    const uniqueTests = new Set(
      results.map(r => r.testId).filter(Boolean)
    ).size;

    const uniqueStudents = new Set(
      results.map(r => r.userId).filter(Boolean)
    ).size;


const testAnalytics = {};

results.forEach(r => {
  const id = r.testId || "unknown";

  if (!testAnalytics[id]) {
    testAnalytics[id] = {
      title: testNames[id] || "Unknown Test",
      attempts: 0,
      students: new Set(),
      questionsAnswered: 0
    };
  }

  testAnalytics[id].attempts++;

  if (r.userId) {
    testAnalytics[id].students.add(r.userId);
  }

  testAnalytics[id].questionsAnswered +=
    Array.isArray(r.answers) ? r.answers.length : 0;
});

const testAnalyticsHTML = !isStudent
  ? `
    <div class="panel">
      <h2>Test-wise Analytics</h2>
      ${
        Object.values(testAnalytics).length
          ? Object.values(testAnalytics).map(t => `
              <div class="panel">
                <h3>${safe(t.title)}</h3>
                <p>Total Attempts: ${t.attempts}</p>
                <p>Students Participated: ${t.students.size}</p>
                <p>Questions Answered: ${t.questionsAnswered}</p>
              </div>
            `).join("")
          : "<p>No test activity found.</p>"
      }
    </div>
  `
  : "";

    const testList = Object.values(testAnalytics);

const maxAttempts = Math.max(
  1,
  ...testList.map(t => t.attempts)
);

const maxStudents = Math.max(
  1,
  ...testList.map(t => t.students.size)
);

const performanceChartHTML = !isStudent
  ? `
    <div class="panel">
      <h2>Test-wise Performance Chart</h2>

      ${
        testList.length
          ? testList.map(t => `
              <div style="margin-bottom:22px;">
                <h3>${safe(t.title)}</h3>

                <p>Total Attempts: ${t.attempts}</p>
                <div style="background:#e5e7eb;border-radius:8px;height:14px;">
                  <div style="
                    width:${(t.attempts / maxAttempts) * 100}%;
                    background:#2563eb;
                    height:14px;
                    border-radius:8px;">
                  </div>
                </div>

                <p>Students Participated: ${t.students.size}</p>
                <div style="background:#e5e7eb;border-radius:8px;height:14px;">
                  <div style="
                    width:${(t.students.size / maxStudents) * 100}%;
                    background:#16a34a;
                    height:14px;
                    border-radius:8px;">
                  </div>
                </div>
              </div>
            `).join("")
          : "<p>No test data available.</p>"
      }
    </div>
  `
  : "";
    
    const stats = isStudent
      ? `
        <div class="stats">
          <div class="stat-card">
            <h3>${totalAttempts}</h3>
            <p>Tests Attempted</p>
          </div>
          <div class="stat-card">
            <h3>${uniqueTests}</h3>
            <p>Different Tests</p>
          </div>
          <div class="stat-card">
            <h3>${totalAnswered}</h3>
            <p>Questions Answered</p>
          </div>
        </div>
      `
      : `
        <div class="stats">
          <div class="stat-card">
            <h3>${totalAttempts}</h3>
            <p>Total Submissions</p>
          </div>
          <div class="stat-card">
            <h3>${uniqueStudents}</h3>
            <p>Students Participated</p>
          </div>
          <div class="stat-card">
            <h3>${totalAnswered}</h3>
            <p>Questions Answered</p>
          </div>
          <div class="stat-card">
            <h3>${uniqueTests}</h3>
            <p>Tests Attempted</p>
          </div>
        </div>
      `;

    const history = results.map(r => {
      const title = safe(testNames[r.testId] || "Test");
      const answered = Array.isArray(r.answers)
        ? r.answers.length
        : 0;

      const date = r.submittedAt?.toDate
        ? r.submittedAt.toDate().toLocaleString()
        : "Date unavailable";

      return `
        <div class="panel">
          <h3>${title}</h3>
          ${
            isStudent
              ? ""
              : `<p>Student ID: ${safe(r.userId || "Unknown")}</p>`
          }
          <p>Questions Answered: ${answered}</p>
          <p>Submitted: ${safe(date)}</p>
        </div>
      `;
    }).join("");

    root.innerHTML = `
      <div class="panel">
        <h2>${isStudent ? "My Analytics" : "Platform Analytics"}</h2>
        <p>
          ${
            isStudent
              ? "Your practice progress and test history"
              : "Overall student participation and test activity"
          }
        </p>
        ${!isStudent ? `
  <button class="primary-btn" id="calculate-scores-btn">
    Calculate Scores
  </button>
` : ""}
      </div>

${testAnalyticsHTML}

${performanceChartHTML}

<div class="panel">
  <h2>${isStudent ? "My Test History" : "All Student Submissions"}</h2>
      
        ${
          history ||
          "<p>No test submissions found yet.</p>"
        }
      </div>
    `;

    const calculateBtn = $("calculate-scores-btn");

if (calculateBtn) {
  calculateBtn.onclick = async () => {
    calculateBtn.disabled = true;

    await calculateAndSaveScores();

    calculateBtn.disabled = false;
  };
}
  } catch (error) {
    root.innerHTML = `
      <div class="panel">
        <h3>Analytics could not load</h3>
        <p>${safe(error.message)}</p>
      </div>
    `;
  }
}

async function calculateAndSaveScores() {
  if (!["admin", "controller"].includes(currentRole)) {
    toast("Only Admin or Controller can calculate scores.");
    return;
  }

  try {
    toast("Calculating scores...");

    const resultsSnap = await getDocs(
      collection(db, "results")
    );

    let savedCount = 0;

    for (const resultDoc of resultsSnap.docs) {
      const result = resultDoc.data();

      if (!result.testId) continue;

      const keySnap = await getDoc(
        doc(db, "testKeys", result.testId)
      );

      if (!keySnap.exists()) continue;

      const correctAnswers = keySnap.data().answers || {};
      const studentAnswers = Array.isArray(result.answers)
        ? result.answers
        : [];

      let score = 0;

      studentAnswers.forEach(answer => {
        if (
          Object.prototype.hasOwnProperty.call(
            correctAnswers,
            answer.questionId
          ) &&
          Number(correctAnswers[answer.questionId]) ===
            Number(answer.selectedAnswer)
        ) {
          score++;
        }
      });

      const totalQuestions = Object.keys(correctAnswers).length;

      await setDoc(
        doc(db, "scores", resultDoc.id),
        {
          resultId: resultDoc.id,
          userId: result.userId,
          studentName: result.studentName || "Student",
          testId: result.testId,
          score: score,
          totalQuestions: totalQuestions,
          calculatedAt: serverTimestamp()
        }
      );

      savedCount++;
    }

    toast("Scores calculated: " + savedCount);

  } catch (error) {
    console.error("Score calculation error:", error);
    toast("Score error: " + error.message);
  }
}
async function renderLeaderboard(root) {
  root.innerHTML = `
    <div class="panel">
      <h3>🏆 Student Leaderboard</h3>
      <p>Loading scores...</p>
    </div>
  `;

  try {
    const isStudent = currentRole === "student";

    let scoresQuery;

    if (isStudent) {
      scoresQuery = query(
        collection(db, "scores"),
        where("userId", "==", currentUser.uid)
      );
    } else {
      scoresQuery = collection(db, "scores");
    }

    const scoresSnap = await getDocs(scoresQuery);

    const scores = scoresSnap.docs.map(d => ({
      id: d.id,
      ...d.data()
    }));

    const testsSnap = await getDocs(collection(db, "tests"));
    const testNames = {};

    testsSnap.forEach(d => {
      testNames[d.id] = d.data().title || "Untitled Test";
    });

    scores.sort((a, b) => b.score - a.score);

    if (!scores.length) {
      root.innerHTML = `
        <div class="empty-state">
          No scores available yet. Please ask Admin to calculate scores.
        </div>
      `;
      return;
    }

    if (isStudent) {
      root.innerHTML = `
        <div class="panel">
          <h2>🏆 My Scores</h2>
          ${scores.map(s => `
            <div class="panel">
              <h3>${safe(testNames[s.testId] || "Test")}</h3>
              <p>Score: ${Number(s.score) || 0} / ${Number(s.totalQuestions) || 0}</p>
            </div>
          `).join("")}
        </div>
      `;
      return;
    }

    const grouped = {};

    scores.forEach(s => {
      const id = s.testId || "unknown";

      if (!grouped[id]) grouped[id] = [];

      grouped[id].push(s);
    });
const podiumHTML = list => {
  const medals = ["🥇", "🥈", "🥉"];
  const labels = ["1st Place", "2nd Place", "3rd Place"];

  return `
    <div class="grid-2" style="margin:20px 0;">
      ${list.slice(0, 3).map((s, i) => `
        <div class="panel" style="text-align:center;">
          <div style="font-size:38px;">${medals[i]}</div>
          <h3>${labels[i]}</h3>
          <h3>${safe(s.studentName || "Student")}</h3>
          <strong>
            ${Number(s.score) || 0} /
            ${Number(s.totalQuestions) || 0}
          </strong>
        </div>
      `).join("")}
    </div>
  `;
};
    
    root.innerHTML = `
      <div class="panel">
        <h2>🏆 Student Leaderboard</h2>
        ${Object.entries(grouped).map(([testId, list]) => `

          <div class="panel">
  <h3>${safe(testNames[testId] || "Unknown Test")}</h3>

  ${podiumHTML(list)}

  <div class="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Rank</th>
                    <th>Student</th>
                    <th>Score</th>
                  </tr>
                </thead>
                <tbody>
                  ${list.map((s, i) => `
                    <tr>
                      <td>${i + 1}</td>
                      <td>${safe(s.studentName || "Student")}</td>
                      <td>${Number(s.score) || 0} / ${Number(s.totalQuestions) || 0}</td>
                    </tr>
                  `).join("")}
                </tbody>
              </table>
            </div>
          </div>
        `).join("")}
      </div>
    `;

  } catch (error) {
    root.innerHTML = `
      <div class="panel">
        <h3>Leaderboard could not load</h3>
        <p>${safe(error.message)}</p>
      </div>
    `;
  }
}

async function renderPdfLibrary(root) {
  const isAdmin = ["admin", "controller"].includes(currentRole);

  root.innerHTML = `
    <div class="panel">
      <h2>📚 PDF Library</h2>
      <p>Loading PDFs...</p>
    </div>
  `;

  try {
    let students = [];
    let pdfs = [];

    if (isAdmin) {
      const usersSnap = await getDocs(collection(db, "users"));

      students = usersSnap.docs
        .filter(d => d.data().role === "student")
        .map(d => ({
          uid: d.id,
          name: d.data().name || d.data().displayName || "Student",
          email: d.data().email || ""
        }));

      const pdfSnap = await getDocs(collection(db, "pdfLibrary"));

      pdfs = pdfSnap.docs.map(d => ({
        id: d.id,
        ...d.data()
      }));

    } else {
      const allSnap = await getDocs(
        query(
          collection(db, "pdfLibrary"),
          where("accessType", "==", "all")
        )
      );

      pdfs = allSnap.docs.map(d => ({
        id: d.id,
        ...d.data()
      }));

      const accessSnap = await getDocs(
        query(
          collection(db, "pdfAccess"),
          where("userId", "==", currentUser.uid)
        )
      );

      for (const accessDoc of accessSnap.docs) {
        const access = accessDoc.data();

        if (!access.pdfId) continue;

        const pdfSnap = await getDoc(
          doc(db, "pdfLibrary", access.pdfId)
        );

        if (pdfSnap.exists()) {
          pdfs.push({
            id: pdfSnap.id,
            ...pdfSnap.data()
          });
        }
      }
    }

    const uniquePdfs = [
      ...new Map(pdfs.map(p => [p.id, p])).values()
    ];

    root.innerHTML = `
      <div class="panel">
        <h2>📚 PDF Library</h2>

        ${isAdmin ? `
          <h3>➕ Add New PDF</h3>

          <form id="pdf-add-form" class="data-form">
            <label>PDF Title</label>
            <input id="pdf-title" required>

            <label>Description</label>
            <textarea id="pdf-description"></textarea>

            <label>Google Drive PDF Link</label>
            <input id="pdf-drive-url" type="url" required>

            <label>Give Access To</label>
            <select id="pdf-access-type">
              <option value="all">All Students</option>
              <option value="selected">Selected Students</option>
            </select>

            <div id="pdf-student-list" class="panel hidden">
              <h4>Select Students</h4>
              ${students.map(s => `
                <label style="display:block;margin:10px 0">
                  <input type="checkbox"
                    name="pdf-student"
                    value="${safe(s.uid)}">
                  ${safe(s.name)} (${safe(s.email)})
                </label>
              `).join("")}
            </div>

            <button class="primary-btn" type="submit">
              Save PDF
            </button>
          </form>

          <p id="pdf-form-message" class="message"></p>
        ` : ""}

        <h3>Available PDFs</h3>

        <div id="pdf-items">
          ${uniquePdfs.length ? uniquePdfs.map(pdf => `
            <div class="panel">
              <h3>${safe(pdf.title || "Untitled PDF")}</h3>
              <p>${safe(pdf.description || "")}</p>

              <a href="${safe(pdf.driveUrl || "#")}"
                 target="_blank"
                 rel="noopener noreferrer">
                📄 Open PDF
              </a>

              ${isAdmin ? `
                <p>Access: ${
                  pdf.accessType === "all"
                    ? "All Students"
                    : "Selected Students"
                }</p>

                <button class="primary-btn"
                  data-edit-pdf="${safe(pdf.id)}">
                  ✏️ Manage Access / Edit
                </button>

                <button class="danger-btn"
                  data-delete-pdf="${safe(pdf.id)}">
                  🗑️ Delete PDF
                </button>

                <div id="edit-pdf-${safe(pdf.id)}"
                     class="panel hidden">

                  <form class="data-form"
                        data-edit-form="${safe(pdf.id)}">

                    <label>PDF Title</label>
                    <input name="title"
                      value="${safe(pdf.title || "")}" required>

                    <label>Description</label>
                    <textarea name="description">${safe(pdf.description || "")}</textarea>

                    <label>Google Drive Link</label>
                    <input name="driveUrl" type="url"
                      value="${safe(pdf.driveUrl || "")}" required>

                    <label>Access Type</label>
                    <select name="accessType">
                      <option value="all"
                        ${pdf.accessType === "all" ? "selected" : ""}>
                        All Students
                      </option>
                      <option value="selected"
                        ${pdf.accessType === "selected" ? "selected" : ""}>
                        Selected Students
                      </option>
                    </select>

                    <div class="student-edit-list ${
                      pdf.accessType === "selected" ? "" : "hidden"
                    }">
                      <h4>Select Students</h4>

                      ${students.map(s => `
                        <label style="display:block;margin:10px 0">
                          <input type="checkbox"
                            name="edit-student"
                            value="${safe(s.uid)}"
                            data-pdf="${safe(pdf.id)}">
                          ${safe(s.name)} (${safe(s.email)})
                        </label>
                      `).join("")}
                    </div>

                    <button class="primary-btn" type="submit">
                      Save Changes
                    </button>
                  </form>
                </div>
              ` : ""}
            </div>
          `).join("") : "<p>No PDFs available yet.</p>"}
        </div>
      </div>
    `;

    if (!isAdmin) return;

    // ADD PDF
    const addForm = $("pdf-add-form");
    const accessType = $("pdf-access-type");
    const studentList = $("pdf-student-list");

    accessType.onchange = () => {
      studentList.classList.toggle(
        "hidden",
        accessType.value !== "selected"
      );
    };

    addForm.onsubmit = async e => {
      e.preventDefault();

      const title = $("pdf-title").value.trim();
      const description = $("pdf-description").value.trim();
      const driveUrl = $("pdf-drive-url").value.trim();
      const type = accessType.value;

      if (!/^https:\/\/drive\.google\.com\//i.test(driveUrl)) {
        toast("Enter a valid Google Drive link.");
        return;
      }

      const selected = [
        ...addForm.querySelectorAll(
          'input[name="pdf-student"]:checked'
        )
      ].map(x => x.value);

      if (type === "selected" && !selected.length) {
        toast("Please select at least one student.");
        return;
      }

      try {
        const pdfRef = await addDoc(
          collection(db, "pdfLibrary"),
          {
            title,
            description,
            driveUrl,
            accessType: type,
            createdBy: currentUser.uid,
            createdAt: serverTimestamp()
          }
        );

        for (const uid of selected) {
          await setDoc(
            doc(db, "pdfAccess", pdfRef.id + "_" + uid),
            {
              pdfId: pdfRef.id,
              userId: uid,
              grantedBy: currentUser.uid,
              grantedAt: serverTimestamp()
            }
          );
        }

        toast("PDF added successfully!");
        await renderPdfLibrary(root);

      } catch (error) {
        toast("Error: " + error.message);
      }
    };

    // EDIT BUTTON
    root.querySelectorAll("[data-edit-pdf]").forEach(button => {
      button.onclick = async () => {
        const pdfId = button.dataset.editPdf;
        const panel = $("edit-pdf-" + pdfId);

        panel.classList.toggle("hidden");

        if (panel.dataset.loaded === "yes") return;

        try {
          const accessSnap = await getDocs(
            query(
              collection(db, "pdfAccess"),
              where("pdfId", "==", pdfId)
            )
          );

          const grantedUIDs = accessSnap.docs.map(
            d => d.data().userId
          );

          panel.querySelectorAll(
            'input[name="edit-student"]'
          ).forEach(input => {
            input.checked = grantedUIDs.includes(input.value);
          });

          panel.dataset.loaded = "yes";

        } catch (error) {
          toast("Could not load access list: " + error.message);
        }
      };
    });

    // SHOW / HIDE STUDENT LIST WHILE EDITING
    root.querySelectorAll('[data-edit-form]').forEach(form => {
      const select = form.querySelector('[name="accessType"]');
      const list = form.querySelector(".student-edit-list");

      select.onchange = () => {
        list.classList.toggle(
          "hidden",
          select.value !== "selected"
        );
      };

      // SAVE EDITS AND ACCESS
      form.onsubmit = async e => {
        e.preventDefault();

        const pdfId = form.dataset.editForm;
        const title = form.querySelector('[name="title"]').value.trim();
        const description = form.querySelector('[name="description"]').value.trim();
        const driveUrl = form.querySelector('[name="driveUrl"]').value.trim();
        const type = select.value;

        if (!/^https:\/\/drive\.google\.com\//i.test(driveUrl)) {
          toast("Enter a valid Google Drive link.");
          return;
        }

        const selected = [
          ...form.querySelectorAll(
            'input[name="edit-student"]:checked'
          )
        ].map(x => x.value);

        if (type === "selected" && !selected.length) {
          toast("Select at least one student.");
          return;
        }

        const saveButton = form.querySelector(
          'button[type="submit"]'
        );

        saveButton.disabled = true;

        try {
          await setDoc(
            doc(db, "pdfLibrary", pdfId),
            {
              title,
              description,
              driveUrl,
              accessType: type,
              updatedAt: serverTimestamp()
            },
            { merge: true }
          );

          // Remove previous access entries
          const oldAccess = await getDocs(
            query(
              collection(db, "pdfAccess"),
              where("pdfId", "==", pdfId)
            )
          );

          for (const accessDoc of oldAccess.docs) {
            await deleteDoc(accessDoc.ref);
          }

          // Add currently selected students
          if (type === "selected") {
            for (const uid of selected) {
              await setDoc(
                doc(db, "pdfAccess", pdfId + "_" + uid),
                {
                  pdfId,
                  userId: uid,
                  grantedBy: currentUser.uid,
                  grantedAt: serverTimestamp()
                }
              );
            }
          }

          toast("PDF and access updated!");
          await renderPdfLibrary(root);

        } catch (error) {
          toast("Update error: " + error.message);
          saveButton.disabled = false;
        }
      };
    });

    // DELETE PDF
    root.querySelectorAll("[data-delete-pdf]").forEach(button => {
      button.onclick = async () => {
        const pdfId = button.dataset.deletePdf;

        if (!confirm("Delete this PDF and all its student access?")) {
          return;
        }

        button.disabled = true;

        try {
          const accessSnap = await getDocs(
            query(
              collection(db, "pdfAccess"),
              where("pdfId", "==", pdfId)
            )
          );

          for (const accessDoc of accessSnap.docs) {
            await deleteDoc(accessDoc.ref);
          }

          await deleteDoc(doc(db, "pdfLibrary", pdfId));

          toast("PDF deleted successfully!");
          await renderPdfLibrary(root);

        } catch (error) {
          button.disabled = false;
          toast("Delete error: " + error.message);
        }
      };
    });

  } catch (error) {
    console.error("PDF Library Error:", error);

    root.innerHTML = `
      <div class="panel">
        <h3>PDF Library Error</h3>
        <p>${safe(error.message)}</p>
      </div>
    `;
  }
}
      
async function renderUsers(root,role){
  if(currentRole!=="controller"){root.innerHTML='<div class="empty-state">Only the Controller can manage user roles.</div>';return;}
  root.innerHTML=`<div class="panel"><h3>${role==="admin"?"Admin accounts":"Student accounts"}</h3><p>Accounts are listed from the users collection. Role changes should be performed only by an authorised project owner.</p><div id="user-list">Loading...</div></div>`;
  try{
    const snap=await getDocs(collection(db,"users"));
    const users=snap.docs.map(d=>({id:d.id,...d.data()})).filter(u=>u.role===role);
    $("user-list").innerHTML=users.length?`<div class="table-wrap"><table><thead><tr><th>Name</th><th>Email</th><th>Role</th></tr></thead><tbody>${users.map(u=>`<tr><td>${safe(u.name)}</td><td>${safe(u.email)}</td><td>${safe(u.role)}</td></tr>`).join("")}</tbody></table></div>`:'<div class="empty-state">No accounts found in this role.</div>';
  }catch(err){$("user-list").textContent="Unable to load accounts: "+err.message;}
}
