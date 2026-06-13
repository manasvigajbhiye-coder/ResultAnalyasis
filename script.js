/* global Chart, html2canvas, firebase */

const firebaseConfig = {
  apiKey: "AIzaSyCoRN9upOB-_16foNwQEGAjyU2en0MxECA",
  authDomain: "result-analyzer-441c8.firebaseapp.com",
  projectId: "result-analyzer-441c8",
  storageBucket: "result-analyzer-441c8.firebasestorage.app",
  messagingSenderId: "1088389493596",
  appId: "1:1088389493596:web:32d344d7d7f31262924799",
  measurementId: "G-3FGRE45P6K"
};

// Initialize active Firebase processes securely
if (!firebase.apps.length) {
    firebase.initializeApp(firebaseConfig);
}
const auth = firebase.auth();
const db = firebase.firestore();

let currentUser = null;
let databaseProfiles = {}; 
let selectedStudentId = ""; 
let activeChartMode = 'exam'; 
let chartInstance = null;
let autoSaveTimeout = null;
let holdsPendingOfflineChanges = false;
let userRole = "student"; // Security fallback provision

const DEFAULT_SUBJECTS = { "Mathematics": 0, "Science": 0, "English": 0 };

// Wire Up Academic Scope Event Triggers
document.getElementById('semesterSelector').addEventListener('change', () => { loadActiveStudentDataProfile(); });
document.getElementById('examSelector').addEventListener('change', () => { loadActiveStudentDataProfile(); });

// Secure Session State Router with RBAC Validation Guards
auth.onAuthStateChanged(user => {
    if (user) {
        currentUser = user;
        document.getElementById('userDisplay').textContent = user.email;
        
        // Fetch Security Access Credentials Document Node
        db.collection("users").doc(user.uid).get()
            .then(userDoc => {
                if(userDoc.exists) {
                    userRole = userDoc.data().role || "student";
                }
                
                // Enforce RBAC Layout Adjustments if student profile is detected
                if(userRole === "student") {
                    document.getElementById('adminStudentForm').style.display = "none";
                    document.getElementById('batchImportDropzone').style.display = "none";
                    document.getElementById('adminSubjectBox').style.display = "none";
                    setTimeout(() => {
                        updateCloudStatusElement("ready", "Student Portal (Read-Only)");
                    }, 1500);
                }
                fetchMasterDirectory();
            }).catch(() => {
                fetchMasterDirectory(); // Fallback interface discovery mapping
            });
    } else {
        window.location.href = "login.html";
    }
});

function fetchMasterDirectory() {
    updateCloudStatusElement("syncing", "Syncing workspace...");
    const localBackup = localStorage.getItem(`quantum_suite_${currentUser.uid}`);
    if (localBackup) {
        databaseProfiles = JSON.parse(localBackup);
        populateProfileSelectorDropdown();
    }

    db.collection("analyticsData").doc(currentUser.uid).get()
        .then(doc => {
            if (doc.exists) {
                databaseProfiles = doc.data().profiles || {};
                localStorage.setItem(`quantum_suite_${currentUser.uid}`, JSON.stringify(databaseProfiles));
            }
            populateProfileSelectorDropdown();
            if(userRole !== "student") updateCloudStatusElement("ready", "Cloud Database Synced");
        }).catch(err => {
            console.warn("Falling back to local cache data lines.", err);
            updateCloudStatusElement("offline", "Offline Mode Active");
        });
}

function populateProfileSelectorDropdown() {
    const selector = document.getElementById('studentProfileSelector');
    const savedId = selectedStudentId;
    selector.innerHTML = '<option value="" disabled selected>Select a student...</option>';
    
    Object.keys(databaseProfiles).forEach(id => {
        const op = document.createElement('option');
        op.value = id;
        op.textContent = `${databaseProfiles[id].studentName} (${databaseProfiles[id].rollNumber || 'N/A'})`;
        selector.appendChild(op);
    });

    if(savedId && databaseProfiles[savedId]) {
        selectedStudentId = savedId;
        selector.value = savedId;
        toggleSidebarPanelState(true);
        loadActiveStudentDataProfile();
    } else {
        toggleSidebarPanelState(false);
        resetPerformanceDashboardUI();
    }
}

