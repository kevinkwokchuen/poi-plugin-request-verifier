# Request Verifier

[Overview / 总览](README.md) · English · [简体中文](README.zh-CN.md)

An extra check before a costly click in KanColle.

Request Verifier is a poi plugin that helps catch mistakes such as advancing with a heavily damaged ship, sending out an undersupplied fleet, dismantling a favorite ship or wasting equipment you meant to keep. It checks supported actions before the request is sent. Choose the warnings that suit your playstyle, then decide whether to cancel or continue when a warning appears.

> [!CAUTION]
> Request Verifier is a third-party plugin that can pause or cancel game requests. This may disrupt normal gameplay. **Please use the plugin at your own risk.**
>
> When a warning appears, Request Verifier pauses the request before the game sends it. Choosing **Cancel**, pressing **Esc**, or letting the 30-second timer run out stops that request. The game may behave as if the connection dropped. If the cat error screen appears, reload the game. Your device stays connected to the internet.

## Install and get started

1. Open **Settings → Plugins** in poi.
2. Under **Install directly from npm**, enter `poi-plugin-request-verifier@beta` for the beta or `poi-plugin-request-verifier` for stable. Select **Install** and enable the plugin.
3. Open **Request Verifier** in the main poi window and turn on **Verifier**. It starts off on a fresh installation.
4. Open the **General** tab to choose your warnings.

Settings save automatically, including the verifier's on/off state across restarts. Press Enter or click outside a number field to save its value.

**On** means you’ve enabled the verifier. Check the status beside the switch to see whether it’s monitoring requests. If the game changes how it sends requests, actions can go through without a warning, even before the plugin detects a problem. If protection is unavailable, check the game state before deciding what to do next.

If you installed the plugin manually, disable it and close poi. Move the old package folder out of `plugins-extra/node_modules` before installing through poi. Your saved Request Verifier settings are retained.

If you install or update while playing, an action that cannot yet be verified may proceed with a status-bar notice rather than a confirmation popup. Identifiable risks still trigger warnings. Return to port to restore protection.

