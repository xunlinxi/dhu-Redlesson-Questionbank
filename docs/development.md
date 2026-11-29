# 开发与数据说明

## 唯一维护入口

公共前端以 `frontend/` 为准。页面实际使用 `js/app.js`、`js/mobile.js`、`js/modules/parser.js`、`js/modules/storage.js`、`js/modules/practice-session.js` 和 `js/modules/workspace-ui.js`。静态站点保留自己的 `js/storage.js` 等本地存储适配文件。

运行 `python scripts/sync_frontends.py` 将公共前端文件同步到静态站点。`--check` 只检查差异。手机和桌面浏览器使用同一套页面。

## 题库与学习数据

`resources/question-banks/` 保存本版五科原始题库。Flask 默认从 `data/` 读取题库。通过本机访问时，学习记录写入服务端数据目录；通过局域网访问时，错题、排名和进度保存在访问者自己的浏览器中。

静态网页版从 `static-site/data/questions.json` 加载预置题库，导入和练习记录保存在浏览器中。直接用浏览器打开公共前端的 `frontend/index.html` 时，页面使用 IndexedDB 保存本地导入的题库和学习记录。

更新静态预置题库时，在项目根目录运行以下命令。导出脚本会用 `data/questions.json` 的数据覆盖静态站点的预置 JSON。

```powershell
python scripts/export_static.py
```

## 导入格式

```text
一、单项选择题
1、题目内容（A）
A. 选项一
B. 选项二

二、多项选择题
2、题目内容
A. 选项一
B. 选项二
答案：AB

三、判断题
3、判断内容（对）
```

支持 UTF-8、GBK/GB18030 和带 BOM 的 UTF-16 TXT；DOCX 包含正文和表格。Flask 版可通过 Windows 上的 Word 和 pywin32 导入旧版 DOC；纯浏览器导入支持 DOCX 和 TXT。缺少有效答案/选项的题目会提示，不凭空补答案。同名导入会替换对应题库。

Flask 版还支持带文本层的 PDF。静态站点通过 HTTPS 或本机地址导入时，会校验原文件的 SHA-256，并从发布数据中恢复匹配的题库。这个入口支持随版本发布的五份原件；其他 PDF、旧 DOC 由 Flask 解析。直接打开本地 HTML 可导入 TXT 和 DOCX。

本版共有 1381 道题，其中纲要 500 道、毛概 343 道、思法 278 道、马原 160 道、习概 100 道。思法原件的单选题号跳过 16、146，多选题号跳过 6、62。静态站点升级时替换未修改的旧预置库，保留用户自建、已编辑的题库和主动删除的选择。

## 清理后的校验

本项目不保留测试代码、测试样例和截图调试脚本。保留构建与源码校验：

```powershell
python scripts/sync_frontends.py --check
python -m compileall -q backend main.py scripts
node --check frontend/js/app.js
node --check frontend/js/mobile.js
```

`.github/workflows/validate.yml` 执行同步和语法检查；`.github/workflows/deploy.yml` 发布静态站点。

## 资源许可

公共前端的 `vendor/fontawesome/LICENSE.txt` 和项目根 `LICENSE` 必须保留。`img/illustrations/` 是当前插图，`img/deco/` 中仍被 CSS 引用的文件不得直接删除。

Windows 局域网端口配置工具统一在 `scripts/setup_firewall.bat`；只有需要局域网访问时再手动以管理员身份运行。


## 答题工作区

进入练习后，主答题界面固定覆盖当前浏览器可视区域，不触发浏览器的系统全屏模式。页面与题目内容都不滚动；根据实际文字换行和可用空间，先压缩留白与间距，再寻找能完整显示内容的最大字号。选项按内容所需高度和剩余空间分配高度，上一题、提交/下一题共享稳定的底部位置。极长题目在很窄、很矮的窗口下会使用更小的字号，以遵守一屏完整显示要求。

`practice-session.js` 管理可视区布局、所有模式离页/后台暂停、继续练习及独立本机草稿；`workspace-ui.js` 管理动态题量、搜索分页和弹窗焦点。草稿键按 Flask、静态站点和本地文件三种访问方式隔离，保存题目 ID、乱序映射、未提交选择和剩余时间；恢复前校验题目仍然存在。手动存档使用当前网页的数据存储方式，支持可选的 `settings`、`timer_enabled` 字段。

题库及错题详情每页显示 50 题，支持题干和选项搜索。手机答题卡通过工具栏弹层打开；导航默认停靠工具栏，主动拖动后保留用户位置，并避开底部操作条。答题卡等临时弹窗可以单独滚动，不影响无滚动的主答题界面。

页尾复用本地 `img/deco/deco_fence.svg` 横向平铺，桌面 85px、手机 48px。进入答题模式隐藏页尾，结束或离页后恢复。
