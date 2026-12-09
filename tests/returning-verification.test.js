const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const script = fs.readFileSync(path.join(__dirname, "..", "js", "returning-verification.js"), "utf8");

function registration() {
  class Field {
    constructor(id) {
      this.id = id;
      this.value = "";
      this.name = id;
      this.hidden = false;
      this.disabled = false;
      this.readOnly = false;
      this.dataset = {};
      this.listeners = {};
      this.textContent = "";
      this.innerHTML = "";
    }
    addEventListener(type, handler) { (this.listeners[type] ||= []).push(handler); }
    dispatch(type, event = {}) { for (const handler of this.listeners[type] || []) handler(event); }
    focus() { this.focused = true; }
    checkValidity() { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(this.value.trim()); }
    querySelectorAll() { return []; }
    remove() { this.removed = true; }
  }
  const ids = [
    "registrationForm", "studentTypeGroup", "returningVerification", "verificationName",
    "verificationEmail", "verifyStudent", "verificationButtonText", "verificationSpinner",
    "verificationMessage", "studentInformationLookup", "recoverStudentInformation", "recoveryMessage",
    "verificationSuccess", "classRegistrationDetails",
    "classRegistrationHeading", "studentProfileSection", "studentName", "parentEmail",
    "schoolName", "schoolGrade", "parentName", "parentPhone", "tshirtPurchaseGroup",
    "parentConsentSection", "program-information-heading", "books-heading",
    "tshirt-heading", "payment-heading"
  ];
  const fields = Object.fromEntries(ids.map((id) => [id, new Field(id)]));
  const names = {
    schoolName: "entry.986433280", schoolGrade: "entry.1501321346",
    parentName: "entry.60020519", parentPhone: "entry.798606852"
  };
  for (const [id, fieldName] of Object.entries(names)) fields[id].name = fieldName;
  const studentType = { value: "" };
  fields.registrationForm.elements = { namedItem: () => studentType };
  const scripts = [];
  const timers = new Map();
  let nextTimer = 0;
  const window = {};
  const document = {
    getElementById: (id) => fields[id],
    createElement: () => new Field("script"),
    head: { appendChild: (element) => scripts.push(element) }
  };
  vm.runInNewContext(script, {
    document, window, URLSearchParams, Date,
    setTimeout: (callback) => { const id = ++nextTimer; timers.set(id, callback); return id; },
    clearTimeout: (id) => timers.delete(id)
  });
  return {
    fields, studentType, scripts, timers,
    choose(value) { studentType.value = value; fields.studentTypeGroup.dispatch("change"); },
    respond(data) {
      const last = scripts.at(-1);
      const params = new URL(last.src).searchParams;
      window[params.get("callback")](data);
    }
  };
}

const tick = () => new Promise((resolve) => setImmediate(resolve));

test("valid match unlocks the existing form and submits skipped profile placeholders", async () => {
  const { fields, scripts, choose, respond } = registration();
  choose("Returning Student");
  assert.equal(fields.classRegistrationDetails.hidden, true);
  fields.verificationName.value = "  Test Student  ";
  fields.verificationEmail.value = " parent@example.com ";
  fields.verifyStudent.dispatch("click");
  fields.verifyStudent.dispatch("click");
  assert.equal(scripts.length, 1);
  assert.equal(fields.verifyStudent.disabled, true);
  assert.equal(fields.verificationSpinner.hidden, false);
  const params = new URL(scripts[0].src).searchParams;
  assert.equal(params.get("action"), "verify");
  assert.equal(params.get("studentName"), "Test Student");
  assert.equal(params.get("parentEmail"), "parent@example.com");
  respond({ success: true, verified: true, emailMatched: true, message: "Returning student verified." });
  await tick();
  assert.equal(fields.classRegistrationDetails.hidden, false);
  assert.equal(fields.studentInformationLookup.hidden, true);
  assert.equal(fields.studentProfileSection.hidden, true);
  assert.equal(fields.verificationSuccess.hidden, false);
  assert.equal(fields.studentName.value, "Test Student");
  assert.equal(fields.parentEmail.value, "parent@example.com");
  assert.equal(fields.parentConsentSection.hidden, true);
  assert.equal(fields["program-information-heading"].textContent, "1. Program Information");
  assert.equal(fields["books-heading"].textContent, "2. Steps Books Purchase");
  assert.equal(fields["tshirt-heading"].textContent, "3. T-Shirt Purchase");
  assert.equal(fields["payment-heading"].textContent, "4. Payment Info");
  const data = new Map();
  fields.registrationForm.dispatch("formdata", { formData: { set: (key, value) => data.set(key, value) } });
  for (const key of ["entry.986433280", "entry.1501321346", "entry.60020519", "entry.798606852"]) {
    assert.equal(data.get(key), "Returning-Student");
  }
  fields.studentName.value = "Changed";
  let prevented = false;
  fields.registrationForm.dispatch("submit", { preventDefault() { prevented = true; }, stopImmediatePropagation() {} });
  assert.equal(prevented, true);
});

