# Guides on the site

Every guide file in this folder becomes a page at `/guides/<file name>` and a card on `/guides`.

## Publish a guide

1. Write the guide in the guide editor on the site. Under **Publish on this site**, choose its address and download the file.
2. Choose **Open GitHub to publish**, sign in to GitHub, and drop the file on the page.
3. Choose **Propose changes**, then **Create pull request**.

A check then runs on the pull request and says what it found in a comment. The guide is on the site once the pull request is accepted.

To save a guide on GitHub without publishing it yet, choose **Create draft pull request** instead, and **Ready for review** when it is finished.

## Who can change a guide

The GitHub account that first adds a guide file is its creator. Only that account can change the file or remove it, and the check refuses anyone else. A file's name is the guide's web address, so it cannot be renamed.

To update your guide, open its page on the site, choose **Edit this guide**, make your changes, and publish it again the same way under the same name. To take it down, delete the file with a pull request.

## What the check looks at

For a pull request from someone who does not look after the site:

- it may only add, change or remove guide files in this folder, at most five at a time;
- each file name uses lower-case letters, numbers and dashes and ends in `.guide.json`, such as `lightning-spear-amazon.guide.json`;
- a file that is already on the site belongs to the account that first added it;
- each file is a guide from the editor, with a title and at least one stage whose passives can be read.

The check is `scripts/guide-pr.mjs`, run by `.github/workflows/guides.yml`. It reads the pull request's files as text and never runs anything from them.

## For the site's maintainer

- **Accepting guides.** By default you accept each pull request yourself, which is also your chance to read the guide. Use **Squash and merge**. To publish guides that pass the check without waiting for you, set the repository variable `GUIDES_AUTO_MERGE` to `true` (Settings, Secrets and variables, Actions, Variables).
- **First pull requests from new people.** GitHub may hold the check until you approve it, depending on the setting under Settings, Actions, General, "Approval for running fork pull request workflows".
- **Taking a guide down.** Delete its file. People with write access to the repository may change any guide.

## Pictures in a section

A section can show one of the site's own pictures above its text: `"picture": "atlas-tree"` or `"picture": "abyss-tree"`. The names, sizes and descriptions are in `src/data/guidePictures.ts`, and the files are in `public/guides`. Any other name is ignored, so a guide can never load a picture from somewhere else.
