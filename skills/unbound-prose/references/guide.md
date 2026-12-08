# The user guide (`src/guide/`)

## Who decides

`docs/guide.md` owns the guide: its structure, the frame rule, and the "Copy
voice" section, which includes the dash ban that `src/guide/copy.test.ts`
enforces. Read it first.

The owner has since made two decisions about wording that the chapters on disk
do not follow yet. They apply to new and revised copy. The existing chapters
predate them and will be changed in a later PR, so do not treat a chapter as a
model for either point.

## The owner's two decisions

**Name the entity.** The subject of guide copy is a user, a group, a rule, an
app. Write "a user" or "the user". Do not use a personal name or a gendered
pronoun for the subject. The owner's own example of the wording is "See why a
user is in each group".

A fixture's name can still appear where the copy points at something on screen,
such as a row label the reader can see in the frame. The sentence around it is
about the user.

**The title leads.** A chapter's title is the first thing on the page. A
promise-style line, such as "See why a user is in each group", belongs inside
the page as an example of what the reader can do there. It does not sit over
the title as a headline.

## The voice

Warm, brief and in the second person, as `docs/guide.md` says. Tell the reader
what to do and what they will see. Name things the way the panel names them, so
the reader can find the same word on screen.

The guide is where a new admin meets the panel's terms, so it is the surface
where defining a term in passing matters most.
The Rules chapter in `src/guide/chapters/rules.tsx` does it in one line: "A group rule is a
sentence about people: whoever matches its condition goes into its target
groups."

Another line to learn from is the History chapter in `src/guide/chapters/history.tsx`: "Every
write this panel makes gets an entry in History: who, what, and when." It is a
promise the reader can check.

## The tells that show up here

- **A name or a pronoun as the subject.** See the first decision above.
- **The slogan headline.** Three beats, or two short sentences built to
  rhyme.
- **The claims lecture.** A clause explaining the panel's principles.
  `docs/guide.md` says certainty is mentioned only in passing.
- **The colon in every sentence.** The dash ban pushed the habit into colons.
  Use a full stop when the second half can stand alone.

## Before and after

### A pronoun as the subject

Before, `src/guide/chapters/users.tsx:334`:

> Rule on Engineering Staff: one rule names her, and every clause of its
> condition holds against her profile today.

After:

> Rule on Engineering Staff: one rule names the user, and every clause of its
> condition holds against the user's profile today.

Before, `src/guide/chapters/users.tsx:337`:

> Direct on Incident Commanders: someone added her by hand, and no rule targets
> this group.

After:

> Direct on Incident Commanders: someone added the user by hand, and no rule
> targets this group.

### A headline over the title

Before, `src/guide/chapters.ts:84`, shown above the chapter title "Users":

> Why does she have this?

After: the title "Users" leads the page. Inside the page, as an example of
what the reader can do:

> See why a user is in each group.

### A slogan

Before, `src/guide/chapters.ts:127`:

> Scope it, shape it, ship it.

After: no headline. The line under it, at `src/guide/chapters.ts:129`, already
says what the reader does: "Pick the entity, narrow it with a filter, choose
the columns, and download the evidence as CSV."

### The claims lecture

Before, `src/guide/chapters/users.tsx:321`:

> The line above the rows counts what is on screen and says when Okta held the
> rest back, so a page is never passed off as a total.

After:

> The line above the rows counts what is on screen and says when Okta held the
> rest back.

## Before you finish

Run `src/guide/copy.test.ts` and `src/guide/chapters.test.ts`. The second one
pins the shape of chapter titles, so a title change that breaks it needs the
owner's say before the test moves.
