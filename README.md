# sportsin

支持登录、服务端存储与多端同步的运动会报名应用。

- 男女学生标签、TXT/CSV名单导入。
- 自定义个人/团体项目与性别限制，项目可修改、删除。
- 拖拽报名、项目内多选批量报名、姓名旁 × 移除。
- 学生名单按行显示“姓名：参与项目”，按报名数量排序。
- 人数统计、搜索筛选、JSON完整备份恢复、A4简约PDF名单导出、CSV报表导出（每个比赛一列：比赛名称、类型、人数和逐行参赛名单）。
- SQLite持久化、SSE同步、数据版本冲突保护、管理员创建协作账号。

## 首次使用

初始账号 admin / admin，首次登录必须修改密码并重新登录。默认账号仅在空数据库创建一次，重启或更新不会重置。所有协作账号共享同一份运动会数据。

原浏览器本地数据保留。在“数据备份”中可预览迁移本机旧数据；更换地址时先从原地址导出 JSON，再到服务器导入。新服务器不自动载入演示数据。

## Docker Compose

镜像由 GitHub Actions 构建为 linux/amd64 并推送 Docker Hub。仓库中配置变量 DOCKERHUB_USERNAME 和 Secret DOCKERHUB_TOKEN。

```sh
cp .env.example .env
# 在.env填写实际SPORTSIN_IMAGE和APP_ORIGIN
docker compose pull
docker compose up -d
```

打开 http://主机IP:5188。命名卷持久化账号和报名。完整配置、迁移、备份和升级见 [DEPLOYMENT.md](DEPLOYMENT.md)。构建配置已完成，是否真正发布以 GitHub Actions 的结果为准。

## 本地运行

使用Node.js 24或更新版本，首次运行先安装依赖。

```sh
npm ci
npm start
```

打开 http://localhost:5188，数据库默认在 data/sportsin.db。不能直接双击HTML使用。

```sh
npm run check
npm test
```

本版使用带revision校验的完整业务快照写入，并发冲突时需重新操作。一个共享空间，暂不支持多空间、账号找回、离线编辑和并发操作自动合并。

PDF在页面“导出 PDF”或“数据备份”中下载：包含报名概览、项目统计、男女生标签名单、自动分页和页码。使用随应用打包的Noto中文字体，读取服务器最新数据；小项目尽量完整放在一页，长名单续页重复项目标题。