function toggleSidebarPanelState(active) {
    const section = document.getElementById('academicContextSection');
    if(active) section.classList.remove('disabled-state');
    else section.classList.add('disabled-state');
}

// Student Registry Creator Logic
document.getElementById('createStudentBtn').addEventListener('click', function() {
    if(userRole === "student") return;
    const name = document.getElementById('newStudentName').value.trim();
    const roll = document.getElementById('newStudentRoll').value.trim();
    const branch = document.getElementById('newStudentBranch').value.trim();
    
    if(!name || !roll) { alert("Name and Roll Number required parameters."); return; }

    const id = "stud_" + Date.now(); 
    databaseProfiles[id] = {
        studentName: name,
        rollNumber: roll,
        branch: branch,
        academicHistory: {} 
    };

    selectedStudentId = id;
    document.getElementById('newStudentName').value = '';
    document.getElementById('newStudentRoll').value = '';
    document.getElementById('newStudentBranch').value = '';
    
    persistMasterProfilesToCloud(true);
});

function getContextDataPath() {
    const sem = document.getElementById('semesterSelector').value;
    const exam = document.getElementById('examSelector').value;
    
    if (!databaseProfiles[selectedStudentId].academicHistory) {
        databaseProfiles[selectedStudentId].academicHistory = {};
    }
    if (!databaseProfiles[selectedStudentId].academicHistory[sem]) {
        databaseProfiles[selectedStudentId].academicHistory[sem] = {};
    }
    if (!databaseProfiles[selectedStudentId].academicHistory[sem][exam]) {
        databaseProfiles[selectedStudentId].academicHistory[sem][exam] = JSON.parse(JSON.stringify(DEFAULT_SUBJECTS));
    }
    return databaseProfiles[selectedStudentId].academicHistory[sem][exam];
}

function loadActiveStudentDataProfile() {
    const profile = databaseProfiles[selectedStudentId];
    if(!profile) return;

    document.getElementById('workspaceTitle').textContent = `${profile.studentName} - Dashboard`;
    document.getElementById('workspaceMeta').textContent = `ID Roll: ${profile.rollNumber || 'N/A'} | Class Branch: ${profile.branch || 'N/A'}`;

    const activeScores = getContextDataPath();
    const container = document.getElementById('dynamicSubjectsContainer');
    container.innerHTML = '';

    const isEditable = (userRole !== "student");

    Object.keys(activeScores).forEach((subject) => {
        const row = document.createElement('div');
        row.className = 'subject-row';
        row.innerHTML = `
            <label title="${subject}">${subject}</label>
            <input type="number" class="subject-mark-input" data-subject="${subject}" min="0" max="100" value="${activeScores[subject]}" ${isEditable ? '' : 'disabled'}>
            <button type="button" class="remove-btn" onclick="removeSubjectNode('${subject}')" ${isEditable ? '' : 'style="display:none;"'}>×</button>
        `;
        container.appendChild(row);
    });

    if (isEditable) {
        document.querySelectorAll('.subject-mark-input').forEach(input => {
            input.addEventListener('input', () => {
                triggerAnalysisPipeline();
                triggerDebouncedAutoSave();
            });
        });
    }

    triggerAnalysisPipeline();
}

document.getElementById('addSubjectBtn').addEventListener('click', function() {
    if(userRole === "student") return;
    const inputField = document.getElementById('newSubjectNameInput');
    const subName = inputField.value.trim();
    const activeScores = getContextDataPath();
    
    if(subName && profileSelectedActive()) {
        if(activeScores[subName] !== undefined) { alert("Subject already mapped."); return; }
        activeScores[subName] = 0;
        inputField.value = '';
        loadActiveStudentDataProfile();
        triggerDebouncedAutoSave();
    }
});

