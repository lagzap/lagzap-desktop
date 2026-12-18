# Changelog

All notable changes to LagZap are documented here. Before each release, add a section for the tag you are about to push.

Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). CI reads the matching section and renders it with `.github/release-notes-template.md` on the public [lagzap-releases](https://github.com/lagzap/lagzap-releases) GitHub Release.

## [Unreleased]

### Added
- A tip card on the dashboard suggests settings that can lower your ping or packet loss. You can skip or hide any tip.
- A warning on the app's page, the sidebar and the location button when a server you picked was removed, with one-click suggestions for the fastest places or Automatic.
- A tip offers to add a second route when it would lower your ping.
- Load balancing asks before using an internet that has it turned off, and offers to turn it on.
- Each account now has a device limit. Signing in on a new device when the limit is reached lets you choose which device to sign out.
- A device that was signed out by another sign-in or removed from your account now shows why on the login page.
- Request a title now lets you help add a game: pick its folder or .exe, play a match while LagZap records which servers it uses, and send that with your request. If you can't connect, you can pick a server to get in.
- A notice when DNS lookups keep failing through a server you chose in Settings, with a one-click switch to Automatic.
- Profiles that block traffic now have their own Blocking card on a title's page.
- Standby routes are marked in the route list.
- Tickets now take pictures, voice messages, text files and connection logs. Paste or drop a picture, record a voice message from the microphone you choose, and send your connection logs to support.

### Changed
- The cloud service card shows only when you are offline.
- A profile's options menu opens as soon as you hover it, and right-click no longer opens it.
- The details field when requesting a title is now optional.
- Changing a title's location now asks whether the game should keep your ping low or connect through that place.
- The removed-server warning now follows the profile that sets the location. Your other profiles keep their fastest route.
- Favorite is now a labeled button on a title's page, and connection quality sits beside the chart.
- Sending a report opens its ticket right away and retries by itself if sending fails, without making a second ticket.

### Fixed
- Load balancing can be selected again for apps that set their own internet.
- The on/off switch in the app's profile list no longer closes the popup.
- Improvements and bug fixes.
