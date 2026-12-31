# Spendable

A small budgeting app that answers one question: **how much can I safely spend until payday?**

It's in English and Latin American Spanish, for US dollars or Colombian pesos. It runs in the browser, works offline, and can be installed on a phone or computer. There is no account and no server. Your budget is saved only on the device you use, never in this project.

## How it works

You enter your paycheck, bills and savings once. If your income varies, you add it when it arrives instead. After that, adding an expense takes an amount and a category. The rules behind the number are in [docs/money-rules.md](docs/money-rules.md).

## What's in here

| Path | What it is |
|---|---|
| `app/` | The app itself. Only this folder is published. |
| `app/js/engine.js` | Every money rule, kept apart from the screens |
| `app/js/es.js` | The Spanish for every text. The English is written where it's used. |
| `app/sw.js` | Keeps a copy of the app on the device for offline use. New files must be added to its list. |
| `publish/stamp.py` | Marks the offline copy, so a phone never mixes files from two versions |
| `tests/` | Checks for the money rules |
| `docs/` | The rules and the build plan |
| `.github/workflows/app.yml` | Runs the checks, then publishes the app |

There is nothing to install or build. It's plain HTML, CSS and JavaScript.

## Making a change

1. Each change starts as an issue and becomes a pull request.
2. The money checks run by themselves on every pull request.
3. Merging it publishes the new version, as long as the checks pass.

To run the checks yourself, use `node tests/run.js`, or serve this folder and open `/tests/` in a browser.
