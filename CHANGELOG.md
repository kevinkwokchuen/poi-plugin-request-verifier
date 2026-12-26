# Changelog

## 1.2.0-beta.1

- Added optional expedition requirement warnings for supported fleet composition, levels and other verified conditions.
- Added an optional Great Success warning using available assessments from EZ Exped or Fleet Advisor. The plugin retains its independent expedition checks when neither companion is available.
- Added optional additional sortie checks for moderate and minor damage, morale, unequipped ships and empty equipment slots. These checks are off by default.
- Improved installation and updates during gameplay. Known risks still trigger confirmation; when an action cannot be assessed during initialization, a status-bar notice prompts a return to port.
- Updated ship acquisition hints to show up to five ordinary drop nodes, retaining historical event drops and rewards. For current limited-time drops, the guides link to community sources.
- Added a bilingual README overview with separate English and Simplified Chinese guides.

## 1.1.1

- Fixed unnecessary advance cancellations after battle, including sorties with land-based aircraft. Ship damage checks remain active.
- Improved equipment inventory synchronization after returning to port and during equipment updates. Saved Keep selections are retained when inventory cannot be confirmed.
- Fixed the Modernization Materials setting so disabling it also disables its individual material protections.
- Made the two last-ship counting modes mutually exclusive; existing settings with both enabled keep the per-form protection.
- Recognized additional routine game actions and added developer-console diagnostics for unrecognized API endpoints, without logging request contents.

## 1.1.0

- Added alerts when request protection stops working and when it recovers. Pending requests are canceled if protection is lost.
- Reorganized the settings panel around JSX and Redux while preserving the layout, protection rules and five languages.
- Moved active settings to the Request Verifier namespace, with automatic migration of existing settings and display preferences.
- Invalid current settings no longer restore older settings or re-enable the verifier.
- Replaced build-specific restrictions with host-interface and interceptor compatibility checks.
- Removed obsolete development-only code and terminology without changing protection rules.

## 1.0.1

- Rewrote the English and Simplified Chinese user guides.
- Clarified that Saury Reserve is disabled because the saury event has ended.
- No changes to plugin behavior or saved settings.

## 1.0.0

- First stable release, with installation through poi’s plugin manager.
- Retained the accepted beta’s warnings, keep rules, leveling restrictions, five languages and saved settings.
- Restricted the production package to poi’s managed plugin installation directory.

## 1.0.0-beta.2

- Fixed the plugin name and shield icon in poi’s selected-plugin header.
- Preserved the Verifier switch, saved keep rules, account-bound protections and display preferences.

## 1.0.0-beta.1

Initial beta.

- Warnings for supported sortie, advance, expedition, ship and equipment disposal, modernization, improvement and consumable actions.
- Configurable keep rules for ships and equipment, selected rare equipment and equipment farming.
- Optional leveling formation and retreat restrictions.
- Five interface languages: English, Simplified Chinese, Traditional Chinese, Japanese and Korean.
- Responsive settings layout and shield icon.
