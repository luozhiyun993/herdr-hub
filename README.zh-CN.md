# herdr-hub

我的 [Herdr](https://herdr.dev) 桌面 App mod 合集，每个 mod 一个文件夹。

| Mod | 作用 |
|---|---|
| [Agents by machine](machine-agents/) | 侧边栏的 Agents 列表按机器分组，每台远端机器一种颜色 |
| [Files with media](files-media/README.zh-CN.md) | Files 面板加上搜索、右键菜单，图片、文档、音频、视频预览，以及从远端机器下载文件（macOS） |

每个文件夹里都有自己的 README（安装步骤）、`RECIPE.md`（从零重建这个 mod 的说明）和 `preview.png`，
mod 文件在它的 `mods/` 里。各 mod 互相独立，只装想要的就行。

## 新增 mod

建一个 `<name>/` 文件夹，放入 `mods/<name>/`、`README.md`、`RECIPE.md` 和 `preview.png`，
再到这里和 `README.md` 的表格里各加一行。

Apache-2.0，见 [LICENSE](LICENSE)。各 mod 基于什么修改而来，见它自己的 `NOTICE`。
