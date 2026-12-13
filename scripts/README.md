# Gallery album pages

Album data and photos are maintained in the `js/gallery-*.js` files. After changing
an album or the Rising Champions collection, run the following from the repository
root with Node.js 18 or later:

```text
node scripts/generate-gallery-pages.js
node --test tests/gallery-pages.test.js
```

Commit the generated album pages and sitemap with the data changes. The generator
reports obsolete generated pages for manual review rather than deleting them.
It also supports `--check` to verify that generated files are up to date.

## Tournament registration

Keep the linked Google Form's Tournament Section Group choices in sync with
the website's submitted values: `Grade K-3 Non-Rated`,
`Grade K-6 Non-Rated or USCF/WSCF (U500 Ratings)`, and
`Open WSCF/USCF (Above 500 Ratings)`. Keep the existing form
and question IDs so the website's submissions continue to match. Confirm
the form sends responses to the intended spreadsheet, then
submit a synthetic registration and verify the form response and spreadsheet
row. As on the class registration page, the form submits into a hidden frame
and shows the success popup when that frame loads, so the popup does not prove
that Google accepted the response; check the spreadsheet during testing.

## Returning student verification

The class registration page uses the deployed Apps Script verification API.
The Apps Script source is maintained in Google Apps Script, not this repository.
The API supports GET/JSONP and POST/JSON. A successful verification response
contains Boolean `verified` and `emailMatched` fields, with no student names.
The website shows recovery only when `verified` is false and
`emailMatched` is the Boolean `true`. Legacy responses without `emailMatched`
can still verify a student, but do not enable recovery. The recovery endpoint
independently searches the master sheet, sends all matching names only to the
matching email address, and returns a generic response. It retains the existing
per-email cooldown.

Deploy the backend **before** the website:

1. Back up the current Apps Script project. Confirm the spreadsheet ID, sheet
   ID and headers, and authorize spreadsheet and mail access if prompted.
2. In Apps Script, open **Deploy > Manage deployments**, edit the existing web
   app, select **New version**, and deploy with its existing execution and access
   settings. Confirm the existing web-app URL remains unchanged; if it changes,
   update `verificationUrl` in `js/returning-verification.js`.
3. Test the deployment using authorized synthetic records: matching name/email;
   a wrong name with a matching email; both wrong-email cases; and recovery for
   matching and nonmatching emails. Check JSON/JSONP responses contain no names,
   and confirm the email contains all associated names only for a matching
   address. Then publish the website and repeat the UI checks, including changing
   either field before retrying.

The email-match flag intentionally reveals whether an email is registered to
anyone able to call this public API. The per-email cooldown is not a complete
abuse or rate-limiting solution. Values sent via JSONP GET may appear in request
logs. Do not publish the master spreadsheet or use real student data in tests.

Before deploying the site, configure the Google Form to accept `Returning-Student`
for School Name, School Grade, Parent/Guardian Name and Parent Contact Number.
Returning registrations submit those values instead of asking the questions.
Verify that the deployed API handles any desired failure notification emails;
the website does not send them.

Also test an unavailable service and both registration types. A name and email
match does not prove email ownership, and direct Google Form submissions can
bypass the website's verification. Server-enforced verification would require
a server-controlled submission endpoint. The deployed Apps Script version has
not been confirmed; verify it returns no profile data before publishing.

### Server-side historical information

The requested email enrichment is not implemented in this repository. The
form-response email Apps Script must be reviewed before modifying it. Returning
registrations currently submit `Returning-Student` placeholders for skipped
profile, medical, and consent fields; those placeholders are not current
answers or consent. Any historical fallback must not present old consent or
medical information as current, write historical information into the response
sheet, or send sensitive history to untrusted recipients. Match both the student
name and parent email to the same record; handle absent or ambiguous matches
without using another student's information.
