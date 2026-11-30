import { auth, db } from "./firebase.js";
import {
  createUserWithEmailAndPassword, signInWithEmailAndPassword,
  onAuthStateChanged, signOut, updateProfile,
  deleteUser, sendPasswordResetEmail
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import {
  doc, getDoc, setDoc, collection, addDoc, getDocs,
  query, orderBy, serverTimestamp, deleteDoc, where,
  writeBatch, deleteField, updateDoc
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

const $ = id => document.getElementById(id);
let signupMode = false;
let currentUser = null;
let currentRole = "student";
let isRegistering = false;
let currentPage = "overview";
let renderToken = 0;
let toastTimer;

// ---------- HELPERS ----------
function safe(v){return String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
function readableError(code){
  const e={
    "auth/invalid-credential":"Email or password is incorrect.",
    "auth/wrong-password":"Email or password is incorrect.",
    "auth/user-not-found":"Email or password is incorrect.",
    "auth/email-already-in-use":"This email is already registered.",
    "auth/weak-password":"Please use a stronger password (6+ characters).",
    "auth/invalid-email":"Please enter a valid email address.",
    "auth/network-request-failed":"Network error. Check your connection.",
    "auth/too-many-requests":"Too many attempts. Try again later.",
    "permission-denied":"You don't have permission for this action."
  };
  return e[code] || "Something went wrong. Please try again.";
}
function toast(msg){
  $("toast").textContent = msg;
  $("toast").classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(()=>$("toast").classList.remove("show"),2600);
}
function isStale(token){ return token !== undefined && token !== renderToken; }

// ---------- AUTH TABS ----------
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

// ---------- AUTH SUBMIT (with rollback) ----------
$("auth-form").addEventListener("submit", async e => {
  e.preventDefault();
  const btn = $("auth-submit");
  btn.disabled = true;
  $("auth-message").textContent = "";

  try {
    const email = $("email").value.trim();
    const password = $("password").value;

    if (signupMode) {
      isRegistering = true;
      let cred = null;
      try {
        const name = $("full-name").value.trim();
        cred = await createUserWithEmailAndPassword(auth, email, password);
        await updateProfile(cred.user, { displayName: name });
        await setDoc(doc(db, "users", cred.user.uid), {
          name, email, role: "student", createdAt: serverTimestamp()
        });
        isRegistering = false;
        await loadUserDashboard(cred.user);
      } catch (err) {
        isRegistering = false;
        // Rollback partially-created account
        if (cred?.user) {
          try { await deleteUser(cred.user); } catch(e){ console.warn("Rollback failed:", e); }
        }
        throw err;
      }
    } else {
      await signInWithEmailAndPassword(auth, email, password);
    }
  } catch (err) {
    console.error("Auth:", err.code, err.message);
    $("auth-message").textContent = readableError(err.code);
  } finally {
    btn.disabled = false;
  }
});

// ---------- DASHBOARD LOAD ----------
async function loadUserDashboard(user){
  const snap = await getDoc(doc(db, "users", user.uid));
  if (!snap.exists()) throw new Error("User profile not found. Contact support.");
  const data = snap.data();
  currentUser = user;
  currentRole = ["student","admin","controller"].includes(data.role) ? data.role : "student";

  $("auth-screen").classList.add("hidden");
  $("dashboard").classList.remove("hidden");
  $("side-name").textContent = data.name || user.displayName || "User";
  $("side-role").textContent = currentRole.charAt(0).toUpperCase() + currentRole.slice(1);
  $("avatar").textContent = ($("side-name").textContent[0] || "U").toUpperCase();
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
  try { await loadUserDashboard(user); }
  catch (err) {
    console.error("Dashboard:", err);
    toast(err.message);
    await signOut(auth);
  }
});

// ---------- NAV ----------
const navs = {
  student: [
    ["overview","▦","Overview"],["courses","▣","My Courses"],
    ["tests","✎","Online Tests"],["results","♜","Results"],
    ["leaderboard","🏆","Leaderboard"],["pdf-library","📚","PDF Library"],
    ["profile","◉","My Profile"]
  ],
  admin: [
    ["overview","▦","Overview"],["courses","▣","Manage Courses"],
    ["tests","✎","Manage Tests"],["results","♜","Results"],
    ["leaderboard","🏆","Leaderboard"],["pdf-library","📚","PDF Library"],
    ["students","♙","Students"],["profile","◉","My Profile"]
  ],
  controller: [
    ["overview","▦","Overview"],["admins","♙","Manage Admins"],
    ["courses","▣","All Courses"],["students","♟","All Users"],
    ["results","♜","Results"],["leaderboard","🏆","Leaderboard"],
    ["pdf-library","📚","PDF Library"],["profile","◉","My Profile"]
  ]
};
function buildNav(){
  $("side-nav").innerHTML = (navs[currentRole]||navs.student).map(([id,ico,label])=>
    `<button class="nav-btn ${currentPage===id?"active":""}" data-page="${id}">${ico} &nbsp; ${label}</button>`).join("");
  $("side-nav").querySelectorAll("button").forEach(b=>b.onclick=()=>renderPage(b.dataset.page));
}
$("logout-btn").onclick = async () => {
  if (!confirm("Log out of TopperTrack?")) return;
  await signOut(auth);
};
$("menu-btn").onclick = () => $("sidebar").classList.toggle("open");

// ---------- ROUTER ----------
async function renderPage(page){
  const token = ++renderToken;
  currentPage = page;
  buildNav();
  $("sidebar").classList.remove("open");
  const titles = {
    overview:"Overview", courses:"Courses", tests:"Online Tests",
    results:"Results", leaderboard:"Student Leaderboard",
    "pdf-library":"PDF Library", profile:"My Profile",
    students:"Students", admins:"Manage Admins"
  };
  $("page-title").textContent = titles[page] || "Dashboard";
  const root = $("page-content");

  try {
    if (page==="overview") { root.innerHTML = overviewHTML(); wireOverview(root); return; }
    if (page==="profile")  { renderProfile(root); return; }
    if (page==="courses")  { await renderCourses(root, token); return; }
    if (page==="tests")    { await renderTests(root, token); return; }
    if (page==="results")  { await renderResults(root, token); return; }
    if (page==="leaderboard") { await renderLeaderboard(root, token); return; }
    if (page==="pdf-library") { await renderPdfLibrary(root, token); return; }
    if (page==="students") { await renderUsers(root,"student",token); return; }
    if (page==="admins")   { await renderUsers(root,"admin",token); return; }
  } catch (err) {
    if (isStale(token)) return;
    console.error("Render:", err);
    root.innerHTML = `<div class="panel"><h3>Something went wrong</h3><p>${safe(readableError(err.code) || err.message)}</p></div>`;
  }
}

// ---------- OVERVIEW ----------
function overviewHTML(){
  const roleName = currentRole[0].toUpperCase()+currentRole.slice(1);
  const actions = currentRole==="student"
    ? "Explore your courses, prepare for tests and track your progress."
    : currentRole==="admin"
    ? "Publish learning content and manage your student community."
    : "Manage platform access and oversee the coaching system.";
  return `
    <div class="welcome">
      <div>
        <h1>Welcome to TopperTrack, ${safe(currentUser.displayName||"Learner")}!</h1>
        <p>${actions}</p>
      </div>
      <div class="welcome-icon">🎓</div>
    </div>
    <div class="stats">
      <div class="stat-card"><span class="stat-icon">📚</span><small>Learning role</small><strong>${roleName}</strong></div>
      <div class="stat-card"><span class="stat-icon">📝</span><small>Practice</small><strong>Ready</strong></div>
      <div class="stat-card"><span class="stat-icon">🎯</span><small>Goal</small><strong>100%</strong></div>
      <div class="stat-card"><span class="stat-icon">🚀</span><small>Status</small><strong>Active</strong></div>
    </div>
    <div class="section-head"><h3>Quick start</h3></div>
    <div class="grid-2">
      <div class="panel">
        <h3>📘 Learning hub</h3>
        <p>Browse courses and keep your study material organised in one place.</p>
        <button class="action-btn" id="qs-open-courses">Open courses</button>
      </div>
      <div class="panel">
        <h3>💡 Stay consistent</h3>
        <p>Set a daily study goal, practise regularly and review your progress.</p>
      </div>
    </div>`;
}
function wireOverview(root){
  const b = root.querySelector("#qs-open-courses");
  if (b) b.onclick = () => renderPage("courses");
}

// ---------- PROFILE ----------
function renderProfile(root){
  root.innerHTML = `
    <div class="panel">
      <h3>Account details</h3>
      <form id="profile-form" class="data-form">
        <label>Display name</label>
        <input id="profile-name" value="${safe(currentUser.displayName||"")}" required>
        <button class="primary-btn" type="submit">Save name</button>
      </form>
      <hr class="sep">
      <p><b>Email:</b> ${safe(currentUser.email)}</p>
      <p><b>Role:</b> ${safe(currentRole)}</p>
      <button class="action-btn" id="reset-pass">Send password reset email</button>
    </div>`;
  $("profile-form").onsubmit = async e => {
    e.preventDefault();
    const name = $("profile-name").value.trim();
    try {
      await updateProfile(currentUser, { displayName: name });
      await setDoc(doc(db,"users",currentUser.uid), { name }, { merge:true });
      $("side-name").textContent = name;
      toast("Name updated");
    } catch (err) { toast(readableError(err.code)); }
  };
  $("reset-pass").onclick = async () => {
    try {
      await sendPasswordResetEmail(auth, currentUser.email);
      toast("Reset email sent");
    } catch (err) { toast(readableError(err.code)); }
  };
}

// ---------- COURSES ----------
async function renderCourses(root, token){
  const canManage = currentRole === "admin" || currentRole === "controller";
  root.innerHTML = `
    <div class="section-head">
      <h3>${canManage ? "Manage Courses" : "Available Courses"}</h3>
      ${canManage ? '<button class="primary-btn" id="add-course-btn">+ Add Course</button>' : ""}
    </div>
    ${canManage ? `
      <div id="course-form-wrap" class="panel hidden">
        <form id="course-form" class="data-form">
          <input type="hidden" id="course-edit-id">
          <label>Course Title</label><input id="course-title" required>
          <label>Category</label><input id="course-category">
          <label>Description</label><textarea id="course-description"></textarea>
          <button class="primary-btn" type="submit" id="course-save-btn">Publish Course</button>
        </form>
      </div>` : ""}
    <div id="course-list" class="course-list">
      <div class="empty-state">Loading courses...</div>
    </div>`;

  const wrap = $("course-form-wrap");
  let openEdit = () => {};

  if (canManage) {
    const titleI = $("course-title"), catI = $("course-category"),
          descI = $("course-description"), editI = $("course-edit-id"),
          saveB = $("course-save-btn");

    openEdit = (course=null) => {
      wrap.classList.remove("hidden");
      editI.value = course?.id || "";
      titleI.value = course?.title || "";
      catI.value = course?.category || "";
      descI.value = course?.description || "";
      saveB.textContent = course ? "Save Changes" : "Publish Course";
      titleI.focus();
    };

    $("add-course-btn").onclick = () => {
      if (wrap.classList.contains("hidden")) openEdit();
      else wrap.classList.add("hidden");
    };

    $("course-form").onsubmit = async e => {
      e.preventDefault();
      saveB.disabled = true;
      const payload = {
        title: titleI.value.trim(),
        category: catI.value.trim(),
        description: descI.value.trim()
      };
      try {
        if (editI.value) {
          await setDoc(doc(db,"courses",editI.value),
            { ...payload, updatedAt: serverTimestamp() }, { merge: true });
          toast("Course updated");
        } else {
          await addDoc(collection(db,"courses"),
            { ...payload, createdBy: currentUser.uid, createdAt: serverTimestamp() });
          toast("Course published");
        }
        await renderCourses(root, ++renderToken);
      } catch (err) { toast(readableError(err.code) || err.message); }
      finally { saveB.disabled = false; }
    };
  }

  try {
    const snap = await getDocs(query(collection(db,"courses"), orderBy("createdAt","desc")));
    if (isStale(token)) return;
    const courses = snap.docs.map(d => ({ id:d.id, ...d.data() }));
    const list = $("course-list");
    if (!courses.length) {
      list.innerHTML = '<div class="empty-state">No courses available.</div>';
      return;
    }

    let enrollments = {};
    if (currentRole === "student" && courses.length) {
      const checks = await Promise.all(courses.map(c =>
        getDoc(doc(db,"enrollments",currentUser.uid + "_" + c.id))
      ));
      courses.forEach((c,i) => {
        enrollments[c.id] = checks[i].exists() ? checks[i].data().status : null;
      });
    }
    if (isStale(token)) return;

    list.innerHTML = courses.map(c => `
      <article class="course-card">
        <div class="course-icon">📘</div>
        <span class="pill">${safe(c.category || "Course")}</span>
        <h3>${safe(c.title)}</h3>
        <p>${safe(c.description || "Course details")}</p>
        ${canManage ? `
          <div class="btn-row">
            <button class="primary-btn" data-manage-course="${safe(c.id)}">Manage Lectures</button>
            <button class="action-btn" data-edit-course="${safe(c.id)}">Edit</button>
            <button class="danger-btn" data-delete-course="${safe(c.id)}">Delete</button>
          </div>` : `
          <button class="primary-btn" data-buy-course="${safe(c.id)}">
            ${enrollments[c.id] && ["active","completed"].includes(enrollments[c.id])
              ? "Open Course"
              : enrollments[c.id] ? "Enrollment inactive" : "Enroll – FREE"}
          </button>`}
      </article>`).join("");

    if (canManage) {
      list.querySelectorAll("[data-manage-course]").forEach(b =>
        b.onclick = () => manageCourse(b.dataset.manageCourse));
      list.querySelectorAll("[data-edit-course]").forEach(b =>
        b.onclick = () => {
          const c = courses.find(x => x.id === b.dataset.editCourse);
          if (c) openEdit(c);
        });
      list.querySelectorAll("[data-delete-course]").forEach(b =>
        b.onclick = async () => {
          if (!confirm("Delete this course and all its lectures?")) return;
          try {
            const id = b.dataset.deleteCourse;
            const lectures = await getDocs(collection(db,"courses",id,"lectures"));
            const batch = writeBatch(db);
            lectures.forEach(l => batch.delete(l.ref));
            batch.delete(doc(db,"courses",id));
            await batch.commit();
            toast("Course deleted");
            await renderCourses(root, ++renderToken);
          } catch (err) { toast(readableError(err.code) || err.message); }
        });
    } else {
      list.querySelectorAll("[data-buy-course]").forEach(b =>
        b.onclick = async () => {
          const id = b.dataset.buyCourse;
          b.disabled = true;
          try {
            const ref = doc(db,"enrollments",currentUser.uid + "_" + id);
            const ex = await getDoc(ref);
            if (!ex.exists()) {
              await setDoc(ref, {
                userId: currentUser.uid, courseId: id,
                status: "active", enrolledAt: serverTimestamp()
              });
            }
            await openCourse(id);
          } catch (err) {
            toast(readableError(err.code) || err.message);
            b.disabled = false;
          }
        });
    }
  } catch (err) {
    if (isStale(token)) return;
    $("course-list").innerHTML = `<div class="empty-state">${safe(readableError(err.code) || err.message)}</div>`;
  }
}

// ---------- MANAGE LECTURES (ADMIN) ----------
async function manageCourse(courseId){
  const root = $("page-content");
  root.innerHTML = `
    <div class="panel">
      <button class="action-btn" id="back-courses">← Back to Courses</button>
      <h2>Manage Course Lectures</h2>
      <form id="lecture-form" class="data-form">
        <label>Lecture Title</label><input id="lecture-title" required>
        <label>Lecture Number</label>
        <input id="lecture-order" type="number" min="1" value="1" required>
        <label>YouTube / MP4 URL</label>
        <input id="lecture-url" type="url" required placeholder="https://www.youtube.com/watch?v=...">
        <button class="primary-btn" type="submit">+ Add Lecture</button>
      </form>
      <div id="lecture-list"><div class="loading">Loading...</div></div>
    </div>`;

  $("back-courses").onclick = () => renderPage("courses");

  $("lecture-form").onsubmit = async e => {
    e.preventDefault();
    try {
      const title = $("lecture-title").value.trim();
      const videoUrl = $("lecture-url").value.trim();
      const order = Number($("lecture-order").value);

      const parsed = new URL(videoUrl);
      if (!["https:","http:"].includes(parsed.protocol)) throw new Error("Invalid URL.");
      const host = parsed.hostname.toLowerCase();
      const validYT = ["youtube.com","www.youtube.com","m.youtube.com","youtu.be","www.youtube-nocookie.com"].includes(host);
      const validMp4 = /\.mp4(\?.*)?$/i.test(parsed.pathname);
      if (!validYT && !validMp4) throw new Error("Use a YouTube or direct MP4 link.");

      await addDoc(collection(db,"courses",courseId,"lectures"),
        { title, videoUrl, order, createdAt: serverTimestamp() });
      toast("Lecture added");
      await manageCourse(courseId);
    } catch (err) { toast("Error: " + (readableError(err.code) || err.message)); }
  };

  await loadAdminLectures(courseId);
}

async function loadAdminLectures(courseId){
  const snap = await getDocs(query(collection(db,"courses",courseId,"lectures"), orderBy("order","asc")));
  const box = $("lecture-list");
  if (!snap.size) { box.innerHTML = "<p>No lectures added yet.</p>"; return; }
  box.innerHTML = snap.docs.map(d => `
    <div class="panel">
      <h4>${Number(d.data().order)}. ${safe(d.data().title)}</h4>
      <button class="danger-btn" data-remove-lecture="${safe(d.id)}">Delete Lecture</button>
    </div>`).join("");
  box.querySelectorAll("[data-remove-lecture]").forEach(b => {
    b.onclick = async () => {
      if (!confirm("Delete this lecture?")) return;
      await deleteDoc(doc(db,"courses",courseId,"lectures",b.dataset.removeLecture));
      toast("Lecture deleted");
      await loadAdminLectures(courseId);
    };
  });
}

// ---------- OPEN COURSE (STUDENT) ----------
async function openCourse(courseId){
  const root = $("page-content");
  try {
    const courseSnap = await getDoc(doc(db,"courses",courseId));
    if (!courseSnap.exists()) throw new Error("Course not found.");

    if (currentRole === "student") {
      const en = await getDoc(doc(db,"enrollments",currentUser.uid + "_" + courseId));
      if (!en.exists() || !["active","completed"].includes(en.data().status)) {
        throw new Error("Please enroll in this course first.");
      }
    }

    const course = courseSnap.data();
    const lectureSnap = await getDocs(query(collection(db,"courses",courseId,"lectures"), orderBy("order","asc")));
    const lectures = lectureSnap.docs.map(d => ({ id:d.id, ...d.data() }));

    root.innerHTML = `
      <div class="panel">
        <button class="action-btn" id="back-my-courses">← Back to Courses</button>
        <h2>${safe(course.title)}</h2>
        <p>${safe(course.description || "")}</p>
        <div id="course-video-player" class="panel">
          <h3>Select a lecture to start learning</h3>
        </div>
        <h3>📚 Course Lectures (${lectures.length})</h3>
        <div id="course-lecture-list">
          ${lectures.length ? lectures.map((l,i) => `
            <button class="action-btn" style="display:block;width:100%;margin:8px 0;text-align:left"
              data-play-lecture="${i}">▶ ${Number(l.order)||i+1}. ${safe(l.title)}</button>
          `).join("") : "<p>No lectures available yet.</p>"}
        </div>
      </div>`;

    $("back-my-courses").onclick = () => renderPage("courses");
    root.querySelectorAll("[data-play-lecture]").forEach(b =>
      b.onclick = () => playCourseVideo(lectures[Number(b.dataset.playLecture)]));

    if (lectures.length) playCourseVideo(lectures[0]);
  } catch (err) {
    root.innerHTML = `
      <div class="panel">
        <h3>Unable to open course</h3>
        <p>${safe(err.message)}</p>
        <button class="action-btn" id="back-error">← Back</button>
      </div>`;
    $("back-error").onclick = () => renderPage("courses");
  }
}

function playCourseVideo(lecture){
  if (!lecture) return;
  const player = $("course-video-player");
  if (!player) return;

  let url;
  try {
    url = new URL(lecture.videoUrl);
    if (!["https:","http:"].includes(url.protocol)) throw new Error("Invalid URL");
  } catch { player.innerHTML = "<p>Invalid video URL.</p>"; return; }

  const host = url.hostname.toLowerCase();
  let embedUrl = "";
  const safeId = s => /^[A-Za-z0-9_-]{6,15}$/.test(s) ? s : "";

  if (host === "youtu.be") {
    const id = safeId(url.pathname.split("/").filter(Boolean)[0] || "");
    if (id) embedUrl = "https://www.youtube-nocookie.com/embed/" + id;
  } else if (["youtube.com","www.youtube.com","m.youtube.com"].includes(host)) {
    const id = safeId(url.searchParams.get("v") || "");
    if (id) embedUrl = "https://www.youtube-nocookie.com/embed/" + id;
    else if (url.pathname.startsWith("/embed/")) {
      const eid = safeId(url.pathname.split("/")[2] || "");
      if (eid) embedUrl = "https://www.youtube-nocookie.com/embed/" + eid;
    } else if (url.pathname.startsWith("/shorts/")) {
      const sid = safeId(url.pathname.split("/")[2] || "");
      if (sid) embedUrl = "https://www.youtube-nocookie.com/embed/" + sid;
    }
  }

  const isMp4 = /\.mp4(\?.*)?$/i.test(url.pathname);
  player.innerHTML = `
    <h3>▶ ${safe(lecture.title)}</h3>
    ${embedUrl ? `
      <iframe src="${safe(embedUrl)}" title="${safe(lecture.title)}"
        width="100%" height="240" style="border:0;border-radius:12px"
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
        allowfullscreen></iframe>
    ` : isMp4 ? `
      <video controls playsinline title="${safe(lecture.title)}" style="width:100%;border-radius:12px">
        <source src="${safe(url.href)}" type="video/mp4">
        Your browser does not support video playback.
      </video>
    ` : `<p>This video URL is not supported.</p>`}`;
}

// ---------- TESTS ----------
async function renderTests(root, token){
  const isAdmin = currentRole === "admin" || currentRole === "controller";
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
      </div>` : ""}
    <div id="test-list"><div class="empty-state">Loading tests...</div></div>`;

  if (isAdmin) {
    $("add-test-btn").onclick = () => $("test-form-wrap").classList.toggle("hidden");
    $("test-type").onchange = () => $("external-fields").classList.toggle("hidden", $("test-type").value !== "external");

    $("test-form").onsubmit = async e => {
      e.preventDefault();
      try {
        const title = $("test-title").value.trim();
        const type = $("test-type").value;
        const link = $("test-link").value.trim();
        if (type === "external") {
          const u = new URL(link);
          if (!["https:","http:"].includes(u.protocol)) throw new Error("Invalid link.");
        }
        await addDoc(collection(db,"tests"), {
          title, type, link: type === "external" ? link : "",
          createdBy: currentUser.uid, createdAt: serverTimestamp()
        });
        toast("Test published");
        await renderTests(root, ++renderToken);
      } catch (err) { toast(readableError(err.code) || err.message); }
    };
  }

  try {
    const [testsSnap, qSnap] = await Promise.all([
      getDocs(query(collection(db,"tests"), orderBy("createdAt","desc"))),
      getDocs(collection(db,"testQuestions"))
    ]);
    if (isStale(token)) return;

    const questionsByTest = {};
    qSnap.forEach(d => {
      const t = d.data().testId;
      if (!questionsByTest[t]) questionsByTest[t] = [];
      questionsByTest[t].push({ id:d.id, ...d.data() });
    });

    // Student attempt counts
    let attemptCounts = {};
    if (!isAdmin) {
      const resSnap = await getDocs(query(collection(db,"results"), where("userId","==",currentUser.uid)));
      resSnap.forEach(d => {
        const t = d.data().testId;
        attemptCounts[t] = (attemptCounts[t] || 0) + 1;
      });
      if (isStale(token)) return;
    }

    const list = $("test-list");
    if (testsSnap.empty) {
      list.innerHTML = '<div class="empty-state">No tests available yet.</div>';
      return;
    }

    list.innerHTML = testsSnap.docs.map(d => {
      const t = d.data();
      const id = d.id;
      const qs = questionsByTest[id] || [];
      return `
        <div class="panel" style="margin-bottom:12px">
          <div class="section-head" style="margin:0 0 8px">
            <h3 style="margin:0">📝 ${safe(t.title)}</h3>
            <span class="badge">${t.type === "mcq" ? qs.length + " Q" : "External"}</span>
          </div>
          ${t.type === "mcq" ? `
            ${isAdmin ? `
              <div class="btn-row">
                <button class="primary-btn" data-view-questions="${safe(id)}">View / Edit Questions</button>
                <button class="danger-btn" data-delete-test="${safe(id)}">Delete Test</button>
              </div>
              <div class="hidden" data-questions-box="${safe(id)}"></div>
            ` : `
              ${attemptCounts[id] ? `<p><span class="badge ok">Attempted ${attemptCounts[id]}×</span></p>` : ""}
              <button class="primary-btn" data-start-test="${safe(id)}">Start Test</button>
              <div id="test-area-${safe(id)}"></div>
            `}
          ` : `
            ${t.link
              ? `<a class="external-link" href="${safe(t.link)}" target="_blank" rel="noopener noreferrer">Open External Test ↗</a>`
              : "<p>Test link not available.</p>"}
            ${isAdmin ? `<div class="btn-row"><button class="danger-btn" data-delete-test="${safe(id)}">Delete Test</button></div>` : ""}
          `}
        </div>`;
    }).join("");

    // ADMIN: view/edit questions
    list.querySelectorAll("[data-view-questions]").forEach(b => {
      b.onclick = () => {
        const testId = b.dataset.viewQuestions;
        const box = list.querySelector(`[data-questions-box="${testId}"]`);
        const hidden = box.classList.toggle("hidden");
        if (!hidden) renderQuestionEditor(box, testId, questionsByTest[testId] || []);
      };
    });

    // ADMIN: delete test (cascade)
    list.querySelectorAll("[data-delete-test]").forEach(b => {
      b.onclick = async () => {
        if (!confirm("Delete this test, its questions and answer key?")) return;
        try {
          const id = b.dataset.deleteTest;
          const [qs, keySnap] = await Promise.all([
            getDocs(query(collection(db,"testQuestions"), where("testId","==",id))),
            getDoc(doc(db,"testKeys",id))
          ]);
          const batch = writeBatch(db);
          qs.forEach(q => batch.delete(q.ref));
          batch.delete(doc(db,"tests",id));
          if (keySnap.exists()) batch.delete(doc(db,"testKeys",id));
          await batch.commit();
          toast("Test deleted");
          await renderTests(root, ++renderToken);
        } catch (err) { toast(readableError(err.code) || err.message); }
      };
    });

    // STUDENT: start test
    list.querySelectorAll("[data-start-test]").forEach(b => {
      b.onclick = () => startTest(b.dataset.startTest, questionsByTest[b.dataset.startTest] || []);
    });
  } catch (err) {
    if (isStale(token)) return;
    $("test-list").innerHTML = `<div class="empty-state">Unable to load: ${safe(readableError(err.code) || err.message)}</div>`;
  }
}

function renderQuestionEditor(box, testId, questions){
  box.innerHTML = `
    <div class="panel stack">
      <h4>Questions (${questions.length})</h4>
      ${questions.length ? questions.map((q,i) => `
        <div class="panel" style="padding:12px">
          <p><b>Q${i+1}.</b> ${safe(q.question)}</p>
          <p style="font-size:12px">${(q.options||[]).map((o,idx)=>`${String.fromCharCode(65+idx)}. ${safe(o)}`).join(" &nbsp; ")}</p>
          <button class="danger-btn" data-delete-q="${safe(q.id)}">Delete Question</button>
        </div>`).join("") : "<p>No questions yet.</p>"}
    </div>
    <form class="data-form" data-add-q-form>
      <h4>Add Question</h4>
      <label>Question</label><textarea name="question" required></textarea>
      <label>Option A</label><input name="a" required>
      <label>Option B</label><input name="b" required>
      <label>Option C</label><input name="c" required>
      <label>Option D</label><input name="d" required>
      <label>Correct Answer</label>
      <select name="correct">
        <option value="0">A</option><option value="1">B</option>
        <option value="2">C</option><option value="3">D</option>
      </select>
      <button class="primary-btn" type="submit">Save Question</button>
    </form>`;

  box.querySelectorAll("[data-delete-q]").forEach(btn => {
    btn.onclick = async () => {
      if (!confirm("Delete this question?")) return;
      try {
        await deleteDoc(doc(db,"testQuestions",btn.dataset.deleteQ));
        // remove from key
        try {
          await updateDoc(doc(db,"testKeys",testId), { [`answers.${btn.dataset.deleteQ}`]: deleteField() });
        } catch (_) {}
        toast("Question deleted");
        await renderPage("tests");
      } catch (err) { toast(readableError(err.code) || err.message); }
    };
  });

  box.querySelector("[data-add-q-form]").onsubmit = async e => {
    e.preventDefault();
    const form = e.target;
    try {
      const question = form.querySelector('[name="question"]').value.trim();
      const options = ["a","b","c","d"].map(k => form.querySelector(`[name="${k}"]`).value.trim());
      const correctIndex = Number(form.querySelector('[name="correct"]').value);
      const ref = doc(collection(db,"testQuestions"));
      await setDoc(ref, {
        testId, question, options,
        createdBy: currentUser.uid, createdAt: serverTimestamp()
      });
      await setDoc(doc(db,"testKeys",testId),
        { answers: { [ref.id]: correctIndex } }, { merge: true });
      toast("Question saved");
      await renderPage("tests");
    } catch (err) { toast(readableError(err.code) || err.message); }
  };
}

async function startTest(testId, questions){
  const area = $("test-area-" + testId);
  if (!questions.length) { area.innerHTML = "<p>No questions added yet.</p>"; return; }
  const sorted = [...questions].sort((a,b) =>
    (a.createdAt?.toMillis?.() || 0) - (b.createdAt?.toMillis?.() || 0));

  area.innerHTML = `
    <form class="data-form" id="student-test-${testId}">
      ${sorted.map((q,i) => `
        <div class="panel">
          <h4>Q${i+1}. ${safe(q.question)}</h4>
          ${(q.options||[]).map((o,idx) => `
            <label style="display:block;margin:8px 0">
              <input type="radio" name="answer-${i}" value="${idx}" required>
              ${String.fromCharCode(65+idx)}. ${safe(o)}
            </label>`).join("")}
        </div>`).join("")}
      <button class="primary-btn" type="submit">Submit Test</button>
    </form>`;

  const form = $("student-test-" + testId);
  form.onsubmit = async e => {
    e.preventDefault();
    const btn = form.querySelector('button[type="submit"]');
    btn.disabled = true;
    try {
      const answers = sorted.map((q,i) => ({
        questionId: q.id,
        selectedAnswer: Number(form.querySelector(`input[name="answer-${i}"]:checked`).value)
      }));
      await addDoc(collection(db,"results"), {
        userId: currentUser.uid,
        studentName: currentUser.displayName || "Student",
        testId,
        answers,
        totalQuestions: sorted.length,
        submittedAt: serverTimestamp()
      });
      area.innerHTML = `
        <div class="panel">
          <h3>✅ Test submitted successfully!</h3>
          <p>Your answers have been saved.</p>
          <p>Questions answered: ${answers.length}</p>
        </div>`;
      toast("Result saved");
    } catch (err) {
      btn.disabled = false;
      toast(readableError(err.code) || err.message);
    }
  };
}

// ---------- RESULTS ----------
async function renderResults(root, token){
  root.innerHTML = `<div class="panel"><div class="loading">Loading analytics...</div></div>`;
  try {
    const isStudent = currentRole === "student";

    const [resultsSnap, testsSnap] = await Promise.all([
      isStudent
        ? getDocs(query(collection(db,"results"), where("userId","==",currentUser.uid)))
        : getDocs(collection(db,"results")),
      getDocs(collection(db,"tests"))
    ]);
    if (isStale(token)) return;

    const results = resultsSnap.docs.map(d => ({ id:d.id, ...d.data() }));
    const testNames = {};
    testsSnap.forEach(d => testNames[d.id] = d.data().title || "Untitled Test");

    results.sort((a,b) => (b.submittedAt?.toMillis?.() || 0) - (a.submittedAt?.toMillis?.() || 0));

    const totalAttempts = results.length;
    const totalAnswered = results.reduce((s,r) => s + (Array.isArray(r.answers) ? r.answers.length : 0), 0);
    const uniqueTests = new Set(results.map(r => r.testId).filter(Boolean)).size;
    const uniqueStudents = new Set(results.map(r => r.userId).filter(Boolean)).size;

    const analytics = {};
    results.forEach(r => {
      const id = r.testId || "unknown";
      if (!analytics[id]) analytics[id] = {
        title: testNames[id] || "Unknown Test",
        attempts: 0, students: new Set(), questionsAnswered: 0
      };
      analytics[id].attempts++;
      if (r.userId) analytics[id].students.add(r.userId);
      analytics[id].questionsAnswered += Array.isArray(r.answers) ? r.answers.length : 0;
    });

    const testList = Object.values(analytics);
    const maxAttempts = Math.max(1, ...testList.map(t => t.attempts));
    const maxStudents = Math.max(1, ...testList.map(t => t.students.size));

    const stats = isStudent ? `
      <div class="stats">
        <div class="stat-card"><h3>${totalAttempts}</h3><p>Tests Attempted</p></div>
        <div class="stat-card"><h3>${uniqueTests}</h3><p>Different Tests</p></div>
        <div class="stat-card"><h3>${totalAnswered}</h3><p>Questions Answered</p></div>
      </div>` : `
      <div class="stats">
        <div class="stat-card"><h3>${totalAttempts}</h3><p>Total Submissions</p></div>
        <div class="stat-card"><h3>${uniqueStudents}</h3><p>Students Participated</p></div>
        <div class="stat-card"><h3>${totalAnswered}</h3><p>Questions Answered</p></div>
        <div class="stat-card"><h3>${uniqueTests}</h3><p>Tests Attempted</p></div>
      </div>`;

    const analyticsHTML = !isStudent ? `
      <div class="panel">
        <h2>Test-wise Analytics</h2>
        ${testList.length ? testList.map(t => `
          <div class="panel">
            <h3>${safe(t.title)}</h3>
            <p>Attempts: ${t.attempts} · Students: ${t.students.size} · Questions: ${t.questionsAnswered}</p>
          </div>`).join("") : "<p>No test activity found.</p>"}
      </div>
      <div class="panel">
        <h2>Test-wise Performance</h2>
        ${testList.length ? testList.map(t => `
          <div style="margin-bottom:22px">
            <h3>${safe(t.title)}</h3>
            <p>Total Attempts: ${t.attempts}</p>
            <div style="background:#e5e7eb;border-radius:8px;height:14px">
              <div style="width:${(t.attempts/maxAttempts)*100}%;background:#2563eb;height:14px;border-radius:8px"></div>
            </div>
            <p>Students Participated: ${t.students.size}</p>
            <div style="background:#e5e7eb;border-radius:8px;height:14px">
              <div style="width:${(t.students.size/maxStudents)*100}%;background:#16a34a;height:14px;border-radius:8px"></div>
            </div>
          </div>`).join("") : "<p>No test data available.</p>"}
      </div>` : "";

    const history = results.length ? results.map(r => `
      <div class="panel">
        <h3>${safe(testNames[r.testId] || "Test")}</h3>
        ${isStudent ? "" : `<p>Student: ${safe(r.studentName || "Unknown")} (${safe(r.userId || "?")})</p>`}
        <p>Questions answered: ${Array.isArray(r.answers) ? r.answers.length : 0}</p>
        <p>Submitted: ${safe(r.submittedAt?.toDate?.().toLocaleString() || "—")}</p>
      </div>`).join("") : "<p>No test submissions found yet.</p>";

    root.innerHTML = `
      <div class="panel">
        <h2>${isStudent ? "My Analytics" : "Platform Analytics"}</h2>
        <p>${isStudent ? "Your practice progress and test history" : "Overall student participation and test activity"}</p>
        ${!isStudent ? `<button class="primary-btn" id="calculate-scores-btn">Calculate Scores</button>` : ""}
      </div>
      ${stats}
      ${analyticsHTML}
      <div class="panel">
        <h2>${isStudent ? "My Test History" : "All Student Submissions"}</h2>
        ${history}
      </div>`;

    const calcBtn = $("calculate-scores-btn");
    if (calcBtn) {
      calcBtn.onclick = async () => {
        calcBtn.disabled = true;
        try { await calculateAndSaveScores(); } finally { calcBtn.disabled = false; }
      };
    }
  } catch (err) {
    if (isStale(token)) return;
    root.innerHTML = `<div class="panel"><h3>Analytics could not load</h3><p>${safe(readableError(err.code) || err.message)}</p></div>`;
  }
}

// ---------- SCORE CALCULATOR (with caching + batch) ----------
async function calculateAndSaveScores(){
  if (!["admin","controller"].includes(currentRole)) {
    toast("Only Admin/Controller can calculate scores."); return;
  }
  try {
    toast("Calculating scores...");
    const resultsSnap = await getDocs(collection(db,"results"));
    const keysCache = {};
    let count = 0;
    const batch = writeBatch(db);

    for (const rd of resultsSnap.docs) {
      const result = rd.data();
      if (!result.testId) continue;

      if (!(result.testId in keysCache)) {
        const kSnap = await getDoc(doc(db,"testKeys",result.testId));
        keysCache[result.testId] = kSnap.exists() ? (kSnap.data().answers || {}) : null;
      }
      const keys = keysCache[result.testId];
      if (!keys) continue;

      let score = 0;
      (result.answers || []).forEach(a => {
        if (Object.prototype.hasOwnProperty.call(keys, a.questionId)
            && Number(keys[a.questionId]) === Number(a.selectedAnswer)) score++;
      });

      batch.set(doc(db,"scores",rd.id), {
        resultId: rd.id,
        userId: result.userId,
        studentName: result.studentName || "Student",
        testId: result.testId,
        score,
        totalQuestions: Object.keys(keys).length,
        calculatedAt: serverTimestamp()
      });
      count++;
      if (count % 400 === 0) { await batch.commit(); }
    }
    if (count % 400 !== 0) await batch.commit();
    toast("Scores calculated: " + count);
    await renderPage("results");
  } catch (err) {
    console.error("Score calc:", err);
    toast("Score error: " + (readableError(err.code) || err.message));
  }
}

// ---------- LEADERBOARD ----------
async function renderLeaderboard(root, token){
  root.innerHTML = `<div class="panel"><div class="loading">Loading scores...</div></div>`;
  try {
    const [scoresSnap, testsSnap] = await Promise.all([
      getDocs(collection(db,"scores")),
      getDocs(collection(db,"tests"))
    ]);
    if (isStale(token)) return;

    const testNames = {};
    testsSnap.forEach(d => testNames[d.id] = d.data().title || "Untitled Test");

    const allScores = scoresSnap.docs.map(d => ({ id:d.id, ...d.data() }));

    // Dedupe: best score per student per test
    const best = new Map();
    allScores.forEach(s => {
      const key = (s.testId || "unknown") + "|" + s.userId;
      const prev = best.get(key);
      if (!prev || (Number(s.score)||0) > (Number(prev.score)||0)) best.set(key, s);
    });

    const grouped = {};
    Array.from(best.values()).forEach(s => {
      const id = s.testId || "unknown";
      (grouped[id] = grouped[id] || []).push(s);
    });
    Object.values(grouped).forEach(list => list.sort((a,b) => (Number(b.score)||0) - (Number(a.score)||0)));

    if (!allScores.length) {
      root.innerHTML = `<div class="empty-state">No scores available yet. Ask Admin to calculate scores.</div>`;
      return;
    }

    const podiumHTML = list => {
      const medals = ["🥇","🥈","🥉"];
      const labels = ["1st Place","2nd Place","3rd Place"];
      return `<div class="grid-3" style="margin:20px 0">
        ${list.slice(0,3).map((s,i) => `
          <div class="panel podium-card">
            <div class="podium-medal">${medals[i]}</div>
            <h3>${labels[i]}</h3>
            <h3>${safe(s.studentName || "Student")}</h3>
            <strong>${Number(s.score)||0} / ${Number(s.totalQuestions)||0}</strong>
          </div>`).join("")}
      </div>`;
    };

    root.innerHTML = `
      <div class="panel">
        <h2>🏆 Student Leaderboard</h2>
        <p>Best score per student shown.</p>
        ${Object.entries(grouped).map(([testId, list]) => `
          <div class="panel">
            <h3>${safe(testNames[testId] || "Unknown Test")}</h3>
            ${podiumHTML(list)}
            <div class="table-wrap">
              <table>
                <thead><tr><th>Rank</th><th>Student</th><th>Score</th></tr></thead>
                <tbody>
                  ${list.map((s,i) => `
                    <tr>
                      <td>${i+1}</td>
                      <td>${safe(s.studentName || "Student")}</td>
                      <td>${Number(s.score)||0} / ${Number(s.totalQuestions)||0}</td>
                    </tr>`).join("")}
                </tbody>
              </table>
            </div>
          </div>`).join("")}
      </div>`;
  } catch (err) {
    if (isStale(token)) return;
    root.innerHTML = `<div class="panel"><h3>Leaderboard could not load</h3><p>${safe(readableError(err.code) || err.message)}</p></div>`;
  }
}

// ---------- PDF LIBRARY ----------
async function renderPdfLibrary(root, token){
  const isAdmin = ["admin","controller"].includes(currentRole);
  root.innerHTML = `<div class="panel"><div class="loading">Loading PDFs...</div></div>`;

  try {
    let students = [];
    let pdfs = [];

    if (isAdmin) {
      const [usersSnap, pdfSnap] = await Promise.all([
        getDocs(collection(db,"users")),
        getDocs(collection(db,"pdfLibrary"))
      ]);
      students = usersSnap.docs
        .filter(d => d.data().role === "student")
        .map(d => ({ uid:d.id, name: d.data().name || d.data().displayName || "Student", email: d.data().email || "" }));
      pdfs = pdfSnap.docs.map(d => ({ id:d.id, ...d.data() }));
    } else {
      const [allSnap, accessSnap] = await Promise.all([
        getDocs(query(collection(db,"pdfLibrary"), where("accessType","==","all"))),
        getDocs(query(collection(db,"pdfAccess"), where("userId","==",currentUser.uid)))
      ]);
      pdfs = allSnap.docs.map(d => ({ id:d.id, ...d.data() }));

      const specific = await Promise.all(accessSnap.docs.map(async a => {
        const pdfId = a.data().pdfId;
        if (!pdfId) return null;
        const ps = await getDoc(doc(db,"pdfLibrary",pdfId));
        return ps.exists() ? { id:ps.id, ...ps.data() } : null;
      }));
      specific.filter(Boolean).forEach(p => pdfs.push(p));
    }
    if (isStale(token)) return;

    const uniquePdfs = [...new Map(pdfs.map(p => [p.id, p])).values()];

    root.innerHTML = `
      <div class="panel">
        <h2>📚 PDF Library</h2>
        ${isAdmin ? `
          <h3>➕ Add New PDF</h3>
          <form id="pdf-add-form" class="data-form">
            <label>PDF Title</label><input id="pdf-title" required>
            <label>Description</label><textarea id="pdf-description"></textarea>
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
                  <input type="checkbox" name="pdf-student" value="${safe(s.uid)}">
                  ${safe(s.name)} (${safe(s.email)})
                </label>`).join("")}
            </div>
            <button class="primary-btn" type="submit">Save PDF</button>
          </form>
        ` : ""}
        <h3>Available PDFs</h3>
        <div id="pdf-items">
          ${uniquePdfs.length ? uniquePdfs.map(pdf => `
            <div class="panel">
              <h3>${safe(pdf.title || "Untitled PDF")}</h3>
              <p>${safe(pdf.description || "")}</p>
              <a class="external-link" href="${safe(pdf.driveUrl || "#")}"
                 target="_blank" rel="noopener noreferrer">📄 Open PDF</a>
              ${isAdmin ? `
                <p style="margin-top:10px">Access: ${
                  pdf.accessType === "all" ? "All Students" : "Selected Students"}</p>
                <div class="btn-row">
                  <button class="primary-btn" data-edit-pdf="${safe(pdf.id)}">✏️ Manage Access</button>
                  <button class="danger-btn" data-delete-pdf="${safe(pdf.id)}">🗑️ Delete</button>
                </div>
                <div id="edit-pdf-${safe(pdf.id)}" class="panel hidden">
                  <form class="data-form" data-edit-form="${safe(pdf.id)}">
                    <label>PDF Title</label>
                    <input name="title" value="${safe(pdf.title||"")}" required>
                    <label>Description</label>
                    <textarea name="description">${safe(pdf.description||"")}</textarea>
                    <label>Google Drive Link</label>
                    <input name="driveUrl" type="url" value="${safe(pdf.driveUrl||"")}" required>
                    <label>Access Type</label>
                    <select name="accessType">
                      <option value="all" ${pdf.accessType==="all"?"selected":""}>All Students</option>
                      <option value="selected" ${pdf.accessType==="selected"?"selected":""}>Selected Students</option>
                    </select>
                    <div class="student-edit-list ${pdf.accessType==="selected"?"":"hidden"}">
                      <h4>Select Students</h4>
                      ${students.map(s => `
                        <label style="display:block;margin:10px 0">
                          <input type="checkbox" name="edit-student" value="${safe(s.uid)}">
                          ${safe(s.name)} (${safe(s.email)})
                        </label>`).join("")}
                    </div>
                    <button class="primary-btn" type="submit">Save Changes</button>
                  </form>
                </div>
              ` : ""}
            </div>`).join("") : "<p>No PDFs available yet.</p>"}
        </div>
      </div>`;

    if (!isAdmin) return;

    const driveRe = /^https:\/\/(drive|docs)\.google\.com\//i;

    // ADD
    const addForm = $("pdf-add-form");
    const accessSel = $("pdf-access-type");
    const studentBox = $("pdf-student-list");
    accessSel.onchange = () => studentBox.classList.toggle("hidden", accessSel.value !== "selected");

    addForm.onsubmit = async e => {
      e.preventDefault();
      const driveUrl = $("pdf-drive-url").value.trim();
      if (!driveRe.test(driveUrl)) { toast("Enter a valid Google Drive link."); return; }
      const selected = [...addForm.querySelectorAll('input[name="pdf-student"]:checked')].map(x => x.value);
      if (accessSel.value === "selected" && !selected.length) { toast("Select at least one student."); return; }

      try {
        const ref = await addDoc(collection(db,"pdfLibrary"), {
          title: $("pdf-title").value.trim(),
          description: $("pdf-description").value.trim(),
          driveUrl,
          accessType: accessSel.value,
          createdBy: currentUser.uid,
          createdAt: serverTimestamp()
        });
        if (selected.length) {
          const batch = writeBatch(db);
          selected.forEach(uid => batch.set(doc(db,"pdfAccess",ref.id + "_" + uid), {
            pdfId: ref.id, userId: uid,
            grantedBy: currentUser.uid, grantedAt: serverTimestamp()
          }));
          await batch.commit();
        }
        toast("PDF added");
        await renderPdfLibrary(root, ++renderToken);
      } catch (err) { toast(readableError(err.code) || err.message); }
    };

    // EDIT toggle
    root.querySelectorAll("[data-edit-pdf]").forEach(btn => {
      btn.onclick = async () => {
        const pdfId = btn.dataset.editPdf;
        const panel = $("edit-pdf-" + pdfId);
        const hidden = panel.classList.toggle("hidden");
        if (hidden || panel.dataset.loaded === "yes") return;
        try {
          const accessSnap = await getDocs(query(collection(db,"pdfAccess"), where("pdfId","==",pdfId)));
          const uids = accessSnap.docs.map(d => d.data().userId);
          panel.querySelectorAll('input[name="edit-student"]').forEach(inp => inp.checked = uids.includes(inp.value));
          panel.dataset.loaded = "yes";
        } catch (err) { toast(readableError(err.code) || err.message); }
      };
    });

    // EDIT save
    root.querySelectorAll("[data-edit-form]").forEach(form => {
      const select = form.querySelector('[name="accessType"]');
      const list = form.querySelector(".student-edit-list");
      select.onchange = () => list.classList.toggle("hidden", select.value !== "selected");

      form.onsubmit = async e => {
        e.preventDefault();
        const pdfId = form.dataset.editForm;
        const driveUrl = form.querySelector('[name="driveUrl"]').value.trim();
        if (!driveRe.test(driveUrl)) { toast("Invalid Google Drive link."); return; }
        const selected = [...form.querySelectorAll('input[name="edit-student"]:checked')].map(x => x.value);
        if (select.value === "selected" && !selected.length) { toast("Select at least one student."); return; }

        const saveBtn = form.querySelector('button[type="submit"]');
        saveBtn.disabled = true;
        try {
          await setDoc(doc(db,"pdfLibrary",pdfId), {
            title: form.querySelector('[name="title"]').value.trim(),
            description: form.querySelector('[name="description"]').value.trim(),
            driveUrl,
            accessType: select.value,
            updatedAt: serverTimestamp()
          }, { merge: true });

          const old = await getDocs(query(collection(db,"pdfAccess"), where("pdfId","==",pdfId)));
          const batch = writeBatch(db);
          old.forEach(d => batch.delete(d.ref));
          if (select.value === "selected") {
            selected.forEach(uid => batch.set(doc(db,"pdfAccess",pdfId + "_" + uid), {
              pdfId, userId: uid,
              grantedBy: currentUser.uid, grantedAt: serverTimestamp()
            }));
          }
          await batch.commit();
          toast("PDF updated");
          await renderPdfLibrary(root, ++renderToken);
        } catch (err) {
          saveBtn.disabled = false;
          toast(readableError(err.code) || err.message);
        }
      };
    });

    // DELETE
    root.querySelectorAll("[data-delete-pdf]").forEach(btn => {
      btn.onclick = async () => {
        if (!confirm("Delete this PDF and all access?")) return;
        btn.disabled = true;
        try {
          const pdfId = btn.dataset.deletePdf;
          const access = await getDocs(query(collection(db,"pdfAccess"), where("pdfId","==",pdfId)));
          const batch = writeBatch(db);
          access.forEach(d => batch.delete(d.ref));
          batch.delete(doc(db,"pdfLibrary",pdfId));
          await batch.commit();
          toast("PDF deleted");
          await renderPdfLibrary(root, ++renderToken);
        } catch (err) {
          btn.disabled = false;
          toast(readableError(err.code) || err.message);
        }
      };
    });
  } catch (err) {
    if (isStale(token)) return;
    root.innerHTML = `<div class="panel"><h3>PDF Library Error</h3><p>${safe(readableError(err.code) || err.message)}</p></div>`;
  }
}

// ---------- USERS (CONTROLLER ONLY) ----------
async function renderUsers(root, role, token){
  if (currentRole !== "controller") {
    root.innerHTML = '<div class="empty-state">Only the Controller can manage user roles.</div>';
    return;
  }
  root.innerHTML = `
    <div class="panel">
      <h3>${role === "admin" ? "Admin accounts" : "Student accounts"}</h3>
      <p>Accounts listed from the users collection. Role changes must be done via Firestore Console or Cloud Function.</p>
      <div id="user-list"><div class="loading">Loading...</div></div>
    </div>`;
  try {
    const snap = await getDocs(collection(db,"users"));
    if (isStale(token)) return;
    const users = snap.docs.map(d => ({ id:d.id, ...d.data() })).filter(u => u.role === role);
    $("user-list").innerHTML = users.length
      ? `<div class="table-wrap"><table>
          <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Joined</th></tr></thead>
          <tbody>${users.map(u => `<tr>
            <td>${safe(u.name)}</td>
            <td>${safe(u.email)}</td>
            <td>${safe(u.role)}</td>
            <td>${safe(u.createdAt?.toDate?.().toLocaleDateString() || "—")}</td>
          </tr>`).join("")}</tbody></table></div>`
      : '<div class="empty-state">No accounts found in this role.</div>';
  } catch (err) {
    if (isStale(token)) return;
    $("user-list").textContent = "Unable to load accounts: " + (readableError(err.code) || err.message);
  }
}