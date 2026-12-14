# 炸红题库

政治理论课程网页练习工具，支持 TXT、DOCX、DOC 和文本型 PDF 导入、随机与顺序练习、模拟考试、错题本和进度保存。

## 目录

```text
main.py                   Flask 启动入口
backend/                  API、题库解析与数据模型
frontend/                 公共前端源码与资源
static-site/              GitHub Pages 发布目录
data/                     题库和服务端学习记录
config.json               服务配置
requirements.txt          Python 依赖
resources/question-banks/  按学期保留的原始题库
docs/development.md       开发、数据与发布说明
scripts/                  前端同步、静态题库导出和局域网工具
.github/workflows/        源码校验与静态站点部署
```

## 运行 Web

在项目根目录执行：

```powershell
python -m venv .venv
.venv\Scripts\python.exe -m pip install -r requirements.txt
.venv\Scripts\python.exe main.py
```

访问 http://127.0.0.1:50000。旧版 `.doc` 解析需要 Windows、Microsoft Word 和 pywin32；其他平台支持DOCX、TXT和文本型PDF。

## 静态网页版

静态站点使用随版本发布的题库，支持刷题、错题复习和存档。需要导入文件时可使用Flask版，或直接打开 `frontend/index.html` 导入TXT和DOCX。

修改 `frontend/` 后执行：

```powershell
python scripts/sync_frontends.py
python scripts/sync_frontends.py --check
```

静态站点可直接部署到 GitHub Pages，也可运行以下命令并访问 http://127.0.0.1:8000 本地预览。

```powershell
python -m http.server 8000 --bind 127.0.0.1 --directory static-site
```

题库管理和存储方式见[开发与数据说明](docs/development.md)。
