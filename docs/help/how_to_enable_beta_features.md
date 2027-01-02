---
layout: default
title: How to enable beta features
nav_order: 99
parent: Reference
grand_parent: Running an Election
---

# How to enable beta features

We have a lot of features in progress that are mostly ready, but aren't quite polished enough to be enabled by default yet.

These could be a variety of things including voting methods or advanced election admin features. It also includes features that make it easier for testers to run regression testing.

Here's how you enable these features

1. Make sure you're using a browser that's compatible with the chrome web store (like Google Chrome or Opera)
2. [Install the feature flags plugin](https://chromewebstore.google.com/detail/feature-flags/hmflgmhoghcbmckbbgahfmklegllkggn?pli=1)
3. Once it's installed you can select the plugin at the top-right of the screen to choose between the features

![](../images/feature_flags.png)

## Where to find each option

Open a draft in the browser where you installed the extension. The five flags below are off by default. Turn one on in the extension to see the corresponding control. Refresh the page if needed.

**Changing a flag only affects this browser on this site.** Changing a setting on the election page can save it immediately. Use a test draft to try that step.

| Flag | Where to look | What appears |
| --- | --- | --- |
| `DRAGGABLE_BALLOT` | Settings | Use Draggable Ballots for RCV |
| `RANK_LIMIT` | Settings | Set Number Of Rankings Allowed |
| `IP_AUTH` | Manage Voters → Who can vote? | WiFi/cellular network |
| `KEYCLOAK_AUTH` | Manage Voters → Who can vote? | user (login required) |
| `STV` | Build Ballot → Add Race → Select the voting method → Proportional Multi-Winner → Next | Expand More Options to see Single Transferable Vote |

The two voter options apply to elections open to everyone without a predefined voter list. The login option controls whether voters must sign in to vote. Organizers still need permission to edit the election.

Turning a flag off leaves saved choices in place. For example, a custom rank limit stays visible, and you can still edit a draft race that already uses Single Transferable Vote. To restore all site defaults in this browser, turn on `RESET_FLAGS` and refresh.

## Security Note (Optional)

We generally trust this plugin, but if you prefer to be cautious, you can configure it to only run when you click on it:
1. Right-click the extension icon in Chrome
2. Select "Manage Extension"
3. Under "Site access", select "On click" instead of "On all sites"

This way, the extension will only activate when you explicitly click its icon.
