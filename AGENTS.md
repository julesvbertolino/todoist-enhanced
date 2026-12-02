# Development guardrail

For every change that introduces or changes automatic network work, effects, polling, subscriptions, pagination or retries, trace all triggers and dependencies before implementation. Verify that rerenders, invalidation, remounts, retries, multiple windows and cancellation cannot cause repeated scans or unbounded request traffic. Bound the number and rate of requests, deduplicate where appropriate, respect server backoff, and add a meaningful regression test. Do not fetch historical data automatically for a purely decorative interface element.

# Changelog writing

Before writing a release entry, follow the rules at the top of `CHANGELOG.md`. In short:

- The title is centred on the user and says plainly what changes in their experience (what they can do or see), never how it is built. Someone who has not seen the screen must understand it.
- Each line carries one badge: 🆕 New for something the app could not do before, 🎨 Better for a change to an existing feature, 🐛 Fix for a bug that is gone.
- Each release should contain something visible and, ideally, one invisible improvement (code lightening, performance), kept to one such task per release.
