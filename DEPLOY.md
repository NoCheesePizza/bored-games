# Deploying

The server runs on Render and the website on GitHub Pages. After this setup, pushing to `main` updates
both, once the checks pass.

## First time

**1. Push the repo.** For free GitHub Pages, it has to be public.

**2. Create the server.** In the [Render dashboard](https://dashboard.render.com), choose
**New > Blueprint**, connect this repo and apply it. Render reads `render.yaml`. When it is live, copy
the address, such as `https://bored-games-abcd.onrender.com`. Opening `/health` on it should show `ok`.

**3. Turn on GitHub Pages.** In the repo on GitHub, open **Settings > Pages** and set **Source** to
**GitHub Actions**.

**4. Tell the website where the server is.** Open
**Settings > Secrets and variables > Actions > Variables**, and add a repository variable called
`SERVER_URL` with the address from step 2.

**5. Publish the website.** Open **Actions > Check and deploy > Run workflow**. The address appears on
the finished run, usually `https://<owner>.github.io/bored-games/`.

## Turning games on and off

In Render, open the service's **Environment** page and set `ENABLED_GAMES` to a comma-separated list
such as `tictactoe,wordgame`. Remove it to run every game. Saving restarts the server, so players will
need to load their save in a new room.

## Good to know

- **Updating the server interrupts games.** Everyone gets a final save, which the host of a new room can load. Changes
  that only affect the website or tests do not restart the server.
- **The server and website update separately.** If a change affects both, open pages say that the games are being
  updated until both are done, then carry on by themselves. If Render does not deploy on its own, press
  **Manual Deploy > Deploy latest commit**, because nobody can play until then.
- **The free server sleeps** after 15 minutes without traffic, and takes about a minute to wake up.
  An open page counts as traffic. Free hours are shared by all free services in a Render workspace.
- **A failed check or website deploy also stops Render from updating.** Look at the Actions tab.
- **To undo a bad update,** roll back to an earlier deploy in Render, or revert the commit and push.

## Testing connections on a real phone

These are the cases automated tests cannot fully copy. Start a game between a phone and a computer, then:

1. Switch the phone from Wi-Fi to mobile data during a turn.
2. Turn on airplane mode for 20 seconds.
3. Lock the phone for a few minutes, then unlock it.
4. Switch to another app for a while and come back.
5. Restart the server from the Render dashboard, create a room and load the save.

Each time, the phone should return to the same seat by itself, except in step 5, where one person
loads the save.