window.removeSubjectNode = function(subjectName) {
    if(userRole === "student") return;
    const activeScores = getContextDataPath();
    if(Object.keys(activeScores).length <= 1) { alert("At least one tracking dimension required."); return; }
    delete activeScores[subjectName];
    loadActiveStudentDataProfile();
    triggerDebouncedAutoSave();
};

function profileSelectedActive() { return selectedStudentId && databaseProfiles[selectedStudentId]; }

// Core Data Science Analytics Engine Pipeline
function triggerAnalysisPipeline() {
    if(!profileSelectedActive()) return;
    
    const inputs = document.querySelectorAll('.subject-mark-input');
    const activeScores = getContextDataPath();
    
    let totalScore = 0;
    let subjectCount = 0;
    let peakVal = -1, peakName = "-";
    let floorVal = 101, floorName = "-";
    const weakSubjects = [];

    inputs.forEach(input => {
        const subName = input.getAttribute('data-subject');
        let val = parseFloat(input.value);
        if (isNaN(val) || val < 0) val = 0;
        if (val > 100) val = 100;

        activeScores[subName] = val;
        totalScore += val;
        subjectCount++;

        if(val > peakVal) { peakVal = val; peakName = subName; }
        if(val < floorVal) { floorVal = val; floorName = subName; }
        if(val < 60) { weakSubjects.push(subName); }
    });

    const maxPossible = subjectCount * 100;
    const avgPercentage = maxPossible > 0 ? (totalScore / maxPossible) * 100 : 0;
    const cgpa = (avgPercentage / 9.5).toFixed(2); 
    const passStatus = avgPercentage >= 40 ? "PASS" : "FAIL";

    document.getElementById('totalDisplay').textContent = `${totalScore} / ${maxPossible}`;
    document.getElementById('percentageDisplay').textContent = `${avgPercentage.toFixed(1)}% (CGPA: ${cgpa})`;
    document.getElementById('gradeDisplay').textContent = `${passStatus} (${getPerformanceRating(avgPercentage)})`;
    document.getElementById('highestDisplay').textContent = subjectCount > 0 ? `${peakName} (${peakVal}%)` : '-';
    document.getElementById('lowestDisplay').textContent = subjectCount > 0 ? `${floorName} (${floorVal}%)` : '-';

    document.getElementById('weakSubjectsDisplay').textContent = weakSubjects.length > 0 ? weakSubjects.join(', ') : 'None';
    
    // Process recommendations along with Predictive Risk/Difficulty modeling
    generateStrategicAndPredictiveModels(avgPercentage, weakSubjects, subjectCount);
    calculateCrossSemesterTrends();
    renderInteractiveGraphicsDeck();
}

function getPerformanceRating(pct) {
    if (pct >= 90) return 'A+'; if (pct >= 80) return 'A';
    if (pct >= 70) return 'B';  if (pct >= 60) return 'C';
    if (pct >= 50) return 'D';  return 'F';
}

