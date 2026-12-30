# 从源码打包 Hi Bot Windows 版

本文对应 `v0.2.2-rc.6`。Windows 安装包必须在 Windows x64 机器上构建；仓库的 `win-x64` 打包脚本不接受 macOS/Linux 交叉构建。

## 最短路径

在 Windows x64 机器上：

```powershell
git clone https://github.com/Lcryuu-e/hi-bot.git
cd hi-bot
git fetch --tags
git checkout v0.2.2-rc.6

corepack enable
corepack prepare pnpm@11.28.5 --activate

pnpm install --frozen-lockfile

Copy-Item apps\desktop\.env.windows.example apps\desktop\.env.windows
# 按下一节填写 apps\desktop\.env.windows

pnpm run package:desktop:win:x64:unsigned --check
pnpm run package:desktop:win:x64:unsigned
```

成功后安装包在：

```text
apps\desktop\.desktop-build\targets\win-x64\unsigned-artifacts\hi-bot-0.2.2-rc.6-win-x64-unsigned.exe
```

也可以在 GitHub Release 页面下载该 tag 的 `Source code (zip)`，解压后进入仓库目录执行同样命令。请使用 tag 对应的源码，不要用 `master`；Hi Bot 的开发分支是 `ea-app`。

如果你拿到的是已经解压的本地源码包 `hi-bot-0.2.2-rc.6-source.zip`，进入 `hi-bot-0.2.2-rc.6/` 后从下面的 `corepack enable` 开始执行，跳过 `git clone` / `git fetch` / `git checkout` 三步。

## 构建机要求

- Windows 10/11 x64。
- Node.js **24.9 或更高**（建议 Node 24 LTS）。
- pnpm **11.28.5**（根 `packageManager` 固定版本，可用 `corepack` 启用）。
- Git for Windows（提供 `git`、`tar`）和 PowerShell 7（`pwsh`）。
- Python 3；若不在 `PATH` 中，设置 `PYTHON` 指向可执行文件。
- Visual Studio 2022 Build Tools，安装“使用 C++ 的桌面开发”和 Windows SDK。至少需要：

```powershell
& "${env:ProgramFiles(x86)}\Microsoft Visual Studio\Installer\vswhere.exe" `
  -latest -products * `
  -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 `
  -property installationPath
```

该命令应输出一个安装路径；没有输出说明缺少 VC++ x64 工具链。
- 约 25 GB 可用磁盘空间，期间需要访问 npm、GitHub release 和 nodejs.org。

可先确认工具：

```powershell
node -v
pnpm -v
git --version
pwsh -v
python --version
where.exe tar
```

## 填写 `apps\desktop\.env.windows`

`.env.windows` 被 Git 忽略，不会进入仓库，也不会进入安装包。请从 `apps\desktop\.env.windows.example` 复制。**Windows 未签名构建也会校验强制更新策略，所以必须填写所选用环境的 HTTPS origin；留空会直接失败。**

如果你已有可用的 `.env.windows`（例如之前的构建机配置），直接沿用，只保留目标环境需要的字段。若没有，下面是一份**仅用于本机未签名验收**的配置：更新与策略地址指向本机占位，不会请求外部服务。

```dotenv
DSH_DESKTOP_APP_ID=com.hibot.desktop
DSH_DESKTOP_AUTO_UPDATE_ENV=test

DOWNLOAD_TEST_ORIGIN=https://127.0.0.1
DOWNLOAD_TEST_RELEASE_ID=0123456789abcdef0123456789abcdef
DSH_DESKTOP_MANDATORY_UPDATE_TEST_ORIGIN=https://127.0.0.1
DSH_DESKTOP_MANDATORY_UPDATE_CONFIG='{"allowedAuthOrigins":["https://127.0.0.1"]}'

# 可选：打包运行时安装使用国内 npm 镜像（写在这里才生效，shell 环境变量不覆盖文件配置）
# DSH_DESKTOP_NPM_REGISTRY=https://registry.npmmirror.com

