const TOTAL_QUESTIONS = 2;
const IDLE_RESET = 120000;     // ms of no taps before returning to the welcome screen

// Progress bar: each question is worth 1/TOTAL_QUESTIONS of the bar.
// Making a guess fills this share of that slice; Continue fills the rest.
// Hovering (or pressing) an answer previews the guess jump in a faded "ghost" bar.
const ANSWER_SHARE = 0.5;
const ADVANCE_PAUSE = 850;   // ms to hold the result screen after Continue so the bar + counter can finish


const SKIP_COOLDOWN = 2500;  // ms the Skip button stays locked after a question is skipped (stops rapid-fire skipping)
let skipTimer = null;

const TRACK_URL = "https://script.google.com/macros/s/AKfycby7LzPqfeq_RciwbWbRbim4NeLljaD0KUEaQ67QikYIZ-B03YQ21ac1S_JBCfvwi7km/exec";
let playId = null;

const PARAMS = new URLSearchParams(location.search);
const KIOSK = PARAMS.has("kiosk");            // ?kiosk = shared table tablet: resets itself when idle
const EVENT_TAG = PARAMS.get("e") || "";      // ?e=armory-dec labels which event a play came from
const NO_TRACK = PARAMS.has("notrack") || ["localhost","127.0.0.1",""].includes(location.hostname);

function track(event, data = {}){
    if(!TRACK_URL || NO_TRACK) return;
    try{
        fetch(TRACK_URL, {
            method: "POST",
            mode: "no-cors",
            headers: { "Content-Type": "text/plain" },
            keepalive: true,
            body: JSON.stringify({
                time: new Date().toISOString(),
                playId,
                event,
                ...data,
                ...(EVENT_TAG ? { tag: EVENT_TAG } : {})
            })
        });
    }catch(e){ /* never let tracking break the quiz */ }
}
const content = document.getElementById("content");

let chosenQuestions = [];
let currentQuestion = 0;
let locked = false;

// ---- Helpers ------------------------------------------------------------
const seen = new Set();   // questions already shown this visit (no repeats across "Try again" or Skip)
function freshFrom(topic, exclude = []){
    const pool = questions.filter(q => q.topic === topic && !exclude.includes(q.question));
    const fresh = pool.filter(q => !seen.has(q.question));
    if(fresh.length) return fresh;
    pool.forEach(q => seen.delete(q.question));   // topic exhausted: start over
    return pool;
}

// The finished ticket survives a reload (this tab only) until "Try again"
const STORE_KEY = "wdyt-complete";
function readCompletion(){ try{ const r = JSON.parse(sessionStorage.getItem(STORE_KEY)); return r && r.ts ? r : null; }catch(e){ return null; } }
function saveCompletion(r){ try{ sessionStorage.setItem(STORE_KEY, JSON.stringify(r)); }catch(e){} }
function clearCompletion(){ try{ sessionStorage.removeItem(STORE_KEY); }catch(e){} }

// Live "finished 0:42 ago" counter: a screenshot can't tick
let agoTimer = null;
function stopAgoClock(){ clearInterval(agoTimer); }
function startAgoClock(ts){
    stopAgoClock();
    const el = document.getElementById("completionAgo");
    if(!el) return;
    const p = n => String(n).padStart(2, "0");
    const tick = () => {
        if(!document.body.contains(el)) return stopAgoClock();
        const sec = Math.floor((Date.now() - ts) / 1000), h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60);
        el.textContent = h ? `${h}:${p(m)}:${p(sec % 60)}` : `${m}:${p(sec % 60)}`;
    };
    tick();
    agoTimer = setInterval(tick, 1000);
}

// After each screen change, move focus to the new heading so screen readers announce it
let firstRender = true;
function focusScreen(){
    if(firstRender){ firstRender = false; return; }
    const t = content.querySelector("[data-focus]");
    if(t){ t.setAttribute("tabindex", "-1"); t.focus({ preventScroll: true }); }
}
function showProgress(v){ document.querySelector(".progress-row").hidden = !v; }

// ---- Links & resources (edit here) -------------------------------------
const CONTACT_URL = "https://www.contactsyracuse.org/";
const OCSPC_URL   = "https://www.ocspc.org/";
const URL_211 = "https://www.211cny.com/";
const URL_988 = "https://www.988lifeline.org/";