function generateStrategicAndPredictiveModels(avgPercentage, weakSubjects, subjectCount) {
    const el = document.getElementById('suggestionDisplay');
    if(!el) return;

    let baseText = "Maintain active study timeline parameters to secure equilibrium.";
    if (weakSubjects.length > 0) {
        baseText = `Prioritize immediate structural baseline corrections across fields: ${weakSubjects.join(', ')}. Dedicate 45 minutes daily to isolating error profiles.`;
    } else if (avgPercentage >= 85) {
        baseText = "Outstanding concept hold. Engage with peer instruction or complex synthesis challenges to optimize performance.";
    }

    // --- Algorithmic Difficulty & Academic Risk Predictor Framework ---
    let riskFactor = "Low Risk Stability";
    let strategicIndicatorColor = "var(--neon-emerald)";
    let difficultyPrediction = "Standard / Moderate Curve Profiles Expected";

    if (avgPercentage < 50) {
        riskFactor = "CRITICAL PERFORMANCE RISK";
        strategicIndicatorColor = "var(--neon-danger)";
        difficultyPrediction = "High Risk: Remedial Topic Scoping Recommended";
    } else if (avgPercentage < 65) {
        riskFactor = "Elevated Caution Profile";
        strategicIndicatorColor = "var(--neon-warning)";
        difficultyPrediction = "Elevated Structural Difficulty Imminent";
    } else if (weakSubjects.length > 1) {
        riskFactor = "Asymmetric Field Volatility";
        strategicIndicatorColor = "var(--neon-purple)";
        difficultyPrediction = "Unbalanced Core: Significant Disparity Found Across Technical Dimensions";
    }

    el.innerHTML = `<div>${baseText}</div>
    <div style="margin-top: 0.75rem; padding: 0.5rem; background: rgba(0,0,0,0.2); border-radius: 8px; border-left: 4px solid ${strategicIndicatorColor};">
        <span style="color: ${strategicIndicatorColor}; font-weight: bold; font-size: 0.85rem;">⚠️ FORECAST PROFILE: ${riskFactor}</span>
        <p style="margin: 0.2rem 0 0 0; font-size: 0.8rem; color: var(--text-secondary);"><strong>Predictive Next-Exam Curve:</strong> ${difficultyPrediction}</p>
    </div>`;
}

function calculateCrossSemesterTrends() {
    const profile = databaseProfiles[selectedStudentId];
    const trendEl = document.getElementById('trendDisplay');
    const semesters = ["Semester 1", "Semester 2", "Semester 3", "Semester 4"];
    const timelineAverages = [];

    semesters.forEach(sem => {
        if (profile.academicHistory && profile.academicHistory[sem]) {
            let semSum = 0, semCount = 0;
            Object.keys(profile.academicHistory[sem]).forEach(exam => {
                const subjects = profile.academicHistory[sem][exam];
                Object.keys(subjects).forEach(sub => {
                    semSum += subjects[sub];
                    semCount++;
                });
            });
            if (semCount > 0) timelineAverages.push(semSum / semCount);
        }
    });

    if (timelineAverages.length < 2) {
        trendEl.textContent = "Data Insufficient";
        trendEl.style.color = "var(--text-secondary)";
        return;
    }

    const last = timelineAverages[timelineAverages.length - 1];
    const prev = timelineAverages[timelineAverages.length - 2];
    const variance = last - prev;

    if (variance > 1.5) {
        trendEl.textContent = `📈 Improving (+${variance.toFixed(1)}%)`;
        trendEl.style.color = "var(--neon-emerald)";
    } else if (variance < -1.5) {
        trendEl.textContent = `📉 Declining (${variance.toFixed(1)}%)`;
        trendEl.style.color = "var(--neon-danger)";
    } else {
        trendEl.textContent = "Stable Equilibrium";
        trendEl.style.color = "var(--neon-blue)";
    }
}

// Target Vector Progress Forecast Processor
document.getElementById('calcTargetBtn').addEventListener('click', function() {
    if(!profileSelectedActive()) return;
    const targetInput = parseFloat(document.getElementById('targetPercentageInput').value);
    const forecastDisplay = document.getElementById('targetForecastDisplay');

    if (isNaN(targetInput) || targetInput < 1 || targetInput > 100) {
        forecastDisplay.textContent = "Specify clean parameters (1-100).";
        return;
    }

    const inputs = document.querySelectorAll('.subject-mark-input');
    let currentSum = 0, count = 0;
    inputs.forEach(i => { currentSum += parseFloat(i.value) || 0; count++; });

    const currentAvg = count > 0 ? currentSum / count : 0;
    const requiredTotalPoints = targetInput * count;
    const deficitPoints = requiredTotalPoints - currentSum;

    if (deficitPoints <= 0) {
        forecastDisplay.textContent = `Target maintained! Current trajectory exceeds baseline goals by ${(currentAvg - targetInput).toFixed(1)}%.`;
        forecastDisplay.style.color = "var(--neon-emerald)";
    } else {
        const adjustmentPerNode = deficitPoints / count;
        if (adjustmentPerNode + currentAvg > 100) {
            forecastDisplay.textContent = `Statistically improbable. Requires an individual subject boost exceeding 100%.`;
            forecastDisplay.style.color = "var(--neon-danger)";
        } else {
            forecastDisplay.textContent = `To lock in ${targetInput}%, scale up each tracking subject node by an average of +${adjustmentPerNode.toFixed(1)} marks.`;
            forecastDisplay.style.color = "var(--neon-warning)";
        }
    }

    // Dynamic Goal Completion Gauge Alignment Engine
    let goalAlignment = (currentAvg / targetInput) * 100;
    if (goalAlignment > 100) goalAlignment = 100;
    if (goalAlignment < 0 || isNaN(goalAlignment)) goalAlignment = 0;

    document.getElementById('goalProgressBar').style.width = `${goalAlignment}%`;
    document.getElementById('goalProgressPct').textContent = `Goal Alignment: ${goalAlignment.toFixed(0)}% Connected`;
});

