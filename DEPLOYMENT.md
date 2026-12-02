# sportsin：Docker Compose 部署

本版已实现登录、首次强制改密、服务端 SQLite 持久化和 SSE 实时同步。镜像目标为 J1900 使用的 linux/amd64。本机未安装 Docker，尚未实际构建容器、推送 Docker Hub 或在 J1900 上验证；仓库工作流会在发布前运行容器健康检查。

## GitHub 构建与 Docker Hub 发布

把项目放入自己的 GitHub 仓库，建议默认分支 main。数据库、.env 和本地学生数据不要提交，已有忽略规则。

在 Settings → Secrets and variables → Actions 配置：

| 类型 | 名称 | 内容 |
| --- | --- | --- |
| Repository variable | DOCKERHUB_USERNAME | Docker Hub 用户名或组织命名空间 |
| Repository secret | DOCKERHUB_TOKEN | 有权推送镜像的 Docker Hub 访问 token |

在 Docker Hub 创建 sportsin 仓库。组织命名空间与 token 所有者不同时，在 workflow 的 login-action 中将 username 改成 token 所有者，镜像标签仍使用组织命名空间。Token 只存 GitHub Secrets。

.github/workflows/docker.yml 已包含：

1. main 推送、v* 标签和手动触发发布。已配置 token 后，同步代码会触发构建；也可在 Actions 运行 Test and publish sportsin。
2. Node 24 语法检查和全部测试。
3. 构建 linux/amd64 镜像，在 CI 启动容器并检查健康状态，通过后发布。
4. 独立 CI 在推送/PR 时仅运行代码测试；手动发布生成分支、SHA、版本标签，默认分支提供 latest。

