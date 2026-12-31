# Acknowledgements

Request Verifier is an independent poi plugin. We thank the KanColle community, its tool maintainers, and the contributors whose research and documentation help make the protection rules and reference information possible.

## Architecture and API references

- [KC3Kai](https://github.com/KC3Kai/KC3Kai) — thanks to dragonjet and the KC3Kai contributors. Their [Axios-based verifier](https://github.com/KC3Kai/KC3Kai/pull/3423) inspired Request Verifier's design. Their handling of API requests and game state also informed our implementation.
- [poi](https://github.com/poooi/poi) — the host application, plugin lifecycle, game-state interfaces, and API implementation used as references.
- [Electronic Observer (七四式電子観測儀)](https://github.com/andanteyk/ElectronicObserver) — API descriptions and field semantics.
- [ElectronicObserverEN/KancolleApi](https://github.com/ElectronicObserverEN/KancolleApi) — additional API definitions.
- [kcsapi.ts](https://github.com/KagamiChan/kcsapi.ts) and [KanColle Browser](https://github.com/shichiria/kancolle-browser) — additional API and data-model references.

## Game and community data

- [NGA KanColle community](https://bbs.nga.cn/) — research guides by the following contributors
  - 夢美 (_ゆめみ, UID39227030)
    - [梦美的日常改修推荐\[升级到Lv.2！\]](https://bbs.nga.cn/read.php?tid=45999901)
    - [梦美的日常改修推荐\[24.04.26能改的越来越多，有用的越来越少\]](https://bbs.nga.cn/read.php?tid=29130617) (historical predecessor)
  - UID63582963
    - [\[舰colle\] 消耗性装备信息汇整 (更新： 2025-04)](https://bbs.nga.cn/read.php?tid=29453632)
    - [\[舰colle\] 任务奖励选择推荐 v2.3 (更新南瓜节和狭雾改二任务)](https://bbs.nga.cn/read.php?tid=43871765)
- [艦隊これくしょん -艦これ- 攻略 Wiki](https://wikiwiki.jp/kancolle/) — mechanics, ship and equipment information, acquisition and remodel references, and original Japanese terminology. The [sortie-drop tables](https://wikiwiki.jp/kancolle/%E5%87%BA%E6%92%83%E3%83%89%E3%83%AD%E3%83%83%E3%83%97) are our primary source for ordinary drop locations.
- [舰娘百科 (KCWiki)](https://zh.kcwiki.cn/) — game mechanics, update and quest research.
- [KCWiki structured data](https://github.com/kcwiki/kancolle-data) — game master identities and remodel/loadout data. Thanks to gakada and the dataset contributors.
- [明石の改修工廠早見表 (Akashi List)](https://akashi-list.me/) — equipment improvement and conversion research and reference information.
- [KCWiki improvement data](https://github.com/kcwikizh/kcwiki-improvement-data) and the improvement reference sheet contributors credited by Akashi List — additional improvement research.
- [KanColle English Wiki](https://en.kancollewiki.net/) — acquisition and drop references, equipment information and English game terminology.
- [Zekamashi](https://zekamashi.net/) — development recipe examples and mechanics research.
- [KanLog](https://kanlog.info/) and [KCNav](https://tsunkit.net/nav/) — drop and route observations.
- [Poi Statistics](https://db.kcwiki.cn/) — acquisition research and observed drop rates used to select suggested drop locations.
- KanColle and its rights holders — game names, identifiers, map terrain, in-game node icons and other game content displayed via poi.

Thanks to everyone who maintains and corrects these resources.