// High-Fidelity Mixed Dataset Visual Chart Matrix
function renderInteractiveGraphicsDeck() {
    const canvas = document.getElementById('analyticsChart');
    if(!canvas) return;
    const ctx = canvas.getContext('2d');
    if(chartInstance) chartInstance.destroy();

    const profile = databaseProfiles[selectedStudentId];

    if (activeChartMode === 'exam') {
        const activeScores = getContextDataPath();
        const labels = Object.keys(activeScores);
        const studentData = Object.values(activeScores);
        
        // Calculate Global Registry Class Averages across context coordinates
        const sem = document.getElementById('semesterSelector').value;
        const exam = document.getElementById('examSelector').value;
        const classAverages = labels.map(subject => {
            let sum = 0, count = 0;
            Object.keys(databaseProfiles).forEach(id => {
                const history = databaseProfiles[id].academicHistory;
                if(history && history[sem] && history[sem][exam] && history[sem][exam][subject] !== undefined) {
                    sum += history[sem][exam][subject];
                    count++;
                }
            });
            return count > 0 ? Math.round(sum / count) : 0;
        });

        chartInstance = new Chart(ctx, {
            type: 'bar',
            data: {
                labels: labels,
                datasets: [
                    {
                        label: `${profile.studentName}'s Marks (%)`,
                        data: studentData,
                        backgroundColor: '#38bdf8',
                        borderRadius: 8,
                        order: 2
                    },
                    {
                        label: 'Global Registry Class Average (%)',
                        data: classAverages,
                        borderColor: '#f43f5e',
                        borderWidth: 3,
                        pointBackgroundColor: '#f43f5e',
                        type: 'line',
                        fill: false,
                        order: 1
                    }
                ]
            },
            options: { 
                responsive: true, 
                maintainAspectRatio: false, 
                scales: { y: { min: 0, max: 100, ticks: { color: '#94a3b8' } }, x: { ticks: { color: '#94a3b8' } } },
                plugins: { legend: { labels: { color: '#f8fafc' } } }
            }
        });
    } else {
        const semesters = ["Semester 1", "Semester 2", "Semester 3", "Semester 4"];
        const semesterDataPoints = [0, 0, 0, 0];

        semesters.forEach((sem, idx) => {
            if (profile.academicHistory && profile.academicHistory[sem]) {
                let sSum = 0, sCount = 0;
                Object.keys(profile.academicHistory[sem]).forEach(ex => {
                    Object.values(profile.academicHistory[sem][ex]).forEach(val => { sSum += val; sCount++; });
                });
                if(sCount > 0) semesterDataPoints[idx] = (sSum / sCount);
            }
        });

        chartInstance = new Chart(ctx, {
            type: 'line',
            data: {
                labels: semesters,
                datasets: [{
                    label: 'Longitudinal Progress Arc (%)',
                    data: semesterDataPoints,
                    borderColor: '#c084fc',
                    backgroundColor: 'rgba(192, 132, 252, 0.1)',
                    tension: 0.3,
                    fill: true
                }]
            },
            options: { 
                responsive: true, 
                maintainAspectRatio: false, 
                scales: { y: { min: 0, max: 100, ticks: { color: '#94a3b8' } }, x: { ticks: { color: '#94a3b8' } } },
                plugins: { legend: { labels: { color: '#f8fafc' } } }
            }
        });
    }
}

