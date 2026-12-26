# Guides on the site

Every guide file in this folder becomes a page at `/guides/<file name>` and a card on `/guides`.

## Add a guide

1. Write the guide in the guide editor on the site and choose **Download guide file**.
2. Name the file with lower-case letters, numbers and dashes, ending in `.guide.json`, for example `lightning-spear-amazon.guide.json`. The name becomes the web address, so it should not change later.
3. Put the file in this folder and open a pull request.

To update a guide, open its file in the editor (**Open or start over**), change it, download it again and replace the file here under the same name.

## What is checked

`npm test` reads every file here. A guide is refused when it is not a guide file from the editor, has no title, has no stage, or has a stage whose passives cannot be read. Links must start with `http://` or `https://`.