test("recovery is offered only for a backend-confirmed email match", async () => {
  const { fields, scripts, choose, respond } = registration();
  choose("Returning Student");
  assert.equal(fields.studentInformationLookup.hidden, true);
  for (const [name, email, emailMatched] of [
    ["Test Student", "wrong@example.com", false],
    ["Wrong Student", "wrong@example.com", false],
    ["Wrong Student", "parent@example.com", true]
  ]) {
    fields.verificationName.value = name;
    fields.verificationEmail.value = email;
    fields.verifyStudent.dispatch("click");
    assert.equal(fields.studentInformationLookup.hidden, true);
    respond({ success: true, verified: false, emailMatched });
    await tick();
    assert.equal(fields.classRegistrationDetails.hidden, true);
    assert.match(fields.verificationMessage.innerHTML, /<strong>We could not verify your information in our records\.<\/strong>/);
    assert.match(fields.verificationMessage.innerHTML, /Please check the student name and parent\/guardian email address provided and try again\./);
    assert.equal(fields.verificationMessage.innerHTML.includes("If you are unsure of the registered information"), emailMatched);
    assert.equal(fields.verificationMessage.innerHTML.includes("<strong>Student Information on Record</strong>"), emailMatched);
    assert.match(fields.verificationMessage.innerHTML, /please contact the Hamilton Chess Club Team\./);
    assert.equal(fields.studentInformationLookup.hidden, !emailMatched);
    assert.equal(fields.verificationButtonText.textContent, "Retry Verification");
    assert.equal(fields.verifyStudent.disabled, false);
  }
  assert.equal(scripts.length, 3);
  choose("New Student");
  assert.equal(fields.studentInformationLookup.hidden, true);
});

test("missing name and invalid email do not contact the API", () => {
  const { fields, scripts, choose } = registration();
  choose("Returning Student");
  fields.verifyStudent.dispatch("click");
  assert.match(fields.verificationMessage.textContent, /student name/);
  fields.verificationName.value = "Test Student";
  fields.verificationEmail.value = "invalid";
  fields.verifyStudent.dispatch("click");
  assert.match(fields.verificationMessage.textContent, /valid parent email/);
  assert.equal(scripts.length, 0);
});

test("invalid email is reported when leaving the field and cleared when editing", () => {
  const { fields, scripts, choose } = registration();
  choose("Returning Student");
  fields.verificationEmail.value = "not-an-email";
  fields.verificationEmail.dispatch("blur");
  assert.match(fields.verificationMessage.textContent, /valid parent email/);
  fields.verificationEmail.value = "parent@example.com";
  fields.verificationEmail.dispatch("input");
  assert.equal(fields.verificationMessage.textContent, "");
  fields.verificationEmail.dispatch("blur");
  assert.equal(fields.verificationMessage.textContent, "");
  assert.equal(scripts.length, 0);
});

