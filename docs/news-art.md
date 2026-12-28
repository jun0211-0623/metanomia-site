# Illustrations for approved Crypto News

When asked to publish a date's approved Sheet stories, the publishing agent
prepares the text, translations and art in **one release**. Sheet approval
alone never triggers publication or image generation. Use the local editorial
project's `automation/illustrations/approved_release.py` with a fresh checkout of
main. The Korean-only dispatch and the translation-only command cannot
produce this illustrated release.

1. Verify the decisions and source text for that date. In the private project,
   prepare the approved payload. The local entry point runs this repository's
   `scripts/publish_crypto_news.py prepare` with `--metadata-output`, installs the
   validated Korean manifest locally and prepares a private brief for **new**
   slugs only. Reuse an existing illustration for corrections and retries.
2. Read each approved story. Commission two distinct accurate scenes using
   the local tool, inspect both pictures and choose one per story. Write
   descriptive Korean and English alt text. The tool installs just that WebP
   at `images/news/<slug>.webp` and updates `data/news-art.json`. Both
   languages use the same file. Keep drafts, other candidates, private
   settings, requests, credentials and the reviewed payload outside this repo.
3. Complete the English bundle, build both languages with
   `python -B scripts/build-news-pages.py`, then run
   `python -B scripts/codex-news-translation.py verify`,
   `python -B scripts/publish_crypto_news.py verify-static-pages --repository .`
   and `python -B scripts/audit-site.py`. Check the publication allowlist and
   the exact diff against the approved batch, recheck the Sheet and the base
   commit, then publish the reviewed files together. Verify both lists, both
   homes, article URLs and social cards after deployment.

The deployment build validates the selections before generating thumbnails,
decorating the pages and making social images. It makes no calls to an image
generation service. Articles in the historical topic table may keep their
earlier cards. Do not add new entries to that table to bypass a missing image.
If generation, review or verification fails, retain the private batch and
resolve the issue before releasing it.