// Shown inside the single accordion on the completion screen, in this order.
// color = base color for each row (used as a light tinted background).
const RESOURCES = [
    {
        name: "988 Suicide & Crisis Lifeline",
        desc: "Call or text 988, anytime. For distress, crisis, or worry about someone.",
        url: URL_988,
        color: "#0278a0"
    },
    {
        name: "211 CNY",
        desc: "Connects you to any community resource: housing, food, health, and more.",
        url: URL_211,
        color: "#FFBA00"
    },
    {
        name: "Contact Community Services",
        desc: "Crisis hotline, counseling, and trainings in Central New York.",
        url: CONTACT_URL,
        color: "#67B235"
    },
    {
        name: "Onondaga County Suicide Prevention Coalition",
        desc: "Local events, trainings, and prevention resources.",
        url: OCSPC_URL,
        color: "#582d89"
    }
].filter(r => r.url);   // a row with no URL yet is skipped

// One-tap call/text buttons (shown at the top of the resources accordion)
function quickActionsHTML(){
    return `<div class="quick-actions">
        <a class="qa qa-988" href="tel:988">Call 988</a>
        <a class="qa qa-988" href="sms:988">Text 988</a>
        <a class="qa qa-211" href="tel:211">Call 211</a>
    </div>`;
}

function resourceListHTML(){
    return RESOURCES.map(r => `
        <a class="resource-link"
           style="--tint:${r.color}1A; --tint-strong:${r.color}33; --edge:${r.color}59"
           href="${r.url}"
           target="_blank"
           rel="noopener noreferrer">
            <span class="resource-text">
                <span class="resource-name">${r.name}</span>
                <span class="resource-desc">${r.desc}</span>
            </span>
            <span class="resource-arrow" aria-hidden="true">↗</span>
            <span class="sr-only">(opens in a new tab)</span>
        </a>
    `).join("");
}

// Logo is a link to the Contact website (opens a new tab).
// If the image file is missing, the whole link is hidden.
const logoHTML = `
    <a class="logo-link"
       href="${CONTACT_URL}"
       target="_blank"
       rel="noopener noreferrer"
       aria-label="Contact Community Services website (opens in a new tab)">
        <img
            src="ContactLogo-Final.png"
            class="logo"
            alt="Contact Community Services"
            onerror="this.parentElement.style.display='none'">
    </a>
`;

function randomizeOptions(q){
    // Shuffle the display order of the answer options so the
    // correct answer is not always in the same position.
    const order = q.options.map((_, i) => i);
    for(let i = order.length - 1; i > 0; i--){
        const j = Math.floor(Math.random() * (i + 1));
        [order[i], order[j]] = [order[j], order[i]];
    }
    return {
        question: q.question,
        explanation: q.explanation,
        topic: q.topic,
        hint: q.hint,
        options: order.map(i => q.options[i]),
        correct: order.indexOf(q.correct)
    };
}