document.querySelectorAll('.view-toggle').forEach(btn => {
    btn.addEventListener('click', function() {
        document.querySelectorAll('.view-toggle').forEach(b => b.classList.remove('active'));
        this.classList.add('active');
        activeChartMode = this.getAttribute('data-view');
        document.getElementById('chartTitle').textContent = activeChartMode === 'exam' ? "Current Exam Breakdown Axis" : "Cross-Semester Progress Matrix";
        renderInteractiveGraphicsDeck();
    });
});

// Debounced Cloud Save Middleware
function triggerDebouncedAutoSave() {
    if(userRole === "student") return;
    updateCloudStatusElement("syncing", "Buffering changes...");
    if(currentUser) { localStorage.setItem(`quantum_suite_${currentUser.uid}`, JSON.stringify(databaseProfiles)); }
    clearTimeout(autoSaveTimeout);
    autoSaveTimeout = setTimeout(() => { persistMasterProfilesToCloud(false); }, 1200);
}

function persistMasterProfilesToCloud(rebuildDropdown = false) {
    if(!currentUser || userRole === "student") return;
    if(!navigator.onLine) {
        holdsPendingOfflineChanges = true;
        updateCloudStatusElement("offline", "Changes Buffered Offline 💾");
        if(rebuildDropdown) populateProfileSelectorDropdown();
        return;
    }

    db.collection("analyticsData").doc(currentUser.uid).set({
        profiles: databaseProfiles,
        lastUpdated: firebase.firestore.FieldValue.serverTimestamp()
    })
    .then(() => {
        holdsPendingOfflineChanges = false;
        updateCloudStatusElement("ready", "Cloud Database Synced");
        if(rebuildDropdown) populateProfileSelectorDropdown();
    })
    .catch(err => {
        console.error("AutoSave failure: ", err);
        updateCloudStatusElement("error", "Sync Error");
    });
}

window.addEventListener('online', () => {
    if(holdsPendingOfflineChanges && currentUser && userRole !== "student") { persistMasterProfilesToCloud(true); }
});
window.addEventListener('offline', () => { updateCloudStatusElement("offline", "Working Offline (Cached)"); });

function updateCloudStatusElement(state, message) {
    const el = document.getElementById('cloudStatus');
    if(!el) return; el.textContent = "● " + message; el.className = "status-dot-text " + state;
}

function resetPerformanceDashboardUI() {
    document.getElementById('totalDisplay').textContent = '0 / 0';
    document.getElementById('percentageDisplay').textContent = '0.0%';
    document.getElementById('gradeDisplay').textContent = '-';
    document.getElementById('highestDisplay').textContent = '-';
    document.getElementById('lowestDisplay').textContent = '-';
    document.getElementById('trendDisplay').textContent = '-';
    document.getElementById('goalProgressBar').style.width = '0%';
    document.getElementById('goalProgressPct').textContent = 'Goal Alignment: 0%';
    if(chartInstance) chartInstance.destroy();
}

// Bulk Relational Directory Data Exporters
document.getElementById('downloadCsvBtn').addEventListener('click', function() {
    const studentIds = Object.keys(databaseProfiles);
    if (studentIds.length === 0) { alert("Database empty."); return; }

    let csvContent = "Student Name,Roll Number,Branch,Semester,Exam,Subject,Mark\n";

    studentIds.forEach(id => {
        const p = databaseProfiles[id];
        if (p.academicHistory) {
            Object.keys(p.academicHistory).forEach(sem => {
                Object.keys(p.academicHistory[sem]).forEach(exam => {
                    Object.keys(p.academicHistory[sem][exam]).forEach(sub => {
                        const mark = p.academicHistory[sem][exam][sub];
                        csvContent += `"${p.studentName}","${p.rollNumber || 'N/A'}","${p.branch || 'N/A'}","${sem}","${exam}","${sub}",${mark}\n`;
                    });
                });
            });
        }
    });
    triggerFileDownload(csvContent, "Master_Academic_Directory.csv", "text/csv");
});