test("editing clears stale verification errors without clearing email errors on name edits", async () => {
  for (const id of ["verificationName", "verificationEmail"]) {
    const app = registration();
    app.choose("Returning Student");
    app.fields.verificationName.value = "Test Student";
    app.fields.verificationEmail.value = "parent@example.com";
    app.fields.verifyStudent.dispatch("click");
    app.scripts.at(-1).onerror();
    await tick();
    assert.match(app.fields.verificationMessage.textContent, /temporarily unavailable/);
    app.fields[id].dispatch("input");
    assert.equal(app.fields.verificationMessage.textContent, "");
  }

  const app = registration();
  app.choose("Returning Student");
  app.fields.verificationEmail.value = "invalid";
  app.fields.verificationEmail.dispatch("blur");
  app.fields.verificationName.dispatch("input");
  assert.match(app.fields.verificationMessage.textContent, /valid parent email/);
});

test("network, callback, timeout, and invalid-response errors fail closed and allow retry", async () => {
  for (const failure of ["network", "callback", "timeout", "invalid"]) {
    const app = registration();
    app.choose("Returning Student");
    app.fields.verificationName.value = "Test Student";
    app.fields.verificationEmail.value = "parent@example.com";
    app.fields.verifyStudent.dispatch("click");
    const request = app.scripts.at(-1);
    app.fields.studentInformationLookup.hidden = false;
    if (failure === "network") request.onerror();
    if (failure === "callback") request.onload();
    if (failure === "timeout") [...app.timers.values()][0]();
    if (failure === "invalid") app.respond({ success: true, verified: "true" });
    await tick();
    assert.equal(app.fields.classRegistrationDetails.hidden, true);
    assert.equal(app.fields.studentInformationLookup.hidden, true);
    assert.equal(app.fields.verificationMessage.textContent, "Verification is temporarily unavailable. Please try again in a few minutes or contact the Hamilton Chess Club Team for assistance.");
    assert.equal(app.fields.verifyStudent.disabled, false);
    assert.equal(request.removed, true);
  }
});

test("legacy verification responses work without exposing recovery without explicit confirmation", async () => {
  for (const emailMatched of [undefined, null, "true", 1, false]) {
    const app = registration();
    app.choose("Returning Student");
    app.fields.verificationName.value = "Test Student";
    app.fields.verificationEmail.value = "parent@example.com";
    app.fields.verifyStudent.dispatch("click");
    app.respond({ success: true, verified: false, emailMatched });
    await tick();
    assert.equal(app.fields.classRegistrationDetails.hidden, true);
    assert.equal(app.fields.studentInformationLookup.hidden, true);
    assert.match(app.fields.verificationMessage.innerHTML, /could not verify your information/);
    assert.doesNotMatch(app.fields.verificationMessage.innerHTML, /Student Information on Record/);
  }

  for (const emailMatched of [undefined, false]) {
    const app = registration();
    app.choose("Returning Student");
    app.fields.verificationName.value = "Test Student";
    app.fields.verificationEmail.value = "parent@example.com";
    app.fields.verifyStudent.dispatch("click");
    app.respond({ success: true, verified: true, emailMatched });
    await tick();
    assert.equal(app.fields.classRegistrationDetails.hidden, false);
    assert.equal(app.fields.studentInformationLookup.hidden, true);
  }
});

test("switching to new student cancels verification and preserves the new-student flow", async () => {
  const { fields, scripts, choose } = registration();
  choose("Returning Student");
  fields.verificationName.value = "Test Student";
  fields.verificationEmail.value = "parent@example.com";
  fields.verifyStudent.dispatch("click");
  choose("New Student");
  await tick();
  assert.equal(scripts[0].removed, true);
  assert.equal(fields.classRegistrationDetails.hidden, false);
  assert.equal(fields.studentProfileSection.hidden, false);
  assert.equal(fields.schoolName.disabled, false);
  assert.equal(fields.parentConsentSection.hidden, false);
  assert.equal(fields["program-information-heading"].textContent, "2. Program Information");
  assert.equal(fields["books-heading"].textContent, "3. Steps Books Purchase");
  assert.equal(fields["tshirt-heading"].textContent, "4. T-Shirt Purchase");
  assert.equal(fields["payment-heading"].textContent, "6. Payment Info");
  assert.equal(fields.verificationMessage.textContent, "");
  choose("Returning Student");
  assert.equal(fields.classRegistrationDetails.hidden, true);
});