function shuffle(arr){
    const a = [...arr];
    for(let i = a.length - 1; i > 0; i--){
        const j = Math.floor(Math.random() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
}

function pickQuestions(){
    // One question from each topic first (guarantees the mix), preferring ones not seen yet,
    // then fill any remaining slots from the rest of the pool.
    const topics = shuffle([...new Set(questions.map(q => q.topic))]);
    const picked = [];
    topics.slice(0, TOTAL_QUESTIONS).forEach(t => picked.push(shuffle(freshFrom(t))[0]));
    shuffle(questions.filter(q => !picked.includes(q)))
        .slice(0, TOTAL_QUESTIONS - picked.length)
        .forEach(q => picked.push(q));
    picked.forEach(q => seen.add(q.question));
    return shuffle(picked).map(randomizeOptions);
}

// ---- Progress bar -------------------------------------------------------
const progressEl    = document.querySelector(".progress");
const progressFill  = document.getElementById("progressFill");
const progressGhost = document.getElementById("progressGhost");
const progressPct   = document.getElementById("progressPct");
const reduceMotion  = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// Counts the percentage label up (or down) in step with the bar's animation
let shownPct = 0, pctFrame = null;
function countTo(target){
    cancelAnimationFrame(pctFrame);
    const from = shownPct, dur = reduceMotion ? 0 : 600, t0 = performance.now();
    function tick(now){
        const t = dur ? Math.min(1, (now - t0) / dur) : 1;
        shownPct = from + (target - from) * (1 - Math.pow(1 - t, 3));   // ease-out
        progressPct.textContent = Math.round(shownPct) + "%";
        if(t < 1) pctFrame = requestAnimationFrame(tick);
    }
    pctFrame = requestAnimationFrame(tick);
}

function pctFor(questionsDone){
    return Math.min(100, (questionsDone / TOTAL_QUESTIONS) * 100);
}

// Sets the real bar. bump = true adds a little "pop" when it moves forward.
function setProgress(pct, bump = false){
    clearPreview();
    const moved = pct > (parseFloat(progressFill.style.width) || 0);
    progressFill.style.width = pct + "%";
    progressEl.setAttribute("aria-valuenow", Math.round(pct));
    countTo(pct);
    if(bump && moved){
        progressEl.classList.remove("bump");
        void progressEl.offsetWidth;          // restart the animation
        progressEl.classList.add("bump");
    }
}

// Where the bar will be after the current question is answered
function answeredPct(){
    return pctFor(currentQuestion + ANSWER_SHARE);
}

// Faded "ghost" bar: shows the jump that answering would make
function showPreview(){
    if(locked || !document.querySelector(".answer-btn")) return;
    progressGhost.style.width = answeredPct() + "%";
    progressGhost.classList.add("active");
}

function clearPreview(){
    progressGhost.classList.remove("active");
    progressGhost.style.width = progressFill.style.width || "0%";
}

function updateProgress(){
    // Start of a question: everything before it is complete
    setProgress(pctFor(currentQuestion), currentQuestion > 0);
}

// Preview on hover, keyboard focus, and touch press (event delegation, since content re-renders)
const isAnswerBtn = e => e.target.closest && e.target.closest(".answer-btn");
content.addEventListener("mouseover",  e => { if(isAnswerBtn(e)) showPreview(); });
content.addEventListener("mouseout",   e => { if(isAnswerBtn(e) && !(e.relatedTarget && e.relatedTarget.closest && e.relatedTarget.closest(".answer-btn"))) clearPreview(); });
content.addEventListener("focusin",    e => { if(isAnswerBtn(e) && e.target.matches(":focus-visible")) showPreview(); });
content.addEventListener("focusout",   e => { if(isAnswerBtn(e)) clearPreview(); });
content.addEventListener("touchstart", e => { if(isAnswerBtn(e)) showPreview(); }, { passive: true });
["touchend","touchcancel"].forEach(t => content.addEventListener(t, clearPreview, { passive: true }));

function showWelcome(){

    stopAgoClock();
    clearCompletion();
    showProgress(false);
    setProgress(0);

    content.innerHTML = `
        <div class="completion">

            ${logoHTML}

            <h1 data-focus>What Do You Think?</h1>

            <p class="subtitle" style="margin-bottom:0;">
                See how your instincts compare to what researchers have found
            </p>

            <button class="continue-btn" style="margin-top:28px;" onclick="startChallenge()">
                Start Challenge →
            </button>

            <p class="welcome-meta">
                ${TOTAL_QUESTIONS} quick questions · under a minute
            </p>
            <p class="welcome-note">No names collected. Quiz responses and interactions are tracked anonymously.</p>

        </div>
    `;
    focusScreen();
}

function startChallenge(){
    clearCompletion();
    currentQuestion = 0;
    playId = Math.random().toString(36).slice(2,10);
    chosenQuestions = pickQuestions();
    track("start");
    loadQuestion();
}

function loadQuestion(cooldown = false){

    locked = false;
    showProgress(true);
    window.scrollTo(0, 0);
    updateProgress();
    clearTimeout(skipTimer);

    const q = chosenQuestions[currentQuestion];

    content.innerHTML = `
        <h1 class="subtitle q-count" data-focus>Question ${currentQuestion + 1} of ${TOTAL_QUESTIONS}</h1>

        <div class="question">
            ${withTerms(q.question)}
        </div>

        ${q.hint ? `
        <button class="hint-btn" id="hintBtn" aria-expanded="false" aria-controls="hintBox" onclick="toggleHint()">
            <span class="hint-icon" aria-hidden="true">?</span> <span id="hintLabel">Need a hint?</span>
        </button>
        <div class="hint-box" id="hintBox" hidden>${q.hint}</div>` : ""}

        <button class="answer-btn" onclick="answer(0)">
            ${q.options[0]}
        </button>

        <button class="answer-btn" onclick="answer(1)">
            ${q.options[1]}
        </button>

        <button
            class="secondary-btn timed-btn${cooldown ? "" : " ready"}"
            id="skipBtn"
            style="margin-top:24px; --delay:${SKIP_COOLDOWN}ms"
            ${cooldown ? "disabled" : ""}
            onclick="skipQuestion()">
            <span class="timed-fill"></span>
            <span class="timed-label">Skip this question</span>
        </button>
    `;
    focusScreen();
}

function answer(choice){

    if(locked) return;
    locked = true;
    const q = chosenQuestions[currentQuestion];
    const aligned = (choice === q.correct);
    track("answer", {
        question: q.question,
        chosen: q.options[choice],
        correct: aligned
    });
    
    window.scrollTo(0, 0);
    setProgress(answeredPct(), true);   // guess made: bar steps forward

    const delay = Math.min(4000, Math.max(2000, 1500 + q.explanation.length * 12));

    content.innerHTML = `
        <h2 data-focus class="result-heading ${aligned ? "match" : "differ"}">
            <span class="result-icon" aria-hidden="true">${aligned ? "✓" : "✗"}</span>
            ${aligned ? "Your prediction matched the research" : "The research suggests something different"}
        </h2>

	<p class="result-question">
            <span class="result-question-label">The question</span>
            ${withTerms(q.question)}
        </p>

        <div class="${aligned ? "correct" : "insight"}">

            <div class="research-label">
                Research Suggests
            </div>

            <div class="research-title">
                ${q.options[q.correct]}
            </div>

            <div class="research-explanation">
                ${withTerms(q.explanation)}
            </div>

        </div>

        <button 
            class="continue-btn timed-btn"
            id="continueBtn"
            style="--delay:${delay}ms"
            disabled
            onclick="nextQuestion()">
            <span class="timed-fill"></span>
            <span class="timed-label">Continue →</span>
        </button>
    `;
    setTimeout(() => {
        const btn = document.getElementById("continueBtn");
        if(btn){
            btn.disabled = false;
            btn.classList.add("ready");
        }
    }, delay);
    focusScreen();
}

function skipQuestion(){

    const usedQuestions = chosenQuestions.map(q=> q.question);

    const available = freshFrom(chosenQuestions[currentQuestion].topic, usedQuestions);

    if(available.length === 0){
        return;
    }

    const replacement =
        randomizeOptions(
            available[Math.floor(Math.random() * available.length)]
            );
    track("skip", { question: chosenQuestions[currentQuestion].question });
    
    chosenQuestions[currentQuestion] = replacement;
    seen.add(replacement.question);

    loadQuestion(true);

    skipTimer = setTimeout(() => {
        const btn = document.getElementById("skipBtn");
        if(btn){
            btn.disabled = false;
            btn.classList.add("ready");
        }
    }, SKIP_COOLDOWN);
}

function showComplete(){

    let done = readCompletion();
    if(!done){
        done = { ts: Date.now() };
        saveCompletion(done);
        track("complete");
    }
    const time = new Date(done.ts).toLocaleTimeString([], { hour: "numeric", minute: "2-digit", second: "2-digit" });
    showProgress(true);
    setProgress(100, true);
    window.scrollTo(0, 0);

        content.innerHTML = `
<div class="completion-screen">

<div class="completion-logo">
    ${logoHTML}
</div>

    <div class="success-card">

        <div class="success-header" data-focus>
            ✅ <span>Challenge Complete</span>
        </div>

        <p class="success-text">
            Show this screen to staff for your prize entry
        </p>

        <div class="completion-time">
            ${time}
        </div>

        <p class="completion-ago" aria-hidden="true">Finished <span id="completionAgo"></span> ago</p>

    </div>

<details class="answer-item resource-box">

    <summary class="answer-q">
        Need support or resources?
    </summary>

    <div class="answer-content">
        ${quickActionsHTML()}
        <div class="resource-list">
            ${resourceListHTML()}
        </div>
    </div>

</details>

    <div class="completion-actions">

        <button
            class="answers-btn"
            onclick="showAnswers()"
        >
            See all questions and answers
        </button>

        <button
            class="restart-link"
            onclick="showWelcome()"
        >
            Try again
        </button>

    </div>

</div>
`; 
    setupAccordions();
    startAgoClock(done.ts);
    focusScreen();
}

function setupAccordions(){
    const DURATION = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 350;

    document.querySelectorAll(".answer-item").forEach(details => {
        const summary = details.querySelector("summary");
        const content = details.querySelector(".answer-content");
        let anim = null;

        summary.addEventListener("click", e => {
            e.preventDefault();

            const opening = !details.classList.contains("is-open");

            // Where the box is visually right now (works even mid-animation)
            const start = details.offsetHeight;
            if(anim) anim.cancel();

            details.classList.toggle("is-open", opening);

            let end;
            if(opening){
                details.open = true;
                end = details.offsetHeight;                      // natural open height
            } else {
                end = details.offsetHeight - content.offsetHeight; // summary + borders only
            }

            anim = details.animate(
                { height: [start + "px", end + "px"] },
                { duration: DURATION, easing: "ease" }
            );

            anim.onfinish = () => {
                if(!opening) details.open = false;
                anim = null;
            };
        });
    });
}

function showAnswers(){

    stopAgoClock();
    showProgress(true);
    setProgress(100, true);
    window.scrollTo(0, 0);

    const navButtons = `
        <div class="btn-row">
            <button class="secondary-btn" onclick="showComplete()">
                ← Back
            </button>
            <button class="continue-btn" onclick="showWelcome()">
                Try Again
            </button>
        </div>
    `;

   const items = questions.map((q, i) => `
    <details class="answer-item">

        <summary class="answer-q">
            ${i + 1}. ${q.question}
        </summary>

        <div class="answer-content">

            ${q.options.map((opt, j) =>
                j === q.correct
                    ? `<div class="answer-option is-correct">✓ ${opt}</div>`
                    : `<div class="answer-option is-wrong">✗ ${opt}</div>`
            ).join("")}

            <div class="answer-why">
                ${withTerms(q.explanation)}
            </div>

        </div>

    </details>
`).join("");

    content.innerHTML = `
        <h1 data-focus>All Questions &amp; Answers</h1>

        <p class="answers-intro">
            ✓ matches the research. ✗ does not.
        </p>

        ${navButtons}

        <div class="answers-list">
            ${items}
        </div>

        ${navButtons}
    `;
    setupAccordions();
    focusScreen();
}

let advancing = false;

function nextQuestion(){

    if(advancing) return;          // ignore extra taps during the pause
    advancing = true;

    currentQuestion++;
    const finished = currentQuestion >= TOTAL_QUESTIONS;

    // Bar and counter animate now; the next screen waits for them to finish
    content.classList.add("advancing");
    setProgress(pctFor(currentQuestion), true);

    setTimeout(() => {
        advancing = false;
        content.classList.remove("advancing");
        if(finished) showComplete();
        else loadQuestion();
    }, reduceMotion ? 0 : ADVANCE_PAUSE);
}

let idleTimer;
function resetIdle(){
    clearTimeout(idleTimer);
    if(!KIOSK) return;   // on visitors' own phones, never wipe their progress or prize screen
    idleTimer = setTimeout(() => {
        if(!document.querySelector(".welcome-meta")){
            // logs which question they stopped on, or "(after quiz)" on the results/answers screens
            const q = currentQuestion < TOTAL_QUESTIONS ? chosenQuestions[currentQuestion] : null;
            track("idle", { question: q ? q.question : "(after quiz)" });
            showWelcome();
        }
    }, IDLE_RESET);
}
["click","touchstart","keydown"].forEach(e => document.addEventListener(e, resetIdle, { passive: true }));
resetIdle();
const savedDone = readCompletion();
if(savedDone && Date.now() - savedDone.ts < 8 * 3600 * 1000){
    currentQuestion = TOTAL_QUESTIONS;
    showComplete();
} else {
    showWelcome();
}
