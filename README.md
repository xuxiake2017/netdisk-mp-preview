# X-Netdisk 小程序

X-Netdisk 的微信小程序客户端，主要提供网盘文件管理、照片与视频相册、媒体预览、回收站和个人中心等功能。后端项目为 [x-netdisk](https://github.com/xuxiake2017/x-netdisk)。

## 功能

- 文件管理：文件上传、创建文件夹、重命名、移动、搜索、删除和下拉刷新。
- 文件预览：支持图片、视频、音频及后端已转换的文档预览。
- 照片与相册：照片和视频按拍摄日期分组，相册平铺展示并支持最多 4 张封面。
- 相册管理：新建、重命名和删除相册，支持将不同文件夹中的照片或视频批量添加到相册。
- 批量操作：长按照片或视频进入多选，可执行“添加到”和“删除”。
- 回收站：按删除日期展示文件，支持图片、视频预览以及批量恢复、彻底删除。
- 个人中心：查看用户容量、编辑头像与个人资料、切换账号。

## 环境要求

- 微信开发者工具
- Node.js 及 npm
- 已部署的 X-Netdisk 后端服务
- 小程序基础库建议使用项目配置版本或更高版本

## 本地运行

1. 安装依赖：

   ```bash
   npm install
   ```

2. 修改 [`conf/index.js`](conf/index.js) 中的 `BASE_API` 和小程序 `appid`。

3. 使用微信开发者工具打开项目。

4. 在开发者工具中执行“工具 → 构建 npm”，并确认项目设置中已启用 npm 模块。

5. 开发环境可关闭合法域名校验；正式环境需要在微信公众平台配置后端 API、图片、音视频及下载域名。

## 相册说明

- “照片”列表包含图片和视频，视频封面中央显示播放按钮。
- 图片和视频优先按拍摄时间分组；历史数据没有拍摄时间时由后端使用文件创建时间兜底。
- “相册”直接依托网盘文件夹结构，但在小程序中以平铺列表展示，不显示嵌套层级。
- “全部照片”是固定入口，即使没有用户创建的相册也会保留。
- 相册内移动的是网盘文件本身，不会生成重复副本，也不会重复计算用户容量。

## 回收站说明

- 文件默认在删除 30 天后自动清理，实际保留时间以后端配置为准。
- 长按文件可批量恢复或彻底删除。
- 恢复成功后会同步刷新文件列表、相册和用户容量。
- 回收站不提供“一键清空”，避免误操作。

## 项目截图

<div align="left">
  <img src="https://github.com/xuxiake2017/netdisk-mp-preview/blob/master/pic/preview_1.jpg?raw=true" width="200" title="preview_1" />
  <img src="https://github.com/xuxiake2017/netdisk-mp-preview/blob/master/pic/preview_2.jpg?raw=true" width="200" title="preview_2" />
  <img src="https://github.com/xuxiake2017/netdisk-mp-preview/blob/master/pic/preview_3.jpg?raw=true" width="200" title="preview_3" />
  <img src="https://github.com/xuxiake2017/netdisk-mp-preview/blob/master/pic/preview_4.jpg?raw=true" width="200" title="preview_4" />
</div>

## 项目预览

<div align="left">
  <img src="https://github.com/xuxiake2017/netdisk-mp-preview/blob/master/pic/gh_3c0eeb9635a2_258.jpg?raw=true" width="200" title="小程序码" />
</div>

## 主要依赖

- [Vant Weapp](https://vant-contrib.gitee.io/vant-weapp/)
- [dayjs](https://day.js.org/)
- [EventEmitter2](https://github.com/EventEmitter2/EventEmitter2)
- [mini-stores](https://github.com/wx-minapp/mini-stores)

全局布局样式和部分工具函数参考了 [uView](https://github.com/YanxinNet/uView)。

## 更新日志

### 2026-12-03

- 重构照片与相册页面，增加平铺相册和独立相册详情页。
- 照片列表和相册支持视频封面及播放。
- 增加照片、视频批量添加到相册和批量删除。
- 增加回收站页面，支持预览、恢复和彻底删除。
- 完善文件、相册和用户容量的页面同步刷新。

### 2023-03-23

- 增加头像和昵称修改页面。

### 2023-01-05

- 未登录时不再直接跳转登录页。

### 2021-07-04

- 增加音乐播放器、小程序分享和首页排序。

### 2021-06

- 增加文件上传、移动、搜索、相册、个人中心、账号切换和下拉刷新。
