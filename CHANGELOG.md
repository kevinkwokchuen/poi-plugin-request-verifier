# Changelog / 更新日志

## 1.2.1

**English**

- Added **Sortie Masking** for eight maps. Choose which formations to allow at each node, even with Verifier turned off. You can also block Advance at 5-2 C and 7-5 A.
- Added optional expedition requirements and Great Success checks with EZ Exped or Fleet Advisor. Fixed cases where checks failed after resupplying or turning Verifier back on.
- Added optional sortie checks for moderate or minor damage, morale and empty equipment slots. Fixed false warnings on empty equipment slots, land-based aircraft, and damage control.
- Ship acquisition hints now show up to five regular drop locations. Existing settings are preserved. New optional checks are off by default.

**简体中文**

- 新增**出击按钮遮罩**，支持八个海域，可按节点设置允许使用的阵型。关闭防误操作后仍可独立使用。另可在 5-2 C 和 7-5 A 遮住进击按钮，防止手滑。
- 新增可选的远征条件和大成功检查，支持 EZ Exped 和 Fleet Advisor。修复了补给或重新开启防误操作后，偶尔无法检查的问题。
- 出击前可选择检查中破、小破、疲劳及装备栏空置情况。修复了装备栏空置、基地航空队和损管相关的误报。
- 舰娘获取提示最多列出五个常规掉落地点。保留原有设置，新增的可选检查默认关闭。

## 1.2.1-beta.1

**English**

- Added **Sortie Masking** for eight maps. Choose which formations to allow at each node, even with Verifier turned off. You can also block Advance at 5-2 C and 7-5 A.
- Fixed cases where expedition supplies and Great Success estimates couldn't be checked after resupplying or turning Verifier back on.
- Fixed false warnings on empty equipment slots, land-based aircraft, and damage control.

**简体中文**

- 新增**出击按钮遮罩**，支持八个海域，可按节点设置允许使用的阵型。关闭防误操作后仍可独立使用。另可在 5-2 C 和 7-5 A 遮住进击按钮，防止手滑。
- 修复了补给或重新开启防误操作后，偶尔无法确认远征补给情况及大成功概率的问题。
- 修复了装备栏空置、基地航空队和损管相关的误报。

## 1.2.0-beta.1

**English**

- Optional expedition requirements and Great Success checks (EZ Exped / Fleet Advisor), plus additional sortie damage, morale and equipment checks.
- Status-bar notices if data is insufficient after installation or updates during gameplay; known risks still trigger warnings.
- Up to five ordinary drop nodes; historical event drops and rewards retained.
- Bilingual README. Existing settings retained; new optional checks default off.

**简体中文**

- 新增可选的远征条件、远征大成功（支持 EZ Exped / Fleet Advisor）及额外出击检查（中破、小破、疲劳及装备）。
- 游戏中安装或更新插件后，资料不足时通过状态栏提示，已确认的风险仍会弹出警告。
- 常规掉落最多列出五个推荐节点，保留历史活动掉落及奖励。
- README 改为双语；保留原有设置，新增可选检查默认关闭。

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
