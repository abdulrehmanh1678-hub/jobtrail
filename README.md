# JobTrail

A Chrome extension that saves a job post in one click and follows each application from saved to offer.

[![CI](https://github.com/abdulrehmanh1678-hub/jobtrail/actions/workflows/ci.yml/badge.svg)](https://github.com/abdulrehmanh1678-hub/jobtrail/actions/workflows/ci.yml)

![The board, with job cards in five columns from Saved to Closed](docs/board.png)

Looking for work means dozens of tabs and a spreadsheet that is always a week behind. JobTrail fills that spreadsheet in for you: open a job post, press the button, and the title, company, location, salary and deadline are already there.

- **One click to save.** The popup reads the job from the page and lets you correct it first.
- **A board you can drag.** Saved, Applied, Interviewing, Offer, Closed, with notes, contacts and a dated history.
- **Follow-ups that find you.** The toolbar icon shows how many are due today.
- **Your spreadsheet still works.** Import and export CSV, with a preview of what will change.
- **Nothing leaves the browser.** There is no server and no account, and Chrome itself blocks the extension from making network requests.

<table>
  <tr>
    <td><img src="docs/popup.png" alt="The popup, filled in from a job page" width="380"></td>
    <td><img src="docs/popup-guessed.png" alt="The popup on a page without job data, with guessed fields marked" width="380"></td>
  </tr>
  <tr>
    <td>A page that publishes its job data</td>
    <td>A page that doesn't: guesses are marked, so you know what to check</td>
  </tr>
</table>

![A job's details beside the board: stage, follow-up date, notes and history](docs/details.png)

![Statistics: interview rate, typical wait and applications sent each week](docs/numbers.png)

## Try it

You need [Node.js](https://nodejs.org) 22.22 or newer, and Chrome 116 or newer.

```sh
git clone https://github.com/abdulrehmanh1678-hub/jobtrail.git
cd jobtrail
npm ci
npm run build
```

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Choose **Load unpacked** and pick the `dist` folder.
3. Pin JobTrail to the toolbar, open a job post and click the icon, or press <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>J</kbd>.

To look around first, click **Open board** in the popup and load the example jobs. Every company in them is invented, and one click removes them.

## Permissions

None of these shows a warning when you install the extension.

| Permission | Why it's needed |
| --- | --- |
| `activeTab` | To read the page you are on, only when you open the popup, and only that tab. |
| `scripting` | To run the function that reads the page. |
| `storage` | To keep your jobs in the browser. |
| `alarms` | To update the follow-up count once an hour. |

It asks for access to no websites, so it can't see your browsing. A test checks that Chrome refuses to let it read a page you haven't asked it to read.

## How it reads a page

```
job page ──▶ collectPage()  ──▶ extractJob() ──▶ popup form ──▶ chrome.storage
             in the page        in the popup      you check
             reads raw text     works it out      and correct
```

1. **Job data.** Many sites publish a [schema.org `JobPosting`](https://schema.org/JobPosting) for search engines. JobTrail reads it as JSON-LD, microdata or RDFa, and copes with broken JSON, HTML that was escaped twice, nested graphs and pages that list several jobs. The tests include schema.org's own example in all three forms.
2. **The page itself.** If something is missing, it looks at the heading, the page title ("Data Analyst at Quillstone") and elements named after a company or location. Whatever comes from here is marked as a guess.
3. **You.** Nothing is saved until you press the button.

If the data names a different job from the heading, which happens on sites that swap posts without reloading, the popup says so.

## Decisions worth knowing about

**Page text is never trusted.** Job posts are written by strangers. The function inside the page only copies text, with a size limit on everything. The extension strips markup, control characters and hidden direction marks, saves only `http` and `https` links, and always shows page text as text. The linter rejects `innerHTML` and `dangerouslySetInnerHTML`.

**The privacy claim is enforced.** The content security policy sets `connect-src 'none'`, so Chrome itself blocks requests. A browser test tries one and checks that it fails.

**CSV files are safe to open.** A cell that starts with `=`, `+`, `-` or `@` runs as a formula in a spreadsheet, so a job title could carry one. Export puts an apostrophe in front and import takes it off again, and a test checks that nothing changes on the round trip.

**Two windows can't overwrite each other.** Each job has its own storage key. A save changes only the fields you edited, on the newest stored copy, under a lock.

**The history stays honest.** Dragging a card back a stage counts as fixing a mistake, so the later step is dropped and doesn't inflate your interview rate.

**Unclear dates stay blank.** In an imported file, 03/04/2026 could be March or April. JobTrail tells you which row it was and doesn't guess.

## Tests

| Command | What it does |
| --- | --- |
| `npm test` | 151 unit and interface tests with Vitest and Testing Library |
| `npm run e2e` | Browser tests on the built extension in real Chromium |
| `npm run lint`, `npm run typecheck` | ESLint and strict TypeScript |
| `npm run package` | Zips the build into `release/`, after `npm run build` |

The browser tests press the real keyboard shortcut with `xdotool`, because that is what makes Chrome grant access to the tab. So they test the extension exactly as it ships, with no extra permissions added for the test. They need Linux with an X display:

```sh
npx playwright install chromium
sudo apt-get install xdotool xvfb
npm run build
xvfb-run -a -s "-screen 0 1400x900x24" npm run e2e
```

The job pages in `tests/fixtures` are invented, apart from the example that schema.org publishes.

## Publishing it

`npm run build && npm run package` makes the zip that the [Chrome Web Store](https://developer.chrome.com/docs/webstore/publish) takes. CI also attaches it to every run. The store asks for a developer account, a reason for each permission (the table above has them) and a privacy policy, which can be [PRIVACY.md](PRIVACY.md).

## What it doesn't do

- It doesn't sync between computers. Export a CSV and import it on the other one.
- It doesn't apply for jobs or collect posts in bulk. It reads one page, when you ask.
- It can't read a post that a site shows inside a frame from another address, or in a PDF. You can still type those in.

## Built with

TypeScript, React, Vite, Vitest and Playwright. React is the only library in the shipped extension.

## Licence

[MIT](LICENSE)
