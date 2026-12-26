# Files with media

[Herdr](https://herdr.dev) 桌面 App（macOS）的一个 mod：在自带的 Files 面板上，加了图片、音频、视频预览，以及从远端机器下载文件。系统首选语言是中文时，新增的界面文字显示中文。

![Files with media](preview.png)

| | |
|---|---|
| 图片 | png jpg gif webp bmp svg ico heic heif avif tiff，按面板大小缩放 |
| 音频 | mp3 m4a wav aac flac aiff caf；ogg opus wma 通过 ffmpeg 转码。可播放、暂停、点进度条跳转 |
| 视频 | 面板里显示封面，点播放后开一个浮动窗口，带声音，最高 30fps。空格暂停，← → 跳 5 秒，q 关闭 |
| 下载 | 打开远端机器上的任意文件，点“下载”，原文件存到 `~/Downloads`，不会覆盖同名文件 |
| 其他 | 和自带的 Files 一样 |

远端文件的预览：3 MB 以内直接传；更大的先在远端压缩，视频播放前 2 分钟，音频播放前 10 分钟。

下载在后台进行，切换文件、布局或退出 Herdr 都不影响。断线会自动重试，点“继续”从断点接着传，完成后用 SHA-256 和原文件核对。一次下载一个文件，不支持文件夹。

安装步骤、依赖和用到的程序见 [README.md](README.md)。