async function failedVerification(app) {
  app.choose("Returning Student");
  app.fields.verificationName.value = "Test Student";
  app.fields.verificationEmail.value = "parent@example.com";
  app.fields.verifyStudent.dispatch("click");
  app.respond({ success: true, verified: false, emailMatched: true });
  await tick();
}

test("recovery submits the email once and shows a generic confirmation", async () => {
  const app = registration();
  await failedVerification(app);
  app.fields.recoverStudentInformation.dispatch("click");
  app.fields.recoverStudentInformation.dispatch("click");
  assert.equal(app.scripts.length, 2);
  assert.equal(app.fields.verifyStudent.disabled, true);
  const params = new URL(app.scripts[1].src).searchParams;
  assert.equal(params.get("action"), "recover");
  assert.equal(params.get("parentEmail"), "parent@example.com");
  assert.equal(params.has("studentName"), false);
  app.respond({ success: true, message: "Accepted" });
  await tick();
  assert.match(app.fields.recoveryMessage.innerHTML, /Request Submitted!/);
  assert.match(app.fields.recoveryMessage.innerHTML, /If the email address matches our records/);
  assert.equal(app.fields.recoverStudentInformation.hidden, true);
  assert.equal(app.fields.classRegistrationDetails.hidden, true);
  assert.equal(app.fields.verifyStudent.disabled, false);
});

test("recovery rejects changed details and allows retry after service errors", async () => {
  const app = registration();
  await failedVerification(app);
  app.fields.recoverStudentInformation.dispatch("click");
  app.respond({ success: false });
  await tick();
  assert.equal(app.fields.recoveryMessage.textContent, "We couldn't process your request right now. Please try again in a few minutes. If the problem persists, please contact the club for assistance. Alternatively, you may proceed with a new registration.");
  assert.equal(app.fields.recoverStudentInformation.disabled, false);
  assert.equal(app.fields.recoverStudentInformation.hidden, false);
  app.fields.recoverStudentInformation.dispatch("click");
  app.scripts.at(-1).onerror();
  await tick();
  assert.match(app.fields.recoveryMessage.textContent, /couldn't process/);
});

test("editing either field clears recovery eligibility, including changes without input events", async () => {
  for (const id of ["verificationName", "verificationEmail"]) {
    for (const dispatchInput of [true, false]) {
      const app = registration();
      await failedVerification(app);
      app.fields[id].value = id === "verificationEmail" ? "other@example.com" : "Other Student";
      if (dispatchInput) app.fields[id].dispatch("input");
      app.fields.recoverStudentInformation.dispatch("click");
      assert.equal(app.fields.studentInformationLookup.hidden, true);
      assert.equal(app.scripts.length, 1);
    }
  }
});

test("changed details during verification cannot display stale recovery", async () => {
  for (const id of ["verificationName", "verificationEmail"]) {
    const app = registration();
    app.choose("Returning Student");
    app.fields.verificationName.value = "Test Student";
    app.fields.verificationEmail.value = "parent@example.com";
    app.fields.verifyStudent.dispatch("click");
    app.fields[id].value = "changed";
    app.respond({ success: true, verified: false, emailMatched: true });
    await tick();
    assert.equal(app.fields.studentInformationLookup.hidden, true);
    assert.match(app.fields.verificationMessage.textContent, /details changed/);
    assert.equal(app.fields.verifyStudent.disabled, false);
  }
});

test("switching student type cancels a pending recovery request", async () => {
  const app = registration();
  await failedVerification(app);
  app.fields.recoverStudentInformation.dispatch("click");
  const request = app.scripts.at(-1);
  app.choose("New Student");
  await tick();
  assert.equal(request.removed, true);
  assert.equal(app.fields.studentInformationLookup.hidden, true);
  assert.equal(app.fields.recoveryMessage.textContent, "");
  assert.equal(app.fields.classRegistrationDetails.hidden, false);
});
