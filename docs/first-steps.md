# First steps

For the owner of a new site, after it is installed and the first account
exists. Everything here is done in the admin screen, at `/admin` on your
site. Nothing needs a terminal.

## 1. Begin with something on the page

A new site has no home page. The dashboard offers two ways to begin:

- **Copy a site.** If you already have a website, type its address. Its
  public pages, posts, pictures and logo are rebuilt here as drafts in the
  new design. See [Copying a site](#copying-a-site) below.
- **Add the sample site.** A home page, an About page, two posts, two
  programs, an event and a donation project. Edit them or move them to the
  trash.

Or open **Pages** and create a page with the address left empty: that is
the home page.

## 2. Make it yours

- **Site details**: your name, logo, contact details and the legal line in
  the footer.
- **Menus**: the links in the header and footer, and the header button.
- **Design**: colors, fonts and corner rounding. Start from a preset, then
  adjust. The screen warns when text would be hard to read.

- **Languages**: the languages the site is written in. See below.

Each of these keeps its earlier versions, and any version can be restored.

### More than one language

A new site is in English, with addresses such as `/about`. Under
**Languages** you can change that:

- Add a language with its code and its name as visitors should see it, for
  example `es` and `Español`. The first language in the list is the main
  one.
- With more than one language, every address starts with the language
  code: `/en/about`, `/es/about`. The address without a code leads on to
  the main language. A site with one language can show its code in its
  addresses too, with the box under the list.
- Each page, post, event and other item is written in one language. Open
  it and choose **Translate into …** to start its translation: a draft in
  the other language, at the same address, that starts as a copy for you
  to rewrite. Visitors get a language switcher once a page has a published
  translation, or once the other language has a home page.
- **Menus** and **Site details** can be written once for each language.
  Until you save a version for a language, it uses the main one.
- Changing a language's code moves what was written in it to the new code.
  Removing a language does not delete anything: visitors no longer see
  what was written in it, and it is back when you add the language again.

- The site's own words, such as "Learn more", "Upcoming" and the labels of
  the donation and sign-up forms, come in English, Spanish, French and
  Chinese (simplified and traditional). A page in another language shows
  them in English. A developer adds a language by translating one small
  file in `src/lib/site/words`.

Translating your pages is done by people, or by the assistant when you ask
it to in chat. Nothing is translated by itself.

## 3. Invite coworkers

Open **People**, enter an email address and choose a level. Send the
person the link it shows. A link works once, for seven days.

| Level | Can |
| --- | --- |
| Contributor | Write drafts. Cannot change what is live. |
| Editor | Edit any draft, including other people's. |
| Publisher | Publish changes and roll them back. |
| Admin | Manage people, design and site settings. |
| Super admin | Everything, including who may do what. |

Under **Permission levels** a super admin can change the lowest level
allowed for each kind of task. Give each person the lowest level that lets
them do their work, and send them the [coworker guide](coworker-guide.md).

## 4. Edit by chat

There are two ways, and both follow the same permission levels as the
admin screen. Everything done by chat is marked "Chat" in **Activity**.

**From a person's own assistant** (Claude, ChatGPT, or any assistant that
supports MCP). Open **Connect an assistant**, copy the chat address, and
add it to the assistant as a connector. The assistant opens your site, you
sign in and press Allow. No key or password is shared. This needs the site
to be on `https://`.

**The built-in chat.** Open **Built-in chat**, choose an AI service, type
the model name and enter that service's key. The key is stored encrypted
and never shown again. Then open **Chat**. The built-in chat asks before it
publishes, unpublishes, rolls back, deletes or changes a setting.

| AI service | What you need |
| --- | --- |
| OpenAI, Anthropic, Google | An API key from that company |
| Amazon Bedrock | A region, and either a server role or an access key |
| Microsoft Azure OpenAI | Your resource's address, deployment name and key |
| NVIDIA | A free key, which NVIDIA allows for testing only |
| Another service | Its address and key, if it works like OpenAI's |

## 5. Take donations

Open **Donation settings** and choose how donations work:

- **Open a payment link I already have.** The Donate button opens that
  link. Nothing else to set up.
- **Donation form on this site.** Visitors choose an amount on your site
  and pay on Stripe's or PayPal's own page. Card numbers never touch your
  site.

For the form, enter the keys on the same screen. They are stored encrypted
and never shown again.

- **Stripe**: the secret key, then a webhook. The screen shows the webhook
  address and the events to choose. Stripe gives a signing secret in
  return; enter that too. A donation counts only once Stripe confirms it.
- **PayPal**: the client ID and secret of a PayPal app. Use Sandbox first.
  PayPal donations are one-time; monthly donations go through Stripe.

Make a small real donation each way, then refund it, before you announce
the page. **Donations** lists every donation and exports the list.
**Donation projects** are pages with a goal and a progress bar.

## 6. Help people find you

Open **Search engines and AI**:

- While you build, turn off "Let search engines list this site". Turn it
  on at launch.
- Choose whether AI search services and AI training crawlers may read the
  site. These are separate choices.
- Add your Google Search Console and Bing Webmaster Tools codes, then
  submit `/sitemap.xml` in each.

Each page and post has a search description. The lists mark items that
are missing one.

## 7. Optional: sign in with Google or GitHub

Create an OAuth app with the provider, and set its client ID and secret in
the server's settings (see `.env.example`). Use these callback addresses:

- Google: `SITE_URL/api/auth/callback/google`
- GitHub: `SITE_URL/api/auth/callback/github`

People still need an invitation. The button only saves them a password.

## Copying a site

Open **Copy a site**, type the address, choose how many pages to read and
confirm that the site is yours.

**What is copied:** public pages and posts, their text and pictures, page
titles, search descriptions and addresses, and the name, logo, contact
details and menu.

**Addresses:** pages keep their old addresses where they can. The page
that the address you typed leads to becomes the home page. If the old site
kept everything in a language folder, as in `/en/about`, the pages are
saved in that language and the new site keeps the folder: once the copy is
published its addresses start with `/en` too, and the main address leads
there. You can add more languages afterwards, or take the code out of the
addresses, under **Languages**. Posts move under `/blog`, and a page that
only listed posts becomes a blog category. Once the copy is published, the
old addresses redirect to the new ones.

**How pages are arranged:** the copy keeps the arrangement of the old page
where it can tell what it is, in the new design. An opening block with a
picture and buttons stays one. Text beside a picture stays beside it, on
the same side. A row of similar boxes becomes a row of cards, each with its
link. A box for joining a mailing list becomes this site's own sign-up box,
which adds people to the mailing list here. People quoted on the old site
are saved under **Testimonials**. Everything else comes over as text, one
section for each heading. Open a copied page in the **Design view** to
change any of it.

**What is not:** the old colors and fonts, other forms, member-only pages,
payments, and embedded videos. Pages that are drawn entirely by scripts in
the browser come out empty and are listed as skipped. Links to a calendar
that was drawn that way lead to this site's Events page.

When it finishes you get a report with every old page next to its new
draft. Open each pair, compare, and edit the draft where needed.

**Before publishing**, show that the old site is yours. The report gives
three ways; any one is enough:

1. Place a small text file on the old site.
2. Add one line to the old site's home page.
3. Add a TXT record to its domain. This is the easiest when you can reach
   the domain's settings but not the old site's files.

Then **Publish everything that was copied** puts the pages live and, if
you leave the box ticked, takes over the name, logo and menu. Old
addresses that changed redirect to the new ones.

Copying again later is safe: pages that already exist here are left alone.
