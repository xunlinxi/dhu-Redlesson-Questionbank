# AGENTS.md

## 项目

炸红题库：Flask + JSON 后端、HTML/CSS/原生 JavaScript 前端，提供 Flask 网页版和静态网页版。

## 目录与职责

- `resources/question-banks/`：原始题库，禁止作为测试文件删除。
- `backend/`：Flask API、解析器、数据模型。
- `frontend/`：公共前端唯一维护来源。
- `scripts/`：前端同步、题库导出和局域网维护工具。
- `static-site/`：静态发布目录，保留本地存储适配器。
- `main.py`：服务启动入口。`config.json` 配置存储位置，默认使用 `data/`。
- `docs/development.md`：开发、发布和数据说明。

## 运行与构建

```powershell
.venv\Scripts\python.exe -m pip install -r requirements.txt
.venv\Scripts\python.exe main.py
python scripts/sync_frontends.py
python scripts/sync_frontends.py --check
```

Web 默认地址 `http://127.0.0.1:50000`。

## 修改约束

1. 保留题库、学习记录、环境依赖及与任务无关的修改。
2. 只修改公共前端来源，再通过同步脚本更新静态网页版的公共文件。
3. 当前页面加载公共 `app.js`、`mobile.js`，以及 `modules/` 中的 `parser.js`、`storage.js`、`practice-session.js`、`workspace-ui.js`；静态端另有存储适配文件。
4. 清理或移动文件时同步修正引用、构建脚本、工作流和文档。
5. 按用户要求不保留测试代码、测试样例和一次性调试脚本。使用同步检查、语法检查和实际构建作验证。
6. DOCX/TXT 跨平台；旧 DOC 依赖 Windows、Word、pywin32。
7. 保留项目和第三方依赖的许可证。

## 提交前校验

```powershell
python scripts/sync_frontends.py --check
python -m compileall -q backend main.py scripts
node --check frontend/js/app.js
node --check frontend/js/mobile.js
```
