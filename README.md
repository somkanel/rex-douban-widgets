# Rex 豆瓣影视片单

在 Rex 的模块源中添加下面的订阅地址，然后选择「豆瓣影视片单 → 豆瓣我看」，填写豆瓣用户 ID，选择想看、在看、看过或随机想看。每种状态可以单独添加到首页。

```text
https://raw.githubusercontent.com/somkanel/rex-douban-widgets/main/widgets.fwd
```

如果从单个模块的 URL 添加，可使用[脚本直链](https://raw.githubusercontent.com/somkanel/rex-douban-widgets/main/douban-interests.js)。

## 发布更新

在同一次提交中修改 `douban-interests.js` 并同步递增脚本和 `widgets.fwd` 中的 `version`，推送到 `main`。保持模块 ID 和两个文件路径稳定。已有订阅可以继续使用原地址检查更新。