document.getElementById('downloadJsonBtn').addEventListener('click', function() {
    if (Object.keys(databaseProfiles).length === 0) { alert("Database empty."); return; }
    triggerFileDownload(JSON.stringify(databaseProfiles, null, 4), "Master_Academic_Database.json", "application/json");
});

function triggerFileDownload(content, filename, type) {
    const blob = new Blob([content], { type: `${type};charset=utf-8;` });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.setAttribute("download", filename);
    link.style.visibility = 'hidden';
    document.body.appendChild(link); link.click(); document.body.removeChild(link);
}

// Drag & Drop File System Interface Importer Engine
const dropzone = document.getElementById('batchImportDropzone');
const bulkFileInput = document.getElementById('bulkFileInput');
dropzone.addEventListener('click', () => { if(userRole !== "student") bulkFileInput.click(); });
dropzone.addEventListener('dragover', (e) => { e.preventDefault(); if(userRole !== "student") dropzone.classList.add('dragover'); });
dropzone.addEventListener('dragleave', () => dropzone.classList.remove('dragover'));
dropzone.addEventListener('drop', (e) => {
    e.preventDefault(); dropzone.classList.remove('dragover');
    if(userRole !== "student" && e.dataTransfer.files.length > 0) processBulkImport(e.dataTransfer.files[0]);
});
bulkFileInput.addEventListener('change', (e) => {
    if(userRole !== "student" && e.target.files.length > 0) processBulkImport(e.target.files[0]);
});

function processBulkImport(file) {
    const reader = new FileReader();
    reader.onload = function(event) {
        try {
            const rawData = JSON.parse(event.target.result);
            Object.keys(rawData).forEach(id => {
                if (rawData[id].studentName) { databaseProfiles[id] = rawData[id]; }
            });
            persistMasterProfilesToCloud(true);
            alert("JSON Academic histories parsed and synced successfully.");
        } catch (e) {
            alert("Verification failed. Standard system structured JSON schemas are required.");
        }
    };
    reader.readAsText(file);
}

document.getElementById('logoutBtn').addEventListener('click', () => {
    if(currentUser) localStorage.removeItem(`quantum_suite_${currentUser.uid}`);
    auth.signOut();
});

// PDF Canvas Reporting Engine Report Card Generation
document.getElementById('downloadPdfBtn').addEventListener('click', function () {
    const reportElement = document.getElementById('reportArea');
    const jsPDF = window.jspdf.jsPDF;

    html2canvas(reportElement, { scale: 2, backgroundColor: '#0f172a', useCORS: true }).then(canvas => {
        const imgData = canvas.toDataURL('image/png');
        const pdf = new jsPDF('p', 'mm', 'a4');
        pdf.setFillColor(15, 23, 42); pdf.rect(0, 0, 210, 297, 'F');

        pdf.setTextColor(248, 250, 252); pdf.setFont("Helvetica", "bold"); pdf.setFontSize(18);
        const name = selectedStudentId ? databaseProfiles[selectedStudentId].studentName : "Academic Report Suite";
        pdf.text(`Academic Performance Report: ${name}`, 10, 15);
        
        pdf.setFontSize(10); pdf.setFont("Helvetica", "normal"); pdf.setTextColor(148, 163, 184);
        pdf.text(`Compiled: ${new Date().toLocaleString()}`, 10, 22);
        pdf.line(10, 25, 200, 25);

        pdf.addImage(imgData, 'PNG', 10, 30, 190, (canvas.height * 190) / canvas.width);
        pdf.save(`${name.replace(/\s+/g, '_')}_Report_Card.pdf`);
    });
});