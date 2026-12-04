"use client";
import { useEffect, useRef, useState } from "react";

// --------------------------------------------------------------------
// TEMPORARY: submissions go straight to FormSubmit's AJAX endpoint from
// the browser, with no backend of our own at all. This is an explicit,
// short-term stopgap — a third party (FormSubmit) sees every field,
// including the sensitive free-text ones, in plaintext, and there's no
// server-side re-validation of anything the client sends. Swap this one
// constant (and the fetch call below) for a real endpoint — the
// Cloudflare Pages Function at functions/api/get-support.js already
// does real validation and sends via Postmark — once that's ready.
//
// FormSubmit requires a one-time activation: the first submission to a
// new destination address triggers a confirmation email that must be
// clicked before anything actually gets delivered.
// --------------------------------------------------------------------
// ====================================================================
// SUBMISSION RECIPIENT: the one place that sets where requests are sent.
// TEMPORARY: should become intake@thesclu.org once that inbox is ready.
// A new address must be activated once by clicking FormSubmit's
// confirmation email (see above) before anything is delivered to it.
// ====================================================================
const SUBMISSION_RECIPIENT = "daniel@negrete.com";
const FORMSUBMIT_ENDPOINT = `https://formsubmit.co/ajax/${SUBMISSION_RECIPIENT}`;

// FormSubmit caps the combined size of attachments at 10 MB; stay under it
// with room for the rest of the request.
const MAX_FILES = 5;
const MAX_TOTAL_BYTES = 8 * 1024 * 1024;
const ACCEPTED_FILES = ".pdf,.png,.jpg,.jpeg,.heic,.gif,.doc,.docx,.txt,.rtf,.zip";

