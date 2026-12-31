# Request Verifier · 防误操作

[English guide](README.en.md) · [简体中文指南](README.zh-CN.md)

An extra check before a costly click in KanColle.

玩舰C时多把一道关，避免手滑造成损失。

Request Verifier is a poi plugin that checks supported game requests before they are sent. Choose the warnings you need, then decide whether to cancel or continue.

防误操作是一个 poi 插件，会在部分游戏请求发出前进行检查。需要哪些提醒由你设置；出现警告时，由你决定取消还是继续。

> **Caution / 注意**
>
> Request Verifier is a third-party plugin that can pause or cancel game requests. This may disrupt normal gameplay. **Please use the plugin at your own risk.**
>
> 防误操作是第三方插件，会暂时拦截或取消部分游戏请求，可能影响游戏的正常进行。**请自行承担使用本插件的风险。**
>
> Choosing **Cancel**, pressing **Esc**, or letting the 30-second countdown expire stops the current request. If the game shows the cat error screen, reload the game.
>
> 点**取消**、按 **Esc**，或等 30 秒倒计时结束，都会取消当前请求。如果游戏猫了，重新加载游戏即可。

## Features / 功能

- **Fleet operations / 舰队行动**
  - Heavy damage warnings before departure and advancement; fuel and ammunition warnings before sortie and expedition.
  - 出击、进击前的大破提醒，以及出击和远征前的补给提醒。
  - Optional expedition requirements, Great Success estimates and additional sortie checks.
  - 可选的远征条件、大成功及额外出击检查。
- **Ships and equipment / 舰娘与装备**
  - Configurable keep lists, last-copy protection, investment and modernization material warnings.
  - 自定舰娘和装备保留名单、最后一艘或一件提醒，以及舰娘等级、改修装备和特殊素材舰提醒。
- **Rare equipment and farming / 稀有装备与养殖**
  - See acquisition notes and reserve ships for selected equipment remodel targets.
  - 查看装备获取途径，设置需要保留的养殖舰数量和改造目标。
- **Sortie Masking and consumables / 出击按钮遮罩与消耗品**
  - Set formation masks on 8 maps. Retreat only masks Advance at 5-2 C and 7-5 A. Masking is independent of request checks. RV can also warn before using selected consumables.
  - 在 8 个海域设置阵型遮罩。“只能撤退”仅在 5-2 C 和 7-5 A 遮罩进击按钮。遮罩独立于请求检查。防误操作还可在使用特定消耗品前提醒你。

## Install / 安装

**English**

1. Open **Settings → Plugins** in poi.
2. Under **Install directly from npm**, enter `poi-plugin-request-verifier@beta` for the beta or `poi-plugin-request-verifier` for stable. Install and enable the plugin.
3. Open **Request Verifier** in the main window and turn on **Verifier**. It is off by default on first installation. Select your warnings in **General**.

**简体中文**

1. 打开 poi 的 **设置 → 扩展程序**。
2. 在 **直接从 npm 服务器安装** 中输入 `poi-plugin-request-verifier@beta`（预发布版）或 `poi-plugin-request-verifier`（稳定版），安装并启用插件。
3. 在 poi 主界面找到**防误操作**，打开开关（首次安装默认关闭），在**常规**中设置所需提醒。

**On** does not guarantee that requests are being monitored. Check the status beside the switch. If protection is unavailable or data cannot be verified, check the game yourself before continuing.

开关显示**开启**时，还需查看旁边的状态，确认插件是否正在监控游戏请求。如果防护暂时不可用或数据无法确认，请先自行检查游戏内的实际情况，再决定是否继续。

After installing or updating during gameplay, a status-bar notice may indicate that data is insufficient to verify an action. The action may proceed without confirmation; return to port to restore protection.

游戏中安装或更新插件后，如状态栏提示资料不足，本次操作可能不经确认直接继续。请返回母港以恢复防护。

The interface follows poi's language setting.

插件界面随 poi 的语言切换。

For detailed settings, warning behavior and troubleshooting, see the [English guide](README.en.md).

详细设置、警告处理及常见问题请参阅[简体中文指南](README.zh-CN.md)。

## License and credits / 许可与鸣谢

[MIT License / MIT 许可证](LICENSE) · [Acknowledgements / 鸣谢](ACKNOWLEDGEMENTS.md) · [Third-party notices / 第三方资料说明](NOTICE.md)
