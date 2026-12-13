# Changelog

All notable changes to LagZap are documented here. Before each release, add a section for the tag you are about to push.

Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). CI reads the matching section and renders it with `.github/release-notes-template.md` on the public [lagzap-releases](https://github.com/lagzap/lagzap-releases) GitHub Release.

## [Unreleased]

### Added
- Choose which DNS provider LagZap uses to look up game and app domains, on the Internet Routing page. It blocks malware and phishing sites, and it follows you across devices.
- Plans show whether each plan includes Real-time optimization, with a check or a cross.
- On the Connections page, Favorites and Active can be sorted by name, most used or recently used.
- The route diagram shows a small ball travelling from You along every route to the game on each ping refresh. Slower routes take it longer.
- Each internet can have its own speed cap in Bandwidth Control.
- The free trial offer shows Discord and your browsers, so you can turn them on while you log in.
- More internet ping targets to choose from.
- Choose which LagZap server your DNS lookups go through, on the Internet Routing page.
- Active apps in Quick Access can be shown as a grid or a list, sorted by name or by most recently used.
- Logging out now asks you to confirm first.
- You can ping your own IP address (IPv4 or IPv6) as the internet ping target.
- Right-click Internet Routing in the sidebar to Optimize or open Bandwidth Control.
- If LagZap can't start your session, a notice at the top says your games aren't being routed, and it keeps retrying on its own.
- Plans: a Clan option for teams of 5 or more, where you pick the number of players.
- Plans: each plan shows its routing level (Basic, Advanced or Ultimate) in that level's colour. Premium relay servers are coming soon on Ultimate.

### Changed
- In some regions the DNS provider choice is limited to family-safe providers, which also filter adult sites.
- Smart, TCP and UDP route counts are now number boxes with up and down buttons, with TCP and UDP side by side.
- In the right-click menu on an app or game, Location is now Change Location. It opens the location picker even if the app's page is already open, and it, Settings and the app's name take you back to its main page first.
- Persian: Favorites is now پین‌شده‌ها.
- Internet Status and Multi Internet are now one page, Internet Routing.
- Bandwidth Control moved to the account menu. You can pin it to the sidebar.
- Settings has a new layout with clear sections and a search box.
- Apps that go through LagZap can now have a speed cap too.
- Connections shows your most used apps first.
- Plans: each plan card now has its own fixed route level, and Easy Lobby is listed only on Ultimate.
- The internet ping target is now picked on the Internet Routing page instead of in Settings.
- Internet cards show live download and upload speed instead of the router ping.
- "What do you want to play?" on Home now looks like the other cards on Home and can no longer be hidden.
- Titles you turn on stay in the sidebar. Removing one from Recent hides it until you turn it on again.
- Optimize has a one-minute wait between runs. Its progress panel has a cleaner look and starts with "Checking your internet".
- With only one internet, Internet Routing still shows its card and the traffic options, set to the default.
- Profile settings is wider, shows profiles as tabs and uses chips instead of switches, with calmer colours.
- Time ranges on charts (1m, 5m…) are small chips.
- Popups and menus no longer have the neon border.
- Plans: a plan that isn't sold for the billing period you picked still shows, with Buy turned off.
- Popups and menus have a thin, subtle edge, so it's clear where they end.
- Your plan's route limit now covers TCP and UDP routes together.
- Real-time optimization, Switch transport on failure and High accuracy need the Advanced route level or higher.
- Internet Routing's sections can be collapsed, and it shows a loading placeholder while your internets load.
- Click a card's download or upload speed to set its speed cap.
- When your plan turns apps off, a short list shows which ones.

### Fixed
- The Settings and Bandwidth Control links in the menu can no longer be dragged out as a link.
- Improvements and bug fixes.
- The game page and the sidebar's main switch use much less CPU.
- When starting fails, the app stays on the start screen with Retry instead of opening.
- The update notice can be minimized.
- The update notice is now easy to read in the light theme.
- The beta and free trial offer no longer shows when you already have a plan.
- Without internet the app no longer signs you out; it keeps trying to connect in the background.
- The app no longer closes suddenly when a server connection drops in the middle of a request.
- Improvements and bug fixes.
- The internet ping target you choose is kept after a restart.
- An internet you turn back on in Windows shows up again without running Optimize.
- Internet ping numbers use the same colours everywhere.
- Closing the speed cap window without saving no longer shows "Set a limit".
- Routes on a card keep their order instead of reshuffling.

## [0.1.3-beta.15] - 2026-11-30

### Fixed
- "Finding Best Paths" could stay on screen after the route analysis had finished.

## [0.1.3-beta.13] - 2026-11-30

### Added
- Windows release pipeline with auto-updater and GitHub Releases publishing.
- Crash reports: if LagZap crashes, the report is sent on the next start so we can fix it. Only when usage statistics are allowed.
- When a game can't connect or a server it uses goes down, its connection log is sent to help us find the problem. IP addresses and site names in it are hidden. Only when usage statistics are allowed.
- Home suggests games found on your PC, with a search.
- Apps & Games has a search and groups apps by category.
- Connections shows your apps as cards, and blocked connections in the table.
- It's clear everywhere when LagZap is paused.
- Recruit a Friend: invite friends and earn LZ points when they buy a plan.
- Opens straight into the app, ready to use, when it ran in the last day.
- Updates download in the background and install with Restart & apply, right in the app.
- If LagZap crashes, it offers to reopen itself.
- Retry on a new internet connection that has no internet.

### Changed
- The syncing notice now just says syncing has problems and is retrying.
- Fixes and improvements while the beta is still in development.
- The main on/off switch is next to the logo.
- The start screen just says it's loading, and route analysis stays out of the way.

### Fixed
- LagZap could crash while installing an update and reopening its windows.
- Updating could fail with a digest mismatch right after a new version came out.
- Route pings on a location's page could look much lower than they really were after a server outage. They are now worked out correctly and checked on the right internet.
- A server is no longer avoided because one of your internets was lagging. LagZap sets it aside only when it really stops working, and only on that internet.
- When a game is about to run out of working connections, LagZap now looks for fresh routes straight away.
- If your plan briefly failed to load, LagZap no longer stops your games' routing. It checks again first, and keeps checking until the plan is back.
- Your plan loads more reliably when LagZap starts.
- Some launchers, like the EA app, could stay unrouted. Fixed.
- What's new now shows the real changelog.

---

## [0.1.3-beta.8] - 2026-11-26

### Added
- Pick the internet each app uses: one, the default, or load balancing.
- Warnings when a game's internet or location can't connect.
- Favorites grid in the sidebar, and Add App or Game.

### Changed
- Settings set for an app are marked.
- Improvements and bug fixes.

### Fixed
- Apps could fail to connect with an internet unplugged.
- Some connections, including anti-cheat games, could skip LagZap.
- If a server fails, the next one in your location is tried.
- High CPU use when a connection couldn't be carried.
- Updates could fail to download on a slow internet.

---

## [0.1.0-beta.1] - 2026-07-21

### Added
- Initial beta release for Windows testers.

### Changed
- (edit before you tag)

### Fixed
- (edit before you tag)
