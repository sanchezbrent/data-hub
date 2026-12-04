# Boardwalk data plugin starter

Use this GitHub template to publish one dataset into Boardwalk, the NJ PBS content management system. The example uses New Jersey residential electricity prices from the [U.S. Energy Information Administration](https://www.eia.gov/electricity/monthly/epm_table_grapher.php?t=epmt_5_6_a). The workflow republishes the sample with a new timestamp until you supply new data.

## Create your plugin

1. Open the [official Boardwalk repository](https://github.com/CenterCoopMedia/boardwalk-plugin-template) and choose **Use this template**, then **Create a new repository**. Create a public repository with just the default branch so Boardwalk can read the manifest, schema and feeds from GitHub.
2. In `boardwalk-plugin.json`, give your plugin a unique lowercase `id`, a name, a description and at least one maintainer's GitHub login. Set the dataset key, title, schema path and feed path for your dataset. Keep the `dataset-release` kind and `datasets:connect` permission.
3. Replace `data` in the sample with your own release, including its source, dates and reuse rights. Save the sample as `samples/<dataset key>.json` and match its `plugin` and `dataset` to the manifest's `id` and dataset key. Update the JSON Schema if your data needs different constraints. `data.yml` reads the plugin ID, dataset key and destination path from the manifest.
4. Check your changes with Node.js 22.18 or later in the 22.x series, then commit them to the default branch. Boardwalk installs from the full commit SHA on that branch.

```sh
npm ci --ignore-scripts
npm run check:intake
npm test
```

`npm test` also checks the manifest rules that this starter uses to publish a feed, such as the `datasets:connect` permission.

## Publish your first GitHub release

You need write access to your plugin repository. Merge the plugin files into your default branch and confirm that **Check plugin** passes there before you create the release.

1. Open **Releases** in your repository and select **Draft a new release**. You can also add `/releases/new` to the end of your repository address to open the form.
2. In **Choose a tag**, enter `v` followed by the version in `boardwalk-plugin.json`. For example, use `v0.1.0` for the starter's `0.1.0`. Select **Create new tag**. The tag marks the exact copy of the plugin you are releasing.
3. In **Target**, choose your default branch, usually `main`. That branch holds the plugin files and the workflow that sends feeds. The `boardwalk-data` branch holds feed files.
4. Enter a release title, such as `New Jersey electricity 0.1.0`, and a short description of what the plugin supplies. Leave **This is a pre-release** clear for the first version you want staff to use.
5. Select **Publish release**. Open the published release and share its address with your Boardwalk admin. It looks like `https://github.com/your-newsroom/electricity-plugin/releases/tag/v0.1.0`. Ask the admin to review that release when they install the plugin.

See [GitHub's release instructions](https://docs.github.com/en/repositories/releasing-projects-on-github/managing-releases-in-a-repository#creating-a-release) for the form and access requirements.

## Publish the first feed

1. Ask a Boardwalk publisher to create and approve a dataset in **Content library → Datasets**, or identify an existing approved dataset. A draft or review on that dataset holds incoming feeds.
2. In Boardwalk's **Plugins** library, an admin chooses **Install a plugin**, enters your GitHub `owner/repository` and full commit SHA, and confirms the install. The admin opens the plugin and chooses **Turn on**.
3. The publisher selects the approved Boardwalk dataset in the plugin's **Data connections** and chooses **Connect**.
4. In your GitHub repository, open **Settings**, then **Secrets and variables**, **Actions**, and **Variables**. Select **New repository variable** and name it `NUDGE_URL`. Paste the nudge URL for the Boardwalk environment where staff installed your plugin. Ask the admin for the URL. For Boardwalk development, use `https://dev-cms-api.njpbs.org/cmsPluginNudge`. The starter already sets `boardwalk-plugin-nudge` as the token audience in `.github/workflows/data.yml`. GitHub issues the short-lived token when the workflow runs.
5. With write access to your repository, open **Actions**, select **data**, then select **Run workflow**. Choose your default branch, usually `main`, and select **Run workflow** again. The workflow validates the feed and creates `boardwalk-data` on the first run. It then tells Boardwalk where to find the feed.
6. Open the completed GitHub run and confirm that **Send the nudge** accepted the feed notice with HTTP 202. In Boardwalk, open **Plugins**, select your plugin, and find the dataset under **Data connections**. Select **Check for updates** if the waiting feed has yet to appear. Check the dataset title before you select **Approve**, then **Approve and publish**. Confirm **Last published** and the new approved release in the dataset.

### Find a feed that does not appear

- If **Run workflow** is missing, check your GitHub write access, that Actions is enabled and that `.github/workflows/data.yml` is on the default branch.
- If **Validate the feed** failed, open that step in the GitHub run and fix the file or field it names before you run **data** again.
- If **Send the nudge** was skipped, set `NUDGE_URL` in your repository and run **data** again. Boardwalk can also check `boardwalk-data` on its next sweep at 8 a.m. or 8 p.m. Eastern.
- If Boardwalk refused the notice, open **Send the nudge** in the GitHub run and read the reason. Confirm that the plugin is on, the connection points to the intended Boardwalk dataset, and `NUDGE_URL` points to that Boardwalk environment. If Boardwalk accepted the notice and there is still no waiting feed, read the reason on the plugin's **Data connections** card.

See [GitHub's workflow run steps](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/manually-run-a-workflow) if you need help finding the **Actions** controls.

Use `scripts/make-feed.mjs` to automate how you produce future releases. Feed metadata, data rights, holds and schema updates are covered in the [Boardwalk plugin author guide](https://github.com/CenterCoopMedia/njpbs/blob/main/docs/plugins/author-guide.md).

## Check the build before install

`npm run check:intake` runs the checks Boardwalk applies when an admin installs the plugin and when its intake receives a build:

- It reads `boardwalk-plugin.json` from the repository root, then each dataset schema and the icon, the way install does. Install reads each schema up to 512 KiB.
- It runs `npm run build:plugin` and packs `dist/plugin` as a gzip ustar archive in memory, with the flags of Boardwalk's intake workflow.
- It checks the archive with Boardwalk's own code: size limits, the manifest, the files the manifest names, the static file rules, each sample feed against its schema, and the icon.

`npm run build:plugin` copies the manifest, `schemas` and `samples`. If you add an icon, copy it into `dist/plugin` at the path the manifest names.

Each problem names the file to fix. The command writes only `dist/plugin` and uses no network after `npm ci --ignore-scripts`. It needs GNU tar and gzip, so run it on Linux or in WSL.

To see what an update adds compared with the active version, pass that version's manifest. Its `id` must match `boardwalk-plugin.json`:

```sh
npm run check:intake -- path/to/active/boardwalk-plugin.json
```

Added permissions, datasets, secrets and scripted embeds are listed as needing admin approval. They do not fail the check.

This command covers the local install and intake checks. Boardwalk then builds the commit in its own container, checks the intake token and the repository, compares the build with the install record, and runs the review.

## Validator updates

`npm run validate:feed` checks the dataset's sample using the Boardwalk manifest and feed validators in `vendor/boardwalk`, then checks the release data against the dataset's JSON Schema. Supply a file path to check another feed.

The weekly **Check plugin** workflow fails if a vendored Boardwalk file differs from `CenterCoopMedia/njpbs` main. To update them, copy these files from the same upstream revision:

- `packages/content-core/src/datasets.ts`, `plugins.ts` and `plugin-archive.ts` to `vendor/boardwalk/` under the same names
- `functions/lib/plugin-icon.js` to `vendor/boardwalk/plugin-icon.cjs`

Keep `parse5` and `sharp` at the versions in Boardwalk's `functions/package-lock.json`. Then run `npm run check:host`, `npm test` and `npm run check:intake`.
