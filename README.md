# 🎄 圣诞树可交互 · HoloTree

> 一棵能用摄像头手势操作的 3D 圣诞树。照片挂在树梢，小人在树下陪你过圣诞。

<div align="center">
  <img src="./预览-开场.png" width="48%" />
  <img src="./预览-圣诞树.png" width="48%" />
</div>
<div align="center">
  <img src="./预览-照片介绍.png" width="48%" />
  <img src="./预览-走路.png" width="48%">
</div>

---

## 它是什么

一个纯前端的圣诞树交互场景，全程离线运行，不需要服务器也不需要联网。

- **开场**：一张「石屋 + 伸手小人」的静图停在屏幕上，点一下画面，播完一段成片（门板打开 → 小人走进门 → 镜头推进门洞 → 白光转场），落到圣诞树场景
- **树场景**：极光夜空 + 雪山 + 写实圣诞树 + 礼物堆，可以用鼠标拖拽旋转、滚轮缩放
- **小人**：进场景时从画面上沿松手坠落，落在树的左侧；待机时招手；点开任意照片时抬手做讲解姿势；握拳或放大时伸手指出
- **照片**：浮贴在树冠表面，点一下放大并显示标题与描述
- **手势**：有摄像头时可以用手操作——食指移动光标、拇指食指捏合确认、五指张开返回、握拳放满天星
- **音乐**：默认自带一首，也可以在面板里换成本地音频

三段角色动画（开场 / 坠落 / 举手）都是**事先用图生视频生成的成片**，运行时代码只负责按条件播放，所以动作很自然，不会有 CSS 动画那种生硬感。

---

## 直接使用（不写代码）

去 https://github.com/victory6558/3D-地址下的[Releases](../../releases) 下载 `圣诞树-极光夜.exe`，双击即可。

它会：
1. 在本地起一个 HTTP 服务（自动选择空闲端口）
2. 自动打开浏览器
3. 在系统托盘显示图标，右键退出

> 第一次运行 Windows 可能提示「Windows 已保护你的电脑」，点 **更多信息 → 仍要运行** 即可。
> 只支持 Windows。exe 约 50MB，前端资源和动画全部内嵌在里面。

---

## 从源码运行

**环境要求**：Node.js 18+，以及支持 WebGL 的浏览器（Chrome / Edge / Firefox）。

```bash
npm install
npm run dev
```

打开 `http://localhost:3000`。

构建生产版本：

```bash
npm run build       # 输出到 dist/
npm run preview     # 本地预览 dist/
```

---

## 打包成单文件 exe

```powershell
powershell -ExecutionPolicy Bypass -File pack\build-exe.ps1
```

原理：用 Windows 自带的 `csc.exe` 编译 `pack\Program.cs`，把 `dist\` 里的全部文件作为嵌入资源编译进一个 exe，程序内部再起一个极简 HTTP 服务器把它们吐给浏览器。

产物在 `发布\圣诞树-极光夜.exe`。

> 注意：`.wasm` 的 MIME 必须是 `application/wasm`，否则 MediaPipe 无法加载（`Program.cs` 里已处理）。

---

## 换掉树上的照片

1. 把照片放进 `public/assets/photos/`
2. 编辑 `public/assets/photos/index.json`，两种写法都支持：

```json
["我的照片1.jpg", "我的照片2.jpg"]
```

```json
[
  { "src": "我的照片1.jpg", "title": "第一次看雪", "description": "那天特别冷，但很开心。" },
  { "src": "我的照片2.jpg", "title": "生日", "description": "蛋糕上的蜡烛差点吹不灭。" }
]
```

`src` 写文件名（相对 `photos/` 目录），也可以写 `/assets/photos/xxx.jpg` 这样的绝对路径。

---

## 换成你自己的角色（二创）

这棵树的角色、房子、开场动画都可以换成你自己喜欢的角色。整个流程已经写成两份文档：

| 文档 | 给谁看 | 内容 |
|---|---|---|
| [如何替换成你的角色](./如何替换成你的角色.md) | **你** | 下载项目、装 Node、把一段提示词发给豆包，剩下的它来做 |
| [二创改造手册](./二创改造手册.md) | **AI** | 三段视频的硬规格、图生视频 prompt、绿幕抠像命令、14 条踩坑记录、验收清单 |

简单说：把仓库和一个 AI 助手放在一起，让它先向你要角色的三视图（或至少两张不同角度的全身图），再按手册生成三段动画并重新打包。**没有足够的参考图是做不成的**——只有一张半身图，角色的侧面和身形一定会崩。

想换的只是房子或背景，直接替换 `public/assets/house/` 和 `public/assets/` 下对应图片即可，尺寸见手册第 3.4 节。

---

## 操作方式

| 操作 | 鼠标 | 手势 |
|---|---|---|
| 旋转场景 | 左键拖拽 | 食指指向移动光标 |
| 缩放 | 滚轮 | — |
| 打开照片 | 点照片 | 捏合保持 0.35 秒 |
| 收起照片 | 点空白处 | 五指张开 |
| 满天星 | 滚轮放大 | 握拳保持 0.3 秒 |

摄像头是**可选**的：没有摄像头、拒绝授权、或者显卡带不动，都可以纯鼠标操作。右上角面板可以随时开关手势。

---

## 目录结构

```
├─ App.tsx                  场景状态机：intro → tree
├─ constants.ts             全局常量（粒子数、配色、动画开关）
├─ index.tsx                入口
├─ components/
│  ├─ IntroOverlay.tsx      开场：待机静图 + 点播成片 + 白光转场
│  ├─ TreeEntrance.tsx      进场景：小人从画面上沿坠落
│  ├─ TreeCharacter.tsx     树旁小人：招手 / 举手讲解 / 伸手指出
│  ├─ Experience.tsx        三维场景装配
│  ├─ SolidTree.tsx         圣诞树 + 礼物堆
│  ├─ AuroraNight.tsx       极光、雪山、雪地
│  ├─ PhotoGallery.tsx      树表面的照片
│  ├─ PhotoCaption.tsx      照片标题与描述
│  ├─ HandController.tsx    摄像头 + 手势识别
│  ├─ UIOverlay.tsx         控制面板
│  ├─ AudioHandler.tsx      音乐与频谱
│  └─ ...
├─ public/
│  ├─ assets/
│  │  ├─ cutscene/          三段成片：intro.mp4 / drop2.webm / present.webm
│  │  ├─ char/              角色贴图（视频不可用时的兜底）
│  │  ├─ house/             石屋开关门两张图
│  │  └─ photos/            你的照片 + index.json
│  └─ mediapipe/            手势识别的模型与 wasm（必须完整保留）
└─ pack/
   ├─ Program.cs            内嵌资源的本地 HTTP 服务器
   └─ build-exe.ps1         一键打包
```

---

## 技术栈

React 19 · TypeScript 5.8 · Vite 6 · three.js 0.181 · @react-three/fiber 9 · @react-three/drei 10 · @react-three/postprocessing 3 · Tailwind CSS 4 · MediaPipe Hands

三维部分全部程序化生成（极光、雪地、树体、粒子），不依赖任何外网 HDR 或贴图资源，所以能完全离线跑。

---

## 说明

- 角色、房子、开场动画是基于作者本人的角色素材用 AI 图生视频生成的；二创时请使用你拥有版权的角色形象。
- 照片功能是本地的，照片不会上传到任何服务器。
- 摄像头画面只在浏览器本地处理，不联网、不上传。

## License

MIT
ading README.md…]()