镜像名默认为 frayscc/sportsin，可用 DOCKERHUB_USERNAME 变量覆盖。发布完成前不会有可拉取的新镜像。
参考：[Docker 官方 Actions 指南](https://docs.docker.com/build/ci/github-actions/)。

## J1900 部署

前提：主机运行64位 Linux，安装 Docker Engine 和 Compose 插件。应用无需独立 MySQL 或 Redis；PDFKit 与中文字体已包含在镜像内。

把 compose.yaml 和 .env.example 放在同一目录：

```sh
mkdir -p ~/sportsin
cd ~/sportsin
cp .env.example .env
```

编辑 .env，将镜像用户名和IP换为实际值：

```dotenv
SPORTSIN_IMAGE=你的DockerHub用户名/sportsin:latest
SPORTSIN_PORT=5188
BIND_ADDRESS=0.0.0.0
APP_ORIGIN=http://192.168.1.100:5188
COOKIE_SECURE=false
```

APP_ORIGIN 必须与浏览器地址的协议、域名/IP、端口一致，不带末尾斜杠。留空时使用请求的 Host。全部设备使用同一个地址；配置不匹配会拒绝写请求。

```sh
# 私有镜像先 docker login
 docker compose pull
 docker compose up -d
 docker compose ps
 docker compose logs --tail=100 sportsin
```

打开 http://主机IP:5188。初始账号 admin，密码 admin。首次登录必须修改为8至128位新密码，之后重新登录。改密前服务端禁止读取、修改报名数据和订阅实时事件。

默认账号仅在空数据库首次启动时创建，重启或升级不会恢复默认密码。新服务器没有演示学生和项目。

容器非 root 运行，SQLite 位于 /data/sportsin.db。sportsin_data 命名卷保存账号、会话、业务数据和替换前备份。不要执行 docker compose down -v，它会删除数据卷。健康检查访问 /healthz 并查询数据库。SQLite 版默认单进程，不要启动多个副本。

## 原浏览器数据迁移

原 sportsin-v1 数据不会删除或覆盖。升级后改为读取服务器数据，新服务器为空不代表旧本地数据丢失。

- 同一浏览器、原地址升级：完成首次改密后，进入“数据备份 → 预览并迁移本机旧数据”，核对后勾选确认、保存。
- 换主机或地址：在原浏览器导出完整 JSON；新界面也可“下载此浏览器旧版数据”。登录 J1900 后通过“数据备份”导入。
- JSON 导入是覆盖恢复，仅管理员可提交；保留学生/比赛 ID 和报名关系。服务器在事务内保留替换前的数据供下载恢复。
- CSV 是阅读报表，不是完整恢复格式。

## 用户与同步

管理员在右上角账号设置中创建管理员或协作编辑账号。新账号同样首次强制改密。当前只有一个共享运动会空间：所有账号操作同一份名单，尚未实现按学校/班级隔离、账号禁用/删除、密码自助找回。

密码采用随机盐和异步 scrypt 哈希；会话 Cookie 为 HttpOnly、SameSite=Strict；改密使该账号所有设备重新登录。写请求检查 Origin 和 CSRF token，登录限速。管理员另有创建账号、覆盖恢复与下载替换前备份权限。

服务端保存后通过 SSE 通知客户端拉取最新数据；断线显示重连状态，禁止提交，重连后重新拉取。页面重新可见时也会校验服务器状态。

第一版采用“完整业务快照 + revision 比较并交换”写入 SQLite。旧版本提交返回409，刷新后要求重试，避免默默覆盖别人保存的数据。并发频繁时需要重试，尚未实现逐条操作自动合并。他人更新时关闭旧弹窗并提示重新操作。

请求最大5MB；导入最多10000名学生、1000个项目；SSE 最多100连接。这些是保护性上限，不是J1900实测容量。正式上线应按实际人数压测。

参考：[SQLite WAL](https://www.sqlite.org/wal.html)、[EventSource](https://developer.mozilla.org/en-US/docs/Web/API/EventSource)、[Node SQLite](https://nodejs.org/download/release/latest-v24.x/docs/api/sqlite.html)。

## HTTPS 与反向代理

Compose 默认用于受信任局域网 HTTP。若配置公网/HTTPS代理：

- 设置 APP_ORIGIN=https://实际域名，COOKIE_SECURE=true，再 docker compose up -d。
- 代理保留 SSE 流式响应、关闭缓冲；所有API、页面和Cookie处于同一个站点。
- 若Caddy在主机运行，可设置 BIND_ADDRESS=127.0.0.1，使用：

```caddyfile
sportsin.example.com {
    reverse_proxy 127.0.0.1:5188 {
        flush_interval -1
    }
}
```

若代理也在容器中，应连接相同Docker网络并代理到服务名，不要使用代理容器自己的127.0.0.1。Caddy未包含在本Compose中。
参考：[Caddy HTTPS](https://caddyserver.com/docs/automatic-https)。

## 更新和备份

升级前导出完整 JSON，然后：

```sh
docker compose pull
docker compose up -d
docker compose ps
```

需要固定版本或回滚镜像时，修改 .env 中的 SPORTSIN_IMAGE 为已发布版本或SHA标签。数据库跨版本回滚需确认兼容，本版没有自动数据库降级。

JSON只包含业务数据，不包含用户、密码哈希、会话和审计。整库备份应先停止应用，复制完整 /data 目录，再启动。例如：

```sh
docker compose stop sportsin
docker compose cp sportsin:/data ./backup-data
docker compose start sportsin
```

恢复整库时确保容器UID 1000可读写 /data。备份不要上传 GitHub/Docker Hub，使用前演练恢复。保持相同Compose项目名和数据卷，避免连接到新的空卷。

## 本地开发与验证

使用 Node.js 24 或更新版本，先安装锁定依赖：

```sh
npm ci
npm run check
npm test
npm start
```

默认监听127.0.0.1:5188，数据库默认 ./data/sportsin.db。可通过 DB_PATH、PORT 指定其他测试位置。应用依赖服务端，不能直接双击 HTML 使用。

本地已验证：默认账号强制改密、会话注销、Origin/CSRF、完整备份往返、数据校验、SSE推送、冲突拒绝、重启持久化，以及两个浏览器页面的报名自动同步。容器和J1900性能尚未实测。
