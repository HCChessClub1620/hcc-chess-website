(() => {
  const verificationUrl = "https://script.google.com/macros/s/AKfycbzQmiys3flDv4gjTSWaHfCtO2EwYfrwQ8VvWmWncyjGytTi4Dt_hiy5Jse0FRpax5r_Xw/exec";
  const form = document.getElementById("registrationForm");
  const studentType = form.elements.namedItem("entry.1900317233");
  const studentTypeGroup = document.getElementById("studentTypeGroup");
  const verification = document.getElementById("returningVerification");
  const name = document.getElementById("verificationName");
  const email = document.getElementById("verificationEmail");
  const button = document.getElementById("verifyStudent");
  const buttonText = document.getElementById("verificationButtonText");
  const spinner = document.getElementById("verificationSpinner");
  const message = document.getElementById("verificationMessage");
  const studentInformationLookup = document.getElementById("studentInformationLookup");
  const recoveryButton = document.getElementById("recoverStudentInformation");
  const recoveryMessage = document.getElementById("recoveryMessage");
  const success = document.getElementById("verificationSuccess");
  const details = document.getElementById("classRegistrationDetails");
  const heading = document.getElementById("classRegistrationHeading");
  const profile = document.getElementById("studentProfileSection");
  const studentName = document.getElementById("studentName");
  const parentEmail = document.getElementById("parentEmail");
  const skippedProfileFields = ["schoolName", "schoolGrade", "parentName", "parentPhone"]
    .map((id) => document.getElementById(id));
  const tshirtPurchaseGroup = document.getElementById("tshirtPurchaseGroup");
  const parentConsentSection = document.getElementById("parentConsentSection");
  const programHeading = document.getElementById("program-information-heading");
  const booksHeading = document.getElementById("books-heading");
  const tshirtHeading = document.getElementById("tshirt-heading");
  const paymentHeading = document.getElementById("payment-heading");
  let verifiedIdentity = null;
  let recoveryIdentity = null;
  let cancelRequest = null;
  let requestNumber = 0;
  let version = 0;

  function isVerified() {
    return verifiedIdentity !== null
      && studentName.value === verifiedIdentity.name
      && parentEmail.value === verifiedIdentity.email;
  }

  function updateRegistrationType() {
    const isReturning = studentType.value === "Returning Student";
    const verified = isReturning && isVerified();
    verification.hidden = !isReturning || verified;
    name.disabled = !isReturning || verified;
    email.disabled = !isReturning || verified;
    success.hidden = !verified;
    details.hidden = !studentType.value || (isReturning && !verified);
    details.dataset.studentType = studentType.value;
    heading.textContent = studentType.value ? `${studentType.value} Registration` : "";
    profile.hidden = isReturning;
    skippedProfileFields.forEach((field) => { field.disabled = isReturning; });
    tshirtPurchaseGroup.hidden = studentType.value === "New Student";
    parentConsentSection.hidden = isReturning;
    parentConsentSection.querySelectorAll("select, textarea").forEach((field) => {
      field.disabled = isReturning;
    });
    programHeading.textContent = `${isReturning ? "1" : "2"}. Program Information`;
    booksHeading.textContent = `${isReturning ? "2" : "3"}. Steps Books Purchase`;
    tshirtHeading.textContent = `${isReturning ? "3" : "4"}. T-Shirt Purchase`;
    paymentHeading.textContent = `${isReturning ? "4" : "6"}. Payment Info`;
  }

  function resetVerification() {
    version++;
    if (cancelRequest) cancelRequest();
    verifiedIdentity = null;
    name.value = "";
    email.value = "";
    name.readOnly = false;
    email.readOnly = false;
    studentName.readOnly = false;
    parentEmail.readOnly = false;
    button.disabled = false;
    buttonText.textContent = "Verify Returning Student";
    spinner.hidden = true;
    message.textContent = "";
    recoveryIdentity = null;
    studentInformationLookup.hidden = true;
    recoveryButton.hidden = false;
    recoveryButton.disabled = false;
    recoveryMessage.textContent = "";
    updateRegistrationType();
  }

  function request(action, fields) {
    return new Promise((resolve, reject) => {
      const callbackName = `hccReturningVerification_${Date.now()}_${++requestNumber}`;
      const params = new URLSearchParams({
        action,
        ...fields,
        callback: callbackName
      });
      const script = document.createElement("script");
      const timeout = setTimeout(() => finish(new Error("Verification timed out.")), 15000);
      let finished = false;

      function finish(error, result) {
        if (finished) return;
        finished = true;
        clearTimeout(timeout);
        script.remove();
        if (error) {
          window[callbackName] = () => { delete window[callbackName]; };
          setTimeout(() => { delete window[callbackName]; }, 60000);
        } else {
          delete window[callbackName];
        }
        cancelRequest = null;
        if (error) reject(error);
        else resolve(result);
      }

      cancelRequest = () => finish(new Error("Verification cancelled."));
      window[callbackName] = (result) => {
        if (!result || result.success !== true ||
            (action === "verify" && typeof result.verified !== "boolean")) {
          finish(new Error("Invalid service response."));
          return;
        }
        finish(null, result);
      };
      script.onerror = () => finish(new Error("Verification service unavailable."));
      script.onload = () => {
        if (window[callbackName]) finish(new Error("Verification callback was not received."));
      };
      script.src = `${verificationUrl}?${params.toString()}`;
      document.head.appendChild(script);
    });
  }

  studentTypeGroup.addEventListener("change", resetVerification);
  form.addEventListener("submit", (event) => {
    if (studentType.value === "Returning Student" && !isVerified()) {
      event.preventDefault();
      event.stopImmediatePropagation();
      verifiedIdentity = null;
      name.disabled = false;
      email.disabled = false;
      message.textContent = "Please verify your student information before registering as a returning student.";
      updateRegistrationType();
    }
  }, true);

  form.addEventListener("formdata", (event) => {
    if (studentType.value !== "Returning Student") return;
    skippedProfileFields.forEach((field) => event.formData.set(field.name, "Returning-Student"));
    ["entry.522550062", "entry.1218179894", "entry.1004726878", "entry.849719487", "entry.184834857"].forEach((fieldName) => {
      event.formData.set(fieldName, "Returning-Student");
    });
  });

  const emailError = "Please enter a valid parent email address.";
  function hasValidEmail() {
    return Boolean(email.value.trim()) && email.checkValidity();
  }

  function clearRecovery() {
    recoveryIdentity = null;
    studentInformationLookup.hidden = true;
    recoveryButton.hidden = false;
    recoveryMessage.textContent = "";
  }

  function clearRecoveryOnEdit() {
    if (recoveryIdentity) {
      clearRecovery();
    }

    if (message.textContent !== emailError) {
      message.textContent = "";
    }
  }

  name.addEventListener("input", clearRecoveryOnEdit);
  email.addEventListener("blur", () => {
    if (!email.disabled && !email.readOnly && !hasValidEmail()) {
      message.textContent = emailError;
    }
  });
  email.addEventListener("input", () => {
    clearRecoveryOnEdit();
    if (message.textContent === emailError) message.textContent = "";
    if (recoveryMessage.textContent === emailError) recoveryMessage.textContent = "";
  });

  button.addEventListener("click", async () => {
    if (button.disabled) return;
    clearRecovery();
    const studentNameValue = name.value.trim();
    const parentEmailValue = email.value.trim();
    if (!studentNameValue) {
      message.textContent = "Please enter the student name.";
      name.focus();
      return;
    }
    if (!hasValidEmail()) {
      message.textContent = emailError;
      email.focus();
      return;
    }

    button.disabled = true;
    const currentVersion = ++version;
    name.readOnly = true;
    email.readOnly = true;
    spinner.hidden = false;
    message.textContent = "Verifying your registration details. Please wait...";
    try {
      const result = await request("verify", { studentName: studentNameValue, parentEmail: parentEmailValue });
      const { verified } = result;
      const emailMatched = result.emailMatched === true;
      if (currentVersion !== version || studentType.value !== "Returning Student") return;
      if (name.value.trim() !== studentNameValue || email.value.trim() !== parentEmailValue) {
        message.textContent = "Your details changed. Please verify them again.";
        return;
      }
      if (verified) {
        studentName.value = studentNameValue;
        parentEmail.value = parentEmailValue;
        studentName.readOnly = true;
        parentEmail.readOnly = true;
        verifiedIdentity = { name: studentNameValue, email: parentEmailValue };
        message.textContent = "";
        updateRegistrationType();
      } else {
        message.innerHTML = "<strong>We could not verify your information in our records.</strong><p>Please check the student name and parent/guardian email address provided and try again.</p>" +
          (emailMatched ? "<p>If you are unsure of the registered information, please use <strong>Student Information on Record</strong> to request the registered student name(s) by email.</p>" : "") +
          "<p>If you continue to experience issues, please contact the Hamilton Chess Club Team.</p>";
        if (emailMatched) {
          recoveryIdentity = { name: studentNameValue, email: parentEmailValue };
          studentInformationLookup.hidden = false;
        }
        buttonText.textContent = "Retry Verification";
      }
    } catch (error) {
      if (currentVersion === version) {
        message.textContent = "Verification is temporarily unavailable. Please try again in a few minutes or contact the Hamilton Chess Club Team for assistance.";
        buttonText.textContent = "Retry Verification";
        studentInformationLookup.hidden = true;
      }
    } finally {
      if (currentVersion === version) {
        button.disabled = false;
        name.readOnly = false;
        email.readOnly = false;
        spinner.hidden = true;
      }
    }
  });

  recoveryButton.addEventListener("click", async () => {
    if (recoveryButton.disabled || button.disabled || studentInformationLookup.hidden) return;
    if (!recoveryIdentity || name.value.trim() !== recoveryIdentity.name || email.value.trim() !== recoveryIdentity.email) {
      clearRecovery();
      message.textContent = "Your details changed. Please verify them again.";
      return;
    }
    if (!hasValidEmail()) {
      recoveryMessage.textContent = emailError;
      email.focus();
      return;
    }

    const parentEmailValue = email.value.trim();
    const currentVersion = ++version;
    recoveryButton.disabled = true;
    button.disabled = true;
    name.readOnly = true;
    email.readOnly = true;
    recoveryMessage.textContent = "Submitting your request. Please wait...";
    try {
      await request("recover", { parentEmail: parentEmailValue });
      if (currentVersion !== version || studentType.value !== "Returning Student") return;
      if (email.value.trim() !== parentEmailValue) {
        recoveryMessage.textContent = "Your email address changed. Please submit your request again.";
        return;
      }
      message.textContent = "";
      recoveryButton.hidden = true;
      recoveryMessage.innerHTML = "<strong>Request Submitted!</strong><br><br>We have received your request. If the email address matches our records, your registered student information will be sent to your email shortly. Please check your inbox and spam folder.";
    } catch (error) {
      if (currentVersion === version) {
        recoveryMessage.textContent = "We couldn't process your request right now. Please try again in a few minutes. If the problem persists, please contact the club for assistance. Alternatively, you may proceed with a new registration.";
      }
    } finally {
      if (currentVersion === version) {
        recoveryButton.disabled = false;
        button.disabled = false;
        name.readOnly = false;
        email.readOnly = false;
      }
    }
  });

  resetVerification();
})();