function formatSize(bytes) {
  return bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

const ISSUES = [
  { id: "harassment", label: "Sexual harassment / Title IX" },
  { id: "speech", label: "Free speech & protest" },
  { id: "conduct", label: "Student conduct / due process" },
  { id: "discrimination", label: "Discrimination" },
  { id: "surveillance", label: "Surveillance & privacy" },
  { id: "police", label: "Campus police" },
  { id: "immigration", label: "Immigration status" },
  { id: "disability", label: "Disability & accommodations" },
  { id: "religion", label: "Religious freedom" },
  { id: "other", label: "Something else" },
];

const STATES = [
  "Alabama", "Alaska", "Arizona", "Arkansas", "California", "Colorado", "Connecticut", "Delaware",
  "District of Columbia", "Florida", "Georgia", "Hawaii", "Idaho", "Illinois", "Indiana", "Iowa",
  "Kansas", "Kentucky", "Louisiana", "Maine", "Maryland", "Massachusetts", "Michigan", "Minnesota",
  "Mississippi", "Missouri", "Montana", "Nebraska", "Nevada", "New Hampshire", "New Jersey",
  "New Mexico", "New York", "North Carolina", "North Dakota", "Ohio", "Oklahoma", "Oregon",
  "Pennsylvania", "Rhode Island", "South Carolina", "South Dakota", "Tennessee", "Texas", "Utah",
  "Vermont", "Virginia", "Washington", "West Virginia", "Wisconsin", "Wyoming", "Outside the US",
];

const ASKS = [
  "Talk to a lawyer",
  "Ongoing advising",
  "Investigation",
  "Legal representation",
  "Advocacy",
  "Just letting you know",
];

// The email's table labels each row with a field's code name, so this adds
// a plain-text copy of the request at the end: every question as it reads
// on the page, in capitals, with its answer underneath. Only fields that
// are showing are included; blank text answers are left out.
function questionText(el) {
  if (!el) return "";
  const copy = el.cloneNode(true);
  copy.querySelectorAll(".gs-required, .gs-hint").forEach((n) => n.remove());
  return copy.textContent.replace(/\s+/g, " ").trim();
}

function buildReadableCopy(form, files) {
  const rule = "━━━━━━━━━━━━━━━━━━━━";
  const lines = [rule, "COPY OF THE FORM", ""];
  const add = (question, answer) => lines.push(question.toUpperCase(), answer, "");
  const seen = new Set();
  let lastHeading = null;

  for (const el of form.elements) {
    const name = el.name;
    if (!name || name.startsWith("_") || el.disabled || el.type === "file" || seen.has(name)) continue;
    const group = form.querySelectorAll(`[name="${name}"]`);

    if (el.type === "radio" || (el.type === "checkbox" && group.length > 1)) {
      seen.add(name);
      const question =
        questionText(el.closest("fieldset")?.querySelector("legend")) ||
        el.closest("[role=radiogroup]")?.getAttribute("aria-label") ||
        name;
      const picked = Array.from(group)
        .filter((x) => x.checked)
        .map((x) => questionText(x.closest("label")));
      add(question, picked.join(", ") || "(no answer)");
    } else if (el.type === "checkbox") {
      seen.add(name);
      const heading = questionText(el.closest("fieldset")?.querySelector("legend"));
      if (heading && heading !== lastHeading) lines.push(heading.toUpperCase());
      lastHeading = heading || lastHeading;
      lines.push(`[${el.checked ? "x" : " "}] ${questionText(el.closest("label"))}`, "");
      continue;
    } else {
      seen.add(name);
      const value = el.tagName === "SELECT" ? el.selectedOptions[0]?.textContent ?? "" : el.value.trim();
      if (value) add(el.dataset.question || questionText(form.querySelector(`label[for="${el.id}"]`)) || name, value);
    }
    lastHeading = null;
  }

  if (files.length > 0) add("Attachments", files.map((f) => f.name).join("\n"));
  lines.push(rule);
  return lines.join("\n");
}

export default function GetSupportForm() {
  const [age, setAge] = useState(null);
  const [issue, setIssue] = useState(null);
  const [otherAsk, setOtherAsk] = useState(false);
  const [askErr, setAskErr] = useState(false);
  const [hasLawyer, setHasLawyer] = useState(null);
  const [contactMethod, setContactMethod] = useState(null);
  const [role, setRole] = useState(null);
  const [schoolType, setSchoolType] = useState(null);
  const [whenErr, setWhenErr] = useState(false);
  const [noDeadlines, setNoDeadlines] = useState(false);
  const [deadlineErr, setDeadlineErr] = useState(false);
  const [sent, setSent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitErr, setSubmitErr] = useState(false);
  const [files, setFiles] = useState([]);
  const [fileErr, setFileErr] = useState("");

  const formRef = useRef(null);
  const stageRef = useRef(null);

  // Browsers (iOS Safari especially) refill a form's choices when the page
  // is reloaded or reached with Back, without firing change events. Read
  // those restored choices back so every section that depends on them (the
  // under-13 guardian panel, student details, lawyer field, etc.) matches.
  useEffect(() => {
    function syncFromForm() {
      const form = formRef.current;
      if (!form) return;
      const picked = (name) => form.querySelector(`input[name="${name}"]:checked`)?.value ?? null;
      setAge(picked("age"));
      setRole(picked("role"));
      setIssue(picked("issue"));
      setSchoolType(picked("schoolType"));
      setContactMethod(picked("contactMethod"));
      setHasLawyer(picked("hasLawyer"));
      setOtherAsk(Boolean(form.querySelector('input[name="ask"][value="Something else"]:checked')));
      setNoDeadlines(Boolean(form.elements.noKnownDeadlines?.checked));
    }
    syncFromForm();
    // Restoration can land just after hydration, and pages brought back
    // from the back/forward cache don't re-run effects at all.
    window.addEventListener("load", syncFromForm);
    window.addEventListener("pageshow", syncFromForm);
    return () => {
      window.removeEventListener("load", syncFromForm);
      window.removeEventListener("pageshow", syncFromForm);
    };
  }, []);

  function addFiles(picked) {
    const next = [...files];
    for (const f of picked) {
      if (!next.some((x) => x.name === f.name && x.size === f.size)) next.push(f);
    }
    const total = next.reduce((n, f) => n + f.size, 0);
    if (next.length > MAX_FILES) {
      setFileErr(`You can attach up to ${MAX_FILES} files. If you have more, put them in a .zip.`);
      return;
    }
    if (total > MAX_TOTAL_BYTES) {
      setFileErr(`Attachments can total up to ${formatSize(MAX_TOTAL_BYTES)}. Tell us about the rest below and we'll ask for copies.`);
      return;
    }
    setFileErr("");
    setFiles(next);
  }

  function removeFile(index) {
    setFiles(files.filter((_, i) => i !== index));
    setFileErr("");
  }

  const notUnder13 = age !== "under13";
  const isImmigration = issue === "immigration";
  // A phone number is needed for every contact method except email.
  const needsPhone = contactMethod !== null && contactMethod !== "Email";

  function clearAskErr() {
    if (askErr) setAskErr(false);
  }

  async function onSubmit(e) {
    e.preventDefault();
    const form = formRef.current;
    const askChecked = form.querySelectorAll('input[name="ask"]:checked');
    // Checks the browser's own `required` can't express, in page order so
    // focus lands on the first problem.
    const whenMissing =
      !form.elements.whenDate.value && !form.elements.whenOngoing.checked && !form.elements.whenApprox.value.trim();
    const askMissing = askChecked.length === 0;
    const deadlineMissing =
      !form.elements.noKnownDeadlines.checked &&
      !form.elements.deadlineDate.value &&
      !form.elements.deadlineDetails.value.trim();
    setWhenErr(whenMissing);
    setAskErr(askMissing);
    setDeadlineErr(deadlineMissing);
    if (whenMissing || askMissing || deadlineMissing) {
      const first = whenMissing ? "whenDate" : askMissing ? "ask" : "deadlineDate";
      form.querySelector(`input[name="${first}"]`)?.focus();
      return;
    }

    setSubmitting(true);
    setSubmitErr(false);
    try {
      const body = new FormData(form);
      const askList = Array.from(askChecked).map((el) => el.value);
      // FormSubmit just drops fields into an email body, so one joined
      // string is clearer than a repeated field.
      body.delete("ask");
      body.set("ask", askList.join(", "));
      // Neutral on purpose: subjects show in inbox previews and notifications.
      body.set("_subject", "New SCLU request");
      body.set("_replyto", body.get("age") === "under13" ? body.get("guardianEmail") : body.get("email"));
      body.set("_template", "table");
      body.append("Copy of the form", buildReadableCopy(form, files));
      for (const f of files) body.append("attachment", f);

      const res = await fetch(FORMSUBMIT_ENDPOINT, {
        method: "POST",
        headers: { Accept: "application/json" },
        body,
      });
      if (!res.ok) throw new Error("bad response");
      // FormSubmit answers 200 even when it refuses the submission (for
      // example an unactivated form), so the HTTP status alone proves nothing.
      const result = await res.json();
      if (String(result.success) !== "true") throw new Error(result.message || "not delivered");

      setSent(true);
      stageRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    } catch {
      setSubmitErr(true);
    } finally {
      setSubmitting(false);
    }
  }

  function onReset() {
    formRef.current?.reset();
    setAge(null);
    setIssue(null);
    setOtherAsk(false);
    setAskErr(false);
    setHasLawyer(null);
    setContactMethod(null);
    setRole(null);
    setSchoolType(null);
    setWhenErr(false);
    setNoDeadlines(false);
    setDeadlineErr(false);
    setSent(false);
    setSubmitErr(false);
    setFiles([]);
    setFileErr("");
  }

  return (
    <div ref={stageRef} className="gs-stage">
      {!sent && (
        <form ref={formRef} onSubmit={onSubmit} className="gs-form" noValidate={false}>
          {/* FormSubmit honeypot — bots fill every field; humans never see
              this one, so a non-empty value here means discard silently. */}
          <input type="text" name="_honey" style={{ display: "none" }} tabIndex={-1} autoComplete="off" />

          <div className="gs-section">
            <fieldset className="gs-fieldset">
              <legend className="gs-legend">
                How old are you?<span className="gs-required" aria-hidden="true">*</span>
              </legend>
              <div className="gs-option-row">
                <label className="gs-option-pill">
                  <input type="radio" name="age" value="under13" required onChange={(e) => setAge(e.target.value)} />
                  Under 13
                </label>
                <label className="gs-option-pill">
                  <input type="radio" name="age" value="teen" onChange={(e) => setAge(e.target.value)} />
                  13 to 17
                </label>
                <label className="gs-option-pill">
                  <input type="radio" name="age" value="adult" onChange={(e) => setAge(e.target.value)} />
                  18 or older
                </label>
              </div>
            </fieldset>

            {notUnder13 && (
              <>
                <div className="gs-field-row">
                  <div className="gs-field">
                    <label htmlFor="c-fname" className="gs-label">
                      First name<span className="gs-required" aria-hidden="true">*</span>
                    </label>
                    <input id="c-fname" name="firstName" type="text" autoComplete="given-name" required className="gs-input" />
                  </div>
                  <div className="gs-field">
                    <label htmlFor="c-lname" className="gs-label">
                      Last name<span className="gs-required" aria-hidden="true">*</span>
                    </label>
                    <input id="c-lname" name="lastName" type="text" autoComplete="family-name" required className="gs-input" />
                  </div>
                </div>
                <div className="gs-field-row">
                  <div className="gs-field">
                    <label htmlFor="c-email" className="gs-label">
                      Email<span className="gs-required" aria-hidden="true">*</span>
                    </label>
                    <input id="c-email" name="email" type="email" autoComplete="email" required className="gs-input" />
                  </div>
                  <div className="gs-field">
                    <label htmlFor="c-phone" className="gs-label">
                      Phone{needsPhone && <span className="gs-required" aria-hidden="true">*</span>}
                    </label>
                    <input id="c-phone" name="phone" type="tel" autoComplete="tel" required={needsPhone} className="gs-input" />
                  </div>
                </div>
              </>
            )}

            {age === "under13" && (
              <div className="gs-panel-under13">
                <p className="gs-panel-note">
                  Because you&rsquo;re under 13, you must fill this out with your parent or guardian.
                </p>
                <div className="gs-field-row">
                  <div className="gs-field">
                    <label htmlFor="c-kname" className="gs-label">Your first name</label>
                    <input id="c-kname" name="kidFirstName" type="text" className="gs-input" />
                  </div>
                  <div className="gs-field">
                    <label htmlFor="c-aname" className="gs-label">
                      Parent or guardian&rsquo;s name<span className="gs-required" aria-hidden="true">*</span>
                    </label>
                    <input id="c-aname" name="guardianName" type="text" required className="gs-input" />
                  </div>
                  <div className="gs-field">
                    <label htmlFor="c-arel" className="gs-label">Relationship to you</label>
                    <input id="c-arel" name="guardianRelationship" type="text" placeholder="e.g. mother, legal guardian" className="gs-input" />
                  </div>
                </div>
                <div className="gs-field-row">
                  <div className="gs-field" style={{ flexBasis: 240 }}>
                    <label htmlFor="c-aemail" className="gs-label">
                      Their email<span className="gs-required" aria-hidden="true">*</span>
                    </label>
                    <input id="c-aemail" name="guardianEmail" type="email" required className="gs-input" />
                  </div>
                  <div className="gs-field" style={{ flexBasis: 240 }}>
                    <label htmlFor="c-aphone" className="gs-label">
                      Their phone{needsPhone && <span className="gs-required" aria-hidden="true">*</span>}
                    </label>
                    <input id="c-aphone" name="guardianPhone" type="tel" required={needsPhone} className="gs-input" />
                  </div>
                </div>
                <label className="gs-checkbox-line">
                  <input type="checkbox" name="guardianConsent" value="yes" required />
                  <span>
                    I&rsquo;m this young person&rsquo;s parent or legal guardian, and SCLU may contact me about this request.
                    <span className="gs-required" aria-hidden="true">*</span>
                  </span>
                </label>
              </div>
            )}

            <fieldset className="gs-fieldset">
              <legend className="gs-legend">
                Preferred contact method<span className="gs-required" aria-hidden="true">*</span>
              </legend>
              <div className="gs-option-row">
                {["Email", "Phone call", "Text", "Signal"].map((label, i) => (
                  <label key={label} className="gs-option-pill">
                    <input
                      type="radio"
                      name="contactMethod"
                      value={label}
                      required={i === 0}
                      onChange={(e) => setContactMethod(e.target.value)}
                    />{" "}
                    {label}
                  </label>
                ))}
              </div>
              {contactMethod === "Signal" && (
                <div className="gs-ask-other" style={{ maxWidth: 420 }}>
                  <label htmlFor="c-signal" className="gs-label">
                    Signal username <span className="gs-hint">optional</span>
                  </label>
                  <input id="c-signal" name="signalUsername" type="text" autoComplete="off" className="gs-input" />
                </div>
              )}
            </fieldset>

            <fieldset className="gs-fieldset">
              <legend className="gs-legend">
                Is it safe for us to leave a voicemail or text?<span className="gs-required" aria-hidden="true">*</span>
              </legend>
              <div className="gs-option-row">
                <label className="gs-option-pill">
                  <input type="radio" name="okToLeaveMessage" value="Yes" required /> Yes
                </label>
                <label className="gs-option-pill">
                  <input type="radio" name="okToLeaveMessage" value="No" /> No
                </label>
              </div>
            </fieldset>

            <fieldset className="gs-fieldset">
              <legend className="gs-legend">
                You are a…<span className="gs-required" aria-hidden="true">*</span>
              </legend>
              <div className="gs-option-row">
                {[
                  ["student", "Student"],
                  ["faculty", "Faculty or staff"],
                  ["parent", "Parent or family"],
                  ["other", "Someone else"],
                ].map(([value, label], i) => (
                  <label key={value} className="gs-option-pill">
                    <input
                      type="radio"
                      name="role"
                      value={value}
                      required={i === 0}
                      onChange={(e) => setRole(e.target.value)}
                    />{" "}
                    {label}
                  </label>
                ))}
              </div>
              {role === "student" && (age === "teen" || age === "adult") && (
                <div className="gs-ask-other" style={{ maxWidth: 200 }}>
                  <label htmlFor="c-myage" className="gs-label">
                    Your age<span className="gs-required" aria-hidden="true">*</span>
                  </label>
                  <input
                    id="c-myage"
                    name="yourAge"
                    type="number"
                    inputMode="numeric"
                    required
                    min={age === "teen" ? 13 : 18}
                    max={age === "teen" ? 17 : 120}
                    className="gs-input"
                  />
                </div>
              )}
              {role !== null && role !== "student" && (
                <div className="gs-field-row gs-ask-other">
                  <div className="gs-field" style={{ flexBasis: 220 }}>
                    <label htmlFor="c-sname" className="gs-label">
                      Student&rsquo;s name<span className="gs-required" aria-hidden="true">*</span>
                    </label>
                    <input id="c-sname" name="studentName" type="text" required className="gs-input" />
                  </div>
                  <div className="gs-field" style={{ flexBasis: 120, flexGrow: 0 }}>
                    <label htmlFor="c-sage" className="gs-label">
                      Student&rsquo;s age<span className="gs-required" aria-hidden="true">*</span>
                    </label>
                    <input
                      id="c-sage"
                      name="studentAge"
                      type="number"
                      inputMode="numeric"
                      min={1}
                      max={120}
                      required
                      className="gs-input"
                    />
                  </div>
                  <div className="gs-field" style={{ flexBasis: 220 }}>
                    <label htmlFor="c-srel" className="gs-label">
                      Your relationship to the student<span className="gs-required" aria-hidden="true">*</span>
                    </label>
                    <input id="c-srel" name="relationshipToStudent" type="text" required className="gs-input" />
                  </div>
                </div>
              )}
            </fieldset>
          </div>

          <div className="gs-section">
            <div className="gs-legend gs-legend--block">
              What type of issue is this?<span className="gs-required" aria-hidden="true">*</span>
            </div>
            <div role="radiogroup" aria-label="What type of issue is this?" className="gs-issue-grid">
              {ISSUES.map((opt, i) => (
                <label key={opt.id} className={`gs-issue-option ${issue === opt.id ? "gs-issue-option--selected" : ""}`}>
                  <input
                    type="radio"
                    name="issue"
                    value={opt.id}
                    required={i === 0}
                    onChange={(e) => setIssue(e.target.value)}
                  />
                  {opt.label}
                </label>
              ))}
            </div>
          </div>

          <div className="gs-section">
            <div className="gs-field-row">
              <div className="gs-field" style={{ flexBasis: 220 }}>
                <label htmlFor="c-state" className="gs-label">
                  State<span className="gs-required" aria-hidden="true">*</span>
                </label>
                <select id="c-state" name="state" required defaultValue="" className="gs-input">
                  <option value="" disabled>
                    Choose one
                  </option>
                  {STATES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>
              <div className="gs-field" style={{ flexBasis: 220 }}>
                <label htmlFor="c-city" className="gs-label">
                  City<span className="gs-required" aria-hidden="true">*</span>
                </label>
                <input id="c-city" name="city" type="text" required autoComplete="address-level2" className="gs-input" />
              </div>
            </div>

            <div style={{ maxWidth: 560 }}>
              <label htmlFor="c-where" className="gs-label">
                Where did it happen?<span className="gs-required" aria-hidden="true">*</span>
              </label>
              <input id="c-where" name="where" type="text" required placeholder="e.g. classroom, online, off campus" className="gs-input" />
            </div>

            <fieldset className="gs-fieldset">
              <legend className="gs-legend">
                Type of school<span className="gs-required" aria-hidden="true">*</span>
              </legend>
              <div className="gs-option-row">
                {["Public", "Private", "Not school-related", "Not sure"].map((label, i) => (
                  <label key={label} className="gs-option-pill">
                    <input
                      type="radio"
                      name="schoolType"
                      value={label}
                      required={i === 0}
                      onChange={(e) => setSchoolType(e.target.value)}
                    />{" "}
                    {label}
                  </label>
                ))}
              </div>
            </fieldset>

            <fieldset className="gs-fieldset">
              <legend className="gs-legend">
                School level<span className="gs-required" aria-hidden="true">*</span>
              </legend>
              <div className="gs-option-row">
                {["K\u201312", "College or university", "Other"].map((label, i) => (
                  <label key={label} className="gs-option-pill">
                    <input type="radio" name="schoolLevel" value={label} required={i === 0} /> {label}
                  </label>
                ))}
              </div>
            </fieldset>

            <div style={{ maxWidth: 560 }}>
              <label htmlFor="c-school" className="gs-label">
                School name{schoolType !== "Not school-related" && <span className="gs-required" aria-hidden="true">*</span>}
              </label>
              <input
                id="c-school"
                name="schoolName"
                type="text"
                required={schoolType !== "Not school-related"}
                className="gs-input"
              />
            </div>

            <fieldset className="gs-fieldset">
              <legend className="gs-legend">
                When did it happen?<span className="gs-required" aria-hidden="true">*</span>
              </legend>
              <div className="gs-field-row">
                <div className="gs-field" style={{ flexBasis: 220 }}>
                  <label htmlFor="c-when-date" className="gs-label">Date</label>
                  <input
                    id="c-when-date"
                    name="whenDate"
                    data-question="When did it happen? (date)"
                    type="date"
                    className="gs-input"
                    onChange={() => setWhenErr(false)}
                  />
                </div>
                <div className="gs-field" style={{ flexBasis: 220 }}>
                  <label htmlFor="c-when-approx" className="gs-label">
                    Approximate dates <span className="gs-hint">optional</span>
                  </label>
                  <input
                    id="c-when-approx"
                    name="whenApprox"
                    data-question="When did it happen? (approximate dates)"
                    type="text"
                    placeholder="e.g. early March, fall semester"
                    className="gs-input"
                    onChange={() => setWhenErr(false)}
                  />
                </div>
              </div>
              <label className="gs-checkbox-line" style={{ marginTop: 12 }}>
                <input type="checkbox" name="whenOngoing" value="yes" onChange={() => setWhenErr(false)} />
                <span>This is ongoing.</span>
              </label>
              {whenErr && (
                <div role="alert" className="gs-error">
                  Pick a date, check &ldquo;This is ongoing,&rdquo; or tell us roughly when.
                </div>
              )}
            </fieldset>

            {/* Used to check for conflicts of interest. */}
            <div>
              <label htmlFor="c-involved" className="gs-label">
                Who was involved?<span className="gs-required" aria-hidden="true">*</span>
              </label>
              <p className="gs-file-help">
                Names of the school, officials, or other people or organizations involved.
              </p>
              <input id="c-involved" name="involved" type="text" required className="gs-input" />
            </div>

            <div>
              <label htmlFor="c-what" className="gs-label">
                What happened<span className="gs-required" aria-hidden="true">*</span>
              </label>
              {isImmigration && (
                <div className="gs-imm-note">
                  Please don&rsquo;t put your immigration status in this form. We&rsquo;ll talk about it by phone.
                </div>
              )}
              <textarea
                id="c-what"
                name="what"
                required
                rows={8}
                placeholder="Describe what was said or done."
                className="gs-textarea"
              />
            </div>

            <div>
              <label htmlFor="c-tried" className="gs-label">
                Have you tried to resolve this issue?<span className="gs-required" aria-hidden="true">*</span>
              </label>
              <textarea
                id="c-tried"
                name="triedSteps"
                required
                rows={3}
                placeholder="Please tell us what steps you have taken, including any complaints you have filed with your school, a government agency, the police, or a court, and how they have been handled so far."
                className="gs-textarea"
              />
            </div>

            <div style={{ maxWidth: 560 }}>
              <label htmlFor="c-casenums" className="gs-label">
                Case or reference numbers <span className="gs-hint">optional</span>
              </label>
              <p className="gs-file-help">From any complaint, report, or case you&rsquo;ve filed.</p>
              <input id="c-casenums" name="caseNumbers" type="text" className="gs-input" />
            </div>

            <fieldset className="gs-fieldset">
              <legend className="gs-legend">
                Is there a police investigation or criminal charge related to this?<span className="gs-required" aria-hidden="true">*</span>
              </legend>
              <div className="gs-option-row">
                {["Yes", "No", "Not sure"].map((label, i) => (
                  <label key={label} className="gs-option-pill">
                    <input type="radio" name="policeOrCharges" value={label} required={i === 0} /> {label}
                  </label>
                ))}
              </div>
            </fieldset>

            <fieldset className="gs-fieldset">
              <legend className="gs-legend">
                Do you have a lawyer for this?<span className="gs-required" aria-hidden="true">*</span>
              </legend>
              <div className="gs-option-row">
                <label className="gs-option-pill">
                  <input type="radio" name="hasLawyer" value="Yes" required onChange={(e) => setHasLawyer(e.target.value)} /> Yes
                </label>
                <label className="gs-option-pill">
                  <input type="radio" name="hasLawyer" value="No" onChange={(e) => setHasLawyer(e.target.value)} /> No
                </label>
              </div>
              {hasLawyer === "Yes" && (
                <div className="gs-ask-other">
                  <label htmlFor="c-lawyer" className="gs-label">
                    Lawyer&rsquo;s name and contact information<span className="gs-required" aria-hidden="true">*</span>
                  </label>
                  <input id="c-lawyer" name="lawyer" type="text" required className="gs-input" />
                </div>
              )}
            </fieldset>

            <div style={{ maxWidth: 560 }}>
              <label htmlFor="c-contacted" className="gs-label">Have you contacted anyone else?</label>
              <input id="c-contacted" name="contactedOthers" type="text" placeholder="e.g. media, advocacy groups" className="gs-input" />
            </div>

            <fieldset className="gs-fieldset">
              <legend className="gs-legend">
                What kind of help are you looking for?<span className="gs-required" aria-hidden="true">*</span>
              </legend>
              <div className="gs-option-row">
                {ASKS.map((label) => (
                  <label key={label} className="gs-option-pill">
                    <input type="checkbox" name="ask" value={label} onChange={clearAskErr} />
                    {label}
                  </label>
                ))}
                <label className="gs-option-pill">
                  <input
                    type="checkbox"
                    name="ask"
                    value="Something else"
                    onChange={(e) => {
                      setOtherAsk(e.target.checked);
                      setAskErr(false);
                    }}
                  />
                  Something else
                </label>
              </div>
              {askErr && <div role="alert" className="gs-error">Pick at least one.</div>}
              {otherAsk && (
                <div className="gs-ask-other">
                  <label htmlFor="c-askother" className="gs-label">What else would you like us to do?</label>
                  <input id="c-askother" name="askOther" type="text" required placeholder="Type your answer" className="gs-input" />
                </div>
              )}
            </fieldset>

            <fieldset className="gs-fieldset">
              <legend className="gs-legend">
                Upcoming hearings or deadlines<span className="gs-required" aria-hidden="true">*</span>
              </legend>
              <div className="gs-field-row">
                <div className="gs-field" style={{ flexBasis: 180, flexGrow: 0 }}>
                  <label htmlFor="c-date" className="gs-label">Date</label>
                  <input
                    id="c-date"
                    name="deadlineDate"
                    data-question="Upcoming hearings or deadlines (date)"
                    type="date"
                    disabled={noDeadlines}
                    className="gs-input"
                    onChange={() => setDeadlineErr(false)}
                  />
                </div>
                <div className="gs-field" style={{ flexBasis: 280 }}>
                  <label htmlFor="c-deadline-what" className="gs-label">What&rsquo;s coming up?</label>
                  <input
                    id="c-deadline-what"
                    name="deadlineDetails"
                    data-question="Upcoming hearings or deadlines (what's coming up)"
                    type="text"
                    disabled={noDeadlines}
                    placeholder="e.g. disciplinary hearing, appeal deadline"
                    onChange={() => setDeadlineErr(false)}
                    className="gs-input"
                  />
                </div>
              </div>
              <label className="gs-checkbox-line" style={{ marginTop: 12 }}>
                <input
                  type="checkbox"
                  name="noKnownDeadlines"
                  value="yes"
                  onChange={(e) => {
                    setNoDeadlines(e.target.checked);
                    setDeadlineErr(false);
                  }}
                />
                <span>None that I know of.</span>
              </label>
              {deadlineErr && (
                <div role="alert" className="gs-error">
                  Add a date or a description, or check &ldquo;None that I know of.&rdquo;
                </div>
              )}
            </fieldset>
          </div>

          <div className="gs-section">
            <div>
              <span className="gs-label">Attach any documents you have</span>
              <p className="gs-file-help">
                Notices, emails, screenshots, or other records. Up to {MAX_FILES} files,{" "}
                {formatSize(MAX_TOTAL_BYTES)} total. PDF, images, Word, text, or .zip.
              </p>
              <label className="gs-file-btn">
                Choose files
                <input
                  type="file"
                  multiple
                  accept={ACCEPTED_FILES}
                  className="gs-file-input"
                  onChange={(e) => {
                    addFiles(Array.from(e.target.files));
                    e.target.value = "";
                  }}
                />
              </label>
              {fileErr && <div role="alert" className="gs-error">{fileErr}</div>}
              {files.length > 0 && (
                <ul className="gs-file-list">
                  {files.map((f, i) => (
                    <li key={`${f.name}-${f.size}`}>
                      <span className="gs-file-name">{f.name}</span>
                      <span className="gs-file-size">{formatSize(f.size)}</span>
                      <button type="button" className="gs-file-remove" onClick={() => removeFile(i)}>
                        Remove
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div>
              <label htmlFor="c-docs" className="gs-label">Describe your documents</label>
              <textarea
                id="c-docs"
                name="docs"
                rows={3}
                placeholder="If you can't attach them, tell us what you have and we'll ask for copies."
                className="gs-textarea"
              />
            </div>
          </div>

          <div className="gs-closing">
            <div id="disclaimer" className="gs-disclaimer">
              <h3>Disclaimer and notice</h3>
              <p>
                This form is not legal advice. For advice about your specific situation, speak with a lawyer.
                Submitting this form does not create an attorney-client relationship with SCLU or any attorney
                working for or with SCLU, and it is not an offer of representation. Representation begins only if
                you sign a written engagement agreement. We cannot promise that the information you provide will
                lead to any particular action.
              </p>
              <p>
                To review your request and provide assistance, SCLU may share your information, including your
                name and contact details, with attorneys and advisors working for, with, or on behalf of SCLU, who
                are required to keep it confidential, and with service providers that help us operate this form.
              </p>
              <p>
                Except as described in this notice, we will keep your name, address, phone number, and email
                confidential unless you give us permission to share them or a court orders us to disclose them,
                and we will try to prevent any such disclosure.
              </p>
              <p>
                If you check the optional box below, the Students&rsquo; Civil Liberties Union, the SCLU Foundation
                (Students&rsquo; Civil Liberties Union Foundation), their affiliates, and coalition partners may use the information you
                provide, without your name, contact details, or other details that could reasonably identify you,
                for one or more of the following: (1) legislative testimony, (2) litigation, (3) contacting a
                school, city, state, or federal agency, or (4) telling your story to the public, including the
                media. If any of them wants to identify you, we will contact you first. Saying no will not affect
                your request.
              </p>
            </div>

            <fieldset className="gs-fieldset gs-confirm-fieldset">
              <legend className="gs-legend">
                Before you submit, please confirm:<span className="gs-required" aria-hidden="true">*</span>
              </legend>
              <label className="gs-checkbox-line">
                <input type="checkbox" name="consentNoAdvice" value="yes" required />
                <span>
                  I understand that this form is not legal advice and that submitting it does not create an
                  attorney-client relationship with SCLU or any attorney working for or with SCLU.
                </span>
              </label>
              <label className="gs-checkbox-line">
                <input type="checkbox" name="consentShare" value="yes" required />
                <span>
                  I agree that SCLU may share my information, including my contact details, with attorneys and
                  advisors working for, with, or on behalf of SCLU to evaluate and assist with my request, and that
                  the Students&rsquo; Civil Liberties Union and the SCLU Foundation (Students&rsquo; Civil Liberties Union Foundation) may
                  share my information with each other, as <a href="#disclaimer">described above</a>.
                </span>
              </label>
              <label className="gs-checkbox-line">
                <input type="checkbox" name="consentSensitive" value="yes" required />
                <span>
                  I agree that SCLU, and those working for, with, or on behalf of SCLU, may use any sensitive
                  personal information I provide to review my request and follow up with me. I can withdraw this
                  consent at any time by emailing privacy@thesclu.org, though doing so may mean withdrawing my
                  request.
                </span>
              </label>
            </fieldset>

            {/* Not required: the form submits whether or not this is checked. */}
            <fieldset className="gs-fieldset gs-confirm-fieldset">
              <label className="gs-checkbox-line">
                <input type="checkbox" name="consentStoryUse" value="yes" />
                <span>
                  (Optional) I agree that SCLU and its partners may use my story, without information that could
                  identify me, as described in the <a href="#disclaimer">notice above</a>.
                </span>
              </label>
            </fieldset>

            {submitErr && (
              <div role="alert" className="gs-error">
                Something went wrong sending your request. Please try again, or call/text{" "}
                <a href="tel:2026702515">202-670-2515</a>.
              </div>
            )}

            <div className="gs-submit-row">
              <button type="submit" className="gs-submit-btn" disabled={submitting}>
                {submitting ? "Sending…" : "Submit"}
              </button>
            </div>
          </div>
        </form>
      )}

      {sent && (
        <div className="gs-confirmation">
          <span className="gs-confirmation-bar" />
          <h2>We&rsquo;ve got it.</h2>
          <p className="gs-confirmation-lede">
            We aim to reach out within 2 business days. If your situation is urgent, call or text{" "}
            <strong>202-670-2515</strong> or message us on Signal at <strong>@sclu.01</strong>.
          </p>
          <p className="gs-confirmation-tip">
            In the meantime, save everything — emails, texts, notices, screenshots — and write down names and
            dates while you remember them.
          </p>
          <button type="button" onClick={onReset} className="gs-send-another">
            Send another
          </button>
        </div>
      )}
    </div>
  );
}
