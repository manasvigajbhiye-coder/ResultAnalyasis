/* global firebase */

const firebaseConfig = {
  apiKey: "AIzaSyCoRN9upOB-_16foNwQEGAjyU2en0MxECA",
  authDomain: "result-analyzer-441c8.firebaseapp.com",
  projectId: "result-analyzer-441c8",
  storageBucket: "result-analyzer-441c8.firebasestorage.app",
  messagingSenderId: "1088389493596",
  appId: "1:1088389493596:web:32d344d7d7f31262924799",
  measurementId: "G-3FGRE45P6K"
};

// Initialize Firebase context if no active process tree is tracking it
if (!firebase.apps.length) {
    firebase.initializeApp(firebaseConfig);
}
const auth = firebase.auth();
const db = firebase.firestore();

// 1. Processing the Sign In Routine
document.getElementById('loginBtn').addEventListener('click', () => {
    const email = document.getElementById('authEmail').value.trim();
    const password = document.getElementById('authPassword').value;

    if (!email || !password) {
        alert("Please complete all security credential inputs.");
        return;
    }

    auth.signInWithEmailAndPassword(email, password)
        .then(() => {
            window.location.href = "index.html";
        })
        .catch(err => {
            alert("Authentication Failed: " + err.message);
        });
});

// 2. Processing Account Creation & Role Provisions
document.getElementById('registerBtn').addEventListener('click', () => {
    const email = document.getElementById('authEmail').value.trim();
    const password = document.getElementById('authPassword').value;
    const role = document.getElementById('userRole').value;

    if (!email || !password) {
        alert("Please specify authorization credentials for account provisions.");
        return;
    }

    auth.createUserWithEmailAndPassword(email, password)
        .then((userCredential) => {
            // Write authorization metrics down into a secure relational collection document node
            return db.collection("users").doc(userCredential.user.uid).set({
                email: email,
                role: role,
                createdAt: firebase.firestore.FieldValue.serverTimestamp()
            });
        })
        .then(() => {
            window.location.href = "index.html";
        })
        .catch(err => {
            alert("Registration Refused: " + err.message);
        });
});