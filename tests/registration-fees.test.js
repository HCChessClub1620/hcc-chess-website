const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const script = fs.readFileSync(path.join(__dirname, "..", "js", "main.js"), "utf8");

function registration(testDate = [2026, 10, 25, 12], tournament = false, endpoint = "") {
  class Field {
    constructor(value = "") {
      this.value = value;
      this.checked = false;
      this.disabled = false;
      this.style = {};
      this.listeners = {};
      this.parentElement = { style: {}, classList: { toggle() {} } };
    }

    addEventListener(type, listener) {
      (this.listeners[type] ||= []).push(listener);
    }

    dispatchEvent(event) {
      for (const listener of this.listeners[event.type] || []) listener.call(this, event);
    }

    setCustomValidity(message) {
      this.validationMessage = message;
    }

    focus() {}
  }

  const fields = Object.fromEntries([
    "paymentMethod", "paymentSection", "chessLevel", "familyDiscount",
    "tshirtPurchase", "tshirtSize", "tshirtSizeGroup", "stepBookPurchaseYes",
    "stepBookPurchaseNo", "stepBookPurchaseGroup", "registrationForm"
  ].map((id) => [id, new Field()]));
  if (tournament) {
    delete fields.chessLevel;
    fields.feeMessage = new Field();
    fields.submitButton = new Field();
    fields.registrationForm.querySelector = () => fields.submitButton;
    fields.registrationForm.removeAttribute = () => {};
  }
  fields.tshirtSize.querySelector = () => ({ value: "No T Shirt Needed (Opt Out)" });
  const student = new Field();
  fields.studentTypeGroup = student;
  fields.registrationForm.elements = { namedItem: () => student };
  const level = new Field();
  const books = [
    ["book-stepping-stones", "Stepping Stones"],
    ["book-step1", "Step 1"],
    ["book-step1-plus", "Step 1 - Plus"],
    ["book-step2", "Step 2"],
    ["book-step2-extra", "Step 2 - Extra"],
    ["book-coach-recommendation", "Contact Coach for Recommendation"]
  ].map(([id, value]) => {
    const book = new Field(value);
    fields[id] = book;
    return book;
  });
  let initialize;
  const document = {
    addEventListener(type, listener) {
      if (type === "DOMContentLoaded") initialize = listener;
    },
    getElementById(id) { return fields[id] || null; },
    querySelector(selector) {
      if (selector === 'select[name="entry.1459360062"]') return level;
      return null;
    },
    querySelectorAll(selector) {
      return selector === '#recommendedBooksGroup input[type="checkbox"]' ? books : [];
    }
  };
  class TestDate extends Date {
    constructor(...args) {
      super(...(args.length ? args : testDate));
    }
  }
  const window = { location: { search: "" }, addEventListener() {} };
  vm.runInNewContext(script, {
    document, window, Date: TestDate, URLSearchParams, console,
    localStorage: { getItem() { return null; } },
    Event: class { constructor(type) { this.type = type; } }
  });
  initialize();

  function change(field, value) {
    field.value = value;
    field.dispatchEvent({ type: "change" });
  }
  function check(field, checked) {
    field.checked = checked;
    field.dispatchEvent({ type: "change" });
  }
  function submitFormData() {
    const values = new Map();
    for (const book of books) {
      if (book.checked && !book.disabled) {
        const selected = values.get("entry.1301409583") || [];
        selected.push(book.value);
        values.set("entry.1301409583", selected);
      }
    }
    const formData = {
      delete(name) { values.delete(name); },
      append(name, value) {
        const current = values.get(name) || [];
        current.push(value);
        values.set(name, current);
      },
      set(name, value) { values.set(name, [value]); },
      getAll(name) { return values.get(name) || []; }
    };
    fields.registrationForm.dispatchEvent({ type: "formdata", formData });
    return formData;
  }
  return {
    fields, student, level, change, check, submitFormData,
    output: () => fields.paymentSection.innerHTML
  };
}