Ship acquisition hints show up to five ordinary drop nodes. Ranked suggestions use a fixed snapshot of pooled S-rank results (mostly November 26–December 26, 2026), not personal drop odds. Availability may depend on progress and owned copies. Unranked reference locations are not confirmed current drops. For current limited-time drops, consult [WikiWiki](https://wikiwiki.jp/kancolle/期間限定ドロップイベント), [KCWiki](https://zh.kcwiki.cn/) or [KCNav](https://tsunkit.net/nav/).

The interface follows poi's language setting, with English as the fallback.

## Protect your fleet

Use the **Fleet Operations** options in General to decide when the plugin should warn you.

- **Heavy Damage (大破)** checks for heavily damaged ships before departure and before advancing.
- **Sortie Supplies** and **Expedition Supplies** warn if even one ship is short of fuel or ammunition. Sending an undersupplied fleet on an expedition will cause it to fail.
- **Expedition Requirements** optionally checks fleet composition, levels and known requirements. It also considers the selected companion plugin’s assessment when available. It applies the stricter LOS 70 minimum to D2. Fleet Advisor stat-based checks require its stat evaluator to be already loaded (open a stat-based expedition there first if necessary); RV never activates it.
- **Expedition Great Success** optionally warns when the estimated chance is below the target or cannot be verified. It uses EZ Exped’s configured target when available, or RV’s editable target (95% by default) with Fleet Advisor. Neither companion is required. Estimates do not guarantee success. If a companion’s supported interface is unavailable, RV retains its independent checks and reports unavailable estimates.
- **Additional Sortie Checks** are optional and off by default: moderate/minor damage, morale, unequipped ships and empty equipment slots.
- **Damage Control** can skip an advance warning for a ship confirmed to still have a Damage Control Team or Repair Goddess equipped. Other heavily damaged ships are checked separately.
- **Noncombat Endpoints** skips the heavy damage warning only when the plugin confirms the next move ends the sortie at a harbor or resource node. This applies to 1-6 B/D, 2-2 B, 2-4 E, 3-1 B, 3-2 A, 5-6 H and 7-2 J.

If HP, damage control or supplies cannot be verified, check your fleet before continuing. The expedition options are off by default. RV does not independently calculate every expedition stat or Great Success probability.

## Keep the ships and equipment that matter

### Make your own keep lists

Enable **Ships to Keep** or **Equipment to Keep** under General, then open the corresponding **Ships** or **Equipment** tab.

| Option | When to use it |
|---|---|
| Keep at least | Set a minimum stock. For example, set 2 to be warned if an action would leave just 1 copy. |
| Keep all copies | Keep every copy of a particular ship form or equipment. For ships, you can also keep all remodel forms together. |
| Individual copies | Expand an entry and select specific ships or equipment, such as a favorite leveled ship or an upgraded copy of an item. |

Use **Marked to keep** to focus on your keep list, and **Hide locked** to focus on copies that aren't locked in the game. Hidden copies still count toward your total.

Keep rules are separate from in-game locks. Individual selections are saved for each game account; general settings and keep counts are shared.

### Set broader rules

Don't want to mark everything individually? General also includes:

- **All Forms Combined** — warn before losing the last copy of a ship across all remodel forms.
- **Each Form Separately** — warn before losing the last copy of a particular remodel form. Choose one of the two counting modes; enabling one disables the other.
- **Ship Level** — warn before dismantling or using a ship at or above your chosen level for modernization.
- **Keep One of Each** — warn before losing the last copy of any kind of equipment.
- **Improved Equipment** — warn before scrapping, consuming or converting equipment at ★6 or above.

With **Modernization Materials** enabled, you'll be warned before dismantling Maruyu or coastal defense ships, or using them for modernization. Kamoi and Mizuho trigger this rule only when used for modernization. Each material group can be configured separately. Your other keep rules still apply.

When dismantling or modernizing ships, check whether their equipment will be scrapped too. If equipment disposal is selected but the equipped items cannot be verified, **Uncertain Equipment Loss** can warn on its own. It stays silent if you chose to retain equipment or the slots are known to be empty.

Claiming quest rewards does not trigger ship or equipment warnings.

## Rare equipment and farming

- **Rare Equipment:** Enable **Hard-to-Replace Equipment** in General to show a curated list, including selected event and ranking rewards. Open the tab, select **Edit**, choose what you want to keep and select **Done**. Acquisition notes are provided for reference; some sources may no longer be available.
- **Equipment Farming:** Reserve ships for equipment you intend to obtain through remodeling. Set how many eligible ships to keep for each item, and choose the remodel targets you want to pursue. Hover over a target to see which earlier forms count. Each ship counts once, even if it could reach several selected targets. You'll get a warning if dismantling or using a ship for modernization would leave you below that minimum. Set the minimum to 0 to turn off the item's farming warning.

## Sortie Masking

Turn on **Sortie Masking** to show its tab and edit formations and retreat settings directly. Masking operates on the game controls only and does not intercept or send requests. It can be enabled with Request Verifier off. Turning it off hides the tab and keeps your choices.

- Choose a qualified battle node on any of the **8 supported permanent maps** (1-5, 1-6, 3-2, 5-2, 5-3, 7-1, 7-4, 7-5) and the formation or formations you want to allow. Restrictions apply only at a verified battle with a genuine formation selector. If none are offered in battle, all available formations remain selectable. Choose **Unrestricted** to clear the selection for that node.
- **Retreat only** is available only at **5-2 C** and **7-5 A**. Both switches default to off. On a supported single-fleet route, masking checks the battle result, the option to advance and the buttons on screen. It covers **Advance** and leaves **Retreat** available for you to choose. If these checks fail, the controls remain available. Masking cannot cancel a submitted request.

Turning off Sortie Masking clears the mask without clearing your settings.

## Consumables

Enable warnings for the Sea-colored Ribbon (海色リボン) and White Tasuki (白たすき) if you'd like to double-check the secretary ship before using either of these items. Their use cannot be undone.

**Saury Reserve (秋刀魚)** is currently disabled because the saury event has ended.

## When a warning appears

- **Cancel** stops the current request. Press Esc or let the 30-second countdown expire to cancel it too.
- **Proceed Anyway** allows this action only. Check the ships, equipment and quantities first. A change in game data can invalidate your previous choice.
- **Retreat only** blocks Advance; choose Retreat in the game.

Changing settings cancels any pending request. If the game's cat error screen appears after you cancel, reload the game.

## Troubleshooting

- **Incomplete game data:** Check your fleet or equipment yourself before continuing.
- **Settings won't save or the verifier won't start:** Try changing one option, confirm it saved, then manually turn Verifier back on. The plugin won't overwrite settings it can't read. If a save cannot be confirmed while the verifier is on, affected requests may be canceled.
- **The request interceptor cannot connect or the verifier did not shut down cleanly:** Reload poi.
- **A request is canceled unexpectedly:** Open poi's developer tools and filter the Console for `[Request Verifier]`. Share only the matching diagnostic lines when reporting a bug; they contain reason codes, not game request data.

## Acknowledgements and license

Original Request Verifier code and documentation are licensed under the [MIT License](LICENSE). See [Acknowledgements](ACKNOWLEDGEMENTS.md) and [Third-party notices](NOTICE.md) for source credits.
