# Isle Courseware

Isle Courseware is a branch of [CourseLit](https://github.com/codelitdev/courselit), the open-source learning management
system by CodeLit. It is the source code of a members' area for selling and teaching creative work, offered under the same
licence as CourseLit: the GNU Affero General Public License, version 3 ([LICENSE.md](LICENSE.md)).

It is a modified version and an independent project. CodeLit does not make, support or endorse it. If you want the original, use CourseLit.

## What is different from CourseLit

Based on CourseLit v0.74.6, changed from November 2026 on. Among the additions:

- **Courses:** activities with submissions and feedback, marks and grade bands, attendance, live sessions, mentors for each course
- **Products:** books, music, art and printed goods as well as courses; albums with a player and shuffle; a product's own look; brands
- **Buying:** a cart, choices at checkout, postage and parcels, tax invoices, part refunds, moving between membership plans
- **Calendar:** events for everyone, by invitation or only for yourself, with a calendar link
- **Protection:** acceptance of terms, access records sealed and time-stamped each day, and, with a program of your own, each person's own copy of files and lesson words
- **Accounts:** optional passwords, two-step sign-in, asking to leave
- **Themes** made from a few colours, and play counts that keep a number only, never who listened

## Try it

You need Docker. From this folder:

```sh
cp .env.example .env      # then fill it in
docker compose up -d --build
```

Open the address you set as `SITE_URL` and sign in with `SUPER_ADMIN_EMAIL`. The sign-in code is emailed; the example
settings catch all email in a test mailbox at http://localhost:8025.

This is a starting point for trying it out, not a finished server. Before real use, put it behind a web server with HTTPS that sets
`X-Forwarded-Proto` and `X-Forwarded-For`, use your own mail service, protect and back up the database, and choose new
secrets. File uploads need [MediaLit](https://github.com/codelitdev/medialit) (see `.env.example`); payments are set up in
the dashboard under Settings.

## Working with other websites and programs

**Connections** (dashboard, under Site settings, for people who manage the site): calendars kept elsewhere, shown beside this site's events in
everyone's My Calendar; links added to the signed-in menus, for everyone, for managers or for named people; and another website's menu and
footer, brought in from a small JSON file (its format is at the top of `apps/web/lib/menu-file.ts`).

Addresses other programs can read. None of them changes anything or lists people.

| Address | For | Answer |
|---|---|---|
| `/api/public/products`, `?ids=a,b` | anyone | products on sale: `id`, `title`, `page`, `open`, `free`, `price`. Unlisted ones only by id |
| `/api/public/posts?count=10`, `/api/public/posts/<id>` | anyone | public posts; one that is limited to members gives only its opening |
| `/api/public/events`, `?format=ics` | anyone | published and cancelled public events |
| `/api/me` | the signed-in person's own cookie | `{ signedIn, id, name, email, permissions, owner }` (`owner`: the site belongs to this account), or `{ signedIn: false }` |
| `/api/me/products?ids=a,b` | the same | `{ owned: [ids] }` |

The `/api/me` addresses give no cross-site access: they are for this site's own pages, and for a service of yours on the same address that passes the
person's cookie on. `/dashboard/mails/draft#…` starts a draft email from a link (see the top of that page's file); it never sends.

### Reading other sites safely
A calendar or menu file is read by the server itself, from an address a site manager typed. What limits that:

- Only people who manage the site can add an address, from the site's own pages.
- Only public https addresses on the usual port. This server's own network is refused, checked on the connection that is made, and again at each redirect.
- A few seconds and a set size at most. Nothing about members is sent: no cookie, no name, no address.
- What comes back is only data. Words are shown as words, script addresses are dropped, and a menu file is previewed before it changes anything.
- **`OUTSIDE_HOSTS`** (`.env`) names the only sites that may be read, or `none` switches it off. If you know which calendars you want, set it: a stolen manager
  account then can't point the server anywhere else.

A calendar can still show wrong or unpleasant events if the site it comes from is broken into. Only add ones you trust, and remove those you no longer use. A footer
picture is loaded by each visitor's browser from the site it is on, which can then see their internet address.

### Personal copies
Isle Courseware can hand each person their own copy of a product's files and words, made by a **separate program that you supply** (none comes with it). Set
`FINISH_PROGRAM` to its address and `FINISH_KEY` to a key both have, then switch it on under Records. Isle Courseware keeps the register of who has which copy.
Every request carries `Authorization: Bearer <key>`.

| Asked | Answer |
|---|---|
| `POST /file` with the header `X-Details`: base64url JSON `{ site, file, kind, number, owner, work, termsUrl, line, name, type, size }`, perhaps `Range`, and no body | the copy (200 or 206, with `Content-Length`, `Content-Type`, `X-Label`: its name in the register, and `X-Ending` when it is another kind of file), or 409: send the original |
| the same with the original as the body | the copy, or 422 `{ reason }`: this file can't be done (it is then given as it is, and the register says why) |
| `POST /words` `{ content, transcript, number }` | `{ content, transcript, label }`, or `{}` when there is nothing to do |
| `POST /find`, a form with `file`, `original`, `text`, `numbers` | `{ found: [{ number, code, how: [] }], notes: [] }` |
| `GET /health` | `{ ok: true }` |

Any other answer, or none, means nothing is handed out: people are asked to try again in a few minutes, and lessons open without their words until then.

## Settings worth knowing

All are in `.env.example`: `BUSINESS_TIME_ZONE` for dates on invoices and orders, `SOURCE_VERSION` and `SOURCE_URL` for the "Source code" link, `DATA_NAME` only when
moving a site here from another version of the program.

## Tests

```sh
sh services/test/run.sh                    # everything
sh services/test/run.sh graphql/lessons    # only tests whose path matches
```

## Names

The licence covers the code. It gives no right to use the name, logo or branding of any site that runs Isle Courseware, or of
CourseLit. If you run or share your own version, give it a name of your own. See [NOTICE.md](NOTICE.md).

The code is offered as it is, with no support and no warranty.