test("book prices update with student type, purchases and multiple selections", () => {
  const { fields, student, level, change, check, output } = registration();
  change(student, "New Student");
  change(fields.chessLevel, "Beginner");
  change(fields.familyDiscount, "Yes");
  change(fields.paymentMethod, "Venmo");
  change(level, "Stepping Stones");
  assert.match(output(), /Books: \$0\.00<br>Subtotal: \$100\.00/);
  check(fields["book-step1"], true);
  assert.match(output(), /Books: \$12\.99<br>Subtotal: \$112\.99/);
  change(student, "Returning Student");
  change(fields.tshirtPurchase, "Yes");
  assert.match(output(), /Books: \$25\.98<br>Subtotal: \$139\.48/);
  change(level, "Step 2");
  check(fields["book-step1-plus"], true);
  check(fields["book-step2-extra"], true);
  assert.match(output(), /Books: \$40\.97<br>Subtotal: \$154\.47/);
  check(fields.stepBookPurchaseNo, true);
  assert.match(output(), /Books: \$0\.00<br>Subtotal: \$113\.50/);
});

test("new student Stepping Stones-only selection is complimentary, but adding Step 1 is a purchase", () => {
  const { fields, student, level, change, check, submitFormData } = registration();
  change(student, "New Student");
  change(level, "Stepping Stones");

  assert.equal(fields.stepBookPurchaseNo.checked, true);
  assert.equal(fields.stepBookPurchaseYes.checked, false);
  const complimentarySubmission = submitFormData();
  assert.deepEqual(complimentarySubmission.getAll("entry.1257403535"), ["No"]);
  assert.deepEqual(complimentarySubmission.getAll("entry.1301409583"), ["Stepping Stones"]);

  check(fields["book-step1"], true);
  assert.equal(fields.stepBookPurchaseYes.checked, true);
  assert.equal(fields.stepBookPurchaseNo.checked, false);
  const paidSubmission = submitFormData();
  assert.deepEqual(paidSubmission.getAll("entry.1257403535"), ["Yes"]);
  assert.deepEqual(paidSubmission.getAll("entry.1301409583"), ["Stepping Stones", "Step 1"]);

  check(fields["book-step1"], false);
  assert.equal(fields.stepBookPurchaseNo.checked, true);
  assert.equal(fields.stepBookPurchaseYes.checked, false);
});

test("Square processing includes the book total and prompts for the payable amount", () => {
  const { fields, student, level, change, output } = registration();
  change(student, "New Student");
  change(fields.chessLevel, "Beginner");
  change(fields.familyDiscount, "Yes");
  change(level, "Step 1");
  change(fields.paymentMethod, "Credit/Debit Card(Square)");
  assert.match(output(), /Books: \$12\.99<br>Subtotal: \$112\.99/);
  assert.match(output(), /Total Amount Due: <strong>\$117\.16/);
  assert.match(output(), /Enter \$117\.16 on the Square payment page/);
});

test("Stepping Stones does not produce a total until student type is chosen", () => {
  const { fields, level, change, output } = registration();
  change(fields.chessLevel, "Beginner");
  change(level, "Stepping Stones");
  change(fields.paymentMethod, "Credit/Debit Card(Square)");
  assert.match(output(), /Select the student type to calculate the Stepping Stones price/);
  assert.doesNotMatch(output(), /Total Amount Due|btn-payment/);
});

test("regular class pricing includes returning-student Stepping Stones", () => {
  const { fields, student, level, change, output } = registration([2026, 11, 28, 12]);
  change(student, "Returning Student");
  change(fields.chessLevel, "Beginner");
  change(fields.familyDiscount, "No");
  change(level, "Stepping Stones");
  change(fields.paymentMethod, "Zelle");
  assert.match(output(), /Books: \$12\.99<br>Subtotal: \$137\.99/);
});

