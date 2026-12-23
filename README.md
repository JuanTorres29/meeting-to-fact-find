# Meeting to fact-find

A mortgage adviser records the first meeting with a client. This turns the recording into the fact-find, keeps the words behind every answer and lists what is missing.

**[Open it in the browser](https://juantorres29.github.io/meeting-to-fact-find/)**: press play and watch the form fill in, or click the time next to an answer to hear it.

![The fact-find, next to the meeting it came from](preview.png)

| Tab | What it does |
| --- | --- |
| Fact-find | Every answer, with its moment. You correct it, confirm it or delete it, and the figures follow |
| To ask | What the client didn't know, and what wasn't found in the meeting |
| To research | What to check with lenders, worked out from the answers. It never names a lender or suggests a mortgage |
| Tasks | What each side promised to do |
| Drafts | A summary for the file, an email to the client, an anonymous question for a lender, the recommendation letter and the message for completion day. The wording is fixed, as a firm would approve it, and a sentence only appears when the form has its answer. The letter waits until the adviser records the mortgage chosen and the reason |
| History | What was done, by whom, and what was refused before it reached the form |

## How an answer reaches the form

1. The recording becomes words, each with its time and how clear it was. Every figure is listened to twice, and the answer says so when the two don't agree.
2. The two voices are told apart by their sound.
3. A language model reads the meeting five times. An answer stays if at least three readings agree and its words are in the recording, exactly as said. A figure has to be in those words too.
4. Everything else is left blank, or marked with the reason.

## How often it is right

Five invented meetings, with the right answers written down before anything ran. This is what came out the first time each of the last three was read:

| Meeting | Right | Wrong | Left blank |
| --- | --- | --- | --- |
| Owen | 27 | 3 | 1 |
| Lucy and Tom | 37 | 0 | 0 |
| Marcus and Priya | 39 | 2 | 2 |
| **The three** | **103** | **5** | **3** |

Every mistake became a rule. Three that show what to watch for:

- **The sound.** In the first meeting, "two hundred and forty a month" for a car was transcribed as £240,000. That is why figures are listened to twice.
- **Two prices together.** "They're asking £185,000. I've offered £178": the asking price went into the form instead of the offer.
- **The meaning.** "She pays a bit off each month" was taken as a credit card cleared every month.

The page shows the five meetings read again with all the rules: 172 right, none wrong and 3 left blank. A new meeting will still bring a new kind of mistake, so every answer waits for the adviser to confirm it.

## What to expect from real meetings

These recordings are clean and have two voices. Real ones have noise, accents and people talking at once, so the same count has to be done again with them. The clients are invented and the voices are synthetic. Nothing here is mortgage advice.

This repository has the page and what was read from each meeting. The code that reads a recording isn't public.

The typeface is Atkinson Hyperlegible Next, under the [SIL Open Font License](OFL.txt).
