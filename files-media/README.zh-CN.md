# Files with media

[Herdr](https://herdr.dev) 桌面 App（macOS）的一个 mod，替换自带的 Files 面板：目录树带搜索、Git 标记和右键菜单，旁边预览图片、文档、网页、Markdown 和代码，播放音频和视频，还能从远端机器下载文件。系统首选语言是中文时，界面显示中文；想固定语言，在布局的 `props` 里加 `"lang": "zh"` 或 `"en"`。

![Files with media](preview.png)

| | |
|---|---|
| 目录树 | `M` 改过，`A` 新增，文件夹上的圆点表示里面有改动，被忽略的文件变灰。展开了哪些文件夹会记住 |
| 搜索 | 输入文件名或路径的一部分。↑ ↓ 选择，Enter 预览，Esc 清空 |
| 点击 | 单击展开文件夹或预览文件，双击用默认应用打开。把文件拖进终端会填入路径 |
| 右键菜单 | 打开、在 Finder 中显示、在新标签页中预览、在此处打开终端、复制路径、重命名、移到废纸篓；远端文件可以下载 |
| 图片 | png jpg gif webp bmp svg ico heic heif avif tiff，按面板大小缩放 |
| 文档 | pdf、Word、Excel、PowerPoint、Pages、Numbers、Keynote、rtf、epub、psd 的第一页 |
| HTML | 用 Safari 的引擎画出网页，宽度跟着面板走，会运行页面里的脚本；可以滚动，不能点击。按一下按钮可看源码，这时不运行脚本；再点一次文件会重新画。不加载网络上的资源 |
| 文本 | Markdown 可看排版或源码，代码有高亮 |
| 音频 | mp3 m4a wav aac flac aiff caf；ogg opus wma 通过 ffmpeg 转码。可播放、暂停、点进度条跳转 |
| 视频 | 面板里显示封面，点播放后开一个浮动窗口，带声音，最高 30fps。空格暂停，← → 跳 5 秒，q 关闭 |
| 下载 | 打开远端机器上的任意文件，点“下载”，或在右键菜单里选“下载”，原文件存到 `~/Downloads`，不会覆盖同名文件 |

预览在目录树下方；面板宽度达到 640 px 时在右侧。拖动中间的分隔线可以调整大小。

远端文件的预览：3 MB 以内直接传；更大的图片、音频和视频先在远端压缩，视频播放前 2 分钟，音频播放前 10 分钟；文档、网页、svg 和 gif 不压缩，最大 50 MB。远端网页只传 HTML 文件本身，不带旁边的样式和图片文件。

下载在后台进行，切换文件、布局或退出 Herdr 都不影响。断线会自动重试，点“继续”从断点接着传，完成后用 SHA-256 和原文件核对。一次下载一个文件，不支持文件夹。

目录树、搜索和右键菜单来自 [kadaliao/herdr-mods](https://github.com/kadaliao/herdr-mods) 的 explorer（MIT）。安装和更新步骤、依赖和用到的程序见 [README.md](README.md)。