test("class Early Bird cutoff is Dec 27 and regular pricing starts Dec 28 for every level", () => {
  const earlyFees = {
    Beginner: "110.00",
    Intermediate: "125.00",
    Advanced: "125.00"
  };
  const regularFees = {
    Beginner: "125.00",
    Intermediate: "140.00",
    Advanced: "140.00"
  };

  for (const levelName of Object.keys(earlyFees)) {
    const early = registration([2026, 11, 27, 23, 59, 59, 999]);
    early.change(early.student, "New Student");
    early.change(early.fields.chessLevel, levelName);
    early.change(early.fields.familyDiscount, "No");
    early.change(early.level, levelName === "Beginner" ? "Stepping Stones" : "Step 1");
    early.change(early.fields.paymentMethod, "Zelle");
    assert.match(early.output(), new RegExp(`${levelName} Program Registration Fee: \\$${earlyFees[levelName]}`));

    const regular = registration([2026, 11, 28, 0, 0, 0, 0]);
    regular.change(regular.student, "New Student");
    regular.change(regular.fields.chessLevel, levelName);
    regular.change(regular.fields.familyDiscount, "No");
    regular.change(regular.level, levelName === "Beginner" ? "Stepping Stones" : "Step 1");
    regular.change(regular.fields.paymentMethod, "Zelle");
    assert.match(regular.output(), new RegExp(`${levelName} Program Registration Fee: \\$${regularFees[levelName]}`));
  }
});

test("tournament pricing changes after Dec 17 and Square shows the payable total", () => {
  const early = registration([2026, 11, 17, 23, 59, 59, 999], true);
  early.change(early.fields.paymentMethod, "Credit/Debit Card(Square)");
  assert.equal(early.fields.feeMessage.textContent, "Tournament registration fee: $15.");
  assert.match(early.output(), /Tournament Registration Fee: \$15\.00/);
  assert.match(early.output(), /Square Processing Fee: <strong>\$0\.83/);
  assert.match(early.output(), /Enter \$15\.83 on the Square payment page/);

  const regular = registration([2026, 11, 18, 0, 0, 0, 0], true);
  regular.change(regular.fields.paymentMethod, "Venmo");
  assert.equal(regular.fields.feeMessage.textContent, "Tournament registration fee: $20.");
  assert.match(regular.output(), /Please send \$20\.00/);
});

test("tournament registration submits directly to Google and offers current sections", () => {
  const page = fs.readFileSync(path.join(__dirname, "..", "pages", "tournament-register", "index.html"), "utf8");
  const tournamentPage = fs.readFileSync(path.join(__dirname, "..", "pages", "tournaments", "index.html"), "utf8");
  assert.match(page, /<form id="registrationForm"[^>]+docs\.google\.com\/forms\/d\/e\/[^"]+\/formResponse"[^>]+method="POST"/);
  assert.match(page, /<form id="registrationForm"[^>]+target="hidden_iframe"/);
  assert.match(page, /<iframe name="hidden_iframe" id="hidden_iframe"/);
  assert.match(page, /Tournament Registration Successfully Submitted !!/);
  assert.doesNotMatch(page, /_blank|kingregistration|entry\.1233763181/i);
  assert.match(page, /<option value="Grade K-3 Non-Rated">Grade K-3 Non-Rated<\/option>/);
  assert.match(page, /<option value="Grade K-6 Non-Rated or U500 Ratings">Grade K-6 Non-Rated or U500 Ratings<\/option>/);
  assert.match(page, /<option value="Open \(Above 500 Ratings\)">Open \(Above 500 Ratings\)<\/option>/);
  assert.doesNotMatch(page, /<option value="Open">/);
  assert.equal((tournamentPage.match(/href="\.\.\/tournament-register\/" class="deadline"/g) || []).length, 2);
});

test("internal tournament page retains registration links and is linked from the site", () => {
  const root = path.join(__dirname, "..");
  const page = fs.readFileSync(path.join(root, "pages", "HCCtournaments", "index.html"), "utf8");
  const home = fs.readFileSync(path.join(root, "index.html"), "utf8");
  const events = fs.readFileSync(path.join(root, "pages", "events", "index.html"), "utf8");
  const sitemap = fs.readFileSync(path.join(root, "sitemap.xml"), "utf8");

  assert.match(page, /<link rel="canonical" href="https:\/\/hamiltonchessclub\.org\/pages\/HCCtournaments\/"/);
  assert.equal((page.match(/href="\.\.\/tournament-register\/" class="deadline"/g) || []).length, 2);
  assert.equal((home.match(/href="\/pages\/HCCtournaments\/"/g) || []).length, 2);
  assert.match(events, /href="\/pages\/HCCtournaments\/"/);
  assert.match(sitemap, /<loc>https:\/\/hamiltonchessclub\.org\/pages\/HCCtournaments\/<\/loc>/);
});
