import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";

import { getAuth } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";

import { getFirestore } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

// For Firebase JS SDK v7.20.0 and later, measurementId is optional
const firebaseConfig = {
  apiKey: "AIzaSyAf7qa1QM2LJLOgNX3PVmMmooDHh5oyZ6s",
  authDomain: "toppertrack-bd3bf.firebaseapp.com",
  projectId: "toppertrack-bd3bf",
  storageBucket: "toppertrack-bd3bf.firebasestorage.app",
  messagingSenderId: "645594827152",
  appId: "1:645594827152:web:2682ed55c80ab3bd890b15",
  measurementId: "G-2CE54GSFTB"
};

const app = initializeApp(firebaseConfig);

export const auth = getAuth(app);
export const db = getFirestore(app);