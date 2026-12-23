# Request Verifier

English · [简体中文](README.zh-CN.md)

**1.0.0**

The interface follows poi’s language setting. English is used if a translation is unavailable.

Request Verifier checks supported actions before the game sends them. It can warn you about heavy damage, incomplete supplies, or the loss of ships and equipment you want to keep. You stay in control of the game.

## Compatibility

This release supports the original Windows x64 build of poi 12.0.1 with Electron 44.0.0. The plugin checks the exact application archive at startup. Display across all languages and layouts has not been verified inside poi.

## Installation

In poi, open **Settings → Plugins**, enter `poi-plugin-request-verifier` under **Install directly from npm**, and select **Install**. Enable the plugin if needed.

If upgrading from a manually installed beta in `plugins-extra`, disable the old plugin and close poi. Move the old package folder out of `plugins-extra/node_modules` before installing through poi. Keep your poi settings intact. Saved Request Verifier settings are retained. Poi’s own plugin preferences may need to be selected again if upgrading from the first beta.

## Getting started

1. Open **Request Verifier** in the main poi window. Turn **Verifier** on.
2. Check the status next to the switch. If game data is incomplete, check the fleet or equipment yourself before continuing.
3. In **General**, choose which warnings to enable. Changes save automatically. Press Enter or click outside a number field to save its value.

The switch starts off on first use. After a successful save, poi remembers your choice across restarts. Changing settings cancels pending requests.

## When a warning appears

- **Cancel** stops the request. Pressing Esc or letting the 30-second countdown expire also cancels it. If the cat error screen appears, reload the game.
- **Proceed Anyway** applies to that request only. Check the selected ships, equipment and quantities first. If the game state changes, the previous decision may no longer apply.
- **Retreat only** blocks Advance. Select Retreat in the game to return to port.

## Fleet operations

**Heavy Damage (大破)** checks ships before departure and before advancing. A heavily damaged ship can sink in the next battle. If HP or damage control is unverified, check the ship yourself.

**Damage Control** can skip the advance warning for a ship confirmed to have a Damage Control Team or Repair Goddess still equipped. Other heavily damaged ships are checked separately.

**Noncombat Endpoints** can skip the warning only when the next move is confirmed to end the sortie at a harbor or resource node. The supported approaches are 1-6 B/D, 2-2 B, 2-4 E, 3-1 B, 3-2 A, 5-6 H and 7-2 J.

**Sortie Supplies** and **Expedition Supplies** are independent. A single ship short of fuel or ammunition can trigger a warning. A confirmed shortage will cause the expedition to fail. If the readings are missing, check supplies before dispatch.

## Ships and equipment

| Setting | What it does |
|---|---|
| Keep at least | Warns if the action would leave fewer than the number you set. |
| Keep all copies | Includes every copy of the selected form or equipment. You can also keep all forms of a ship together. |
| Individual copies | Marks specific ships or equipment for the current account. General settings and minimums are shared. |
| Marked to keep | Shows only entries with keep settings. |
| Hide locked | Hides copies locked in the game. They still count toward your total. |

Keep settings do not change in-game locks. **All Forms Combined** counts a ship and its remodels together. **Each Form Separately** checks the last copy of each form.

With **Modernization Materials** enabled, Maruyu and coastal defense ships can trigger a warning when dismantled or used for modernization. For Kamoi and Mizuho, this rule applies only to modernization. Other keep rules still apply.

When dismantling ships or using them for modernization, check whether their equipment will also be scrapped. **Uncertain Equipment Loss** can warn on its own if disposal is selected and equipment slots cannot be verified. This rule stays silent when equipment is retained or the slots are known to be empty.

**Improved Equipment** warnings start at ★6. Claiming quest rewards does not trigger ship or equipment warnings.

## Rare equipment and farming

Enable **Hard-to-Replace Equipment** to show **Rare Equipment**. Choose **Edit**, adjust the list, then choose **Done**. The list includes selected event and ranking rewards. Acquisition notes describe known sources, some of which may no longer be available.

Enable **Equipment Farming** to reserve ships for the equipment they gain through remodeling. Set a minimum for each item and choose the remodel targets. Hover over a target to see which earlier forms count. A ship counts just once even if it can reach several selected targets. Set the minimum to 0 to disable that item’s warning.

## Leveling

- On 7-1 and 3-2, select a battle node and choose one or more formations. If none of those formations are offered, all available formations remain selectable. **Unrestricted** clears your choices for that node.
- The separate **Retreat only** settings for 5-2 C and 7-5 A start off. When enabled and the route is confirmed, they block Advance even at full HP. You must retreat manually.
- Turning off **Leveling** hides the tab and keeps your choices.

## Consumable items

Before using a Sea-colored Ribbon (海色リボン) or White Tasuki (白たすき), check that the current secretary ship is the intended recipient. The item cannot be recovered after use.

**Saury Reserve (秋刀魚)** is unavailable in this build.

## If something goes wrong

If the verifier cannot start, check the saved settings. If your settings are invalid, try changing one option. Confirm that it saves before turning the verifier back on manually. Request Verifier won’t overwrite settings it can’t read. If the save cannot be confirmed, affected requests may be canceled while the verifier is on.

Reload the **game** after a cancellation error. Reload **poi** if the verifier says it cannot connect to the request interceptor or did not shut down cleanly.

## Acknowledgements and license

Original Request Verifier code and documentation are licensed under the [MIT License](LICENSE). See [Acknowledgements](ACKNOWLEDGEMENTS.md) and [Third-party notices](NOTICE.md) for source credits.