# 安装包压缩等级，3 更快，7 更小
DSH_DESKTOP_WINDOWS_COMPRESSION_LEVEL=3
```

说明：

- `DSH_DESKTOP_AUTO_UPDATE_ENV=test` 需要 `DOWNLOAD_TEST_ORIGIN` 和 32 位小写十六进制的 `DOWNLOAD_TEST_RELEASE_ID`；`DSH_DESKTOP_MANDATORY_UPDATE_TEST_ORIGIN` 与 `allowedAuthOrigins` 也必须是非空的 HTTPS origin。
- 正式分发时，把上述地址和 release ID 替换为 Hi Bot 真实的更新/策略服务配置，不要继续使用 `127.0.0.1` 占位。
- 文件必须是 UTF-8；包含空格或 `#` 的值要加引号。相对证书路径以 `apps/desktop` 为基准（未签名构建不需要证书）。
- 更新策略的字段说明见 `apps/desktop/README.zh.md` 的“强制更新策略”一节。

## 构建与校验

`--check` 只校验配置与外部工具，不构建：

```powershell
pnpm run package:desktop:win:x64:unsigned --check
```

如果当前 PowerShell 继承了 `ELECTRON_RUN_AS_NODE=1`，先执行 `Remove-Item Env:ELECTRON_RUN_AS_NODE -ErrorAction SilentlyContinue`；否则 Electron 会以 Node 模式启动，运行时冒烟会失败。

完整构建会先执行仓库构建，再准备目标运行时、执行打包运行时 smoke 检查，最后生成 NSIS 安装包：

```powershell
pnpm run package:desktop:win:x64:unsigned
```

常用变体：

```powershell
# 只生成解包目录，便于快速查看
pnpm run package:desktop:win:x64:unsigned --dir

# 生成后校验安装包哈希
Get-FileHash .\apps\desktop\.desktop-build\targets\win-x64\unsigned-artifacts\hi-bot-0.2.2-rc.6-win-x64-unsigned.exe -Algorithm SHA256
```

构建日志在 `apps\desktop\.desktop-build\packaging-runs\`。建议把生成的 `.exe` 复制到一台干净的 Windows x64 机器/虚拟机安装并启动，检查文档预览中的“AI 共创”入口、`/` 菜单不再显示“计划”，以及现有的 Bot/项目流程。

## 未签名包的限制

- `package:desktop:win:x64:unsigned` 生成的安装包名带 `-unsigned`，不会做代码签名；Windows SmartScreen 可能提示“未知发布者”。它只适合内部验收，不是正式发布包，也不应配置自动更新。
- 签名构建需要 Windows 硬件签名证书、SignTool、PIN 和服务端策略；命令是 `pnpm run package:desktop:win:x64`，配置见 `apps/desktop/windows-signing/README.zh.md`。
- 打包命令只生成安装包，不会上传到 GitHub 或更新服务；上传需另行执行发布流程。

## 网络与常见问题

国内网络可以先给工作区依赖设置镜像：

```powershell
pnpm config set registry https://registry.npmmirror.com
$env:ELECTRON_MIRROR = "https://npmmirror.com/mirrors/electron/"
```

运行时依赖镜像请写入 `.env.windows` 的 `DSH_DESKTOP_NPM_REGISTRY`，因为打包只从配置文件读取发布字段。

- `desktop package: win-x64 requires a Windows x64 build host`：当前不是 Windows x64 主机，不能交叉打包。
- `desktop package: cannot read ...\.env.windows`：没有复制模板，或工作目录不对。
- `requires an HTTPS origin` / `must be set to a non-empty value`：`.env.windows` 中选中的更新策略字段缺失或格式不对。
- `vswhere` / `Visual Studio C++ build tools are not installed`：补装 VS 2022 Build Tools 的 C++ x64 组件和 Windows SDK。
- 依赖安装提示 lockfile 不一致：不要改 `pnpm-lock.yaml`，重新执行 `pnpm install --frozen-lockfile`。
- 冒烟停在 `runtime payload: pty`，并提示无法创建 PTY / `posix_openpt`：当前终端或沙箱不允许创建 PTY。换普通 PowerShell 或退出沙箱后重试；不要删除冒烟检查。

仓库内置的 `.github/workflows/windows-package.yml` 使用自托管 Windows runner（标签 `dsh-win-package-trial`），不是 GitHub 托管机器；没有该 runner 时请使用上面的本地命令。
