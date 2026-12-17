# Intent: Tagged Todos

Confirmed with the owner in the Define interview on 17 December 2026.

|                  |                                                                                                                                                                                                                           |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Name**         | `factory-sandbox` (repo), shown as **Tagged Todos**                                                                                                                                                                       |
| **Platforms**    | `web` and `api` (Milestone 1)                                                                                                                                                                                             |
| **Outcome**      | One shared todo list on the web. A visitor adds a todo with up to 5 tags, ticks it done or undone, deletes it, and clicks a tag to see only the todos that have that tag.                                                 |
| **User**         | The owner, testing the factory. The product is a toy for Milestone 1's Checkpoint 6; anyone with the URL can use it.                                                                                                      |
| **Why now**      | Release has been proven on this sandbox. This checks Define and Build on a real but tiny spec.                                                                                                                            |
| **Success**      | The factory builds it from about 3 issues without asking anything, and the live page does all four actions: add, tick, delete, filter.                                                                                    |
| **Constraint**   | About 3 issues. Todos live in the API's memory, so every deploy or restart empties the list. No database and no sign-in. Caps: 50 todos (lowered from 100 at the Gate 1 review), 200 characters of text, 5 tags per todo. |
| **Out of scope** | Accounts, keeping todos across deploys, editing a todo after it's added, filtering by more than one tag, search, due dates, mobile or desktop apps.                                                                       |

## Interview answers

1. **Core loop:** add a todo with tags, mark it done or undone, delete it, filter the list by one tag.
2. **Storage:** in the API's memory; lost on every deploy or restart. No database.
3. **Accounts:** none. One shared list for everyone with the URL, with size caps against abuse.
4. **Title:** Tagged Todos. The repo name stays `factory-sandbox`.
5. **Platforms:** web and API only; no native app.

## Assumptions made without asking

- The filter shows one tag at a time; clicking it again (or "All") clears it.
- Newest todos are listed first.
- Tags are trimmed and lower-cased, so `Home` and `home` are the same tag.

## Changed at the Gate 1 review

- The todo cap is 50, not 100: the owner's review on the spec PR (#28) lowered it, since 50 is
  plenty for a demo and halves the worst case in memory.
